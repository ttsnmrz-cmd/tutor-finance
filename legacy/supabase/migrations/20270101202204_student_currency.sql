-- Native student currency, no FX conversion and no legacy backfill.
-- Existing NULLs retain the existing default currency display.
BEGIN;
ALTER TABLE public.students ADD COLUMN currency text
  CHECK (currency IN ('BYN','RUB','USD','EUR','PLN'));
ALTER TABLE public.lessons ADD COLUMN currency text
  CHECK (currency IN ('BYN','RUB','USD','EUR','PLN'));
-- Keep the legacy group-cabinet projection unchanged until a new group or
-- explicitly denominated member opts the lesson into member-based accounting.
ALTER TABLE public.lessons ADD COLUMN group_currency_tracked boolean NOT NULL DEFAULT false;
ALTER TABLE public.lesson_members ADD COLUMN currency text
  CHECK (currency IN ('BYN','RUB','USD','EUR','PLN'));
ALTER TABLE public.payments ADD COLUMN currency text
  CHECK (currency IN ('BYN','RUB','USD','EUR','PLN'));

CREATE SCHEMA pp_currency_private;
REVOKE ALL ON SCHEMA pp_currency_private FROM PUBLIC, anon, authenticated;

-- A student has a single denomination. A later change across currencies would
-- need an explicit balance transfer and is deliberately not part of this MVP.
CREATE FUNCTION pp_currency_private.guard_student_currency()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF OLD.currency IS DISTINCT FROM NEW.currency AND (
    EXISTS(SELECT 1 FROM public.lessons l WHERE l.student_id=OLD.id AND l.teacher_id IS NOT DISTINCT FROM OLD.teacher_id)
    OR EXISTS(SELECT 1 FROM public.lesson_members m WHERE m.student_id=OLD.id AND m.teacher_id IS NOT DISTINCT FROM OLD.teacher_id)
    OR EXISTS(SELECT 1 FROM public.payments p WHERE p.student_id=OLD.id AND p.teacher_id IS NOT DISTINCT FROM OLD.teacher_id)
  ) THEN
    RAISE EXCEPTION 'Currency is fixed once lessons or payments exist' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pp_guard_student_currency BEFORE UPDATE OF currency ON public.students
FOR EACH ROW EXECUTE FUNCTION pp_currency_private.guard_student_currency();

-- Save the ledger denomination at the server, not from a browser string.
-- FOR SHARE serializes the first ledger entry with an edit of student.currency.
-- Reassigning an existing entry may never silently relabel its money.
CREATE FUNCTION pp_currency_private.snapshot_currency()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_currency text;
BEGIN
  IF TG_TABLE_NAME='lessons' AND TG_OP='INSERT' THEN
    NEW.group_currency_tracked:=NEW.group_id IS NOT NULL;
  END IF;
  IF TG_OP='UPDATE' AND NEW.student_id IS NOT DISTINCT FROM OLD.student_id
      AND NEW.teacher_id IS NOT DISTINCT FROM OLD.teacher_id THEN
    IF NEW.currency IS DISTINCT FROM OLD.currency THEN
      RAISE EXCEPTION 'Recorded currency cannot be changed' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.student_id IS NULL THEN
    -- Group parent has no denomination; a deleted/unlinked individual record
    -- retains its existing currency snapshot.
    IF TG_OP='UPDATE' THEN NEW.currency:=OLD.currency;
    ELSE NEW.currency:=NULL; END IF;
    RETURN NEW;
  END IF;
  SELECT s.currency INTO v_currency FROM public.students s
    WHERE s.id=NEW.student_id AND s.teacher_id IS NOT DISTINCT FROM NEW.teacher_id
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student unavailable' USING ERRCODE='42501';
  END IF;
  IF TG_OP='UPDATE' AND OLD.currency IS DISTINCT FROM v_currency THEN
    RAISE EXCEPTION 'Cannot reassign a recorded amount to a different currency' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' AND NEW.currency IS NOT NULL AND NEW.currency IS DISTINCT FROM v_currency THEN
    RAISE EXCEPTION 'Currency does not match the student' USING ERRCODE='23514';
  END IF;
  NEW.currency:=v_currency;
  IF TG_TABLE_NAME='lesson_members' AND v_currency IS NOT NULL THEN
    UPDATE public.lessons SET group_currency_tracked=true
      WHERE id=NEW.lesson_id AND group_id IS NOT NULL AND teacher_id IS NOT DISTINCT FROM NEW.teacher_id AND NOT group_currency_tracked;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER zz_pp_snapshot_currency BEFORE INSERT OR UPDATE OF student_id,teacher_id,currency ON public.lessons
FOR EACH ROW EXECUTE FUNCTION pp_currency_private.snapshot_currency();
CREATE TRIGGER zz_pp_snapshot_currency BEFORE INSERT OR UPDATE OF student_id,teacher_id,currency ON public.lesson_members
FOR EACH ROW EXECUTE FUNCTION pp_currency_private.snapshot_currency();
CREATE TRIGGER zz_pp_snapshot_currency BEFORE INSERT OR UPDATE OF student_id,teacher_id,currency ON public.payments
FOR EACH ROW EXECUTE FUNCTION pp_currency_private.snapshot_currency();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pp_currency_private FROM PUBLIC, anon, authenticated;

-- Currency-aware entry point reuses the established single-operation contract.
-- Lock the student before calling it so a price displayed by a stale tab cannot
-- be recorded in a different denomination. Old clients retain their original
-- signature and server-side snapshot behavior.
CREATE FUNCTION public.create_payment_in_currency_once(p_operation_id uuid,p_student_id uuid,p_amount numeric,p_date date,p_expected_currency text)
RETURNS public.payments LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_currency text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  SELECT s.currency INTO v_currency FROM public.students s
    WHERE s.id=p_student_id AND s.teacher_id=auth.uid() FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Student unavailable' USING ERRCODE='42501'; END IF;
  IF v_currency IS DISTINCT FROM p_expected_currency THEN
    RAISE EXCEPTION 'Student currency changed; reopen the payment form' USING ERRCODE='23514';
  END IF;
  RETURN public.create_payment_once(p_operation_id,p_student_id,p_amount,p_date);
END $$;
REVOKE ALL ON FUNCTION public.create_payment_in_currency_once(uuid,uuid,numeric,date,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_payment_in_currency_once(uuid,uuid,numeric,date,text) TO authenticated, service_role;

-- Preserve the existing cabinet whitelist, signatures, grants and token
-- wrappers. A group participant's cabinet must receive their own charge, not
-- a meaningless total of potentially different currencies.
CREATE OR REPLACE FUNCTION public.get_public_student_cabinet(p_student_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object(
    'student',jsonb_build_object('id',s.id,'name',s.name,'price',s.price,
      'currency',s.currency,'timezone',s.timezone,'google_meet_url',s.google_meet_url),
    'lessons',coalesce((
      SELECT jsonb_agg(
        (to_jsonb(l)-'teacher_id') || CASE WHEN l.group_id IS NOT NULL AND l.group_currency_tracked THEN
          jsonb_build_object('price',CASE WHEN lm.charged IS FALSE THEN 0 ELSE coalesce(lm.price,s.price,0) END,'currency',coalesce(lm.currency,s.currency))
          ELSE jsonb_build_object('currency',coalesce(l.currency,s.currency)) END
        ORDER BY l.date,l.time)
      FROM public.lessons l LEFT JOIN public.lesson_members lm
        ON lm.lesson_id=l.id AND lm.student_id=s.id AND lm.teacher_id IS NOT DISTINCT FROM s.teacher_id
      WHERE l.teacher_id IS NOT DISTINCT FROM s.teacher_id
        AND (l.student_id=s.id OR lm.student_id=s.id)
    ),'[]'::jsonb),
    'payments',coalesce((
      SELECT jsonb_agg(to_jsonb(p)-'teacher_id' ORDER BY p.date DESC)
      FROM public.payments p WHERE p.student_id=s.id AND p.teacher_id IS NOT DISTINCT FROM s.teacher_id
    ),'[]'::jsonb))
  FROM public.students s WHERE s.id=p_student_id AND NOT s.archived;
$$;

CREATE OR REPLACE FUNCTION public.get_public_student_finances(p_student_id uuid,p_if_version text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH snapshot AS MATERIALIZED (
   SELECT st.id,st.currency,
     coalesce((SELECT jsonb_agg(jsonb_build_object('status',l.status,
         'price',CASE WHEN l.group_id IS NOT NULL AND l.group_currency_tracked THEN CASE WHEN lm.charged IS FALSE THEN 0 ELSE coalesce(lm.price,st.price,0) END ELSE l.price END,
         'currency',CASE WHEN l.group_id IS NOT NULL AND l.group_currency_tracked THEN coalesce(lm.currency,st.currency) ELSE coalesce(l.currency,st.currency) END)
         ORDER BY l.date,l.time,l.id)
       FROM public.lessons l LEFT JOIN public.lesson_members lm
         ON lm.lesson_id=l.id AND lm.student_id=st.id AND lm.teacher_id IS NOT DISTINCT FROM st.teacher_id
       WHERE l.teacher_id IS NOT DISTINCT FROM st.teacher_id AND (l.student_id=st.id OR lm.student_id=st.id)), '[]'::jsonb) lessons,
     coalesce((SELECT jsonb_agg(jsonb_build_object('date',p.date,'amount',p.amount,'currency',coalesce(p.currency,st.currency))
         ORDER BY p.date DESC,p.id)
       FROM public.payments p WHERE p.student_id=st.id AND p.teacher_id IS NOT DISTINCT FROM st.teacher_id), '[]'::jsonb) payments
   FROM public.students st WHERE st.id=p_student_id AND NOT st.archived
 ), versioned AS MATERIALIZED (
   SELECT *,md5(jsonb_build_array(id,currency,lessons,payments)::text) AS version FROM snapshot
 )
 SELECT jsonb_build_object('student',jsonb_build_object('id',id,'currency',currency),'version',version)
   || CASE WHEN version=p_if_version THEN jsonb_build_object('unchanged',true)
      ELSE jsonb_build_object('lessons',lessons,'payments',payments) END FROM versioned;
$$;
NOTIFY pgrst,'reload schema';
COMMIT;

-- Operator-only, one-time denomination declaration. Run after the student
-- currency migration, in one transaction per explicitly confirmed account:
-- BEGIN;
-- SET LOCAL pp745.legacy_teacher = '<confirmed teacher UUID>';
-- SET LOCAL pp745.legacy_currency = '<confirmed code>';
-- [execute this complete DO block]
-- COMMIT;
-- Never infer an account's previous currency; no hardcoded account IDs here.
-- The four targeted guards are disabled only while this atomic DO statement
-- holds the table locks. Failure rolls back both data and trigger changes.
DO $$
DECLARE
  v_teacher uuid := nullif(current_setting('pp745.legacy_teacher',true),'')::uuid;
  v_currency text := nullif(current_setting('pp745.legacy_currency',true),'');
  v_before text;
  v_after text;
  v_count int;
BEGIN
  IF current_user NOT IN ('postgres','supabase_admin') THEN
    RAISE EXCEPTION 'Database owner required for legacy denomination declaration';
  END IF;
  IF v_teacher IS NULL OR v_currency IS NULL OR v_currency NOT IN ('EUR','USD','PLN','BYN','RUB') THEN
    RAISE EXCEPTION 'Explicit teacher and confirmed legacy currency required';
  END IF;
  -- Acquire locks in stable order, in the same statement/transaction.
  LOCK TABLE public.students, public.lessons, public.lesson_members, public.payments IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_count FROM public.students WHERE teacher_id=v_teacher AND currency IS NULL;
  -- Hash monetary facts and identity (and do not output any student data).
  SELECT md5(jsonb_build_array(
    (SELECT jsonb_agg(jsonb_build_array(id,price) ORDER BY id) FROM public.students WHERE teacher_id=v_teacher),
    (SELECT jsonb_agg(jsonb_build_array(id,student_id,group_id,price,status,date,time) ORDER BY id) FROM public.lessons WHERE teacher_id=v_teacher),
    (SELECT jsonb_agg(jsonb_build_array(id,student_id,lesson_id,price,charged) ORDER BY id) FROM public.lesson_members WHERE teacher_id=v_teacher),
    (SELECT jsonb_agg(jsonb_build_array(id,student_id,amount,date) ORDER BY id) FROM public.payments WHERE teacher_id=v_teacher)
  )::text) INTO v_before;
  ALTER TABLE public.students DISABLE TRIGGER pp_guard_student_currency;
  ALTER TABLE public.lessons DISABLE TRIGGER zz_pp_snapshot_currency;
  ALTER TABLE public.lesson_members DISABLE TRIGGER zz_pp_snapshot_currency;
  ALTER TABLE public.payments DISABLE TRIGGER zz_pp_snapshot_currency;
  UPDATE public.students SET currency=v_currency WHERE teacher_id=v_teacher AND currency IS NULL;
  UPDATE public.lessons l SET currency=coalesce((SELECT s.currency FROM public.students s WHERE s.id=l.student_id AND s.teacher_id=v_teacher),v_currency)
    WHERE l.teacher_id=v_teacher AND l.group_id IS NULL AND l.currency IS NULL;
  UPDATE public.lesson_members m SET currency=coalesce((SELECT s.currency FROM public.students s WHERE s.id=m.student_id AND s.teacher_id=v_teacher),v_currency)
    WHERE m.teacher_id=v_teacher AND m.currency IS NULL;
  UPDATE public.payments p SET currency=coalesce((SELECT s.currency FROM public.students s WHERE s.id=p.student_id AND s.teacher_id=v_teacher),v_currency)
    WHERE p.teacher_id=v_teacher AND p.currency IS NULL;
  ALTER TABLE public.payments ENABLE TRIGGER zz_pp_snapshot_currency;
  ALTER TABLE public.lesson_members ENABLE TRIGGER zz_pp_snapshot_currency;
  ALTER TABLE public.lessons ENABLE TRIGGER zz_pp_snapshot_currency;
  ALTER TABLE public.students ENABLE TRIGGER pp_guard_student_currency;
  SELECT md5(jsonb_build_array(
    (SELECT jsonb_agg(jsonb_build_array(id,price) ORDER BY id) FROM public.students WHERE teacher_id=v_teacher),
    (SELECT jsonb_agg(jsonb_build_array(id,student_id,group_id,price,status,date,time) ORDER BY id) FROM public.lessons WHERE teacher_id=v_teacher),
    (SELECT jsonb_agg(jsonb_build_array(id,student_id,lesson_id,price,charged) ORDER BY id) FROM public.lesson_members WHERE teacher_id=v_teacher),
    (SELECT jsonb_agg(jsonb_build_array(id,student_id,amount,date) ORDER BY id) FROM public.payments WHERE teacher_id=v_teacher)
  )::text) INTO v_after;
  IF v_before IS DISTINCT FROM v_after OR EXISTS(SELECT 1 FROM public.students WHERE teacher_id=v_teacher AND currency IS NULL)
    OR EXISTS(SELECT 1 FROM public.lessons WHERE teacher_id=v_teacher AND group_id IS NULL AND currency IS NULL)
    OR EXISTS(SELECT 1 FROM public.lesson_members WHERE teacher_id=v_teacher AND currency IS NULL)
    OR EXISTS(SELECT 1 FROM public.payments WHERE teacher_id=v_teacher AND currency IS NULL)
  THEN RAISE EXCEPTION 'Legacy currency declaration verification failed'; END IF;
  RAISE NOTICE 'Legacy student denominations declared without changing amounts: %', v_count;
END $$;

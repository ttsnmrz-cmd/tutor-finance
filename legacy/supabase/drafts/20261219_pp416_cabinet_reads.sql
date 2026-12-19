-- Staging. Requires the existing public and token cabinet/notes contracts.
-- Do not restore legacy grants on installations that have disabled them.
BEGIN;
CREATE FUNCTION public.get_public_calendar_note_summaries(p_student_id uuid,p_lesson_ids bigint[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF cardinality(p_lesson_ids) IS NULL OR cardinality(p_lesson_ids)>50 OR array_ndims(p_lesson_ids)>1 THEN
   RAISE EXCEPTION 'Invalid history page' USING ERRCODE='22023';
 END IF;
 RETURN (
   SELECT coalesce(jsonb_object_agg(id,jsonb_build_object(
     'title',title,'plain',left(regexp_replace(btrim(plain), '[[:space:]]+', ' ', 'g'),141)
   )), '{}'::jsonb)
   FROM (
     SELECT DISTINCT ON (l.id) l.id,n.title,n.plain
     FROM public.students st
     JOIN public.lessons l ON l.teacher_id=st.teacher_id AND l.id=ANY(p_lesson_ids)
     JOIN public.live_sessions s ON s.calendar_lesson_id=l.id AND s.teacher_id=l.teacher_id
     JOIN public.calendar_live_notes n ON n.lesson_id=l.id AND n.teacher_id=s.teacher_id
     WHERE st.id=p_student_id AND NOT st.archived AND s.status IN ('active','completed')
       AND (l.student_id=st.id OR EXISTS (
         SELECT 1 FROM public.lesson_members lm WHERE lm.lesson_id=l.id AND lm.student_id=st.id))
     ORDER BY l.id,n.updated_at DESC
   ) latest WHERE plain IS NOT NULL AND plain ~ '[^[:space:]]'
 );
END $$;

CREATE FUNCTION public.get_secure_calendar_note_summaries(p_access_token uuid,p_lesson_ids bigint[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_calendar_note_summaries(public.resolve_student_portal_token(p_access_token),p_lesson_ids);
$$;

-- Match the existing cabinet's status/price and payment semantics. The version
-- is a change detector only. Every request still checks identity and access.
CREATE FUNCTION public.get_public_student_finances(p_student_id uuid,p_if_version text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH snapshot AS MATERIALIZED (
   SELECT st.id,
     coalesce((SELECT jsonb_agg(jsonb_build_object('status',l.status,'price',l.price)
                                ORDER BY l.date,l.time,l.id)
       FROM public.lessons l WHERE l.teacher_id=st.teacher_id AND
         (l.student_id=st.id OR EXISTS (SELECT 1 FROM public.lesson_members lm
           WHERE lm.lesson_id=l.id AND lm.student_id=st.id))), '[]'::jsonb) lessons,
     coalesce((SELECT jsonb_agg(jsonb_build_object('date',p.date,'amount',p.amount)
                                ORDER BY p.date DESC,p.id)
       FROM public.payments p WHERE p.student_id=st.id AND p.teacher_id=st.teacher_id), '[]'::jsonb) payments
   FROM public.students st WHERE st.id=p_student_id AND NOT st.archived
 ), versioned AS MATERIALIZED (
   SELECT *,md5(jsonb_build_array(id,lessons,payments)::text) AS version FROM snapshot
 )
 SELECT jsonb_build_object('student',jsonb_build_object('id',id),'version',version)
   || CASE WHEN version=p_if_version THEN jsonb_build_object('unchanged',true)
      ELSE jsonb_build_object('lessons',lessons,'payments',payments) END FROM versioned;
$$;

CREATE FUNCTION public.get_secure_student_finances(p_access_token uuid,p_if_version text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.get_public_student_finances(public.resolve_student_portal_token(p_access_token),p_if_version);
$$;

DO $$
DECLARE pair record; caller text;
BEGIN
 FOR pair IN SELECT * FROM (VALUES
   ('public.get_public_calendar_note_summaries(uuid,bigint[])','public.get_public_calendar_notes(uuid,bigint)'),
   ('public.get_secure_calendar_note_summaries(uuid,bigint[])','public.get_secure_calendar_notes(uuid,bigint)'),
   ('public.get_public_student_finances(uuid,text)','public.get_public_student_cabinet(uuid)'),
   ('public.get_secure_student_finances(uuid,text)','public.get_secure_student_cabinet(uuid)')
 ) AS mapping(new_fn,old_fn) LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',pair.new_fn);
   FOREACH caller IN ARRAY ARRAY['anon','authenticated'] LOOP
     IF has_function_privilege(caller,pair.old_fn,'EXECUTE') THEN
       EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I',pair.new_fn,caller);
     END IF;
   END LOOP;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;

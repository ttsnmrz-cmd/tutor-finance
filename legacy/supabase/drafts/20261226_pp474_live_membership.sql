-- #474. Apply after the guarded gateway and #671. No roster or history writes.
BEGIN;
SET LOCAL lock_timeout='2s';

-- Keep the portal predicate for individual lessons and history. Only current
-- membership counts in an active group, even with a stale direct ID. Callers
-- constrain the lesson to its teacher. These helpers run inside existing definers.
CREATE FUNCTION public.pp474_lesson_member(p_lesson bigint,p_direct uuid,p_student uuid,p_active_group boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path=''
AS $$
 SELECT (NOT p_active_group AND p_direct=p_student) OR EXISTS (
   SELECT 1 FROM public.lesson_members lm
   WHERE lm.lesson_id=p_lesson AND lm.student_id=p_student
 )
$$;

CREATE FUNCTION public.pp474_live_member(p_session uuid,p_student uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=''
AS $$
 SELECT EXISTS (
   SELECT 1 FROM public.live_sessions s
   LEFT JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
   WHERE s.id=p_session AND (s.calendar_lesson_id IS NULL OR
     (l.id IS NOT NULL AND (l.group_id IS NULL OR public.pp474_lesson_member(l.id,l.student_id,p_student,true))))
 )
$$;
REVOKE ALL ON FUNCTION public.pp474_lesson_member(bigint,uuid,uuid,boolean),
 public.pp474_live_member(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Preserve installed event allowlists, payload filtering, signatures and ACLs.
-- Fail atomically on unexpected definitions. Topic issuance, dispatch and
-- receive all resolve platform_live_actor; check outbound recipients separately.
DO $patch$
DECLARE
 item record;
 target regprocedure;
 original text;
 replacement text;
 portal_rule constant text := '(l.student_id=st.id OR EXISTS(SELECT 1 FROM public.lesson_members lm WHERE lm.lesson_id=l.id AND lm.student_id=st.id))';
BEGIN
 FOR item IN SELECT * FROM (VALUES
   ('public.get_public_student_lesson_material(uuid,bigint)',portal_rule,1),
   ('public.platform_live_actor(uuid,uuid)','AND NOT st.archived',1),
   ('public.platform_live_can_receive(text)','AND NOT st.archived',1),
   ('public.platform_live_dispatch(uuid,uuid,text,jsonb,uuid)','AND NOT st.archived',1),
   ('public.send_student_realtime_event(uuid,uuid,jsonb)','AND st.archived = false',2),
   ('public.get_student_realtime_channel(uuid,uuid)','AND st.archived = false',1),
   ('public.can_receive_student_realtime(text)','AND st.archived = false',1),
   ('public.send_teacher_realtime_event(uuid,jsonb)','AND st.archived = false',1),
   ('public.send_teacher_realtime_event_to_student(uuid,uuid,jsonb)','AND st.archived = false',1)
 ) AS patches(signature,anchor,expected)
 LOOP
   target:=item.signature::regprocedure;
   SELECT pg_get_functiondef(oid) INTO STRICT original FROM pg_proc WHERE oid=target AND prosecdef;
   IF (length(original)-length(replace(original,item.anchor,''))) <> item.expected*length(item.anchor)
      OR strpos(original,'public.pp474_')>0 THEN
     RAISE EXCEPTION 'Unexpected definition for %',target;
   END IF;
   replacement:=CASE WHEN item.anchor=portal_rule THEN $rule$public.pp474_lesson_member(l.id,l.student_id,st.id,s.status='active' AND l.group_id IS NOT NULL)$rule$
     ELSE item.anchor || ' AND public.pp474_live_member(lp.session_id,st.id)' END;
   EXECUTE replace(original,item.anchor,replacement);
 END LOOP;
 FOREACH target IN ARRAY ARRAY['public.platform_live_topic(uuid,uuid)'::regprocedure,
                               'public.platform_live_receive(uuid,uuid,text,uuid)'::regprocedure]
 LOOP
   IF strpos(pg_get_functiondef(target),'public.platform_live_actor(')=0 THEN
     RAISE EXCEPTION 'Missing live actor check for %',target;
   END IF;
 END LOOP;
END $patch$;
COMMIT;

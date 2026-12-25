-- Two clients have already joined. Remove only calendar membership.
BEGIN;
DO $test$
DECLARE
 teacher uuid:=gen_random_uuid(); removed uuid:=gen_random_uuid(); kept uuid:=gen_random_uuid();
 sid uuid:=gen_random_uuid(); old_token uuid:=gen_random_uuid(); kept_token uuid:=gen_random_uuid();
 topic text; legacy_topic text; queued uuid; delivered uuid;
 ev constant text:='lesson-navigation';
 answer constant jsonb:='{"type":"live-answer","key":"gap","value":"hello"}';
BEGIN
 INSERT INTO auth.users(id,email) VALUES(teacher,'group@example.test');
 INSERT INTO public.students(id,teacher_id) VALUES(removed,teacher),(kept,teacher);
 -- Stale direct ID must never confer group access.
 INSERT INTO public.lessons(id,teacher_id,group_id,student_id) VALUES(474,teacher,gen_random_uuid(),removed);
 INSERT INTO public.lesson_members VALUES(474,removed),(474,kept);
 INSERT INTO public.live_sessions VALUES(sid,teacher,'active',474);
 INSERT INTO public.live_session_participants VALUES(sid,removed),(sid,kept);
 INSERT INTO public.student_portal_access VALUES(removed,teacher,old_token),(kept,teacher,kept_token);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 PERFORM set_config('request.jwt.claim.sub',teacher::text,true);
 PERFORM public.platform_live_topic(sid);
 topic:=public.platform_live_topic(sid,old_token)||':'||ev;
 PERFORM public.platform_live_topic(sid,kept_token);
 legacy_topic:=public.get_student_realtime_channel(sid,old_token);
 IF NOT public.platform_live_can_receive(topic) OR NOT public.can_receive_student_realtime(legacy_topic)
    OR NOT public.get_public_student_lesson_material(removed,474) THEN RAISE EXCEPTION 'Missing positive control'; END IF;
 TRUNCATE realtime.fixture_delivery;
 PERFORM public.platform_live_dispatch(sid,NULL,ev,answer,removed);
 SELECT (payload->>'event_id')::uuid INTO STRICT queued FROM realtime.fixture_delivery;
 IF public.platform_live_receive(sid,old_token,ev,queued)->>'value' IS DISTINCT FROM 'hello' THEN RAISE EXCEPTION 'Initial delivery failed'; END IF;
 DELETE FROM public.lesson_members WHERE student_id=removed AND lesson_id=474;
 IF public.platform_live_can_receive(topic) OR public.can_receive_student_realtime(legacy_topic)
    OR public.get_public_student_lesson_material(removed,474) THEN RAISE EXCEPTION 'Stale membership'; END IF;
 BEGIN
  PERFORM public.platform_live_topic(sid,old_token);
  RAISE EXCEPTION 'Rejoin allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.get_student_realtime_channel(sid,old_token);
  RAISE EXCEPTION 'Legacy rejoin allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF NOT public.platform_live_can_receive(public.platform_live_topic(sid,kept_token)||':'||ev) THEN
  RAISE EXCEPTION 'Remaining member cannot reconnect';
 END IF;
 BEGIN
  PERFORM public.platform_live_receive(sid,old_token,ev,queued);
  RAISE EXCEPTION 'Read of queued event allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.platform_live_dispatch(sid,old_token,ev,answer);
  RAISE EXCEPTION 'Removed sender allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.send_student_realtime_event(sid,old_token,answer);
  RAISE EXCEPTION 'Legacy sender allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.send_teacher_realtime_event_to_student(sid,removed,answer);
  RAISE EXCEPTION 'Legacy target allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 TRUNCATE realtime.fixture_delivery;
 PERFORM public.send_teacher_realtime_event(sid,'{"type":"teacher-position"}');
 PERFORM public.platform_live_dispatch(sid,NULL,ev,answer,removed);
 IF EXISTS(SELECT FROM realtime.fixture_delivery) THEN RAISE EXCEPTION 'Removed recipient targeted'; END IF;
 PERFORM public.platform_live_dispatch(sid,NULL,ev,answer,kept);
 SELECT (payload->>'event_id')::uuid INTO STRICT delivered FROM realtime.fixture_delivery;
 IF public.platform_live_receive(sid,kept_token,ev,delivered)->>'value' IS DISTINCT FROM 'hello' THEN RAISE EXCEPTION 'Remaining member lost delivery'; END IF;
 UPDATE public.live_sessions SET status='completed' WHERE id=sid;
 IF NOT public.get_public_student_lesson_material(removed,474) THEN RAISE EXCEPTION 'Historical predicate changed'; END IF;
 UPDATE public.lessons SET group_id=NULL WHERE id=474;
 UPDATE public.live_sessions SET status='active' WHERE id=sid;
 PERFORM public.platform_live_topic(sid,old_token);
 IF NOT public.get_public_student_lesson_material(removed,474) THEN RAISE EXCEPTION 'Individual access changed'; END IF;
END $test$;
ROLLBACK;

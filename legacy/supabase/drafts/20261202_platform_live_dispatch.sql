-- After the core administration draft. This topic carries only server broadcasts.
BEGIN;
CREATE TABLE public.platform_live_topics (
 session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
 student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
 portal_token uuid,
 channel_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 UNIQUE NULLS NOT DISTINCT(session_id,student_id),
 CHECK ((student_id IS NULL)=(portal_token IS NULL))
);
ALTER TABLE public.platform_live_topics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_live_topics FROM PUBLIC,anon,authenticated,service_role;
CREATE UNLOGGED TABLE public.platform_live_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 channel_id uuid NOT NULL,
 event text NOT NULL,
 payload jsonb NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '30 seconds')
);
CREATE INDEX platform_live_motion_latest_idx ON public.platform_live_events(channel_id) WHERE event='pointer-motion';
CREATE INDEX platform_live_events_expiry_idx ON public.platform_live_events(expires_at);
ALTER TABLE public.platform_live_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_live_events FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.platform_live_actor(p_session_id uuid,p_token uuid)
RETURNS TABLE(teacher_id uuid,student_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT ls.teacher_id,NULL::uuid FROM public.live_sessions ls
 WHERE p_token IS NULL AND ls.id=p_session_id AND ls.status='active' AND ls.teacher_id=auth.uid()
 AND public.platform_teacher_access_mode()='active'
 UNION ALL
 SELECT ls.teacher_id,st.id FROM public.live_sessions ls
 JOIN public.live_session_participants lp ON lp.session_id=ls.id
 JOIN public.students st ON st.id=lp.student_id AND st.teacher_id=ls.teacher_id
 JOIN public.student_portal_access a ON a.student_id=st.id AND a.teacher_id=ls.teacher_id
 WHERE p_token IS NOT NULL AND a.access_token=p_token AND ls.id=p_session_id AND ls.status='active' AND NOT st.archived
 AND (auth.role() IS DISTINCT FROM 'authenticated' OR public.platform_teacher_access_mode()='active')
$$;
REVOKE ALL ON FUNCTION public.platform_live_actor(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.platform_live_topic(p_session_id uuid,p_token uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE actor record; topic_id uuid;
BEGIN
 SELECT * INTO actor FROM public.platform_live_actor(p_session_id,p_token);
 IF NOT FOUND OR (actor.student_id IS NULL AND public.platform_teacher_access_mode()<>'active') THEN
  RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.platform_live_topics AS t(session_id,student_id,portal_token) VALUES(p_session_id,actor.student_id,p_token)
 ON CONFLICT(session_id,student_id) DO UPDATE SET portal_token=excluded.portal_token,channel_id=gen_random_uuid()
 WHERE t.portal_token IS DISTINCT FROM excluded.portal_token;
 SELECT channel_id INTO STRICT topic_id FROM public.platform_live_topics
 WHERE session_id=p_session_id AND student_id IS NOT DISTINCT FROM actor.student_id;
 RETURN 'platform-v1:'||topic_id::text;
END $$;

CREATE FUNCTION public.platform_live_can_receive(p_topic text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT EXISTS(
  SELECT 1 FROM public.platform_live_topics t JOIN public.live_sessions ls ON ls.id=t.session_id AND ls.status='active'
  WHERE p_topic IN ('platform-v1:'||t.channel_id::text||':lesson-navigation','platform-v1:'||t.channel_id::text||':finish-sync','platform-v1:'||t.channel_id::text||':pointer-sync','platform-v1:'||t.channel_id::text||':pointer-motion') AND
   ((t.student_id IS NULL AND ls.teacher_id=auth.uid() AND public.platform_teacher_access_mode()='active')
   OR (t.student_id IS NOT NULL AND EXISTS(
    SELECT 1 FROM public.live_session_participants lp JOIN public.students st ON st.id=lp.student_id
    JOIN public.student_portal_access a ON a.student_id=st.id AND a.teacher_id=st.teacher_id AND a.access_token=t.portal_token
    WHERE lp.session_id=t.session_id AND st.id=t.student_id AND st.teacher_id=ls.teacher_id AND NOT st.archived
   )))
 )
$$;

CREATE FUNCTION public.platform_live_enabled(p_teacher_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT coalesce((SELECT access_status='active' OR (access_status='paused' AND coalesce(pause_until<=now(),false))
  FROM public.platform_teacher_controls WHERE teacher_id=p_teacher_id),true)
$$;
REVOKE ALL ON FUNCTION public.platform_live_enabled(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.platform_live_dispatch(p_session_id uuid,p_token uuid,p_event text,p_payload jsonb,p_target uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE actor record; target record; kind text:=p_payload->>'type'; event_id uuid; message jsonb;
BEGIN
 SELECT * INTO actor FROM public.platform_live_actor(p_session_id,p_token);
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 -- Serialize dispatch and blocking with the same teacher lock as the admin RPC.
 PERFORM pg_advisory_xact_lock(hashtextextended(actor.teacher_id::text,0));
 SELECT * INTO actor FROM public.platform_live_actor(p_session_id,p_token);
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 IF NOT public.platform_live_enabled(actor.teacher_id) THEN RAISE EXCEPTION 'Live dispatch unavailable' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>65536 OR kind IS NULL
  OR p_event IS NULL OR NOT (
   (p_event='lesson-navigation' AND (
    (actor.student_id IS NULL AND kind IN ('request-student-position','teacher-position','live-answer','reset-exercise','filler'))
    OR (actor.student_id IS NOT NULL AND kind IN ('student-position','live-answer','bingo-turn','memory-turn'))
   ))
   OR (p_event='finish-sync' AND (
    (actor.student_id IS NULL AND kind IN ('prepare','cancel','completed')) OR (actor.student_id IS NOT NULL AND kind='ready')
   ))
   OR (p_event='pointer-motion' AND kind='pointer')
   OR (p_event='pointer-sync' AND kind IN ('pointer','annotations','annotations-preview','request-annotations'))
  ) THEN RAISE EXCEPTION 'Invalid live event' USING ERRCODE='22023'; END IF;
 IF actor.student_id IS NULL AND p_event='lesson-navigation' AND kind IN ('live-answer','reset-exercise') AND p_target IS NULL THEN
  RAISE EXCEPTION 'Recipient required' USING ERRCODE='22023';
 END IF;
 PERFORM public.check_live_realtime_rate(p_session_id,coalesce(actor.student_id,actor.teacher_id),CASE WHEN actor.student_id IS NULL THEN 'teacher' ELSE 'student' END);
 DELETE FROM public.platform_live_events WHERE id IN (SELECT id FROM public.platform_live_events WHERE expires_at<clock_timestamp() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED);
 message:=(p_payload-'studentId'-'participant'-'role')||jsonb_build_object('studentId',actor.student_id,'participant',actor.student_id,'role',CASE WHEN actor.student_id IS NULL THEN 'teacher' ELSE 'student' END);
 FOR target IN
  SELECT t.channel_id FROM public.platform_live_topics t
  WHERE t.session_id=p_session_id AND (
   (actor.student_id IS NOT NULL AND t.student_id IS NULL)
   OR (actor.student_id IS NULL AND t.student_id IS NOT NULL AND (p_target IS NULL OR t.student_id=p_target)
    AND EXISTS(SELECT 1 FROM public.live_session_participants lp JOIN public.students st ON st.id=lp.student_id
    JOIN public.student_portal_access a ON a.student_id=st.id AND a.teacher_id=st.teacher_id AND a.access_token=t.portal_token
    WHERE lp.session_id=p_session_id AND st.id=t.student_id AND st.teacher_id=actor.teacher_id AND NOT st.archived))
  )
 LOOP
  IF p_event='pointer-motion' THEN
   DELETE FROM public.platform_live_events WHERE channel_id=target.channel_id AND event=p_event;
  END IF;
  INSERT INTO public.platform_live_events(channel_id,event,payload) VALUES(target.channel_id,p_event,message) RETURNING id INTO event_id;
  PERFORM realtime.send(jsonb_build_object('event_id',event_id),p_event,'platform-v1:'||target.channel_id::text||':'||p_event,true);
 END LOOP;
END $$;

CREATE FUNCTION public.platform_live_receive(p_session_id uuid,p_token uuid,p_event text,p_event_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE actor record; message jsonb;
BEGIN
 SELECT * INTO actor FROM public.platform_live_actor(p_session_id,p_token);
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended(actor.teacher_id::text,0));
 SELECT * INTO actor FROM public.platform_live_actor(p_session_id,p_token);
 IF NOT FOUND OR NOT public.platform_live_enabled(actor.teacher_id) THEN RAISE EXCEPTION 'Live receive unavailable' USING ERRCODE='42501'; END IF;
 SELECT e.payload INTO message FROM public.platform_live_events e JOIN public.platform_live_topics t ON t.channel_id=e.channel_id
 WHERE e.id=p_event_id AND e.event=p_event AND e.expires_at>clock_timestamp() AND t.session_id=p_session_id
 AND t.student_id IS NOT DISTINCT FROM actor.student_id AND t.portal_token IS NOT DISTINCT FROM p_token;
 RETURN message;
END $$;

REVOKE ALL ON FUNCTION public.platform_live_topic(uuid,uuid),public.platform_live_can_receive(text),public.platform_live_dispatch(uuid,uuid,text,jsonb,uuid),public.platform_live_receive(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.platform_live_topic(uuid,uuid),public.platform_live_can_receive(text),public.platform_live_dispatch(uuid,uuid,text,jsonb,uuid),public.platform_live_receive(uuid,uuid,text,uuid) TO anon,authenticated;
CREATE POLICY pp_guarded_live_receive ON realtime.messages FOR SELECT TO anon,authenticated
 USING(extension='broadcast' AND public.platform_live_can_receive(realtime.topic()));
CREATE POLICY pp_guarded_live_no_client_send ON realtime.messages AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(coalesce(realtime.topic(),'') NOT LIKE 'platform-v1:%');
COMMIT;

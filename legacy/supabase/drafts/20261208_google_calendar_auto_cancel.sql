-- Staging draft. Automatic free cancellation only; no activation or data writes on installation.
BEGIN;
CREATE FUNCTION public.pp_google_calendar_auto_cancel(p_teacher uuid,p_connection uuid,p_calendar text,p_generation bigint,p_cancel jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 m google_calendar_private.teacher_calendar_mode;
 k google_calendar_private.lesson_links;
 l public.lessons;
 updated_lesson public.lessons;
 old_start timestamptz;
BEGIN
 IF p_teacher IS NULL OR p_connection IS NULL OR COALESCE(p_calendar,'')='' OR jsonb_typeof(p_cancel) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid cancellation'; END IF;
 -- Same per-teacher lock as platform access updates; never wait on admin work.
 IF NOT pg_try_advisory_xact_lock(hashtextextended(p_teacher::text,0)) THEN RAISE EXCEPTION 'Account busy' USING ERRCODE='55P03'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_teacher_controls c WHERE c.teacher_id=p_teacher AND (c.access_status='blocked' OR (c.access_status='paused' AND (c.pause_until IS NULL OR c.pause_until>clock_timestamp())))) THEN
  RAISE EXCEPTION 'Account inactive' USING ERRCODE='42501';
 END IF;
 SELECT * INTO m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=p_teacher FOR UPDATE NOWAIT;
 IF NOT FOUND OR m.generation IS DISTINCT FROM p_generation OR m.mode<>'google' OR m.setup<>'active'
  OR m.health NOT IN ('ready','unavailable') OR m.connection_id IS DISTINCT FROM p_connection OR m.calendar_id IS DISTINCT FROM p_calendar THEN
  RAISE EXCEPTION 'Stale cancellation generation' USING ERRCODE='40001';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM google_calendar_private.oauth_grants g JOIN google_calendar_private.connections c ON c.google_subject=g.google_subject AND c.teacher_id=g.teacher_id WHERE g.teacher_id=p_teacher AND c.id=m.connection_id) THEN RAISE EXCEPTION 'Missing grant' USING ERRCODE='40001'; END IF;
 LOCK TABLE public.lessons IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE public.live_sessions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO k FROM google_calendar_private.lesson_links WHERE teacher_id=p_teacher AND connection_id=m.connection_id AND calendar_id=m.calendar_id AND lesson_id=(p_cancel->>'lessonId')::bigint FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing link' USING ERRCODE='40001'; END IF;
 IF k.google_event_id IS DISTINCT FROM p_cancel->>'eventId' OR k.occurrence_key IS DISTINCT FROM p_cancel->>'occurrenceKey'
  OR k.last_google_etag IS DISTINCT FROM p_cancel->>'oldEtag'
  OR k.last_synced_start_ms IS DISTINCT FROM (p_cancel->>'oldStartMs')::bigint
  OR k.last_synced_duration IS DISTINCT FROM (p_cancel->>'oldDuration')::integer
 THEN RAISE EXCEPTION 'Stale link baseline' USING ERRCODE='40001'; END IF;
 SELECT * INTO l FROM public.lessons WHERE id=k.lesson_id AND teacher_id=p_teacher FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing lesson' USING ERRCODE='40001'; END IF;
 IF l.student_id IS DISTINCT FROM (p_cancel->>'studentId')::uuid OR l.student_id IS NULL OR l.group_id IS NOT NULL OR l.status IS DISTINCT FROM 'pending'
  OR l.duration IS DISTINCT FROM k.last_synced_duration OR EXISTS(SELECT 1 FROM public.live_sessions s WHERE s.calendar_lesson_id=l.id)
 THEN RAISE EXCEPTION 'Protected lesson' USING ERRCODE='40001'; END IF;
 PERFORM 1 FROM public.students s WHERE s.id=l.student_id AND s.teacher_id=p_teacher AND s.archived IS NOT TRUE FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Inactive student' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM google_calendar_private.bindings b WHERE b.teacher_id=p_teacher AND b.connection_id=m.connection_id AND b.calendar_id=m.calendar_id AND b.kind=p_cancel->>'kind' AND b.google_id=p_cancel->>'googleId' AND b.student_id=l.student_id AND NOT b.ignored) THEN RAISE EXCEPTION 'Stale binding' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names tz WHERE tz.name=l.timezone) OR l.time IS NULL OR l.time !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' THEN RAISE EXCEPTION 'Invalid local slot' USING ERRCODE='40001'; END IF;
 old_start:=(l.date+l.time::time) AT TIME ZONE l.timezone;
 IF old_start<=clock_timestamp() OR extract(epoch FROM old_start)*1000 IS DISTINCT FROM k.last_synced_start_ms THEN RAISE EXCEPTION 'Invalid or locally edited slot' USING ERRCODE='40001'; END IF;
 -- Native finance uses status, not deletion or tariff zeroing.
 UPDATE public.lessons SET status='cancelled_free' WHERE id=l.id AND teacher_id=p_teacher RETURNING * INTO STRICT updated_lesson;
 IF to_jsonb(updated_lesson)-'status' IS DISTINCT FROM to_jsonb(l)-'status' OR updated_lesson.status IS DISTINCT FROM 'cancelled_free' THEN RAISE EXCEPTION 'Unexpected cancellation side effect' USING ERRCODE='40001'; END IF;
 -- Keep the link and last confirmed schedule. Tombstone may lack an etag.
 -- Never fabricate a revision or revive a cancelled lesson automatically.
 UPDATE google_calendar_private.teacher_calendar_mode SET generation=generation+1 WHERE teacher_id=p_teacher;
 RETURN jsonb_build_object('lessonId',l.id::text,'generation',m.generation+1,'cancelled',1,'status','cancelled_free');
END $$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_auto_cancel(uuid,uuid,text,bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_auto_cancel(uuid,uuid,text,bigint,jsonb) TO service_role;
COMMIT;

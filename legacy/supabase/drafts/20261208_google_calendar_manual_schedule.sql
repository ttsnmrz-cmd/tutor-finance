-- Staging pilot only, additive migration after 20261208_google_calendar_manual_move.sql.
-- Separate RPC prevents a new Edge revision from writing via an old SQL contract.
-- No data is updated by applying this file. No cron, no activation.
BEGIN;
CREATE FUNCTION public.pp_google_calendar_manual_schedule(p_teacher uuid,p_generation bigint,p_move jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 m google_calendar_private.teacher_calendar_mode;
 k google_calendar_private.lesson_links;
 l public.lessons;
 updated_lesson public.lessons;
 new_duration integer;
 old_start timestamptz;
 new_start timestamptz;
 new_ms bigint;
BEGIN
 IF p_teacher IS NULL OR jsonb_typeof(p_move) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid move'; END IF;
 m:=google_calendar_private.lock_mode(p_teacher);
 IF m.generation IS DISTINCT FROM p_generation OR m.mode<>'native' OR m.setup<>'authorized' OR m.connection_id IS NULL THEN
  RAISE EXCEPTION 'Stale move generation' USING ERRCODE='40001';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM google_calendar_private.oauth_grants g JOIN google_calendar_private.connections c ON c.google_subject=g.google_subject AND c.teacher_id=g.teacher_id WHERE g.teacher_id=p_teacher AND c.id=m.connection_id) THEN RAISE EXCEPTION 'Missing grant' USING ERRCODE='40001'; END IF;
 -- Pilot serializes against native lesson writes and new live sessions.
 -- NOWAIT: contention fails closed rather than delaying ordinary teaching.
 LOCK TABLE public.lessons IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE public.live_sessions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO k FROM google_calendar_private.lesson_links WHERE teacher_id=p_teacher AND connection_id=m.connection_id AND calendar_id=m.calendar_id AND lesson_id=(p_move->>'lessonId')::bigint FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing link' USING ERRCODE='40001'; END IF;
 IF k.google_event_id IS DISTINCT FROM p_move->>'eventId' OR k.occurrence_key IS DISTINCT FROM p_move->>'occurrenceKey'
   OR k.last_google_etag IS DISTINCT FROM p_move->>'oldEtag'
   OR k.last_synced_start_ms IS DISTINCT FROM (p_move->>'oldStartMs')::bigint
   OR k.last_synced_duration IS DISTINCT FROM (p_move->>'oldDuration')::integer
   OR k.meet_url IS DISTINCT FROM p_move->>'meetUrl'
   OR COALESCE(p_move->>'newEtag','')='' OR k.last_google_etag=p_move->>'newEtag'
 THEN RAISE EXCEPTION 'Stale link baseline' USING ERRCODE='40001'; END IF;
 SELECT * INTO l FROM public.lessons WHERE id=k.lesson_id AND teacher_id=p_teacher FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing lesson' USING ERRCODE='40001'; END IF;
 IF l.student_id IS DISTINCT FROM (p_move->>'studentId')::uuid OR l.student_id IS NULL
   OR l.group_id IS NOT NULL OR l.status IS DISTINCT FROM 'pending'
   OR l.duration IS DISTINCT FROM k.last_synced_duration
   OR EXISTS(SELECT 1 FROM public.live_sessions s WHERE s.calendar_lesson_id=l.id)
 THEN RAISE EXCEPTION 'Protected lesson' USING ERRCODE='40001'; END IF;
 PERFORM 1 FROM public.students s WHERE s.id=l.student_id AND s.teacher_id=p_teacher AND s.archived IS NOT TRUE FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Inactive student' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM google_calendar_private.bindings b WHERE b.teacher_id=p_teacher AND b.connection_id=m.connection_id AND b.calendar_id=m.calendar_id AND b.kind=p_move->>'kind' AND b.google_id=p_move->>'googleId' AND b.student_id=l.student_id AND NOT b.ignored) THEN RAISE EXCEPTION 'Stale binding' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names tz WHERE tz.name=l.timezone) OR l.time IS NULL OR l.time !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' THEN RAISE EXCEPTION 'Invalid local slot' USING ERRCODE='40001'; END IF;
 old_start:=(l.date+l.time::time) AT TIME ZONE l.timezone;
 new_ms:=(p_move->>'newStartMs')::bigint;
 new_start:=to_timestamp(new_ms/1000.0);
 new_duration:=(p_move->>'newDuration')::integer;
 IF old_start<=clock_timestamp() OR extract(epoch FROM old_start)*1000 IS DISTINCT FROM k.last_synced_start_ms
  OR new_ms IS NULL OR new_ms%60000<>0 OR new_start<=clock_timestamp()
  OR new_start>clock_timestamp()+interval '60 days'
  OR new_duration IS NULL OR new_duration NOT BETWEEN 1 AND 1440
  OR (new_start=old_start AND new_duration=l.duration)
 THEN RAISE EXCEPTION 'Invalid or locally edited slot' USING ERRCODE='40001'; END IF;
 -- Compare all relevant native rows, including cancelled/group rows.
 IF EXISTS(
  SELECT 1 FROM public.lessons other
  LEFT JOIN pg_catalog.pg_timezone_names tz ON tz.name=other.timezone
  CROSS JOIN LATERAL (SELECT CASE WHEN tz.name IS NOT NULL AND other.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' THEN (other.date+other.time::time) AT TIME ZONE tz.name END AS starts) x
  WHERE other.teacher_id=p_teacher AND other.id<>l.id
   AND (other.date BETWEEN (new_start AT TIME ZONE 'UTC')::date-2 AND (new_start AT TIME ZONE 'UTC')::date+2 OR other.duration>1440)
   AND (x.starts IS NULL OR other.duration IS NULL OR other.duration<=0 OR (x.starts<new_start+make_interval(mins=>new_duration) AND new_start<x.starts+make_interval(mins=>other.duration)))
 ) THEN RAISE EXCEPTION 'Overlapping local lesson' USING ERRCODE='40001'; END IF;
 -- A duration-only edit preserves the original wall-time representation.
 IF new_start=old_start THEN
  UPDATE public.lessons SET duration=new_duration WHERE id=l.id AND teacher_id=p_teacher RETURNING * INTO STRICT updated_lesson;
 ELSIF new_duration=l.duration THEN
  UPDATE public.lessons SET date=(new_start AT TIME ZONE 'UTC')::date,time=to_char(new_start AT TIME ZONE 'UTC','HH24:MI'),timezone='UTC' WHERE id=l.id AND teacher_id=p_teacher RETURNING * INTO STRICT updated_lesson;
 ELSE
  UPDATE public.lessons SET date=(new_start AT TIME ZONE 'UTC')::date,time=to_char(new_start AT TIME ZONE 'UTC','HH24:MI'),timezone='UTC',duration=new_duration WHERE id=l.id AND teacher_id=p_teacher RETURNING * INTO STRICT updated_lesson;
 END IF;
 IF updated_lesson.price IS DISTINCT FROM l.price OR updated_lesson.status IS DISTINCT FROM l.status
  OR updated_lesson.student_id IS DISTINCT FROM l.student_id OR updated_lesson.series_id IS DISTINCT FROM l.series_id
  OR updated_lesson.duration IS DISTINCT FROM new_duration
  OR ((updated_lesson.date+updated_lesson.time::time) AT TIME ZONE updated_lesson.timezone) IS DISTINCT FROM new_start
 THEN RAISE EXCEPTION 'Unexpected schedule side effect' USING ERRCODE='40001'; END IF;
 UPDATE google_calendar_private.lesson_links SET last_google_etag=p_move->>'newEtag',last_synced_start_ms=new_ms,last_synced_duration=new_duration WHERE connection_id=m.connection_id AND lesson_id=l.id;
 UPDATE google_calendar_private.teacher_calendar_mode SET generation=generation+1 WHERE teacher_id=p_teacher;
 RETURN jsonb_build_object('lessonId',l.id::text,'oldStartMs',k.last_synced_start_ms,'newStartMs',new_ms,'generation',m.generation+1,'updated',1,'moved',CASE WHEN new_start<>old_start THEN 1 ELSE 0 END,'oldDuration',k.last_synced_duration,'newDuration',new_duration);
END $$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_manual_schedule(uuid,bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_manual_schedule(uuid,bigint,jsonb) TO service_role;
COMMIT;

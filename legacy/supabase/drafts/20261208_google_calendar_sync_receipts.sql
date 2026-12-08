-- Staging only. Apply after auto schedule, auto cancel and suppressions.
-- Durable receipts are committed with successful mutations; no backfill or activation.
BEGIN;
CREATE TABLE google_calendar_private.sync_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 connection_id uuid NOT NULL,
 generation bigint NOT NULL,
 kind text NOT NULL CHECK(kind IN ('rescheduled','duration_changed','cancelled_free')),
 lesson_id bigint NOT NULL,
 student_name text,
 series_id uuid,
 old_start_ms bigint NOT NULL,
 new_start_ms bigint,
 old_duration integer NOT NULL,
 new_duration integer,
 original_price numeric,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 acknowledged_at timestamptz,
 UNIQUE(teacher_id,connection_id,generation)
);
ALTER TABLE google_calendar_private.sync_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON google_calendar_private.sync_receipts FROM PUBLIC,anon,authenticated;
CREATE INDEX sync_receipts_unread_idx ON google_calendar_private.sync_receipts(teacher_id,created_at,id) WHERE acknowledged_at IS NULL;

-- Only the authenticated teacher can read their own receipts. A receipt survives
-- deleting its lesson; current status is joined at read time, never inferred.
CREATE FUNCTION public.pp_google_calendar_unread_receipts(p_limit integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); result jsonb;
BEGIN
 IF actor IS NULL OR public.platform_teacher_access_mode() IS DISTINCT FROM 'active' THEN
  RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
 END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid limit' USING ERRCODE='22023'; END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q."createdAt",q.id),'[]'::jsonb) INTO result FROM (
  SELECT r.id,r.kind,r.lesson_id::text AS "lessonId",r.student_name AS "studentName",r.series_id AS "seriesId",
   r.old_start_ms AS "oldStartMs",r.new_start_ms AS "newStartMs",r.old_duration AS "oldDuration",r.new_duration AS "newDuration",
   r.original_price AS "originalPrice",r.created_at AS "createdAt",
   l.status AS "currentStatus",l.price AS "currentPrice",l.id IS NULL AS "lessonDeleted"
  FROM google_calendar_private.sync_receipts r LEFT JOIN public.lessons l ON l.id=r.lesson_id AND l.teacher_id=actor
  WHERE r.teacher_id=actor AND r.acknowledged_at IS NULL ORDER BY r.created_at,r.id LIMIT p_limit
 ) q;
 RETURN result;
END $$;
CREATE FUNCTION public.pp_google_calendar_ack_receipts(p_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); changed integer;
BEGIN
 IF actor IS NULL OR public.platform_teacher_access_mode() IS DISTINCT FROM 'active' THEN
  RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
 END IF;
 IF p_ids IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid selection' USING ERRCODE='22023'; END IF;
 UPDATE google_calendar_private.sync_receipts SET acknowledged_at=clock_timestamp()
 WHERE teacher_id=actor AND acknowledged_at IS NULL AND id=ANY(p_ids);
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_unread_receipts(integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pp_google_calendar_ack_receipts(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_unread_receipts(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_ack_receipts(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.pp_google_calendar_auto_schedule(p_teacher uuid,p_connection uuid,p_calendar text,p_generation bigint,p_move jsonb)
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
 IF p_teacher IS NULL OR p_connection IS NULL OR COALESCE(p_calendar,'')='' OR jsonb_typeof(p_move) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid move'; END IF;
 -- Same per-teacher lock as platform access updates; never wait on admin work.
 IF NOT pg_try_advisory_xact_lock(hashtextextended(p_teacher::text,0)) THEN RAISE EXCEPTION 'Account busy' USING ERRCODE='55P03'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_teacher_controls c WHERE c.teacher_id=p_teacher AND (c.access_status='blocked' OR (c.access_status='paused' AND (c.pause_until IS NULL OR c.pause_until>clock_timestamp())))) THEN
  RAISE EXCEPTION 'Account inactive' USING ERRCODE='42501';
 END IF;
 SELECT * INTO m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=p_teacher FOR UPDATE NOWAIT;
 IF NOT FOUND OR m.generation IS DISTINCT FROM p_generation OR m.mode<>'google' OR m.setup<>'active'
  OR m.health NOT IN ('ready','unavailable') OR m.connection_id IS DISTINCT FROM p_connection OR m.calendar_id IS DISTINCT FROM p_calendar THEN
  RAISE EXCEPTION 'Stale move generation' USING ERRCODE='40001';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM google_calendar_private.oauth_grants g JOIN google_calendar_private.connections c ON c.google_subject=g.google_subject AND c.teacher_id=g.teacher_id WHERE g.teacher_id=p_teacher AND c.id=m.connection_id) THEN RAISE EXCEPTION 'Missing grant' USING ERRCODE='40001'; END IF;
 -- Until a shared per-teacher native write lock exists, serialize against lesson and live-session writes.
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
  LEFT JOIN pg_catalog.pg_timezone_names tz ON tz.name=COALESCE(other.timezone,'Europe/Minsk')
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
 IF (to_jsonb(updated_lesson)-ARRAY['date','time','timezone','duration']) IS DISTINCT FROM (to_jsonb(l)-ARRAY['date','time','timezone','duration'])
  OR updated_lesson.duration IS DISTINCT FROM new_duration
  OR ((updated_lesson.date+updated_lesson.time::time) AT TIME ZONE updated_lesson.timezone) IS DISTINCT FROM new_start
 THEN RAISE EXCEPTION 'Unexpected schedule side effect' USING ERRCODE='40001'; END IF;
 UPDATE google_calendar_private.lesson_links SET last_google_etag=p_move->>'newEtag',last_synced_start_ms=new_ms,last_synced_duration=new_duration WHERE connection_id=m.connection_id AND lesson_id=l.id;
 INSERT INTO google_calendar_private.sync_receipts(teacher_id,connection_id,generation,kind,lesson_id,student_name,series_id,old_start_ms,new_start_ms,old_duration,new_duration,original_price)
 VALUES(p_teacher,m.connection_id,m.generation+1,CASE WHEN new_start<>old_start THEN 'rescheduled' ELSE 'duration_changed' END,l.id,l.student,l.series_id,k.last_synced_start_ms,new_ms,k.last_synced_duration,new_duration,l.price);
 UPDATE google_calendar_private.teacher_calendar_mode SET generation=generation+1 WHERE teacher_id=p_teacher;
 RETURN jsonb_build_object('lessonId',l.id::text,'oldStartMs',k.last_synced_start_ms,'newStartMs',new_ms,'generation',m.generation+1,'updated',1,'moved',CASE WHEN new_start<>old_start THEN 1 ELSE 0 END,'oldDuration',k.last_synced_duration,'newDuration',new_duration);
END $$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_auto_schedule(uuid,uuid,text,bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_auto_schedule(uuid,uuid,text,bigint,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.pp_google_calendar_auto_cancel(p_teacher uuid,p_connection uuid,p_calendar text,p_generation bigint,p_cancel jsonb)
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
 INSERT INTO google_calendar_private.sync_receipts(teacher_id,connection_id,generation,kind,lesson_id,student_name,series_id,old_start_ms,old_duration,original_price)
 VALUES(p_teacher,m.connection_id,m.generation+1,'cancelled_free',l.id,l.student,l.series_id,k.last_synced_start_ms,k.last_synced_duration,l.price);
 UPDATE google_calendar_private.teacher_calendar_mode SET generation=generation+1 WHERE teacher_id=p_teacher;
 RETURN jsonb_build_object('lessonId',l.id::text,'generation',m.generation+1,'cancelled',1,'status','cancelled_free');
END $$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_auto_cancel(uuid,uuid,text,bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_auto_cancel(uuid,uuid,text,bigint,jsonb) TO service_role;

COMMIT;

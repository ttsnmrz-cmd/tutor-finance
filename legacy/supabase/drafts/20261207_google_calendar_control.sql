-- Staging only. Apply after 20261207_google_calendar_mapping.sql.
-- All RPCs service-role only; the Edge Function obtains actor from verified Auth.
BEGIN;
CREATE FUNCTION google_calendar_private.lock_mode(p_teacher uuid)
RETURNS google_calendar_private.teacher_calendar_mode
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE m google_calendar_private.teacher_calendar_mode;
BEGIN
 INSERT INTO google_calendar_private.teacher_calendar_mode(teacher_id) VALUES(p_teacher) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=p_teacher FOR UPDATE;
 RETURN m;
END $$;
CREATE FUNCTION public.pp_google_calendar_control(p_teacher uuid,p_action text,p_args jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m google_calendar_private.teacher_calendar_mode;
 g google_calendar_private.oauth_grants;
 pending google_calendar_private.oauth_pending;
 cid uuid;
 generation_expected bigint;
 result jsonb;
 item jsonb;
 local_lesson public.lessons;
 local_start timestamptz;
 import_student public.students;
 imported_id bigint;
 imported_series uuid;
 import_start timestamptz;
 import_duration integer;
BEGIN
 IF p_teacher IS NULL OR jsonb_typeof(p_args)<>'object' THEN RAISE EXCEPTION 'Invalid request'; END IF;
 m:=google_calendar_private.lock_mode(p_teacher);
 IF p_action='status' THEN
   RETURN jsonb_build_object('mode',m.mode,'setup',m.setup,'generation',m.generation,'connectionId',m.connection_id,'calendarId',m.calendar_id,'health',m.health,'lastSyncAt',m.last_sync_at,'onboardingDone',m.onboarding_done);
 END IF;
 generation_expected:=(p_args->>'generation')::bigint;
 IF generation_expected IS DISTINCT FROM m.generation THEN RAISE EXCEPTION 'Stale calendar generation' USING ERRCODE='40001'; END IF;
 IF p_action='native' THEN
   IF m.mode<>'native' OR m.setup<>'not_started' THEN RAISE EXCEPTION 'Disconnect first'; END IF;
   UPDATE google_calendar_private.teacher_calendar_mode SET onboarding_done=true,generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_action='begin' THEN
   -- Expired or consumed attempts may be restarted explicitly. A new
   -- generation invalidates a late callback, even if it is in flight.
   IF m.mode<>'native' OR m.setup NOT IN ('not_started','authorizing') THEN RAISE EXCEPTION 'Disconnect first'; END IF;
   IF EXISTS(SELECT 1 FROM google_calendar_private.oauth_grants WHERE teacher_id=p_teacher) THEN RAISE EXCEPTION 'Disconnect first'; END IF;
   IF (p_args->>'expiresAt')::timestamptz<=now() OR (p_args->>'expiresAt')::timestamptz>now()+interval '11 minutes' THEN RAISE EXCEPTION 'Invalid expiry'; END IF;
   DELETE FROM google_calendar_private.oauth_pending WHERE teacher_id=p_teacher;
   INSERT INTO google_calendar_private.oauth_pending(teacher_id,generation,state_hash,proof_hash,verifier_box,expires_at)
   VALUES(p_teacher,m.generation+1,p_args->>'stateHash',p_args->>'proofHash',p_args->'verifierBox',(p_args->>'expiresAt')::timestamptz);
   UPDATE google_calendar_private.teacher_calendar_mode SET setup='authorizing',onboarding_done=true,generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_action='consume' THEN
   IF m.mode<>'native' OR m.setup<>'authorizing' THEN RETURN NULL; END IF;
   DELETE FROM google_calendar_private.oauth_pending WHERE teacher_id=p_teacher AND generation=m.generation AND state_hash=p_args->>'stateHash' AND proof_hash=p_args->>'proofHash' AND expires_at>now() RETURNING * INTO pending;
   IF NOT FOUND THEN RETURN NULL; END IF;
   RETURN jsonb_build_object('teacherId',p_teacher,'generation',pending.generation,'stateHash',pending.state_hash,'proofHash',pending.proof_hash,'verifierBox',pending.verifier_box,'expiresAt',extract(epoch FROM pending.expires_at)*1000);
 ELSIF p_action='cancel' THEN
   IF m.mode<>'native' OR m.setup<>'authorizing' THEN RETURN NULL; END IF;
   DELETE FROM google_calendar_private.oauth_pending WHERE teacher_id=p_teacher AND generation=m.generation AND state_hash=p_args->>'stateHash' AND proof_hash=p_args->>'proofHash' RETURNING * INTO pending;
   IF NOT FOUND THEN RETURN NULL; END IF;
   UPDATE google_calendar_private.teacher_calendar_mode SET setup='not_started',generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_action='save_grant' THEN
   IF m.mode<>'native' OR m.setup<>'authorizing' OR EXISTS(SELECT 1 FROM google_calendar_private.oauth_pending WHERE teacher_id=p_teacher) THEN RAISE EXCEPTION 'Unexpected callback'; END IF;
   INSERT INTO google_calendar_private.oauth_grants(teacher_id,google_subject,refresh_box) VALUES(p_teacher,p_args->>'googleSubject',p_args->'refreshBox');
   UPDATE google_calendar_private.teacher_calendar_mode SET setup='consented',generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_action='grant' THEN
   IF m.setup NOT IN ('consented','authorized','review_ready','active') THEN RAISE EXCEPTION 'Not connected'; END IF;
   SELECT * INTO STRICT g FROM google_calendar_private.oauth_grants WHERE teacher_id=p_teacher;
   RETURN jsonb_build_object('googleSubject',g.google_subject,'refreshBox',g.refresh_box);
 ELSIF p_action='rotate' THEN
   UPDATE google_calendar_private.oauth_grants SET refresh_box=p_args->'refreshBox',updated_at=now() WHERE teacher_id=p_teacher AND google_subject=p_args->>'googleSubject' AND refresh_box=p_args->'oldRefreshBox';
   IF NOT FOUND THEN RAISE EXCEPTION 'Stale grant' USING ERRCODE='40001'; END IF;
 ELSIF p_action='select' THEN
   IF m.mode<>'native' OR m.setup<>'consented' THEN RAISE EXCEPTION 'Calendar selection not eligible'; END IF;
   SELECT * INTO STRICT g FROM google_calendar_private.oauth_grants WHERE teacher_id=p_teacher;
   INSERT INTO google_calendar_private.connections(teacher_id,google_subject,calendar_id) VALUES(p_teacher,g.google_subject,p_args->>'calendarId')
   ON CONFLICT(teacher_id,google_subject,calendar_id) DO NOTHING;
   SELECT id INTO STRICT cid FROM google_calendar_private.connections WHERE teacher_id=p_teacher AND google_subject=g.google_subject AND calendar_id=p_args->>'calendarId';
   UPDATE google_calendar_private.teacher_calendar_mode SET setup='authorized',connection_id=cid,calendar_id=p_args->>'calendarId',generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_action='mapping_context' THEN
   IF m.setup NOT IN ('authorized','review_ready','active') OR m.connection_id IS NULL THEN RAISE EXCEPTION 'Calendar selection required'; END IF;
   RETURN jsonb_build_object(
    'students',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'teacherId',s.teacher_id,'name',s.name,'price',s.price::text,'archived',false)) FROM public.students s WHERE s.teacher_id=p_teacher AND s.archived IS NOT TRUE),'[]'::jsonb),
    'bindings',COALESCE((SELECT jsonb_agg(jsonb_build_object('teacherId',b.teacher_id,'connectionId',b.connection_id,'calendarId',b.calendar_id,'kind',b.kind,'googleId',b.google_id,'studentId',b.student_id,'ignored',b.ignored)) FROM google_calendar_private.bindings b WHERE b.teacher_id=p_teacher AND b.connection_id=m.connection_id),'[]'::jsonb),
    'links',COALESCE((SELECT jsonb_agg(jsonb_build_object('teacherId',k.teacher_id,'connectionId',k.connection_id,'calendarId',k.calendar_id,'eventId',k.google_event_id,'occurrenceKey',k.occurrence_key,'lessonId',k.lesson_id::text,'lastGoogleEtag',k.last_google_etag,'lastSyncedStartMs',k.last_synced_start_ms,'lastSyncedDuration',k.last_synced_duration,'meetUrl',k.meet_url)) FROM google_calendar_private.lesson_links k WHERE k.teacher_id=p_teacher),'[]'::jsonb),
    'lessons',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l.id::text,'teacherId',l.teacher_id,'studentId',l.student_id,'startMs',CASE WHEN tz.name IS NOT NULL AND l.time::text ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' THEN extract(epoch FROM ((l.date::date + l.time::time) AT TIME ZONE tz.name))*1000 ELSE NULL END,'duration',l.duration,'status',l.status,'groupId',l.group_id,'meetUrl',k.meet_url,'hasLiveSession',EXISTS(SELECT 1 FROM public.live_sessions ls WHERE ls.calendar_lesson_id=l.id AND ls.teacher_id=p_teacher)))
      FROM public.lessons l LEFT JOIN pg_catalog.pg_timezone_names tz ON tz.name=COALESCE(l.timezone,'Europe/Minsk') LEFT JOIN google_calendar_private.lesson_links k ON k.lesson_id=l.id AND k.teacher_id=p_teacher
      WHERE l.teacher_id=p_teacher AND (l.date::date BETWEEN current_date-2 AND current_date+62 OR k.connection_id=m.connection_id)),'[]'::jsonb)
   );
 ELSIF p_action='save_binding' THEN
   -- The Edge route validates the identity against a fresh Google window.
   -- Only the service can invoke this operation; owner trigger validates student.
   IF m.mode<>'native' OR m.setup<>'authorized' OR m.connection_id IS NULL THEN RAISE EXCEPTION 'Mapping not eligible'; END IF;
   IF jsonb_typeof(p_args->'ignored') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid mapping'; END IF;
   -- Once any lesson has been linked, do not silently reassign an existing
   -- binding. Future explicit relinking will need a separate review flow.
   IF EXISTS(SELECT 1 FROM google_calendar_private.lesson_links k WHERE k.connection_id=m.connection_id)
     AND EXISTS(SELECT 1 FROM google_calendar_private.bindings b WHERE b.connection_id=m.connection_id AND b.kind=p_args->>'kind' AND b.google_id=p_args->>'googleId' AND (b.student_id IS DISTINCT FROM (p_args->>'studentId')::uuid OR b.ignored IS DISTINCT FROM (p_args->>'ignored')::boolean))
   THEN RAISE EXCEPTION 'Existing linked schedule requires review'; END IF;
   INSERT INTO google_calendar_private.bindings(connection_id,teacher_id,calendar_id,kind,google_id,student_id,ignored)
   VALUES(m.connection_id,p_teacher,m.calendar_id,p_args->>'kind',p_args->>'googleId',(p_args->>'studentId')::uuid,(p_args->>'ignored')::boolean)
   ON CONFLICT(connection_id,kind,google_id) DO UPDATE SET student_id=EXCLUDED.student_id,ignored=EXCLUDED.ignored;
   UPDATE google_calendar_private.teacher_calendar_mode SET generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_action='confirm_links' THEN
   IF m.mode<>'native' OR m.setup<>'authorized' OR m.connection_id IS NULL THEN RAISE EXCEPTION 'Link review not eligible'; END IF;
   IF jsonb_typeof(p_args->'links') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid review'; END IF;
   IF jsonb_array_length(p_args->'links') NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid review'; END IF;
   -- No update, insert or delete on public.lessons. All metadata inserts
   -- are atomic; any stale row or unique violation rolls back the batch.
   FOR item IN SELECT value FROM jsonb_array_elements(p_args->'links') ORDER BY (value->>'lessonId')::bigint LOOP
     SELECT * INTO local_lesson FROM public.lessons l WHERE l.id=(item->>'lessonId')::bigint AND l.teacher_id=p_teacher FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Stale lesson review' USING ERRCODE='40001'; END IF;
     IF local_lesson.student_id IS DISTINCT FROM (item->>'studentId')::uuid OR local_lesson.group_id IS NOT NULL OR local_lesson.status IS DISTINCT FROM 'pending'
       OR local_lesson.duration IS DISTINCT FROM (item->>'duration')::numeric
       OR NOT EXISTS(SELECT 1 FROM public.students s WHERE s.id=local_lesson.student_id AND s.teacher_id=p_teacher AND s.archived IS NOT TRUE)
       OR EXISTS(SELECT 1 FROM public.live_sessions ls WHERE ls.calendar_lesson_id=local_lesson.id AND ls.teacher_id=p_teacher)
       OR NOT EXISTS(SELECT 1 FROM google_calendar_private.bindings b WHERE b.teacher_id=p_teacher AND b.connection_id=m.connection_id AND b.kind=item->>'kind' AND b.google_id=item->>'googleId' AND b.student_id=local_lesson.student_id AND NOT b.ignored)
       OR EXISTS(SELECT 1 FROM google_calendar_private.lesson_links k WHERE k.lesson_id=local_lesson.id OR (k.connection_id=m.connection_id AND (k.google_event_id=item->>'eventId' OR k.occurrence_key=item->>'occurrenceKey')))
     THEN RAISE EXCEPTION 'Stale lesson review' USING ERRCODE='40001'; END IF;
     IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names tz WHERE tz.name=local_lesson.timezone) OR local_lesson.time::text !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' THEN RAISE EXCEPTION 'Unverified lesson time'; END IF;
     local_start:=(local_lesson.date::date + local_lesson.time::time) AT TIME ZONE local_lesson.timezone;
     IF local_start IS NULL OR local_start<=clock_timestamp() OR extract(epoch FROM local_start)*1000 IS DISTINCT FROM (item->>'startMs')::numeric THEN RAISE EXCEPTION 'Stale lesson time' USING ERRCODE='40001'; END IF;
     IF COALESCE(item->>'etag','')='' THEN RAISE EXCEPTION 'Missing Google revision'; END IF;
     INSERT INTO google_calendar_private.lesson_links(connection_id,teacher_id,calendar_id,google_event_id,occurrence_key,lesson_id,last_google_etag,last_synced_start_ms,last_synced_duration,meet_url)
     VALUES(m.connection_id,p_teacher,m.calendar_id,item->>'eventId',item->>'occurrenceKey',local_lesson.id,item->>'etag',(item->>'startMs')::bigint,(item->>'duration')::integer,item->>'meetUrl');
   END LOOP;
   UPDATE google_calendar_private.teacher_calendar_mode SET generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_action='confirm_imports' THEN
   IF m.mode<>'native' OR m.setup<>'authorized' OR m.connection_id IS NULL THEN RAISE EXCEPTION 'Import review not eligible'; END IF;
   IF jsonb_typeof(p_args->'imports') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid import review'; END IF;
   IF jsonb_array_length(p_args->'imports') NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid import review'; END IF;
   -- Serialize the bounded batch with existing native lesson writes. NOWAIT
   -- fails safely instead of blocking the normal calendar behind a busy write.
   LOCK TABLE public.lessons IN SHARE ROW EXCLUSIVE MODE NOWAIT;
   FOR item IN SELECT value FROM jsonb_array_elements(p_args->'imports') ORDER BY (value->>'startMs')::numeric LOOP
     SELECT * INTO import_student FROM public.students s WHERE s.id=(item->>'studentId')::uuid AND s.teacher_id=p_teacher AND s.archived IS NOT TRUE FOR UPDATE;
     IF NOT FOUND OR import_student.price IS NULL OR import_student.price<0 OR import_student.price::text IS DISTINCT FROM item->>'price' THEN
       RAISE EXCEPTION 'Stale student price' USING ERRCODE='40001';
     END IF;
     SELECT b.import_series_id INTO imported_series FROM google_calendar_private.bindings b WHERE b.teacher_id=p_teacher AND b.connection_id=m.connection_id AND b.kind=item->>'kind' AND b.google_id=item->>'googleId' AND b.student_id=import_student.id AND NOT b.ignored;
     IF NOT FOUND THEN RAISE EXCEPTION 'Stale student mapping' USING ERRCODE='40001'; END IF;
     import_start:=to_timestamp((item->>'startMs')::numeric/1000);
     import_duration:=(item->>'duration')::integer;
     IF import_start IS NULL OR import_start<=clock_timestamp() OR import_start>clock_timestamp()+interval '60 days' OR date_trunc('minute',import_start)<>import_start OR import_duration IS NULL OR import_duration NOT BETWEEN 1 AND 1440 OR COALESCE(item->>'etag','')='' THEN RAISE EXCEPTION 'Invalid import time'; END IF;
     IF EXISTS(SELECT 1 FROM google_calendar_private.lesson_links k WHERE k.connection_id=m.connection_id AND (k.google_event_id=item->>'eventId' OR k.occurrence_key=item->>'occurrenceKey')) THEN RAISE EXCEPTION 'Already linked' USING ERRCODE='40001'; END IF;
     -- Existing rows in nearby dates, including cancelled/group lessons, are
     -- never overwritten. Invalid local time or duration also blocks import.
     IF EXISTS(
       SELECT 1 FROM public.lessons l
       LEFT JOIN pg_catalog.pg_timezone_names tz ON tz.name=COALESCE(l.timezone,'Europe/Minsk')
       CROSS JOIN LATERAL (SELECT CASE WHEN tz.name IS NOT NULL AND l.time::text ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' THEN (l.date::date+l.time::time) AT TIME ZONE tz.name END AS starts) x
       WHERE l.teacher_id=p_teacher AND l.date::date BETWEEN (import_start AT TIME ZONE 'UTC')::date-2 AND (import_start AT TIME ZONE 'UTC')::date+2
       AND (x.starts IS NULL OR l.duration IS NULL OR l.duration<=0 OR (x.starts<import_start+make_interval(mins=>import_duration) AND import_start<x.starts+make_interval(mins=>l.duration::integer)))
     ) THEN RAISE EXCEPTION 'Overlapping local lesson' USING ERRCODE='40001'; END IF;
     -- Store the exact instant as UTC, avoiding ambiguous DST wall time.
     -- Existing platform calendar converts it to the teacher/student timezone.
     INSERT INTO public.lessons(teacher_id,student_id,student,series_id,date,time,timezone,price,status,duration)
     VALUES(p_teacher,import_student.id,import_student.name,CASE WHEN item->>'kind'='series' THEN imported_series ELSE NULL END,(import_start AT TIME ZONE 'UTC')::date,to_char(import_start AT TIME ZONE 'UTC','HH24:MI'),'UTC',import_student.price,'pending',import_duration)
     RETURNING id INTO imported_id;
     INSERT INTO google_calendar_private.lesson_links(connection_id,teacher_id,calendar_id,google_event_id,occurrence_key,lesson_id,last_google_etag,last_synced_start_ms,last_synced_duration,meet_url)
     VALUES(m.connection_id,p_teacher,m.calendar_id,item->>'eventId',item->>'occurrenceKey',imported_id,item->>'etag',(item->>'startMs')::bigint,(item->>'duration')::integer,item->>'meetUrl');
   END LOOP;
   UPDATE google_calendar_private.teacher_calendar_mode SET generation=generation+1 WHERE teacher_id=p_teacher;
 ELSIF p_action='disconnect' THEN
   -- Keep non-secret mappings/Meet links and core lessons untouched.
   DELETE FROM google_calendar_private.oauth_pending WHERE teacher_id=p_teacher;
   DELETE FROM google_calendar_private.oauth_grants WHERE teacher_id=p_teacher RETURNING * INTO g;
   UPDATE google_calendar_private.teacher_calendar_mode SET mode='native',setup='not_started',connection_id=NULL,calendar_id=NULL,preview_id=NULL,health='idle',generation=generation+1,onboarding_done=true WHERE teacher_id=p_teacher;
   RETURN jsonb_build_object('googleSubject',g.google_subject,'refreshBox',g.refresh_box);
 ELSE
   RAISE EXCEPTION 'Unknown calendar operation';
 END IF;
 SELECT * INTO STRICT m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=p_teacher;
 RETURN jsonb_build_object('mode',m.mode,'setup',m.setup,'generation',m.generation,'connectionId',m.connection_id,'calendarId',m.calendar_id,'health',m.health,'lastSyncAt',m.last_sync_at,'onboardingDone',m.onboarding_done);
END $$;
REVOKE ALL ON FUNCTION google_calendar_private.lock_mode(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pp_google_calendar_control(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_control(uuid,text,jsonb) TO service_role;
COMMIT;

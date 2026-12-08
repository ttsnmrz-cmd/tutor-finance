-- CLOUD STAGING ONLY: ffwhgvhdrsbyqcxtwris. Run after the three auto/suppression drafts.
-- Also requires the sync_receipts draft. Requires the known Alex pilot lesson 19; no real Google requests, no committed fixture changes.
-- Identity sequences may advance despite ROLLBACK. No production execution.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $test$
DECLARE
 m google_calendar_private.teacher_calendar_mode;
 fixture public.lessons;
 k google_calendar_private.lesson_links;
 l public.lessons;
 g bigint;
 test_id bigint;
 native_id bigint;
 event_id text:='pp-staging-test-'||gen_random_uuid()::text;
 occurrence text;
 slot timestamptz;
 moved timestamptz;
 start_ms bigint;
 moved_ms bigint;
 move_payload jsonb;
 cancel_payload jsonb;
 result jsonb;
 before_native jsonb;
 count_before bigint;
 receipt_ids uuid[];
 other_actor uuid;
BEGIN
 SELECT * INTO STRICT fixture FROM public.lessons WHERE id=19 AND student='Alex' AND status='cancelled_free' AND price=40;
 SELECT * INTO STRICT k FROM google_calendar_private.lesson_links WHERE lesson_id=fixture.id AND google_event_id='5tcg2aft6bdirqjppqqhfq1kot_20261210T110000Z';
 SELECT * INTO STRICT m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=fixture.teacher_id AND mode='native' AND setup='authorized' AND connection_id=k.connection_id AND calendar_id=k.calendar_id FOR UPDATE;
 IF m.generation IS NULL THEN RAISE EXCEPTION 'Unexpected staging fixture'; END IF;
 IF has_function_privilege('authenticated','public.pp_google_calendar_auto_schedule(uuid,uuid,text,bigint,jsonb)','EXECUTE') OR
    has_function_privilege('anon','public.pp_google_calendar_auto_cancel(uuid,uuid,text,bigint,jsonb)','EXECUTE') OR
    has_function_privilege('authenticated','public.pp_google_calendar_suppressions(uuid,uuid,text,bigint)','EXECUTE') THEN RAISE EXCEPTION 'Unsafe RPC privileges'; END IF;
 SELECT count(*) INTO count_before FROM public.lessons WHERE teacher_id=m.teacher_id;
 SELECT (d::date+time '12:00') AT TIME ZONE 'UTC' INTO slot
 FROM generate_series((now() AT TIME ZONE 'UTC')::date+7,(now() AT TIME ZONE 'UTC')::date+45,interval '1 day') d
 WHERE NOT EXISTS(SELECT 1 FROM public.lessons x WHERE x.teacher_id=m.teacher_id AND x.date BETWEEN d::date-2 AND d::date+2)
 ORDER BY d LIMIT 1;
 IF slot IS NULL THEN RAISE EXCEPTION 'No isolated test slot'; END IF;
 moved:=slot+interval '2 hours';
 start_ms:=extract(epoch FROM slot)*1000; moved_ms:=extract(epoch FROM moved)*1000;
 occurrence:=jsonb_build_array('event',event_id)::text;
 -- Canonical occurrence identity matches the JS JSON.stringify format.
 occurrence:=replace(occurrence,', ',',');
 INSERT INTO google_calendar_private.bindings(connection_id,teacher_id,calendar_id,kind,google_id,student_id)
 VALUES(m.connection_id,m.teacher_id,m.calendar_id,'event',event_id,fixture.student_id);
 INSERT INTO public.lessons(teacher_id,student_id,student,date,time,timezone,price,status,duration,comment)
 VALUES(m.teacher_id,fixture.student_id,fixture.student,(slot AT TIME ZONE 'UTC')::date,to_char(slot AT TIME ZONE 'UTC','HH24:MI'),'UTC',40,'pending',60,'Temporary rollback-only calendar test') RETURNING id INTO test_id;
 INSERT INTO public.lessons(teacher_id,student_id,student,date,time,timezone,price,status,duration)
 VALUES(m.teacher_id,fixture.student_id,fixture.student,(slot AT TIME ZONE 'UTC')::date,'19:00','UTC',40,'pending',60) RETURNING id INTO native_id;
 SELECT to_jsonb(x) INTO before_native FROM public.lessons x WHERE id=native_id;
 INSERT INTO google_calendar_private.lesson_links(connection_id,teacher_id,calendar_id,google_event_id,occurrence_key,lesson_id,last_google_etag,last_synced_start_ms,last_synced_duration)
 VALUES(m.connection_id,m.teacher_id,m.calendar_id,event_id,occurrence,test_id,'test-v1',start_ms,60);
 g:=m.generation;
 move_payload:=jsonb_build_object('lessonId',test_id::text,'eventId',event_id,'occurrenceKey',occurrence,'studentId',fixture.student_id,'oldEtag','test-v1','newEtag','test-v2','oldStartMs',start_ms,'newStartMs',moved_ms,'oldDuration',60,'newDuration',90,'kind','event','googleId',event_id,'meetUrl',NULL);
 BEGIN
  PERFORM public.pp_google_calendar_auto_schedule(m.teacher_id,m.connection_id,m.calendar_id,g,move_payload);
  RAISE EXCEPTION 'FAIL: native mode accepted automatic move';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
 -- Test-only activation, rolled back at end; not the future activation API.
 UPDATE google_calendar_private.teacher_calendar_mode SET mode='google',setup='active',health='ready',generation=g+1 WHERE teacher_id=m.teacher_id;
 g:=g+1;
 BEGIN
  PERFORM public.pp_google_calendar_auto_schedule(m.teacher_id,m.connection_id,m.calendar_id,g-1,move_payload);
  RAISE EXCEPTION 'FAIL: stale generation accepted';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
 result:=public.pp_google_calendar_auto_schedule(m.teacher_id,m.connection_id,m.calendar_id,g,move_payload);
 g:=(result->>'generation')::bigint;
 SELECT * INTO STRICT l FROM public.lessons WHERE id=test_id;
 IF l.status<>'pending' OR l.price<>40 OR l.duration<>90 OR l.comment IS DISTINCT FROM 'Temporary rollback-only calendar test' OR extract(epoch FROM ((l.date+l.time::time) AT TIME ZONE l.timezone))*1000 IS DISTINCT FROM moved_ms THEN RAISE EXCEPTION 'FAIL: schedule/finance invariants'; END IF;
 cancel_payload:=jsonb_build_object('lessonId',test_id::text,'eventId',event_id,'occurrenceKey',occurrence,'studentId',fixture.student_id,'oldEtag','test-v2','oldStartMs',moved_ms,'oldDuration',90,'kind','event','googleId',event_id);
 result:=public.pp_google_calendar_auto_cancel(m.teacher_id,m.connection_id,m.calendar_id,g,cancel_payload);
 g:=(result->>'generation')::bigint;
 SELECT * INTO STRICT l FROM public.lessons WHERE id=test_id;
 IF l.status<>'cancelled_free' OR l.price<>40 OR l.duration<>90 THEN RAISE EXCEPTION 'FAIL: free cancellation'; END IF;
 UPDATE public.lessons SET status='cancelled_charge' WHERE id=test_id;
 BEGIN
  PERFORM public.pp_google_calendar_auto_cancel(m.teacher_id,m.connection_id,m.calendar_id,g,cancel_payload);
  RAISE EXCEPTION 'FAIL: teacher charge override overwritten';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
 IF NOT EXISTS(SELECT 1 FROM public.lessons WHERE id=test_id AND status='cancelled_charge' AND price=40) THEN RAISE EXCEPTION 'FAIL: teacher charge not preserved'; END IF;
 SELECT array_agg(id) INTO receipt_ids FROM google_calendar_private.sync_receipts WHERE teacher_id=m.teacher_id AND lesson_id=test_id;
 IF cardinality(receipt_ids) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'FAIL: expected exactly two successful mutation receipts'; END IF;
 IF NOT EXISTS(SELECT 1 FROM google_calendar_private.sync_receipts WHERE lesson_id=test_id AND kind='rescheduled' AND old_start_ms=start_ms AND new_start_ms=moved_ms AND original_price=40 AND old_duration=60 AND new_duration=90) THEN RAISE EXCEPTION 'FAIL: move receipt'; END IF;
 PERFORM set_config('request.jwt.claim.sub',m.teacher_id::text,true);
 result:=public.pp_google_calendar_unread_receipts(100);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(result) x WHERE x->>'lessonId'=test_id::text AND x->>'kind'='cancelled_free' AND x->>'currentStatus'='cancelled_charge') THEN RAISE EXCEPTION 'FAIL: current financial override not visible'; END IF;
 UPDATE public.lessons SET status='cancelled_free' WHERE id=test_id;
 DELETE FROM public.lessons WHERE id=test_id;
 IF EXISTS(SELECT 1 FROM google_calendar_private.lesson_links WHERE lesson_id=test_id) THEN RAISE EXCEPTION 'FAIL: link not cascaded'; END IF;
 result:=public.pp_google_calendar_suppressions(m.teacher_id,m.connection_id,m.calendar_id,g);
 IF NOT (result @> jsonb_build_array(jsonb_build_object('eventId',event_id,'occurrenceKey',occurrence))) THEN RAISE EXCEPTION 'FAIL: suppression missing'; END IF;
 result:=public.pp_google_calendar_unread_receipts(100);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(result) x WHERE x->>'lessonId'=test_id::text AND x->>'lessonDeleted'='true') THEN RAISE EXCEPTION 'FAIL: receipt lost after local deletion'; END IF;
 SELECT id INTO other_actor FROM auth.users WHERE id<>m.teacher_id LIMIT 1;
 IF other_actor IS NOT NULL THEN
  PERFORM set_config('request.jwt.claim.sub',other_actor::text,true);
  IF public.platform_teacher_access_mode()='active' THEN
   IF public.pp_google_calendar_ack_receipts(receipt_ids)<>0 THEN RAISE EXCEPTION 'FAIL: foreign acknowledgement'; END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.pp_google_calendar_unread_receipts(100)) x WHERE (x->>'id')::uuid=ANY(receipt_ids)) THEN RAISE EXCEPTION 'FAIL: foreign receipt visible'; END IF;
  END IF;
 END IF;
 PERFORM set_config('request.jwt.claim.sub',m.teacher_id::text,true);
 IF public.pp_google_calendar_ack_receipts(receipt_ids)<>2 OR public.pp_google_calendar_ack_receipts(receipt_ids)<>0 THEN RAISE EXCEPTION 'FAIL: durable idempotent acknowledgement'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.pp_google_calendar_unread_receipts(100)) x WHERE (x->>'id')::uuid=ANY(receipt_ids)) THEN RAISE EXCEPTION 'FAIL: acknowledged receipt still unread'; END IF;
 -- Try actual import RPC, not merely a preview. Both INSERTs must roll back.
 UPDATE google_calendar_private.teacher_calendar_mode SET mode='native',setup='authorized',health='idle',generation=g+1 WHERE teacher_id=m.teacher_id;
 g:=g+1;
 BEGIN
  PERFORM public.pp_google_calendar_control(m.teacher_id,'confirm_imports',jsonb_build_object('generation',g,'imports',jsonb_build_array(jsonb_build_object('eventId',event_id,'occurrenceKey',occurrence,'studentId',fixture.student_id,'kind','event','googleId',event_id,'etag','test-v3','startMs',moved_ms,'duration',90,'price',(SELECT price::text FROM public.students WHERE id=fixture.student_id),'meetUrl',NULL))));
  RAISE EXCEPTION 'FAIL: deleted occurrence was reimported';
 EXCEPTION WHEN serialization_failure THEN
  IF SQLERRM<>'Locally deleted Google occurrence' THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM public.lessons WHERE teacher_id=m.teacher_id)<>count_before+1 THEN RAISE EXCEPTION 'FAIL: orphan imported lesson'; END IF;
 IF (SELECT to_jsonb(x) FROM public.lessons x WHERE id=native_id) IS DISTINCT FROM before_native THEN RAISE EXCEPTION 'FAIL: native lesson changed'; END IF;
 IF (SELECT to_jsonb(x) FROM public.lessons x WHERE id=fixture.id) IS DISTINCT FROM to_jsonb(fixture) THEN RAISE EXCEPTION 'FAIL: existing pilot lesson changed'; END IF;
END
$test$;
ROLLBACK;
SELECT 'PASS: automatic move, free cancellation, charge override, suppression, reimport guard, native isolation, durable receipts and acknowledgement; rolled back' AS result;

-- Isolated two-student gateway contract, no production data.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('00000000-0000-4000-8000-000000000011','bingo@example.test');
INSERT INTO public.students(id,teacher_id) VALUES
 ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000011'),
 ('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000011');
INSERT INTO public.live_sessions VALUES('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000011','active');
INSERT INTO public.live_session_participants VALUES
 ('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000012'),
 ('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000013');
INSERT INTO public.student_portal_access VALUES
 ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000015'),
 ('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000016');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);
SELECT public.platform_live_topic('00000000-0000-4000-8000-000000000014');
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.role','anon',true);
SELECT set_config('request.jwt.claim.sub','',true);
SELECT public.platform_live_topic('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000015');
SELECT public.platform_live_topic('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000016');
SELECT public.platform_live_dispatch('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000015','lesson-navigation','{"type":"planned-game-request"}');
SELECT public.platform_live_dispatch('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000015','lesson-navigation','{"type":"planned-game-turn","turn":{"round":0,"index":1,"marked":true}}');
DO $$ BEGIN
 BEGIN
  PERFORM public.platform_live_dispatch('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000015','lesson-navigation','{"type":"planned-game-state"}');
  RAISE EXCEPTION 'Student could forge teacher state';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);
DO $$ BEGIN
 BEGIN
  PERFORM public.platform_live_dispatch('00000000-0000-4000-8000-000000000014',NULL,'lesson-navigation','{"type":"planned-game-state"}');
  RAISE EXCEPTION 'Untargeted state allowed';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT public.platform_live_dispatch('00000000-0000-4000-8000-000000000014',NULL,'lesson-navigation','{"type":"planned-game-state","studentId":"spoof","state":{"called":["lion"]}}','00000000-0000-4000-8000-000000000012');
RESET ROLE;
DO $$ DECLARE e record; BEGIN
 SELECT * INTO STRICT e FROM public.platform_live_events WHERE payload->>'type'='planned-game-state';
 IF e.payload->>'role' IS DISTINCT FROM 'teacher' OR e.payload->'studentId' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Teacher sender identity incorrect'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_live_topics WHERE channel_id=e.channel_id AND student_id='00000000-0000-4000-8000-000000000012') THEN RAISE EXCEPTION 'Wrong recipient'; END IF;
 IF (SELECT count(*) FROM public.platform_live_events WHERE payload->>'type' IN ('planned-game-turn','planned-game-request') AND payload->>'studentId'='00000000-0000-4000-8000-000000000012')<>2 THEN RAISE EXCEPTION 'Student events missing'; END IF;
 PERFORM set_config('fixture.bingo_event',e.id::text,true);
END $$;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.role','anon',true);
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ BEGIN
 IF public.platform_live_receive('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000015','lesson-navigation',current_setting('fixture.bingo_event')::uuid)->'state'->'called' IS DISTINCT FROM '["lion"]'::jsonb THEN RAISE EXCEPTION 'Intended student did not get word'; END IF;
 IF public.platform_live_receive('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000016','lesson-navigation',current_setting('fixture.bingo_event')::uuid) IS NOT NULL THEN RAISE EXCEPTION 'Peer received state'; END IF;
END $$;
ROLLBACK;

-- Read-only production preflight. Returns one JSON object. No secrets or row contents.
WITH functions AS (
 SELECT p.oid,p.proname,pg_get_functiondef(p.oid) AS definition,
        pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.oid IN (
 to_regprocedure('public.save_snapshot_progress(uuid,uuid,uuid,bigint,jsonb,uuid)'),
 to_regprocedure('public.get_snapshot_progress_with_status(uuid,uuid,uuid,uuid)'),
 to_regprocedure('public.start_calendar_live_session(uuid)'),
 to_regprocedure('public.access_snapshot_progress(uuid,uuid,uuid,uuid,boolean)')
 )
), anchors AS (
 SELECT 'IF NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,true) THEN RAISE EXCEPTION ''Progress unavailable'' USING ERRCODE=''42501''; END IF;' AS writer,
 'progress:=public.get_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token);' AS reader
)
SELECT jsonb_build_object(
 'functions',(SELECT jsonb_agg(jsonb_build_object('name',proname,'owner',owner,'security_definer',definer,'digest',md5(definition),
 'exact_anchor',CASE proname
 WHEN 'save_snapshot_progress' THEN (length(definition)-length(replace(definition,writer,'')))=length(writer) AND position('FOR SHARE' in definition)>0
 WHEN 'get_snapshot_progress_with_status' THEN (length(definition)-length(replace(definition,reader,'')))=length(reader)
 ELSE NULL END,
 'anon_execute',has_function_privilege('anon',oid,'EXECUTE'),'authenticated_execute',has_function_privilege('authenticated',oid,'EXECUTE')))
 FROM functions CROSS JOIN anchors),
 'active_sessions',(SELECT count(*) FROM public.live_sessions WHERE status='active'),
 'ready_sessions',(SELECT count(*) FROM public.live_sessions WHERE status='ready'),
 'candidate_objects',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname LIKE 'pp384_%'),
 'candidate_functions',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'pp384_%'),
 'existing_participant_triggers',(SELECT coalesce(jsonb_agg(tgname),'[]'::jsonb) FROM pg_trigger WHERE tgrelid='public.live_session_participants'::regclass AND NOT tgisinternal),
 'existing_session_triggers',(SELECT coalesce(jsonb_agg(tgname),'[]'::jsonb) FROM pg_trigger WHERE tgrelid='public.live_sessions'::regclass AND NOT tgisinternal),
 'platform_reviewed_guard',to_regprocedure('public.platform_enforce_reviewed_rpc(boolean)') IS NOT NULL,
 'platform_access_mode',to_regprocedure('public.platform_teacher_access_mode()') IS NOT NULL,
 'required_session_columns',(SELECT count(*)=5 FROM information_schema.columns WHERE table_schema='public' AND table_name='live_sessions' AND column_name IN ('id','teacher_id','status','started_at','material_snapshot_id'))
) AS pp384_preflight;

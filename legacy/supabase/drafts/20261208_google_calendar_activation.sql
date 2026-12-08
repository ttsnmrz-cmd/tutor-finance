-- Staging draft. Activation is metadata only; no scheduler or lesson writes.
BEGIN;
CREATE FUNCTION public.pp_google_calendar_activate(p_teacher uuid,p_connection uuid,p_calendar text,p_generation bigint,p_preview text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m google_calendar_private.teacher_calendar_mode;
BEGIN
 IF p_teacher IS NULL OR p_connection IS NULL OR COALESCE(p_calendar,'')='' OR p_preview IS NULL OR p_preview !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid activation review'; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended(p_teacher::text,0)) THEN RAISE EXCEPTION 'Account busy' USING ERRCODE='55P03'; END IF;
 IF EXISTS(SELECT 1 FROM public.platform_teacher_controls c WHERE c.teacher_id=p_teacher AND (c.access_status='blocked' OR (c.access_status='paused' AND (c.pause_until IS NULL OR c.pause_until>clock_timestamp())))) THEN RAISE EXCEPTION 'Account inactive' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=p_teacher FOR UPDATE NOWAIT;
 IF NOT FOUND OR m.mode<>'native' OR m.setup<>'authorized' OR m.generation IS DISTINCT FROM p_generation OR m.connection_id IS DISTINCT FROM p_connection OR m.calendar_id IS DISTINCT FROM p_calendar THEN RAISE EXCEPTION 'Stale activation' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM google_calendar_private.oauth_grants g JOIN google_calendar_private.connections c ON c.google_subject=g.google_subject AND c.teacher_id=g.teacher_id WHERE g.teacher_id=p_teacher AND c.id=m.connection_id) THEN RAISE EXCEPTION 'Missing grant' USING ERRCODE='40001'; END IF;
 -- Trusted Edge has freshly recomputed and matched the explicitly confirmed
 -- preview digest. This transition changes preferences only; future writes
 -- must independently validate their own fresh snapshot and row baseline.
 UPDATE google_calendar_private.teacher_calendar_mode SET mode='google',setup='active',health='ready',preview_id=NULL,onboarding_done=true,last_sync_at=NULL,generation=generation+1 WHERE teacher_id=p_teacher RETURNING * INTO m;
 RETURN jsonb_build_object('mode',m.mode,'setup',m.setup,'generation',m.generation,'connectionId',m.connection_id,'calendarId',m.calendar_id,'health',m.health,'lastSyncAt',m.last_sync_at,'onboardingDone',m.onboarding_done);
END $$;
REVOKE ALL ON FUNCTION public.pp_google_calendar_activate(uuid,uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_activate(uuid,uuid,text,bigint,text) TO service_role;
COMMIT;

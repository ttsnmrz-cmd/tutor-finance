-- #474. Reviewed legacy RPC only. Never create it on installations without it.
BEGIN;
DO $preflight$
BEGIN
    IF to_regprocedure('public.platform_live_enabled(uuid)') IS NULL OR NOT EXISTS (
        SELECT 1 FROM pg_proc
        WHERE oid = to_regprocedure('public.send_student_realtime_event(uuid,uuid,jsonb)')
          AND prosecdef
          AND md5(btrim(regexp_replace(prosrc,'[[:space:]]+',' ','g'))) = 'dc8472512c03d9b9dac746cc2c609fcb'
    ) THEN
        RAISE EXCEPTION 'Missing live guard or unexpected legacy sender. Review before applying #474';
    END IF;
END $preflight$;

CREATE OR REPLACE FUNCTION public.send_student_realtime_event(p_session_id uuid, p_access_token uuid, p_payload jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    v_teacher_id uuid;
    v_student_id uuid;
    v_event_type text;
BEGIN
    -- Resolve the owner from a valid participant before taking the Classroom lock.
    SELECT ls.teacher_id
    INTO v_teacher_id
    FROM public.student_portal_access a
    JOIN public.students st
        ON st.id = a.student_id
       AND st.teacher_id = a.teacher_id
    JOIN public.live_session_participants lp
        ON lp.student_id = st.id
    JOIN public.live_sessions ls
        ON ls.id = lp.session_id
       AND ls.teacher_id = st.teacher_id
    WHERE a.access_token = p_access_token
      AND ls.id = p_session_id
      AND ls.status = 'active'
      AND st.archived = false;

    IF v_teacher_id IS NULL THEN
        RAISE EXCEPTION 'Session unavailable' USING ERRCODE = '42501';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(v_teacher_id::text, 0));
    -- Revalidate the original token and same owner after waiting, then lock the rows.
    SELECT st.id
    INTO v_student_id
    FROM public.student_portal_access a
    JOIN public.students st
        ON st.id = a.student_id
       AND st.teacher_id = a.teacher_id
    JOIN public.live_session_participants lp
        ON lp.student_id = st.id
    JOIN public.live_sessions ls
        ON ls.id = lp.session_id
       AND ls.teacher_id = st.teacher_id
    WHERE a.access_token = p_access_token
      AND ls.id = p_session_id
      AND ls.teacher_id = v_teacher_id
      AND ls.status = 'active'
      AND st.archived = false
    FOR SHARE OF a, st, lp, ls;
    IF v_student_id IS NULL OR public.platform_live_enabled(v_teacher_id) IS NOT TRUE THEN
        RAISE EXCEPTION 'Session unavailable'
            USING ERRCODE = '42501';
    END IF;
    IF p_payload IS NULL
       OR jsonb_typeof(p_payload) <> 'object'
       OR octet_length(p_payload::text) > 32768
    THEN
        RAISE EXCEPTION 'Invalid payload'
            USING ERRCODE = '22023';
    END IF;
    v_event_type := p_payload ->> 'type';
    IF v_event_type IS NULL
       OR v_event_type NOT IN (
           'live-answer',
           'student-position',
           'bingo-turn',
           'memory-turn'
       )
    THEN
        RAISE EXCEPTION 'Event not permitted'
            USING ERRCODE = '42501';
    END IF;
    PERFORM public.validate_live_realtime_event(
        p_session_id,
        v_student_id,
        'student',
        p_payload
    );
    PERFORM realtime.send(
        p_payload || jsonb_build_object(
            'studentId', v_student_id,
            'sessionId', p_session_id,
            'senderRole', 'student'
        ),
        'lesson-navigation',
        'classroom-private:' || p_session_id::text,
        true
    );
END;
$$;
COMMIT;

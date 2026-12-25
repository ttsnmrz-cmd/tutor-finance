-- Legacy signature and body, whitespace normalized. Isolated fixture only.
CREATE FUNCTION public.validate_live_realtime_event(uuid,uuid,text,jsonb)
RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;
CREATE FUNCTION public.send_student_realtime_event(p_session_id uuid, p_access_token uuid, p_payload jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    v_student_id uuid;
    v_event_type text;
BEGIN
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
      AND ls.status = 'active'
      AND st.archived = false
    FOR SHARE OF a, st, lp, ls;
    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'Session unavailable'
            USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM public.live_sessions ls
        JOIN public.live_session_participants lp
            ON lp.session_id = ls.id
        JOIN public.students st
            ON st.id = lp.student_id
           AND st.teacher_id = ls.teacher_id
        WHERE ls.id = p_session_id
          AND lp.student_id = v_student_id
          AND ls.status = 'active'
          AND st.archived = false
    ) THEN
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
REVOKE ALL ON FUNCTION public.send_student_realtime_event(uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_student_realtime_event(uuid,uuid,jsonb) TO anon,authenticated;

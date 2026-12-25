-- Disposable CI database only. Expand the minimal platform fixture after its
-- existing tests, with the calendar types used by the Classroom gateway.
ALTER TABLE public.live_sessions ADD COLUMN calendar_lesson_id bigint;
ALTER TABLE public.lessons ALTER COLUMN id DROP DEFAULT,
 ALTER COLUMN id TYPE bigint USING NULL::bigint,
 ADD COLUMN group_id uuid, ADD COLUMN student_id uuid;
CREATE TABLE public.lesson_members(lesson_id bigint,student_id uuid);
CREATE TABLE public.live_realtime_channels(session_id uuid,student_id uuid,
 channel_token uuid DEFAULT gen_random_uuid(), UNIQUE(session_id,student_id));

-- Only the portal membership fragment is needed in this fixture.
CREATE FUNCTION public.get_public_student_lesson_material(uuid,bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM public.lessons l JOIN public.live_sessions s ON s.calendar_lesson_id=l.id
 JOIN public.students st ON st.teacher_id=l.teacher_id
 WHERE l.id=$2 AND st.id=$1
 AND (l.student_id=st.id OR EXISTS(SELECT 1 FROM public.lesson_members lm WHERE lm.lesson_id=l.id AND lm.student_id=st.id)))
$$;

-- Legacy entry points from isolated staging (whitespace normalized).
CREATE OR REPLACE FUNCTION public.can_receive_student_realtime(p_topic text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.live_realtime_channels rc
        JOIN public.live_sessions ls
            ON ls.id = rc.session_id
        JOIN public.live_session_participants lp
            ON lp.session_id = rc.session_id
           AND lp.student_id = rc.student_id
        JOIN public.students st
            ON st.id = rc.student_id
           AND st.teacher_id = ls.teacher_id
        WHERE p_topic =
            'classroom-student:' || rc.channel_token::text
          AND ls.status = 'active'
          AND st.archived = false
    );
$function$;
CREATE OR REPLACE FUNCTION public.get_student_realtime_channel(p_session_id uuid, p_access_token uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_student_id uuid;
    v_channel_token uuid;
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
    INSERT INTO public.live_realtime_channels (
        session_id,
        student_id
    )
    VALUES (
        p_session_id,
        v_student_id
    )
    ON CONFLICT (session_id, student_id)
    DO NOTHING;
    SELECT channel_token
    INTO v_channel_token
    FROM public.live_realtime_channels
    WHERE session_id = p_session_id
      AND student_id = v_student_id;
    RETURN 'classroom-student:' || v_channel_token::text;
END;
$function$;
CREATE OR REPLACE FUNCTION public.send_teacher_realtime_event_to_student(p_session_id uuid, p_student_id uuid, p_payload jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_channel_token uuid;
BEGIN
    PERFORM 1
        FROM public.live_sessions ls
        JOIN public.live_session_participants lp
            ON lp.session_id = ls.id
        JOIN public.students st
            ON st.id = lp.student_id
           AND st.teacher_id = ls.teacher_id
        WHERE ls.id = p_session_id
          AND ls.teacher_id = auth.uid()
          AND ls.status = 'active'
          AND lp.student_id = p_student_id
          AND st.archived = false
    FOR SHARE OF ls, lp, st;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Participant unavailable'
            USING ERRCODE = '42501';
    END IF;
    PERFORM public.validate_live_realtime_event(
        p_session_id,
        auth.uid(),
        'teacher',
        p_payload
    );
    SELECT rc.channel_token
    INTO v_channel_token
    FROM public.live_realtime_channels rc
    WHERE rc.session_id = p_session_id
      AND rc.student_id = p_student_id
    FOR SHARE OF rc;
    IF v_channel_token IS NULL THEN
        RETURN;
    END IF;
    PERFORM realtime.send(
        p_payload || jsonb_build_object(
            'studentId', p_student_id,
            'sessionId', p_session_id,
            'senderRole', 'teacher'
        ),
        'lesson-navigation',
        'classroom-student:' || v_channel_token::text,
        true
    );
END;
$function$;
CREATE OR REPLACE FUNCTION public.send_teacher_realtime_event(p_session_id uuid, p_payload jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_channel record;
BEGIN
    PERFORM 1
        FROM public.live_sessions ls
        WHERE ls.id = p_session_id
          AND ls.teacher_id = auth.uid()
          AND ls.status = 'active'
    FOR SHARE OF ls;
    IF NOT FOUND THEN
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
    IF p_payload ->> 'type' IS NULL
       OR p_payload ->> 'type' NOT IN (
           'teacher-position',
           'live-answer',
           'reset-exercise',
           'filler'
       )
    THEN
        RAISE EXCEPTION 'Event not permitted'
            USING ERRCODE = '42501';
    END IF;
    PERFORM public.validate_live_realtime_event(
        p_session_id,
        auth.uid(),
        'teacher',
        p_payload
    );
    IF (p_payload ->> 'type') NOT IN (
        'teacher-position',
        'filler'
    ) THEN
        RAISE EXCEPTION
            'Individual event requires a target student'
            USING ERRCODE = '42501';
    END IF;
    FOR v_channel IN
        SELECT rc.channel_token
        FROM public.live_realtime_channels rc
        JOIN public.live_sessions ls
            ON ls.id = rc.session_id
        JOIN public.live_session_participants lp
            ON lp.session_id = rc.session_id
           AND lp.student_id = rc.student_id
        JOIN public.students st
            ON st.id = rc.student_id
           AND st.teacher_id = ls.teacher_id
        WHERE rc.session_id = p_session_id
          AND ls.teacher_id = auth.uid()
          AND ls.status = 'active'
          AND st.archived = false
        FOR SHARE OF rc, lp, st
    LOOP
        PERFORM realtime.send(
            (p_payload - 'studentId')
            || jsonb_build_object(
                'sessionId', p_session_id,
                'senderRole', 'teacher'
            ),
            'lesson-navigation',
            'classroom-student:'
                || v_channel.channel_token::text,
            true
        );
    END LOOP;
END;
$function$;

-- PP149 staging candidate. Apply after the confirmed-start contract from #694.
BEGIN;

CREATE SCHEMA pp149_video;
REVOKE ALL ON SCHEMA pp149_video FROM PUBLIC, anon, authenticated;

CREATE TABLE pp149_video.rooms (
  session_id uuid PRIMARY KEY,
  name text UNIQUE NOT NULL CHECK (name ~ '^pp149-[a-f0-9]{32}$'),
  expires_at timestamptz NOT NULL,
  claim_until timestamptz NOT NULL,
  teacher_user_id uuid NOT NULL DEFAULT gen_random_uuid(),
  student_user_id uuid NOT NULL DEFAULT gen_random_uuid(),
  url text,
  closed_at timestamptz
);

-- Only the Edge Function calls this RPC. A teacher ID must come from Auth
-- getUser, never from the browser body. A pupil uses the personal portal token.
CREATE FUNCTION public.pp149_video_access(
  p_lesson_id bigint, p_teacher uuid, p_access_token uuid,
  p_action text, p_room_name text DEFAULT NULL, p_url text DEFAULT NULL,
  p_room_seconds integer DEFAULT 600
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  lesson record;
  room pp149_video.rooms%ROWTYPE;
  claimed boolean := false;
  current_time_utc timestamptz;
BEGIN
  IF (p_teacher IS NULL) = (p_access_token IS NULL) THEN RETURN NULL; END IF;
  SELECT s.id,s.teacher_id,s.started_at,s.ended_at,s.status,s.material_snapshot_id,
         l.status AS calendar_status,l.date,l.time,l.timezone,l.student_id,l.group_id
    INTO lesson
    FROM public.live_sessions s
    JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
    WHERE l.id=p_lesson_id
      AND (s.teacher_id=p_teacher OR EXISTS (
        SELECT 1 FROM public.student_portal_access a
        JOIN public.students st ON st.id=a.student_id AND st.teacher_id=a.teacher_id
        WHERE a.access_token=p_access_token AND st.id=l.student_id
          AND st.teacher_id=l.teacher_id AND NOT st.archived
      ))
    FOR UPDATE OF s;
  IF NOT FOUND THEN RETURN NULL; END IF;
  current_time_utc := clock_timestamp();

  SELECT * INTO room FROM pp149_video.rooms WHERE session_id=lesson.id;
  IF p_action='finish' THEN
    IF p_teacher IS NULL OR lesson.status IS DISTINCT FROM 'completed' OR lesson.ended_at IS NULL
      THEN RETURN NULL; END IF;
    RETURN CASE WHEN room.name IS NULL OR room.closed_at IS NOT NULL THEN '{"closed":true}'::jsonb
      ELSE jsonb_build_object('name',room.name,'users',jsonb_build_array(room.teacher_user_id,room.student_user_id)) END;
  END IF;

  IF lesson.status IS DISTINCT FROM 'active' OR lesson.started_at IS NULL OR lesson.ended_at IS NOT NULL
    OR lesson.material_snapshot_id IS NULL
    OR (lesson.calendar_status IN ('pending','scheduled','conducted')) IS NOT TRUE
    OR lesson.group_id IS NOT NULL OR lesson.student_id IS NULL
    OR public.platform_live_enabled(lesson.teacher_id) IS NOT TRUE
    OR NOT EXISTS (
      SELECT 1 FROM public.live_session_participants lp
      JOIN public.students st ON st.id=lp.student_id AND st.teacher_id=lesson.teacher_id AND NOT st.archived
      WHERE lp.session_id=lesson.id AND lp.student_id=lesson.student_id
    )
    OR (lesson.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') IS NOT TRUE
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=lesson.timezone)
  THEN RETURN NULL; END IF;
  IF (current_time_utc >= ((lesson.date + lesson.time::time) AT TIME ZONE lesson.timezone) - interval '5 minutes')
    IS NOT TRUE THEN RETURN NULL; END IF;
  IF room.closed_at IS NOT NULL OR room.expires_at <= current_time_utc THEN RETURN NULL; END IF;

  IF p_action='claim' AND (room.name IS NULL OR (room.url IS NULL AND room.claim_until <= current_time_utc)) THEN
    IF (p_room_name ~ '^pp149-[a-f0-9]{32}$') IS NOT TRUE THEN RETURN NULL; END IF;
    INSERT INTO pp149_video.rooms(session_id,name,expires_at,claim_until)
    VALUES(lesson.id,p_room_name,current_time_utc+make_interval(secs=>least(greatest(p_room_seconds,600),14400)),
      current_time_utc+interval '15 seconds')
    ON CONFLICT(session_id) DO UPDATE SET name=excluded.name,claim_until=excluded.claim_until
    RETURNING * INTO room;
    claimed := true;
  ELSIF p_action='publish' THEN
    IF room.name IS NULL OR room.name IS DISTINCT FROM p_room_name OR room.url IS NOT NULL
      OR room.claim_until <= current_time_utc OR p_url IS NULL THEN RETURN NULL; END IF;
    UPDATE pp149_video.rooms SET url=p_url WHERE session_id=lesson.id RETURNING * INTO room;
  ELSIF p_action='verify' THEN
    IF room.name IS DISTINCT FROM p_room_name OR room.url IS NULL THEN RETURN NULL; END IF;
  ELSIF p_action IS DISTINCT FROM 'claim' THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('name',room.name,'url',room.url,'claimed',claimed,
    'exp',floor(extract(epoch FROM room.expires_at)),
    'userId',CASE WHEN p_teacher IS NOT NULL THEN room.teacher_user_id ELSE room.student_user_id END);
END $$;

CREATE FUNCTION public.pp149_video_due(p_name text DEFAULT NULL)
RETURNS TABLE(name text, users uuid[]) LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT r.name,ARRAY[r.teacher_user_id,r.student_user_id]
 FROM pp149_video.rooms r
 LEFT JOIN public.live_sessions s ON s.id=r.session_id
 LEFT JOIN public.lessons l ON l.id=s.calendar_lesson_id AND l.teacher_id=s.teacher_id
 WHERE r.url IS NOT NULL AND r.closed_at IS NULL AND (p_name IS NULL OR r.name=p_name)
   AND (r.expires_at <= now() OR s.status IS DISTINCT FROM 'active' OR s.ended_at IS NOT NULL
     OR (l.status IN ('pending','scheduled','conducted')) IS NOT TRUE)
 ORDER BY r.expires_at LIMIT 10
$$;

CREATE FUNCTION public.pp149_video_mark_closed(p_name text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 UPDATE pp149_video.rooms SET closed_at=now() WHERE name=p_name AND closed_at IS NULL
$$;

REVOKE ALL ON FUNCTION public.pp149_video_access(bigint,uuid,uuid,text,text,text,integer),
  public.pp149_video_due(text), public.pp149_video_mark_closed(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp149_video_access(bigint,uuid,uuid,text,text,text,integer),
  public.pp149_video_due(text), public.pp149_video_mark_closed(text) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;

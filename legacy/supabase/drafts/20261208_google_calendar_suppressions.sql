-- Staging draft, additive. Preserve exact deleted occurrence independent of lesson ID.
BEGIN;
CREATE TABLE google_calendar_private.suppressed_occurrences (
 teacher_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 google_subject text NOT NULL,
 calendar_id text NOT NULL,
 occurrence_key text NOT NULL,
 google_event_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(teacher_id,google_subject,calendar_id,occurrence_key)
);
CREATE INDEX suppressed_occurrence_event_idx ON google_calendar_private.suppressed_occurrences(teacher_id,google_subject,calendar_id,google_event_id);
ALTER TABLE google_calendar_private.suppressed_occurrences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON google_calendar_private.suppressed_occurrences FROM PUBLIC,anon,authenticated;

-- Runs inside the existing local DELETE, before the lesson FK cascades.
-- Unlinked native lessons are unaffected. Account deletion need not retain markers.
CREATE FUNCTION google_calendar_private.remember_deleted_lesson() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO google_calendar_private.suppressed_occurrences(teacher_id,google_subject,calendar_id,occurrence_key,google_event_id)
 SELECT k.teacher_id,c.google_subject,k.calendar_id,k.occurrence_key,k.google_event_id
 FROM google_calendar_private.lesson_links k
 JOIN google_calendar_private.connections c ON c.id=k.connection_id AND c.teacher_id=k.teacher_id AND c.calendar_id=k.calendar_id
 WHERE k.lesson_id=OLD.id AND k.teacher_id=OLD.teacher_id
 AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=k.teacher_id)
 ON CONFLICT(teacher_id,google_subject,calendar_id,occurrence_key) DO NOTHING;
 RETURN OLD;
END $$;
CREATE TRIGGER pp_google_remember_deleted_lesson BEFORE DELETE ON public.lessons
FOR EACH ROW EXECUTE FUNCTION google_calendar_private.remember_deleted_lesson();

-- Final database guard: blocks both manual linking and importing, including
-- stale reviews. An import's new local row rolls back with a rejected link.
CREATE FUNCTION google_calendar_private.reject_suppressed_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(
 SELECT 1 FROM google_calendar_private.suppressed_occurrences s
 JOIN google_calendar_private.connections c ON c.teacher_id=s.teacher_id AND c.google_subject=s.google_subject AND c.calendar_id=s.calendar_id
 WHERE c.id=NEW.connection_id AND s.teacher_id=NEW.teacher_id AND s.calendar_id=NEW.calendar_id
 AND (s.occurrence_key=NEW.occurrence_key OR s.google_event_id=NEW.google_event_id)
 ) THEN RAISE EXCEPTION 'Locally deleted Google occurrence' USING ERRCODE='40001'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pp_google_reject_suppressed_link BEFORE INSERT OR UPDATE ON google_calendar_private.lesson_links
FOR EACH ROW EXECUTE FUNCTION google_calendar_private.reject_suppressed_link();

CREATE FUNCTION public.pp_google_calendar_suppressions(p_teacher uuid,p_connection uuid,p_calendar text,p_generation bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m google_calendar_private.teacher_calendar_mode; result jsonb;
BEGIN
 SELECT * INTO m FROM google_calendar_private.teacher_calendar_mode WHERE teacher_id=p_teacher FOR UPDATE;
 IF NOT FOUND OR m.generation IS DISTINCT FROM p_generation OR m.connection_id IS DISTINCT FROM p_connection OR m.calendar_id IS DISTINCT FROM p_calendar OR m.connection_id IS NULL THEN
  RAISE EXCEPTION 'Stale calendar generation' USING ERRCODE='40001';
 END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('eventId',s.google_event_id,'occurrenceKey',s.occurrence_key)),'[]'::jsonb) INTO result
 FROM google_calendar_private.suppressed_occurrences s
 JOIN google_calendar_private.connections c ON c.teacher_id=s.teacher_id AND c.google_subject=s.google_subject AND c.calendar_id=s.calendar_id
 WHERE c.id=m.connection_id AND s.teacher_id=p_teacher AND s.calendar_id=m.calendar_id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION google_calendar_private.remember_deleted_lesson() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION google_calendar_private.reject_suppressed_link() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pp_google_calendar_suppressions(uuid,uuid,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pp_google_calendar_suppressions(uuid,uuid,text,bigint) TO service_role;
COMMIT;

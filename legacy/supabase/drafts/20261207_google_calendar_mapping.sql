-- #403: staging DRAFT only. No ALTER of core lesson/finance tables.
-- Credentials below are encrypted server-only envelopes; no raw tokens.
BEGIN;
CREATE SCHEMA google_calendar_private;
REVOKE ALL ON SCHEMA google_calendar_private FROM PUBLIC,anon,authenticated;
CREATE TABLE google_calendar_private.connections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 google_subject text NOT NULL CHECK(length(google_subject)>0),
 calendar_id text NOT NULL CHECK(length(calendar_id)>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(teacher_id,google_subject,calendar_id), UNIQUE(id,teacher_id,calendar_id)
);
-- Absence of a row means native mode. No changes to existing teachers.
-- The server owns transitions and the generation guard; no client DML.
CREATE TABLE google_calendar_private.teacher_calendar_mode (
 teacher_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 mode text NOT NULL DEFAULT 'native' CHECK(mode IN ('native','google')),
 setup text NOT NULL DEFAULT 'not_started' CHECK(setup IN ('not_started','authorizing','authorized','review_ready','active')),
 connection_id uuid,
 calendar_id text,
 preview_id text,
 generation bigint NOT NULL DEFAULT 0 CHECK(generation>=0),
 health text NOT NULL DEFAULT 'idle' CHECK(health IN ('idle','ready','unavailable','reconnect_required')),
 last_sync_at timestamptz,
 onboarding_done boolean NOT NULL DEFAULT false,
 FOREIGN KEY(connection_id,teacher_id,calendar_id) REFERENCES google_calendar_private.connections(id,teacher_id,calendar_id),
 CHECK((connection_id IS NULL)=(calendar_id IS NULL)),
 CHECK((mode='google')=(setup='active')),
 CHECK((setup IN ('authorized','review_ready','active'))=(connection_id IS NOT NULL)),
 CHECK((setup='review_ready')=(preview_id IS NOT NULL)),
 CHECK((mode='native' AND health='idle') OR (mode='google' AND health<>'idle'))
);
ALTER TABLE google_calendar_private.teacher_calendar_mode ENABLE ROW LEVEL SECURITY;
-- Future sync transaction MUST lock this row and verify teacher, connection,
-- generation and active state immediately before any lesson write.
-- Before calendar selection, an OAuth grant belongs to the teacher and Google
-- subject, independently of any selected calendar or ProfiProfit login identity.
CREATE TABLE google_calendar_private.oauth_pending (
 teacher_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 generation bigint NOT NULL CHECK(generation>=0),
 state_hash text UNIQUE NOT NULL CHECK(state_hash ~ '^[A-Za-z0-9_-]{43}
 connection_id uuid NOT NULL, teacher_id uuid NOT NULL, calendar_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('series','event')),
 google_id text NOT NULL CHECK(length(google_id)>0),
 student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
 ignored boolean NOT NULL DEFAULT false,
 CHECK((ignored AND student_id IS NULL) OR (NOT ignored AND student_id IS NOT NULL)),
 PRIMARY KEY(connection_id,kind,google_id),
 FOREIGN KEY(connection_id,teacher_id,calendar_id) REFERENCES google_calendar_private.connections(id,teacher_id,calendar_id) ON DELETE CASCADE
);
CREATE TABLE google_calendar_private.lesson_links (
 connection_id uuid NOT NULL, teacher_id uuid NOT NULL, calendar_id text NOT NULL,
 google_event_id text NOT NULL CHECK(length(google_event_id)>0),
 occurrence_key text NOT NULL CHECK(length(occurrence_key)>0),
 lesson_id bigint NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
 last_google_etag text,
 meet_url text CHECK(meet_url IS NULL OR meet_url ~ '^https://meet[.]google[.]com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
 PRIMARY KEY(connection_id,occurrence_key), UNIQUE(connection_id,google_event_id), UNIQUE(lesson_id),
 FOREIGN KEY(connection_id,teacher_id,calendar_id) REFERENCES google_calendar_private.connections(id,teacher_id,calendar_id) ON DELETE CASCADE
);
CREATE FUNCTION google_calendar_private.assert_owner() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='bindings' THEN
   IF NEW.student_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.students s WHERE s.id=NEW.student_id AND s.teacher_id=NEW.teacher_id AND NOT s.archived) THEN
     RAISE EXCEPTION 'Invalid student owner' USING ERRCODE='42501';
   END IF;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=NEW.lesson_id AND l.teacher_id=NEW.teacher_id AND l.student_id IS NOT NULL AND l.group_id IS NULL) THEN
     RAISE EXCEPTION 'Invalid lesson owner or unsupported group' USING ERRCODE='42501';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER binding_owner BEFORE INSERT OR UPDATE ON google_calendar_private.bindings FOR EACH ROW EXECUTE FUNCTION google_calendar_private.assert_owner();
CREATE TRIGGER link_owner BEFORE INSERT OR UPDATE ON google_calendar_private.lesson_links FOR EACH ROW EXECUTE FUNCTION google_calendar_private.assert_owner();
ALTER TABLE google_calendar_private.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_calendar_private.bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_calendar_private.lesson_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA google_calendar_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA google_calendar_private FROM PUBLIC,anon,authenticated;
-- No client RPC/grants yet. Before deployment add scoped teacher RPCs, account
-- access checks and transaction-level revalidation; inspect actual prod schema.
COMMIT;
),
 proof_hash text NOT NULL CHECK(proof_hash ~ '^[A-Za-z0-9_-]{43}
 connection_id uuid NOT NULL, teacher_id uuid NOT NULL, calendar_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('series','event')),
 google_id text NOT NULL CHECK(length(google_id)>0),
 student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
 ignored boolean NOT NULL DEFAULT false,
 CHECK((ignored AND student_id IS NULL) OR (NOT ignored AND student_id IS NOT NULL)),
 PRIMARY KEY(connection_id,kind,google_id),
 FOREIGN KEY(connection_id,teacher_id,calendar_id) REFERENCES google_calendar_private.connections(id,teacher_id,calendar_id) ON DELETE CASCADE
);
CREATE TABLE google_calendar_private.lesson_links (
 connection_id uuid NOT NULL, teacher_id uuid NOT NULL, calendar_id text NOT NULL,
 google_event_id text NOT NULL CHECK(length(google_event_id)>0),
 occurrence_key text NOT NULL CHECK(length(occurrence_key)>0),
 lesson_id bigint NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
 last_google_etag text,
 meet_url text CHECK(meet_url IS NULL OR meet_url ~ '^https://meet[.]google[.]com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
 PRIMARY KEY(connection_id,occurrence_key), UNIQUE(connection_id,google_event_id), UNIQUE(lesson_id),
 FOREIGN KEY(connection_id,teacher_id,calendar_id) REFERENCES google_calendar_private.connections(id,teacher_id,calendar_id) ON DELETE CASCADE
);
CREATE FUNCTION google_calendar_private.assert_owner() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='bindings' THEN
   IF NEW.student_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.students s WHERE s.id=NEW.student_id AND s.teacher_id=NEW.teacher_id AND NOT s.archived) THEN
     RAISE EXCEPTION 'Invalid student owner' USING ERRCODE='42501';
   END IF;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=NEW.lesson_id AND l.teacher_id=NEW.teacher_id AND l.student_id IS NOT NULL AND l.group_id IS NULL) THEN
     RAISE EXCEPTION 'Invalid lesson owner or unsupported group' USING ERRCODE='42501';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER binding_owner BEFORE INSERT OR UPDATE ON google_calendar_private.bindings FOR EACH ROW EXECUTE FUNCTION google_calendar_private.assert_owner();
CREATE TRIGGER link_owner BEFORE INSERT OR UPDATE ON google_calendar_private.lesson_links FOR EACH ROW EXECUTE FUNCTION google_calendar_private.assert_owner();
ALTER TABLE google_calendar_private.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_calendar_private.bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_calendar_private.lesson_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA google_calendar_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA google_calendar_private FROM PUBLIC,anon,authenticated;
-- No client RPC/grants yet. Before deployment add scoped teacher RPCs, account
-- access checks and transaction-level revalidation; inspect actual prod schema.
COMMIT;
),
 verifier_box jsonb NOT NULL CHECK(jsonb_typeof(verifier_box)='object'),
 expires_at timestamptz NOT NULL
);
CREATE TABLE google_calendar_private.oauth_grants (
 teacher_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 google_subject text NOT NULL CHECK(length(google_subject) BETWEEN 1 AND 255),
 refresh_box jsonb NOT NULL CHECK(jsonb_typeof(refresh_box)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE google_calendar_private.oauth_pending ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_calendar_private.oauth_grants ENABLE ROW LEVEL SECURITY;
-- Future trusted server transaction consumes exactly one unexpired pending row
-- matching teacher, proof, state and locked mode generation, then deletes it.
-- Store grant only after another generation check. No browser grants or RPCs yet.
CREATE TABLE google_calendar_private.bindings (
 connection_id uuid NOT NULL, teacher_id uuid NOT NULL, calendar_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('series','event')),
 google_id text NOT NULL CHECK(length(google_id)>0),
 student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
 ignored boolean NOT NULL DEFAULT false,
 CHECK((ignored AND student_id IS NULL) OR (NOT ignored AND student_id IS NOT NULL)),
 PRIMARY KEY(connection_id,kind,google_id),
 FOREIGN KEY(connection_id,teacher_id,calendar_id) REFERENCES google_calendar_private.connections(id,teacher_id,calendar_id) ON DELETE CASCADE
);
CREATE TABLE google_calendar_private.lesson_links (
 connection_id uuid NOT NULL, teacher_id uuid NOT NULL, calendar_id text NOT NULL,
 google_event_id text NOT NULL CHECK(length(google_event_id)>0),
 occurrence_key text NOT NULL CHECK(length(occurrence_key)>0),
 lesson_id bigint NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
 last_google_etag text,
 meet_url text CHECK(meet_url IS NULL OR meet_url ~ '^https://meet[.]google[.]com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
 PRIMARY KEY(connection_id,occurrence_key), UNIQUE(connection_id,google_event_id), UNIQUE(lesson_id),
 FOREIGN KEY(connection_id,teacher_id,calendar_id) REFERENCES google_calendar_private.connections(id,teacher_id,calendar_id) ON DELETE CASCADE
);
CREATE FUNCTION google_calendar_private.assert_owner() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='bindings' THEN
   IF NEW.student_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.students s WHERE s.id=NEW.student_id AND s.teacher_id=NEW.teacher_id AND NOT s.archived) THEN
     RAISE EXCEPTION 'Invalid student owner' USING ERRCODE='42501';
   END IF;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=NEW.lesson_id AND l.teacher_id=NEW.teacher_id AND l.student_id IS NOT NULL AND l.group_id IS NULL) THEN
     RAISE EXCEPTION 'Invalid lesson owner or unsupported group' USING ERRCODE='42501';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER binding_owner BEFORE INSERT OR UPDATE ON google_calendar_private.bindings FOR EACH ROW EXECUTE FUNCTION google_calendar_private.assert_owner();
CREATE TRIGGER link_owner BEFORE INSERT OR UPDATE ON google_calendar_private.lesson_links FOR EACH ROW EXECUTE FUNCTION google_calendar_private.assert_owner();
ALTER TABLE google_calendar_private.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_calendar_private.bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_calendar_private.lesson_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA google_calendar_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA google_calendar_private FROM PUBLIC,anon,authenticated;
-- No client RPC/grants yet. Before deployment add scoped teacher RPCs, account
-- access checks and transaction-level revalidation; inspect actual prod schema.
COMMIT;

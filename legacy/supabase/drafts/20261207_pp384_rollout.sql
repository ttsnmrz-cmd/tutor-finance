-- #384 rollout: install only AFTER both private/gated candidate migrations
-- and only after reviewing production preflight. Grants are separate.
-- No teacher is enrolled by this migration. Existing active sessions never
-- switch protocols; removing a teacher stops enrollment of FUTURE sessions,
-- not the transport used by already-enrolled sessions.
BEGIN;
CREATE TABLE public.pp384_rollout_teachers (
 teacher_id uuid PRIMARY KEY,
 enabled_after timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.pp384_rollout_sessions (
 session_id uuid PRIMARY KEY REFERENCES public.live_sessions(id) ON DELETE CASCADE
);
ALTER TABLE public.pp384_rollout_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pp384_rollout_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pp384_rollout_teachers,public.pp384_rollout_sessions FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pp384_rollout_session_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE new_start boolean;
BEGIN
 IF NEW.status IS DISTINCT FROM 'active' THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN new_start:=true;
 ELSE new_start:=OLD.status='ready'; END IF;
 IF new_start AND NEW.started_at IS NOT NULL AND EXISTS(
  SELECT 1 FROM public.pp384_rollout_teachers t
  WHERE t.teacher_id=NEW.teacher_id AND NEW.started_at>=t.enabled_after
 ) THEN
  INSERT INTO public.pp384_rollout_sessions(session_id) VALUES(NEW.id) ON CONFLICT DO NOTHING;
 END IF;
 IF NEW.material_snapshot_id IS NOT NULL AND EXISTS(
  SELECT 1 FROM public.pp384_rollout_sessions e WHERE e.session_id=NEW.id
 ) THEN
  INSERT INTO public.pp384_enabled_scopes(session_id,snapshot_id,student_id)
  SELECT NEW.id,NEW.material_snapshot_id,p.student_id
  FROM public.live_session_participants p WHERE p.session_id=NEW.id
  ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_rollout_session_trigger() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER pp384_rollout_session
AFTER INSERT OR UPDATE OF status,started_at,material_snapshot_id ON public.live_sessions
FOR EACH ROW EXECUTE FUNCTION public.pp384_rollout_session_trigger();

-- Serialize late participant additions with activation/material changes.
-- BEFORE insertion takes the same session row lock before FK/participant
-- locks; AFTER insertion has the required participant FK row.
CREATE FUNCTION public.pp384_rollout_participant_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.live_sessions s WHERE s.id=NEW.session_id FOR UPDATE;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_rollout_participant_lock() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER pp384_rollout_participant_lock
BEFORE INSERT ON public.live_session_participants
FOR EACH ROW EXECUTE FUNCTION public.pp384_rollout_participant_lock();

CREATE FUNCTION public.pp384_rollout_participant_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.pp384_enabled_scopes(session_id,snapshot_id,student_id)
 SELECT s.id,s.material_snapshot_id,NEW.student_id
 FROM public.live_sessions s JOIN public.pp384_rollout_sessions e ON e.session_id=s.id
 WHERE s.id=NEW.session_id AND s.status='active' AND s.material_snapshot_id IS NOT NULL
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.pp384_rollout_participant_trigger() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER pp384_rollout_participant
AFTER INSERT ON public.live_session_participants
FOR EACH ROW EXECUTE FUNCTION public.pp384_rollout_participant_trigger();
COMMIT;

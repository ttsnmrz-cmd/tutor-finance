-- Draft: apply only to an authorized isolated staging database until rollout approval.
-- Complete the linked pending calendar lesson in the SAME transaction as a
-- successful snapshot finish. No schedule/time/price changes; no historical backfill.
BEGIN;
CREATE FUNCTION public.pp_finish_linked_calendar_lesson() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.lessons
 SET status='conducted'
 WHERE id=NEW.calendar_lesson_id
   AND teacher_id=NEW.teacher_id
   AND status='pending';
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.pp_finish_linked_calendar_lesson() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER pp_finish_linked_calendar_lesson
AFTER UPDATE OF status ON public.live_sessions
FOR EACH ROW
WHEN (OLD.status='active' AND NEW.status='completed'
 AND NEW.ended_at IS NOT NULL AND NEW.material_snapshot_id IS NOT NULL
 AND NEW.calendar_lesson_id IS NOT NULL
 AND OLD.teacher_id IS NOT DISTINCT FROM NEW.teacher_id
 AND OLD.calendar_lesson_id IS NOT DISTINCT FROM NEW.calendar_lesson_id)
EXECUTE FUNCTION public.pp_finish_linked_calendar_lesson();
COMMIT;

-- Preserve historical lesson, membership and payment accounting when a group is removed.
-- The students_group_id_fkey remains ON DELETE SET NULL.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.lessons
  DROP CONSTRAINT lessons_group_id_fkey,
  ADD CONSTRAINT lessons_group_id_fkey FOREIGN KEY (group_id)
    REFERENCES public.groups(id) ON DELETE RESTRICT;
COMMIT;

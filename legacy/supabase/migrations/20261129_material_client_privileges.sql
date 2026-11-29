-- Applied and verified in production on 2026-11-29.
BEGIN;
REVOKE TRUNCATE, TRIGGER, REFERENCES
ON TABLE public.calendar_live_notes,
 public.filler_question_banks,
 public.lesson_block_versions,
 public.lesson_blocks,
 public.material_sections,
 public.teaching_lesson_plans,
 public.teaching_lesson_versions,
 public.vocabulary_sets
FROM anon, authenticated;
COMMIT;

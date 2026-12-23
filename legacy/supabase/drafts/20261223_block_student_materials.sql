-- #512. Both token readers resolve the student then call the same two
-- readers as legacy links. Edge also uses these readers under service_role.
-- Match the resource owner, never the caller's auth.uid().
BEGIN;
DO $migration$
DECLARE
  target record;
  definition text;
  guard text;
BEGIN
  FOR target IN SELECT * FROM (VALUES
    ('public.get_public_student_lesson_material(uuid,bigint)'::regprocedure,
     'WHERE st.id=p_student_id AND NOT st.archived', 'st'),
    ('public.get_public_student_homework_material(uuid,uuid)'::regprocedure,
     'WHERE s.id = p_student_id', 's')
  ) AS readers(reader, anchor, student_alias)
  LOOP
    definition := pg_get_functiondef(target.reader);
    guard := format(' AND NOT EXISTS (
      SELECT 1 FROM public.platform_teacher_controls AS controls
      WHERE controls.teacher_id = %I.teacher_id AND controls.access_status = ''blocked''
    )', target.student_alias);

    -- Preserve installed redaction, group, snapshot and grading logic.
    -- Reject drift instead of silently publishing a partially patched pair.
    IF array_length(string_to_array(definition, target.anchor), 1) <> 2 THEN
      RAISE EXCEPTION 'Unexpected student reader definition: %', target.reader;
    END IF;
    IF strpos(definition, target.anchor || guard) = 0 THEN
      EXECUTE replace(definition, target.anchor, target.anchor || guard);
    END IF;
  END LOOP;
END
$migration$;
COMMIT;

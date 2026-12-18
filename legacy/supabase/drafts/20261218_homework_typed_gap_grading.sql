-- Validate the installed homework reader and grader in staging before release.
-- The patch preserves their authorization and reads keys from the assigned snapshot.
BEGIN;

CREATE OR REPLACE FUNCTION public.pp_normalize_homework_typed_gap(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT lower(btrim(regexp_replace(
   btrim(regexp_replace(replace(normalize(p_value), '’', chr(39)), '[[:space:]]+', ' ', 'g')),
   '[.]$', ''
 )));
$$;
REVOKE ALL ON FUNCTION public.pp_normalize_homework_typed_gap(text) FROM PUBLIC, anon, authenticated;

DO $migration$
DECLARE
 grader regprocedure := 'public.check_secure_student_homework(uuid,uuid,text,jsonb)'::regprocedure;
 reader regprocedure := 'public.get_public_student_homework_material(uuid,uuid)'::regprocedure;
 definition text;
 grader_anchor text := $anchor$ELSE RAISE EXCEPTION 'Unsupported homework exercise' USING ERRCODE='22023'; END IF;$anchor$;
 reader_anchor text := $anchor$ELSE i - 'expected' - 'answer'$anchor$;
 typed_grading text := $sql$
 ELSIF b->>'type'='gaps' AND b->>'choiceMode'='typed' THEN
  IF jsonb_typeof(b->'items') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Incomplete answer keys' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(b->'items')=0
     OR jsonb_array_length(b->'items') <> (SELECT count(*) FROM regexp_matches(coalesce(b->>'content',''), '_{2,}', 'g'))
     OR EXISTS (
      SELECT FROM jsonb_array_elements(b->'items') i
      WHERE coalesce(public.pp_normalize_homework_typed_gap(coalesce(i->>'expected',i->>'prompt')),'')=''
         OR CASE WHEN jsonb_typeof(i->'options')='array' THEN jsonb_array_length(i->'options')>0 ELSE false END
     ) THEN
   RAISE EXCEPTION 'Incomplete answer keys' USING ERRCODE='22023';
  END IF;
  SELECT jsonb_object_agg(gap, CASE
    WHEN answer ~ '^[[:space:]]*$' THEN 'empty'
    WHEN public.pp_normalize_homework_typed_gap(answer)=key THEN 'correct'
    ELSE 'incorrect' END)
  INTO result
  FROM (
    SELECT (ord-1)::text AS gap, coalesce(p_answers->>((ord-1)::text),'') AS answer,
           public.pp_normalize_homework_typed_gap(coalesce(i->>'expected',i->>'prompt')) AS key
    FROM jsonb_array_elements(b->'items') WITH ORDINALITY AS x(i,ord)
  ) slots;
 $sql$;
 typed_projection text := $sql$
  WHEN b->>'type'='gaps' AND b->>'choiceMode'='typed'
  THEN jsonb_strip_nulls(jsonb_build_object('gapSize',i->'gapSize'))
 $sql$;
BEGIN
 definition := pg_get_functiondef(grader);
 IF strpos(definition, btrim(typed_grading))=0 THEN
  IF length(definition)-length(replace(definition,grader_anchor,''))<>length(grader_anchor) THEN
   RAISE EXCEPTION 'Unexpected homework grading definition';
  END IF;
  EXECUTE replace(definition, grader_anchor, typed_grading||grader_anchor);
 END IF;

 definition := pg_get_functiondef(reader);
 IF strpos(definition, btrim(typed_projection))=0 THEN
  IF length(definition)-length(replace(definition,reader_anchor,''))<>length(reader_anchor) THEN
   RAISE EXCEPTION 'Unexpected homework material reader definition';
  END IF;
  EXECUTE replace(definition, reader_anchor, typed_projection||reader_anchor);
 END IF;
END;
$migration$;

NOTIFY pgrst,'reload schema';
COMMIT;

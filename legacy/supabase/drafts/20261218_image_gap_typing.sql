-- Apply after #384, before rolling out typed fields to existing drag snapshots.
-- Preserve the installed validator, its grants and old clients' placement support.
DO $migration$
DECLARE
 definition text := pg_get_functiondef('public.pp384_validate_intent(jsonb,jsonb)'::regprocedure);
 old_clause text := $old$mode='image_gap' AND coalesce(p_block->>'imageGapMode','type')='type' AND f='imageGapAnswers'$old$;
 new_clause text := $new$mode='image_gap' AND coalesce(p_block->>'imageGapMode','type') IN ('type','drag') AND f='imageGapAnswers'$new$;
BEGIN
 IF strpos(definition, new_clause)>0 THEN RETURN; END IF;
 IF strpos(definition, old_clause)=0 THEN
  RAISE EXCEPTION 'Unexpected #384 image gap validator. Review the installed function before updating.';
 END IF;
 EXECUTE replace(definition, old_clause, new_clause);
END
$migration$;

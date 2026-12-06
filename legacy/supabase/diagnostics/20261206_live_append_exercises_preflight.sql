-- Read-only preflight. All required checks must pass. No database changes.
WITH signatures(signature,anchor) AS (VALUES
 ('public.get_teacher_live_snapshot(uuid)', $a$'body',m.body$a$),
 ('public.get_public_student_lesson_material(uuid,bigint)', $a$THEN m.body ELSE$a$),
 ('public.previous_snapshot_state(uuid,uuid,uuid)', $a$previous_material.body=current_material.body$a$)
), readers AS (
 SELECT s.*,p.oid,p.prosecdef,pg_get_userbyid(p.proowner) AS owner,
 CASE WHEN p.oid IS NOT NULL THEN replace(pg_get_functiondef(p.oid),chr(13),'') END AS definition
 FROM signatures s LEFT JOIN pg_proc p ON p.oid=to_regprocedure(s.signature)
)
SELECT signature AS check_name,coalesce(prosecdef AND owner=current_user
 AND length(definition)-length(replace(definition,anchor,''))=length(anchor)
 AND strpos(definition,'pp_live_effective_material')=0
 AND (signature<>'public.get_public_student_lesson_material(uuid,bigint)' OR strpos(definition,'public.pp_strip_private_material_notes(')>0),false) AS passed
FROM readers
UNION ALL SELECT 'snapshot table present',to_regclass('public.live_material_snapshots') IS NOT NULL
UNION ALL SELECT 'progress table present',to_regclass('public.live_snapshot_progress') IS NOT NULL
UNION ALL SELECT 'platform teacher guard present',to_regprocedure('public.platform_teacher_access_mode()') IS NOT NULL
UNION ALL SELECT 'private note projection present',to_regprocedure('public.pp_strip_private_material_notes(jsonb)') IS NOT NULL
UNION ALL SELECT 'not already applied',to_regclass('public.live_material_append_revisions') IS NULL
UNION ALL SELECT 'quiet release window',NOT EXISTS(SELECT 1 FROM public.live_sessions WHERE status='active');

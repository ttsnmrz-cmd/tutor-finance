// Emit SQL only. Never connect to a database from the build.
import {readFileSync} from 'node:fs';
const parts=['core','transaction','readers','transport','api'].map(name=>{
  const sql=readFileSync(new URL('../legacy/supabase/drafts/pp467_live_revision_'+name+'.sql',import.meta.url),'utf8').replaceAll('\r','').trim();
  if(!/^BEGIN;$/m.test(sql)||!sql.endsWith('COMMIT;')||sql.match(/^COMMIT;$/gm)?.length!==1)throw Error('Unexpected transaction in '+name);
  return sql.replace(/^BEGIN;$/m,'').slice(0,-7);
});
console.log(`BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='45s';
DO $pre$
BEGIN
 IF current_user <> 'postgres' OR to_regclass('public.pp467_live_revisions') IS NOT NULL
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND
 (proname LIKE 'pp467_%' OR proname IN ('get_live_revision_context','save_live_material_revision')))
 THEN RAISE EXCEPTION 'Unexpected role or existing #467 installation'; END IF;
 IF EXISTS(SELECT FROM (VALUES
 ('access_snapshot_progress',5,'97c6f8204554188dd0514094b42305c4'),
 ('apply_live_added_exercises',4,'c3d4f2fb5fe5e1ba8cb7fb9433a718cf'),
 ('get_public_student_lesson_material',2,'12321906f8be9e524873fbb94542a1ba'),
 ('get_public_student_lesson_material',3,'0bc7ecd05121d0283633e75d1ab9f310'),
 ('get_public_student_live_resources',4,'3edd220b34bd013f72c00d9d2a82879b'),
 ('get_secure_student_live_resources',4,'c5dfd802c03f1f80d7d55ef9d090102c'),
 ('get_teacher_live_snapshot',1,'b610877a5ee44b789c5355ecfbd38f3d'),
 ('platform_teacher_access_mode',0,'5f18df431439ad07dab1b7a3c921aa29'),
 ('pp384_apply_answer_op_internal',7,'c633ed2c40b40c592747ed49c624cb34'),
 ('pp384_effective_material',2,'2e0dbb94b1996c4d749386741f892dbd'),
 ('pp384_send_transport',11,'b103d90d1ee2cf32fa5187d42d73c026'),
 ('pp527_retain_check_feedback',5,'c9dc831d6d35875587195cc8dec013ea'),
 ('pp_live_effective_material',2,'006f676af0c0ec02d25b974c8ae1c39d'),
 ('previous_snapshot_state',3,'1b75e9a75be46d11b72d4c59ac607a79'),
 ('save_snapshot_progress',6,'13950396923625f43b9cbcebba1d731e'),
 ('pp384_read_transport',5,'8ba09c25d98134589bd7878483b1d221'),
 ('pp_strip_private_material_notes',1,'ef2f7b64457e13ce6492906a9d730038'),
 ('pp384_reduce_answer_op',6,'0249db1b10a1c04c23a1b63e5d40f942'),
 ('pp384_validate_intent',2,'7180dcfef8f9b191bf823a0fa301be94')
 ) AS baseline(name,arity,digest)
 WHERE NOT EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
 AND proname=baseline.name AND pronargs=baseline.arity AND pg_get_userbyid(proowner)='postgres'
 AND md5(replace(prosrc,chr(13),''))=baseline.digest))
 THEN RAISE EXCEPTION 'Review live database dependencies before installing #467'; END IF;
END $pre$;
${parts.join('\n')}
DO $post$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.pp467_live_revisions'::regclass)
 OR EXISTS(SELECT FROM (VALUES ('anon'),('authenticated')) AS r(role_name)
 WHERE has_table_privilege(r.role_name,'public.pp467_live_revisions','SELECT,INSERT,UPDATE,DELETE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'pp467_%'
 AND has_function_privilege(r.role_name,oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'Unexpected client access to #467 internals'; END IF;
END $post$;
COMMIT;`);

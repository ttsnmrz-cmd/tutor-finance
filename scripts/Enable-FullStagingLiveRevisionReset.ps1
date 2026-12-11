# PR329 local-only confirmed exercise reset upgrade.
$ErrorActionPreference='Stop'
if(-not (Get-Command docker -ErrorAction SilentlyContinue)){throw 'Docker CLI not found.'}
if(@(Get-ChildItem Env: | Where-Object {$_.Name -match '^(DOCKER_HOST|DOCKER_CONTEXT|PP_STAGE_.*|COMPOSE_.*)$'}).Count){throw 'Unexpected Docker, Compose or staging environment override.'}
$context=(& docker context show | Out-String).Trim()
if($LASTEXITCODE -ne 0){throw 'Cannot determine Docker context.'}
$endpoint=(& docker context inspect $context --format '{{.Endpoints.docker.Host}}' | Out-String).Trim()
if($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^npipe:////\./pipe/(docker_engine|dockerDesktopLinuxEngine)$'){throw 'Only local Docker Desktop is supported.'}
$project='pp-full-staging'
$db='pp-full-staging-db-1'
$auth='pp-full-staging-auth-1'
$rest='pp-full-staging-rest-1'
$storage='pp-full-staging-storage-1'
$realtime='pp-full-staging-realtime-1'
$gateway='pp-full-staging-gateway-1'
$front='pp-full-staging-loopback'
$network='pp-full-staging-private'
$root=Join-Path $env:LOCALAPPDATA 'ProfiProfit\FullStaging'
$base=Join-Path $root 'compose.yml'
$envPath=Join-Path $root 'local.env'
$authEnv=Join-Path $root 'auth.env'
$overlay=Join-Path $root 'compose.auth.yml'
function Inspect([string[]]$Arguments){
  $raw=& docker @Arguments
  if($LASTEXITCODE -ne 0){throw 'Docker inspection failed.'}
  $objects=@(($raw -join [Environment]::NewLine) | ConvertFrom-Json)
  if($objects.Count -ne 1){throw 'Unexpected Docker inspection result.'}
  return $objects[0]
}
function Assert-LocalContainer($c,[string]$service,[string]$image){
  $nets=@($c.NetworkSettings.Networks.PSObject.Properties.Name)
  if($c.Config.Labels.'com.docker.compose.project' -cne $project -or $c.Config.Labels.'com.docker.compose.service' -cne $service -or $c.Config.Image -cne $image -or $nets.Count -ne 1 -or $nets[0] -cne $network -or $c.HostConfig.Privileged -or $c.HostConfig.PublishAllPorts){throw 'Container ownership or isolation check failed.'}
}
foreach($path in @($base,$envPath)){if(-not(Test-Path -LiteralPath $path -PathType Leaf)){throw 'Original full staging configuration missing.'}}
if([IO.File]::ReadAllText($envPath).Trim() -cnotmatch '^PP_STAGE_DB_PASSWORD=[0-9a-f]{64}$'){throw 'Unexpected local database environment file.'}
$n=Inspect @('network','inspect',$network)
if($n.Internal -ne $true -or $n.Labels.'com.docker.compose.project' -cne $project -or $n.Labels.'com.docker.compose.network' -cne 'private'){throw 'Network isolation failed.'}
foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cnotin @($db,$auth,$rest,$storage,$realtime,$gateway)){throw 'Unexpected staging network peer.'}}
$c=Inspect @('inspect','--type','container',$db)
Assert-LocalContainer $c 'db' 'public.ecr.aws/supabase/postgres:17.12.0.002'
if(-not $c.State.Running -or $c.State.Health.Status -cne 'healthy' -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Database is not healthy or has a published port.'}
$m=@($c.Mounts | Where-Object {$_.Destination -eq '/var/lib/postgresql/data'})
if($m.Count -ne 1 -or $m[0].Type -cne 'volume' -or $m[0].Name -cne 'pp-full-staging-db-data'){throw 'Unexpected database volume.'}
Remove-Variable c

$c=Inspect @('inspect','--type','container',$auth)
Assert-LocalContainer $c 'auth' 'public.ecr.aws/supabase/gotrue:v2.198.0'
if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Auth is not internal-only and running.'}
if(-not(Test-Path -LiteralPath $authEnv)){throw 'Local Auth environment missing.'}
$keyLine=[IO.File]::ReadAllText($authEnv).Trim()
if($keyLine -cnotmatch '^PP_STAGE_JWT_SECRET=[0-9a-f]{96}$'){throw 'Invalid local JWT configuration.'}
$key=$keyLine.Substring('PP_STAGE_JWT_SECRET='.Length)
if($c.Config.Env -cnotcontains "GOTRUE_JWT_SECRET=$key" -or $c.Config.Env -cnotcontains 'GOTRUE_DISABLE_SIGNUP=true' -or -not(@($c.Config.Env | Where-Object {$_ -cmatch '^GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:[0-9a-f]{64}@db:5432/postgres$'}).Count -eq 1)){throw 'Unexpected Auth configuration.'}
Remove-Variable c,keyLine
function SqlRead([string]$sql){
  $raw=$sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1
  if($LASTEXITCODE -ne 0){throw 'Local database read failed.'}
  return ($raw -join [Environment]::NewLine)
}
$gate=SqlRead @'
BEGIN READ ONLY;
SELECT jsonb_build_object('cron',current_setting('cron.launch_active_jobs',true),
 'pg_net',EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net'),
 'tables',(SELECT count(*) FROM pg_tables WHERE schemaname='public'),
 'unexpected_users',(SELECT count(*) FROM auth.users WHERE email IS NULL OR email NOT IN ('teacher-a@example.invalid','teacher-b@example.invalid','admin@example.invalid')));
ROLLBACK;
'@
$g=$gate | ConvertFrom-Json
if($g.cron -cne 'off' -or $g.pg_net -ne $false -or $g.tables -ne 49 -or $g.unexpected_users -ne 0){throw 'Database gate failed; no users created.'}

foreach($spec in @(@{name=$rest;service='rest';image='public.ecr.aws/supabase/postgrest:v16.6'},@{name=$storage;service='storage';image='public.ecr.aws/supabase/storage-api:v1.98.8'},@{name=$realtime;service='realtime';image='supabase/realtime:v2.177.1'})){
  $c=Inspect @('inspect','--type','container',$spec.name)
  Assert-LocalContainer $c $spec.service $spec.image
  if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Existing service isolation failed.'}
  Remove-Variable c
}
if([int](SqlRead 'SELECT count(*) FROM auth.users;') -ne 3){throw 'Expected exactly three synthetic Auth users.'}


$page=& curl.exe --noproxy '*' --silent --max-time 5 http://127.0.0.1:8785/
if($LASTEXITCODE -ne 0 -or -not ($page -join '').Contains('LOCAL STAGING - PR #329 - aacf80be5409')){throw 'Open the existing reviewed PR329 staging website first.'}
$sql=@'
BEGIN;
DO $gate$
DECLARE f regprocedure:=to_regprocedure('public.apply_active_lesson_revision(uuid,uuid,integer)');
BEGIN
 IF current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off' OR EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net') OR (SELECT count(*) FROM auth.users)<>3 OR EXISTS(SELECT 1 FROM auth.users WHERE email IS NULL OR email NOT IN ('teacher-a@example.invalid','teacher-b@example.invalid','admin@example.invalid')) THEN RAISE EXCEPTION 'Unexpected local database'; END IF;
 IF f IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=f AND prosecdef AND proowner='supabase_admin'::regrole AND 'search_path=""'=ANY(proconfig)
 AND (btrim(prosrc,E'\n\r ')=btrim($old$
DECLARE s public.live_sessions%ROWTYPE; old public.live_material_snapshots%ROWTYPE;
 p public.teaching_lesson_plans%ROWTYPE; next_id uuid;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_expected_snapshot_id THEN RAISE EXCEPTION 'Lesson material changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 SELECT * INTO old FROM public.live_material_snapshots WHERE id=s.material_snapshot_id AND session_id=s.id AND teacher_id=s.teacher_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Snapshot unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.teaching_lesson_plans WHERE id=old.source_plan_id AND teacher_id=s.teacher_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source material unavailable' USING ERRCODE='42501'; END IF;
 IF p.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Material revision changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 IF old.body=p.body THEN RETURN old.id; END IF;
 -- The first release intentionally refuses incompatible saved work rather than silently resetting it.
 -- Answer keys are block-id-prefixed. A changed answered/passed block is not safe to migrate.
 IF EXISTS (
  SELECT 1 FROM public.live_snapshot_progress q
  CROSS JOIN LATERAL (
   SELECT split_part(k,':',1) AS block_id FROM jsonb_object_keys(q.state->'answers') k
   UNION SELECT jsonb_array_elements_text(q.state->'passed')
  ) used
  WHERE q.session_id=s.id AND q.snapshot_id=old.id
  AND NOT EXISTS (
   SELECT 1 FROM jsonb_array_elements(old.body->'blocks') a
   JOIN jsonb_array_elements(p.body->'blocks') b ON b->>'id'=a->>'id' AND b=a
   WHERE a->>'id'=used.block_id
  )
 ) THEN RAISE EXCEPTION 'An answered exercise changed; saved work is protected' USING ERRCODE='PT422'; END IF;
 -- A new immutable snapshot is deliberately distinct, even if an earlier revision had identical content.
 INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
 VALUES(s.id,s.teacher_id,p.id,p.revision,NULL,p.body) RETURNING id INTO next_id;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state,revision)
 SELECT q.session_id,next_id,q.student_id,
 jsonb_set(q.state,'{position}',CASE WHEN EXISTS(
  SELECT 1 FROM jsonb_array_elements(p.body->'blocks') b WHERE b->>'id'=q.state->>'position' AND NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ) THEN q.state->'position' ELSE 'null'::jsonb END),1
 FROM public.live_snapshot_progress q WHERE q.session_id=s.id AND q.snapshot_id=old.id;
 UPDATE public.live_sessions SET material_snapshot_id=next_id,material_plan_id=p.id,material_version_id=NULL,updated_at=now() WHERE id=s.id;
 RETURN next_id;
END;
$old$,E'\n\r ') OR btrim(prosrc,E'\n\r ')=btrim($new$
DECLARE s public.live_sessions%ROWTYPE; old public.live_material_snapshots%ROWTYPE;
 p public.teaching_lesson_plans%ROWTYPE; next_id uuid; compatible text[]; changed text[];
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_expected_snapshot_id THEN RAISE EXCEPTION 'Lesson material changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 SELECT * INTO old FROM public.live_material_snapshots WHERE id=s.material_snapshot_id AND session_id=s.id AND teacher_id=s.teacher_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Snapshot unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.teaching_lesson_plans WHERE id=old.source_plan_id AND teacher_id=s.teacher_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source material unavailable' USING ERRCODE='42501'; END IF;
 IF p.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Material revision changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 IF old.body=p.body THEN RETURN old.id; END IF;
 -- Preserve answer addresses. Ignore display-only metadata. Grading key edits are
 -- permitted only for renderers whose persisted answers do not depend on the key.
 -- Do not infer identity for reordered/removed index-addressed questions.
 WITH pairs AS (
  SELECT a AS old_block,b AS new_block,a->>'id' AS id
  FROM jsonb_array_elements(old.body->'blocks') a
  JOIN jsonb_array_elements(p.body->'blocks') b ON b->>'id'=a->>'id'
  WHERE NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ), normalized AS (
  SELECT *,
   old_block - ARRAY['title','instructions','teacherNote','privateNotes','editorFormatting','minutes','stage','objectives','role','joinPrevious','freeOrdering'] AS old_shape,
   new_block - ARRAY['title','instructions','teacherNote','privateNotes','editorFormatting','minutes','stage','objectives','role','joinPrevious','freeOrdering'] AS new_shape
  FROM pairs
 ), matched AS (
  SELECT *,old_block=new_block OR old_shape=new_shape OR (
   old_shape->>'type'=new_shape->>'type'
   AND old_shape->>'choiceMode' IS NOT DISTINCT FROM new_shape->>'choiceMode'
   AND (
    -- Fixed-index typed gaps: the input addresses do not depend on expected answers.
    (old_shape->>'type'='gaps' AND old_shape->>'choiceMode'='typed'
     AND old_shape-'items'-'content'=new_shape-'items'-'content'
     AND jsonb_array_length(old_shape->'items')=jsonb_array_length(new_shape->'items')
     AND (SELECT count(*) FROM regexp_matches(coalesce(old_shape->>'content',''),'_{2,}','g'))=(SELECT count(*) FROM regexp_matches(coalesce(new_shape->>'content',''),'_{2,}','g'))
     AND (
       old_shape->>'content'=new_shape->>'content'
       OR old_shape->'items'=new_shape->'items'
     )
     AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(old_shape->'items') WITH ORDINALITY a(i,n)
      JOIN jsonb_array_elements(new_shape->'items') WITH ORDINALITY b(i,n) USING(n)
      WHERE a.i-ARRAY['expected','gapSize','editorFormatting'] IS DISTINCT FROM b.i-ARRAY['expected','gapSize','editorFormatting']
     ))
    OR
    -- True/false and single/multi choice retain original option indices, so
    -- changed grading keys are safe when prompts and option order are unchanged.
    ((old_shape->>'type'='true_false' OR (old_shape->>'type'='questions' AND old_shape->>'choiceMode'='single'))
     AND old_shape-'items'=new_shape-'items'
     AND jsonb_array_length(old_shape->'items')=jsonb_array_length(new_shape->'items')
     AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(old_shape->'items') WITH ORDINALITY a(i,n)
      JOIN jsonb_array_elements(new_shape->'items') WITH ORDINALITY b(i,n) USING(n)
      WHERE a.i-ARRAY['expected','choiceAnswerIndex','choiceAnswerIndices','editorFormatting'] IS DISTINCT FROM b.i-ARRAY['expected','choiceAnswerIndex','choiceAnswerIndices','editorFormatting']
     ))
   )
  ) AS safe
  FROM normalized
 )
 SELECT coalesce(array_agg(id) FILTER(WHERE safe),ARRAY[]::text[]),
        coalesce(array_agg(id) FILTER(WHERE old_shape IS DISTINCT FROM new_shape),ARRAY[]::text[])
 INTO compatible,changed FROM matched;
 -- Navigation and grading marks alone must not block correcting an exercise.
 -- Actual incompatible answers are retained in the old immutable snapshot;
 -- keep blocking structural changes until an explicit archive/review UX exists.
 IF EXISTS (
  SELECT 1 FROM public.live_snapshot_progress q
  CROSS JOIN LATERAL jsonb_each(q.state->'answers') AS ans(k,v)
  WHERE q.session_id=s.id AND q.snapshot_id=old.id
  AND NOT (split_part(ans.k,':',1)=ANY(compatible))
  AND split_part(ans.k,':',2) NOT IN ('checked','reset-epoch')
  AND ans.v NOT IN ('null'::jsonb,'{}'::jsonb,'[]'::jsonb,'""'::jsonb)
 ) THEN RAISE EXCEPTION 'An incompatible answered exercise changed; saved work is protected' USING ERRCODE='PT422'; END IF;
 -- A new immutable snapshot is deliberately distinct, even if an earlier revision had identical content.
 INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
 VALUES(s.id,s.teacher_id,p.id,p.revision,NULL,p.body) RETURNING id INTO next_id;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state,revision)
 SELECT q.session_id,next_id,q.student_id,
 jsonb_set(jsonb_set(jsonb_set(q.state,'{answers}',coalesce((
  SELECT jsonb_object_agg(ans.k,ans.v)
  FROM jsonb_each(q.state->'answers') ans(k,v)
  WHERE split_part(ans.k,':',1)=ANY(compatible)
    AND NOT (split_part(ans.k,':',1)=ANY(changed) AND split_part(ans.k,':',2)='checked')
 ),'{}'::jsonb)),'{passed}',coalesce((
  SELECT jsonb_agg(x.id ORDER BY x.n) FROM jsonb_array_elements_text(q.state->'passed') WITH ORDINALITY x(id,n)
  WHERE x.id=ANY(compatible) AND NOT x.id=ANY(changed)
 ),'[]'::jsonb)),'{position}',CASE WHEN EXISTS(
  SELECT 1 FROM jsonb_array_elements(p.body->'blocks') b WHERE b->>'id'=q.state->>'position' AND NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ) THEN q.state->'position' ELSE 'null'::jsonb END),1
 FROM public.live_snapshot_progress q WHERE q.session_id=s.id AND q.snapshot_id=old.id;
 UPDATE public.live_sessions SET material_snapshot_id=next_id,material_plan_id=p.id,material_version_id=NULL,updated_at=now() WHERE id=s.id;
 RETURN next_id;
END;
$new$,E'\n\r ') OR btrim(prosrc,E'\n\r ')=btrim($wrapper$
 SELECT public.apply_active_lesson_revision(p_session_id,p_expected_snapshot_id,p_expected_revision,ARRAY[]::text[])
$wrapper$,E'\n\r '))) THEN RAISE EXCEPTION 'Existing local revision RPC differs'; END IF;
 IF to_regprocedure('public.apply_active_lesson_revision(uuid,uuid,integer,text[])') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.apply_active_lesson_revision(uuid,uuid,integer,text[])') AND prosecdef AND proowner='supabase_admin'::regrole AND 'search_path=""'=ANY(proconfig) AND btrim(prosrc,E'\n\r ')=btrim($reset$
DECLARE s public.live_sessions%ROWTYPE; old public.live_material_snapshots%ROWTYPE;
 p public.teaching_lesson_plans%ROWTYPE; next_id uuid; compatible text[]; changed text[]; affected text[]; approved text[];
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_expected_snapshot_id THEN RAISE EXCEPTION 'Lesson material changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 SELECT * INTO old FROM public.live_material_snapshots WHERE id=s.material_snapshot_id AND session_id=s.id AND teacher_id=s.teacher_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Snapshot unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.teaching_lesson_plans WHERE id=old.source_plan_id AND teacher_id=s.teacher_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source material unavailable' USING ERRCODE='42501'; END IF;
 IF p.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Material revision changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 IF old.body=p.body THEN RETURN old.id; END IF;
 -- Preserve answer addresses. Ignore display-only metadata. Grading key edits are
 -- permitted only for renderers whose persisted answers do not depend on the key.
 -- Do not infer identity for reordered/removed index-addressed questions.
 WITH pairs AS (
  SELECT a AS old_block,b AS new_block,a->>'id' AS id
  FROM jsonb_array_elements(old.body->'blocks') a
  JOIN jsonb_array_elements(p.body->'blocks') b ON b->>'id'=a->>'id'
  WHERE NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ), normalized AS (
  SELECT *,
   old_block - ARRAY['title','instructions','teacherNote','privateNotes','editorFormatting','minutes','stage','objectives','role','joinPrevious','freeOrdering'] AS old_shape,
   new_block - ARRAY['title','instructions','teacherNote','privateNotes','editorFormatting','minutes','stage','objectives','role','joinPrevious','freeOrdering'] AS new_shape
  FROM pairs
 ), matched AS (
  SELECT *,old_block=new_block OR old_shape=new_shape OR (
   old_shape->>'type'=new_shape->>'type'
   AND old_shape->>'choiceMode' IS NOT DISTINCT FROM new_shape->>'choiceMode'
   AND (
    -- Fixed-index typed gaps: the input addresses do not depend on expected answers.
    (old_shape->>'type'='gaps' AND old_shape->>'choiceMode'='typed'
     AND old_shape-'items'-'content'=new_shape-'items'-'content'
     AND jsonb_array_length(old_shape->'items')=jsonb_array_length(new_shape->'items')
     AND (SELECT count(*) FROM regexp_matches(coalesce(old_shape->>'content',''),'_{2,}','g'))=(SELECT count(*) FROM regexp_matches(coalesce(new_shape->>'content',''),'_{2,}','g'))
     AND (
       old_shape->>'content'=new_shape->>'content'
       OR old_shape->'items'=new_shape->'items'
     )
     AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(old_shape->'items') WITH ORDINALITY a(i,n)
      JOIN jsonb_array_elements(new_shape->'items') WITH ORDINALITY b(i,n) USING(n)
      WHERE a.i-ARRAY['expected','gapSize','editorFormatting'] IS DISTINCT FROM b.i-ARRAY['expected','gapSize','editorFormatting']
     ))
    OR
    -- True/false and single/multi choice retain original option indices, so
    -- changed grading keys are safe when prompts and option order are unchanged.
    ((old_shape->>'type'='true_false' OR (old_shape->>'type'='questions' AND old_shape->>'choiceMode'='single'))
     AND old_shape-'items'=new_shape-'items'
     AND jsonb_array_length(old_shape->'items')=jsonb_array_length(new_shape->'items')
     AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(old_shape->'items') WITH ORDINALITY a(i,n)
      JOIN jsonb_array_elements(new_shape->'items') WITH ORDINALITY b(i,n) USING(n)
      WHERE a.i-ARRAY['expected','choiceAnswerIndex','choiceAnswerIndices','editorFormatting'] IS DISTINCT FROM b.i-ARRAY['expected','choiceAnswerIndex','choiceAnswerIndices','editorFormatting']
     ))
   )
  ) AS safe
  FROM normalized
 )
 SELECT coalesce(array_agg(id) FILTER(WHERE safe),ARRAY[]::text[]),
        coalesce(array_agg(id) FILTER(WHERE old_shape IS DISTINCT FROM new_shape),ARRAY[]::text[])
 INTO compatible,changed FROM matched;
 -- Return only affected exercise IDs, not student answers. Confirm the exact set
 -- again under the session lock, so new affected exercises require fresh consent.
 SELECT coalesce(array_agg(DISTINCT split_part(ans.k,':',1) ORDER BY split_part(ans.k,':',1)),ARRAY[]::text[])
 INTO affected
 FROM public.live_snapshot_progress q
 CROSS JOIN LATERAL jsonb_each(q.state->'answers') AS ans(k,v)
 WHERE q.session_id=s.id AND q.snapshot_id=old.id
 AND NOT (split_part(ans.k,':',1)=ANY(compatible))
 AND split_part(ans.k,':',2) NOT IN ('checked','reset-epoch')
 AND ans.v NOT IN ('null'::jsonb,'{}'::jsonb,'[]'::jsonb,'""'::jsonb);
 IF p_reset_exercise_ids IS NULL OR cardinality(p_reset_exercise_ids)>1000 OR array_position(p_reset_exercise_ids,NULL) IS NOT NULL THEN
  RAISE EXCEPTION 'Invalid reset confirmation' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(array_agg(DISTINCT id ORDER BY id),ARRAY[]::text[]) INTO approved FROM unnest(p_reset_exercise_ids) x(id);
 IF approved IS DISTINCT FROM affected THEN
  RAISE EXCEPTION 'Changed exercises require confirmation' USING ERRCODE='PT422',DETAIL=to_jsonb(affected)::text;
 END IF;
 -- Previous immutable snapshots retain all original answers. The new snapshot
 -- receives only compatible answers and marks, even after explicit confirmation.
 -- A new immutable snapshot is deliberately distinct, even if an earlier revision had identical content.
 INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
 VALUES(s.id,s.teacher_id,p.id,p.revision,NULL,p.body) RETURNING id INTO next_id;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state,revision)
 SELECT q.session_id,next_id,q.student_id,
 jsonb_set(jsonb_set(jsonb_set(q.state,'{answers}',coalesce((
  SELECT jsonb_object_agg(ans.k,ans.v)
  FROM jsonb_each(q.state->'answers') ans(k,v)
  WHERE split_part(ans.k,':',1)=ANY(compatible)
    AND NOT (split_part(ans.k,':',1)=ANY(changed) AND split_part(ans.k,':',2)='checked')
 ),'{}'::jsonb)),'{passed}',coalesce((
  SELECT jsonb_agg(x.id ORDER BY x.n) FROM jsonb_array_elements_text(q.state->'passed') WITH ORDINALITY x(id,n)
  WHERE x.id=ANY(compatible) AND NOT x.id=ANY(changed)
 ),'[]'::jsonb)),'{position}',CASE WHEN EXISTS(
  SELECT 1 FROM jsonb_array_elements(p.body->'blocks') b WHERE b->>'id'=q.state->>'position' AND NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ) THEN q.state->'position' ELSE 'null'::jsonb END),1
 FROM public.live_snapshot_progress q WHERE q.session_id=s.id AND q.snapshot_id=old.id;
 UPDATE public.live_sessions SET material_snapshot_id=next_id,material_plan_id=p.id,material_version_id=NULL,updated_at=now() WHERE id=s.id;
 RETURN next_id;
END;
$reset$,E'\n\r ')) THEN RAISE EXCEPTION 'Existing confirmed reset RPC differs'; END IF;
END $gate$;
CREATE OR REPLACE FUNCTION public.apply_active_lesson_revision(p_session_id uuid,p_expected_snapshot_id uuid,p_expected_revision integer,p_reset_exercise_ids text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; old public.live_material_snapshots%ROWTYPE;
 p public.teaching_lesson_plans%ROWTYPE; next_id uuid; compatible text[]; changed text[]; affected text[]; approved text[];
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active lesson unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_expected_snapshot_id THEN RAISE EXCEPTION 'Lesson material changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 SELECT * INTO old FROM public.live_material_snapshots WHERE id=s.material_snapshot_id AND session_id=s.id AND teacher_id=s.teacher_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Snapshot unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.teaching_lesson_plans WHERE id=old.source_plan_id AND teacher_id=s.teacher_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source material unavailable' USING ERRCODE='42501'; END IF;
 IF p.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Material revision changed; reopen the editor' USING ERRCODE='PT409'; END IF;
 IF old.body=p.body THEN RETURN old.id; END IF;
 -- Preserve answer addresses. Ignore display-only metadata. Grading key edits are
 -- permitted only for renderers whose persisted answers do not depend on the key.
 -- Do not infer identity for reordered/removed index-addressed questions.
 WITH pairs AS (
  SELECT a AS old_block,b AS new_block,a->>'id' AS id
  FROM jsonb_array_elements(old.body->'blocks') a
  JOIN jsonb_array_elements(p.body->'blocks') b ON b->>'id'=a->>'id'
  WHERE NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ), normalized AS (
  SELECT *,
   old_block - ARRAY['title','instructions','teacherNote','privateNotes','editorFormatting','minutes','stage','objectives','role','joinPrevious','freeOrdering'] AS old_shape,
   new_block - ARRAY['title','instructions','teacherNote','privateNotes','editorFormatting','minutes','stage','objectives','role','joinPrevious','freeOrdering'] AS new_shape
  FROM pairs
 ), matched AS (
  SELECT *,old_block=new_block OR old_shape=new_shape OR (
   old_shape->>'type'=new_shape->>'type'
   AND old_shape->>'choiceMode' IS NOT DISTINCT FROM new_shape->>'choiceMode'
   AND (
    -- Fixed-index typed gaps: the input addresses do not depend on expected answers.
    (old_shape->>'type'='gaps' AND old_shape->>'choiceMode'='typed'
     AND old_shape-'items'-'content'=new_shape-'items'-'content'
     AND jsonb_array_length(old_shape->'items')=jsonb_array_length(new_shape->'items')
     AND (SELECT count(*) FROM regexp_matches(coalesce(old_shape->>'content',''),'_{2,}','g'))=(SELECT count(*) FROM regexp_matches(coalesce(new_shape->>'content',''),'_{2,}','g'))
     AND (
       old_shape->>'content'=new_shape->>'content'
       OR old_shape->'items'=new_shape->'items'
     )
     AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(old_shape->'items') WITH ORDINALITY a(i,n)
      JOIN jsonb_array_elements(new_shape->'items') WITH ORDINALITY b(i,n) USING(n)
      WHERE a.i-ARRAY['expected','gapSize','editorFormatting'] IS DISTINCT FROM b.i-ARRAY['expected','gapSize','editorFormatting']
     ))
    OR
    -- True/false and single/multi choice retain original option indices, so
    -- changed grading keys are safe when prompts and option order are unchanged.
    ((old_shape->>'type'='true_false' OR (old_shape->>'type'='questions' AND old_shape->>'choiceMode'='single'))
     AND old_shape-'items'=new_shape-'items'
     AND jsonb_array_length(old_shape->'items')=jsonb_array_length(new_shape->'items')
     AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(old_shape->'items') WITH ORDINALITY a(i,n)
      JOIN jsonb_array_elements(new_shape->'items') WITH ORDINALITY b(i,n) USING(n)
      WHERE a.i-ARRAY['expected','choiceAnswerIndex','choiceAnswerIndices','editorFormatting'] IS DISTINCT FROM b.i-ARRAY['expected','choiceAnswerIndex','choiceAnswerIndices','editorFormatting']
     ))
   )
  ) AS safe
  FROM normalized
 )
 SELECT coalesce(array_agg(id) FILTER(WHERE safe),ARRAY[]::text[]),
        coalesce(array_agg(id) FILTER(WHERE old_shape IS DISTINCT FROM new_shape),ARRAY[]::text[])
 INTO compatible,changed FROM matched;
 -- Return only affected exercise IDs, not student answers. Confirm the exact set
 -- again under the session lock, so new affected exercises require fresh consent.
 SELECT coalesce(array_agg(DISTINCT split_part(ans.k,':',1) ORDER BY split_part(ans.k,':',1)),ARRAY[]::text[])
 INTO affected
 FROM public.live_snapshot_progress q
 CROSS JOIN LATERAL jsonb_each(q.state->'answers') AS ans(k,v)
 WHERE q.session_id=s.id AND q.snapshot_id=old.id
 AND NOT (split_part(ans.k,':',1)=ANY(compatible))
 AND split_part(ans.k,':',2) NOT IN ('checked','reset-epoch')
 AND ans.v NOT IN ('null'::jsonb,'{}'::jsonb,'[]'::jsonb,'""'::jsonb);
 IF p_reset_exercise_ids IS NULL OR cardinality(p_reset_exercise_ids)>1000 OR array_position(p_reset_exercise_ids,NULL) IS NOT NULL THEN
  RAISE EXCEPTION 'Invalid reset confirmation' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(array_agg(DISTINCT id ORDER BY id),ARRAY[]::text[]) INTO approved FROM unnest(p_reset_exercise_ids) x(id);
 IF approved IS DISTINCT FROM affected THEN
  RAISE EXCEPTION 'Changed exercises require confirmation' USING ERRCODE='PT422',DETAIL=to_jsonb(affected)::text;
 END IF;
 -- Previous immutable snapshots retain all original answers. The new snapshot
 -- receives only compatible answers and marks, even after explicit confirmation.
 -- A new immutable snapshot is deliberately distinct, even if an earlier revision had identical content.
 INSERT INTO public.live_material_snapshots(session_id,teacher_id,source_plan_id,source_revision,source_version_id,body)
 VALUES(s.id,s.teacher_id,p.id,p.revision,NULL,p.body) RETURNING id INTO next_id;
 INSERT INTO public.live_snapshot_progress(session_id,snapshot_id,student_id,state,revision)
 SELECT q.session_id,next_id,q.student_id,
 jsonb_set(jsonb_set(jsonb_set(q.state,'{answers}',coalesce((
  SELECT jsonb_object_agg(ans.k,ans.v)
  FROM jsonb_each(q.state->'answers') ans(k,v)
  WHERE split_part(ans.k,':',1)=ANY(compatible)
    AND NOT (split_part(ans.k,':',1)=ANY(changed) AND split_part(ans.k,':',2)='checked')
 ),'{}'::jsonb)),'{passed}',coalesce((
  SELECT jsonb_agg(x.id ORDER BY x.n) FROM jsonb_array_elements_text(q.state->'passed') WITH ORDINALITY x(id,n)
  WHERE x.id=ANY(compatible) AND NOT x.id=ANY(changed)
 ),'[]'::jsonb)),'{position}',CASE WHEN EXISTS(
  SELECT 1 FROM jsonb_array_elements(p.body->'blocks') b WHERE b->>'id'=q.state->>'position' AND NOT coalesce((b->>'hiddenFromStudent')::boolean,false)
 ) THEN q.state->'position' ELSE 'null'::jsonb END),1
 FROM public.live_snapshot_progress q WHERE q.session_id=s.id AND q.snapshot_id=old.id;
 UPDATE public.live_sessions SET material_snapshot_id=next_id,material_plan_id=p.id,material_version_id=NULL,updated_at=now() WHERE id=s.id;
 RETURN next_id;
END;
$$;
-- Preserve the existing non-destructive endpoint for older Classroom builds.
CREATE OR REPLACE FUNCTION public.apply_active_lesson_revision(p_session_id uuid,p_expected_snapshot_id uuid,p_expected_revision integer)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.apply_active_lesson_revision(p_session_id,p_expected_snapshot_id,p_expected_revision,ARRAY[]::text[])
$$;
REVOKE ALL ON FUNCTION public.apply_active_lesson_revision(uuid,uuid,integer),public.apply_active_lesson_revision(uuid,uuid,integer,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_active_lesson_revision(uuid,uuid,integer),public.apply_active_lesson_revision(uuid,uuid,integer,text[]) TO authenticated;
SAVEPOINT live_probes;
SELECT set_config('pp.stage.a',(SELECT id::text FROM auth.users WHERE email='teacher-a@example.invalid'),true) IS NOT NULL;
SELECT set_config('pp.stage.b',(SELECT id::text FROM auth.users WHERE email='teacher-b@example.invalid'),true) IS NOT NULL;
SELECT set_config('pp.stage.token_a',(SELECT access_token::text FROM public.student_portal_access WHERE student_id='30100000-0000-4000-8000-000000000001'),true) IS NOT NULL;
SELECT set_config('pp.stage.token_b',(SELECT access_token::text FROM public.student_portal_access WHERE student_id='30100000-0000-4000-8000-000000000002'),true) IS NOT NULL;
DO $$
DECLARE plan uuid:=gen_random_uuid(); lesson bigint:=90000000301;
BEGIN
 IF EXISTS(SELECT 1 FROM public.lessons WHERE id=lesson) THEN RAISE EXCEPTION 'Probe lesson ID is occupied'; END IF;
 INSERT INTO public.lessons(id,student,date,price,status,teacher_id,"time",duration,student_id)
 OVERRIDING SYSTEM VALUE VALUES(lesson,'Stage live probe',current_date,0,'pending',current_setting('pp.stage.a')::uuid,'12:00',60,'30100000-0000-4000-8000-000000000001');
 INSERT INTO public.teaching_lesson_plans(id,teacher_id,body) VALUES(plan,current_setting('pp.stage.a')::uuid,
 '{"title":"Stage live probe","duration":60,"stages":[{"id":"s","name":"Warm-up / Lead-in","minutes":5}],"teacherNote":"stage-private-marker","blocks":[{"id":"b","stage":"s","type":"text","title":"Probe","content":"Hello","minutes":5,"items":[],"teacherNote":"stage-private-marker"}]}'::jsonb);
 PERFORM set_config('pp.stage.plan',plan::text,true);
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.a'),true) IS NOT NULL;
DO $$
DECLARE s uuid; snap jsonb;
BEGIN
 s:=public.open_calendar_live_session(90000000301,current_setting('pp.stage.plan')::uuid,NULL);
 PERFORM public.start_calendar_live_session(s);
 snap:=public.get_teacher_live_snapshot(s);
 IF snap->>'status' IS DISTINCT FROM 'active' OR snap->>'id' IS NULL OR NOT coalesce(snap->'participants' ? '30100000-0000-4000-8000-000000000001',false) OR position('stage-private-marker' in snap::text)=0 THEN RAISE EXCEPTION 'Teacher snapshot invalid'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.live_sessions WHERE id=s AND teacher_id=auth.uid()) THEN RAISE EXCEPTION 'Owner session read failed'; END IF;
 PERFORM public.save_calendar_session_notes(s,'Local notes probe','<p>Local notes probe</p>');
 IF public.get_teacher_calendar_session_notes(s)->>'plain' IS DISTINCT FROM 'Local notes probe' THEN RAISE EXCEPTION 'Teacher notes save failed'; END IF;
 PERFORM set_config('pp.stage.session',s::text,true);
 PERFORM set_config('pp.stage.snapshot',snap->>'id',true);
END $$;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.b'),true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; denied boolean:=false;
BEGIN
 IF EXISTS(SELECT 1 FROM public.live_sessions WHERE id=s) OR public.get_teacher_live_snapshot(s) IS NOT NULL OR public.get_teacher_calendar_session_notes(s) IS NOT NULL THEN RAISE EXCEPTION 'Peer teacher data leaked'; END IF;
 BEGIN PERFORM public.start_calendar_live_session(s); EXCEPTION WHEN raise_exception OR insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Peer teacher start accepted'; END IF;
 denied:=false;
 BEGIN PERFORM public.open_calendar_live_session(90000000301,current_setting('pp.stage.plan')::uuid,NULL); EXCEPTION WHEN raise_exception OR insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Peer teacher open accepted'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; snap uuid:=current_setting('pp.stage.snapshot')::uuid;
 a uuid:=current_setting('pp.stage.token_a')::uuid; b uuid:=current_setting('pp.stage.token_b')::uuid;
 sid uuid:='30100000-0000-4000-8000-000000000001'; invalid uuid:=gen_random_uuid(); material jsonb; conditional jsonb; progress jsonb; v bigint; state jsonb:='{"answers":{"b:stage-probe":"answer"},"position":null,"passed":[]}'::jsonb;
BEGIN
 material:=public.get_secure_student_lesson_material(a,90000000301);
 IF material->>'status' IS DISTINCT FROM 'active' OR material->>'snapshot_id' IS DISTINCT FROM snap::text OR material->'plan'->>'title' IS DISTINCT FROM 'Stage live probe' OR position('stage-private-marker' in material::text)>0 THEN RAISE EXCEPTION 'Student material invalid or private notes leaked'; END IF;
 IF public.get_secure_student_lesson_material(b,90000000301) IS NOT NULL THEN RAISE EXCEPTION 'Foreign student material leaked'; END IF;
 conditional:=public.get_secure_student_lesson_material(a,90000000301,NULL);
 IF conditional->>'changed' IS DISTINCT FROM 'true' OR conditional->'data' IS DISTINCT FROM material THEN RAISE EXCEPTION 'Conditional material reader invalid'; END IF;
 IF public.get_secure_student_lesson_material(a,90000000301,conditional->>'version')->>'changed' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Unchanged material returned as changed'; END IF;
 BEGIN PERFORM public.get_secure_student_lesson_material(invalid,90000000301);RAISE EXCEPTION 'Invalid token accepted';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 progress:=public.get_snapshot_progress_with_status(s,snap,sid,a);
 IF (progress->>'revision')::bigint IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Initial progress invalid'; END IF;
 v:=public.save_snapshot_progress(s,snap,sid,0,state,a);
 IF v IS DISTINCT FROM 1 OR public.get_snapshot_progress_with_status(s,snap,sid,a)->'state' IS DISTINCT FROM state THEN RAISE EXCEPTION 'Student progress save failed'; END IF;
 BEGIN PERFORM public.save_snapshot_progress(s,snap,sid,0,state,a);RAISE EXCEPTION 'Stale revision accepted';EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;END;
 BEGIN PERFORM public.get_snapshot_progress_with_status(s,snap,sid,b);RAISE EXCEPTION 'Foreign progress read accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.save_snapshot_progress(s,snap,sid,1,state,b);RAISE EXCEPTION 'Foreign progress write accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.get_snapshot_progress_with_status(s,snap,sid,NULL);RAISE EXCEPTION 'No-token progress read accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF public.get_secure_calendar_notes(a,90000000301)->>'plain' IS DISTINCT FROM 'Local notes probe' OR public.get_secure_calendar_notes(b,90000000301) IS NOT NULL THEN RAISE EXCEPTION 'Notes isolation failed'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.a'),true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; snap uuid:=current_setting('pp.stage.snapshot')::uuid; sid uuid:='30100000-0000-4000-8000-000000000001';
BEGIN
 IF public.get_snapshot_progress_with_status(s,snap,sid,NULL)->'state'->'answers'->>'b:stage-probe' IS DISTINCT FROM 'answer' THEN RAISE EXCEPTION 'Teacher cannot read saved student answer'; END IF;
END $$;

RESET ROLE;
UPDATE public.teaching_lesson_plans SET body=jsonb_set(jsonb_set(body,'{title}','"Stage corrected title"'),'{blocks,0,title}','"Stage corrected exercise title"'),revision=revision+1 WHERE id=current_setting('pp.stage.plan')::uuid;
SELECT set_config('pp.stage.rev',(SELECT revision::text FROM public.teaching_lesson_plans WHERE id=current_setting('pp.stage.plan')::uuid),true) IS NOT NULL;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.b'),true) IS NOT NULL;
DO $$
BEGIN
 BEGIN PERFORM public.apply_active_lesson_revision(current_setting('pp.stage.session')::uuid,current_setting('pp.stage.snapshot')::uuid,current_setting('pp.stage.rev')::int);
 RAISE EXCEPTION 'Peer teacher apply accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.a'),true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; old uuid:=current_setting('pp.stage.snapshot')::uuid; n uuid;
BEGIN
 n:=public.apply_active_lesson_revision(s,old,current_setting('pp.stage.rev')::int);
 IF n=old OR public.get_teacher_live_snapshot(s)->'body'->>'title' IS DISTINCT FROM 'Stage corrected title' OR public.get_snapshot_progress_with_status(s,n,'30100000-0000-4000-8000-000000000001',NULL)->'state'->'answers'->>'b:stage-probe' IS DISTINCT FROM 'answer' THEN RAISE EXCEPTION 'Revision or progress migration failed'; END IF;
 PERFORM set_config('pp.stage.new_snapshot',n::text,true);
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true) IS NOT NULL;
DO $$
BEGIN
 IF public.get_secure_student_lesson_material(current_setting('pp.stage.token_a')::uuid,90000000301)->>'snapshot_id' IS DISTINCT FROM current_setting('pp.stage.new_snapshot') OR public.get_secure_student_lesson_material(current_setting('pp.stage.token_a')::uuid,90000000301)->'plan'->>'title' IS DISTINCT FROM 'Stage corrected title' THEN RAISE EXCEPTION 'Student latest snapshot failed'; END IF;
 BEGIN PERFORM public.apply_active_lesson_revision(current_setting('pp.stage.session')::uuid,current_setting('pp.stage.new_snapshot')::uuid,current_setting('pp.stage.rev')::int);RAISE EXCEPTION 'Anonymous apply accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;

RESET ROLE;
UPDATE public.teaching_lesson_plans SET body=jsonb_set(body,'{blocks,0,content}','"Changed content"'),revision=revision+1 WHERE id=current_setting('pp.stage.plan')::uuid;
SELECT set_config('pp.stage.rev',(SELECT revision::text FROM public.teaching_lesson_plans WHERE id=current_setting('pp.stage.plan')::uuid),true) IS NOT NULL;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.a'),true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; prior uuid:=current_setting('pp.stage.new_snapshot')::uuid; rev int:=current_setting('pp.stage.rev')::int; n uuid; details text;
BEGIN
 BEGIN PERFORM public.apply_active_lesson_revision(s,prior,rev); RAISE EXCEPTION 'Unconfirmed reset accepted'; EXCEPTION WHEN SQLSTATE 'PT422' THEN GET STACKED DIAGNOSTICS details=PG_EXCEPTION_DETAIL; IF details::jsonb IS DISTINCT FROM '["b"]'::jsonb THEN RAISE EXCEPTION 'Incorrect reset list'; END IF; END;
 BEGIN PERFORM public.apply_active_lesson_revision(s,prior,rev,ARRAY['b','other']);RAISE EXCEPTION 'Excessive reset accepted';EXCEPTION WHEN SQLSTATE 'PT422' THEN NULL;END;
 n:=public.apply_active_lesson_revision(s,prior,rev,ARRAY['b']);
 IF n=prior OR public.get_snapshot_progress_with_status(s,n,'30100000-0000-4000-8000-000000000001',NULL)->'state'->'answers' IS DISTINCT FROM '{}'::jsonb OR public.get_snapshot_progress_with_status(s,prior,'30100000-0000-4000-8000-000000000001',NULL)->'state'->'answers'->>'b:stage-probe' IS DISTINCT FROM 'answer' THEN RAISE EXCEPTION 'Confirmed reset or historical retention failed';END IF;
END $$;
RESET ROLE;
DO $$
BEGIN
 IF has_function_privilege('anon','public.apply_active_lesson_revision(uuid,uuid,integer,text[])','EXECUTE') OR NOT has_function_privilege('authenticated','public.apply_active_lesson_revision(uuid,uuid,integer,text[])','EXECUTE') OR has_function_privilege('anon','public.apply_active_lesson_revision(uuid,uuid,integer)','EXECUTE') OR NOT has_function_privilege('authenticated','public.apply_active_lesson_revision(uuid,uuid,integer)','EXECUTE') THEN RAISE EXCEPTION 'Revision ACL failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.live_material_snapshots WHERE id=current_setting('pp.stage.snapshot')::uuid AND body->'blocks'->0->>'title'='Probe') THEN RAISE EXCEPTION 'Original snapshot was changed'; END IF;
END $$;
ROLLBACK TO SAVEPOINT live_probes;
NOTIFY pgrst,'reload schema';
COMMIT;
'@
$null=SqlRead $sql
Write-Output 'PASS: confirmed reset, exact affected exercise list, preserved historical answers and existing isolation; all probe data rolled back.'
Write-Output 'PASS: local revision RPC updated. Import the new reviewed PR329 catalog and switch to its website.'

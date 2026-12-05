# Read-only local staging inventory (#301). No secrets or row contents are printed.
$ErrorActionPreference = 'Stop'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker CLI not found.' }
if ($env:DOCKER_HOST -or $env:DOCKER_CONTEXT) { throw 'Docker environment override present. Use the normal local Docker Desktop context.' }
$context = (& docker context show | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $context) { throw 'Cannot determine Docker context.' }
$endpoint = (& docker context inspect $context --format '{{.Endpoints.docker.Host}}' | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^npipe:////\./pipe/(docker_engine|dockerDesktopLinuxEngine)$') {
    throw 'Only the local Windows Docker Desktop named pipe is accepted.'
}
$project = 'pp-snapshot-acceptance'
$db = 'pp-snapshot-acceptance-db-1'
Write-Output '=== LOCAL STAGING INVENTORY (#301) ==='
Write-Output "Docker context: $context"
Write-Output '=== Tools ==='
foreach ($name in @('node','git','pnpm')) {
    if (Get-Command $name -ErrorAction SilentlyContinue) { & $name --version } else { Write-Output "$name unavailable" }
}
Write-Output '=== Existing QA services (read-only) ==='
& docker ps -a --filter "label=com.docker.compose.project=$project" --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Ports}}'
if ($LASTEXITCODE -ne 0) { throw 'Cannot list local containers.' }
Write-Output '=== Previous QA application container ==='
& docker ps -a --filter 'ancestor=profiprofit-qa-284' --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Ports}}'
Write-Output '=== Local database inventory ==='
$runningNames = @(& docker ps --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=db' --format '{{.Names}}')
if ($LASTEXITCODE -ne 0) { throw 'Cannot list running local QA databases.' }
if ($runningNames -cnotcontains $db) {
    Write-Output 'Expected running local QA database not found. No SQL executed.'
    return
}
# Parse JSON in PowerShell instead of passing quoted Go template arguments.
$inspectionJson = & docker inspect --type container $db
if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect local QA database.' }
$inspection = @((($inspectionJson -join "`n") | ConvertFrom-Json))
if ($inspection.Count -ne 1 -or
    $inspection[0].Config.Labels.'com.docker.compose.project' -cne $project -or
    $inspection[0].Config.Labels.'com.docker.compose.service' -cne 'db' -or
    $inspection[0].State.Running -ne $true) {
    throw 'Unexpected database container. No SQL executed.'
}
Remove-Variable inspectionJson, inspection
$sql = @'
BEGIN READ ONLY;
SELECT jsonb_pretty(jsonb_build_object(
 'postgres_version', current_setting('server_version'),
 'cron_launch_active_jobs', current_setting('cron.launch_active_jobs', true),
 'extensions', (SELECT coalesce(jsonb_agg(extname ORDER BY extname),'[]'::jsonb) FROM pg_extension WHERE extname IN ('pg_cron','pg_net')),
 'relations', (SELECT jsonb_object_agg(name, to_regclass(name) IS NOT NULL)
   FROM unnest(ARRAY['auth.users','public.profiles','public.students','public.lessons','public.payments','public.student_portal_access','public.teaching_lesson_plans','public.live_snapshot_progress','public.calendar_live_notes','public.homework_assignments','storage.objects','system_health_private.observations']) AS x(name)),
 'rpc_names', (SELECT coalesce(jsonb_agg(DISTINCT p.proname ORDER BY p.proname),'[]'::jsonb)
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname IN ('get_platform_system_health','get_platform_admin_dashboard_v2','platform_admin_is_admin','get_secure_student_cabinet','get_public_student_cabinet','get_secure_student_lesson_material','get_secure_calendar_notes','get_secure_student_homework','pp_stage_student')),
 'rls_enabled', (SELECT coalesce(jsonb_object_agg(c.relname,c.relrowsecurity),'{}'::jsonb)
   FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relname IN ('students','lessons','payments','profiles','teaching_lesson_plans','homework_assignments'))
));
ROLLBACK;
'@
$sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw 'Local read-only schema inventory failed. Existing QA is unchanged.' }
Write-Output '=== Inventory complete. No services started, stopped or modified. ==='

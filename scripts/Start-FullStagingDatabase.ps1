# Local synthetic database only. Never points to an existing QA or production DB.
$ErrorActionPreference = 'Stop'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker CLI not found.' }
if ($env:DOCKER_HOST -or $env:DOCKER_CONTEXT -or $env:PP_STAGE_DB_PASSWORD) { throw 'Unexpected Docker or staging environment override.' }
$context = (& docker context show | Out-String).Trim()
if ($LASTEXITCODE -ne 0) { throw 'Docker context unavailable.' }
$endpoint = (& docker context inspect $context --format '{{.Endpoints.docker.Host}}' | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^npipe:////\./pipe/(docker_engine|dockerDesktopLinuxEngine)$') { throw 'Only local Windows Docker Desktop is supported.' }
$project = 'pp-full-staging'
$db = 'pp-full-staging-db-1'
$network = 'pp-full-staging-private'
$volume = 'pp-full-staging-db-data'
$root = Join-Path $env:LOCALAPPDATA 'ProfiProfit\FullStaging'
$composePath = Join-Path $root 'compose.yml'
$envPath = Join-Path $root 'local.env'
$yaml = @'
name: pp-full-staging
services:
  db:
    image: public.ecr.aws/supabase/postgres:17.12.0.002
    command: [postgres, -c, shared_preload_libraries=pg_cron, -c, cron.use_background_workers=on, -c, cron.launch_active_jobs=off, -c, wal_level=logical, -c, 'listen_addresses=*']
    environment:
      POSTGRES_PASSWORD: ${PP_STAGE_DB_PASSWORD:?}
      PGDATA: /var/lib/postgresql/data
    volumes:
      - database:/var/lib/postgresql/data
    networks: [private]
    healthcheck:
      test: [CMD, pg_isready, -h, 127.0.0.1, -U, postgres]
      interval: 3s
      timeout: 3s
      retries: 40
volumes:
  database:
    name: pp-full-staging-db-data
networks:
  private:
    name: pp-full-staging-private
    internal: true
'@
function Read-DockerJson([string[]]$Arguments) {
    $raw = & docker @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'Docker inspect failed.' }
    $objects = @(($raw -join [Environment]::NewLine) | ConvertFrom-Json)
    if ($objects.Count -ne 1) { throw 'Unexpected Docker inspection result.' }
    return $objects[0]
}
function Assert-Network {
    $n = Read-DockerJson @('network','inspect',$network)
    if ($n.Internal -ne $true -or $n.Labels.'com.docker.compose.project' -cne $project -or $n.Labels.'com.docker.compose.network' -cne 'private') { throw 'Network isolation/ownership check failed.' }
}
function Assert-Volume {
    $v = Read-DockerJson @('volume','inspect',$volume)
    if ($v.Labels.'com.docker.compose.project' -cne $project -or $v.Labels.'com.docker.compose.volume' -cne 'database' -or $v.Driver -cne 'local') { throw 'Unexpected staging volume.' }
}
function Assert-Database {
    $c = Read-DockerJson @('inspect','--type','container',$db)
    if ($c.Config.Labels.'com.docker.compose.project' -cne $project -or $c.Config.Labels.'com.docker.compose.service' -cne 'db' -or $c.Config.Image -cne 'public.ecr.aws/supabase/postgres:17.12.0.002') { throw 'Unexpected staging container.' }
    $nets = @($c.NetworkSettings.Networks.PSObject.Properties.Name)
    $hasPorts = ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)
    if ($nets.Count -ne 1 -or $nets[0] -cne $network -or $hasPorts -or $c.HostConfig.PublishAllPorts -or $c.HostConfig.Privileged) { throw 'Database network or port check failed.' }
    $mounts = @($c.Mounts | Where-Object { $_.Destination -eq '/var/lib/postgresql/data' })
    if ($mounts.Count -ne 1 -or $mounts[0].Type -cne 'volume' -or $mounts[0].Name -cne $volume) { throw 'Unexpected database data mount.' }
    return $c
}
$nets = @(& docker network ls --format '{{.Name}}')
if ($LASTEXITCODE -ne 0) { throw 'Cannot list Docker networks.' }
$volumes = @(& docker volume ls --format '{{.Name}}')
if ($LASTEXITCODE -ne 0) { throw 'Cannot list Docker volumes.' }
$containers = @(& docker ps -a --format '{{.Names}}')
if ($LASTEXITCODE -ne 0) { throw 'Cannot list Docker containers.' }
if ($nets -ccontains $network) { Assert-Network }
if ($volumes -ccontains $volume) { Assert-Volume }
if ($containers -ccontains $db) { $null = Assert-Database }
if ((($nets -ccontains $network) -or ($volumes -ccontains $volume) -or ($containers -ccontains $db)) -and (-not (Test-Path -LiteralPath $envPath) -or -not (Test-Path -LiteralPath $composePath))) { throw 'Existing staging resources without the original configuration. No reset performed.' }
if (-not (Test-Path -LiteralPath $root)) { $null = New-Item -ItemType Directory -Path $root }
if (Test-Path -LiteralPath $composePath) {
    if ([IO.File]::ReadAllText($composePath) -cne $yaml) { throw 'Existing compose configuration differs. No overwrite performed.' }
} else { [IO.File]::WriteAllText($composePath,$yaml,[Text.Encoding]::ASCII) }
if (-not (Test-Path -LiteralPath $envPath)) {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $password = ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
    [IO.File]::WriteAllText($envPath,"PP_STAGE_DB_PASSWORD=$password"+[Environment]::NewLine,[Text.Encoding]::ASCII)
    Remove-Variable password,bytes
}
if ([IO.File]::ReadAllText($envPath).Trim() -cnotmatch '^PP_STAGE_DB_PASSWORD=[0-9a-f]{64}$') { throw 'Unexpected staging environment file. Do not send its contents.' }
$compose = @('compose','--project-name',$project,'--env-file',$envPath,'-f',$composePath)
& docker @compose config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Compose configuration invalid.' }
& docker @compose up -d --pull never --wait db
if ($LASTEXITCODE -ne 0) { throw 'Local staging database did not start. No automatic reset or pull.' }
Assert-Network
Assert-Volume
$c = Assert-Database
if (-not $c.State.Running -or $c.State.Health.Status -cne 'healthy') { throw 'Database not healthy.' }
Remove-Variable c
$sql = @'
BEGIN READ ONLY;
SELECT jsonb_build_object(
 'cron',current_setting('cron.launch_active_jobs',true),
 'pg_net_installed',EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net'),
 'students_exists',to_regclass('public.students') IS NOT NULL,
 'postgres_version',current_setting('server_version')
);
ROLLBACK;
'@
$result = @($sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1)
if ($LASTEXITCODE -ne 0) { throw 'Read-only safety query failed.' }
$check = ($result -join [Environment]::NewLine) | ConvertFrom-Json
if ($check.cron -cne 'off' -or $check.pg_net_installed -ne $false) { throw 'Cron/pg_net safety gate failed. Do not load schema or start app.' }
Write-Output '=== FULL STAGING DATABASE ==='
Write-Output "Project: $project"
Write-Output 'Database: healthy; dedicated named volume; internal network; no published ports'
Write-Output ($check | ConvertTo-Json)
Write-Output 'PASS: database safety preflight. Application schema, Auth and UI are not installed.'

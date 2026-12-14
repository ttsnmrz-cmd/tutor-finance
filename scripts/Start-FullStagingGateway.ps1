# Start a deny-by-default loopback diagnostic gateway (#301).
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
 'unexpected_users',(SELECT count(*) FROM auth.users WHERE email IS NULL OR email NOT IN ('teacher-a@example.invalid','teacher-b@example.invalid')));
ROLLBACK;
'@
$g=$gate | ConvertFrom-Json
if($g.cron -cne 'off' -or $g.pg_net -ne $false -or $g.tables -ne 48 -or $g.unexpected_users -ne 0){throw 'Database gate failed; no users created.'}

foreach($spec in @(@{name=$rest;service='rest';image='public.ecr.aws/supabase/postgrest:v16.6'},@{name=$storage;service='storage';image='public.ecr.aws/supabase/storage-api:v1.98.8'},@{name=$realtime;service='realtime';image='supabase/realtime:v2.177.1'})){
  $c=Inspect @('inspect','--type','container',$spec.name)
  Assert-LocalContainer $c $spec.service $spec.image
  if(-not $c.State.Running -or ($null -ne $c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0)){throw 'Existing service isolation failed.'}
  Remove-Variable c
}
if([int](SqlRead 'SELECT count(*) FROM auth.users;') -ne 2){throw 'Expected exactly two synthetic Auth users.'}

$verify=SqlRead @'
SELECT jsonb_build_object(
 'receive_policies',(SELECT count(*) FROM pg_policies WHERE schemaname='realtime' AND tablename='messages' AND cmd='SELECT'),
 'direct_send_policies',(SELECT count(*) FROM pg_policies WHERE schemaname='realtime' AND tablename='messages' AND cmd<>'SELECT'),
 'test_lesson_rolled_back',NOT EXISTS(SELECT 1 FROM public.lessons WHERE id=-30101),
 'anon_teacher_rpc',has_function_privilege('anon','public.send_teacher_realtime_event(uuid,jsonb)','EXECUTE')
);
'@
$check=$verify | ConvertFrom-Json
if($check.receive_policies -ne 2 -or $check.direct_send_policies -ne 0 -or $check.test_lesson_rolled_back -ne $true -or $check.anon_teacher_rpc -ne $false){throw 'Private Realtime policy prerequisite failed.'}
$gatewayOverlay=Join-Path $root 'compose.gateway.yml'
$gatewayConfig=Join-Path $root 'gateway-health.conf'
$imageFile=Join-Path $root 'gateway-image.txt'
$tag='nginx:1.30.8-alpine3.24'
$names=@(& docker ps -a --format '{{.Names}}')
if($LASTEXITCODE -ne 0){throw 'Cannot list containers.'}
$nets=@(& docker network ls --format '{{.Name}}')
if($LASTEXITCODE -ne 0){throw 'Cannot list networks.'}
function Assert-Front{
  $n=Inspect @('network','inspect',$front)
  if($n.Labels.'com.docker.compose.project' -cne $project -or $n.Labels.'com.docker.compose.network' -cne 'loopback' -or $n.Driver -cne 'bridge' -or $n.Internal -eq $true){throw 'Unexpected gateway network.'}
  foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cne $gateway){throw 'Unexpected gateway network peer.'}}
}
if($nets -ccontains $front){Assert-Front}
if((($names -ccontains $gateway) -or ($nets -ccontains $front)) -and (-not(Test-Path -LiteralPath $gatewayOverlay) -or -not(Test-Path -LiteralPath $gatewayConfig) -or -not(Test-Path -LiteralPath $imageFile))){throw 'Existing gateway resources without original configuration.'}
if(-not(Test-Path -LiteralPath $imageFile)){
  $images=@(& docker image ls --format '{{.Repository}}:{{.Tag}}')
  if($LASTEXITCODE -ne 0){throw 'Cannot list images.'}
  if($images -cnotcontains $tag){
    Write-Output 'Downloading official Nginx image for the loopback gateway only.'
    & docker pull $tag
    if($LASTEXITCODE -ne 0){throw 'Gateway image download failed.'}
  }
  $img=Inspect @('image','inspect',$tag)
  $digests=@($img.RepoDigests | Where-Object {$_ -cmatch '^(docker\.io/library/)?nginx@sha256:[0-9a-f]{64}$'})
  if($digests.Count -lt 1){throw 'Cannot pin official gateway image digest.'}
  [IO.File]::WriteAllText($imageFile,$digests[0],[Text.Encoding]::ASCII)
  Remove-Variable img,digests
}
$image=[IO.File]::ReadAllText($imageFile).Trim()
if($image -cnotmatch '^(docker\.io/library/)?nginx@sha256:[0-9a-f]{64}$'){throw 'Unexpected gateway image pin.'}
$img=Inspect @('image','inspect',$image)
if($img.RepoDigests -cnotcontains $image){throw 'Pinned gateway image unavailable.'}
$imageId=$img.Id
Remove-Variable img
function Assert-Gateway($c){
  $gn=@($c.NetworkSettings.Networks.PSObject.Properties.Name)
  if($c.Config.Labels.'com.docker.compose.project' -cne $project -or $c.Config.Labels.'com.docker.compose.service' -cne 'gateway' -or $c.Image -cne $imageId -or $gn.Count -ne 2 -or $gn -cnotcontains $network -or $gn -cnotcontains $front -or $c.HostConfig.Privileged -or $c.HostConfig.PublishAllPorts -or $c.HostConfig.ReadonlyRootfs -ne $true -or $c.Config.User -cne '101:101' -or $c.HostConfig.CapDrop -cnotcontains 'ALL'){throw 'Unexpected gateway container or privileges.'}
  $bindings=@($c.HostConfig.PortBindings.'8080/tcp')
  if(@($c.HostConfig.PortBindings.PSObject.Properties).Count -ne 1 -or $bindings.Count -ne 1 -or $bindings[0].HostIp -cne '127.0.0.1' -or $bindings[0].HostPort -cne '8785'){throw 'Gateway must be bound to loopback only.'}
  $mounts=@($c.Mounts | Where-Object {$_.Type -ne 'tmpfs'})
  if($mounts.Count -ne 1 -or $mounts[0].Type -cne 'bind' -or $mounts[0].Destination -cne '/etc/nginx/pp-health.conf' -or $mounts[0].RW -ne $false){throw 'Unexpected gateway mount.'}
}
if($names -ccontains $gateway){
  $c=Inspect @('inspect','--type','container',$gateway)
  Assert-Gateway $c
  Remove-Variable c
}
$nginx=@'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  access_log off;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server_tokens off;
  default_type text/plain;
  server {
    listen 8080 default_server;
    server_name _;
    if ($http_host != "127.0.0.1:8785") { return 403; }
    if ($request_method !~ ^(GET|HEAD)$) { return 405; }
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Content-Security-Policy "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" always;
    proxy_connect_timeout 3s;
    proxy_read_timeout 5s;
    proxy_pass_request_headers off;
    proxy_pass_request_body off;
    proxy_set_header Content-Length "";
    location = / {
      return 200 "ProfiProfit LOCAL STAGING - gateway diagnostics only\nAuth, REST, Storage and Realtime stay private.\nApplication routes are disabled.\n";
    }
    location = /health {
      return 200 "pp-full-staging-gateway\n";
    }
    location = /health/auth {
      proxy_pass http://auth:9999/health;
    }
    location = /health/storage {
      proxy_pass http://storage:5000/status;
    }
    location / { return 404; }
  }
}
'@
if(Test-Path -LiteralPath $gatewayConfig){
  if([IO.File]::ReadAllText($gatewayConfig) -cne $nginx){throw 'Existing gateway config differs. No overwrite.'}
}else{[IO.File]::WriteAllText($gatewayConfig,$nginx,[Text.Encoding]::ASCII)}
$yaml=@'
services:
  gateway:
    image: __IMAGE__
    entrypoint: [nginx, -g, 'daemon off;', -c, /etc/nginx/pp-health.conf]
    user: '101:101'
    read_only: true
    cap_drop: [ALL]
    security_opt: ['no-new-privileges:true']
    tmpfs:
      - /tmp:rw,noexec,nosuid,size=16m,mode=1777
    networks: [private, loopback]
    ports:
      - '127.0.0.1:8785:8080'
    volumes:
      - ./gateway-health.conf:/etc/nginx/pp-health.conf:ro
networks:
  loopback:
    name: pp-full-staging-loopback
    driver: bridge
    driver_opts:
      com.docker.network.bridge.host_binding_ipv4: '127.0.0.1'
'@
$yaml=$yaml.Replace('__IMAGE__',$image)
if(Test-Path -LiteralPath $gatewayOverlay){
  if([IO.File]::ReadAllText($gatewayOverlay) -cne $yaml){throw 'Existing gateway compose differs. No overwrite.'}
}else{[IO.File]::WriteAllText($gatewayOverlay,$yaml,[Text.Encoding]::ASCII)}
$compose=@('compose','--project-name',$project,'--env-file',$envPath,'--env-file',$authEnv,'--env-file',(Join-Path $root 'storage.env'),'--env-file',(Join-Path $root 'realtime.env'),'-f',$base,'-f',$overlay,'-f',(Join-Path $root 'compose.rest.yml'),'-f',(Join-Path $root 'compose.storage.yml'),'-f',(Join-Path $root 'compose.realtime.yml'),'-f',$gatewayOverlay)
$configRaw=& docker @compose config --format json
if($LASTEXITCODE -ne 0){throw 'Compose configuration invalid.'}
$config=($configRaw -join [Environment]::NewLine) | ConvertFrom-Json
$a=$config.services.gateway
$ports=@($a.ports)
if(@($config.services.PSObject.Properties.Name).Count -ne 6 -or $a.image -cne $image -or @($a.networks.PSObject.Properties.Name).Count -ne 2 -or $a.networks.PSObject.Properties.Name -cnotcontains 'private' -or $a.networks.PSObject.Properties.Name -cnotcontains 'loopback' -or $ports.Count -ne 1 -or $ports[0].host_ip -cne '127.0.0.1' -or [string]$ports[0].published -cne '8785' -or [string]$ports[0].target -cne '8080' -or $config.networks.private.internal -ne $true -or $config.networks.private.name -cne $network -or $config.networks.loopback.name -cne $front -or $a.read_only -ne $true -or $a.user -cne '101:101' -or $a.cap_drop -cnotcontains 'ALL'){throw 'Rendered gateway configuration failed safety check.'}
foreach($s in @('db','auth','rest','storage','realtime')){
  $service=$config.services.$s
  if(@($service.networks.PSObject.Properties.Name).Count -ne 1 -or $service.networks.PSObject.Properties.Name -cnotcontains 'private' -or ($null -ne $service.ports -and @($service.ports).Count -gt 0)){throw 'Backend service network changed. Gateway not started.'}
}
Remove-Variable configRaw,config,a,service
& docker @compose up -d --no-deps --pull never gateway
if($LASTEXITCODE -ne 0){throw 'Gateway start failed. No backend reset performed.'}
$c=Inspect @('inspect','--type','container',$gateway)
Assert-Gateway $c
if(-not $c.State.Running){throw 'Gateway is not running.'}
Remove-Variable c
Assert-Front
function HttpStatus([string]$route){
  $r=& curl.exe --noproxy '*' --silent --max-time 5 --output NUL --write-out '%{http_code}' ("http://127.0.0.1:8785"+$route)
  if($LASTEXITCODE -ne 0){return '000'}
  return [string]$r
}
$ok=$false
for($i=0;$i -lt 15;$i++){
  if((HttpStatus '/health') -eq '200'){$ok=$true;break}
  Start-Sleep -Seconds 1
}
if(-not $ok){throw 'Windows loopback gateway did not respond.'}
foreach($route in @('/','/health/auth','/health/storage')){
  if((HttpStatus $route) -ne '200'){throw "Diagnostic route failed: $route"}
}
foreach($route in @('/auth/v1/admin/users','/rest/v1/students','/storage/v1/object','/realtime/v1/websocket','/functions/v1/anything')){
  if((HttpStatus $route) -ne '404'){throw "Unexpectedly open application route: $route"}
}
Write-Output 'PASS: Windows loopback diagnostic gateway at http://127.0.0.1:8785/'
Write-Output 'PASS: local Auth and Storage health through gateway; application routes denied.'
Write-Output 'Backend remains internal-only. Gateway has a separate frontend bridge; full egress and WebSocket tests remain pending.'

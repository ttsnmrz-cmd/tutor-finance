# PR329 local-only switch guard; preserve current site and existing data.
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


$gatewayOverlay=Join-Path $root 'compose.gateway.yml'
$gatewayConfig=Join-Path $root 'gateway-health.conf'
$imageFile=Join-Path $root 'gateway-image.txt'
$image=[IO.File]::ReadAllText($imageFile).Trim()
if($image -cnotmatch '^(docker\.io/library/)?nginx@sha256:[0-9a-f]{64}$'){throw 'Unexpected gateway image pin.'}
$img=Inspect @('image','inspect',$image)
if($img.RepoDigests -cnotcontains $image){throw 'Pinned gateway image unavailable.'}
$imageId=$img.Id
Remove-Variable img
$expectedHealth=@'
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
$expectedYaml=@'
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
$expectedYaml=$expectedYaml.Replace('__IMAGE__',$image)
if([IO.File]::ReadAllText($gatewayConfig) -cne $expectedHealth -or [IO.File]::ReadAllText($gatewayOverlay) -cne $expectedYaml){throw 'Original diagnostic gateway configuration differs.'}
$n=Inspect @('network','inspect',$front)
if($n.Labels.'com.docker.compose.project' -cne $project -or $n.Labels.'com.docker.compose.network' -cne 'loopback' -or $n.Driver -cne 'bridge' -or $n.Internal -eq $true){throw 'Unexpected gateway network.'}
foreach($peer in $n.Containers.PSObject.Properties.Value){if($peer.Name -cne $gateway){throw 'Unexpected gateway network peer.'}}
function Assert-Gateway($c,[bool]$app){
 $gn=@($c.NetworkSettings.Networks.PSObject.Properties.Name)
 if($c.Config.Labels.'com.docker.compose.project' -cne $project -or $c.Config.Labels.'com.docker.compose.service' -cne 'gateway' -or $c.Image -cne $imageId -or $gn.Count -ne 2 -or $gn -cnotcontains $network -or $gn -cnotcontains $front -or $c.HostConfig.Privileged -or $c.HostConfig.PublishAllPorts -or $c.HostConfig.ReadonlyRootfs -ne $true -or $c.Config.User -cne '101:101' -or $c.HostConfig.CapDrop -cnotcontains 'ALL'){throw 'Unexpected gateway container or privileges.'}
 $bindings=@($c.HostConfig.PortBindings.'8080/tcp')
 if(@($c.HostConfig.PortBindings.PSObject.Properties).Count -ne 1 -or $bindings.Count -ne 1 -or $bindings[0].HostIp -cne '127.0.0.1' -or $bindings[0].HostPort -cne '8785'){throw 'Gateway must be bound to loopback only.'}
 $mounts=@($c.Mounts | Where-Object {$_.Type -ne 'tmpfs'})
 $expected=@('/etc/nginx/pp-health.conf')
 if($app){$expected+=@('/etc/nginx/pp-site.conf','/srv/pp-site')}
 if($mounts.Count -ne $expected.Count -or @($mounts | Where-Object {$_.Type -cne 'bind' -or $_.RW -ne $false -or $_.Destination -cnotin $expected}).Count){throw 'Unexpected gateway mount.'}
}
$c=Inspect @('inspect','--type','container',$gateway)
Assert-Gateway $c $true
if(-not $c.State.Running){throw 'Editing gateway not running.'}
Remove-Variable c
$siteConfig=Join-Path $root 'gateway-site.conf'
$siteOverlay=Join-Path $root 'compose.site.yml'
$previousNginx=@'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  log_format pp_safe '$request_method $uri $status';
  access_log /dev/stdout pp_safe;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server_tokens off;
  server {
    listen 8080 default_server;
    server_name _;
    root /srv/pp-site;
    if ($http_host != "127.0.0.1:8785") { return 403; }
    if ($http_origin !~ ^(http://127\.0\.0\.1:8785)?$) { return 403; }
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" always;
    proxy_connect_timeout 3s;
    proxy_read_timeout 15s;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto http;
    proxy_hide_header Access-Control-Allow-Origin;
    proxy_hide_header Access-Control-Allow-Credentials;
    client_max_body_size 1m;
    location = /health { default_type text/plain; return 200 "pp-full-staging-app-preview\n"; }
    location = /health/auth { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://auth:9999/health; }
    location = /health/storage { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://storage:5000/status; }
    location = /auth/v1/token {
      if ($request_method != POST) { return 405; }
      if ($arg_grant_type !~ ^(password|refresh_token)$) { return 403; }
      proxy_pass http://auth:9999/token;
    }
    location = /auth/v1/user {
      if ($request_method != GET) { return 405; }
      proxy_pass http://auth:9999/user;
    }
    location = /auth/v1/logout {
      if ($request_method != POST) { return 405; }
      proxy_pass http://auth:9999/logout;
    }
    location = / {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location ~ ^/(dashboard|calendar|students|materials|admin|system-health|settings)/?$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location = /index.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location = /404.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location ~ ^/(legacy/(js|css|classroom-assets)/[A-Za-z0-9._-]+\.(js|css)|legacy/[^/]+\.(svg|png)|__stage/(tailwind|supabase)\.js)$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files $uri =404;
    }
    location = /rest/v1/students { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/students; }
    location = /rest/v1/lessons { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/lessons; }
    location = /rest/v1/payments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/payments; }
    location = /rest/v1/groups { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/groups; }
    location = /rest/v1/lesson_members { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/lesson_members; }
    location = /rest/v1/teacher_appearance { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teacher_appearance; }
    location = /rest/v1/profiles { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/profiles; }
    location = /rest/v1/material_sections { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/material_sections; }
    location = /rest/v1/teaching_lesson_plans { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_plans; }
    location = /rest/v1/teaching_lesson_versions { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_versions; }
    location = /rest/v1/lesson_feedback { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/lesson_feedback; }
    location = /rest/v1/calendar_live_notes { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/calendar_live_notes; }
    location = /rest/v1/homework_assignments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/homework_assignments; }
    location = /rest/v1/vocabulary_sets { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/vocabulary_sets; }
    location = /rest/v1/filler_question_banks { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/filler_question_banks; }
    location = /rest/v1/rpc/get_platform_access_state { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_access_state; }
    location = /rest/v1/rpc/platform_admin_is_admin { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/platform_admin_is_admin; }
    location = /rest/v1/rpc/get_platform_admin_dashboard { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard; }
    location = /rest/v1/rpc/get_platform_admin_dashboard_v2 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard_v2; }
    location = /rest/v1/rpc/get_platform_admin_directory_v1 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_directory_v1; }
    location = /rest/v1/rpc/get_platform_system_health { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_system_health; }
    location = /rest/v1/rpc/get_lesson_feedback_eligible_ids { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_eligible_ids; }
    location = /rest/v1/rpc/get_lesson_feedback_material_title { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_material_title; }
    location / { return 404; }
  }
}
'@
$previousYaml=@'
services:
  gateway:
    entrypoint: [nginx, -g, 'daemon off;', -c, /etc/nginx/pp-site.conf]
    volumes:
      - ./gateway-site.conf:/etc/nginx/pp-site.conf:ro
      - ./site-prepared-f75a5a081f0a:/srv/pp-site:ro
'@
if([IO.File]::ReadAllText($siteConfig) -cne $previousNginx -or [IO.File]::ReadAllText($siteOverlay) -cne $previousYaml){throw 'Existing preview differs; no change.'}

$writeConfig=Join-Path $root 'gateway-edit.conf'
$writeOverlay=Join-Path $root 'compose.edit.yml'
$renameConfig=Join-Path $root 'gateway-edit-name.conf'
$renameOverlay=Join-Path $root 'compose.edit-name.yml'
$expectedEdit=@'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  log_format pp_safe '$request_method $uri $status';
  access_log /dev/stdout pp_safe;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server_tokens off;
  server {
    listen 8080 default_server;
    server_name _;
    root /srv/pp-site;
    if ($http_host != "127.0.0.1:8785") { return 403; }
    if ($http_origin !~ ^(http://127\.0\.0\.1:8785)?$) { return 403; }
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" always;
    proxy_connect_timeout 3s;
    proxy_read_timeout 15s;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto http;
    proxy_hide_header Access-Control-Allow-Origin;
    proxy_hide_header Access-Control-Allow-Credentials;
    client_max_body_size 1m;
    location = /health { default_type text/plain; return 200 "pp-full-staging-app-edit\n"; }
    location = /health/auth { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://auth:9999/health; }
    location = /health/storage { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://storage:5000/status; }
    location = /auth/v1/token {
      if ($request_method != POST) { return 405; }
      if ($arg_grant_type !~ ^(password|refresh_token)$) { return 403; }
      proxy_pass http://auth:9999/token;
    }
    location = /auth/v1/user {
      if ($request_method != GET) { return 405; }
      proxy_pass http://auth:9999/user;
    }
    location = /auth/v1/logout {
      if ($request_method != POST) { return 405; }
      proxy_pass http://auth:9999/logout;
    }
    location = / {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location ~ ^/(dashboard|calendar|students|materials|admin|system-health|settings)/?$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location = /index.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location = /404.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location ~ ^/(legacy/(js|css|classroom-assets)/[A-Za-z0-9._-]+\.(js|css)|legacy/[^/]+\.(svg|png)|__stage/(tailwind|supabase)\.js)$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files $uri =404;
    }
    location = /rest/v1/students { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/students; }
    location = /rest/v1/lessons { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/lessons; }
    location = /rest/v1/payments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/payments; }
    location = /rest/v1/groups { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/groups; }
    location = /rest/v1/lesson_members { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/lesson_members; }
    location = /rest/v1/teacher_appearance { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/teacher_appearance; }
    location = /rest/v1/profiles { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/profiles; }
    location = /rest/v1/material_sections { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/material_sections; }
    location = /rest/v1/teaching_lesson_plans { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_plans; }
    location = /rest/v1/teaching_lesson_versions { if ($request_method !~ ^(GET|HEAD|POST)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_versions; }
    location = /rest/v1/lesson_feedback { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/lesson_feedback; }
    location = /rest/v1/calendar_live_notes { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/calendar_live_notes; }
    location = /rest/v1/homework_assignments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/homework_assignments; }
    location = /rest/v1/vocabulary_sets { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/vocabulary_sets; }
    location = /rest/v1/filler_question_banks { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/filler_question_banks; }
    location = /rest/v1/rpc/get_platform_access_state { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_access_state; }
    location = /rest/v1/rpc/platform_admin_is_admin { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/platform_admin_is_admin; }
    location = /rest/v1/rpc/get_platform_admin_dashboard { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard; }
    location = /rest/v1/rpc/get_platform_admin_dashboard_v2 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard_v2; }
    location = /rest/v1/rpc/get_platform_admin_directory_v1 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_directory_v1; }
    location = /rest/v1/rpc/get_platform_system_health { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_system_health; }
    location = /rest/v1/rpc/get_lesson_feedback_eligible_ids { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_eligible_ids; }
    location = /rest/v1/rpc/get_lesson_feedback_material_title { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_material_title; }
    location = /rest/v1/teacher_material_numbers { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teacher_material_numbers; }
    location / { return 404; }
  }
}
'@
$expectedEditYaml=@'
services:
  gateway:
    volumes:
      - ./gateway-edit.conf:/etc/nginx/pp-site.conf:ro
'@
$expectedRename=@'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  log_format pp_safe '$request_method $uri $status';
  access_log /dev/stdout pp_safe;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server_tokens off;
  server {
    listen 8080 default_server;
    server_name _;
    root /srv/pp-site;
    if ($http_host != "127.0.0.1:8785") { return 403; }
    if ($http_origin !~ ^(http://127\.0\.0\.1:8785)?$) { return 403; }
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" always;
    proxy_connect_timeout 3s;
    proxy_read_timeout 15s;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto http;
    proxy_hide_header Access-Control-Allow-Origin;
    proxy_hide_header Access-Control-Allow-Credentials;
    client_max_body_size 1m;
    location = /health { default_type text/plain; return 200 "pp-full-staging-app-edit-name\n"; }
    location = /health/auth { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://auth:9999/health; }
    location = /health/storage { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://storage:5000/status; }
    location = /auth/v1/token {
      if ($request_method != POST) { return 405; }
      if ($arg_grant_type !~ ^(password|refresh_token)$) { return 403; }
      proxy_pass http://auth:9999/token;
    }
    location = /auth/v1/user {
      if ($request_method != GET) { return 405; }
      proxy_pass http://auth:9999/user;
    }
    location = /auth/v1/logout {
      if ($request_method != POST) { return 405; }
      proxy_pass http://auth:9999/logout;
    }
    location = / {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location ~ ^/(dashboard|calendar|students|materials|admin|system-health|settings)/?$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files /index.html =404;
    }
    location = /index.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location = /404.html { if ($request_method !~ ^(GET|HEAD)$) { return 405; } try_files $uri =404; }
    location ~ ^/(legacy/(js|css|classroom-assets)/[A-Za-z0-9._-]+\.(js|css)|legacy/[^/]+\.(svg|png)|__stage/(tailwind|supabase)\.js)$ {
      if ($request_method !~ ^(GET|HEAD)$) { return 405; }
      try_files $uri =404;
    }
    location = /rest/v1/students { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/students; }
    location = /rest/v1/lessons { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/lessons; }
    location = /rest/v1/payments { if ($request_method !~ ^(GET|HEAD|PATCH)$) { return 405; } proxy_pass http://rest:3000/payments; }
    location = /rest/v1/groups { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/groups; }
    location = /rest/v1/lesson_members { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/lesson_members; }
    location = /rest/v1/teacher_appearance { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/teacher_appearance; }
    location = /rest/v1/profiles { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/profiles; }
    location = /rest/v1/material_sections { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/material_sections; }
    location = /rest/v1/teaching_lesson_plans { if ($request_method !~ ^(GET|HEAD|POST|PATCH|DELETE)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_plans; }
    location = /rest/v1/teaching_lesson_versions { if ($request_method !~ ^(GET|HEAD|POST)$) { return 405; } proxy_pass http://rest:3000/teaching_lesson_versions; }
    location = /rest/v1/lesson_feedback { if ($request_method !~ ^(GET|HEAD|POST|PATCH)$) { return 405; } proxy_pass http://rest:3000/lesson_feedback; }
    location = /rest/v1/calendar_live_notes { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/calendar_live_notes; }
    location = /rest/v1/homework_assignments { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/homework_assignments; }
    location = /rest/v1/vocabulary_sets { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/vocabulary_sets; }
    location = /rest/v1/filler_question_banks { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/filler_question_banks; }
    location = /rest/v1/rpc/get_platform_access_state { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_access_state; }
    location = /rest/v1/rpc/platform_admin_is_admin { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/platform_admin_is_admin; }
    location = /rest/v1/rpc/get_platform_admin_dashboard { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard; }
    location = /rest/v1/rpc/get_platform_admin_dashboard_v2 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_dashboard_v2; }
    location = /rest/v1/rpc/get_platform_admin_directory_v1 { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_admin_directory_v1; }
    location = /rest/v1/rpc/get_platform_system_health { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_platform_system_health; }
    location = /rest/v1/rpc/get_lesson_feedback_eligible_ids { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_eligible_ids; }
    location = /rest/v1/rpc/get_lesson_feedback_material_title { if ($request_method !~ ^(GET|POST|HEAD)$) { return 405; } proxy_pass http://rest:3000/rpc/get_lesson_feedback_material_title; }
    location = /rest/v1/teacher_material_numbers { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/teacher_material_numbers; }
    location / { return 404; }
  }
}
'@
$expectedRenameYaml=@'
services:
  gateway:
    volumes:
      - ./gateway-edit-name.conf:/etc/nginx/pp-site.conf:ro
'@
$studentRoutes=@'
    location = /rest/v1/rpc/issue_student_portal_token { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/issue_student_portal_token; }
    location = /rest/v1/rpc/get_secure_student_cabinet { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_cabinet; }
    location = /rest/v1/rpc/get_secure_student_appearance { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_appearance; }
    location = /rest/v1/rpc/save_secure_student_appearance { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_secure_student_appearance; }
    location = /rest/v1/rpc/get_secure_calendar_notes { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_calendar_notes; }
    location = /rest/v1/rpc/get_secure_student_homework { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_homework; }
    location = /rest/v1/rpc/get_secure_student_live_status { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_live_status; }
'@
$expectedPortal=$expectedRename.Replace('    location / { return 404; }',($studentRoutes+[char]10+'    location / { return 404; }'))
$workspaceRoutes=(@(
 '    location = /rest/v1/rpc/get_secure_student_notebook { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_notebook; }',
 '    location = /rest/v1/rpc/save_secure_student_notebook_entry { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_secure_student_notebook_entry; }',
 '    location = /rest/v1/rpc/get_secure_student_vocabulary { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_vocabulary; }',
 '    location = /rest/v1/rpc/save_secure_student_vocabulary { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_secure_student_vocabulary; }',
 '    location = /rest/v1/rpc/add_secure_student_vocabulary_word { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/add_secure_student_vocabulary_word; }'
) -join [char]10)
$expectedWorkspace=$expectedPortal.Replace('    location / { return 404; }',($workspaceRoutes+[char]10+'    location / { return 404; }'))
$lessonRoutes=(@(
 '    location = /rest/v1/live_sessions { if ($request_method !~ ^(GET|HEAD)$) { return 405; } proxy_pass http://rest:3000/live_sessions; }',
 '    location = /rest/v1/rpc/open_calendar_live_session { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/open_calendar_live_session; }',
 '    location = /rest/v1/rpc/start_calendar_live_session { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/start_calendar_live_session; }',
 '    location = /rest/v1/rpc/change_calendar_live_material { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/change_calendar_live_material; }',
 '    location = /rest/v1/rpc/get_teacher_live_snapshot { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_teacher_live_snapshot; }',
 '    location = /rest/v1/rpc/get_teacher_calendar_session_notes { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_teacher_calendar_session_notes; }',
 '    location = /rest/v1/rpc/save_calendar_session_notes { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_calendar_session_notes; }',
 '    location = /rest/v1/rpc/get_secure_student_lesson_material { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_secure_student_lesson_material; }',
 '    location = /rest/v1/rpc/get_snapshot_progress_with_status { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/get_snapshot_progress_with_status; }',
 '    location = /rest/v1/rpc/save_snapshot_progress { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/save_snapshot_progress; }'
) -join [char]10)
$expectedLesson=$expectedWorkspace.Replace('    location / { return 404; }',($lessonRoutes+[char]10+'    location / { return 404; }'))
$revisionRoute='    location = /rest/v1/rpc/apply_active_lesson_revision { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/apply_active_lesson_revision; }'
$expectedRevision=$expectedLesson.Replace('    location / { return 404; }',($revisionRoute+[char]10+'    location / { return 404; }'))
$switchRoutes=(@(
 '    location = /rest/v1/rpc/live_material_switch_student { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/live_material_switch_student; }',
 '    location = /rest/v1/rpc/begin_live_material_switch { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/begin_live_material_switch; }',
 '    location = /rest/v1/rpc/live_material_switch_ready { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/live_material_switch_ready; }',
 '    location = /rest/v1/rpc/cancel_live_material_switch { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/cancel_live_material_switch; }',
 '    location = /rest/v1/rpc/commit_live_material_switch { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/commit_live_material_switch; }'
) -join [char]10)
$expectedSwitch=$expectedRevision.Replace('    location / { return 404; }',($switchRoutes+[char]10+'    location / { return 404; }'))
$actualRename=[IO.File]::ReadAllText($renameConfig)
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal -and $actualRename -cne $expectedWorkspace -and $actualRename -cne $expectedLesson -and $actualRename -cne $expectedRevision -and $actualRename -cne $expectedSwitch) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}
if($actualRename -cne $expectedRevision){throw 'Expected existing reviewed revision gateway; do not rerun this upgrade.'}
$launcherPath=Join-Path $root 'Launcher\ProfiProfit-Staging.ps1'
$launcherOriginal=[IO.File]::ReadAllText($launcherPath)
$oldAnchor=@'
$expectedRevision=$expectedLesson.Replace('    location / { return 404; }',($revisionRoute+[char]10+'    location / { return 404; }'))
'@
$newAnchor=@'
$expectedRevision=$expectedLesson.Replace('    location / { return 404; }',($revisionRoute+[char]10+'    location / { return 404; }'))
$switchRoutes=(@(
 '    location = /rest/v1/rpc/live_material_switch_student { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/live_material_switch_student; }',
 '    location = /rest/v1/rpc/begin_live_material_switch { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/begin_live_material_switch; }',
 '    location = /rest/v1/rpc/live_material_switch_ready { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/live_material_switch_ready; }',
 '    location = /rest/v1/rpc/cancel_live_material_switch { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/cancel_live_material_switch; }',
 '    location = /rest/v1/rpc/commit_live_material_switch { if ($request_method != POST) { return 405; } proxy_pass http://rest:3000/rpc/commit_live_material_switch; }'
) -join [char]10)
$expectedSwitch=$expectedRevision.Replace('    location / { return 404; }',($switchRoutes+[char]10+'    location / { return 404; }'))
'@
$oldGate=@'
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal -and $actualRename -cne $expectedWorkspace -and $actualRename -cne $expectedLesson -and $actualRename -cne $expectedRevision) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}
'@
$newGate=@'
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal -and $actualRename -cne $expectedWorkspace -and $actualRename -cne $expectedLesson -and $actualRename -cne $expectedRevision -and $actualRename -cne $expectedSwitch) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}
'@
if(([regex]::Matches($launcherOriginal,[regex]::Escape($oldAnchor))).Count -ne 1 -or ([regex]::Matches($launcherOriginal,[regex]::Escape($oldGate))).Count -ne 1){throw 'Installed launcher differs. No change.'}
$launcherUpdated=$launcherOriginal.Replace($oldAnchor,$newAnchor).Replace($oldGate,$newGate)
$parseTokens=$null;$parseErrors=$null
$null=[System.Management.Automation.Language.Parser]::ParseInput($launcherUpdated,[ref]$parseTokens,[ref]$parseErrors)
if(@($parseErrors).Count){throw 'Updated launcher does not parse.'}
$baseline=Join-Path $root 'site-prepared-f75a5a081f0a'
$activePage=& curl.exe --noproxy '*' --silent --max-time 5 http://127.0.0.1:8785/
if($LASTEXITCODE -ne 0){throw 'Current site unavailable.'}
$activeText=$activePage -join ''
$compose=@('compose','--project-name',$project,'--env-file',$envPath,'--env-file',$authEnv,'--env-file',(Join-Path $root 'storage.env'),'--env-file',(Join-Path $root 'realtime.env'),'-f',$base,'-f',$overlay,'-f',(Join-Path $root 'compose.rest.yml'),'-f',(Join-Path $root 'compose.storage.yml'),'-f',(Join-Path $root 'compose.realtime.yml'),'-f',$gatewayOverlay,'-f',$siteOverlay,'-f',$writeOverlay,'-f',$renameOverlay)
$preview=$compose
if(-not $activeText.Contains('LOCAL STAGING - PR #329 - 9dfb1b05c158')){throw 'Open the previous confirmed-reset PR329 version first.'}
$site=Join-Path $root 'site-pr329-9dfb1b05c158'
$activeOverlay=Join-Path $root 'compose.site-pr329-9dfb1b05c158.yml'
$expectedOverlay=@'
services:
  gateway:
    volumes:
      - ./site-pr329-9dfb1b05c158:/srv/pp-site:ro
'@
if([IO.File]::ReadAllText($activeOverlay).Replace("`r","") -cne $expectedOverlay.Replace("`r","")){throw 'Unexpected active PR overlay.'}
$preview+=@('-f',$activeOverlay)
$marker='LOCAL STAGING - PR #329 - 9dfb1b05c158'
$anonLines=@([IO.File]::ReadAllLines((Join-Path $root 'storage.env')) | Where-Object {$_ -cmatch '^PP_STAGE_STORAGE_ANON=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'})
if($anonLines.Count -ne 1){throw 'Local anonymous JWT unavailable.'}
$anon=$anonLines[0].Substring('PP_STAGE_STORAGE_ANON='.Length)
$cfg=[IO.File]::ReadAllText((Join-Path $site 'legacy\js\config.js'))
if($cfg -notmatch "const SUPABASE_URL = 'http://127\.0\.0\.1:8785';" -or -not $cfg.Contains("const SUPABASE_KEY = '$anon';") -or $cfg -match 'supabase\.co|sb_publishable_|github\.io'){throw 'Production config detected or local anonymous key mismatch.'}
$configRaw=& docker @preview config --format json
if($LASTEXITCODE -ne 0){throw 'Preview compose configuration invalid.'}
$config=($configRaw -join [Environment]::NewLine) | ConvertFrom-Json
$a=$config.services.gateway
$ports=@($a.ports)
if(@($config.services.PSObject.Properties.Name).Count -ne 6 -or $a.image -cne $image -or @($a.networks.PSObject.Properties.Name).Count -ne 2 -or $a.networks.PSObject.Properties.Name -cnotcontains 'private' -or $a.networks.PSObject.Properties.Name -cnotcontains 'loopback' -or $ports.Count -ne 1 -or $ports[0].host_ip -cne '127.0.0.1' -or [string]$ports[0].published -cne '8785' -or [string]$ports[0].target -cne '8080' -or $config.networks.private.internal -ne $true -or $config.networks.private.name -cne $network -or $config.networks.loopback.name -cne $front -or $a.read_only -ne $true -or $a.user -cne '101:101' -or $a.cap_drop -cnotcontains 'ALL' -or @($a.volumes).Count -ne 3 -or @($a.volumes | Where-Object {$_.read_only -ne $true -or $_.type -cne 'bind' -or $_.target -cnotin @('/etc/nginx/pp-health.conf','/etc/nginx/pp-site.conf','/srv/pp-site')}).Count){throw 'Rendered preview safety check failed.'}
foreach($s in @('db','auth','rest','storage','realtime')){
 $service=$config.services.$s
 if(@($service.networks.PSObject.Properties.Name).Count -ne 1 -or $service.networks.PSObject.Properties.Name -cnotcontains 'private' -or ($null -ne $service.ports -and @($service.ports).Count -gt 0)){throw 'Backend service network changed.'}
}
$mount=@($a.volumes | Where-Object {$_.target -ceq '/srv/pp-site'})
if($mount.Count -ne 1 -or [IO.Path]::GetFullPath($mount[0].source) -cne [IO.Path]::GetFullPath($site)){throw 'Rendered site mount mismatch.'}
Remove-Variable configRaw,config,a,service




$sql=@'
BEGIN;
DO $$
BEGIN
 IF current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off' OR EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net') OR (SELECT count(*) FROM auth.users)<>3 OR EXISTS(SELECT 1 FROM auth.users WHERE email IS NULL OR email NOT IN ('teacher-a@example.invalid','teacher-b@example.invalid','admin@example.invalid')) THEN RAISE EXCEPTION 'Unexpected local database'; END IF;
 IF to_regprocedure('public.apply_active_lesson_revision(uuid,uuid,integer,text[])') IS NULL OR to_regclass('public.live_material_switch_requests') IS NOT NULL OR to_regclass('public.live_material_switch_clients') IS NOT NULL THEN RAISE EXCEPTION 'Unexpected migration state'; END IF;
END $$;
CREATE TABLE public.live_material_switch_requests(
 session_id uuid PRIMARY KEY REFERENCES public.live_sessions(id) ON DELETE CASCADE,
 snapshot_id uuid NOT NULL,
 request_id uuid NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE public.live_material_switch_clients(
 session_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
 snapshot_id uuid NOT NULL,
 student_id uuid NOT NULL,
 client_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 required_request uuid,
 acknowledged_revision bigint,
 PRIMARY KEY(session_id,client_id)
);
ALTER TABLE public.live_material_switch_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_material_switch_clients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_material_switch_requests,public.live_material_switch_clients FROM PUBLIC,anon,authenticated;

-- Each mounted student tab registers before accepting input. A captured participant
-- remains required for this request even when its heartbeat stops.
CREATE FUNCTION public.live_material_switch_student(p_session_id uuid,p_snapshot_id uuid,p_student_id uuid,p_access_token uuid,p_client_id uuid,p_request_id uuid,p_revision bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; r public.live_material_switch_requests%ROWTYPE; actual bigint; lease_until timestamptz;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id FOR UPDATE;
 IF NOT FOUND OR p_access_token IS NULL OR p_client_id IS NULL OR NOT public.access_snapshot_progress(p_session_id,p_snapshot_id,p_student_id,p_access_token,false) THEN
  RAISE EXCEPTION 'Progress unavailable' USING ERRCODE='42501';
 END IF;
 IF s.status<>'active' OR s.material_snapshot_id IS DISTINCT FROM p_snapshot_id THEN
  RETURN jsonb_build_object('current',false);
 END IF;
 SELECT * INTO r FROM public.live_material_switch_requests WHERE session_id=s.id AND snapshot_id=p_snapshot_id AND expires_at>clock_timestamp();
 -- Keep the number of registered tabs bounded without dropping a required tab.
 IF r.request_id IS NULL THEN
  DELETE FROM public.live_material_switch_clients WHERE session_id=s.id AND expires_at<=clock_timestamp();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.live_material_switch_clients WHERE session_id=s.id AND client_id=p_client_id)
 AND (SELECT count(*) FROM public.live_material_switch_clients WHERE session_id=s.id AND student_id=p_student_id)>=8 THEN
  RAISE EXCEPTION 'Too many open lesson tabs' USING ERRCODE='PT429';
 END IF;
 lease_until:=clock_timestamp()+interval '20 seconds';
 INSERT INTO public.live_material_switch_clients AS c(session_id,snapshot_id,student_id,client_id,expires_at,required_request)
 VALUES(s.id,p_snapshot_id,p_student_id,p_client_id,lease_until,r.request_id)
 ON CONFLICT(session_id,client_id) DO UPDATE SET
 expires_at=excluded.expires_at,
 required_request=excluded.required_request,
 acknowledged_revision=CASE WHEN c.required_request IS NOT DISTINCT FROM excluded.required_request THEN c.acknowledged_revision ELSE NULL END
 WHERE c.snapshot_id=p_snapshot_id AND c.student_id=p_student_id
 AND (c.expires_at<=clock_timestamp()+interval '12 seconds' OR c.required_request IS DISTINCT FROM excluded.required_request);
 IF NOT FOUND AND NOT EXISTS(SELECT 1 FROM public.live_material_switch_clients WHERE session_id=s.id AND client_id=p_client_id AND snapshot_id=p_snapshot_id AND student_id=p_student_id) THEN RAISE EXCEPTION 'Client scope changed' USING ERRCODE='42501'; END IF;
 IF r.request_id IS NOT NULL AND p_request_id=r.request_id AND p_revision IS NOT NULL THEN
  SELECT coalesce((SELECT revision FROM public.live_snapshot_progress WHERE session_id=s.id AND snapshot_id=p_snapshot_id AND student_id=p_student_id),0) INTO actual;
  IF actual IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Progress changed' USING ERRCODE='PT409'; END IF;
  UPDATE public.live_material_switch_clients SET acknowledged_revision=p_revision WHERE session_id=s.id AND client_id=p_client_id AND acknowledged_revision IS DISTINCT FROM p_revision;
 END IF;
 RETURN jsonb_build_object('current',true,'request_id',r.request_id);
END;
$$;

CREATE FUNCTION public.begin_live_material_switch(p_session_id uuid,p_snapshot_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; request_key uuid:=gen_random_uuid();
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 IF s.material_snapshot_id IS DISTINCT FROM p_snapshot_id OR p_snapshot_id IS NULL THEN RAISE EXCEPTION 'Material changed' USING ERRCODE='PT409'; END IF;
 IF EXISTS(SELECT 1 FROM public.live_material_switch_requests WHERE session_id=s.id AND expires_at>clock_timestamp()) THEN RAISE EXCEPTION 'Material switch already in progress' USING ERRCODE='PT409'; END IF;
 DELETE FROM public.live_material_switch_requests WHERE session_id=s.id;
 DELETE FROM public.live_material_switch_clients WHERE session_id=s.id AND (snapshot_id<>p_snapshot_id OR expires_at<=clock_timestamp());
 INSERT INTO public.live_material_switch_requests VALUES(s.id,p_snapshot_id,request_key,clock_timestamp()+interval '20 seconds');
 UPDATE public.live_material_switch_clients SET required_request=request_key,acknowledged_revision=NULL WHERE session_id=s.id AND snapshot_id=p_snapshot_id;
 RETURN request_key;
END;
$$;

CREATE FUNCTION public.live_material_switch_ready(p_session_id uuid,p_request_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; r public.live_material_switch_requests%ROWTYPE;
BEGIN
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.live_material_switch_requests WHERE session_id=s.id AND request_id=p_request_id AND snapshot_id=s.material_snapshot_id AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Material switch expired or changed' USING ERRCODE='PT409'; END IF;
 RETURN NOT EXISTS(
  SELECT 1 FROM public.live_material_switch_clients c
  LEFT JOIN public.live_snapshot_progress p ON p.session_id=c.session_id AND p.snapshot_id=c.snapshot_id AND p.student_id=c.student_id
  WHERE c.session_id=s.id AND c.required_request=r.request_id
  AND c.acknowledged_revision IS DISTINCT FROM coalesce(p.revision,0)
 );
END;
$$;

CREATE FUNCTION public.cancel_live_material_switch(p_session_id uuid,p_request_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.live_sessions WHERE id=p_session_id AND teacher_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session unavailable' USING ERRCODE='42501'; END IF;
 DELETE FROM public.live_material_switch_requests WHERE session_id=p_session_id AND request_id=p_request_id;
END;
$$;

-- Existing RPCs cannot bypass the handoff for an active snapshot. Initial capture
-- (no previous snapshot) and historical/ready session paths remain unchanged.
CREATE FUNCTION public.guard_active_material_switch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE request uuid;
BEGIN
 IF OLD.status='active' AND OLD.material_snapshot_id IS NOT NULL AND NEW.material_snapshot_id IS DISTINCT FROM OLD.material_snapshot_id THEN
  request:=nullif(current_setting('pp.material_switch_request',true),'')::uuid;
  IF request IS NULL OR NOT public.live_material_switch_ready(OLD.id,request) THEN
   RAISE EXCEPTION 'Student progress is not confirmed' USING ERRCODE='PT412';
  END IF;
  DELETE FROM public.live_material_switch_requests WHERE session_id=OLD.id AND request_id=request;
  DELETE FROM public.live_material_switch_clients WHERE session_id=OLD.id;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER pp_guard_active_material_switch BEFORE UPDATE OF material_snapshot_id ON public.live_sessions
 FOR EACH ROW EXECUTE FUNCTION public.guard_active_material_switch();

-- The wrapper ties the request to the exact teacher operation; the trigger checks
-- again atomically with the snapshot update. Any failure rolls the operation back.
CREATE FUNCTION public.commit_live_material_switch(p_session_id uuid,p_request_id uuid,p_kind text,p_revision integer,p_reset_exercise_ids text[],p_material_plan_id uuid,p_material_version_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_sessions%ROWTYPE; result uuid;
BEGIN
 IF NOT public.live_material_switch_ready(p_session_id,p_request_id) THEN RAISE EXCEPTION 'Student progress is not confirmed' USING ERRCODE='PT412'; END IF;
 SELECT * INTO s FROM public.live_sessions WHERE id=p_session_id;
 PERFORM set_config('pp.material_switch_request',p_request_id::text,true);
 IF p_kind='revision' THEN
  result:=public.apply_active_lesson_revision(s.id,s.material_snapshot_id,p_revision,p_reset_exercise_ids);
 ELSIF p_kind='material' THEN
  PERFORM public.change_calendar_live_material(s.id,p_material_plan_id,p_material_version_id);
  SELECT material_snapshot_id INTO result FROM public.live_sessions WHERE id=s.id;
 ELSE RAISE EXCEPTION 'Invalid material switch' USING ERRCODE='22023'; END IF;
 DELETE FROM public.live_material_switch_requests WHERE session_id=s.id AND request_id=p_request_id;
 PERFORM set_config('pp.material_switch_request','',true);
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_active_material_switch(),public.live_material_switch_student(uuid,uuid,uuid,uuid,uuid,uuid,bigint),public.begin_live_material_switch(uuid,uuid),public.live_material_switch_ready(uuid,uuid),public.cancel_live_material_switch(uuid,uuid),public.commit_live_material_switch(uuid,uuid,text,integer,text[],uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.live_material_switch_student(uuid,uuid,uuid,uuid,uuid,uuid,bigint) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_live_material_switch(uuid,uuid),public.live_material_switch_ready(uuid,uuid),public.cancel_live_material_switch(uuid,uuid),public.commit_live_material_switch(uuid,uuid,text,integer,text[],uuid,uuid) TO authenticated;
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
UPDATE public.teaching_lesson_plans SET body=jsonb_set(body,'{blocks,0,title}','"Corrected title"'),revision=revision+1 WHERE id=current_setting('pp.stage.plan')::uuid;
SELECT set_config('pp.stage.rev',(SELECT revision::text FROM public.teaching_lesson_plans WHERE id=current_setting('pp.stage.plan')::uuid),true) IS NOT NULL;
SELECT set_config('pp.stage.client',gen_random_uuid()::text,true) IS NOT NULL;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; snap uuid:=current_setting('pp.stage.snapshot')::uuid; sid uuid:='30100000-0000-4000-8000-000000000001'; c uuid:=current_setting('pp.stage.client')::uuid;
BEGIN
 BEGIN PERFORM public.begin_live_material_switch(s,snap);RAISE EXCEPTION 'Anon begin accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.live_material_switch_student(s,snap,sid,current_setting('pp.stage.token_b')::uuid,c,NULL,NULL);RAISE EXCEPTION 'Foreign student registered';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF public.live_material_switch_student(s,snap,sid,current_setting('pp.stage.token_a')::uuid,c,NULL,NULL) IS DISTINCT FROM '{"current":true,"request_id":null}'::jsonb THEN RAISE EXCEPTION 'Student registration failed';END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.b'),true) IS NOT NULL;
DO $$ BEGIN
 BEGIN PERFORM public.begin_live_material_switch(current_setting('pp.stage.session')::uuid,current_setting('pp.stage.snapshot')::uuid);RAISE EXCEPTION 'Foreign teacher began switch';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.a'),true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; snap uuid:=current_setting('pp.stage.snapshot')::uuid; r uuid; rev int:=current_setting('pp.stage.rev')::int;
BEGIN
 BEGIN PERFORM public.apply_active_lesson_revision(s,snap,rev);RAISE EXCEPTION 'Unguarded switch accepted';EXCEPTION WHEN SQLSTATE 'PT412' THEN NULL;END;
 r:=public.begin_live_material_switch(s,snap);
 IF public.live_material_switch_ready(s,r) THEN RAISE EXCEPTION 'Unconfirmed switch ready';END IF;
 BEGIN PERFORM public.commit_live_material_switch(s,r,'revision',rev,ARRAY[]::text[],NULL,NULL);RAISE EXCEPTION 'Unconfirmed switch accepted';EXCEPTION WHEN SQLSTATE 'PT412' THEN NULL;END;
 PERFORM set_config('pp.stage.request',r::text,true);
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; snap uuid:=current_setting('pp.stage.snapshot')::uuid; sid uuid:='30100000-0000-4000-8000-000000000001'; c uuid:=current_setting('pp.stage.client')::uuid; r uuid:=current_setting('pp.stage.request')::uuid;
BEGIN
 IF public.live_material_switch_student(s,snap,sid,current_setting('pp.stage.token_a')::uuid,c,r,1)->>'request_id' IS DISTINCT FROM r::text THEN RAISE EXCEPTION 'Student ack failed';END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('pp.stage.a'),true) IS NOT NULL;
DO $$
DECLARE s uuid:=current_setting('pp.stage.session')::uuid; snap uuid:=current_setting('pp.stage.snapshot')::uuid; sid uuid:='30100000-0000-4000-8000-000000000001'; r uuid:=current_setting('pp.stage.request')::uuid; n uuid;
BEGIN
 IF NOT public.live_material_switch_ready(s,r) THEN RAISE EXCEPTION 'Acknowledged switch not ready';END IF;
 n:=public.commit_live_material_switch(s,r,'revision',current_setting('pp.stage.rev')::int,ARRAY[]::text[],NULL,NULL);
 IF n=snap OR public.get_snapshot_progress_with_status(s,n,sid,NULL)->'state'->'answers'->>'b:stage-probe' IS DISTINCT FROM 'answer' THEN RAISE EXCEPTION 'Switch failed to preserve saved answer';END IF;
 r:=public.begin_live_material_switch(s,n);
 PERFORM public.cancel_live_material_switch(s,r);
 IF public.get_teacher_live_snapshot(s)->>'id' IS DISTINCT FROM n::text THEN RAISE EXCEPTION 'Cancel changed material';END IF;
END $$;
RESET ROLE;
ROLLBACK TO SAVEPOINT live_probes;
NOTIFY pgrst,'reload schema';
COMMIT;
'@
$null=SqlRead $sql
Write-Output 'PASS: local material switch guard installed; isolated student registration, denied unconfirmed switch, confirmed migration, cancellation and old progress verified. Probe data rolled back.'
function HttpStatus([string]$route,[string]$method='GET'){
 $r=& curl.exe --noproxy '*' --silent --max-time 5 --output NUL --write-out '%{http_code}' --request $method ("http://127.0.0.1:8785"+$route)
 if($LASTEXITCODE -ne 0){return '000'}
 return [string]$r
}
function LocalRequest([string]$route,[string]$method,[string]$jwt,$body=$null){
 if($route -cnotin @('/auth/v1/token?grant_type=password','/rest/v1/live_sessions?select=id','/rest/v1/rpc/get_secure_student_lesson_material','/rest/v1/rpc/start_calendar_live_session','/rest/v1/rpc/apply_active_lesson_revision','/rest/v1/rpc/live_material_switch_student','/rest/v1/rpc/begin_live_material_switch','/rest/v1/rpc/live_material_switch_ready','/rest/v1/rpc/cancel_live_material_switch','/rest/v1/rpc/commit_live_material_switch')){throw 'Unexpected live lesson test route.'}
 $lines=@(
 ('url = "http://127.0.0.1:8785'+$route+'"'),
 ('request = "'+$method+'"'),
 ('header = "Authorization: Bearer '+$jwt+'"'),
 ('header = "apikey: '+$anon+'"'),
 'header = "Content-Type: application/json"',
 'header = "Prefer: return=representation"'
 )
 if($null -ne $body){
  $json=$body | ConvertTo-Json -Compress
  $lines+=('data = "'+$json.Replace('\','\\').Replace('"','\"')+'"')
 }
 $raw=@(($lines -join [Environment]::NewLine) | & curl.exe --noproxy '*' --silent --max-time 10 --config - --write-out '\n%{http_code}')
 if($LASTEXITCODE -ne 0 -or $raw.Count -lt 2){throw 'Loopback application request failed.'}
 $status=[int]$raw[-1]
 $response=$raw[0..($raw.Count-2)] -join [Environment]::NewLine
 $data=$null
 if($response.Trim()){try{$data=ConvertFrom-Json -InputObject $response}catch{if($status -lt 400){throw 'Unexpected non-JSON success response.'}}}
 return [pscustomobject]@{status=$status;data=$data}
}


$accounts=@((ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Join-Path $root 'synthetic-teachers.json')))))
if($accounts.Count -ne 2 -or $accounts[0].email -cne 'teacher-a@example.invalid' -or $accounts[1].email -cne 'teacher-b@example.invalid'){throw 'Unexpected synthetic teacher accounts.'}
$ids=@('30100000-0000-4000-8000-000000000001','30100000-0000-4000-8000-000000000002')
$before=@{}
foreach($name in @($db,$auth,$rest,$storage,$realtime)){$c=Inspect @('inspect','--type','container',$name);$before[$name]=$c.Id}
Remove-Variable c
$utf8=New-Object Text.UTF8Encoding($false)
$started=$false
try{
 [IO.File]::WriteAllText($renameConfig,$expectedSwitch,[Text.Encoding]::ASCII)
 [IO.File]::WriteAllText($launcherPath,$launcherUpdated,$utf8)
 $started=$true
 & docker @preview up -d --no-deps --force-recreate --pull never gateway
 if($LASTEXITCODE -ne 0){throw 'Live lesson gateway startup failed.'}
 $c=Inspect @('inspect','--type','container',$gateway);Assert-Gateway $c $true
 if(-not $c.State.Running){throw 'Live lesson gateway not running.'}
 Remove-Variable c
 $ok=$false
 for($i=0;$i -lt 15;$i++){if((HttpStatus '/health') -eq '200'){$ok=$true;break};Start-Sleep -Seconds 1}
 if(-not $ok){throw 'Live lesson gateway health failed.'}
 $page=& curl.exe --noproxy '*' --silent --max-time 5 http://127.0.0.1:8785/
 if($LASTEXITCODE -ne 0 -or -not ($page -join '').Contains($marker)){throw 'Active site unexpectedly changed.'}
 foreach($route in @('/rest/v1/live_material_snapshots','/rest/v1/live_snapshot_progress','/rest/v1/live_session_participants','/rest/v1/student_portal_access','/rest/v1/rpc/capture_live_material_snapshot','/rest/v1/rpc/access_snapshot_progress','/rest/v1/rpc/get_public_student_lesson_material','/rest/v1/rpc/finish_calendar_live_session','/storage/v1/object','/realtime/v1/websocket','/functions/v1/anything','/rest/v1/rpc/save_secure_student_homework')){
  if((HttpStatus $route 'POST') -ne '404'){throw "Unexpected route: $route"}
 }
 if((HttpStatus '/rest/v1/payments' 'POST') -ne '405' -or (HttpStatus '/rest/v1/payments' 'DELETE') -ne '405'){throw 'Payment create/delete route not blocked.'}
 if((HttpStatus '/rest/v1/live_sessions' 'POST') -ne '405' -or (HttpStatus '/rest/v1/live_sessions' 'PATCH') -ne '405'){throw 'Direct session writes not blocked.'}
 foreach($account in $accounts){
  $login=LocalRequest '/auth/v1/token?grant_type=password' 'POST' $anon @{email=$account.email;password=$account.password}
  if($login.status -ne 200 -or $login.data.user.email -cne $account.email -or -not $login.data.access_token){throw 'Synthetic teacher login failed.'}
  $read=LocalRequest '/rest/v1/live_sessions?select=id' 'GET' $login.data.access_token
  if($read.status -ne 200){throw "Teacher session read failed: HTTP $($read.status)"}
  Remove-Variable login,read
 }
 $denied=LocalRequest '/rest/v1/live_sessions?select=id' 'GET' $anon
 if($denied.status -notin @(401,403) -or $denied.data.code -cne '42501'){throw 'Anonymous session table read not denied.'}
 $invalid=[guid]::NewGuid().ToString()
 $denied=LocalRequest '/rest/v1/rpc/get_secure_student_lesson_material' 'POST' $anon @{p_access_token=$invalid;p_calendar_lesson_id=0;p_if_version=$null}
 if($denied.status -notin @(401,403) -or $denied.data.code -cne '42501'){throw "Invalid student material token not denied: HTTP $($denied.status)"}
 $denied=LocalRequest '/rest/v1/rpc/start_calendar_live_session' 'POST' $anon @{p_session_id=$invalid}
 if($denied.status -notin @(401,403) -or $denied.data.code -cne '42501'){throw "Anonymous teacher start not denied: HTTP $($denied.status)"}
 $denied=LocalRequest '/rest/v1/rpc/apply_active_lesson_revision' 'POST' $anon @{p_session_id=$invalid;p_expected_snapshot_id=$invalid;p_expected_revision=1}
 if($denied.status -notin @(401,403) -or $denied.data.code -cne '42501'){throw "Anonymous revision apply not denied: HTTP $($denied.status)"}
 $checks=@(
 @{route='live_material_switch_student';body=@{p_session_id=$invalid;p_snapshot_id=$invalid;p_student_id=$invalid;p_access_token=$invalid;p_client_id=$invalid;p_request_id=$null;p_revision=$null}},
 @{route='begin_live_material_switch';body=@{p_session_id=$invalid;p_snapshot_id=$invalid}},
 @{route='live_material_switch_ready';body=@{p_session_id=$invalid;p_request_id=$invalid}},
 @{route='cancel_live_material_switch';body=@{p_session_id=$invalid;p_request_id=$invalid}},
 @{route='commit_live_material_switch';body=@{p_session_id=$invalid;p_request_id=$invalid;p_kind='revision';p_revision=1;p_reset_exercise_ids=@();p_material_plan_id=$null;p_material_version_id=$null}}
 )
 foreach($check in $checks){
  $path='/rest/v1/rpc/'+$check.route
  if((HttpStatus $path 'GET') -ne '405'){throw 'Unexpected switch RPC read route.'}
  $denied=LocalRequest $path 'POST' $anon $check.body
  if($denied.status -notin @(401,403) -or $denied.data.code -cne '42501'){throw "Switch authorization check failed: $path HTTP $($denied.status)"}
 }
 foreach($route in @('/rest/v1/live_material_switch_requests','/rest/v1/live_material_switch_clients')){
  if((HttpStatus $route 'GET') -ne '404' -or (HttpStatus $route 'POST') -ne '404'){throw 'Raw switch table route exposed.'}
 }
 foreach($name in @($db,$auth,$rest,$storage,$realtime)){
  $c=Inspect @('inspect','--type','container',$name)
  if($c.Id -cne $before[$name] -or -not $c.State.Running){throw 'Backend changed during gateway update.'}
 }
 Write-Output 'PASS: teacher session API available, anonymous and invalid-token calls denied.'
 Write-Output 'PASS: raw snapshots/progress, legacy readers, direct session writes, finish, Storage, Realtime and homework submission remain blocked.'
 Write-Output 'PASS: active site and backend containers unchanged; desktop launcher updated.'
 Write-Output 'PASS: handoff routes ready. Switch to the new reviewed PR329 website before testing active material changes.'
}catch{
 [IO.File]::WriteAllText($renameConfig,$actualRename,[Text.Encoding]::ASCII)
 [IO.File]::WriteAllText($launcherPath,$launcherOriginal,$utf8)
 if($started){
  Write-Output 'Live lesson check failed; restoring previous gateway and launcher.'
  & docker @preview up -d --no-deps --force-recreate --pull never gateway
  if($LASTEXITCODE -ne 0){Write-Output 'Gateway rollback failed; stop and report.'}
 }
 throw
}

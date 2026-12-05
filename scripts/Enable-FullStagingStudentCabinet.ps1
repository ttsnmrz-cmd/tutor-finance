# Enable capability-token student cabinet in the existing isolated staging stack.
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
$actualRename=[IO.File]::ReadAllText($renameConfig)
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}

$launcherPath=Join-Path $root 'Launcher\ProfiProfit-Staging.ps1'
if(-not(Test-Path -LiteralPath $launcherPath -PathType Leaf)){throw 'Installed staging launcher missing.'}
$launcherOriginal=[IO.File]::ReadAllText($launcherPath)
$oldLauncherGate=@'
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or [IO.File]::ReadAllText($renameConfig) -cne $expectedRename -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}
'@
$newLauncherGate='$studentRoutes=@' + [char]39 + [char]10 + $studentRoutes + [char]10 + [char]39 + '@' + [char]10 + @'
$expectedPortal=$expectedRename.Replace('    location / { return 404; }',($studentRoutes+[char]10+'    location / { return 404; }'))
$actualRename=[IO.File]::ReadAllText($renameConfig)
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}
'@
if($launcherOriginal.Contains($newLauncherGate)){$launcherUpdated=$launcherOriginal}
elseif(([regex]::Matches($launcherOriginal,[regex]::Escape($oldLauncherGate))).Count -eq 1){$launcherUpdated=$launcherOriginal.Replace($oldLauncherGate,$newLauncherGate)}
else{throw 'Installed launcher version differs. No change.'}
$tokens=$null;$parseErrors=$null
$null=[System.Management.Automation.Language.Parser]::ParseInput($launcherUpdated,[ref]$tokens,[ref]$parseErrors)
if(@($parseErrors).Count){throw 'Updated launcher does not parse. No change.'}
$baseline=Join-Path $root 'site-prepared-f75a5a081f0a'
$activePage=& curl.exe --noproxy '*' --silent --max-time 5 http://127.0.0.1:8785/
if($LASTEXITCODE -ne 0){throw 'Current site unavailable.'}
$activeText=$activePage -join ''
$compose=@('compose','--project-name',$project,'--env-file',$envPath,'--env-file',$authEnv,'--env-file',(Join-Path $root 'storage.env'),'--env-file',(Join-Path $root 'realtime.env'),'-f',$base,'-f',$overlay,'-f',(Join-Path $root 'compose.rest.yml'),'-f',(Join-Path $root 'compose.storage.yml'),'-f',(Join-Path $root 'compose.realtime.yml'),'-f',$gatewayOverlay,'-f',$siteOverlay,'-f',$writeOverlay,'-f',$renameOverlay)
$preview=$compose
if($activeText.Contains('LOCAL STAGING - PR #326 - ab79d348b7c9')){
 $site=Join-Path $root 'site-pr326-ab79d348b7c9'
 $activeOverlay=Join-Path $root 'compose.site-pr326-ab79d348b7c9.yml'
 if(-not(Test-Path -LiteralPath $activeOverlay)){$activeOverlay=Join-Path $root 'compose.pr326.yml'}
 $expectedOverlay=@'
services:
  gateway:
    volumes:
      - ./site-pr326-ab79d348b7c9:/srv/pp-site:ro
'@
 if([IO.File]::ReadAllText($activeOverlay).Replace([char]13,'') -cne $expectedOverlay.Replace([char]13,'')){throw 'Unexpected active PR overlay.'}
 $preview+=@('-f',$activeOverlay)
 $marker='LOCAL STAGING - PR #326 - ab79d348b7c9'
}elseif($activeText.Contains('LOCAL STAGING - f75a5a081f0a')){
 $site=$baseline;$marker='LOCAL STAGING - f75a5a081f0a'
}else{throw 'Unknown current website version.'}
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



# Restrict raw token-table privileges and token issuance to authenticated teachers.
$sql=@'
BEGIN;
DO $$
BEGIN
 IF current_setting('cron.launch_active_jobs',true) IS DISTINCT FROM 'off'
 OR EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net')
 OR (SELECT count(*) FROM auth.users)<>3
 OR EXISTS(SELECT 1 FROM auth.users WHERE email IS NULL OR email NOT IN ('teacher-a@example.invalid','teacher-b@example.invalid','admin@example.invalid'))
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.student_portal_access'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'Unexpected student portal prerequisites'; END IF;
END $$;
REVOKE ALL ON public.student_portal_access FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.issue_student_portal_token(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.issue_student_portal_token(uuid,boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.resolve_student_portal_token(uuid) FROM PUBLIC,anon,authenticated;
DO $$
DECLARE f regprocedure;
BEGIN
 IF has_table_privilege('anon','public.student_portal_access','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_table_privilege('authenticated','public.student_portal_access','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege('anon','public.student_portal_access','SELECT,INSERT,UPDATE,REFERENCES')
 OR has_any_column_privilege('authenticated','public.student_portal_access','SELECT,INSERT,UPDATE,REFERENCES')
 OR has_function_privilege('anon','public.issue_student_portal_token(uuid,boolean)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.issue_student_portal_token(uuid,boolean)','EXECUTE')
 OR has_function_privilege('anon','public.resolve_student_portal_token(uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.resolve_student_portal_token(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Student token privilege gate failed'; END IF;
 FOREACH f IN ARRAY ARRAY[
 'public.issue_student_portal_token(uuid,boolean)'::regprocedure,
 'public.resolve_student_portal_token(uuid)'::regprocedure,
 'public.get_secure_student_cabinet(uuid)'::regprocedure,
 'public.get_secure_student_appearance(uuid)'::regprocedure,
 'public.save_secure_student_appearance(uuid,text,text,text,boolean)'::regprocedure,
 'public.get_secure_calendar_notes(uuid,bigint)'::regprocedure,
 'public.get_secure_student_homework(uuid)'::regprocedure,
 'public.get_secure_student_live_status(uuid)'::regprocedure
 ] LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=f AND prosecdef) THEN RAISE EXCEPTION 'Unexpected portal function security'; END IF;
 IF f::text NOT LIKE '%issue_student_portal_token%' AND f::text NOT LIKE '%resolve_student_portal_token%' AND NOT has_function_privilege('anon',f,'EXECUTE')
 THEN RAISE EXCEPTION 'Expected token reader unavailable'; END IF;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
'@
$null=$sql | & docker exec -i -u postgres $db psql -d postgres -U supabase_admin -XqAt -v ON_ERROR_STOP=1
if($LASTEXITCODE -ne 0){throw 'Local token privilege gate failed. Gateway unchanged.'}
Write-Output 'PASS: token table hidden; anonymous issuance and raw token resolution denied.'
function HttpStatus([string]$route,[string]$method='GET'){
 $r=& curl.exe --noproxy '*' --silent --max-time 5 --output NUL --write-out '%{http_code}' --request $method ("http://127.0.0.1:8785"+$route)
 if($LASTEXITCODE -ne 0){return '000'}
 return [string]$r
}
function LocalRequest([string]$route,[string]$method,[string]$jwt,$body=$null){
 if($route -cnotin @('/auth/v1/token?grant_type=password','/rest/v1/rpc/issue_student_portal_token','/rest/v1/rpc/get_secure_student_cabinet','/rest/v1/rpc/get_secure_student_appearance','/rest/v1/rpc/save_secure_student_appearance','/rest/v1/rpc/get_secure_calendar_notes','/rest/v1/rpc/get_secure_student_homework','/rest/v1/rpc/get_secure_student_live_status')){throw 'Unexpected portal test route.'}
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
$ownership=SqlRead @'
SELECT count(*) FROM public.students s JOIN auth.users u ON u.id=s.teacher_id
WHERE NOT s.archived AND ((s.id='30100000-0000-4000-8000-000000000001' AND u.email='teacher-a@example.invalid') OR (s.id='30100000-0000-4000-8000-000000000002' AND u.email='teacher-b@example.invalid'));
'@
if([int]$ownership -ne 2){throw 'Expected synthetic student ownership unavailable.'}
$before=@{}
foreach($name in @($db,$auth,$rest,$storage,$realtime)){$c=Inspect @('inspect','--type','container',$name);$before[$name]=$c.Id}
Remove-Variable c
$utf8=New-Object Text.UTF8Encoding($false)
$started=$false
try{
 [IO.File]::WriteAllText($renameConfig,$expectedPortal,[Text.Encoding]::ASCII)
 [IO.File]::WriteAllText($launcherPath,$launcherUpdated,$utf8)
 $started=$true
 & docker @preview up -d --no-deps --force-recreate --pull never gateway
 if($LASTEXITCODE -ne 0){throw 'Portal gateway startup failed.'}
 $c=Inspect @('inspect','--type','container',$gateway);Assert-Gateway $c $true
 if(-not $c.State.Running){throw 'Portal gateway not running.'}
 Remove-Variable c
 $ok=$false
 for($i=0;$i -lt 15;$i++){if((HttpStatus '/health') -eq '200'){$ok=$true;break};Start-Sleep -Seconds 1}
 if(-not $ok){throw 'Portal gateway health failed.'}
 $page=& curl.exe --noproxy '*' --silent --max-time 5 http://127.0.0.1:8785/
 if($LASTEXITCODE -ne 0 -or -not ($page -join '').Contains($marker)){throw 'Active site unexpectedly changed.'}
 foreach($route in @('/rest/v1/student_portal_access','/rest/v1/rpc/resolve_student_portal_token','/rest/v1/rpc/get_public_student_cabinet','/rest/v1/rpc/get_public_calendar_notes','/rest/v1/rpc/get_public_student_homework','/rest/v1/rpc/save_secure_student_homework','/rest/v1/rpc/get_secure_student_lesson_material','/auth/v1/admin/users','/auth/v1/signup','/auth/v1/authorize','/storage/v1/object','/realtime/v1/websocket','/functions/v1/anything')){
  if((HttpStatus $route 'POST') -ne '404'){throw "Unexpected route: $route"}
 }
 if((HttpStatus '/rest/v1/payments' 'POST') -ne '405' -or (HttpStatus '/rest/v1/payments' 'DELETE') -ne '405'){throw 'Payment create/delete route not blocked.'}
 $tokensLocal=@()
 for($i=0;$i -lt 2;$i++){
  $account=$accounts[$i]
  $login=LocalRequest '/auth/v1/token?grant_type=password' 'POST' $anon @{email=$account.email;password=$account.password}
  if($login.status -ne 200 -or $login.data.user.email -cne $account.email -or -not $login.data.access_token){throw 'Synthetic teacher login failed.'}
  $jwt=$login.data.access_token
  $own=LocalRequest '/rest/v1/rpc/issue_student_portal_token' 'POST' $jwt @{p_student_id=$ids[$i];p_rotate=$false}
  if($own.status -ne 200 -or [string]$own.data -notmatch '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$'){throw "Own student link failed (HTTP $($own.status))."}
  $tokensLocal+=@([string]$own.data)
  $peer=LocalRequest '/rest/v1/rpc/issue_student_portal_token' 'POST' $jwt @{p_student_id=$ids[1-$i];p_rotate=$false}
  if($peer.status -notin @(401,403) -or $peer.data.code -cne '42501'){throw 'Cross-teacher link issuance not denied.'}
  Remove-Variable login,jwt,own,peer
 }
 if($tokensLocal[0] -ceq $tokensLocal[1]){throw 'Student tokens must be distinct.'}
 $denied=LocalRequest '/rest/v1/rpc/issue_student_portal_token' 'POST' $anon @{p_student_id=$ids[0];p_rotate=$false}
 if($denied.status -notin @(401,403) -or $denied.data.code -cne '42501'){throw 'Anonymous issuance not denied.'}
 for($i=0;$i -lt 2;$i++){
  $argsLocal=@{p_access_token=$tokensLocal[$i]}
  $cabinet=LocalRequest '/rest/v1/rpc/get_secure_student_cabinet' 'POST' $anon $argsLocal
  if($cabinet.status -ne 200 -or [string]$cabinet.data.student.id -cne $ids[$i]){throw 'Student cabinet identity mismatch.'}
  foreach($row in @($cabinet.data.payments)){if($null -ne $row -and [string]$row.student_id -cne $ids[$i]){throw 'Foreign payment returned.'}}
  foreach($rpcName in @('get_secure_student_appearance','get_secure_student_homework','get_secure_student_live_status')){
   $read=LocalRequest ('/rest/v1/rpc/'+$rpcName) 'POST' $anon $argsLocal
   if($read.status -ne 200){throw "Student read failed: $rpcName (HTTP $($read.status))."}
  }
 }
 $invalid=[guid]::NewGuid().ToString()
 foreach($rpcName in @('get_secure_student_cabinet','get_secure_student_appearance','get_secure_student_homework','get_secure_student_live_status','get_secure_calendar_notes','save_secure_student_appearance')){
  $body=@{p_access_token=$invalid}
  if($rpcName -eq 'get_secure_calendar_notes'){$body.p_calendar_lesson_id=0}
  if($rpcName -eq 'save_secure_student_appearance'){$body.p_theme='light';$body.p_wallpaper='none';$body.p_language='en';$body.p_initialize=$true}
  $denied=LocalRequest ('/rest/v1/rpc/'+$rpcName) 'POST' $anon $body
  if($denied.status -notin @(401,403) -or $denied.data.code -cne '42501'){throw "Invalid token not denied: $rpcName (HTTP $($denied.status))."}
 }
 foreach($name in @($db,$auth,$rest,$storage,$realtime)){
  $c=Inspect @('inspect','--type','container',$name)
  if($c.Id -cne $before[$name] -or -not $c.State.Running){throw 'Backend changed during portal gateway update.'}
 }
 Write-Output 'PASS: both teachers issue own links only; anonymous and cross-teacher issuance denied.'
 Write-Output 'PASS: anonymous capability-token cabinet identity, appearance, homework list and live status; invalid tokens denied.'
 Write-Output 'PASS: legacy UUID RPCs, token table, payment writes, lesson material, homework submission, Storage and Realtime remain blocked.'
 Write-Output 'PASS: same active website and backend container IDs; desktop launcher updated.'
 Write-Output 'Open teacher Students, copy Student link and paste into an InPrivate/Incognito window. Do not send the link here.'
}catch{
 [IO.File]::WriteAllText($renameConfig,$actualRename,[Text.Encoding]::ASCII)
 [IO.File]::WriteAllText($launcherPath,$launcherOriginal,$utf8)
 if($started){
  Write-Output 'Portal check failed; restoring previous gateway and launcher.'
  & docker @preview up -d --no-deps --force-recreate --pull never gateway
  if($LASTEXITCODE -ne 0){Write-Output 'Gateway rollback failed; stop and report.'}
 }
 throw
}

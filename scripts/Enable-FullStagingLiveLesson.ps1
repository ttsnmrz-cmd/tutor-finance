# Enable bounded live lesson launch; local only. WebSocket stays closed.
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
$actualRename=[IO.File]::ReadAllText($renameConfig)
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal -and $actualRename -cne $expectedWorkspace -and $actualRename -cne $expectedLesson) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}


if($actualRename -cne $expectedWorkspace -and $actualRename -cne $expectedLesson){throw 'Enable the student workspace first.'}
$launcherPath=Join-Path $root 'Launcher\ProfiProfit-Staging.ps1'
if(-not(Test-Path -LiteralPath $launcherPath -PathType Leaf)){throw 'Installed staging launcher missing.'}
$launcherOriginal=[IO.File]::ReadAllText($launcherPath)
$oldAnchor=@'
$expectedWorkspace=$expectedPortal.Replace('    location / { return 404; }',($workspaceRoutes+[char]10+'    location / { return 404; }'))
'@
$newAnchor=@'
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
'@
$oldGate=@'
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal -and $actualRename -cne $expectedWorkspace) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}
'@
$newGate=@'
if([IO.File]::ReadAllText($writeConfig) -cne $expectedEdit -or [IO.File]::ReadAllText($writeOverlay) -cne $expectedEditYaml -or ($actualRename -cne $expectedRename -and $actualRename -cne $expectedPortal -and $actualRename -cne $expectedWorkspace -and $actualRename -cne $expectedLesson) -or [IO.File]::ReadAllText($renameOverlay) -cne $expectedRenameYaml){throw 'Reviewed gateway rules differ. No switch.'}
'@
if($launcherOriginal.Contains($newAnchor) -and $launcherOriginal.Contains($newGate)){$launcherUpdated=$launcherOriginal}
elseif(([regex]::Matches($launcherOriginal,[regex]::Escape($oldAnchor))).Count -eq 1 -and ([regex]::Matches($launcherOriginal,[regex]::Escape($oldGate))).Count -eq 1){$launcherUpdated=$launcherOriginal.Replace($oldAnchor,$newAnchor).Replace($oldGate,$newGate)}
else{throw 'Installed launcher version differs. No change.'}
$parseTokens=$null;$parseErrors=$null
$null=[System.Management.Automation.Language.Parser]::ParseInput($launcherUpdated,[ref]$parseTokens,[ref]$parseErrors)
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
 if([IO.File]::ReadAllText($activeOverlay).Replace("`r","") -cne $expectedOverlay.Replace("`r","")){throw 'Unexpected active PR overlay.'}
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




throw 'Incomplete development script; do not run.'

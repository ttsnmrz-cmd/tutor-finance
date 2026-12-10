# Windows PowerShell 5.1, local-only. No Node or administrator required.
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$origin = 'http://127.0.0.1:8793'
$stage = 'https://ffwhgvhdrsbyqcxtwris.supabase.co'
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Replace-Required([string]$source,[string]$pattern,[string]$replacement) {
    $rx = New-Object System.Text.RegularExpressions.Regex($pattern)
    if ($rx.Matches($source).Count -ne 1) { throw "Expected one staging rewrite: $pattern" }
    return $rx.Replace($source,$replacement,1)
}
$config = [IO.File]::ReadAllText((Join-Path $root 'legacy/js/config.js'))
$app = [IO.File]::ReadAllText((Join-Path $root 'legacy/js/app.js'))
$prodKey = [regex]::Match($config,"const SUPABASE_KEY = '([^']+)';").Groups[1].Value
$key = $env:PP_STAGE_PUBLISHABLE_KEY
if (-not $key) { $key = Read-Host 'Cloud staging publishable key (sb_publishable_...)' }
$key = $key.Trim()
if ($key -cnotmatch '^sb_publishable_[A-Za-z0-9_-]+$' -or $key -ceq $prodKey) { throw 'Use the cloud staging publishable key only.' }
$config = Replace-Required $config "const SUPABASE_URL = '[^']+';" "const SUPABASE_URL = '$stage';"
$config = Replace-Required $config "const SUPABASE_KEY = '[^']+';" "const SUPABASE_KEY = '$key';"
$config = Replace-Required $config "const AUTH_SITE_URL = '[^']+';" "const AUTH_SITE_URL = '$origin/';"
$config += "`nwindow.PP_TEST_CONFIG=Object.freeze({url:SUPABASE_URL,key:SUPABASE_KEY}); window.PP_GOOGLE_CALENDAR_ENABLED=true;"
$app = Replace-Required $app 'const supabaseClient = createClient\(\s*SUPABASE_URL,\s*SUPABASE_KEY\s*\);' 'const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {auth:{storageKey:"pp-google-calendar-cloud-stage-v1"}});'
$app = $app.Replace('https://ttsnmrz-cmd.github.io/tutor-finance/',"$origin/")
# Existing staging teacher login only. Server password authentication stays mandatory.
# Cloud staging CAPTCHA must already be disabled; do not rewrite registration.
$app = Replace-Required $app 'if\(!turnstileRegisterToken\)\{\s*renderTurnstileWidget\(\);\s*errorEl\.textContent=''Подтвердите проверку Cloudflare и дождитесь её завершения\.'';\s*return;\s*\}\s*(const loginLoader=)' '$1'
$app = Replace-Required $app '(signInWithPassword\(\{\s*email,\s*password),\s*options:\{captchaToken:turnstileRegisterToken\}' '$1'
$html = [IO.File]::ReadAllText((Join-Path $root 'index.html'))
$banner = '<div style="position:fixed;right:8px;bottom:8px;z-index:2147483640;padding:4px 10px;background:#a16207;color:white;font:12px system-ui;border-radius:4px;pointer-events:none">CLOUD STAGING - TEST DATA ONLY</div>'
$html = Replace-Required $html '(?i)</body>' ($banner+'</body>')
$callback = [IO.File]::ReadAllText((Join-Path $root 'google-calendar-callback.html'))
$csp = "default-src 'self'; connect-src 'self' $stage wss://ffwhgvhdrsbyqcxtwris.supabase.co; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: $stage; media-src 'self' blob: $stage; frame-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
$callbackCsp = "default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
$mime = @{'.html'='text/html; charset=utf-8';'.js'='text/javascript; charset=utf-8';'.mjs'='text/javascript; charset=utf-8';'.css'='text/css; charset=utf-8';'.svg'='image/svg+xml';'.png'='image/png';'.jpg'='image/jpeg';'.jpeg'='image/jpeg';'.webp'='image/webp';'.woff2'='font/woff2';'.woff'='font/woff';'.json'='application/json';'.ico'='image/x-icon'}
$routes = @('/','/dashboard','/students','/calendar','/payments','/materials','/settings','/groups','/admin','/system-health','/student','/404.html','/index.html')
function Write-Response($stream,[int]$status,[string]$type,[byte[]]$bytes,[string]$policy,[bool]$headOnly) {
    $reason = switch ($status) { 200 {'OK'} 403 {'Forbidden'} 404 {'Not Found'} default {'Bad Request'} }
    $lines = @("HTTP/1.1 $status $reason","Content-Type: $type","Content-Length: $($bytes.Length)",'Cache-Control: no-store','X-Content-Type-Options: nosniff','Referrer-Policy: no-referrer',"Content-Security-Policy: $policy",'Connection: close','','')
    $header = [Text.Encoding]::ASCII.GetBytes(($lines -join ([string][char]13+[char]10)))
    $stream.Write($header,0,$header.Length)
    if (-not $headOnly -and $bytes.Length) { $stream.Write($bytes,0,$bytes.Length) }
    $stream.Flush()
}
$listener = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback,8793)
try { $listener.Start() } catch {
    throw 'Port 8793 is occupied. No process was stopped. Check the port owner; never stop the Schema Sync relay.'
}
Write-Host "Cloud staging full interface: $origin/dashboard" -ForegroundColor Green
Write-Host 'Only staging Supabase network access. Ctrl+C to stop.'
try {
    while ($true) {
        # Poll instead of blocking forever, so Ctrl+C can stop the launcher.
        if (-not $listener.Pending()) { Start-Sleep -Milliseconds 50; continue }
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 1500
            $client.SendTimeout = 5000
            $stream = $client.GetStream()
            $buffer = New-Object 'System.Collections.Generic.List[byte]'
            while ($buffer.Count -lt 32768) {
                $b = $stream.ReadByte()
                if ($b -lt 0) { break }
                $buffer.Add([byte]$b)
                $n = $buffer.Count
                if ($n -ge 4 -and $buffer[$n-4] -eq 13 -and $buffer[$n-3] -eq 10 -and $buffer[$n-2] -eq 13 -and $buffer[$n-1] -eq 10) { break }
            }
            $request = [Text.Encoding]::ASCII.GetString($buffer.ToArray())
            if ($request -notmatch '\r\n\r\n$') { continue }
            $lines = $request -split '\r\n'
            $headOnly = $lines[0] -cmatch '^HEAD '
            $status = 404; $type = 'text/plain; charset=utf-8'; $bytes = $utf8.GetBytes('Not found'); $policy = $csp
            if ($lines[0] -cnotmatch '^(GET|HEAD) (/[^ ]*) HTTP/1\.[01]$') {
                $status=403; $bytes=$utf8.GetBytes('Local staging only')
            } else {
                $target = $Matches[2]
                if (@($lines | Where-Object { $_ -match '^Host:\s*127\.0\.0\.1:8793\s*$' }).Count -ne 1) {
                    $status=403; $bytes=$utf8.GetBytes('Local staging only')
                } else {
                    $url = [Uri]::new($target,[UriKind]::Relative)
                    $absolute = [Uri]::new([Uri]$origin,$url)
                    $pathname = [Uri]::UnescapeDataString($absolute.AbsolutePath).TrimEnd('/')
                    if (-not $pathname) { $pathname='/' }
                    if ($absolute.Authority -ne '127.0.0.1:8793' -or $pathname.Contains('\') -or $pathname -match '(?:^|/)\.[^/]*(?:/|$)') {
                        $status=403; $bytes=$utf8.GetBytes('Invalid path')
                    } elseif ($pathname -ceq '/legacy/js/config.js') {
                        $status=200; $type=$mime['.js']; $bytes=$utf8.GetBytes($config)
                    } elseif ($pathname -ceq '/legacy/js/app.js') {
                        $status=200; $type=$mime['.js']; $bytes=$utf8.GetBytes($app)
                    } elseif ($routes -ccontains $pathname) {
                        $status=200; $type=$mime['.html']; $bytes=$utf8.GetBytes($html)
                    } elseif ($pathname -ceq '/google-calendar-callback.html') {
                        $status=200; $type=$mime['.html']; $bytes=$utf8.GetBytes($callback); $policy=$callbackCsp
                    } elseif ($pathname -cmatch '^/legacy/(?:js/|css/|classroom-assets/|[^/]+\.(?:svg|png|jpg|webp|ico)$)') {
                        $file = [IO.Path]::GetFullPath((Join-Path $root $pathname.TrimStart('/')))
                        $legacy = (Join-Path $root 'legacy')+[IO.Path]::DirectorySeparatorChar
                        $ext = [IO.Path]::GetExtension($file).ToLowerInvariant()
                        if ($file.StartsWith($legacy,[StringComparison]::OrdinalIgnoreCase) -and $mime.ContainsKey($ext) -and [IO.File]::Exists($file)) {
                            # Do not follow junctions or symlinks out of the checkout.
                            $safe = $true; $part = $file
                            while ($part.StartsWith($legacy,[StringComparison]::OrdinalIgnoreCase)) {
                                if (([IO.File]::GetAttributes($part) -band [IO.FileAttributes]::ReparsePoint) -ne 0) { $safe=$false; break }
                                $part = [IO.Path]::GetDirectoryName($part)
                            }
                            if ($safe -and (([IO.File]::GetAttributes((Join-Path $root 'legacy')) -band [IO.FileAttributes]::ReparsePoint) -eq 0)) {
                                $status=200; $type=$mime[$ext]; $bytes=[IO.File]::ReadAllBytes($file)
                            }
                        }
                    }
                }
            }
            Write-Response $stream $status $type $bytes $policy $headOnly
        } catch {
            # Browser preconnects/disconnects are normal; never log auth or URL.
        } finally { $client.Close() }
    }
} finally { $listener.Stop() }

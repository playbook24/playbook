param(
    [switch]$SkipBrowser
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$Failures = 0

Write-Host "=== 1. Vérifications statiques (SW, Manifest, Fichiers) ===" -ForegroundColor Cyan

# Vérifier manifest.json
$manifestPath = Join-Path $RootDir "manifest.json"
$manifest = Get-Content -Path $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($icon in $manifest.icons) {
    $iconPath = Join-Path $RootDir ($icon.src -replace '/', '\')
    if (-not (Test-Path $iconPath)) {
        Write-Host "[FAIL] Icône manquante dans manifest.json : $($icon.src)" -ForegroundColor Red
        $Failures++
    } else {
        Write-Host "[OK] Icône manifest trouvée : $($icon.src)" -ForegroundColor Green
    }
}

# Vérifier APP_FILES dans sw.js
$swContent = Get-Content -Path (Join-Path $RootDir "sw.js") -Raw -Encoding UTF8
$matches = [regex]::Matches($swContent, "'(\./[^']*)'")
foreach ($m in $matches) {
    $rel = $m.Groups[1].Value
    if ($rel -eq "./") { continue }
    $full = Join-Path $RootDir ($rel.Substring(2) -replace '/', '\')
    if (-not (Test-Path $full)) {
        Write-Host "[FAIL] Fichier absent du disque mais listé dans sw.js : $rel" -ForegroundColor Red
        $Failures++
    }
}
Write-Host "[OK] Tous les fichiers APP_FILES de sw.js ($($matches.Count)) existent." -ForegroundColor Green

if ($swContent -notmatch "req\.method !== 'GET'") {
    Write-Host "[FAIL] sw.js doit ignorer les requêtes non-GET" -ForegroundColor Red
    $Failures++
}
if ($swContent -notmatch "googleapis\.com") {
    Write-Host "[FAIL] sw.js doit ignorer les API Google" -ForegroundColor Red
    $Failures++
}

if (-not $SkipBrowser) {
    Write-Host "`n=== 2. Tests navigateur (Chrome Headless + HttpListener local) ===" -ForegroundColor Cyan
    $chromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"
    if (-not (Test-Path $chromePath)) {
        Write-Host "[WARN] Chrome introuvable à $chromePath - tests navigateur ignorés." -ForegroundColor Yellow
    } else {
        $port = Get-Random -Minimum 49152 -Maximum 60000
        $prefix = "http://127.0.0.1:$port/"
        $listener = New-Object System.Net.HttpListener
        $listener.Prefixes.Add($prefix)
        $listener.Start()

        $mimeTypes = @{
            ".html" = "text/html; charset=utf-8"
            ".js"   = "application/javascript; charset=utf-8"
            ".css"  = "text/css; charset=utf-8"
            ".json" = "application/json; charset=utf-8"
            ".png"  = "image/png"
            ".svg"  = "image/svg+xml"
            ".ico"  = "image/x-icon"
        }

        $tmpUserData = Join-Path ([System.IO.Path]::GetTempPath()) ("orb_chrome_test_" + [guid]::NewGuid().ToString("N"))
        $url = "${prefix}tests/runner.html?report=1"
        $p = Start-Process -FilePath $chromePath -ArgumentList "--headless=new","--disable-gpu","--no-sandbox","--user-data-dir=`"$tmpUserData`"","--window-size=1280,800",$url -PassThru -NoNewWindow

        $reportJson = $null
        $deadline = (Get-Date).AddSeconds(20)

        try {
            $ctxTask = $listener.GetContextAsync()
            while ((Get-Date) -lt $deadline -and $null -eq $reportJson) {
                if (-not $ctxTask.Wait(100)) { continue }
                $ctx = $ctxTask.Result
                $ctxTask = $listener.GetContextAsync()

                if ($ctx.Request.HttpMethod -eq "POST" -and $ctx.Request.Url.AbsolutePath -eq "/__test_report__") {
                    $sr = New-Object System.IO.StreamReader($ctx.Request.InputStream, [System.Text.Encoding]::UTF8)
                    $reportJson = $sr.ReadToEnd()
                    $sr.Dispose()
                    $okBytes = [System.Text.Encoding]::ASCII.GetBytes("OK")
                    $ctx.Response.StatusCode = 200
                    $ctx.Response.ContentLength64 = $okBytes.Length
                    $ctx.Response.OutputStream.Write($okBytes, 0, $okBytes.Length)
                    $ctx.Response.OutputStream.Close()
                    break
                }

                $relPath = $ctx.Request.Url.AbsolutePath.TrimStart('/')
                if ([string]::IsNullOrEmpty($relPath)) { $relPath = "index.html" }
                $filePath = Join-Path $RootDir ($relPath -replace '/', '\')
                if (Test-Path $filePath -PathType Leaf) {
                    $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
                    $ctx.Response.ContentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
                    $bytes = [System.IO.File]::ReadAllBytes($filePath)
                    $ctx.Response.ContentLength64 = $bytes.Length
                    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
                } else {
                    $ctx.Response.StatusCode = 404
                }
                $ctx.Response.OutputStream.Close()
            }

            if ($null -ne $reportJson) {
                $report = $reportJson | ConvertFrom-Json
                foreach ($r in $report.results) {
                    if ($r.status -eq "pass") {
                        Write-Host "[PASS] $($r.name)" -ForegroundColor Green
                    } else {
                        Write-Host "[FAIL] $($r.name) -> $($r.error)" -ForegroundColor Red
                        $Failures++
                    }
                }
                if ($report.failed -gt 0) { $Failures += $report.failed }
            } else {
                Write-Host "[FAIL] Délai dépassé en attendant le rapport de tests navigateur." -ForegroundColor Red
                $Failures++
            }
        } finally {
            try { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } } catch {}
            $listener.Stop()
            $listener.Close()
            Start-Sleep -Milliseconds 150
            if (Test-Path $tmpUserData) { Remove-Item -Recurse -Force $tmpUserData -ErrorAction SilentlyContinue }
        }
    }
}

Write-Host "`n=== Résumé : $Failures erreur(s) ===" -ForegroundColor $(if ($Failures -eq 0) { "Green" } else { "Red" })
exit $(if ($Failures -eq 0) { 0 } else { 1 })

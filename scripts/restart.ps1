# Rebuilds and restarts the local app so it shows the newest code.
#
#   powershell -ExecutionPolicy Bypass -File scripts\restart.ps1
#
# Steps, stopping at the first failure so an old version is never started by mistake:
#   1. Make sure the database container is running (starts it if it stopped).
#   2. Stop whatever is serving port 8080 (the old app).
#   3. Build the screens (frontend\dist), which get packed into the server file.
#   4. Package the server with the portable Java and Maven in ..\org-points-tools (no system install needed).
#   5. Start it with scripts\run.ps1 -Jar. Leave this window open; Ctrl+C stops the app.
param([string]$Container = 'org-points-db-1')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$toolRoot = Join-Path (Split-Path -Parent $projectRoot) 'org-points-tools'

Write-Host '1/5 Database' -ForegroundColor Cyan
$state = & docker inspect -f '{{.State.Running}}' $Container 2>$null
if ($LASTEXITCODE -ne 0) { throw "Docker isn't answering or the '$Container' container doesn't exist. Open Docker Desktop, wait until it says it's running, then run this again." }
if ($state -ne 'true') {
  & docker start $Container | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Couldn't start the database container '$Container'." }
  Start-Sleep -Seconds 4
  Write-Host '    started the database'
} else { Write-Host '    already running' }

Write-Host '2/5 Stopping the old app on port 8080' -ForegroundColor Cyan
$listeners = Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
foreach ($l in $listeners) {
  $p = Get-Process -Id $l.OwningProcess -ErrorAction SilentlyContinue
  if ($p -and $p.ProcessName -ne 'java') { throw "Port 8080 is used by '$($p.ProcessName)' (PID $($p.Id)), not the app. Close it first." }
  if ($p) { Stop-Process -Id $p.Id -Force; Write-Host "    stopped PID $($p.Id)" }
}
if (-not $listeners) { Write-Host '    nothing was running' }
Start-Sleep -Seconds 2

Write-Host '3/5 Building the screens' -ForegroundColor Cyan
Push-Location (Join-Path $projectRoot 'frontend')
try {
  if (-not (Test-Path -LiteralPath 'node_modules')) { & npm.cmd ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' } }
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'Building the screens failed. See the messages above.' }
} finally { Pop-Location }

Write-Host '4/5 Packaging the server' -ForegroundColor Cyan
$jdk = Get-ChildItem -LiteralPath $toolRoot -Directory | Where-Object Name -Like 'jdk-*' | Select-Object -First 1
$maven = Get-ChildItem -LiteralPath $toolRoot -Directory | Where-Object Name -Like 'apache-maven-*' | Select-Object -First 1
if (-not $jdk -or -not $maven) { throw "Java or Maven is missing from $toolRoot." }
$env:JAVA_HOME = $jdk.FullName
$env:Path = (Join-Path $jdk.FullName 'bin') + ';' + $env:Path
Push-Location (Join-Path $projectRoot 'backend')
try {
  & (Join-Path $maven.FullName 'bin\mvn.cmd') -o -q "-Dmaven.repo.local=$(Join-Path $toolRoot 'm2')" -DskipTests package
  if ($LASTEXITCODE -ne 0) { throw 'Packaging the server failed. If it says "Unable to rename", the old app is still running: close it and run this again.' }
} finally { Pop-Location }

Write-Host '5/5 Starting the app at http://localhost:8080 (Ctrl+C to stop)' -ForegroundColor Cyan
& (Join-Path $PSScriptRoot 'run.ps1') -Jar

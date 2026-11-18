# Load a calendar import file as calendar-only events (no check-in, no points), without stopping the running app.
# Backs up the database first, then runs the packaged jar once on a spare port and exits.
#
#   powershell -ExecutionPolicy Bypass -File scripts\import-calendar.ps1 -File ..\org-points-tools\imports\one-army-2026-2027.tsv -As officer@example.com
#
# -File   tab-separated: uid, start, end, allDay, title, location (start/end as UTC instants, e.g. 2026-08-23T15:00:00Z)
# -As     the officer's sign-in email; the import is recorded in the audit log under their name
# -Source label for the audit log (default "One Army Google Calendar")
# Re-running the same file is safe: events are matched by uid, changed ones are updated, none are duplicated, and an
# event an officer already turned into a points event is left alone. Build the jar first (scripts\restart.ps1).
param(
  [Parameter(Mandatory=$true)][string]$File,
  [Parameter(Mandatory=$true)][string]$As,
  [string]$Source = 'One Army Google Calendar'
)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$toolRoot=Join-Path (Split-Path -Parent $projectRoot) 'org-points-tools'
$importFile=(Resolve-Path -LiteralPath $File).Path
if(-not (Get-Command java -ErrorAction SilentlyContinue)){
 $jdk=Get-ChildItem -LiteralPath $toolRoot -Directory -ErrorAction SilentlyContinue | Where-Object Name -Like 'jdk-*' | Select-Object -First 1
 if(-not $jdk){throw 'Install JDK 21 and set JAVA_HOME before running.'}
 $env:JAVA_HOME=$jdk.FullName
 $env:Path=(Join-Path $jdk.FullName 'bin')+';'+$env:Path
}
$envFile=Join-Path $projectRoot '.env'
if(Test-Path -LiteralPath $envFile){
 foreach($line in Get-Content -LiteralPath $envFile){
  if($line -match '^\s*([A-Z_][A-Z0-9_]*)\s*=(.*)$'){
   [Environment]::SetEnvironmentVariable($Matches[1],$Matches[2].Trim().Trim('"').Trim("'"),'Process')
  }
 }
}
$jarFile=Get-ChildItem -LiteralPath (Join-Path $projectRoot 'backend\target') -Filter 'org-points-*.jar' -ErrorAction SilentlyContinue | Where-Object Name -NotLike '*.original' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if(-not $jarFile){throw 'No packaged jar found. Run scripts\restart.ps1 first.'}

Write-Host '1/2 Backing up the database'
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'backup.ps1')
if($LASTEXITCODE -ne 0){throw 'Backup failed; nothing was imported.'}

Write-Host "2/2 Importing $importFile"
# The app's sign-in security needs a web server, so this copy starts one on a free port (server.port=0) and exits
# as soon as the import is done; it does not touch the app already running on 8080.
& java -jar $jarFile.FullName --server.port=0 "--app.import.file=$importFile" "--app.import.as=$As" "--app.import.source=$Source"
if($LASTEXITCODE -ne 0){throw 'Import failed and nothing was saved (it runs as one transaction); see the message above.'}

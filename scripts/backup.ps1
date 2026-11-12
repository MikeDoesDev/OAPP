# Full database backup (every table) with pg_dump custom format, verified readable, oldest pruned.
#
# Local Docker database (default):
#   powershell -ExecutionPolicy Bypass -File scripts\backup.ps1
# Hosted database (e.g. Render "External Database URL"; needs Docker Desktop running for the pg_dump tool):
#   powershell -ExecutionPolicy Bypass -File scripts\backup.ps1 -DatabaseUrl "postgresql://user:pass@host:5432/db"
# Options: -OutDir <folder> (default ..\org-points-tools\backups), -Keep <n> (default 14).
param(
  [string]$DatabaseUrl = '',
  [string]$OutDir = '',
  [int]$Keep = 14,
  [string]$Container = 'org-points-db-1'
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if (-not $OutDir) { $OutDir = Join-Path (Split-Path -Parent $projectRoot) 'org-points-tools\backups' }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$name = "orgpoints-$stamp.dump"
$target = Join-Path $OutDir $name

if ($DatabaseUrl) {
  # Run pg_dump from the official image so no local Postgres install is needed. The URL never touches disk.
  # pg_dump writes straight into the mounted folder: PowerShell 5.1 '>' redirection would corrupt binary output.
  & docker run --rm -e "PGURL=$DatabaseUrl" -v "${OutDir}:/b" postgres:17 sh -c "pg_dump `"`$PGURL`" -Fc -f /b/$name"
  if ($LASTEXITCODE -ne 0) { throw 'pg_dump against the hosted database failed.' }
} else {
  & docker exec $Container pg_dump -U orgpoints -d orgpoints -Fc -f "/tmp/$name"
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed. Is Docker Desktop running and the '$Container' container up?" }
  & docker cp "${Container}:/tmp/$name" $target
  & docker exec $Container rm "/tmp/$name" | Out-Null
}

$size = (Get-Item $target).Length
if ($size -lt 1024) { throw "Backup looks empty ($size bytes): $target" }
# Verify the archive is readable and contains table data.
& docker run --rm -v "${OutDir}:/b:ro" postgres:17 pg_restore -l "/b/$name" | Select-String 'TABLE DATA' | Measure-Object | ForEach-Object {
  if ($_.Count -lt 10) { throw "Backup lists only $($_.Count) tables: $target" }
  Write-Output "Backup OK: $target ($([math]::Round($size/1KB)) KB, $($_.Count) tables)"
}

# Keep the newest $Keep backups made by this script.
Get-ChildItem $OutDir -Filter 'orgpoints-*.dump' | Sort-Object LastWriteTime -Descending | Select-Object -Skip $Keep | ForEach-Object {
  Remove-Item $_.FullName
  Write-Output "Pruned old backup: $($_.Name)"
}

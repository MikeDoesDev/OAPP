# Proves a backup actually restores: loads it into a throwaway database inside the local Postgres container,
# compares row counts with the live local database, then drops the throwaway copy. Never touches live data.
#
#   powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1                # newest backup
#   powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1 -File <path>   # a specific backup
param([string]$File = '', [string]$Container = 'org-points-db-1')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if (-not $File) {
  $dir = Join-Path (Split-Path -Parent $projectRoot) 'org-points-tools\backups'
  $File = (Get-ChildItem $dir -Filter '*.dump' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
  if (-not $File) { throw "No backups found in $dir" }
}
$name = Split-Path -Leaf $File
Write-Output "Checking $name"
& docker cp $File "${Container}:/tmp/$name"
& docker exec $Container psql -U orgpoints -d postgres -q -c "SET client_min_messages TO warning" -c "DROP DATABASE IF EXISTS restore_check" -c "CREATE DATABASE restore_check" | Out-Null
& docker exec $Container pg_restore -U orgpoints -d restore_check --no-owner "/tmp/$name"
if ($LASTEXITCODE -ne 0) { throw 'pg_restore reported errors.' }

$q = "SELECT 'members='||(SELECT count(*) FROM members)||' events='||(SELECT count(*) FROM events)||' attendance='||(SELECT count(*) FROM attendance)||' adjustments='||(SELECT count(*) FROM point_adjustments)||' schema='||(SELECT max(version::int) FROM flyway_schema_history)"
$restored = (& docker exec $Container psql -U orgpoints -d restore_check -Atc $q).Trim()
$live = (& docker exec $Container psql -U orgpoints -d orgpoints -Atc $q).Trim()
& docker exec $Container psql -U orgpoints -d postgres -qc "DROP DATABASE restore_check" | Out-Null
& docker exec $Container rm "/tmp/$name" | Out-Null
Write-Output "restored: $restored"
Write-Output "live:     $live"
if ($restored -eq $live) { Write-Output 'Restore check PASSED: the backup restores and matches the live database.' }
else { Write-Output 'Restore check: counts differ. Expected if data changed since the backup was taken; otherwise investigate.' }

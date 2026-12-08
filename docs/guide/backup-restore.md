# Backups and restore

Backups are full `pg_dump` archives (every table, custom format) made with Docker's official Postgres image, so no local Postgres install is needed. Both scripts are verified against the local database (2026-11-12): 28 tables backed up, restore check passed.

## Make a backup
Local Docker database:
```
powershell -ExecutionPolicy Bypass -File scripts\backup.ps1
```
Hosted database (use the host's *external* connection URL; Docker Desktop must be running):
```
powershell -ExecutionPolicy Bypass -File scripts\backup.ps1 -DatabaseUrl "postgresql://USER:PASSWORD@HOST:5432/DB"
```
Backups land in `..\org-points-tools\backups` (outside the repo, never committed) as `orgpoints-YYYYMMDD-HHMMSS.dump`. The script checks the archive is readable and lists at least 10 tables, then keeps the newest 14 (`-Keep` to change).

**When:** before every deploy that adds a migration (the app migrates automatically on start, and merging to `main` deploys once CI passes), and at least weekly. **Supabase's free plan makes no automatic backups**, so these are the only ones. Keep backup files off GitHub: the repository is public.

**Production (Supabase):** use the Session pooler address and type it into your own terminal. Don't save it in a plain file; the `oabackup` shortcut below keeps it encrypted instead. The backup's header must say `dbname: postgres` (a local backup says `orgpoints`).

### Shortcut: `oabackup` (Mike's PowerShell profile)
Typing `oabackup` backs up production in one step. The first time, it asks for the Session pooler address and saves it
in `~\.oapp-db-url.xml`, encrypted by Windows so only your account on that computer can read it. It never enters the
repo. It uses the `oa` function from the same profile to go to the repo first. `oabackup -Forget` deletes the saved
address (do that if the password changes). Add it with `notepad $PROFILE`:

```powershell
# One Army Points: back up the live (Supabase) database. Docker Desktop must be running.
function oabackup {
  param([switch]$Forget)
  $saved = Join-Path $HOME '.oapp-db-url.xml'
  if ($Forget) { Remove-Item $saved -ErrorAction SilentlyContinue; 'Forgot the saved address.'; return }
  docker info *> $null
  if ($LASTEXITCODE -ne 0) { Write-Warning 'Start Docker Desktop first, then run oabackup again.'; return }
  if (-not (Test-Path $saved)) {
    Read-Host 'Paste the Supabase Session pooler address' -AsSecureString | Export-Clixml $saved
  }
  $url = [System.Net.NetworkCredential]::new('', (Import-Clixml $saved)).Password
  Push-Location
  try {
    oa
    if (-not (Test-Path .\scripts\backup.ps1)) { Write-Warning 'oa did not land in the repo folder.'; return }
    & .\scripts\backup.ps1 -DatabaseUrl $url
    $dir = Join-Path (Split-Path -Parent (Get-Location)) 'org-points-tools\backups'
    $newest = Get-ChildItem $dir -Filter 'orgpoints-*.dump' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    $db = docker run --rm -v "${dir}:/b:ro" postgres:17 pg_restore -l "/b/$($newest.Name)" | Select-String 'dbname:'
    if ("$db" -match 'dbname: postgres') { "Production backup confirmed: $($newest.Name)" }
    else { Write-Warning "This is not a production backup ($db). Run oabackup -Forget and enter the Supabase address." }
  } finally { $url = $null; Pop-Location }
}
```

## Prove a backup restores
```
powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1            # newest backup
powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1 -File <path>
```
Restores into a throwaway database inside the local Postgres container, compares member/event/attendance/adjustment counts and schema version with the live local database, then drops the copy. It never touches live data.

`restore-check.ps1` is for **local** backups only. Supabase dumps carry a `pg_attver` column option that plain Postgres refuses, and their counts won't match the local database. To check a Supabase dump: turn it into SQL with `pg_restore -n public -f <file.sql> <backup.dump>`, drop the lines containing `SET (pg_attver=`, and load that into a throwaway database.

## Real restore (disaster recovery)
1. Stop the app so nothing writes during the restore.
2. Take one more backup of the current (broken) state, in case it is needed later.
3. Restore into an **empty** database: `pg_restore --no-owner -d <empty database URL> <backup.dump>`.
4. Point the app's `DATABASE_URL` at it and start the app; Flyway applies any newer migrations.
5. Spot-check a few members' totals against the officer CSV export from before the incident.

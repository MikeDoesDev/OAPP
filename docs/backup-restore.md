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

**When:** before every deploy that adds a migration (the app migrates automatically on start), and at least weekly once real members use it. Also rely on the host's own automatic backups; check their retention when setting up hosting.

## Prove a backup restores
```
powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1            # newest backup
powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1 -File <path>
```
Restores into a throwaway database inside the local Postgres container, compares member/event/attendance/adjustment counts and schema version with the live local database, then drops the copy. It never touches live data. Run it after the first production backup and after any major change.

## Real restore (disaster recovery)
1. Stop the app so nothing writes during the restore.
2. Take one more backup of the current (broken) state, in case it is needed later.
3. Restore into an **empty** database: `pg_restore --no-owner -d <empty database URL> <backup.dump>`.
4. Point the app's `DATABASE_URL` at it and start the app; Flyway applies any newer migrations.
5. Spot-check a few members' totals against the officer CSV export from before the incident.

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

**Production (Supabase):** use the Session pooler address and type it into your own terminal; don't save it in a file. The backup's header must say `dbname: postgres` (a local backup says `orgpoints`).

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

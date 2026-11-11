# Adding members and officers

The actual roster is stored in PostgreSQL's `members` table, not in a source-code email list. `MemberAccess.java` checks the verified Google account against that table on each API request. Google Cloud test users and the application roster are separate lists.

From PowerShell in `C:\Users\micha\MDD\org-points`:

```powershell
# Most people should receive member access.
powershell -ExecutionPolicy Bypass -File scripts/add-member.ps1 -Email "member@example.com" -DisplayName "Example Member"

# Officers can create and close events. Grant this only intentionally.
powershell -ExecutionPolicy Bypass -File scripts/add-member.ps1 -Email "officer@example.com" -DisplayName "Example Officer" -Role officer
```

Replace example addresses with the exact Google account each person will use. The script updates duplicate email entries instead of creating another member; it preserves an existing Google account link. Rerunning the default member command never downgrades an officer. Supplying `-Role officer` promotes an existing member. Existing inactive accounts stay inactive unless you explicitly pass `-Reactivate`.

Add `-Preview` to print the SQL without changing the database. The script prints the saved email, display name, role and active status after a successful write. It uses the Docker Compose `db` service with the database and database-user names configured by this project.

Requirements: Docker Desktop is running, `docker compose up -d db` succeeded, and Spring Boot has run once so Flyway created the tables. If `members` does not exist, start the application first; do not manually copy database schema fragments.

If Google sign-in is still in Testing, configure applicable test users in Google Auth Platform as well. Only rostered active accounts can access the dashboard. They do not need your OAuth client secret.

The synthetic `backend/dev/seed-example.sql` is an example, not the live roster. Editing it alone does not add anyone to a running database.

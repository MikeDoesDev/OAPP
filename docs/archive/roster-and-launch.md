# Roster and deployment handoff

## Implemented locally
Officer Portal > Roster provides manual member creation, roster search, member deactivation (officer access changes excluded), personal invitations, group invitations, pending-request approval/rejection and invitation revocation. Invitations expire in 1–30 days. Personal invitations match a verified Google email and are single-use. Group invitations require approval and limit request submissions. Invite links are shown once; only their hashes are retained. All new accounts are members. Inactive accounts cannot be restored by accepting an invitation. Attendance is retained when deactivating a member.

Applicants open /join/<token>, sign in if needed, and explicitly submit. An authenticated nonmember can use only the onboarding endpoint, not roster-protected attendance and officer APIs. Refresh status by selecting Check request status. Revoking an invitation prevents new submissions; already-pending requests remain available for explicit officer decisions.

Roster membership is organization-wide, not semester-specific. Automatic email delivery, member-name editing, reactivation and officer promotion are not included. Copy links to messages manually. Existing localhost links will not work on other people's phones.

## Together: launch decisions and sequence
1. Confirm who owns the organization hosting account, billing, code repository, and Google Cloud project. Assign a backup maintainer with individual access and MFA.
2. Choose hosting and budget: one Java web service serving React plus managed PostgreSQL. Confirm paid availability and backup retention rather than assuming free hosting is adequate.
3. Choose a stable URL: provider URL for pilot or organization domain. Domain owner configures DNS; hosting provider supplies HTTPS certificates.
4. Prepare Docker build, port/address configuration, health checks, trusted proxy handling, secrets and deployment pipeline. Review settings together before production release. No credentials in repository.
5. Create separate production Google OAuth configuration. Register https://<chosen-host>/login/oauth2/code/google and review consent/publishing requirements. Keep developer credentials separate.
6. Back up local data, select records to migrate, import into hosted database and verify member/event/attendance counts. Test restoring a backup into an isolated database.
7. Agree membership policy: personal invites auto-approve matching verified email; shared invites require officer review. Decide who can approve requests and who handles account recovery.
8. Review production authorization, CSRF, cookie settings, rate limits, invite abuse, logging without secrets, database exposure, privacy notice, retention, dependency updates and officer handoff. Test with an ordinary member as well as an officer.
9. Pilot on real phones: sign-in, personal/group invite, expired/revoked invite, approval, QR check-in, wrong password, duplicate check-in, totals, export and deactivation. Test concurrent redemption and rejection paths.
10. Publish only after pilot, recovery and access checks. Record incident contacts, maintenance ownership and renewal responsibilities.

## Local release
Migration V4 adds invitation, request and roster audit tables. Back up the database before restarting Spring Boot; Flyway applies pending migrations at startup. No live schema migration or deployment was performed by this change. Use scripts/run.ps1 to rebuild and start after backup. These features do not imply production security certification.

# Officer tools

Officer Portal now includes Dashboard, Roles, and Audit history.

- **Dashboard:** current at-risk members, pending absence/point/join requests, mandatory events in the next seven days, and the most recent completed event's attendance. Links lead to the existing workflows. The summary is for the selected semester; join requests are organization-wide.
- **Roles:** grant/revoke organization-wide officer access and semester-specific Leadership Officer appointments. Only an active officer can make changes. A transaction-scoped lock serializes changes, rechecks the actor's authority, and prevents removing the last active officer. An officer must be demoted before roster deactivation. Role changes are audited. Revoking your own officer role refreshes your member session screen.
- **Audit history:** combines existing general, points, leadership, request-decision, and roster records without rewriting historical data. Filter by member, acting officer, action type, and inclusive Central-time dates. Pages contain 25 records in the UI; server maximum is 100. Organization-wide entries remain included when filtering by semester.

The existing two officer responsibilities remain unchanged: organization officers administer the app; appointed Leadership Officers manage groups/challenges for their semester. This release does not introduce additional ranks or a custom permissions matrix.

Server routes are under `/api/officer/dashboard`, `/api/officer/roles`, `/api/officer/roles/{id}`, and `/api/officer/audit`. Every endpoint checks current active officer membership. Tests: OfficerToolsTest and officer-tools.spec.ts.

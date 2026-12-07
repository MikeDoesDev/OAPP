# Member experience verification

Local integration on 20 November 2026. The application tree at `629f354` contains the profile, placement, onboarding and navigation changes. The starting revision was `d8cb930`.

| Check | Result | What it covered |
|---|---|---|
| Spring and temporary PostgreSQL | 183 passed, 2 skipped | All 185 tests ran or reported a skip. Both photo suites ran. The two optional calendar checks require local calendar files. The baseline had 151 passes and the same two skips. |
| Database upgrades and compatibility | Passed | Existing V24 profiles, roster identities, photo bytes and existing group memberships survived the migrations. Older profile forms preserve omitted identity fields. |
| Profile, placement and onboarding regressions | 32 passed within the Spring suite | Includes owner-only emails, duplicate names, 149/150/151-word bios, a rejected photo replacement, simultaneous placement decisions, stale withdrawals, assignment rollback, semester boundaries and personal points review. |
| Frontend production build and unit suite | Passed | Type checking, the optimized Vite build and all four unit tests. |
| Browser suite with simulated API responses | 264 passed, 10 skipped | Desktop and iPhone-sized Chromium projects, including keyboard and automated accessibility checks. Skips cover four optional tours and six tests specific to the other viewport. |
| Final activity-avatar update | 24 browser checks passed | The group and placement suites ran again after `629f354`. The final production build also passed. |

To repeat the checked-in tests, run the Maven `test` goal from `backend` and `npm test`, `npm run build` and `npx playwright test` from `frontend`. The [member journey test](../../backend/src/test/java/org/orgpoints/MemberExperienceJourneyTest.java) exercises the real controllers and CSRF filter with synthetic sessions. The [placement tests](../../backend/src/test/java/org/orgpoints/PlacementTest.java) cover conflicting decisions. The [profile tests](../../backend/src/test/java/org/orgpoints/ProfileIdentityTest.java) check the owner and peer response bodies.

## Packaged app walkthrough

The production React build ran inside the Spring Boot package with real HTTP requests, CSRF protection and a freshly migrated PostgreSQL database. A local test identity provider signed in two separate accounts, one member and one Leadership officer.

1. On a phone-sized screen, the member chose a display name, filled in the checklist basics, added two private emails and cropped a photo. The header loaded the saved revision. A second account's profile response omitted both contact addresses.
2. In My attendance, the member reviewed an empty points record. In Group, they requested placement and saw **Awaiting placement**.
3. On desktop, the officer saw the chosen name, roster name and CC class in the queue and placed the member in Group A. The member's checklist reached three of three.
4. The member created a personal goal and marked it done. Their activity entry loaded the new avatar revision. A fresh browser session for the same member also showed three completed checklist steps.
5. After scrolling, the phone avatar opened Me. On desktop the officer reached Me with the sidebar closed and reopened navigation.

## Design and field checks

Fourteen frames sampled across the supplied Centuries recording showed a persistent phone navigation bar, a pending filter above submission history and searchable member rows that open an individual profile. These are useful reference points for testing OA's own attendance history and directory. Reference frames containing member information are kept out of the repository.

The OA screenshots showed the pending member, the officer queue and the completed personal goal on the packaged app. After adding a goal and immediately marking it done, two success messages briefly stacked above the phone tabs. Check whether that interrupts reading on the physical phone.

Desktop Chrome at 200% browser zoom kept the focused Major field in view. The profile editor and My attendance fit the viewport without horizontal scrolling.

The remaining field checks are a real Google sign-in and an uncoached member walkthrough on physical iPhone Safari and in installed mode. The palette reference image could not be retrieved. The automated accessibility results cover the tested screens and states.

# Privacy notice (`/privacy`)

The public privacy notice members, new members and Google's reviewers read before signing in. Added in T4
(December 2026).

## Where things are
- **Text:** `frontend/src/features/privacy/PrivacyPage.tsx`. Static: no API call, loaded on demand so it isn't part of
  the app's first download.
- **Route:** `frontend/src/app/App.tsx` shows it before the app asks who is signed in.
- **Server:** `PortalController` returns the app shell for `/privacy`, and `SecurityConfig` allows exactly `/privacy`
  without sign-in, the same way as `/sign-in`. Everything under `/api` still requires sign-in
  (`PrivacyNoticeSecurityTest`).
- **Links:** the sign-in screen and Me → Account.
- **Tests:** `frontend/e2e/privacy.spec.ts`, and the sign-in part of the axe scan in `frontend/e2e/a11y.spec.ts`.

## Keeping it true
Every sentence is a fact in the code. When a change affects **what is stored, who can see it, or how long it is
kept** (a new table with member data, a new photo, a visibility rule, a retention setting), update the page in the
same pull request and change `LAST_UPDATED` at the top of the file.

## Officers fill in
- `PRIVACY_CONTACT` at the top of `PrivacyPage.tsx`: who handles correction and deletion requests. Until it is set, the
  page says to ask any officer. A role address outlasts officer changes.

## Google sign-in (M4)
Google Auth Platform → Branding → Privacy policy link: `https://<service>.onrender.com/privacy`.

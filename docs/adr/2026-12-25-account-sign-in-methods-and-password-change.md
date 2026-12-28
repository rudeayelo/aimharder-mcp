# ADR: account sign-in methods, password change and signing in again

Status: superseded; originally accepted on 2026-12-25 for Account settings ([#172](https://github.com/rudeayelo/aimharder-mcp/issues/172), delivering [#155](https://github.com/rudeayelo/aimharder-mcp/issues/155) and [#156](https://github.com/rudeayelo/aimharder-mcp/issues/156), under [#103](https://github.com/rudeayelo/aimharder-mcp/issues/103)). It extends [Google sign-in and explicit linking](2026-10-18-google-sign-in-and-explicit-linking.md), which stays in force, and changes nothing in [deletion and controlled restoration](2026-10-19-independent-deletion-and-controlled-restoration.md) except what the browser shows.

**Superseded**, 2026-12-28, by [sign in with the AimHarder account](2026-12-28-sign-in-with-the-aimharder-account.md): there are no sign-in methods to manage and no «sign in again». Still in force from this record: the deletion confirmation and its two signed-out results, and confirmation layers that are modal without script.

## Context

Until #172 a portal password could be replaced only through email recovery, Google could be linked but not unlinked, and Account showed a few sentences and forms. The approved design (Figma «AIHarder», Account round 10, settings destinations rounds 6 and 7) adds change password, add portal password, unlink Google with a confirmation, a «sign in again» step for tasks that need a fresh session, and deletion with a confirmation and two signed-out results.

Better Auth 1.7.10 already provides the operations, each with its own rules, read in the library:

| Endpoint | Session rule | Method rule |
| --- | --- | --- |
| `change-password` | any current session; the current password is the proof | needs a credential account; `revokeOtherSessions` deletes every session of the user and creates a new one for this browser |
| `setPassword` (server only) | any current session | refuses when a password exists (`PASSWORD_ALREADY_SET`) |
| `link-social` | any current session | — |
| `unlink-account` | fresh session, `session.freshAge` (one day by default) | refuses when the user has one account, by reading the accounts and then deleting: two concurrent requests can both pass the check |

D1 has no interactive transactions, so Better Auth runs `change-password`'s session deletion and password update as separate statements.

## Decision

- **Maintained endpoints only.** The portal forms are same-origin adapters over `change-password`, `setPassword`, `link-social` and `unlink-account`. Password policy (8 to 128 characters) and hashing stay in Better Auth.
- **Changing the password ends the other portal sessions and keeps this browser signed in** (`revokeOtherSessions: true`; the browser receives the new session). AI app authorizations are separate grants and are not affected. A wrong current password and a password outside the policy are shown on their fields and change nothing. An overlong current password is reported on the current-password field: no password longer than the policy was ever set.
- **Only Google can be unlinked, only while a portal password that signs in remains, and nothing removes a password.** A Better Auth `before` hook on `/unlink-account` enforces this for the browser form and the public endpoint alike. Account and the hook share one check (`hosted/src/sign-in-methods.ts`). After a restoration the password record holds a recovery marker instead of a hash: email recovery stays possible, but the marker does not count as a password. Such an account cannot unlink Google, and Account offers «Reset password» (`/recover`). Because a password can never be removed and Google can go only while a password exists, the last sign-in method cannot be removed, also by concurrent requests: the rule does not depend on timing. `allowUnlinkingAll` stays off. After unlinking, Google sign-in for that email fails with `account_not_linked` (implicit linking stays disabled); linking again goes through the explicit flow.
- **Five-minute fresh session for linking, unlinking and adding a password.** Linking and adding a password keep their existing five-minute rule; unlinking gets the same rule in the hook, stricter than Better Auth's one day. Changing the password does not need it: the current password is the proof.
- **Sign in again (E5) offers only a method the person has, and returns to the task without running it.** Adding a password (Google-only) offers «Continue with Google», which returns to `/account/add-password`. Linking Google (password only) and unlinking Google (both methods) offer email and portal password, which return to `/account` and `/account/unlink-google`. Proving the password before unlinking Google also shows the person can still sign in afterwards. The return path is one of these three fixed pages, chosen from a closed list; no return URL is accepted.
  - The task continues only for the account that asked. If another valid portal login is entered, that account ends on its own Account page. The Google return to `/account/add-password` names the asking account, and another Google account ends on its own Account page.
  - Each prompt has a GET page that Language and Theme return to: `/account/link-google`, `/account/unlink-google` and `/account/add-password`.
  - If Google is unavailable, a Google-only person is told to try again later, never to use a password they do not have.
- **Deletion presentation.** `/account/delete` is the confirmation (F8) with a required checkbox. The browser form answers with a signed-out page: «Your account has been deleted» (F9, 200) or, when cleanup is interrupted, «Your account is being deleted» (F10), which keeps status 503 and says that access is already closed. An unconfirmed browser form shows the error on the checkbox. `POST /api/portal/account/delete` keeps its explanatory 400 when unconfirmed, its 204 and its JSON 503 body. The 400 text now names the page «Account». The deletion order, tombstones, retention and cleanup in `account-deletion.ts` are unchanged.
- **A failure states only what the server knows.** D1 has no transactions. Better Auth ends the sessions, writes the new password and then creates this browser's session, as separate statements. If a failure has already ended this browser's session, the portal cannot tell whether the new password was saved. The page says so and offers Sign in and password recovery. «Nothing was changed» is shown only while this browser's session still exists.
- **Confirmation layers are modal without script.** A page passes the layer to the shell (`layer`). The shell renders the covered page `inert` (header, page and footer) and puts the layer after it with `autofocus`, so focus starts inside the layer and Tab never reaches the controls beneath it.

## Consequences

- The earlier ability to remove a password through `POST /api/auth/unlink-account` while Google remained is gone; no screen offered it. The restore test that relied on it now sets that state up directly in D1.
- New GET pages: `/account/change-password`, `/account/add-password`, `/account/unlink-google`, `/account/link-google` (the Link Google prompt), `/account/delete`. New forms: `/portal/account/change-password`, `/portal/account/unlink-google`, `/portal/account/sign-in-again`; `/portal/google` accepts `task=add-password`. All are private (`no-store`) and load no script.
- **Known limit: a sign-in already in flight during a password change.** A sign-in with the old password that has already read the old hash can finish and create its session after the change deleted the other sessions. The window is the time between Better Auth reading the hash and writing the session, a few milliseconds. Closing it would need new machinery, for example checking at session creation that the password did not change after it was read. That is a possible future improvement, not part of this decision.
- The local runtime handled concurrent requests one after another in every run, so the concurrent tests confirm the outcome but cannot force an interleaving; the guarantee comes from the rule above.
- E15 (signed out while on a settings page) belongs to [#107](https://github.com/rudeayelo/aimharder-mcp/issues/107); Account keeps its plain «Sign in required» page until then.

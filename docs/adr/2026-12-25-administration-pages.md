# ADR: administration pages, confirmation layers and outcomes

Status: accepted on 2026-12-25 for [#114](https://github.com/rudeayelo/aimharder-mcp/issues/114), under [#103](https://github.com/rudeayelo/aimharder-mcp/issues/103). It builds on the [portal shell](2026-12-25-portal-shell-assets-csp-and-preferences.md), the [admission](2026-10-18-invited-password-admission.md), [suspension](2026-10-19-hosted-participant-suspension.md) and [activity role access](2026-10-19-hosted-activity-role-access.md) decisions, which keep their rules.

## Context

Administration had three plain pages linked from `/`: invitations, participants and «Activity access by role», each saving one setting at a time and answering with a redirect. The Round 8 frames define a way in from Settings, an index on mobile, three tabs on desktop, a confirmation before revoke, suspend and reactivate, one save for the four permission switches, and a message for every outcome the server knows, including a change another administrator made first.

## Decision

- **One module, every route checks the role.** `hosted/src/administration.ts` serves `/admin`, `/admin/invitations`, `/admin/participants` and `/admin/permissions`, and their forms under `/portal/…`. Each request reads the current session and admission: no session redirects to `/sign-in`; a participant who is not an active administrator gets the 403 «No access» page; a failure reading the lists gets «This page didn't load» (500) inside the administration frame. `/admin/activity-access` redirects to `/admin/permissions`. The way in (a Settings row on mobile, the Administration link in the desktop tab bar) is rendered only for administrators; it is never the security boundary.
- **The JSON API keeps its answers.** `/api/portal/invitations` and `/api/portal/participants` share the domain functions with the pages (`issueInvitation`, `revokeInvitation`, `changeParticipantStatus`) and keep their statuses and bodies.
- **A confirmation layer is a URL, not a script.** `?revoke=<id>`, `?suspend=<id>` and `?reactivate=<id>` render the list behind an inert cover and the layer in front. The layer's main button is the form POST; Cancel is a link back to the list. Because the query sits on a registered page, the return-path rule of `pages.ts` still applies and language or theme changes return to the layer.
- **The answer says what the server knows.** A completed revoke, suspend or reactivate answers 303 to the list, where the row has moved. A change that is no longer possible answers the page with 409: «Nothing changed» when another administrator already made it, «can't be revoked» for an invitation accepted or revoked meanwhile, and the self refusal for one's own access. An invitation send answers 201, 400, 409 or 503 with the same outcome the API gives, keeps the typed address on failure, and says the invitation was revoked when delivery failed. Statuses mirror the API so a client and a person read the same truth.
- **Own row and limits.** The administrator's own participant row has no action; the server refuses it anyway. Lists read 101 rows and show 100; when there are more, the page says so («Showing the latest 100 invitations.», «Showing the first 100 participants.»).
- **Permissions save all four switches at once,** as the amendment to the role-access decision records.
- **A Loading state from one small page script.** `busy.js` marks the pressed button of a POST form `aria-busy`, shows the spinner and ignores a second press until the next page arrives; a page restored from the back-forward cache is reset. It is listed only on the three administration pages, which therefore carry `script-src 'self'`; without it the forms still work.

## Consequences

- Shared components gained small states: `actionRow` takes a second line and an optional action, `textField` a placeholder, and `administrationTabBar` renders the three tabs; the unused `table` component was removed. Settings pages pass `administrator` to the shell so the desktop tab bar shows the way in.
- The Empty frame of Invitations («No invitations yet.») cannot be reached in a working deployment: every participant, including the first administrator, is admitted through an invitation, which stays listed as Accepted.
- An administrator whose session expired is sent to `/sign-in` without a return to the page; the return after sign-in (E15) belongs to [#107](https://github.com/rudeayelo/aimharder-mcp/issues/107).
- Evidence: `hosted/tests/administration.test.ts` covers every outcome at the Worker boundary, and `hosted/tests/administration-browser.test.ts` covers keyboard order, focus, the Loading state and, when asked, screenshots of every frame. See [validation](../validation.md#administration-114-2026-12-25).

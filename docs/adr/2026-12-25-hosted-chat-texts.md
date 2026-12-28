# ADR: hosted chat texts name the portal page that fixes a problem

Status: accepted on 2026-12-25 under [#115](https://github.com/rudeayelo/aimharder-mcp/issues/115), following the maintainer's table of situations in that issue, and revised the same day after review (round 2). Builds on the [hosted Madrid policy](2026-10-28-hosted-frontend-madrid-time-zone.md) and the [hosted activity role access decision](2026-10-19-hosted-activity-role-access.md). Deployment and real-client acceptance remain separate.

Amended, 2026-12-28, by [sign in with the AimHarder account](2026-12-28-sign-in-with-the-aimharder-account.md): a missing connection and a rejected password now lead to the sign-in page (`/sign-in`), and the default gym and the settings to Settings › Account (`/account`). The «Where the person fixes it» column below gives the earlier places. The rules are unchanged.

## Context

The hosted service and the local stdio server share one API client, and that client writes its error messages for the local server: «restart the server», «Set `AIMHARDER_DEFAULT_GYM`», «Configure `AIMHARDER_GYM_TIME_ZONES`». Those texts reached hosted answers unchanged. A hosted person who was not connected received a bare `{"status":"not-connected"}`. A role that may not publish or delete activity entries received `authentication-required` with «AimHarder denied access», although AimHarder had not been asked. Some result notices asked the person to confirm a time zone they never chose.

## Decision

- **Translate at the hosted MCP boundary, by code.** `hosted/src/chat-texts.ts` replaces the shared message of a failed hosted tool call when its code has hosted wording. A partial `get_personal_activity` result carries the shared message of the error that ended the read in `coverage.reason`; that text is matched exactly against the catalog to find its code and translated the same way, in both the structured result and its text copy. Entries and completed dates are untouched. Codes, statuses, `accessibleGymIds` and every other structured field stay as they are. The local server's texts do not change. Portal pages and the portal JSON API keep their own wording.
- **Name the page that fixes the problem, with its address from `BASE_URL`:**

  | Situation | Code or status | Where the person fixes it |
  | --- | --- | --- |
  | AimHarder not connected | status `not-connected` (a `message` is added) | Settings › AimHarder connection |
  | The sign-in to AimHarder could not be completed | `AUTHENTICATION_FAILED` | If the password changed: reconnect with the new one in Settings › AimHarder connection, which opens the reconnect dialog while the sign-in is rejected ([#190](https://github.com/rudeayelo/aimharder-mcp/issues/190) replaced the «Update AimHarder password» page). The code also covers an unrecognized login answer, so the cause is not asserted |
  | Several gyms and no default | `DEFAULT_GYM_REQUIRED` | Settings › AimHarder connection |
  | Access to the gym could not be verified | `GYM_NOT_ACCESSIBLE` | If the default gym is no longer available: Settings › AimHarder connection. The code also covers the same gym under a changed membership |
  | Saved connection settings cannot be used | `INVALID_CONFIGURATION` | Settings › AimHarder connection |
  | Saved gym zone overrides cannot be used | `INVALID_TIME_ZONE_CONFIGURATION` | Nowhere: overrides are an operator setting |
  | AimHarder does not respond | `REQUEST_FAILED` | Nowhere: say so and suggest trying later. The same code covers failures inside the service, so the text names both. It makes no claim about retries: a read may already have been retried once after reauthentication |
  | The service cannot use the account's connection | status `unavailable` without an error (a `message` is added) | Nowhere: say that nothing was sent for this request |
  | Publishing or deleting activity entries is off for the role | `ACCESS_RESTRICTED`, status `unavailable` | Nowhere: the service does not allow it for this account |
  | The AI app's grant stopped being current while a publication ran | `ACCESS_RESTRICTED`, status `unavailable` | Nowhere: this AI app's access to the account is no longer active |
  | A deletion execution input is invalid | `INVALID_ACTIVITY_DELETION_EXECUTION_QUERY` | Nowhere: `confirmed: true` is always required, never «when enabled» |

  Every place is `/aimharder`. Since [#190](https://github.com/rudeayelo/aimharder-mcp/issues/190) the password is updated in the reconnect dialog, which `/aimharder` opens by itself while AimHarder rejects the stored sign-in; there is no separate password page or section to name.
- **A role rule is not an AimHarder answer.** The role check throws a hosted error that keeps the `ACCESS_RESTRICTED` code, so telemetry and clients that read codes are unchanged. The account object reports it with status `unavailable` instead of `authentication-required`, and with a message saying the service does not allow it for this account. The message claims nothing about what was sent, because the same check guards read-back of an action that may already have been sent. When the final dispatch guard fails, the role policy is checked again so a role change during execution reads the same way. If the role still allows the action, the grant stopped being current (for example, the AI app was revoked): that is another hosted error with the same code and status, saying the app's access is no longer active, and it also claims nothing about what was sent.
- **No zone talk in hosted answers.** With the hosted `serviceSelectedTimeZone` option on, the shared client leaves out the account-context zone notice and uses notices without zone explanations: gym-local times and dates, and `stale` notices that say the account, gym or gym settings changed, still with «No … was sent». Hosted tool descriptions no longer mention the reported or assumed zone. The `timeZone` and `timeZoneStatus` fields stay in every result.
- **A possibly sent write never reads as «try again later».** When the coordinator finds a journal for a write that may have reached AimHarder and cannot open its recovery facts, or a service-side authorization check fails for a non-domain reason before read-back, the answer is `ACTION_OUTCOME_UNCERTAIN`. Domain refusals (the role and grant errors above, invalid references) pass through unchanged. A failure to release the account-operation lease no longer replaces a completed result; the lease row is left behind as it was before.
- **Deletion confirmation is unconditional in hosted texts.** The shared uncertain-deletion notice and the deletion input error say «when enabled»; the hosted service always requires a new exact preview and a separate confirmation, so the hosted boundary replaces both.
- **Messages that carry no local advice stay as written**, including `SESSION_EXPIRED`, `ACCESS_RESTRICTED` from AimHarder, `ACTION_OUTCOME_UNCERTAIN`, `WRITE_CONFIRMATION_REQUIRED` and the input errors addressed to the model.

## Consequences

A chat client can show a hosted error verbatim: it tells what happened and where to fix it, never a local remedy. Exact previews, the confirmation switches, mandatory confirmation for cancellations, late credit loss and deletion, single-use execution, honest uncertain outcomes, coverage notes and «occupancy is not eligibility» are unchanged.

Code that reads statuses sees `unavailable` instead of `authentication-required` for a role denial. Nothing in the service or its tests relied on the old status.

Tests check meaning through the real SDK: the code, the page address, the named portal step and the absence of local advice or zone talk. A table test covers every code of the shared catalog, including codes the SDK journeys rarely reach. They do not freeze whole sentences.

The shared `INVALID_LATE_CANCELLATION_QUERY` and `INVALID_BOOKING_EXECUTION_QUERY` texts also say «when write confirmations are enabled». For late cancellation, and for standard cancellation, which shares the booking input error, that is false in both servers, since cancellation confirmation is always required; it is left for a separate change.

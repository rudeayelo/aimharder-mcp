# ADR: hosted chat texts name the portal page that fixes a problem

Status: accepted on 2026-12-25 under [#115](https://github.com/rudeayelo/aimharder-mcp/issues/115), following the maintainer's table of situations in that issue. Builds on the [hosted Madrid policy](2026-10-28-hosted-frontend-madrid-time-zone.md) and the [hosted activity role access decision](2026-10-19-hosted-activity-role-access.md). Deployment and real-client acceptance remain separate.

## Context

The hosted service and the local stdio server share one API client, and that client writes its error messages for the local server: «restart the server», «Set `AIMHARDER_DEFAULT_GYM`», «Configure `AIMHARDER_GYM_TIME_ZONES`». Those texts reached hosted answers unchanged. A hosted person who was not connected received a bare `{"status":"not-connected"}`. A role that may not publish or delete activity entries received `authentication-required` with «AimHarder denied access», although AimHarder had not been asked. Some result notices asked the person to confirm a time zone they never chose.

## Decision

- **Translate at the hosted MCP boundary, by code.** `hosted/src/chat-texts.ts` replaces the shared message of a failed hosted tool call when its code has hosted wording. Codes, statuses, `accessibleGymIds` and every other structured field stay as they are. The local server's texts do not change. Portal pages and the portal JSON API keep their own wording.
- **Name the page that fixes the problem, with its address from `BASE_URL`:**

  | Situation | Code or status | Where the person fixes it |
  | --- | --- | --- |
  | AimHarder not connected | status `not-connected` (a `message` is added) | Settings › AimHarder connection |
  | AimHarder does not accept the saved sign-in | `AUTHENTICATION_FAILED` | Settings › AimHarder connection › Update AimHarder password |
  | The default gym must be chosen again | `DEFAULT_GYM_REQUIRED`, `GYM_NOT_ACCESSIBLE` | Settings › AimHarder connection |
  | Saved connection settings cannot be used | `INVALID_CONFIGURATION` | Settings › AimHarder connection |
  | Saved gym zone overrides cannot be used | `INVALID_TIME_ZONE_CONFIGURATION` | Nowhere: overrides are an operator setting |
  | AimHarder does not respond | `REQUEST_FAILED` | Nowhere: say so and suggest trying later. The same code covers failures inside the service, so the text names both |
  | The service cannot use the account's connection | status `unavailable` without an error (a `message` is added) | Nowhere: say that nothing was sent |
  | Publishing or deleting activity entries is off for the role | `ACCESS_RESTRICTED`, status `unavailable` | Nowhere: the service does not allow it for this account |

  All three pages are `/aimharder` today. The password update is a section of that page until the approved design gives it its own address.
- **A role rule is not an AimHarder answer.** The role check throws a hosted error that keeps the `ACCESS_RESTRICTED` code, so telemetry and clients that read codes are unchanged. The account object reports it with status `unavailable` instead of `authentication-required`, and with a message saying the service does not allow it for this account. The message claims nothing about what was sent, because the same check guards read-back of an action that may already have been sent. When the final dispatch guard fails, the role policy is checked again so a role change during execution reads the same way.
- **No zone talk in hosted answers.** With the hosted `serviceSelectedTimeZone` option on, the shared client leaves out the account-context zone notice and uses notices without zone explanations: gym-local times and dates, and `stale` notices that say the account, gym or gym settings changed, still with «No … was sent». Hosted tool descriptions no longer mention the reported or assumed zone. The `timeZone` and `timeZoneStatus` fields stay in every result.
- **Messages that carry no local advice stay as written**, including `SESSION_EXPIRED`, `ACCESS_RESTRICTED` from AimHarder, `ACTION_OUTCOME_UNCERTAIN`, `WRITE_CONFIRMATION_REQUIRED` and the input errors addressed to the model.

## Consequences

A chat client can show a hosted error verbatim: it tells what happened and where to fix it, never a local remedy. Exact previews, the confirmation switches, mandatory confirmation for cancellations, late credit loss and deletion, single-use execution, honest uncertain outcomes, coverage notes and «occupancy is not eligibility» are unchanged.

Code that reads statuses sees `unavailable` instead of `authentication-required` for a role denial. Nothing in the service or its tests relied on the old status.

Tests check meaning through the real SDK: the code, the page address and the absence of local advice or zone talk. They do not freeze whole sentences.

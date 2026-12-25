# ADR: a sign-in AimHarder did not judge is not remembered

Status: accepted on 2026-12-25 for [#183](https://github.com/rudeayelo/aimharder-mcp/issues/183), under [#103](https://github.com/rudeayelo/aimharder-mcp/issues/103). It amends the latch in [account discovery, local runtime and bounded sessions](2026-09-21-account-discovery-and-local-runtime.md) and applies [credentials and read-only operations](2026-09-21-credential-security-and-read-only-access.md).

## Context

The API client remembered every failed sign-in until it was rebuilt (`#authenticationFailure` in `src/client.ts`). One AimHarder outage at sign-in therefore stopped the local server until a restart, and a hosted account until its AimHarder password was saved again or its account object restarted: no request reached AimHarder after it recovered. The latch exists so that repeated tool calls never resubmit credentials AimHarder rejected; an outage is not a rejection.

## Decision

- **Only a sign-in AimHarder never judged is forgotten:** the login request got no answer (a network failure, or the 15-second timeout before any status arrived) or an HTTP 5xx. The client answers `REQUEST_FAILED`, as before, and the next request a person makes signs in again, once.
- **Everything else stays remembered until the client is rebuilt**, as the credential-security ADR requires: a rejection (HTTP 401, `authOK: false`, a missing `amhrdrauth` cookie), `ACCESS_RESTRICTED` (HTTP 403 and 429), an answer that is not understood (an unreadable or oversized body, including a body cut off by the timeout after a status arrived, a login body of another shape, 2FA or another challenge), and any other HTTP status, redirects included.
- **Codes in doubt stay remembered.** HTTP 429 may be a passing rate limit and an HTTP 400, 404, 408 or 3xx may not be about the credentials, but the ADR stops on restrictions and on answers that are not understood, and repeating a sign-in that might lock the account is worse than one more manual step.
- **No automatic retry, timer or backoff.** Within one request, the existing limit stays: at most one sign-in after a session expiry. Requests stay serialized per account, so concurrent calls after an outage do not send parallel sign-ins.
- **The hosted portal is unchanged.** Its remembered rejection (`signInRejected` in `hosted/src/account-connection.ts`) is set only by `AUTHENTICATION_FAILED`, which an outage never produces.

## Consequences

- After an outage, the next query from a chat, an MCP tool call or a portal page works without touching Settings or restarting the server.
- Each request made during an outage sends one login request. A person or an AI app that keeps asking while AimHarder is down sends one sign-in per request, never more.
- Where the 5xx comes from is not verified: AimHarder could, in principle, answer a 5xx after judging credentials. No such answer has been observed; if one is, it moves to the remembered side. In the same way, a connection that drops after AimHarder received the request may hide a judgement the client never saw; the next request then sends one more sign-in.
- Evidence: `tests/context.test.ts` (local MCP server) and `hosted/tests/account-connection.test.ts` (Worker, after a restart). See [validation](../validation.md#a-temporary-sign-in-failure-is-not-remembered-183-2026-12-25).

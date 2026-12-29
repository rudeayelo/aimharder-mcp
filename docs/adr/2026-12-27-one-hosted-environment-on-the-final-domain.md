# ADR: one hosted environment, on the final domain

Status: accepted on 2026-12-27 by the maintainer. It replaces the separate test and production environments that earlier records assumed: in part the [isolated Cloudflare test environment](2026-10-18-isolated-cloudflare-test-environment.md), the [runtime candidate](2026-10-16-proposed-cloudflare-hosted-runtime.md), the [scoped pilot acceptance](2026-10-28-scoped-hosted-pilot-acceptance.md), the [telemetry activation](2026-10-28-best-effort-hosted-telemetry-delivery.md#owner-authorized-sustained-test-activation-2026-10-30) and the consequences of the [product name decision](2026-12-27-product-name-aimdeeper.md). The deployed service has been in this state since the [host switch](../hosted-test-environment.md#host-switch-to-aimdeepercom-2026-12-27) of the same day.

Amendment, 2026-12-28 ([#203](https://github.com/rudeayelo/aimharder-mcp/issues/203)): the service no longer uses Google, so it needs no Google entries. The external services it depends on are AimHarder, Resend and the AI apps ([decision](2026-12-28-sign-in-with-the-aimharder-account.md)).

Amendment, 2026-12-29 ([#211](https://github.com/rudeayelo/aimharder-mcp/issues/211)): of the points pending below, backups, error alerts and the operating cost are settled by [operating the hosted service](2026-12-29-hosted-operations.md). That decision also keeps a single environment, without gradual deployments, and makes migrations only add, so that a rollback never depends on the database. Releases and restores follow the [operations guide](../hosted-operations.md).

## Context

When this was decided, the hosted service ran in one environment, created as an isolated test on a `pilot-test` subdomain. The plan was to move it to the same subdomain of `aimdeeper.com` and to set up production separately on the root domain later.

The host is part of what people configure. The OAuth issuer and the MCP resource contain it, and sign-in cookies belong to it. Moving from a subdomain to the root at launch would make everybody who uses the first version sign in again and reconnect every AI app.

## Decision

- The existing environment becomes the definitive one, at `https://aimdeeper.com`: the same Worker, databases and accounts. There is no `pilot-test` subdomain on the new domain.
- There is no separate test environment for now. One can be created later, on its own host with its own Worker and databases, without anybody reconnecting.
- The Worker and the database keep the names `aimharder-mcp-pilot-test` and `aimharder-mcp-pilot-test-auth`. They identify stored data and are never shown to users.
- Telemetry from this environment is labeled `production`.
- The previous host stays attached as the rollback until the maintainer has verified the new host. Done on 2026-12-27: it was retired after the maintainer's approval.
- The move does not open invitations. Still pending before that: the privacy page, the support mailbox, backups, error alerts, the operating cost and the full walkthrough. Since 2026-12-29 the [support mailbox](2026-12-29-support-mail-through-cloudflare-and-google.md) works.

## Consequences

- The final launch changes nothing for people who already use the service: same host, account and connections. The host switch was the one time they had to reconnect.
- **Provider changes can no longer be tried before they reach users.** A change that touches Google sign-in, real email or ChatGPT meets the real provider for the first time in the environment people use. What is left is the local checks, which replace the providers with synthetic answers, and rolling back to the previous Worker version. That does not reach back past the host switch, because the earlier version carries the retired origin and a revoked mail key.
- A rollback restores the code, settings and secrets of a version. It does not undo a database migration, a provider setting, an email already sent or a client registration. Those changes need their own way back before they are applied.
- A mistake in a deploy reaches real accounts and real encrypted AimHarder connections. Deployments still need the maintainer's request.
- Adding a separate environment later is real work: it needs its own host, databases, secrets, Google entries, sending domain and client registrations. It is worth creating when a provider change is too risky to try on users.
- The root domain serves the portal. A landing page ([#139](https://github.com/rudeayelo/aimharder-mcp/issues/139)) has to share that host with it.

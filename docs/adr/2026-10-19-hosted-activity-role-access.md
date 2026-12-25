# ADR: hosted activity role access

Status: accepted on 2026-10-19 for [#79](https://github.com/rudeayelo/aimharder-mcp/issues/79) and [#80](https://github.com/rudeayelo/aimharder-mcp/issues/80). Amended 2026-12-25 by the [hosted chat texts decision](2026-12-25-hosted-chat-texts.md): a role denial keeps the `ACCESS_RESTRICTED` code but is reported with status `unavailable` and says the service does not allow the action for this account, not that AimHarder denied access.

## Context

The accepted hosted design allows only activity publication and deletion switches by role. Tool discovery can be cached and a prepared action can outlive a policy change, so discovery and preparation checks alone cannot authorize a later sporting write.

## Decision

Store exactly two role policies, `admin` and `user`, with independent publication and deletion bits. Initially both are enabled for administrators and disabled for users. There are no individual exceptions and no switches for queries or booking actions. An authenticated active verified service administrator can edit a role's activity access in the portal; enforce the same current durable policy before and after preparation, at execution and the final pre-dispatch guard. Cached tool discovery or an existing reference grants no exception. A setting change after dispatch cannot undo an admitted upstream request; any possibly sent action still uses read-only reconciliation and never retries the write.

The final dispatch guard joins the current role policy with admission, exact client grant/generation and connection revision in one authoritative D1 snapshot. Sequential awaited permission and grant queries would leave a stale-check window, reproduced by the public synthetic regression.

## Consequences

Migration `0007-activity-role-policy.sql` is required before activation. The policy contains no sporting data. Role controls do not replace exact account-holder confirmation, original-account read-back or the existing activity source, score, load, audience and provenance limits. Synthetic portal/MCP evidence and provider activation are separate.

The [publication runbook](../hosted-activity-publication.md) records implementation and limits. Per-user overrides and authorization inferred from tool visibility were rejected because they contradict the settled role-only policy or allow cached access to bypass it.

The post-preparation check prevents a role disabled during source reads from receiving a usable preview/reference. The coordinator selects activity-specific invalid-reference errors for activity actions while retaining booking terminology for reservations.

The independent deletion controls and own-entry execution/recovery are documented in the [deletion guide](../hosted-activity-deletion.md).

## Amendment (2026-12-25, [#114](https://github.com/rudeayelo/aimharder-mcp/issues/114))

The portal no longer saves one role and capability at a time. **Administration › Permissions** (`/admin/permissions`; `/admin/activity-access` redirects there) shows the four bits, publication and deletion for `user` and `admin`, and one Save writes all four in one D1 batch, which is one transaction: either every bit is stored or none is. The form declares its four switch names in a hidden field, so a missing switch is told apart from one that is off; a missing, repeated or unknown field rejects the whole form (HTTP 400) and stores nothing. Each statement of that batch also checks that the caller is still an active verified administrator, so a suspension that commits after the page's role check saves nothing (the page answers 403). After saving, the page shows the values that write committed (`RETURNING`), not a later read another save could change. When the write fails, the page says nothing was saved (HTTP 503) and keeps the submitted switches, so they can be saved again. The policy model, the enforcement points and the defaults above are unchanged.

# ADR: Support mail through Cloudflare and Google

Status: accepted on 2026-12-29 by the maintainer (Zirkular AIMH-8), [#116](https://github.com/rudeayelo/aimharder-mcp/issues/116). Supersedes the Resend Inboxes support channel in the [Resend delivery decision](2026-10-18-resend-transactional-delivery.md). Sending invitations through Resend is unchanged.

## Context

`support@aimdeeper.com` appears in the portal, the emails and the Privacy page, and the domain could not receive mail. Resend Inboxes, the channel accepted before, keeps the messages at the provider, counts received mail against the same 100-a-day quota as invitations and was not found to announce a new message by email. The maintainer already reads mail forwarded by Cloudflare for another project and asked to receive support mail in a mailbox of his own.

## Decision

- Cloudflare Email Routing forwards `support@aimdeeper.com` to the maintainer's Google Workspace mailbox. The maintainer answers it.
- Replies are sent from that mailbox as `support@aimdeeper.com` through Resend's SMTP server, with a key of their own that is not the service's key.
- Nothing is built in the service: no inbox, webhook, agent or notification.

[Operating the support address](../hosted-test-environment.md#support-mail) records the settings and recovery.

## Consequences

- A new message arrives as ordinary mail. No plan change or purchase was needed.
- Receiving uses no Resend quota. Each reply counts against the 100 messages a day and 3,000 a month shared with invitations.
- Support correspondence is kept in the Google mailbox, as the Privacy page says.
- One person answers. There is no second reader.
- The setup lives in three dashboards (Cloudflare, Resend and Google) and none of it is in the repository. The project's Cloudflare token cannot read Email Routing.
- Possible later improvement: `aimdeeper.com` has no DMARC record.

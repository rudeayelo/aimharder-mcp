# ADR: self-service onboarding after invitation

Status: accepted product requirement on 2026-10-28. The client configuration is supplied by [one shared client per AI app](2026-12-25-one-shared-client-per-ai-app.md) (2026-12-25), verified locally; actual client journeys with it are pending. Amends the operator-registration workflow in the [hosted authorization decision](2026-10-18-hosted-mcp-client-authorization.md). Historical (2026-10-28): when this was accepted, a participant still got an operator-supplied client ID and no authentication or registration change had been made; the [shared-client decision](2026-12-25-one-shared-client-per-ai-app.md) replaces that.

Amended, 2026-12-28: accepting the invitation is [signing in with AimHarder](2026-12-28-sign-in-with-the-aimharder-account.md), so there is no separate step to connect the account.

## Context

The existing remote setup asks participants to obtain a public OAuth client ID and exact registered callback from an operator. The owner requires a very clear, concise, client-specific onboarding flow that participants can complete independently once invited. Preserving operator intervention as a normal setup step would fail that product requirement.

## Decision

Keep invitation-only admission. After accepting an invitation, participants must be able to connect their own AimHarder account, configure a supported AI client, complete consent and try a useful query without an administrator preparing an individual registration or sending configuration during their setup.

The service must supply any required public client configuration through a self-service path or suitable preconfiguration. Client-specific guides must describe only the steps relevant to that client. The owner subsequently accepted copying required configuration between the portal and client, including an exact callback when needed, while retaining independent disconnection for each installation. The [shared-client decision](2026-12-25-one-shared-client-per-ai-app.md) narrows that to each person and app: two installations of the same app for one person are disconnected together. An **Other clients** guide is accepted with concrete compatibility requirements; it does not establish support for arbitrary clients.

Choose and verify the registration mechanism separately. This product requirement does not select open DCR, CIMD or an unrestricted client-creation endpoint. Preserve exact callback validation, maintained OAuth/PKCE, explicit consent, participant isolation and independent client revocation. The existing registration policy remains the runtime baseline until a replacement is implemented and verified.

## Consequences

Implementation status, 2026-12-25 ([#109](https://github.com/rudeayelo/aimharder-mcp/issues/109), [#110](https://github.com/rudeayelo/aimharder-mcp/issues/110)): the portal has the app chooser and the ChatGPT and Hermes guides, with every step except how a person gets the client ID. That step then still said to ask support (historical; see the next entry).

Implementation status, 2026-12-25 ([#185](https://github.com/rudeayelo/aimharder-mcp/issues/185)): the maintainer chose [one shared client per AI app](2026-12-25-one-shared-client-per-ai-app.md). Both guides carry the app's client ID, ready to copy, and no step asks support. The operator registers the two clients once per environment, not once per person; independent disconnection is per person and app, and two installations of the same app for one person are revoked together.

Implementation status, 2026-12-25 ([#112](https://github.com/rudeayelo/aimharder-mcp/issues/112)): first setup joins these pages into one journey after sign-in (connect AimHarder, the default gym with several gyms, choose and set up the app, a celebration after the first authorization), decided from stored state; see [first setup and the Settings index](2026-12-25-first-setup-and-settings-index.md).

This is more than a copy change: current operator preparation cannot satisfy the accepted journey. The design and subsequent engineering work must resolve configuration delivery and registration, including the callback behavior of each supported client. A public client ID is configuration, not an account password or OAuth token. Keep passwords, tokens and live authorization URLs out of copied installation examples.

Test an invited participant's complete journey without operator intervention before claiming self-service support. Retain existing client-specific compatibility and deployment limits. This decision authorizes recording the requirement; it is not evidence of a working implementation or a production launch.

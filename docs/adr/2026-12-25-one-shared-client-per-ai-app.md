# ADR: one shared OAuth client per AI app

Status: accepted on 2026-12-25 by the maintainer for [#185](https://github.com/rudeayelo/aimharder-mcp/issues/185), amended on 2026-12-27 by the project manager ([the IDs change once](#amendment-the-ids-change-once-with-the-aimdeeper-host-switch-2026-12-27)), under [#103](https://github.com/rudeayelo/aimharder-mcp/issues/103). It replaces the separate registration per installation in the [hosted MCP client authorization decision](2026-10-18-hosted-mcp-client-authorization.md) and settles how the [self-service onboarding decision](2026-10-28-self-service-invited-onboarding.md) supplies the client configuration.

## Context

The ChatGPT and Hermes guides ([#109](https://github.com/rudeayelo/aimharder-mcp/issues/109), [#110](https://github.com/rudeayelo/aimharder-mcp/issues/110)) started with «Ask support for your client ID». The operator registered a client by hand for each installation, and the person waited. Self-service onboarding requires that nobody depends on an administrator to connect after the invitation. The registration policy (no open DCR, no CIMD, no metadata fetching, exact callbacks, PKCE, explicit consent) must stay.

A public PKCE client ID is configuration, not a secret. Who gets in is decided by the invitation, the portal sign-in and the consent screen, not by knowing the ID.

## Decision

- **One client per app in each environment, with a fixed, readable ID written in the guide**: `aimdeeper-chatgpt` and `aimdeeper-hermes`. They live in `hosted/src/ai-app-clients.ts`, the same in every environment because each environment has its own database. There is no setting, table or migration for them. The IDs are deployment identifiers, not brand text: a rebrand does not rename them, because a new ID disconnects everyone who uses that app. The amendment below records the one exception.
- **Each app has one exact callback.** ChatGPT uses its stable callback `https://chatgpt.com/connector_platform_oauth_redirect`; Hermes uses `http://127.0.0.1:8765/callback`, the port its guide pins in `config.yaml`.
- **ChatGPT's stable callback depends on the server identifying itself (RFC 9207).** ChatGPT uses it only when the authorization server metadata says `authorization_response_iss_parameter_supported: true`, its `issuer` equals the protected resource metadata's `authorization_servers` entry exactly, and every authorization response carries `iss`, errors included ([OpenAI](https://developers.openai.com/plugins/build/auth#redirect-url)). The maintained provider (Better Auth OAuth provider 1.7.10) adds `iss` to every redirect it sends to a client's callback: the code, Deny's `access_denied`, and its errors such as `invalid_scope`. Errors it cannot send to a callback (an unknown client or callback) go to the portal's own page, never to the app. A test checks the three conditions through public HTTP.
- **The operator registers each client once per environment.** `pnpm --dir hosted client:prepare` writes the registration of a kind with its fixed ID and callback; it no longer takes a callback. It keeps its safety checks: offline, a new private output directory outside the checkout, no overwrite, nothing applied. The client and its resource association have fixed keys, so applying the SQL twice fails and changes nothing. The registration has no owner (`userId` is null): deleting an account cascades from that column and must never remove a client other people use.
- **Grants stay per person.** Consent, grants, revocation generations and tokens are keyed by person and client, as before. Each person sees and revokes only their own authorization; revoking it leaves everyone else's access working.

## Consequences

- The «Ask support» step is gone from both guides, in Settings and in first setup. ChatGPT's OAuth step has the client ID as a copy block after the server URL and no scopes: the scopes ChatGPT has active by default are within what the shared client grants, so the guide does not ask for them. Hermes's `config.yaml` carries the client ID and its `scope`.
- Accepted limit: two installations of the same app for the same person (two Hermes homes, two ChatGPT workspaces) appear as one app and are revoked together. This replaces the earlier rule of a separate registration for each independently revocable installation.
- Registrations made before this decision (opaque `aimharder-<kind>-<uuid>` IDs, per-connector ChatGPT callbacks) keep working until the operator disables them; the portal still recognizes their callback shapes. A person who used one connects again with the shared ID.
- The operator runbook is [hosted MCP authorization](../hosted-mcp-authorization.md#trusted-operator-client-provisioning). Both shared clients were registered in the hosted environment on 2026-12-25 under their first IDs, and ChatGPT was connected there with its shared ID. The current IDs were registered in the [host switch](../hosted-test-environment.md#host-switch-to-aimdeepercom-2026-12-27) of 2026-12-27. Each has one live connection, and Hermes made successful MCP requests with its shared ID. The result of a ChatGPT tool call with the current ID was not checked.

## Amendment: the IDs change once with the AimDeeper host switch (2026-12-27)

Decided by the project manager while delivering the [product name AimDeeper](2026-12-27-product-name-aimdeeper.md). The maintainer decided the name, not this change of IDs. The [host switch](../hosted-test-environment.md#host-switch-to-aimdeepercom-2026-12-27) was carried out with the new IDs on 2026-12-27.

- The shared client IDs change from `askharder-chatgpt` and `askharder-hermes` to `aimdeeper-chatgpt` and `aimdeeper-hermes`.
- This is a one-time exception to the rule that a rebrand does not rename them. The rule exists because a new ID disconnects everyone who uses the app. Here the host switch already does that: the issuer, the MCP resource and the grant claim change, so every earlier connection has to be authorized again whatever its client ID is. Only the maintainer uses the service (corrected later that day: another person has an active account and also has to reconnect once), and participants would otherwise see the previous product's name in the guides.
- From now on the rule stands: a later rebrand does not rename the IDs.
- The operator registered both clients again with `client:prepare` during the switch. The new rows have their own keys, so the earlier registrations are not overwritten; they stay in the database and no longer give access on the new host.

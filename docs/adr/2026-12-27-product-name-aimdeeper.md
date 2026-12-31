# ADR: the product name is AimDeeper

Status: accepted on 2026-12-27 by the maintainer (Zirkular AIMH-11). Supersedes the product name, domain and support address in [the provisional name and domain decision](2026-11-24-provisional-product-name-and-domain.md). The repository, the design file and, since the same day, the deployed service use the name (see [Where it applies](#where-it-applies)). Amended the same day: [one hosted environment, on the final domain](2026-12-27-one-hosted-environment-on-the-final-domain.md) replaces the separate production environment this record assumed.

## Context

AskHarder was chosen as a provisional name. Production is set up directly on the final domain, and a later domain change makes every participant reconnect their AI apps, so the maintainer settled the name before that work, after consulting the people he plans to invite. The options were AimDeeper, AimSmarts, AimSavvy and keeping AskHarder. (Later the same day the separate production was dropped; see the status.)

## Decision

- The product name is **AimDeeper** in everything a user sees.
- The product domain is `aimdeeper.com` and the support address `support@aimdeeper.com`. The maintainer registered the domain with Cloudflare on 2026-12-27 (confirmed in the registry's RDAP record). The hosted service and its sending domain have run on it since the [host switch](../hosted-test-environment.md#host-switch-to-aimdeepercom-2026-12-27) of the same day; the support address receives no mail yet.
- `aimharder-mcp` stays as the npm package name and the repository name.
- The rest of the earlier decision stands: the brand is defined once (design variables and `hosted/src/brand.ts`), the independent-project disclosure stays visible, and the name is reopened by AimHarder's answer to the proposed agreement or by any request from them.

## Trademark check

On 2026-12-27, a TMview search (trade mark name contains) returned no results for `aimdeeper` or `aimdeep`. The same search for `aimharder` returned one registered Spanish word mark: AIMHARDER, OEPM M3505812, Nice class 45 (online social networking services). This is not a legal review and does not cover similar names. The maintainer's acceptance of the risk of a name close to AimHarder's still applies: AimDeeper shares the word "Aim".

A United States IT consultancy trades as Aimdeep (`aimdeep.com`), one letter away.

## Consequences

- The hosted environment, its OAuth client registrations, the sending domain and the support mailbox are set up on `aimdeeper.com`.
- The rename covers the brand module, the design file and logo wordmark, the email logo images, the Google OAuth application name, the Resend sending domain and the host. The issuer, MCP resource identifier and grant claim change with the host, so existing connections must be authorized again. The two shared client IDs change in the same switch. That was decided by the project manager while delivering the rename, not by the maintainer, and the switch was carried out with it; it is a [one-time exception](2026-12-25-one-shared-client-per-ai-app.md#amendment-the-ids-change-once-with-the-aimdeeper-host-switch-2026-12-27).

## Where it applies

In the repository and the design file:

- `hosted/src/brand.ts` holds the name, slug `aimdeeper`, wordmark, domain and support address. The pages, emails, consent, guides and MCP server description read them from there. The four email logo images are exported from Figma with the new wordmark.
- The grant claim is `https://aimdeeper.com/mcp-grant`, the shared clients are `aimdeeper-chatgpt` and `aimdeeper-hermes`, and the Worker template and the smoke script name `https://aimdeeper.com`.
- The Brand variables in Figma, and the texts in its current pages, use the new name. The brand colors, typeface and symbol are unchanged.
- `hosted/tests/brand.test.ts` treats the previous name and domain as retired. It fails if either appears outside its explicit list of historical records. The list includes the record of the host switch, which names the old hosts.

In the deployed service, since the [host switch](../hosted-test-environment.md#host-switch-to-aimdeepercom-2026-12-27) of 2026-12-27: the host, the sending domain, the Google redirect and the two shared clients. The application name on Google's own screen was not observed by an agent.

Pending:

- The support mailbox ([#116](https://github.com/rudeayelo/aimharder-mcp/issues/116)), [activated on 2026-12-29](2026-12-29-support-mail-through-cloudflare-and-google.md).

`aimharder-mcp` also stays as the name of the Worker (`aimharder-mcp-pilot-test`) and its databases, because they identify stored data and are never shown to users.

# ADR: the product name is AimDeeper

Status: accepted on 2026-12-27 by the maintainer (Zirkular AIMH-11). Supersedes the product name, domain and support address in [the provisional name and domain decision](2026-11-24-provisional-product-name-and-domain.md). The code, design file and deployed test environment still use AskHarder until the rename is delivered.

## Context

AskHarder was chosen as a provisional name. Production is set up directly on the final domain, and a later domain change makes every participant reconnect their AI apps, so the maintainer settled the name before that work, after consulting the people he plans to invite. The options were AimDeeper, AimSmarts, AimSavvy and keeping AskHarder.

## Decision

- The product name is **AimDeeper** in everything a user sees.
- The product domain is `aimdeeper.com` and the support address `support@aimdeeper.com`. The maintainer registered the domain with Cloudflare on 2026-12-27 (confirmed in the registry's RDAP record). No DNS, mail or runtime configuration exists for the product on it yet.
- `aimharder-mcp` stays as the npm package name and the repository name.
- The rest of the earlier decision stands: the brand is defined once (design variables and `hosted/src/brand.ts`), the independent-project disclosure stays visible, and the name is reopened by AimHarder's answer to the proposed agreement or by any request from them.

## Trademark check

On 2026-12-27, a TMview search (trade mark name contains) returned no results for `aimdeeper` or `aimdeep`. The same search for `aimharder` returned one registered Spanish word mark: AIMHARDER, OEPM M3505812, Nice class 45 (online social networking services). This is not a legal review and does not cover similar names. The maintainer's acceptance of the risk of a name close to AimHarder's still applies: AimDeeper shares the word "Aim".

A United States IT consultancy trades as Aimdeep (`aimdeep.com`), one letter away.

## Consequences

- Production, its OAuth client registrations, the sending domain and the support mailbox are set up on `aimdeeper.com`.
- The rename covers the brand module, the design file and logo wordmark, the email logo images, the Google OAuth application name, the Resend sending domain and the test environment host. The issuer, MCP resource identifier and grant claim change with the host, so existing connections must be authorized again.

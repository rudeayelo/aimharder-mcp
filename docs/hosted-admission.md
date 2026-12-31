# Invitations and signing in

How somebody gets into the hosted portal: the administrator invites an address, and the person accepts by signing in with their AimHarder account. Decisions: [sign in with the AimHarder account](adr/2026-12-28-sign-in-with-the-aimharder-account.md), [invitations](adr/2026-10-18-invited-password-admission.md) and [email delivery](adr/2026-10-18-resend-transactional-delivery.md).

## Invitations

The administrator opens **Administration › Invitations** (`/admin/invitations`, the desktop landing of [administration](adr/2026-12-25-administration-pages.md)), enters an address and sends an invitation. It expires in seven days. The page lists Pending and Past invitations, at most 100 of the latest, and says so when there are more; past ones read Accepted, Revoked or «Expired on». Pending invitations can be revoked after a confirmation layer (`/admin/invitations?revoke=<id>`). There is no resend. Each send says the outcome the server knows: sent (201), invalid address (400), already a participant (409), email delivery unavailable (503) or not delivered (503), in which case the page says the invitation was revoked only when that request revoked it, and «Delivery not confirmed» with its current status when it was accepted or revoked meanwhile. A provider answer that cannot be read counts as not delivered. The typed address stays in the field on every failure, and a sent invitation stays reported even if the list under it then fails to load. A revoke that another administrator already made, or an invitation accepted meanwhile, answers «can't be revoked» (409); one that no longer exists says so. Invitations accepted by ordinary participants grant `user`. There is no diagnostics, credential-viewing, sporting-data or impersonation panel.

The invited address is only where the invitation goes. It does not have to be the AimHarder email, and it stays the address the administrator sees. Whoever holds the link can use it, once.

The emailed link opens `/accept-invitation`, which shows the sign-in form. Signing in there creates the account. An invitation somebody could not use (wrong password, AimHarder down, no usable gym, too many attempts) is not consumed. An expired invitation has its own page (410), and an accepted, withdrawn or unknown one shares another (410), so a link's history is not revealed.

## Signing in

`/sign-in` and the invitation ask for the AimHarder email and password and send them to AimHarder over HTTPS. Only AimHarder's answer signs anybody in; the saved password is never compared in its place. The portal opens a session that Better Auth keeps, and saves the credentials in the [encrypted connection](hosted-aimharder-connection.md). A person who changed the password in AimHarder signs in with the new one and it replaces the saved one, their other portal sessions end, and their AI apps work again without a new authorization. The old password is refused.

AimHarder's numeric account ID says who the person is. The [decision](adr/2026-12-28-sign-in-with-the-aimharder-account.md) has the table of who gets in with and without an invitation.

| Answer | Status | Meaning |
| --- | --- | --- |
| «We couldn’t sign you in» | 401 | AimHarder rejected the details; or nobody here uses that email and there is no valid invitation, and AimHarder was not asked; or the account is suspended or deleted; or the invitation's address belongs to another participant. One text for all, so it does not say who takes part |
| «Too many attempts» | 429 | 5 failed attempts for the email or 20 from the IP address in 15 minutes. AimHarder is not asked |
| «AimHarder is limiting access» | 503 | AimHarder answered 403 or 429 |
| «AimHarder is not responding» | 503 | No answer, or a 5xx |
| «No gym we can use» | 403 | A new person whose AimHarder account has no active membership this service supports |
| «Something went wrong» | 503 | An answer we do not understand; a failure in the service after AimHarder accepted the details; a newer password saved while this sign-in waited; or a missing or short `IDENTITY_KEY`. Except for the last one, signing in again works |

The email stays in the field after a failure and the password never does. Only «We couldn’t sign you in» counts as a failed attempt. A successful sign-in clears the email's count.

**Reset your password on AimHarder** opens AimHarder's own recovery page (`https://login.aimharder.com/forgot`). This service cannot change or recover that password.

When something finds out that AimHarder rejects the saved password, `/` shows the sign-in form with the saved email, «AimHarder didn’t accept your saved password» and **Not now**, which leads to Settings. Nothing sends the rejected password again.

## Local checks and anonymous preview

Install root and `hosted/` dependencies as described in [hosted setup](../hosted/README.md), then run from `hosted/`:

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm preview
```

The preview starts the production entry at `http://127.0.0.1:8787` with disposable D1, a fresh random secret, no identity, no mail sender and a deny-all external network boundary. It cannot contact AimHarder or the email provider, so nobody can sign in there. Stop it to discard its state. Set `PREVIEW_PORT` if needed. For a shared review, preserve existing Tailscale routes, proxy a free Tailscale Serve path/port to this loopback port, and set `PREVIEW_BASE_URL` to the corresponding HTTPS origin before starting. Share the Tailscale URL rather than a local-only link. This is a local anonymous review, not permission to deploy Cloudflare or enable a sender.

## Required runtime and sender setup

Supply `AUTH_DB`, a platform-secret `AUTH_SECRET`, a fixed HTTPS-origin `BASE_URL`, and the [account object and vault keys](hosted-aimharder-connection.md#runtime-setup). Apply every file of `hosted/migrations/` in order to the intended database, only after environment authorization. Signing in also needs `IDENTITY_KEY`, a platform secret of at least 32 characters that keys the digests that tell people apart. Generate it with a cryptographically secure source and keep a copy next to the vault keys, because the offline command needs it. After changing it, run `identity:prepare` again as the [rollout](hosted-test-environment.md#rollout-of-the-aimharder-sign-in) describes.

Selected delivery method: Resend's maintained [send-email HTTP API](https://resend.com/docs/api-reference/emails/send-email). Supply `RESEND_API_KEY` as a platform secret and `MAIL_FROM` as the verified sending address. Restrict the key to sending from the selected domain when supported by the existing account. The production code has one fixed `https://api.resend.com/emails` destination and no native-mail or console fallback. Missing, blank or partial configuration makes sending an invitation answer that email is unavailable; signing in needs no email. There is no public mail-inspection route.

Each send uses one HTTPS POST with bearer authentication, JSON recipient array, and an HTML and a plain-text part ([branded HTML emails](adr/2026-12-25-branded-html-emails.md)): English or Spanish, in the portal language of the administrator who sends it. Requests are limited to 16 KiB and ten seconds; redirects are rejected. A successful response must contain a nonempty bounded message ID within a 4 KiB JSON acknowledgement. Error bodies are discarded; provider messages, links, credentials and recipient details are neither logged nor exposed. Acknowledgement establishes provider acceptance, not mailbox receipt. Sends are not retried automatically, including after ambiguous transport failure. A failed invitation is revoked.

1. Use the existing owner-supplied Resend credential through 1Password in a trusted operator process. Inspect account/domain eligibility and existing DNS without changing a plan or purchasing capacity.
2. Verify the `aimdeeper.com` sending domain using only exact provider-returned DNS records. Preserve existing unrelated DNS and root receiving-mail records. Disable click/open tracking so authentication capabilities are not rewritten or tracked; request enforced TLS where available. Record actual settings read-back and verification separately from requested changes.
3. After verification, inject the restricted `RESEND_API_KEY` platform secret and verified `MAIL_FROM` (`noreply@aimdeeper.com`) into the Worker of the hosted environment. Do not place secrets, raw links, cookies or real participant data in source, terminal output, tracker comments or logs.
4. Prepare/apply the one-time owner bootstrap below and deliver its private invitation through a trusted operator context. There is no public admin signup.
5. Record the invitation's actual receipt in the approved mailbox and the sign-in that accepts it. Distinguish request, provider acknowledgement, mailbox receipt and completed sign-in. Leave unobserved stages pending.

Current [Resend Free pricing](https://resend.com/pricing), checked 2026-10-18, lists 3,000 messages/month, 100/day, three domains and 30-day data retention. The pilot planning allowance is at most 200/month, but full-pilot account capacity, shared usage, retention/deletion controls, future delivered volume and bill remain unverified. No paid fallback or upgrade is authorized.

## Configured Resend stage (2026-10-18)

Historical: this and the next section record the service as it was then, with portal passwords, verification and recovery emails.

Retired host note (2026-11-25): `ahmcp.link` in this and the following dated records is the retired host, kept as it was observed or decided at the time. The service moves to `askharder.com`, with the isolated test environment at `pilot-test.askharder.com`, in [#142](https://github.com/rudeayelo/aimharder-mcp/issues/142). There is no redirect, and the old hosts are removed once the switch is verified. The switch of the sending domain is [planned in #142](https://github.com/rudeayelo/aimharder-mcp/issues/142#issuecomment-7167397367). Superseded, 2026-12-27: that switch was deployed, and the product is now AimDeeper on `aimdeeper.com` ([decision](adr/2026-12-27-product-name-aimdeeper.md)).

The authorized operator created the `ahmcp.link` sending domain in Resend's `eu-west-1` region and installed exactly four provider-returned Cloudflare DNS records: a DKIM TXT at `resend._domainkey`, SPF/mail-from MX and TXT at `send`, and a CNAME at `rsend`. Public DNS matched the returned records. Fresh Resend reads reported the domain and all four records verified, with open and click tracking disabled. Enforced TLS was accepted by the provider update API, but subsequent domain reads omit the field, so its persisted read-back is unconfirmed. No root receiving MX or unrelated records were changed.

The reviewed production bundle was deployed to the dedicated Worker on the unchanged Workers Free plan. Fresh settings read-back confirmed exactly the existing database/auth/base-origin bindings plus `MAIL_FROM` and a secret-text `RESEND_API_KEY`; the existing `AUTH_SECRET` was preserved. Private temporary upload-secret files were removed. All eleven configured-mail anonymous checks passed at the actual HTTPS origin, with no enrollment/recovery probes or additional mail sends.

One private singleton-owner bootstrap insert was applied to the dedicated D1. Its invitation send returned HTTP 200 with a message acknowledgement; a later outgoing-message read reported `last_event: delivered`. This provider event alone did not confirm mailbox receipt or create an administrator. The owner subsequently reported receiving both invitation and verification messages and successfully completing verification/password login. A separate provider metadata read reported verification delivery as `delivered`. These mailbox and login outcomes are owner-reported; provider metadata is independently observed. Fresh database read-back then found one identity, one verified identity and one active admitted credential administrator. Earlier counts were pre-completion snapshots. The public recovery form returned HTTP 200; provider metadata showed all three flows delivered, with message timestamps on 2026-10-18 UTC: invitation 16:03:09.047, verification 16:05:23.744 and recovery 16:06:24.100. These message metadata timestamps are not independently observed mailbox receipt times. The owner then confirmed recovery mailbox receipt and successful access recovery after being asked to reset the password and sign in again. This completes the actual mailbox/authentication criterion for #71. These functional password journeys on Workers Free do not establish CPU use, concurrent hashing, load suitability or cost. No purchase, plan change, permission expansion, real AimHarder credential or upstream action occurred. The earlier pending owner-flow checkpoints are complete.

## Read-only provider readiness (2026-10-18)

Retired host note (2026-11-25): this dated record names the retired host `ahmcp.link`, kept as it was observed. The service moves to `askharder.com` in [#142](https://github.com/rudeayelo/aimharder-mcp/issues/142), with no redirect. Superseded, 2026-12-27: that switch was deployed, and the product is now AimDeeper on `aimdeeper.com` ([decision](adr/2026-12-27-product-name-aimdeeper.md)).

After the local implementation, a separate operator check used the existing 1Password service-account environment and Cloudflare credential in memory. Only metadata and Cloudflare GET requests were used; secret values, account/zone identifiers and raw provider responses were not retained in repository evidence. The account-owned token is active, verified through the account-token endpoint. The user-token verification endpoint is inapplicable to this token type.

| Boundary | Observed result |
| --- | --- |
| Account and `ahmcp.link` zone discovery | HTTP 200; the intended account matches and the zone is active, not paused |
| Workers subdomain and script listing | HTTP 200; subdomain configured, three existing scripts, no proposed test worker |
| D1 lookup for proposed test database | HTTP 200; no matching database |
| Zone Worker routes and DNS listing | HTTP 200; no routes or DNS records in this zone |
| Account subscriptions | HTTP 403 / code 10000; plan/billing status unknown at this API-only inspection; later UI evidence below establishes Free |
| Email Sending subdomain listing | HTTP 403 / code 10000; sender configuration and effective email access remain unknown |

Successful reads do not prove creation, deployment, secret injection or DNS-write permissions. No token permission was expanded, resource created, DNS changed, email sent or billing enabled. Sender/DNS setup and real delivery still require the authorized environment and sufficient provider access. The [subscription API](https://developers.cloudflare.com/api/resources/accounts/subresources/subscriptions/methods/get/) requires Billing Read or Write; read-only visibility is sufficient for the prerequisite plan check. Email Sending access must be checked against the account's current capability rather than inferred from generic DNS access.

The concrete proposed test environment is a new Worker `aimharder-mcp-pilot-test`, a dedicated D1 database `aimharder-mcp-pilot-test-auth`, and HTTPS origin `https://pilot-test.ahmcp.link`. It would apply the two committed migrations, use a fresh platform-secret `AUTH_SECRET`, and bind only the owner-approved email sender. `noreply@ahmcp.link` is the proposed sender; the receiving owner mailbox had not yet been identified at that inspection. The user subsequently supplied it privately; it is excluded from repository evidence. Existing scripts and the root service origin would remain outside this test environment. Real upstream credentials, Google integration and MCP client onboarding belong to later tickets.

This was the reviewable proposal at the time of the read-only inspection. The user subsequently authorized creating the isolated test environment without purchases or plan changes. Its [separate runbook and evidence](hosted-test-environment.md) record the dedicated D1 and Worker deployment, actual anonymous HTTPS checks and the sender gate that remained at that stage. At that initial deployment the mail configuration stayed absent. A later authenticated dashboard inspection established Workers Free as the current plan and Email Sending as a Paid capability. No upgrade was selected; native delivery was blocked by the no-plan-change instruction. The later owner-supplied Resend choice above supersedes that sender selection. Any paid activation or broader token grant still needs its own precise owner approval. That stage required actual invitation, verification and recovery receipt because provider acceptance alone is insufficient. The configured Resend stage above records the subsequent owner confirmation of all three receipts and successful password journeys.

## Trusted owner bootstrap

There is no HTTP bootstrap endpoint. From a trusted local checkout, set `PORTAL_OWNER_EMAIL`, the fixed HTTPS `BASE_URL` and an absolute `OWNER_BOOTSTRAP_OUTPUT_DIR` outside the checkout, then run `pnpm owner:prepare` from `hosted/`. Its trusted parent directory must already exist. Use securely supplied environment configuration; do not paste real values into shared commands/logs. The command requires a fresh output directory and creates files with mode `0600` under a directory created with mode `0700`; existing output directories are rejected without writing or changing their permissions:

- `owner-bootstrap.sql`: a single atomic insert with email and invitation digest, no raw token. The unique owner-bootstrap constraint prevents multiple owner invitations or public role selection. Apply this only to the authorized database, after its migrations.
- `owner-invitation.json`: the private recipient/link/delivery artifact, expiring seven days after preparation. Deliver it via the configured sender from a trusted operator context and delete the artifact after use; never commit, display or attach it to a ticket.

Preparation has no network side effects, applies no SQL and sends no email. Re-running into existing files fails; after a lost/expired bootstrap, recovery is an offline operator task rather than a public bypass. Do not change the role/index to create another public owner. The owner becomes admin by accepting that invitation with their AimHarder account.

## Public HTTP contract

HTML forms use `/portal/*` POST routes with same-origin checks. `/` without a session is the public landing ([decision](adr/2026-12-29-public-landing-at-the-root.md)). `/faq` is public. Every page is in English and Spanish, with Light, Dark and System themes, chosen through `GET /lang/<code>` and `POST /preferences/theme` (see [portal shell, static files, page CSP, language and theme](adr/2026-12-25-portal-shell-assets-csp-and-preferences.md)). After a failed sign-in started by an AI app, the page keeps naming the app, and Language and Theme return to the same authorization request, so signing in still finishes it. The maintained authorize endpoint checks the registered client and redirect but not the request's signature; the consent page, which always asks, is what protects the person. A signed-out GET to a settings page redirects (303) to `/sign-in?next=<page>`, and back after sign-in; `/consent` redirects with the AI app's request. A portal page or form that fails in the Worker shows «Something went wrong» with its status; API, MCP, OAuth and `.well-known` routes keep their own answers. Email matching lowercases strings without alias expansion.

Better Auth's own routes for sessions and OAuth stay under `/api/auth/*`, behind the same admission check. Its sign-in, sign-up, password, verification, linking, social and profile routes answer 404.

| Route | Access / behavior |
| --- | --- |
| `GET /sign-in` | The form; with the AI app's name when one sent the person, or «You were signed out» after an ended session |
| `GET /accept-invitation?token=…` | The form for a valid invitation; 410 when it expired or cannot be used |
| `POST /portal/sign-in` | Same-origin; `email`, `password`, and `invitation` or the page to go back to. 303 when signed in, to `/`, to the page asked for or to the AI app's authorization; otherwise the same page with the result above |
| `POST /portal/sign-out` | Ends this browser's session; AI apps keep their access |
| `GET /admin/invitations` | Current active admin page; `?revoke=<id>` shows the confirmation; others get the 403 «No access» page |
| `POST /portal/invitations` | Same-origin admin form; field `email`; answers the page with the outcome above |
| `POST /portal/invitations/:id/revoke` | Same-origin admin form; 303 to the list, or 409 page when it can't be revoked |
| `GET /api/portal/invitations` | Current active admin; returns recent recipients, status and expiry, never token digests/links |
| `POST /api/portal/invitations` | Same-origin admin; JSON `{ "email": "participant@example.invalid" }`; ordinary role only; 201 after sender accepts, 503 on failure |
| `POST /api/portal/invitations/:id/revoke` | Same-origin admin; atomically revoke unused invitation; 409 if already accepted/revoked/missing |

Two requests that use the same invitation at once end in one account: the invitation, the person, the identity link and the admission are one atomic write, and the request that lost looks again and signs in to it or is refused.

[MCP authorization](hosted-mcp-authorization.md) is separate from portal admission, and so is [suspension](hosted-participants.md).

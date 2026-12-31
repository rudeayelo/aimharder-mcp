# Hosted environment

To release, go back or restore, use the [operations guide](hosted-operations.md). This file is the record of the one hosted environment ([decision](adr/2026-12-27-one-hosted-environment-on-the-final-domain.md)). It started as an isolated test environment and is now the definitive one, on `https://aimdeeper.com`. The Worker and database keep the names `aimharder-mcp-pilot-test` and `aimharder-mcp-pilot-test-auth` because they identify stored data. This file, `wrangler.test.example.jsonc` and `smoke:test-environment` keep their names too. Dated sections below are records and keep their words. Being on the final domain does not open invitations: the decision lists what is still pending.

It began as the operator setup for the local [invited portal](hosted-admission.md), [ticket #71](https://github.com/rudeayelo/aimharder-mcp/issues/71). On 2026-10-18 the user authorized creating this test environment without purchases or plan changes. This is not authorization for a production launch, billing activation, broader token permissions, a new mail provider or real AimHarder actions. The user subsequently supplied an existing Resend token for this mail gate; the [Resend decision](adr/2026-10-18-resend-transactional-delivery.md) records that additional authorization. The [test-environment decision](adr/2026-10-18-isolated-cloudflare-test-environment.md) records the boundary.

Current deployment, 2027-01-01: `main` at `84285728`, version `d1a6e3d8`, deployment `f049f269`, on `https://aimdeeper.com` ([record](#share-card-release-2027-01-01)).

Previous deployment, 2026-12-31: `main` at `261d4dfa`, version `94933719`, deployment `91c4a49c`, on `https://aimdeeper.com` ([record](#landing-and-button-style-release-2026-12-31)).

Earlier deployment, 2026-12-30: `main` at `13b54ef4`, version `84300d21`, deployment `eb93df1e`, on `https://aimdeeper.com` ([record](#class-limit-release-2026-12-30)).

Earlier deployment, 2026-12-30: `main` at `052a9661`, version `faa75ec5`, deployment `7a782de2`, on `https://aimdeeper.com` ([record](#guides-without-a-client-id-release-2026-12-30)).

Earlier deployment, 2026-12-30: `main` at `7b675399`, version `a9b4d597`, deployment `2076f80d`, on `https://aimdeeper.com` ([record](#app-names-release-2026-12-30)).

Earlier deployment, 2026-12-29: `main` at `a6150334`, version `d96c5037`, deployment `63417db8`, on `https://aimdeeper.com` ([record](#advertised-scopes-and-privacy-page-release-2026-12-29)).

Earlier deployment, 2026-12-29: `main` at `12d5df56`, version `04a2cfd1`, on `https://aimdeeper.com` ([record](#first-release-with-the-release-command-2026-12-29)).

Earlier deployment, 2026-12-28: `main` at `5c22aea5`, version `566109c3`, deployment `888a49fa`, on `https://aimdeeper.com` ([record](#result-of-the-self-registered-apps-rollout-2026-12-28)).

Earlier deployment, 2026-12-28: `main` at `24348af0`, version `aefe13db`, deployment `515876c0` ([record](#result-of-the-sign-in-rollout-2026-12-28)).

Earlier deployment, 2026-12-27: `main` at `9ed4a426`, version `24aae25c`, deployment `2057e1bd` ([record](#host-switch-to-aimdeepercom-2026-12-27)).

Previous status, 2026-11-10: [the RFT publication rollout](hosted-rft-publication-deployment.md) is verified for integrated source `47446f44701a77cabd654f0524cdf6718ef48406`, exact module hash `236e70c4d33a747b2b7fc21f0c0c1fcbf57d319ae37991a9987264e1d6ab5c30`, preserved provider configuration and fresh native read-only RFT draft/ready behavior. No sporting write was performed. npm `0.5.5` is published; exact registry verification is recorded separately in that receipt.

Previous status, 2026-11-02: [the workout interpretation rollout and 0.5.4 release](hosted-workout-interpretation-deployment.md) are verified. Integrated source `65fc4ce0f7309de04b884677551c176383564fda` is active with exact module SHA-256 `6867f75235842e460eddfc3f0c1f5dffa2dac85cacc205e147bcc0a1a2c5af8a`. All seventeen bindings/seven secrets and effective resources are preserved; only the telemetry source-release label changed. Eleven public smoke checks, unchanged authenticated context and fresh native cycling/consecutive EMOM reads pass. Application telemetry contains the new source revision. The separately published `0.5.4` registry artifact passed clean-install authenticated read-only checks. No sporting write occurred; broader client, source-format and coverage limits remain explicit in the linked receipt.

Previous confirmation-switch checkpoint, 2026-10-30: [the booking/workout confirmation-switch rollout](hosted-confirmation-switches-deployment.md) was verified from integrated source `6c85cdbf499d9775475112e356dfa6b428186743`, with exact deployed module SHA-256 `5e7bd5edb72cf9b7f80fd6b897a4ebc835e6e338625f45bea32a37ecc2d7a0dc`. All seventeen bindings/seven secrets, databases/SQLite namespace, domain, cron and existing sustained telemetry were preserved; only its source-release label changed. Eleven public smoke checks passed, and a fresh authenticated Pilot context reported both confirmation preferences enabled while preserving its previous context. No sporting write or npm publication occurred in that rollout. Actual participant switch-save and ChatGPT/Hermes prompting acceptance remain separate.

Previous telemetry checkpoint, 2026-10-30: reviewed source `803c27e9bcd8123694a7442c768f2b65691dbce7` remains deployed to the same isolated Worker with module SHA-256 `1e2cc09f33dd0202bbc1746761fb75ef2fe13aa50bd2997a65731aa11875103d`. The [bounded native validation](hosted-telemetry-cpu-capture.md) is complete after the separate unavailable-only repetition. The later [owner-authorized sustained activation](hosted-telemetry-sustained-activation.md) leaves `LOGNORTH_ENABLED=true` with environment `pilot-test`; all other bindings/secrets and effective resources remain preserved. There are seventeen bindings/seven secrets, the original five-minute cron, disabled persistent platform logging and no temporary observer/tail. Actual read-tool delivery and unchanged query output were verified after activation. The [temporary LogNorth patch](hosted-telemetry-compatibility-validation.md) addresses discovery storage; the independently confirmed owner-selected Paid plan is used. Sustainable cost/loaded capacity remain unverified. Main integration and npm publication do not redeploy this Worker. Earlier deployment checkpoints below remain historical.

Historical status, 2026-10-21: the full reviewed production executable **ee424cac9e946273c59d8a765fa272d743920eab**, adding bounded preparation residency to the earlier calendar/offline-refresh corrections, is active at the same isolated origin. The [code-only activation below](#bounded-residency-code-only-activation-2026-10-21) has exact module/configuration read-back and successful separate native context. Initial activation used 76686e4 and the prior refresh correction used 98da176; their historical checkpoints remain preserved. The offline-access resource policy is now deployed and independently read back; fresh Hermes consent/context and actual one-hour default-policy rotation with the original grant now pass after portal sign-out. Later participant revocation passes cached-access and maintained-refresh denial with different-subject administrator continuity, as recorded below. ChatGPT semantic renewal remains pending despite observed same-grant provider rotation. The completed cutover below supersedes the historical #71–#74 deployment stages, while preserving their separate owner mail/Google/key acceptance. Actual ChatGPT/Hermes journeys and sustainable cost remain [#84 gates](hosted-pilot-acceptance.md). The original anonymous setup table/commands describe that earlier stage; a new current installation must follow all committed application migrations plus the independent authority/bootstrap requirements in [deletion and recovery](hosted-account-deletion.md#bindings-and-activation), rather than deploy the original two-migration bundle.

## Host switch to askharder.com (2026-11-26)

Record of [#142](https://github.com/rudeayelo/aimharder-mcp/issues/142). The isolated environment moved from `pilot-test.ahmcp.link` to `pilot-test.askharder.com`, with mail from `noreply@askharder.com`. The operator deployed it on 2026-11-26 from `main` at `42e28774`, read back the exact module, bindings and both custom domains, and the public probes and smoke checks passed ([progress record](https://github.com/rudeayelo/aimharder-mcp/issues/142), comments of 2026-11-26). The portal redesign and later changes were deployed there on 2026-12-25 and 2026-12-27, and the shared clients `askharder-chatgpt` and `askharder-hermes` were registered; the maintainer connected ChatGPT and reported the walkthrough as good.

Two things were left: a real Hermes connection with the shared client, and the removal of `pilot-test.ahmcp.link`, its Resend domain and its Google entries. The switch below covers both and records what could not be confirmed.

## Host switch to aimdeeper.com (2026-12-27)

Record of the move to **`https://aimdeeper.com`**, the final domain ([decision](adr/2026-12-27-one-hosted-environment-on-the-final-domain.md)). It replaced `pilot-test.askharder.com`; the older `pilot-test.ahmcp.link` was retired first. There is no redirect from the old hosts, and `www.aimdeeper.com` is not served. The executed runbook is in this file's git history, at `9ed4a426`.

### Result

All on 2026-12-27; times are UTC.

**Read back by the operator from the providers:**

- **Mail:** `aimdeeper.com` is verified in Resend (`eu-west-1`) with four DNS records, and open and click tracking are off.
- **Deploy at 17:11:**

  | Item | Value |
  | --- | --- |
  | Source | `9ed4a42651543445980a66c5e01381ea9e22c3e8` |
  | Version | `24aae25c-6e54-41ec-a62d-cceda4dce2f5` |
  | Deployment | `2057e1bd-71aa-44fd-9781-5d58588f5a61` |
  | Module SHA-256 | `27bc8bdab45f574f83a64844674e003586ba97cf520de494986e77bb72fb6da8` |
  | Previous version | `64e09fd0-4348-4917-b0c1-84a74a1024c1` |

  Binding names and types, runtime settings and cron equal the baseline. Only `BASE_URL`, `MAIL_FROM`, `LOGNORTH_RELEASE`, `LOGNORTH_ENVIRONMENT` (now `production`) and the value of `RESEND_API_KEY` changed.
- **Clients:** `aimdeeper-chatgpt` and `aimdeeper-hermes` were registered once and read back.
- **Smoke run:** the first one, right after the registration, failed once because the protected resource metadata did not contain the new host. A direct read seconds later was correct, and then 40 of 40 reads and three full runs passed. The cause is not established. An answer cached from before the deploy, or an old instance, is only a guess; the response allows 15 seconds of caching.
- **Google:** it accepts the redirect of `aimdeeper.com` and rejects those of `askharder.com` and `ahmcp.link`. JavaScript origins and authorized domains cannot be read from outside, so they are not confirmed.
- **Retirement of `askharder.com`,** after the maintainer's approval: its custom domain, its Resend domain, its four DNS records and only its sending key are gone. The Worker lists only `aimdeeper.com`, neither old host resolves, and the smoke run passes its 15 checks afterwards.

**Read from service logs and stored state, after the maintainer's tests:**

- Google sign-in, revocation of the earlier connections, one recovery email delivered from `noreply@aimdeeper.com`, the password reset and a sign-in with the new password.
- One live connection each for `aimdeeper-hermes` and `aimdeeper-chatgpt`. Hermes made successful MCP requests.
- No errors in LogNorth since the deploy.
- One active account, the administrator. The other two are suspended.

**Reported by the maintainer:** the tests work.

**Not observed:** no agent saw the email or the Google screen, and the result of a ChatGPT tool call was not checked.

**Still pending:** the privacy page, the support mailbox, backups, error alerts, the operating cost and the full walkthrough, all before [invitations open](adr/2026-12-27-one-hosted-environment-on-the-final-domain.md). Whether the registrations of the two old domains lapse is the maintainer's decision.

### If the host ever moves again

A move signs everybody out, because cookies belong to a host, and disconnects every AI app, because the issuer and the resource change. The stored accounts, roles and AimHarder connections stay. Warn the active users before the deploy.

**Order.** Nothing of the previous host is removed until the new one is verified, because a rollback needs all of it.

1. Give the operator's Cloudflare token DNS edit on the new zone. It is an account-owned token, under **Manage account › Account API tokens**.
2. Verify the new sending domain in Resend and create a sending-only key restricted to it.
3. Change the custom domain, the settings and the mail key in one deploy, from a baseline kept privately.
4. Register both [shared clients](hosted-mcp-authorization.md#trusted-operator-client-provisioning) for the new resource, then do the smoke run.
5. Verify with real use: signing in, revoking the old connections before connecting the apps again, one invitation email and the [support mail](#support-mail) of the new domain, set up again.
6. With the maintainer's approval, retire the previous host in Cloudflare and Resend.

**Traps.**

- **The private configuration must list both hosts** until step 6. The template names only the current one, and a deploy without the previous host could detach it.
- **Outside an interactive terminal, the pinned Wrangler replaces a conflicting DNS record or custom domain without asking.** Read the zone's records and the account's custom domains right before the deploy.
- **`vars` replaces every plain-text setting**, so list them all. The secrets file only adds or replaces.
- **From the deploy, the previous host still serves pages but every form on it fails the origin check.** Invitation links sent earlier cannot be completed. If the new host does not answer after about 15 minutes, roll back instead of waiting.
- **A Worker rollback does not detach domains or undo provider changes.** Once the previous host is retired, the version from before the move is no longer a usable rollback: it carries the retired origin and the revoked mail key.
- **The shared client IDs and their rows have fixed keys, and the IDs now stay the same.** In this switch the IDs changed, so nothing collided. With the same IDs, the SQL from `client:prepare` fails on the existing client and does not link it to the new resource. Prepare and review that step before the move.
- **The page probe must be a GET.** The portal answers 404 to `HEAD` (`curl -I`) on a healthy host.
- **The smoke script accepts only the host in the repository, and needs both clients registered.** If it fails right after a deploy, read the failing answer again before acting on it.
- **Deleting a Resend domain is effectively one-way:** creating it again issues a new DKIM key.

### Mail records on the root domain

The custom domain takes the name `aimdeeper.com` itself. The Resend records live at other names (`send`, `rsend` and `resend._domainkey`), so they do not meet. The root `MX` records of [support mail](#support-mail) share the name with the custom domain: in DNS only a `CNAME` excludes other records at its name, and a `CNAME` is the only existing record that Cloudflare says prevents a [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Cloudflare's page does not mention `MX`, so check that the portal still answers after changing them:

```sh
curl -sS --proto '=https' -o /dev/null -w '%{http_code} ssl_verify=%{ssl_verify_result}\n' https://aimdeeper.com/sign-in
```

It should print `200 ssl_verify=0`. Never put a `CNAME` at the root.

### Support mail

`support@aimdeeper.com` is [forwarded by Cloudflare and answered from Google Workspace](adr/2026-12-29-support-mail-through-cloudflare-and-google.md).

- **Receiving.** Cloudflare Email Routing on `aimdeeper.com`, with the root `MX` and SPF records it proposes, and a rule that forwards `support` to the maintainer's mailbox. Catch-all off.
- **Replying.** In Gmail, **Send mail as** `support@aimdeeper.com` through `smtp.resend.com`, port 465 with SSL, user `resend`, password a Resend key with **Sending access** limited to `aimdeeper.com`. Gmail is set to reply from the address the message was sent to.
- **Google Workspace** must allow it: **Apps > Google Workspace > Gmail > End User Access > Allow per-user outbound gateways**. Without it, Gmail says the SMTP functionality is not available for the account.
- **Test** from an account other than the receiving one, because Gmail hides the forwarded copy of your own message. Check that the reply arrives from `support@aimdeeper.com`.

If a message does not arrive, check the root `MX` records, then the rule and destination in Email Routing, then the mailbox's spam folder. If a reply cannot be sent, check its event in the Resend dashboard and the daily quota; a revoked key is replaced with a new one of the same scope, entered in Gmail.

### Resend keys

Revoke a key only after confirming in the Resend dashboard that it is a sending key restricted to the domain being retired. Never revoke the operator's management key or a key of another project. If that is not certain, revoke nothing and ask the maintainer.

## Rollout of the AimHarder sign-in

How to deploy the version in which people [sign in with their AimHarder account](adr/2026-12-28-sign-in-with-the-aimharder-account.md). **Deployed on 2026-12-28** ([result](#result-of-the-sign-in-rollout-2026-12-28)); the cleanup is still pending. The steps stay here because a second deployment after a rollback and a change of `IDENTITY_KEY` repeat them. Deploying, deleting an account and the cleanup each need the maintainer's approval. Do steps 2 to 5 in one sitting. Read back every change before the next step, and keep every export private and outside the checkout.

**Before starting**

- Create `IDENTITY_KEY`: at least 32 characters from a cryptographically secure source, in a trusted process. Keep a copy in custody next to the vault keys, because Cloudflare does not show a secret again. Step 3 uses it and step 5 uploads the same value.
- Hold `VAULT_KEYS` and `VAULT_ACTIVE_KEY_ID`. `AUTH_SECRET` is not needed and does not change.
- The recovery gate is open and no restoration is in progress. A seal written by the earlier version is refused by the new one.
- The active administrator has an AimHarder connection saved. Without one they would be locked out.
- Write down the deployed version ID, for the rollback, and a D1 bookmark.

**Steps**

1. **Migration.** Apply `hosted/migrations/0010-aimharder-identity.sql` once to `AUTH_DB`, through the direct D1 API (not with `wrangler d1 migrations apply`, because the database had no migration ledger yet). It only adds two tables and two indexes, which the deployed version ignores.
   *Check:* both tables exist with zero rows, and `PRAGMA foreign_key_check` is empty.
2. **Export.** Read these rows through the private D1 path, straight into the next step. The envelope is encrypted.

   ```sql
   SELECT p.role,p.status,c.userId,c.revision,c.envelope FROM portal_participant p
   LEFT JOIN portal_aimharder_connection c ON c.userId=p.userId ORDER BY p.userId
   ```

3. **Prepare the links.** With `IDENTITY_KEY`, `VAULT_KEYS` and `VAULT_ACTIVE_KEY_ID` in the environment of a trusted process, never in the arguments, pass the rows as a JSON array:

   ```sh
   cd hosted
   node scripts/prepare-identity-links.ts < /protected/rows.json > /protected/links.json
   ```

   It contacts nothing, applies nothing and prints no email, account ID or password. Keep the export: step 5 compares with it.
   *Check:* `activeAdministrators` is at least 1, `links` plus `withoutConnection` plus the people in `repeated` equals `participants`, and `repeated` is empty.
   - `repeated` lists the people who saved the same AimHarder account or email, each with the row of the export, counted from 1, and the `revision` of the saved connection. None of them is linked. The earlier version allowed this, and test accounts have done it. Show it to the maintainer, who decides which account keeps the connection. The other person disconnects AimHarder or deletes the account in the deployed version; if that account is suspended, the operator removes its saved connection, which is what disconnecting does, by its revision: `DELETE FROM portal_aimharder_connection WHERE revision='<revision>'`. Never delete by row number: the list may have changed since the export. If it deletes nothing, the connection changed; do not look for another one. Then start again at step 2.
   - `withoutConnection` counts people who will not be able to sign in. Either they save their connection in the deployed version first, or they will need a new invitation to another address, which gives them a new account.
4. **Apply** the `sql` of that output to `AUTH_DB`, whole and in one request. It replaces the whole table: it deletes every link and inserts the new ones. It finds people by connection revision, so a connection that changed since the export gets no link.
   *Check,* two separate comparisons with that output:

   | Query | Must equal |
   | --- | --- |
   | `SELECT COUNT(*) FROM portal_aimharder_identity` | `links` |
   | `SELECT COUNT(*) FROM portal_participant p JOIN portal_aimharder_identity i ON i.userId=p.userId WHERE p.role='admin' AND p.status='active'` | `activeAdministrators` |

   The two numbers differ from each other as soon as there is an ordinary participant. If one does not match its own field, repeat steps 2 to 4.
5. **Deploy** the new version. Tell the maintainer before starting: from this export until the check after the deployment, nobody connects, replaces or disconnects AimHarder in the portal. Then repeat the export of step 2 and compare it with the one the links came from: the same people and the same revisions. If anything differs, repeat steps 2 to 4 and compare again. Deploy with the same settings and secrets plus `IDENTITY_KEY`, in a private file passed to `wrangler deploy --secrets-file`, with the value of step 3. Leave the two Google secrets in place; the new version does not read them.
   *Check:* export once more and compare again. If it differs, repeat steps 2 to 4 at once: somebody changed their connection during the deployment and may not be able to sign in. Then the [smoke script](#anonymous-smoke-checks) passes.
6. **Verify with real use,** by the maintainer: sign in with AimHarder, see the same account with its Administration, default gym and AI apps, and ask one question from ChatGPT and one from Hermes without authorizing them again. Send one invitation. Look at LogNorth for errors.

Invitations sent before the deploy still work; their email names the earlier ways to accept, and the page asks for the AimHarder account.

**Rollback.** If the administrator cannot sign in or an AI app stops working, deploy the version noted at the start. Leave the migration applied. What the earlier version does with the new data:

- It ignores `portal_aimharder_identity` and `portal_sign_in_attempt`.
- It reads the connections, sessions and AI app authorizations written by the new version, because their format is the same. A password that changed in AimHarder stays changed.
- People from before sign in with their portal password or Google again, because the new version deletes neither. The exception is a [restoration](hosted-account-deletion.md) done meanwhile: it erases both, and then this rollback leaves nobody able to sign in.
- People who joined with the new version have no portal password or Google link, so they cannot sign in to it. Their AI apps keep working, and they sign in again once the new version is back.

Before deploying the new version again, repeat steps 2 to 5 with the same `IDENTITY_KEY`, because people may have connected, replaced or disconnected an account meanwhile. The links are replaced whole, so none from the first deployment is left over. After the cleanup below this rollback is no longer usable: nobody could sign in.

**Cleanup, later.** [Done on 2026-12-29](#result-of-the-old-sign-in-cleanup-2026-12-29), so the rollback above is no longer usable. The steps, as written at the time: only when the maintainer decides that the earlier version will not come back. It is a separate operator step and there is no migration file for it, so nobody applies it by accident.

1. Erase the old portal passwords, Google links and unfinished sign-ups:

   ```sql
   DELETE FROM account;
   DELETE FROM portal_verification_delivery;
   DELETE FROM portal_pending_admission;
   ```

   *Check:* the three tables are empty, the number of participants and connections has not changed, and signing in still works. The erased rows remain in D1's own history until its window passes.
2. Delete the Worker secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
3. In Google's console remove the redirect, the JavaScript origin and the authorized domain of `aimdeeper.com`, or delete the client if nothing else uses it. The maintainer does this; there is no public API for it.

**Changing `IDENTITY_KEY`.** Nobody can sign in until steps 2 to 4 are done with the new key and it is uploaded, so do both in one sitting. Failed attempts counted under the old key expire on their own. Rotating `AUTH_SECRET` does not touch the links. A restoration does not use `identity:prepare` either: it [puts the sealed links back](hosted-account-deletion.md#trusted-restore-protocol).

### Result of the sign-in rollout (2026-12-28)

Approved by the maintainer. Times are UTC.

**Read back by the operator from the provider:**

- **Migration:** `0010-aimharder-identity.sql` applied once. Both tables existed with zero rows, and the foreign key check was empty.
- **Links:** the first preparation found one repeated AimHarder identity, shared by the administrator and a suspended test account. With the maintainer's approval, the suspended account's saved connection was deleted by revision; the account stays, suspended. The second preparation gave one link, the administrator's, and no repeats. Two suspended accounts have no connection and no link.
- **Deploy at 15:21:**

  | Item | Value |
  | --- | --- |
  | Source | `24348af08473221a6b06bb806df1ba6343e9d24e` |
  | Version | `aefe13db-fd34-46f2-865c-958582e80569` |
  | Deployment | `515876c0-abaf-4706-98ec-e7eea35937ea` |
  | Module SHA-256 | `92a63833b31e701dfb273a5a4f60814936906996096d36f7af92db2651129929` |
  | Previous version, for the rollback | `24aae25c-6e54-41ec-a62d-cceda4dce2f5` |

  The only new binding is the secret `IDENTITY_KEY`, and only `LOGNORTH_RELEASE` changed its value among the readable ones. The export was the same before and after the deploy.
- **Smoke run:** the first one, seconds after the deploy, failed once: the page still named the previous stylesheet, which answered 404. The next run passed its 17 checks. The likely cause is the new version still spreading, which was not confirmed.

**Read from service logs and stored state, after the maintainer's test:**

- One successful sign-in at 15:25, and successful MCP requests before and after it.
- One live authorization each for `aimdeeper-chatgpt` and `aimdeeper-hermes`, the same count as before the deploy.
- No errors in LogNorth since the deploy.

**Reported by the maintainer:** everything in the requested test works. It asked for signing in, seeing the same account, one question from ChatGPT and one from Hermes, and the link that recovers the password at AimHarder.

**Not done:** sending an invitation (part of step 6), changing a real AimHarder password, and the cleanup.

### Result of the old sign-in cleanup (2026-12-29)

Approved by the maintainer, who accepts that the version with portal passwords and Google can no longer come back. Times are UTC.

**Read back by the operator from the provider:**

- **Rows erased at 05:37:55:** `account` from 4 (three portal passwords, one Google link) to 0, `portal_verification_delivery` from 2 to 0 and `portal_pending_admission` from 2 to 0. The counts of users, participants, connections, identity links, consents and refresh tokens did not change, and the foreign key check was empty. D1's own history keeps the erased rows until its window passes; a [restoration](hosted-account-deletion.md) within it erases them again before reopening.
- **Secrets deleted at 05:37:57:** `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. No other binding changed. Deleting them created version `ea333c6e-193b-4184-8eac-90bbffc288c2` (deployment `e45c81d8-84c0-4906-812e-0e8d9ce29073`) with the same code.
- **Google client:** an authorization request with the old client ID answers that the client was not found. Its copy in the password manager is archived.
- **Checks:** the smoke run passed its 17 checks. An authorized `/mcp` request answered 200 at 05:42:47, the scheduled maintenance completed at 05:40, and LogNorth showed no new error.

**Reported by the maintainer:** later the same day, signing out and signing in again with the AimHarder account works, and everything is as before.

The two suspended accounts stay, with their email and no way to sign in.

### Result of the self-registered apps rollout (2026-12-28)

Approved by the maintainer. It follows the [rollout steps](hosted-mcp-authorization.md#rollout-of-self-registered-apps). Times are UTC.

**Read back by the operator from the provider:**

- **Migration:** `0011-self-registered-apps.sql` applied once. The table and its three indexes exist, the grants are the same as before, none has a callback, no client starts with `app.`, and the foreign key check is empty.
- **Deploy at 21:51:**

  | Item | Value |
  | --- | --- |
  | Source | `5c22aea59d30346d5ebfac7b1cedb2c043692da8` |
  | Version | `566109c3-9bec-4a10-98a1-2c3dd4f945c1` |
  | Deployment | `888a49fa-6d89-48c4-8f35-0d905e14178b` |
  | Module SHA-256 | `7ba24d4293478d0036530c209e2bd1ceebd9e19ecf600367254cc4cdceaa4897` |
  | Previous version, for the rollback | `aefe13db-fd34-46f2-865c-958582e80569` |

  No binding was added or removed, and only `LOGNORTH_RELEASE` changed its value among the readable ones.
- **Anonymous checks:** the metadata has a `registration_endpoint`; an invalid registration answers 400 `invalid_redirect_uri`; `get-clients` answers 404; a POST to authorize answers 405; `/mcp` without a token answers 401.

**Read from service logs and stored state:**

- Authorized `/mcp` requests answered 200 on the new version at 21:52 and 21:55. The logs do not say which app sent them.
- One live authorization each for `aimdeeper-chatgpt` and `aimdeeper-hermes`, the same as before.
- The scheduled maintenance completed on the new version, and LogNorth has no errors since the deploy.

**Found:** Cloudflare answers 403 (error 1010, before the Worker) to requests with the user agent `Python-urllib/3.12`. The user agents `Muse/1.0` and `curl/8.5.0` reach the Worker. A [third-party report](https://mcptower.com/blog/how-muse-calls-mcp-servers) says Muse sometimes calls a server from a Python script of its own, so this may affect it. It was solved [the next day](#real-ai-apps-without-a-client-id-2026-12-29).

**Not done:** the real apps of [#151](https://github.com/rudeayelo/aimharder-mcp/issues/151) and a 2025-11-25 request with a real token.

### Real AI apps without a client ID (2026-12-29)

On release `12d5df56`, with the maintainer's own accounts. Times are UTC. Each app had only the address `https://aimdeeper.com/mcp`.

| App | Result |
| --- | --- |
| Hermes | Registered itself at 15:58 and was authorized. Tool calls succeeded in the minutes after |
| Claude (web) | Registered itself at 16:23 with `https://claude.ai/api/mcp/auth_callback` and was authorized. The maintainer reports that it works |
| Raycast | Registered itself at 16:25 with two loopback callbacks, not the `raycast://` one the library refuses, and was authorized. The maintainer reports that it works |
| ChatGPT | Registered itself at 16:47 with its stable callback, but **could not connect**: see below |
| Muse, OpenClaw | Not tested against the hosted service. The maintainer tests them later |

The logs do not name the app of a request, so the tool calls are matched to an app by time only.

**ChatGPT.** It opened the authorization three times and each one went straight back to it, without the sign-in page. The discovery documents advertised `openid` and `profile`, which a self-registered client may not have. [OpenAI documents](https://developers.openai.com/plugins/build/auth) that ChatGPT asks for the advertised OIDC scopes by default. The same request with `openid` was reproduced against the service and answered `invalid_scope`; without it, it reached the sign-in page. The scopes ChatGPT really sent are not in the logs. The fix is to advertise only `mcp:access` and `offline_access`.

**Cloudflare.** The maintainer created a configuration rule that turns off the Browser Integrity Check for `/mcp`, `/api/auth/jwks`, `/api/auth/oauth2/register`, `/token` and `/revoke`, and `/.well-known/*`. Checked with the user agent `Python-urllib/3.12`: those paths reach the Worker, and `/sign-in` and `/api/auth/oauth2/authorize` still answer 403. The operator's API token cannot read or edit this rule: it is managed in the Cloudflare dashboard.

### Advertised scopes and Privacy page release (2026-12-29)

Approved by the maintainer and done with `pnpm release:hosted deploy`. It publishes the advertised scopes ([#220](https://github.com/rudeayelo/aimharder-mcp/pull/220)), and the Privacy page and the form addresses ([#210](https://github.com/rudeayelo/aimharder-mcp/pull/210)). Times are UTC.

| Item | Value |
| --- | --- |
| Source | `a6150334df7c8b84f57968dde162f2e8182d9f1f` |
| Version | `d96c5037-e9bc-4d66-8d62-714e58bcd4ed`, at 23:20 |
| Deployment | `63417db8-0eec-4b6a-bd61-bf9f897b0b66` |
| Previous version, for the rollback | `04a2cfd1-3c6b-4d7a-868d-022865690eed` |

No migration, setting or binding changed, and the command's smoke checks passed. Checked afterwards from outside:

- Both discovery documents advertise only `mcp:access` and `offline_access`.
- An authorization request with ChatGPT's registered client and those scopes reaches the sign-in page.
- `/privacy` answers 200, and `/portal/sign-in` opened directly leads to `/sign-in`.

**ChatGPT, after this release.** At 23:33 it registered itself again with its stable callback, reached the consent page and was authorized. A tool call succeeded at 23:34, and the maintainer reports that everything works. The logs show no revocation from Settings in that test, so revoking ChatGPT and connecting it again is not proven here for the hosted service.

### App names release (2026-12-30)

Approved by the maintainer and done with `pnpm release:hosted deploy`. It publishes [#222](https://github.com/rudeayelo/aimharder-mcp/pull/222): Hermes and Raycast with our name and their mark, and no quotation marks around any app name.

| Item | Value |
| --- | --- |
| Source | `7b6753991e2abfc2c2e8242b909a6d2d8b6776d4` |
| Version | `a9b4d597-1c2e-4ccb-8287-8d6d20f48705`, at 02:16 UTC |
| Deployment | `2076f80d-11fb-42a0-b893-98be90549b7d` |
| Previous version, for the rollback | `d96c5037-e9bc-4d66-8d62-714e58bcd4ed` |

No migration, setting or binding changed, and the command's smoke checks passed. Authorized `/mcp` requests answered 200 on the new version at 02:16 and 02:19, with no errors in LogNorth. The consent page and Settings were checked with a local copy of the service, not with a signed-in session on the hosted one.

### Guides without a client ID release (2026-12-30)

Approved by the maintainer and done with `pnpm release:hosted deploy`. It publishes [#223](https://github.com/rudeayelo/aimharder-mcp/pull/223): the ChatGPT and Hermes guides ask only for the address.

| Item | Value |
| --- | --- |
| Source | `052a9661eb78d81f73cad74091e97892b5505a36` |
| Version | `faa75ec5-1751-474b-a185-c3452b368711`, at 11:41 UTC |
| Deployment | `7a782de2-4036-493b-bddc-3d832bb75d12` |
| Previous version, for the rollback | `a9b4d597-1c2e-4ccb-8287-8d6d20f48705` |

No migration, setting or binding changed, and the command's smoke checks passed. An authorized `/mcp` request answered 200 on the new version at 11:43, with no errors in LogNorth. The guides were checked with a local copy of the service, not with a signed-in session on the hosted one.

### Class limit release (2026-12-30)

Approved by the maintainer and done with `pnpm release:hosted deploy`. It publishes [#227](https://github.com/rudeayelo/aimharder-mcp/pull/227): a class limit such as `20 (2)` no longer fails the whole schedule.

| Item | Value |
| --- | --- |
| Source | `13b54ef477ef7c85becd3ae686cac4d8e040f9cb` |
| Version | `84300d21-85da-42d8-9db7-e6cc5c46fd87`, at 23:54 UTC |
| Deployment | `eb93df1e-694f-45f1-aeac-b6d43a41537a` |
| Previous version, for the rollback | `faa75ec5-1751-474b-a185-c3452b368711` |

No migration, setting or binding changed, and the command's smoke checks passed. A signed-in Hermes client then read the schedule that failed before; see [validation](validation.md#class-limit-with-a-suffix-aimh-33-2026-12-31).

### Landing and button style release (2026-12-31)

Approved by the maintainer and done with `pnpm release:hosted deploy`. It publishes the public landing at `/` ([#216](https://github.com/rudeayelo/aimharder-mcp/pull/216)) and the new button style ([#230](https://github.com/rudeayelo/aimharder-mcp/pull/230), [#231](https://github.com/rudeayelo/aimharder-mcp/pull/231)).

| Item | Value |
| --- | --- |
| Source | `261d4dfa8e46b8a44c78cf9fd5b23ad745554e8c` |
| Version | `94933719-e830-4e52-9b28-dd2a0288f3b0`, at 20:37 UTC |
| Deployment | `91c4a49c-25ab-4946-af56-7396b81a674e` |
| Previous version, for the rollback | `84300d21-85da-42d8-9db7-e6cc5c46fd87` |

No migration, setting or binding changed, and the command's smoke checks passed. In headless Chromium without a session, Light and Dark, the landing (1280 and 390 px), Sign in and Privacy (390 px) answered 200 with the new buttons, no failed request and no console error. An authorized `/mcp` request answered 200 on the new version at 20:38, and LogNorth had no errors up to 20:39. Not checked on the hosted service: the pages of a signed-in session, and Safari.

### Share card release (2027-01-01)

Approved by the maintainer and done with `pnpm release:hosted deploy`. It publishes the landing's link preview and Spanish for a request that names no language ([#234](https://github.com/rudeayelo/aimharder-mcp/pull/234)).

| Item | Value |
| --- | --- |
| Source | `842857289365a004d2208b24183e0071f7e5650b` |
| Version | `d1a6e3d8-7a66-4c39-a12d-f3d76007f7b7` |
| Deployment | `f049f269-5226-4ad1-a688-632a054987ab`, on 2026-12-31 at 23:28 UTC |
| Previous version, for the rollback | `94933719-e830-4e52-9b28-dd2a0288f3b0` |

No migration, setting or binding changed, and the command's smoke checks passed. On `https://aimdeeper.com`, without a session, the landing declares its tags in Spanish for no language and `es`, and in English for `en` and `fr`. Both cards answered 200 as `image/png`, with the same bytes as the repository's files. Sign in, a refused invitation, Privacy and the FAQ declare only the site's name. Not checked: the preview drawn by Telegram or another app.

## Complex prescription code-only rollout (2026-10-21)

The authorized code-only rollout uploaded reviewed source **50633e8**, with fixture-free production bundle SHA-256 `8e4cece5be89c9b102f03265588c403b942c7d9c4a1a439d892fa3de5d2551c0`. Before upload, the provider's module matched the previous bounded-residency digest `18aa4a5769c4c9696723c23e6eacca1cf9ee1e9be1cd3e1850abb5dc584e347f`. The executable source delta is limited to `src/workouts.ts` and `src/client.ts`, preserving complex fields and their consumer guidance.

One upload was acknowledged at **20:52:05 UTC**. Separate read-only provider verification at **20:52:45 UTC** confirmed a stable new deployment with the exact new bundle and preserved configuration: twelve bindings/six secret names and types, both databases, the same SQLite account namespace and migration, compatibility flags/date, custom domain/disabled previews, five-minute cron and open recovery head. Comparison excludes only provider deployment bookkeeping (`etag`, deployment-origin metadata and `workers/triggered_by`), rather than asserting those values never change. No secret rotation, schema/data/policy/route change, purchase or sporting write occurred. The private operational checkpoint was updated conditionally from the verified prior deployment; its other state was preserved.

A subsequent actual native Pilot `get_published_workouts` call for the fixed 22 October WOD returned one available publication and three variants. All three contain the three central exercise rows with `complex: "2"`, `complexrep: "4"`, while the surrounding runs omit these fields. This is successful deployed native tool evidence, separate from conversational ChatGPT/Hermes QA. Root typecheck/build and 479 tests passed on Node 24.22.0. Hosted typecheck/build passed; an initial full parallel hosted run failed on local port collisions, while the complete sequential run passed all 190 tests without a source change. Other pilot acceptance and capacity gates remain open under #84/#69.

## Bounded residency code-only activation (2026-10-21)

Reviewed source **ee424ca**, integrated with identical executable bytes, passed the isolated [native residency comparison](validation.md#bounded-preparation-residency-native-comparison-2026-10-21). One code-only upload was acknowledged. Its original guard failed full retained-projection equality, so that failed result remains recorded. Separate read-only reconciliation verified the stable new deployment and exact fixture-free full-production SHA-256 `18aa4a5769c4c9696723c23e6eacca1cf9ee1e9be1cd3e1850abb5dc584e347f`.

All explicit preservation guards passed for 12 bindings/six secret names/types, both database bindings/the same SQLite account namespace, compatibility flags/date/migration, custom domain/disabled previews, five-minute cron and open recovery head. The only retained-projection delta was deployment annotations (`workers/triggered_by`); replacing them with immutable old-version annotations reproduced the exact preupload digest. Version bindings/runtime were identical, with other script metadata differences limited to `etag`/`last_deployed_from`. No second upload, rollback, schema or policy change occurred. Independent review qualified this code/configuration checkpoint; secret values and personal/grant/token/credential rows were not read or compared.

A separate actual native Pilot context call then returned authenticated, the expected selected gym accessible and `Europe/Madrid` user-confirmed. This is deployed read-only context, not browser ChatGPT action or renewal acceptance, original-error attribution or capacity/cost proof. No real sporting write occurred; #84/#69 remain open.

## Offline refresh-policy deployment (2026-10-19)

The reviewed source 98da176 rollout was acknowledged at **15:59:20 UTC**. Actual Worker bytes match the fixture-free production SHA-256 `dc5997bcdd2d5a557160421d7801d5fab446e317e21a4592b954694965c18047`. Ordinary maintained public metadata initialization merged the existing configured MCP resource to exactly `mcp:access` and `offline_access`; independent D1 read-back confirmed that policy. Public protected-resource discovery still advertises only required `mcp:access`, with canonical authorization metadata unchanged.

Original administrator/custody digests, independent authority, cron, settings, twelve bindings, protected secret names and the same namespace/databases were preserved. Existing refresh revocation categories and rotation counts, client grant state and revocation ledgers are unchanged. No old refresh family or grant was repaired, no new personal consent/token exchange occurred during this deployment slice and no sporting write was sent. The earlier ChatGPT renewal failed; a later Hermes default-policy renewal now passes independently. A later [fresh Hermes authorization](hosted-mcp-authorization.md#fresh-hermes-offline-authorization-2026-10-19) now has owner consent, independent offline-grant read-back and maintained discovery/account-context evidence; the later [one-hour default-policy trial](hosted-mcp-authorization.md#actual-hermes-default-policy-refresh-2026-10-19) passes maintained context and same-grant rotation after portal sign-out, without new consent. Later [ChatGPT reauthorization](hosted-mcp-authorization.md#chatgpt-reauthorization-and-rendered-context-checkpoint-2026-10-19) adds owner consent, connected browser return/rendered answers and separate provider-only identity/offline-family/current-grant evidence; its actual renewal remains pending. See the [authorization correction](hosted-mcp-authorization.md#portal-sign-out-and-offline-refresh-correction-2026-10-19). This deployment is not renewal, capacity or complete pilot acceptance.

## Subsequent participant client-revocation evidence (2026-10-20)

Without a new deployment or provider configuration change, the owner personally revoked the controlled participant's Hermes grant. The [cached-access phase](hosted-mcp-authorization.md#actual-participant-hermes-revocation-cached-access-phase-2026-10-20) independently verified generation/grant/token-row enforcement and a tagged normal cached-access resource 401. The separate [maintained-refresh phase](hosted-mcp-authorization.md#actual-participant-hermes-revocation-maintained-refresh-denial-2026-10-20), completed at **10:39:58 UTC** after the actual CLI/default-policy time gate, observed token 400 on the original maintained refresh request with the original handler returning false. Discovery returned no tools and context was not attempted; participant revocation/admission/methods/upstream absence remained intact.

The current administrator's different-subject client received token 200, discovered 18 tools and completed authenticated selected-gym context. Exact final comparison preserved administrator grant/consent/revocation state while recording normal same-original-current-grant rotation, refresh rows **four → five**, **two current grants** and **one eligible offline family**. Immutable deployment/domain/default-policy checks retained source 98da176 and its verified bundle; no config/schema/authority/namespace/secret/plan change or sporting write occurred. Both children exited zero and were reaped, with no listener remaining. This accepts bounded revoked-client access/refresh denial and different-subject continuity, not same-participant second-client preservation, decoded JWT expiry, OAuth error-body/wire grant type, unique RPC count, remaining role/lifecycle or pilot capacity. #84/#69 remain open; the [acceptance ledger](hosted-pilot-acceptance.md#actual-participant-hermes-revocation-maintained-refresh-denial-2026-10-20) retains those limits.

## Subsequent calendar correction (2026-10-19)

At 15:41:48 UTC, the operator verified the separately reviewed calendar-correction deployment at source 16594ab. Actual Worker bytes match the fixture-free production bundle SHA-256 `ebcd8a166a4c56b8880bdd0573d3c2e2a4b90ac7bb137fef9c1f6f79c258ccaf`. The same twelve bindings, protected secrets/settings, original administrator/connection digests, independent authority and cron were preserved. One fresh installed-Hermes maintained-registry run then read only the two fixed one-day October/September personal-activity intervals: both returned complete coverage for the same gym in the same adopted SDK session. No sporting write or original token-store inspection occurred. See the [validation record](validation.md#opaque-calendar-metadata-candidate-2026-10-19). The independent ChatGPT default-expiry refresh failure and its locally verified correction are recorded in the [authorization guide](hosted-mcp-authorization.md#portal-sign-out-and-offline-refresh-correction-2026-10-19); they are not resolved by this deployment.

## Full-runtime activation (2026-10-19)

The existing owner Worker, original `AUTH_DB`, same private SQLite account namespace, canonical origin and protected auth/mail/Google/vault secrets were preserved. Actual provider main-module bytes were checked only in memory; their SHA-256 matched the reviewed production build. At this 2026-10-19 checkpoint, read-back confirmed **12 bindings**, including distinct `RECOVERY_DB` and pinned `RECOVERY_AUTHORITY_ID`, current v2-only vault custody, `workers.dev`/previews/observability disabled and a real five-minute cron. At that checkpoint, account inventory was three databases. The newly created independent watchdog records an actual scheduled-handler `ok` row; no deletion or restored-data purge was manufactured in the owner environment. Scheduled CPU/capacity remains a separate measurement.

### Maintenance stop and drain

A separate capability-protected helper received the existing test custom domain before changing the owning Worker's code. Five public portal/session/MCP/auth probes returned tagged 503. An exact conditional update temporarily suspended the sole verified administrator; a fixed request to the **existing old actor namespace** then actually returned 403 after its serialized queue. Unchanged old deployment/namespace, private owner/method/password/connection digests, zero MCP clients/grants and no pending invitation were read back. Known completed single-owner flows and no old background producer supplied the case-specific non-actor premise. This is not a generic claim that deployment, idle time, a timeout or an empty counter drains arbitrary requests.

The initial Attach Domain API PUT was not acknowledged; independent inspection found the old canonical service and unchanged owner. After inspection, a distinct guarded correction used the installed Wrangler changeset/per-script domain-records API with the exact existing record and DNS override false. Routing succeeded and was read back. No domain/DNS record was deleted and no uncertain mutation was blindly replayed.

### Schemas and genuine first activation

Application migrations **0006–0009** were applied exactly once with expected columns/tables/constraints/indexes, initial `admin` activity permissions enabled, `user` permissions disabled and passing foreign-key checks. Initial migrations **0001–0005 were not replayed**; their manual/direct-API history still needs explicit adoption before Wrangler ledger-based application. A new distinct recovery database received the reviewed independent schema, including pending-purge and projection-audit state. Its fresh epoch-zero head and initial dirty interval stayed closed. No owner database was restored, prior authority replaced or projection/audit fabricated.

Under frozen ingress, stale portal sessions/generic verification and historical admission/delivery state were removed. The accepted invitation, original account/profile, credential and Google methods including password hash, exact encrypted connection/revision and v2 envelope were preserved. This cleanup did not reset the owner's password, require credential resubmission or send mail. The current production bundle was deployed **closed and unrouted** to the same owner Worker/namespace. Five private service-binding probes against its actual portal/session/MCP/auth paths returned 503 under the closed authority, with zero leases afterward.

The owner was restored active with access generation one while the authority remained closed. Matching runtime/source/custody checks and zero leases preceded genuine first activation to **open epoch one**; the initial closed interval then ended conservatively. This was a trusted bootstrap of a new authority, not a restore reopening or a bypass of `openRecovery`'s audit requirement. A fixed empty-password account operation returned the new production 400 `invalid-settings`, confirming the actor's new behavior after authenticated connection recovery; reviewed code rejects that input before upstream authentication/request. No password update or sporting operation was requested.

### Routing, health and retirement

The exact existing canonical domain returned to the owner service. Seven actual anonymous TLS/HTTP checks passed: landing and sign-in 200, private account 401, session getter 200/null, protected-resource and authorization discovery 200, and unauthenticated MCP 401 with discovery challenge. Current issuer/resource/S256 and absent DCR/CIMD were read back. Final checks retained the same namespace/version and owner/profile/method/password/connection digests; authority was open epoch one with zero leases before personal OAuth preparation.

The helper was first reduced to stateless 503 with all service/namespace/database bindings removed, then deleted without force. Independent 404 plus the retained owner Worker/namespace were verified. Its temporary local capability was retired to a digest; both owner-managed vault escrows and independent recovery history remain. No owner-bearing restore, SQL/ciphertext export, new upstream credentials, mail delivery, real sporting write, purchase or plan change occurred during activation.

Future upgrades must preserve the independent authority/history, keys, exact application/actor resource identity and current migration state. Close/drain the leased current runtime before a reviewed rollback or restoration; never revert casually to an old unleased version or initialize an empty recovery head over existing history. The special old-version single-owner barrier above is evidence for this one cutover, not a reusable substitute for the [current controlled recovery protocol](hosted-account-deletion.md#trusted-restore-protocol). Record each uncertain mutation and its independent read-back before continuing. A failed cutover stays in maintenance/closed state; no fixed wait proves completion.

## Fixed boundary

| Item | Value / constraint |
| --- | --- |
| Worker | `aimharder-mcp-pilot-test` (first name kept: it identifies stored data) |
| Database | `aimharder-mcp-pilot-test-auth`, bound as `AUTH_DB` |
| HTTPS origin | `https://aimdeeper.com` ([since 2026-12-27](#host-switch-to-aimdeepercom-2026-12-27)) |
| Entry | The production `hosted/dist/worker.js`, never a fixture entry |
| Runtime | Compatibility date `2026-10-12`, `nodejs_compat` |
| Secret | Fresh `AUTH_SECRET`, injected securely by the operator; never a repository value |
| Email / vault | No `RESEND_API_KEY`, `MAIL_FROM`, vault keys, `IDENTITY_KEY` or owner bootstrap in the anonymous stage |
| Alternate public origins | `workers_dev: false`, `preview_urls: false` |
| Logging | Library logger and telemetry remain disabled; Worker observability disabled |

The other Workers of the account are outside this environment. The account's `default_usage_model: standard` did not establish its paid/free plan. A subsequent authenticated dashboard inspection established Workers Free as the current plan, with 100,000 requests/day and 10ms CPU/request. Billing and Email Sending HTTP 403 responses do not authorize a purchase, plan switch or permission expansion.

## Releasing, restoring and the private config

These are in the [operations guide](hosted-operations.md): the private config, the release and rollback commands, the migration ledger and restoring the data.

## Anonymous smoke checks

From `hosted/`, the following script targets only `https://aimdeeper.com` by default, with optional HTTP loopback override for local verification:

```sh
pnpm smoke:test-environment
```

It uses no credentials, cookies or real recipient data, sends no mail and prints only check labels and statuses, never a body or a query string. It checks that:

- `/` answers the landing with its link to `/sign-in`, `/sign-in` renders the AimHarder form, a signed-out `/admin/invitations` redirects to `/sign-in?next=/admin/invitations` and the portal API answers 401;
- pages and endpoints of the earlier sign-in (`/recover`, `/aimharder`, `POST /api/auth/sign-in/email`) answer 404;
- the fixture and bootstrap routes are absent;
- one hashed file under `/assets/` that `/sign-in` links answers 200 with a one-year `immutable` cache;
- anonymous `/mcp` gets the protected-resource challenge, the protected resource metadata names this origin's `/mcp`, and the authorization server metadata has the same `issuer` and `authorization_response_iss_parameter_supported: true`;
- each shared client in [`ai-app-clients.ts`](../hosted/src/ai-app-clients.ts) starts an authorization that reaches `/sign-in`, not `/consent/unavailable`. This needs the clients registered (`pnpm client:prepare`), so it fails naming the client when one is missing. A loopback target skips it and reports it as `skipped`, because a fresh local preview registers none;
- a foreign-origin form POST is rejected.

The authorization requests use a fixed example PKCE challenge and never reach consent or a code. No check reaches AimHarder. It does not verify signing in, real email, a completed MCP authorization or AimHarder connectivity.

`hosted/tests/smoke-test-environment.test.ts` runs the script against the local Worker that `pnpm preview` serves, so its expectations follow the portal.

For local testing, set `HOSTED_SMOKE_BASE_URL` to the loopback origin used by `pnpm preview`. Keep shared browser review accessible through Tailscale as described in the [preview instructions](hosted-admission.md#local-checks-and-anonymous-preview). Share a Tailscale-routed review link; the deployed origin separately supplies actual Cloudflare HTTPS evidence.

The initial native-mail blocker below is historical. The [Resend sender runbook](hosted-admission.md#required-runtime-and-sender-setup) now replaces that selection using the owner-supplied existing credential; actual sender activation and the first owner invitation now have the separate evidence below; the owner reported all three mailbox receipts, verified password login and successful recovery, completing #71 acceptance.

## Encrypted AimHarder connection deployment stage (2026-10-19)

The [connection runbook](hosted-aimharder-connection.md#isolated-platform-activation-2026-10-19) records separate owner-managed recovery-key custody and the #74 activation. The owner saved the key in 1Password; the existing service account used read-only access to validate it without permission expansion or a new provisioning token. `VAULT_KEYS` and `VAULT_ACTIVE_KEY_ID` were added as protected platform secrets. Fresh read-back resolved an interrupted first operation without repeating a successful mutation.

Only reviewed `0005-aimharder-connection.sql` was applied once, with exact columns, zero initial connection rows and an empty foreign-key check. Pinned Wrangler deployed the reviewed production bundle from integration `42929b0`, activating the private `ACCOUNT_CONNECTIONS` binding and its matching `AccountConnection` SQLite namespace. Fresh platform read-back found ten intended bindings, all original seven auth/mail/Google bindings preserved, and alternate origins/observability still disabled. Existing migrations were not replayed.

All eleven configured-mail anonymous HTTPS checks passed without requesting mail. Fresh D1 comparison retained the pre-#74 owner identity/profile, active verified administrator state, one credential method and one Google method, unique provider-subject index and MCP generation ledger. No purchase, plan change, additional mail or sporting write occurred. The owner subsequently reported `connected` after connecting their own AimHarder account through the signed-in portal. A separate private read-only inspection found one owner-bound encrypted row and verified actual AES-GCM decryption, authenticated ownership/revision/key-ID data, valid pinned identity and absence of actual credential/key canaries in the serialized stored row. No plaintext or key was persisted or emitted; fresh checks preserved the accepted portal identity/profile and credential/Google methods. The [connection record](hosted-aimharder-connection.md#owner-connection-and-ciphertext-inspection-2026-10-19) distinguishes owner-reported status from independent ciphertext checks. The owner then supplied a second independent 32-byte base64 key in a separate Password item, retaining read-only service-account access and both escrow items. The [controlled rotation record](hosted-aimharder-connection.md#controlled-platform-rotation-and-runtime-recovery-2026-10-19) records protected two-key activation, actual offline preparation, reviewed/digest-bound owned revision/envelope conditional SQL, exactly one updated row and zero active rows left on the old key. Independent decrypt/canary checks preserved configuration, pinned identity and semantic revision. The runtime was then reloaded with only the new escrowed key; fresh rollout/settings and eleven configured-mail anonymous checks passed with all ten bindings, the private SQLite namespace, disabled alternate origins/logging and accepted portal identity/methods preserved. No plaintext export, secret output, sporting write, purchase or plan change occurred. An additional independent new-key-only decrypt matched the original accepted configuration/identity/revision hashes and confirmed zero old-key active envelopes. Separately, the owner refreshed the signed-in portal after rollout and reported that the account was still `connected`, without resubmitting upstream credentials. This owner-reported public result and the independent operator checks complete #74 acceptance for this slice. Active-key-only runtime recovery does not establish full D1 backup restoration, deletion/revocation-safe restore or <=30-day backup enforcement. Old escrow keys remain retained for historical ciphertext. Namespace activation and anonymous HTTPS checks do not establish CPU, load, cost, full tools/lifecycle or actual ChatGPT/Hermes acceptance.

## MCP authorization deployment stage

The operator then applied exactly the reviewed `0004-mcp-grants.sql` once to the isolated D1. Read-back confirmed both application tables and the exact generation columns, zero initial grant/revocation rows and an empty `foreign_key_check`. The existing initial migrations were not replayed; the direct-API/manual migration history, including the prior account-method index, still requires explicit ledger adoption before Wrangler migration commands. Reviewed integration `58354e4` was deployed as a code-only update with pinned Wrangler 4.151.1. Deployment succeeded; the reported 137 ms Worker startup is not authentication/request CPU, load or billing evidence. All eleven configured-mail anonymous HTTPS checks passed. Fresh actual metadata matched the isolated issuer/authorization/token endpoints and MCP resource, advertising `mcp:access`, S256 and refresh without DCR/CIMD; anonymous `/mcp` remained 401.

Fresh post-deployment provider/D1 read-back confirmed the same seven binding names/types, unchanged owner portal identity/profile and exactly one credential method plus one Google method. This slice did not repeat owner login. It created no actual MCP client grant and performed no real ChatGPT/Hermes callback, refresh/revocation journey or AimHarder request. The local SDK/loopback evidence remains separate from actual-client acceptance in #84. No purchases, plan changes or provider-permission expansion occurred.

## Configured Resend deployment stage

Retired host note (2026-11-25): this dated record names the retired host `ahmcp.link`, kept as it was observed. The service moves to `askharder.com` in [#142](https://github.com/rudeayelo/aimharder-mcp/issues/142), with no redirect. Superseded, 2026-12-27: that switch was deployed, and the product is now AimDeeper on `aimdeeper.com` ([decision](adr/2026-12-27-product-name-aimdeeper.md)).

The operator subsequently configured the owner-supplied existing Resend service without changing Workers Free, purchasing capacity or expanding permissions. The `ahmcp.link` sending domain was created in `eu-west-1`. Exactly four provider-returned DNS records were added and matched public DNS: DKIM TXT at `resend._domainkey`, MX and TXT at `send`, and CNAME at `rsend`. The domain and every record were subsequently read back as verified. Open/click tracking read back as disabled. An enforced-TLS update returned success; domain reads omit that setting, so persistent read-back is not established. Root receiving MX and unrelated DNS were preserved.

The reviewed production bundle was deployed with a verified `MAIL_FROM` and `RESEND_API_KEY` platform secret, preserving the original `AUTH_SECRET`, database and base origin. Settings read-back confirmed five bindings with the expected database/plain-text/secret-text types. Temporary secret-upload files were removed. All eleven configured-stage anonymous HTTPS checks passed. This stage deliberately omits enrollment and recovery probes and sends no smoke email.

The operator applied one private owner-bootstrap invitation insert. One invitation was accepted by Resend with HTTP 200; a fresh outgoing-message read later reported `last_event: delivered`. Provider delivery is distinct from mailbox receipt/read and authentication. The owner subsequently reported both invitation and verification receipts, successful verification and password login; a separate provider metadata read also reported the verification message delivered. Fresh database read-back then found one identity, one verified identity and one active admitted credential administrator. Earlier counts were pre-completion snapshots. The actual public recovery form returned HTTP 200, and provider metadata reported the recovery message delivered as well. The owner then confirmed recovery mailbox receipt and successful recovery after being asked to reset the password and sign in again. These user-reported mailbox/authentication outcomes complete #71 acceptance alongside the independent provider/D1 evidence and seventeen local hosted tests. They do not measure CPU, concurrent hashing, load suitability or cost. The broader #69 specification remains incomplete. No real AimHarder credentials or upstream actions were involved.

The evidence below records the original anonymous deployment stage, before this configured-mail follow-up.

## Evidence and remaining gate

Local preparation on 2026-10-18 passed hosted typecheck, all fourteen workerd/D1 HTTP/MCP tests, the production build, official Wrangler dry-run, both committed migrations against disposable local D1, and thirteen anonymous HTTP smoke checks against the production-entry loopback preview. Wrangler reported 4,508.23 KiB upload and 792.86 KiB gzip; these are local upload-artifact measurements, not deployed CPU, memory or billed usage. This setup adds no authentication or upstream behavior.

The operator separately created the dedicated remote D1, read back its exact name, applied both committed migrations, checked the expected sixteen-table schema and observed zero identities/participants. Read replication is disabled, and placement is a Western Europe hint. No operational ID or provider secret is retained here. The initial Worker deployment succeeded, and fresh provider read-back found one deployment, the exact test-hostname association, `AUTH_DB` as a D1 binding, `AUTH_SECRET` as a secret-text binding and `BASE_URL` as a plain-text binding. The alternate subdomain and version previews are disabled. Thirteen anonymous checks passed against the actual custom origin through Node Fetch with normal HTTPS validation; no TLS bypass was used. A separate Python client with its generic user agent received a Cloudflare HTTP 403 / error 1010 response, so the result does not establish access from every client or network. No authenticated identity or mail flow was exercised. The temporary secret-upload file was removed after deployment; a final private-directory check found no remaining upload-secret file.

A separate Tailscale HTTPS review proxy was checked with HTTP 200. It forwards only anonymous GET requests for the landing, sign-in and recovery pages, strips upstream cookies and disables form submission. It is a read-only review aid, not the authentication origin or proof of a password/email journey; its private tailnet hostname is excluded from public evidence.

Account token and zone are active. Workers account-settings read succeeded with the standard usage model; repeated subscription and Email Sending reads remain HTTP 403 / code 10000. Reading the current token policy was also denied (HTTP 403 / code 9109), so the exact permission set was not established. Initially no authenticated provider-dashboard session was available. After the user signed in, the Workers plan screen showed **Free — Current plan**, 100,000 requests/day and 10ms CPU/request. Its comparison showed Email Sending unavailable on Free and included on Paid; Paid was displayed as USD 5/month plus usage. No upgrade was selected. These UI observations resolve the earlier plan uncertainty despite the API denial. At that initial stage the selected native email service required Paid, so its sender setup and actual mailbox receipts were blocked by the no-purchases/no-plan-changes constraint. The subsequent Resend choice and owner acceptance above complete those delivery criteria without an upgrade. No remote password-authentication CPU measurement was taken; anonymous checks do not establish suitability of Free for maintained secure hashing. No purchase, plan change, permission expansion, mail binding, real message, owner admission or upstream credential is implied by this environment. At that original stage, #71 remained open until actual mailbox/authentication journeys; the configured Resend stage above records their subsequent completion. Preserve all later #69 acceptance gates.

## Official references

- [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) and [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
- [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) and [D1 commands](https://developers.cloudflare.com/d1/wrangler-commands/).
- [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) and the [released Wrangler 4.151.1 metadata](https://registry.npmjs.org/wrangler/4.151.1).

These document supported operations. The evidence above states what actually ran; documented provider capability is not a completed acceptance check.

## Google stage preparation

Historical: Google sign-in was removed ([decision](adr/2026-12-28-sign-in-with-the-aimharder-account.md)).

The subsequent [Google runbook](hosted-google.md) defines the reviewed production code, `0003-account-method-uniqueness.sql`, two optional platform secrets and exact test callback/origin. Its local policy checks do not establish actual provider configuration, Testing admission or owner login/linking. Preserve existing mail/auth bindings and apply only the new index after verifying the existing schema; the initial direct-API migrations must not be replayed through an empty Wrangler ledger.

The operator subsequently verified External/Testing with no audience change, applied only the unique index after a zero-duplicate preflight, and deployed reviewed integration commit `60e6209` with both Google platform secrets while preserving the five existing auth/mail bindings. Fresh read-back confirmed seven intended bindings; all eleven configured-mail anonymous HTTPS checks passed and the Google sign-in button appeared. The private temporary secret file was removed. After a scoped CSP correction, the operator separately observed actual Chrome handoff to Google's account chooser. The owner reported completed explicit linking and returning Google login; subsequent independent D1 read-back confirmed the original identity/profile with one credential method and one Google method, while all seven bindings remained unchanged. See the linked Google runbook for the original blocked-browser attempt, correction and separate human/server evidence. At that earlier checkpoint Google-first/password-add and full client journeys remained unperformed. The later [controlled participant checkpoint](hosted-google.md#controlled-participant-google-first-admission-and-password-addition-2026-10-19) now records owner-reported Google-first admission/password addition and independent active verified `user`, accepted-invitation and both-method state; separate participant password sign-in/recovery and full client acceptance remain pending.

## Main integration and verified test deployment (2026-10-28)

After scoped acceptance, the owner explicitly requested integration and deployment. [PR #89](https://github.com/rudeayelo/aimharder-mcp/pull/89) passed protected-branch CI and merged as `30e4f3838043dca04efe14f73a3b8fd3684f0840`. The source was built from that integrated main commit with no fixture dependencies. The complex-prescription changeset already consumed by release PR #87 was removed; pending hosted/shared changesets remain in the normal version-PR workflow.

One pinned-Wrangler code-only deployment to the existing isolated Worker succeeded. Independent provider download confirmed that its sole main module exactly matches the built SHA-256 `8e4cece5be89c9b102f03265588c403b942c7d9c4a1a439d892fa3de5d2551c0` (4,747,254 bytes). This is byte-identical to the previously active artifact; the request establishes main integration and a fresh deployment, without a new runtime behavior claim. Fresh provider metadata confirmed a new full-percentage deployment, all twelve binding names/types and their returned configuration, the same D1/SQLite namespace bindings, existing custom-domain association, disabled alternate origins/observability, compatibility flags and five-minute cron. Existing platform secrets were inherited; no secret values were read back or replaced, and no database migration or route cutover ran.

All eleven configured-mail anonymous HTTPS checks passed, including protected administrator/MCP denial, absent fixture/bootstrap routes, resource metadata and cross-origin recovery rejection. The smoke mode omitted delivery-capable enrollment/recovery probes. A new authenticated remote Pilot `get_account_context` call then confirmed authentication, the same accessible selected gym and the same user-confirmed time zone. This establishes that observed access/configuration survived deployment, not an exhaustive comparison of every stored row, email delivery or all eighteen tool journeys. No sporting action was prepared or executed.

The [CI scheduling/budget record](validation.md#hosted-ci-file-scheduling-experiment-2026-10-28) retains two failed runs and the successful 479-local/190-hosted-test run. Deployment receipt SHA-256 and final documentation closeout are recorded in the merged PR. Existing runtime, identity/custody and scoped-acceptance ADRs remain applicable; this delivery introduces no new architecture or security decision. The service remains the isolated invited pilot. No production-origin launch, purchase, plan change or npm release-version PR merge occurred; all scoped acceptance limits remain unchanged.

## First release with the release command (2026-12-29)

Record of the first use of `pnpm release:hosted deploy` ([guide](hosted-operations.md#release)), approved by the maintainer. Times are UTC.

- **05:37:** the migration ledger was created with the 11 migrations already applied, after comparing the live schema with the one they produce: identical. A restore can go back to 05:47 of this day at the earliest.
- **About 09:17:** source `12d5df5602b4bc53600815ec0d4c6652dd10683c`, version `04a2cfd1-3c6b-4d7a-868d-022865690eed`. No migration, setting or binding changed. The smoke checks passed at the first run.
- **To go back:** version `ea333c6e-193b-4184-8eac-90bbffc288c2`, with the code of `5c22aea5`. It was not tried.
- **Leases:** 20 anonymous requests to `/sign-in` were cut from the client. Cloudflare's figures, which can be sampled, count 3 as disconnected. The number of leases stayed at 193, all from before the release. The next restore discards them.
- **Maintenance:** the 09:20 run succeeded. Cloudflare counted no error in the first minutes of the new version.

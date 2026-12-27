# Hosted environment

Operator setup and record of the one hosted environment ([decision](adr/2026-12-27-one-hosted-environment-on-the-final-domain.md)). It started as an isolated test environment and becomes the definitive one, on `https://aimdeeper.com`. The Worker and database keep the names `aimharder-mcp-pilot-test` and `aimharder-mcp-pilot-test-auth` because they identify stored data. This file, `wrangler.test.example.jsonc` and `smoke:test-environment` keep their names too. Dated sections below are records and keep their words. Being on the final domain does not open invitations: the decision lists what is still pending.

It began as the operator setup for the local [invited password portal](hosted-admission.md), [ticket #71](https://github.com/rudeayelo/aimharder-mcp/issues/71). On 2026-10-18 the user authorized creating this test environment without purchases or plan changes. This is not authorization for a production launch, billing activation, broader token permissions, a new mail provider or real AimHarder actions. The user subsequently supplied an existing Resend token for this mail gate; the [Resend decision](adr/2026-10-18-resend-transactional-delivery.md) records that additional authorization. The [test-environment decision](adr/2026-10-18-isolated-cloudflare-test-environment.md) records the boundary.

Current deployment, 2026-12-27: `main` at `62648049`, deployment `1d644b19`, on the environment's previous host ([record](https://github.com/rudeayelo/aimharder-mcp/issues/142), last comments). The move to `https://aimdeeper.com` is [pending](#host-switch-to-aimdeepercom-pending).

Previous status, 2026-11-10: [the RFT publication rollout](hosted-rft-publication-deployment.md) is verified for integrated source `47446f44701a77cabd654f0524cdf6718ef48406`, exact module hash `236e70c4d33a747b2b7fc21f0c0c1fcbf57d319ae37991a9987264e1d6ab5c30`, preserved provider configuration and fresh native read-only RFT draft/ready behavior. No sporting write was performed. npm `0.5.5` is published; exact registry verification is recorded separately in that receipt.

Previous status, 2026-11-02: [the workout interpretation rollout and 0.5.4 release](hosted-workout-interpretation-deployment.md) are verified. Integrated source `65fc4ce0f7309de04b884677551c176383564fda` is active with exact module SHA-256 `6867f75235842e460eddfc3f0c1f5dffa2dac85cacc205e147bcc0a1a2c5af8a`. All seventeen bindings/seven secrets and effective resources are preserved; only the telemetry source-release label changed. Eleven public smoke checks, unchanged authenticated context and fresh native cycling/consecutive EMOM reads pass. Application telemetry contains the new source revision. The separately published `0.5.4` registry artifact passed clean-install authenticated read-only checks. No sporting write occurred; broader client, source-format and coverage limits remain explicit in the linked receipt.

Previous confirmation-switch checkpoint, 2026-10-30: [the booking/workout confirmation-switch rollout](hosted-confirmation-switches-deployment.md) was verified from integrated source `6c85cdbf499d9775475112e356dfa6b428186743`, with exact deployed module SHA-256 `5e7bd5edb72cf9b7f80fd6b897a4ebc835e6e338625f45bea32a37ecc2d7a0dc`. All seventeen bindings/seven secrets, databases/SQLite namespace, domain, cron and existing sustained telemetry were preserved; only its source-release label changed. Eleven public smoke checks passed, and a fresh authenticated Pilot context reported both confirmation preferences enabled while preserving its previous context. No sporting write or npm publication occurred in that rollout. Actual participant switch-save and ChatGPT/Hermes prompting acceptance remain separate.

Previous telemetry checkpoint, 2026-10-30: reviewed source `803c27e9bcd8123694a7442c768f2b65691dbce7` remains deployed to the same isolated Worker with module SHA-256 `1e2cc09f33dd0202bbc1746761fb75ef2fe13aa50bd2997a65731aa11875103d`. The [bounded native validation](hosted-telemetry-cpu-capture.md) is complete after the separate unavailable-only repetition. The later [owner-authorized sustained activation](hosted-telemetry-sustained-activation.md) leaves `LOGNORTH_ENABLED=true` with environment `pilot-test`; all other bindings/secrets and effective resources remain preserved. There are seventeen bindings/seven secrets, the original five-minute cron, disabled persistent platform logging and no temporary observer/tail. Actual read-tool delivery and unchanged query output were verified after activation. The [temporary LogNorth patch](hosted-telemetry-compatibility-validation.md) addresses discovery storage; the independently confirmed owner-selected Paid plan is used. Sustainable cost/loaded capacity remain unverified. Main integration and npm publication do not redeploy this Worker. Earlier deployment checkpoints below remain historical.

Historical status, 2026-10-21: the full reviewed production executable **ee424cac9e946273c59d8a765fa272d743920eab**, adding bounded preparation residency to the earlier calendar/offline-refresh corrections, is active at the same isolated origin. The [code-only activation below](#bounded-residency-code-only-activation-2026-10-21) has exact module/configuration read-back and successful separate native context. Initial activation used 76686e4 and the prior refresh correction used 98da176; their historical checkpoints remain preserved. The offline-access resource policy is now deployed and independently read back; fresh Hermes consent/context and actual one-hour default-policy rotation with the original grant now pass after portal sign-out. Later participant revocation passes cached-access and maintained-refresh denial with different-subject administrator continuity, as recorded below. ChatGPT semantic renewal remains pending despite observed same-grant provider rotation. The completed cutover below supersedes the historical #71–#74 deployment stages, while preserving their separate owner mail/Google/key acceptance. Actual ChatGPT/Hermes journeys and sustainable cost remain [#84 gates](hosted-pilot-acceptance.md). The original anonymous setup table/commands describe that earlier stage; a new current installation must follow all committed application migrations plus the independent authority/bootstrap requirements in [deletion and recovery](hosted-account-deletion.md#bindings-and-activation), rather than deploy the original two-migration bundle.

## Host switch to askharder.com (2026-11-26)

Record of [#142](https://github.com/rudeayelo/aimharder-mcp/issues/142). The isolated environment moved from `pilot-test.ahmcp.link` to `pilot-test.askharder.com`, with mail from `noreply@askharder.com`. The operator deployed it on 2026-11-26 from `main` at `42e28774`, read back the exact module, bindings and both custom domains, and the public probes and smoke checks passed ([progress record](https://github.com/rudeayelo/aimharder-mcp/issues/142), comments of 2026-11-26). The portal redesign and later changes were deployed there on 2026-12-25 and 2026-12-27, and the shared clients `askharder-chatgpt` and `askharder-hermes` were registered; the maintainer connected ChatGPT and reported the walkthrough as good.

Two things were left: a real Hermes connection with the shared client is not recorded, and the removal of `pilot-test.ahmcp.link`, its Resend domain and its Google entries was never done. The switch below takes over both; its status records what was removed since.

## Host switch to aimdeeper.com (pending)

Target state: the hosted environment is served at **`https://aimdeeper.com`**, the final domain ([decision](adr/2026-12-27-one-hosted-environment-on-the-final-domain.md)), with `BASE_URL` set to that origin, mail from `noreply@aimdeeper.com` through a Resend domain verified on `aimdeeper.com`, Google sign-in registered for that origin and named AimDeeper, and both shared clients, `aimdeeper-chatgpt` and `aimdeeper-hermes`, registered against `https://aimdeeper.com/mcp`. The repository already describes this state ([name decision](adr/2026-12-27-product-name-aimdeeper.md)): [`hosted/wrangler.test.example.jsonc`](../hosted/wrangler.test.example.jsonc) routes the new host and the OAuth grant claim is `https://aimdeeper.com/mcp-grant`. There is no redirect from the old hosts, and `www.aimdeeper.com` is not served: a custom domain matches its exact hostname only.

**Status, 2026-12-27: pending, with the first host already retired.**

- **Done: `ahmcp.link` is retired** (operator, with the maintainer's approval). Its custom domain is detached from the Worker, its Resend domain is deleted and its four mail DNS records are deleted. The Worker still serves `pilot-test.askharder.com` with the same version. Public DNS on the same day confirms that `pilot-test.ahmcp.link` and the four records no longer resolve. Whether its Google entries are gone is not confirmed (step 2).
- **Blocked:** the operator's Cloudflare token still gets 403 on the DNS records of `aimdeeper.com` (prerequisite).
- Public DNS shows the `aimdeeper.com` zone on Cloudflare name servers with no `A`, `AAAA`, `CNAME`, `MX` or `TXT` record at the root and none at the Resend record names.
- Resend also holds the key «AimHarder MCP» from 2026-10-18, the sending key restricted to `askharder.com` and one key of another project.

**The root domain and mail records.** The custom domain takes the name `aimdeeper.com` itself. The Resend records live at other names (`send`, `rsend` and `resend._domainkey`), so they do not meet. An `MX` at the root, for the support mailbox later, can share the name with the custom domain: in DNS only a `CNAME` excludes other records at its name, and a `CNAME` is the only existing record that Cloudflare says prevents a [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Cloudflare's page does not mention `MX`, so check the page probe again when that record is added. Never put a `CNAME` at the root.

The operator runs the steps with their own credentials; no repository agent touches Cloudflare, Resend, Google or `wrangler deploy`. Three rules hold in every step:

- **Page probe:** a TLS-verified GET with the body discarded, expecting `200 ssl_verify=0`. The portal renders only GET, so a `HEAD` (`curl -I`) answers 404 on a healthy host.

  ```sh
  curl -sS --proto '=https' -o /dev/null -w '%{http_code} ssl_verify=%{ssl_verify_result}\n' https://aimdeeper.com/sign-in
  ```

- **Smoke run:** always `HOSTED_SMOKE_MAIL_STAGE=configured pnpm --dir hosted smoke:test-environment` ([smoke section](#anonymous-smoke-checks)). The script accepts only the new origin, besides loopback, so between the merge and step 3 it cannot check the deployed host. It first passes at the end of step 4, because it also checks both shared clients. Until then use the page probe.
- **Resend keys:** the switch revokes one existing key, the sending key restricted to `askharder.com`, and only in step 6. Never revoke the operator's management key, which runs these steps and is probably «AimHarder MCP», or a key of another project. Before revoking, confirm in the Resend dashboard that the key is a sending key restricted to `askharder.com`. If that is not certain, revoke nothing and ask the maintainer.

### Prerequisite. Cloudflare token (maintainer)

The maintainer adds DNS edit for the `aimdeeper.com` zone to the project's Cloudflare token. It is an account-owned token, so Cloudflare lists it under **Manage account › Account API tokens**, not in the user profile. Step 1 needs the permission to add the Resend records.

- *Probe (operator, read):* listing the zone's DNS records (`GET /zones/<zone ID>/dns_records`) with that token answers 200 instead of 403. The same read passes on the `askharder.com` zone, where step 6 deletes records. A read does not prove the edit permission, so the maintainer also confirms it in the token's settings.
- *Rollback:* remove the added permission.

### Step 0. Merge the repository change (maintainer)

The deploy builds from `main`. Merging changes nothing deployed.

- *Probe:* CI is green on `main`.
- *Rollback:* revert the merge.

### Step 1. Create the new sending domain (operator)

1. Check that the Resend account has room for one more domain. The Free plan listed three when it was last checked (2026-10-18), and retiring `ahmcp.link` freed one. Do not buy capacity: if there is no room, stop and ask the maintainer.
2. Create `aimdeeper.com` in `eu-west-1`. In its Cloudflare zone, add exactly the records Resend returns, not proxied, and nothing at the root. For the previous domains they were four: the DKIM TXT at `resend._domainkey`, the MX and the TXT at `send`, and the CNAME at `rsend`.
3. Turn off open and click tracking, and request enforced TLS.
4. Create a sending-only key restricted to `aimdeeper.com`. Keep the `askharder.com` domain and its sending key until step 6.

- *Probe (public):* `dig +short TXT resend._domainkey.aimdeeper.com` and `dig +short MX send.aimdeeper.com` match the returned values.
- *Probe (operator, read):* the domain and every record read back `verified`, and tracking reads back off.
- *Rollback:* delete the new domain, its DNS records and the new sending key. Nothing uses them yet.

### Step 2. Google application (maintainer)

The console has no public API for these changes. The operator prepares the exact values; the maintainer applies them in one visit, in this order:

1. **Branding first:** add `aimdeeper.com` to the authorized domains and name the application **AimDeeper**.
2. **Then the existing web client:** add the JavaScript origin `https://aimdeeper.com` and the exact redirect `https://aimdeeper.com/api/auth/callback/google`, with no trailing slash.
3. **Then remove what is left of `ahmcp.link`,** if anything: first every origin and redirect on it, including those of its root domain, and then its authorized domain.

Keep the `askharder.com` entries until step 6. Keep External/Testing and the scopes `openid email profile`.

- *Probe (maintainer, read):* fresh console views show the authorized domains, origins and redirects of `askharder.com` and `aimdeeper.com`, none of `ahmcp.link`, and the name AimDeeper. A downloaded JSON is not proof. Step 5 confirms the name on the real consent screen.
- *Rollback:* remove the added origin, redirect and authorized domain, and restore the name AskHarder. The `ahmcp.link` entries do not need to come back.

### Step 3. Custom domain, settings and deploy, in one change (operator)

*Baseline.* From read-only calls, keep privately: the active deployment and version ID (the rollback target), its bindings, vars, and secret names and types, the custom domains, the cron trigger and the compatibility settings.

*Root domain check.* Right before the deploy, read the DNS records of the `aimdeeper.com` zone and the Worker custom domains of the account. The root must have no `A`, `AAAA` or `CNAME` record, and no other Worker may hold `aimdeeper.com`. If either is there, stop: outside an interactive terminal the pinned Wrangler replaces a conflicting record or custom domain without asking.

*Private configuration:*

- `routes` lists `aimdeeper.com` and `pilot-test.askharder.com`, each with `custom_domain: true`. The template names only the new host: without `pilot-test.askharder.com` in the private copy, the deploy could detach it, and it has to stay attached until the maintainer has verified the new host.
- `vars` sets `BASE_URL` to `https://aimdeeper.com`, `MAIL_FROM` to `AimDeeper <noreply@aimdeeper.com>`, `LOGNORTH_RELEASE` to the full commit of the deployed source and `LOGNORTH_ENVIRONMENT` to `production` (now `pilot-test`). The last one is only a label on telemetry events: the code accepts any 1–48 letters, digits, dots, underscores or hyphens, and nothing in the repository filters by it. Earlier events keep the old label, so a view saved in LogNorth that filters by `pilot-test` needs the new value. Keep every other var of the baseline, because `vars` replaces the deployed plain-text set.
- The secrets file holds only the replacement `RESEND_API_KEY` from step 1. It applies additively, so the other secrets stay.

*Dry run.* Build from merged `main`, record the SHA-256 of `hosted/dist/worker.js`, run `wrangler deploy --dry-run` and compare its effective configuration with the baseline. The only differences allowed are the added route, those four vars (still plain text), the value of `RESEND_API_KEY` (still a secret), the module hash and the Static Assets of the same build. Anything else stops the step. Confirm also that no migration was added since the deployed source; the rename and the move add none.

*Notice (maintainer).* Before the deploy, tell every other active user that the service is moving: from the deploy their connected apps stop working and forms on the old host fail, until they are told to reconnect.

*Deploy* with the [pinned command](#standard-pinned-deployment-setup), and delete the secrets file.

- *Probe (operator, read):* the new version is active with the exact module hash, both custom domains are attached, the vars read back as set, and binding and secret names and types equal the baseline.
- *Probe (public):* `dig +short A aimdeeper.com` returns Cloudflare addresses, the page probe passes, `curl -sS https://aimdeeper.com/.well-known/oauth-protected-resource/mcp` names `https://aimdeeper.com/mcp`, and the four Resend records still resolve. The smoke run waits for step 4.
- *Rollback:* from `hosted/`, with the same private configuration as the deploy:

  ```sh
  WRANGLER_SEND_METRICS=false pnpm exec wrangler rollback "$BASELINE_VERSION_ID" --config "$TEST_WORKER_CONFIG" --message "Roll back the aimdeeper.com host switch"
  ```

  `BASELINE_VERSION_ID` is the version ID kept in the baseline. Read back `BASE_URL`, `MAIL_FROM`, `LOGNORTH_RELEASE`, `LOGNORTH_ENVIRONMENT` and the secret names against the baseline, and restore what the rollback did not. Then the page probe passes on `https://pilot-test.askharder.com/sign-in` and the maintainer signs in there with the password. The `askharder.com` Resend domain, sending key and Google entries are still in place. A Worker rollback does not detach custom domains: `aimdeeper.com` keeps serving pages whose forms fail the origin check. Leave it attached for the next attempt, or detach it to abandon the switch.

If TLS or the GET on the new host still fails about 15 minutes after the deploy, roll back. Waiting is not safe: once `BASE_URL` changes, the old host still serves pages but every portal form there fails the origin check.

### Step 4. Register both shared clients (operator)

Each registration names the resource, so the earlier ones cannot reach the new host. Prepare each kind in its own new private directory, review the SQL and apply it as described below ([provisioning](hosted-mcp-authorization.md#trusted-operator-client-provisioning)):

```sh
BASE_URL=https://aimdeeper.com MCP_CLIENT_KIND=chatgpt MCP_CLIENT_OUTPUT_DIR=/absolute/private/new-chatgpt-directory pnpm --dir hosted client:prepare
BASE_URL=https://aimdeeper.com MCP_CLIENT_KIND=hermes MCP_CLIENT_OUTPUT_DIR=/absolute/private/new-hermes-directory pnpm --dir hosted client:prepare
```

The registration IDs are fixed, so applying the same SQL twice fails. Before applying anything, on a first or a later attempt, read `aimdeeper-chatgpt` and `aimdeeper-hermes` in `oauthClient` and their links in `oauthClientResource`, and compare them with the prepared SQL. The random `id` of the `oauthResource` row does not count, and that row may exist on its own.

- **Neither the client nor its link is there:** apply that client's SQL once.
- **Both are there and match:** do not apply it again.
- **Anything differs, or only one of the two is there:** stop.

The new IDs give the rows their own keys, so nothing earlier is overwritten. Leave the old client and resource rows as they are.

- *Probe (operator, read):* both clients read back with their callback, PKCE, consent and scopes, and with the resource `https://aimdeeper.com/mcp`.
- *Probe (public):* the smoke run passes, including its two shared-client checks.
- *Rollback:* delete only the new `oauthClient` and `oauthClientResource` rows. To go back to the old host, use step 3's rollback; the old rows still serve it. The new rows can stay for the next attempt.

### Step 5. Verify the new host (maintainer, with operator read-back)

In this order:

1. Sign in with the password.
2. Sign in with Google. The consent screen says AimDeeper.
3. In Settings › AI apps, revoke every connection listed, before connecting anything. They are all from the old host and do not work here. The list shows only the app's name, so after connecting again the old and the new ChatGPT would look the same.
4. Connect ChatGPT again from its guide: a new connector with `https://aimdeeper.com/mcp` and the client ID `aimdeeper-chatgpt`. Approve consent and make one read-only call.
5. Connect Hermes from its guide: the new `url` and the client ID `aimdeeper-hermes`, then `hermes mcp login aimdeeper`. Approve consent and make one read-only `get_account_context` call.
6. Ask for one password recovery. The email says AimDeeper, comes from `noreply@aimdeeper.com` and shows the logo. Complete the reset; it changes the password and ends the existing sessions.
7. Sign in with the new password. This must pass before step 6.

The revocation has a cost: it deletes the tokens and consent of the earlier connections. A rollback after that point needs ChatGPT, and any other app that was listed, connected again on the old host.

- *Probe (maintainer, read):* Settings › AI apps is empty after the revocation, and lists one ChatGPT and one Hermes at the end.
- *Probe (operator, read):* for the maintainer's account, a current grant for each new client and none for the earlier ones (other active users keep earlier grants until they revoke them), the email's provider event `delivered`, telemetry with the new `LOGNORTH_RELEASE`, the environment `production` and no new errors, and a passing smoke run. Record the request, the provider's acknowledgement, the mailbox receipt and the completed sign-in as separate facts.
- *Rollback:* step 3's rollback, and then, if the revocation was done, connect ChatGPT again on `https://pilot-test.askharder.com` with its earlier client ID. A password changed here stays changed, because the database is the same, and the sessions the reset ended stay ended.

### Step 6. Remove `askharder.com` (operator; Google by the maintainer)

Only after step 5 passes, the maintainer has sent the other active users the new address with the instructions [below](#what-changes-for-the-people-who-use-it), and the maintainer approves it.

- **Cloudflare (operator):** detach the custom domain `pilot-test.askharder.com` from the Worker, and drop it from the private configuration.
- **Resend (operator):** delete the domain `askharder.com` and its four DNS records from its zone (`resend._domainkey`, `send` MX and TXT, `rsend`). Leave unrelated records alone. Then revoke **only** the sending key restricted to `askharder.com`, as the [key rule](#host-switch-to-aimdeepercom-pending) says.
- **Google (maintainer):** remove the origins and redirects of `askharder.com`, and then its authorized domain.

Whether the registrations of `ahmcp.link` and `askharder.com` lapse is a separate decision of the maintainer.

- *Probe (public):* `dig +short A pilot-test.askharder.com` is empty, and so are the Resend record names on `askharder.com`. The page probe and the smoke run on the new host still pass.
- *Probe (operator, read):* the Worker lists only `aimdeeper.com`. Resend no longer lists `askharder.com` or its sending key, and still lists `aimdeeper.com`, its sending key, the management key and everything of other projects. *(Maintainer, read):* Google shows only `aimdeeper.com` entries.
- *Rollback:* limited, which is why nothing is removed from `askharder.com` earlier. The custom domain can be attached again, but serves nothing useful while `BASE_URL` is the new origin. Deleting a Resend domain is effectively one-way, because creating it again issues a new DKIM key, and a revoked key cannot be restored.

### Step 7. Record the result (maintainer, through a pull request)

Turn this section into a record, clear the pending notes that link here, and add the observed results to [validation](validation.md).

- *Probe:* `hosted/tests/brand.test.ts` passes with this section listed as a record, and no document still calls the switch pending.
- *Rollback:* revert the pull request. It changes only documents and the test's list of records.

### What changes for the people who use it

The maintainer is not the only active user. For every active person the switch means a new sign-in, because cookies belong to a host, and a new authorization of every AI app, because the issuer, the resource, the grant claim and the client IDs change. Connected apps stop working in step 3. When step 5 passes, the maintainer tells the other active users to sign in on `https://aimdeeper.com`, revoke the apps listed in Settings › AI apps and connect them again from the guide. Suspended accounts stay suspended. The final launch changes nothing for any of them, because the host does not change again. Invitation and password-reset links sent before the switch can no longer be completed from step 3, because their forms fail the origin check on the old host; ask for new ones. Links on `askharder.com` stop resolving in step 6; those on `ahmcp.link` already do not. The stored data stays: the same databases and account namespace keep the accounts, sign-in methods, roles, the earlier session, grant, consent and client rows, and the encrypted AimHarder connection.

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
| HTTPS origin | `https://aimdeeper.com` (switch pending, see [above](#host-switch-to-aimdeepercom-pending)) |
| Entry | The production `hosted/dist/worker.js`, never a fixture entry |
| Runtime | Compatibility date `2026-10-12`, `nodejs_compat` |
| Secret | Fresh `AUTH_SECRET`, injected securely by the operator; never a repository value |
| Email / identity / vault | No `RESEND_API_KEY`, `MAIL_FROM`, Google configuration, owner bootstrap or upstream credentials in the anonymous stage |
| Alternate public origins | `workers_dev: false`, `preview_urls: false` |
| Logging | Library logger and telemetry remain disabled; Worker observability disabled |

The other Workers of the account are outside this environment. The account's `default_usage_model: standard` did not establish its paid/free plan. A subsequent authenticated dashboard inspection established Workers Free as the current plan, with 100,000 requests/day and 10ms CPU/request. Billing and Email Sending HTTP 403 responses do not authorize a purchase, plan switch or permission expansion. Anonymous checks do not exercise secure password hashing or prove that a Free CPU allowance can support authentication.

## Standard pinned deployment setup

Current deployment requirement: preserve compatibility date `2026-10-12` and include **both** `nodejs_compat` and `global_fetch_strictly_public` in the private effective configuration. The latter [canonical self-JWKS routing correction](hosted-mcp-authorization.md#actual-chatgpt-discovery-defect-and-proposed-routing-correction-2026-10-19) now has independent actual deployment/read-back, the original synthetic-invalid-token probe changing from 500 to 401, successful ChatGPT 18-tool discovery and authenticated account-context calls with JWKS 200. The flag-only rollout preserved the exact production bundle 76686e4 digest, all 12 bindings, same resources/namespace, protected owner data/custody, open authority epoch one, cron and domain. Earlier activation and anonymous checks alone did not exercise this authenticated own-zone path. Exact client wire revision and remaining full-pilot acceptance are unobserved.

The private hosted package pins official Wrangler `4.151.1`, matching the Miniflare version already exercised by the Worker feasibility gate. Use its ordinary commands, not a separate deployment framework. Install root and hosted dependencies with their frozen lockfiles, then run from `hosted/`:

```sh
pnpm typecheck
pnpm test
pnpm build
```

Copy `hosted/wrangler.test.example.jsonc` into a private directory outside the checkout. Resolve `account_id` and the dedicated `database_id` there, using fresh operator read-back of the exact resource names. Replace `main`, `assets.directory` and `migrations_dir` with absolute paths to this checkout's `hosted/dist/worker.js`, `hosted/dist-assets/worker/` and `hosted/migrations/`. `pnpm build` writes both the bundle and its Static Assets directory (the portal stylesheet, fonts and scripts under `/assets/`, with their `_headers`); deploy them from the same build. Do not put operational IDs, credentials, recipient addresses or raw provider responses in the template, repository or shared logs. Keep the resolved file private. The template includes no secret or email binding and does not create a database automatically.

Supply the path as `TEST_WORKER_CONFIG` in a trusted local environment. A local dry-run does not authorize upload or routing:

```sh
WRANGLER_SEND_METRICS=false pnpm exec wrangler deploy --dry-run --config "$TEST_WORKER_CONFIG" --outdir dist/wrangler-dry-run
```

`no_bundle: true` uploads the already-reviewed production bundle. Do not substitute a test entry or let a deployment rebuild with different dependency/export conditions. The committed compatibility date/flags and separate hosted lockfile must match the tested build. Before applying changes, inspect the effective configuration and confirm that only the resources of this environment are targeted.

For a fresh installation only, after an exact-name lookup proves the dedicated database does not already exist and effective account permissions have been checked, an authorized operator may create it with the official command or equivalent API, then capture its returned ID privately. The current database already exists as recorded below; reuse that exact resource rather than running create again:

```sh
WRANGLER_SEND_METRICS=false pnpm exec wrangler d1 create aimharder-mcp-pilot-test-auth --location weur
```

`weur` is a placement hint, not a hard jurisdiction or residency guarantee. On a new, empty database only, apply `0001-auth.sql` then `0002-invitations.sql` in order and read back the expected schema and zero identities/participants before activation. Wrangler normally records applied migrations in its ledger. In this environment both SQL files were instead applied through the direct D1 API and their resulting schema was read back. That operation does not create Wrangler migration-ledger entries. Do not run `wrangler d1 migrations apply` against this already-initialized database: it would attempt to replay the initial `CREATE` statements. Verify and explicitly adopt the existing schema into a reviewed migration ledger before using Wrangler for later migrations; ledger adoption is separate from applying the initial SQL again.

Inject a fresh `AUTH_SECRET` as a platform secret in the same initial upload as the production bundle and D1 binding. The pinned Wrangler supports `deploy --secrets-file`: prepare a fresh mode-0600 JSON file outside the checkout from a cryptographically secure value in a trusted operator process, pass only its private path as `TEST_WORKER_SECRETS_FILE`, and delete it in a `finally` cleanup after the command finishes. Do not print its contents or place the value in command arguments, a manifest or a `.vars` file. Discard Wrangler debug output rather than persisting raw upload metadata; keep its telemetry disabled. There is no public bootstrap path.

Deploy with the fixed configuration only after the database is ready:

```sh
WRANGLER_SEND_METRICS=false pnpm exec wrangler deploy --config "$TEST_WORKER_CONFIG" --secrets-file "$TEST_WORKER_SECRETS_FILE" --strict --upload-source-maps=false --autoconfig=false
```

Keep binding types as they are deployed. Plain-text settings such as `BASE_URL` and `MAIL_FROM` belong in the private config's `vars`, which replaces the deployed plain-text set, so the private config must list every var. The secrets file carries only platform secrets: a fresh `AUTH_SECRET` on first installation, or a replacement secret such as `RESEND_API_KEY`.

This avoids activating a first version without its authentication secret. The secrets file applies additively; omitted existing secrets are preserved. For later rotation, use the platform-secret path and preserve the secret binding instead of replacing it with a plain-text variable.

The custom-domain route can provision its DNS/certificate; read back the Worker deployment, bindings and domain association and verify normal HTTPS. Do not disable TLS verification. Leave existing DNS/scripts/routes untouched. Do not enable Worker logs or dump full request URLs: invitation, verification and recovery URLs contain capabilities. Do not apply a plan change if any command requires one. Remote access, deployment success and a standard usage model are not a verified operating-cost estimate.

## Anonymous smoke checks

From `hosted/`, the following script targets only `https://aimdeeper.com` by default, with optional HTTP loopback override for local verification. The deployed environment has mail configured, so always run it there with the configured mail stage, which omits the delivery-capable enrollment and recovery probes:

```sh
HOSTED_SMOKE_MAIL_STAGE=configured pnpm smoke:test-environment
```

The default `disabled` stage is only for a loopback `pnpm preview` without a sender.

It uses no credentials, cookies or real recipient data and prints only check labels and statuses, never a body or a query string. It checks that:

- `/` redirects to `/sign-in`, `/sign-in` and `/recover` render, a signed-out `/admin/invitations` redirects to `/sign-in?next=/admin/invitations` and the portal API answers 401;
- the fixture and bootstrap routes are absent;
- one hashed file under `/assets/` that `/sign-in` links answers 200 with a one-year `immutable` cache;
- anonymous `/mcp` gets the protected-resource challenge, the protected resource metadata names this origin's `/mcp`, and the authorization server metadata has the same `issuer` and `authorization_response_iss_parameter_supported: true`;
- each shared client in [`ai-app-clients.ts`](../hosted/src/ai-app-clients.ts) starts an authorization that reaches `/sign-in`, not `/consent/unavailable`. This needs the clients registered (`pnpm client:prepare`), so it fails naming the client when one is missing. A loopback target skips it and reports it as `skipped`, because a fresh local preview registers none;
- in the disabled stage only, same-origin enrollment and recovery answer the safe missing-sender 503;
- a foreign-origin form POST is rejected.

The synthetic `.invalid` inputs cannot establish a participant or send mail. The default `HOSTED_SMOKE_MAIL_STAGE=disabled` checks the missing-mail outcomes and fails if mail is enabled. Once mail is configured, use `HOSTED_SMOKE_MAIL_STAGE=configured pnpm smoke:test-environment`: this runs fifteen safe checks and omits both enrollment/recovery probes. It never tests a recipient, creates a pending identity or requests mail in the configured stage; the authorization requests use a fixed example PKCE challenge and never reach consent or a code. The stage flag is an operator assertion, not proof of provider readiness. It does not verify login, real email, Google, a completed MCP authorization or AimHarder connectivity.

`hosted/tests/smoke-test-environment.test.ts` runs the script in both stages against the local Worker that `pnpm preview` serves, so its expectations follow the portal.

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

The subsequent [Google runbook](hosted-google.md) defines the reviewed production code, `0003-account-method-uniqueness.sql`, two optional platform secrets and exact test callback/origin. Its local policy checks do not establish actual provider configuration, Testing admission or owner login/linking. Preserve existing mail/auth bindings and apply only the new index after verifying the existing schema; the initial direct-API migrations must not be replayed through an empty Wrangler ledger.

The operator subsequently verified External/Testing with no audience change, applied only the unique index after a zero-duplicate preflight, and deployed reviewed integration commit `60e6209` with both Google platform secrets while preserving the five existing auth/mail bindings. Fresh read-back confirmed seven intended bindings; all eleven configured-mail anonymous HTTPS checks passed and the Google sign-in button appeared. The private temporary secret file was removed. After a scoped CSP correction, the operator separately observed actual Chrome handoff to Google's account chooser. The owner reported completed explicit linking and returning Google login; subsequent independent D1 read-back confirmed the original identity/profile with one credential method and one Google method, while all seven bindings remained unchanged. See the linked Google runbook for the original blocked-browser attempt, correction and separate human/server evidence. At that earlier checkpoint Google-first/password-add and full client journeys remained unperformed. The later [controlled participant checkpoint](hosted-google.md#controlled-participant-google-first-admission-and-password-addition-2026-10-19) now records owner-reported Google-first admission/password addition and independent active verified `user`, accepted-invitation and both-method state; separate participant password sign-in/recovery and full client acceptance remain pending.

## Main integration and verified test deployment (2026-10-28)

After scoped acceptance, the owner explicitly requested integration and deployment. [PR #89](https://github.com/rudeayelo/aimharder-mcp/pull/89) passed protected-branch CI and merged as `30e4f3838043dca04efe14f73a3b8fd3684f0840`. The source was built from that integrated main commit with no fixture dependencies. The complex-prescription changeset already consumed by release PR #87 was removed; pending hosted/shared changesets remain in the normal version-PR workflow.

One pinned-Wrangler code-only deployment to the existing isolated Worker succeeded. Independent provider download confirmed that its sole main module exactly matches the built SHA-256 `8e4cece5be89c9b102f03265588c403b942c7d9c4a1a439d892fa3de5d2551c0` (4,747,254 bytes). This is byte-identical to the previously active artifact; the request establishes main integration and a fresh deployment, without a new runtime behavior claim. Fresh provider metadata confirmed a new full-percentage deployment, all twelve binding names/types and their returned configuration, the same D1/SQLite namespace bindings, existing custom-domain association, disabled alternate origins/observability, compatibility flags and five-minute cron. Existing platform secrets were inherited; no secret values were read back or replaced, and no database migration or route cutover ran.

All eleven configured-mail anonymous HTTPS checks passed, including protected administrator/MCP denial, absent fixture/bootstrap routes, resource metadata and cross-origin recovery rejection. The smoke mode omitted delivery-capable enrollment/recovery probes. A new authenticated remote Pilot `get_account_context` call then confirmed authentication, the same accessible selected gym and the same user-confirmed time zone. This establishes that observed access/configuration survived deployment, not an exhaustive comparison of every stored row, email delivery or all eighteen tool journeys. No sporting action was prepared or executed.

The [CI scheduling/budget record](validation.md#hosted-ci-file-scheduling-experiment-2026-10-28) retains two failed runs and the successful 479-local/190-hosted-test run. Deployment receipt SHA-256 and final documentation closeout are recorded in the merged PR. Existing runtime, identity/custody and scoped-acceptance ADRs remain applicable; this delivery introduces no new architecture or security decision. The service remains the isolated invited pilot. No production-origin launch, purchase, plan change or npm release-version PR merge occurred; all scoped acceptance limits remain unchanged.

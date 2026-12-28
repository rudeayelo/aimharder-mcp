# Hosted AimHarder connection

What the hosted service keeps to use AimHarder for a participant: the AimHarder email and password, the numeric account ID, the default gym and the confirmation preferences, encrypted in one row per person. [Signing in](hosted-admission.md#signing-in) saves it; there is no step or page to connect. Decisions: [sign in with the AimHarder account](adr/2026-12-28-sign-in-with-the-aimharder-account.md), [encrypted account boundary](adr/2026-10-19-encrypted-aimharder-account-boundary.md) and [connection lifecycle](adr/2026-10-19-upstream-connection-lifecycle.md). The dated sections below are historical records.

## What signing in saves

- **First time:** the credentials AimHarder just accepted, its account ID, and the first gym AimHarder returned as the default when there are several ([first-gym decision](adr/2026-12-25-first-gym-default-and-settings-connection-pages.md)). With one gym there is no default to choose.
- **Same credentials again:** nothing is written.
- **Changed credentials:** they replace the saved ones. The default gym and the confirmation preferences stay, a remembered rejection is forgotten, earlier preparations are discarded and the person's other portal sessions end. AI app authorizations stay.
- **Never removed on its own:** [deleting the account](hosted-account-deletion.md) removes the connection with everything else.

The credentials are encrypted and recoverable by the service. They never become MCP arguments or results, and the administrator has no route that shows them.

When AimHarder rejects the saved password (AI app or page), the account object remembers it, also across restarts, and does not send that password again until the person signs in with another one ([unjudged sign-in failures](adr/2026-12-25-unjudged-sign-in-failures-are-not-remembered.md)). An outage is not remembered: the next request tries once more.

## Account

**Settings › Account** (`/account`) shows the AimHarder email, the default gym (only with several gyms), the two [confirmation preferences](write-confirmations.md), Sign out and Delete account. It shows one state at a time, chosen from the account object's status and closed error codes, never from message text:

| When | Page |
| --- | --- |
| `connected` | The settings form |
| `selection-required`: the saved default gym is gone, or none is saved with several gyms | «Choose your default gym again», with nothing selected, also with one gym |
| `AUTHENTICATION_FAILED` | «AimHarder needs attention», with **Sign in again**, which leads to `/` |
| `NO_ACCESSIBLE_GYMS`, `UNSUPPORTED_MEMBERSHIP` | «No gym we can use» |
| `REQUEST_FAILED` | «AimHarder is not responding» |
| Any other code | «Something went wrong» |

In the last four there is no settings form, because nothing could be saved until AimHarder answers; the email, Sign out and Delete account stay. A result («Settings saved», «Settings not saved») is rendered only as the answer to the form that produced it. The form loads `pending.js` for its Saving state.

The portal shows no time-zone fields: under the [hosted Madrid policy](adr/2026-10-28-hosted-frontend-madrid-time-zone.md) a gym without a stored zone uses `Europe/Madrid`, reported as `assumed`, and every confirmation-gated action accepts it. A stored zone, set through the settings API, stays effective and reported as `user-confirmed`. MCP queries reject a missing or inaccessible default until the person chooses one; the service never picks a replacement for a default that disappeared.

| Public route | Behavior |
| --- | --- |
| `GET /account`, `GET /account/delete` | Account, and the [deletion](hosted-account-deletion.md) confirmation over it |
| `POST /portal/aimharder/settings` | Same-origin settings form, also first setup's gym step; answers with the page and its result |
| `GET /api/portal/aimharder` | Own safe status, AimHarder email and currently verified gym context |
| `POST /api/portal/aimharder/settings` | Strict JSON, optional `defaultGym`, `gymTimeZones` and the two confirmation fields. Absent `gymTimeZones` keeps the stored zones and `{}` clears them; absent `defaultGym` keeps a saved default only when the account reaches one gym and it is that gym; no credentials |

Signed out, `/account` redirects to Sign in and back. An unsupported default or zone fails without changing the connection.

## Ordering with actions

A sign-in with changed credentials and a settings save enter the same account queue as queries and actions. Earlier confirmed operations finish and read back against their original account before a change completes. Later calls observe the new semantic revision. A sign-in replaces only the connection it read before asking AimHarder: when another one was saved meanwhile, it saves nothing and opens no session, so a slow answer about an old password cannot undo a newer one. A submitted change is not cancellation of an earlier action. Once committed, an old unused reference cannot dispatch, including after restart. A retained possibly-sent record contains only encrypted minimal recovery facts for its existing ten-minute lifetime, never the old credentials; once its revision is replaced it yields original-target uncertainty. No recovery restores credentials or replays a write. Deletion-safe restoration uses the separate [#83 authority and provider evidence](hosted-account-deletion.md).

Mutation bodies are bounded at 16 KiB and require the exact portal Origin plus a maintained admitted session. No caller can select another portal subject. Responses/pages use no-store. There is no public actor or key-rotation route. Safe unavailable/authentication-required outcomes contain no raw upstream response, credential, cookie or numeric identity.

## Runtime setup

The implemented [bounded residency amendment](adr/2026-10-21-bounded-preparation-residency.md) releases unused preparations and their background hold whenever connection/access state discards them or the inner client is reconstructed. This includes ciphertext-only rewrap at the same semantic revision: the reconstructed client no longer owns the old in-memory reference. It does not change encrypted credential persistence or restore permission after restart. The isolated [native comparison](validation.md#bounded-preparation-residency-native-comparison-2026-10-21) passes; the code-only test-pilot activation and native context are verified, while browser ChatGPT action validation remains pending.

Preserve all existing auth/mail bindings and the [#73 authorization migration/grants](hosted-mcp-authorization.md). Apply reviewed `0005-aimharder-connection.sql` once to the authorized D1 database, after migrations 0001–0004. Existing isolated migrations were applied through the direct API; do not blindly replay them through a different migration ledger.

Add private Durable Object binding `ACCOUNT_CONNECTIONS` to exported class `AccountConnection`, with a new uniquely tagged `new_sqlite_classes` migration. Do not use legacy `new_classes`, whose KV-backed namespace is not the selected Free-compatible candidate. The checked-in Wrangler example contains no actual account/database/namespace IDs. Root operator owns actual namespace activation and verifies read-back without purchases or plan changes.

Supply these through protected platform/operator configuration, never command arguments, logs, repository files or browser fields:

- `VAULT_KEYS`: JSON object mapping at most eight bounded key IDs to independent base64-encoded 32-byte AES keys.
- `VAULT_ACTIVE_KEY_ID`: the key ID used for new envelopes.
- `IDENTITY_KEY`: at least 32 characters, for the digests that tell people apart when they [sign in](hosted-admission.md). Keep it in the same custody.

Generate keys securely in a trusted operator process and escrow them in authorized 1Password custody separate from D1/authentication secrets. The owner may generate and save the key directly in a Password item accessible to the existing read-only service account; operator tooling validates the decoded 32-byte format without creating an item or expanding permissions. Inject through a protected platform-secret path and read back binding names/types only. Never print or commit their values. The database row holds only portal ownership, semantic revision, encrypted version/key-ID/IV/ciphertext envelope and timestamp. Cookies/failure latch are in the owning object’s memory; restart reloads/decrypts the connection and authenticates an empty session against the pinned identity. Application admission and current MCP grants remain independent.

## Rotation and recovery

1. Generate/escrow a new independent key version. Deploy the ring containing both old/new keys and activate the new ID. Verify protected binding names, and keep old keys while active or retained ciphertext still needs them.
2. Read only `userId,revision,envelope` through the private D1 operator path. Once the confirmed-action schema is deployed, also inventory action rows and use the combined `{ connections, actions }` input described in the [creation operator guide](hosted-booking-creation.md#operator-activation-and-key-maintenance); connection-only rotation cannot establish safe key retirement. Keep the encrypted snapshot/output in fresh private files outside the checkout, or a trusted in-memory pipe; do not create a plaintext export.
3. Run `pnpm vault:prepare-rotation` in `hosted/`, with the protected key environment and encrypted-row JSON on stdin. It returns JSON with row count, active key ID and conditional SQL. It performs no provider mutation and emits no plaintext credentials or key values. A parse/decryption/validation failure emits only generic failure and prepares no output.
4. Review/apply that exact private SQL through authorized D1 operations. Each update compares original ownership, semantic revision and full envelope; a concurrent settings change wins over stale maintenance. Re-read active envelope key-ID inventory and conditional update results, retry preparation only for the currently read rows, and verify authenticated public account context after restart. Do not silently overwrite a conflict or infer completion from preparation alone.
5. Purge expired operation journals, inspect unexpired journal key IDs as well as connection key IDs, and verify conditional action-row rewraps/recovery. Retire old runtime keys only after all active ciphertext has moved and the inventory of retained encrypted copies/recovery custody has been addressed. Keep separately authorized recovery keys for copies that still require them. Key rotation does not enforce the later <=30-day deletion/backup policy.
6. To recover, rebuild the authorized isolated runtime with persisted encrypted D1 and the escrowed correct key ring, then verify public sign-in/authorized MCP reads and pinned upstream identity. Missing/wrong keys must produce unavailable results without an upstream request. Never invent a new key for existing ciphertext, fall back to plaintext, or overwrite inaccessible connection rows. Restore must remain closed until the later independent deletion/revocation authority has been reapplied; this slice does not establish safe production backup restore.

The offline command is a trusted operator interface, not an application administrator capability. Provider key custody, actual encrypted-at-rest inspection, rotation inventory and a controlled platform recovery require separately recorded operator evidence before closing their acceptance gate.

## Operator predeployment status (2026-10-19)

Fresh Cloudflare/D1 read-back confirmed the seven existing bindings, an active verified owner with exactly one credential method and one Google method, the unique provider-subject index and MCP generation ledger. The #74 connection table was absent. A new pre-#74 baseline was captured for later comparison; this fresh observation does not reconstruct the unavailable earlier local baseline. At this predeployment observation the live bundle was still the #73 deployment `58354e4`.

A protected 1Password escrow-creation attempt was rejected with `Permission (101)`; fresh inspection found zero matching escrow items. No secret value was persisted or printed. No Durable Object namespace, vault binding, #74 migration or new code deployment was activated. At this preflight stage, key escrow access, separate custody, deployed encryption/rotation/recovery and target-runtime read-only AimHarder access were pending; #74 remained open. The subsequent activation below resolves the initial custody/deployment blockers. No purchase or plan change occurred. This preflight changes no architecture or acceptance requirement.

## Isolated platform activation (2026-10-19)

The owner manually created the recovery Password item. The existing read-only 1Password service account verified an independent base64-encoded 32-byte key without printing it or creating any item. The proposed additional provisioning token was withdrawn; no new service account, expanded token permission or service-account write was required. The key remains in separate owner-managed 1Password custody; its runtime ring and active identifier were supplied through protected Cloudflare `VAULT_KEYS` and `VAULT_ACTIVE_KEY_ID` secret bindings. An interrupted first secret operation was resolved by fresh provider read-back before continuing, without repeating a successful mutation.

The operator applied only reviewed `0005-aimharder-connection.sql`, once. Read-back confirmed the exact four connection columns, zero initial rows and an empty foreign-key check. Pinned Wrangler deployed the reviewed production bundle from integration `42929b0`. Fresh platform reads confirmed all ten binding names/types, the private `AccountConnection` SQLite namespace and its matching binding, preservation of the original seven auth/mail/Google bindings, disabled alternate origins and disabled observability. No initial migration was replayed. Wrangler reported a 4,551.37 KiB upload, 802.33 KiB gzip and 127 ms startup; these are deployment measurements, not request CPU, load or cost evidence.

All eleven configured-mail anonymous HTTPS checks passed without requesting mail. Both new connection routes returned 401 to anonymous requests. Maintained authorization metadata at `/.well-known/oauth-authorization-server/api/auth` retained the exact isolated issuer, S256 and refresh support without dynamic client registration. Fresh D1 comparison against the new pre-#74 baseline retained the owner's portal identity/profile, active verified administrator state, exactly one credential method and one Google method, and the existing unique provider-subject index and MCP generation ledger. No purchase, plan change, additional mail or sporting write occurred.

This establishes initial key custody and isolated schema/namespace/code activation. The subsequent owner connection and independent ciphertext inspection are recorded separately below. The later controlled rotation/recovery stage is recorded below; runtime CPU/load/cost and the later #69 features remain unverified. Synthetic restart/rotation evidence below is distinct from those subsequent deployed checks; the completed slice acceptance is recorded in the controlled recovery stage.

## Owner connection and ciphertext inspection (2026-10-19)

The owner connected their own AimHarder account through the signed-in deployed portal and reported that its status showed `connected`. This is the owner-reported portal outcome, distinct from the independent private operator checks that followed.

A read-only inspection selected only the verified admitted owner's connection and found exactly one encrypted row. The actual Web Crypto AES-256-GCM decrypt succeeded using the separately escrowed valid 32-byte key, the 12-byte nonce and authenticated ownership/revision/key-ID data. The decrypted payload had the expected structure and a pinned upstream identity. In-memory inspection of the serialized stored connection row found none of its actual username, password or key canaries. No decrypted payload, plaintext credential or key was persisted or emitted. Private hashes of configuration, pinned identity, revision and envelope were retained as the baseline for the controlled rotation/recovery comparison. Fresh D1 checks preserved the accepted portal identity/profile and credential/Google methods.

The operator requested a second independent owner-escrowed key in a separate Password item for the controlled platform rotation/recovery. The subsequent stage below records its use; the service account remains read-only. This connection/ciphertext evidence is distinct from that later operator exercise.

## Controlled platform rotation and runtime recovery (2026-10-19)

The owner saved a second independent base64-encoded 32-byte key in a separate Password item. Read-only 1Password access validated both keys and their independence; both escrow items remain retained. The operator first supplied both versions through protected `VAULT_KEYS`, then selected the new active ID through protected `VAULT_ACTIVE_KEY_ID`.

The actual `pnpm vault:prepare-rotation` command consumed only encrypted rows on stdin and keys through its private environment. Before applying its output, the operator reviewed the exact owned revision/old-envelope conditional SQL shape and bound the prepared artifact to its digest. Independent Web Crypto decryption matched the private configuration, pinned identity and semantic revision hashes. The conditional D1 application updated exactly one row; fresh inventory found no active connection row on the old key. A separate read-only decrypt/canary inspection confirmed unchanged configuration, pinned identity and semantic revision, with no actual credential/key canaries in the serialized stored row.

For the controlled runtime recovery, `VAULT_KEYS` was reloaded from the separately escrowed 1Password item with only the new key. Fresh rollout/settings read-back retained all ten intended bindings, the private SQLite account namespace, disabled alternate origins/logging and the accepted portal identity/profile plus credential/Google methods. All eleven configured-mail anonymous HTTPS checks passed again. No plaintext export, secret output, purchase, plan change or sporting write occurred.

An additional independent new-key-only Web Crypto decrypt matched the original accepted configuration, pinned identity and semantic revision hashes and confirmed zero active envelopes on the old key. Separately, the owner refreshed the signed-in portal after the new-key-only rollout and reported that the account was still `connected`, without resubmitting upstream credentials. This owner-reported public recovery outcome is distinct from the operator cryptographic/D1 checks. Together with the earlier connection, isolation and reviewed local evidence, these observations complete #74 acceptance for this slice.

This exercise does not restore a full D1 backup, test the later deletion/revocation-safe lifecycle restore or enforce the <=30-day backup policy. Old escrow keys are retained for historical ciphertext rather than declared safely disposable. CPU/load/cost and the remaining #69 features remain unverified.

## Local evidence (2026-10-19)

Historical: the connect, replace, password and disconnect forms named in this and the following sections no longer exist.

Seven public/operator journeys use the actual production portal entry, maintained sign-in/OAuth, SDK v2 over HTTP, real AimHarder client and workerd/D1/SQLite Durable Objects. External AimHarder HTTP is the only sporting substitute and unexpected outbound requests fail. Synthetic identities, credentials and keys are clearly artificial; no real account or provider is contacted.

Initial connection was red at HTTP 404, then passed with a different upstream email, verified own context and one-login cookie reuse. The gym-settings slice was red at missing route and invalid-zone behavior, then passed with explicit multi-gym default, confirmed/assumed zones and overlapping gym/boid isolation. Browser forms expose verified choices without credential echo, reject foreign Origin/invalid membership/zone and keep existing connection on unsupported replacement.

A held external response for account A does not block B. One expiry triggers one recovery; a second expiry stops. A later invalid login latches only A, while B retains its working cookie without a new login. Restart uses the pinned upstream numeric identity; a changed identity fails closed. Wrong keys and copying an authenticated envelope to another portal owner cause safe errors with no upstream request. Disposable D1/DO state actually persists across runtime disposal/recreation: the pinned Miniflare version uses `resourcePersistencePath`; ignored legacy persistence options were detected and corrected by the first restart assertion.

Review found that selected-gym query validation hid settings after a membership change. A new public regression was red at status 503 after restart with the saved default removed. Own-session verified discovery now returns current choices and an explicit selection-required form; the actual browser form repairs default/confirmed zone without credentials, while MCP keeps its original safe error until repair. A missing-selection form retry was also red before retaining the existing settings form. Foreign/removed gym selection and replacement still reject, and the other participant remains unaffected.

The separate operator exercise inspects synthetic encrypted rows in memory for plaintext credential/key canaries, then invokes the actual offline rotation command. Missing command was red before implementation. Conditional rewrap and active-key-only restart recover both public accounts; stale prepared SQL cannot overwrite a subsequent gym configuration. An empty ring fails closed without an upstream request. No plaintext database dump or secret output is retained. This is synthetic encryption/procedure evidence, not platform-secret escrow or deployed recovery evidence.

API research and existing sporting semantics are unchanged: no new external contract is inferred, and no upstream write was sent. The local stdio package keeps its entry point and eighteen public tools; the trusted client identity guard is used by the hosted account boundary. Full regression/check results are recorded in [validation](validation.md).

## Connection lifecycle synthetic evidence (2026-10-19)

Eight #81 public journeys use production portal/auth/OAuth, actual SDK HTTP, real client and persisted workerd/D1/SQLite account objects with synthetic external AimHarder HTTP. Replacement and password routes first failed at 404; an expired-password repair page failed before controls were added; multiple-membership replacement retry failed before preserving the replacement route. These now pass. Existing bearer authorization and portal subject survive verified identity replacement and password updates. Invalid password/identity changes preserve the current connection. Same-identity updates retain gym configuration across restart and reject old preparations.

A held preflight operation finishes only as the original account while replacement waits; another participant progresses independently. A held already-sent write gets original-account fresh read-back before queued disconnection completes. Duplicate/stale preparations cannot send, restart with a replacement returns protected original-target uncertainty without replacement sporting reads, and restart after disconnection neither logs in nor reads an upstream account or restores credentials. Exactly the separately confirmed synthetic write occurs in each in-flight journey. No live upstream or provider action, deployment, purchase or plan change was performed. Actual client/lifecycle acceptance remains #84. API research and local stdio contracts are unaffected.

After integrating the reviewed publication slice, an additional public journey holds an already-sent activity POST while replacement waits. Original-account matched own read-back finishes before replacement; the old unused publication preparation is invalid, restart recovery performs no replacement sporting reads, and disconnection retains explicit possible-send uncertainty without reposting. The targeted publication file passes all nineteen journeys, including this lifecycle case. After merging the reviewed eighteen-tool integration, Node 24.22.0 passes all 133 hosted tests in twelve files, hosted typecheck/build and the isolated 31-file/eighteen-tool package check with empty server stderr. The final browser-disconnection extension also passes the seven-test lifecycle file. All 140 local Markdown targets/anchors in the nine affected documents and complete committed-range whitespace check pass. Shared local source exactly equals the reviewed integration; its 471-test evidence is reused rather than repeated.

## Actual participant disconnection and same-account reconnection (2026-10-27)

The owner disconnected the controlled participant's AimHarder connection through the portal and subsequently reconnected the same owned AimHarder account. This is a bounded actual disconnection/reconnection journey, separate from the synthetic lifecycle tests above. The administrator and participant are distinct admitted portal identities but both link the same upstream account; this does not establish isolation of different upstream sporting data or replacement with another identity.

At baseline, after disconnection, after reconnection and after gym settings were restored, two existing isolated Hermes profiles each made one fresh guarded `get_account_context` call through maintained native discovery/registry dispatch. The participant changed from authenticated/accessible to `not-connected` and back to authenticated/accessible; the administrator remained authenticated/accessible throughout. Interactive authorization was suppressed, and there were no model calls, sporting preparations or executions. Each native child exited zero, returned maintained shutdown and was reaped without timeout; runtime and public profile configuration were preserved. No new consent was requested.

Independent read-only provider snapshots at all four stages scoped the two active, verified, invitation-admitted portal identities. The participant's stored connection disappeared and returned with a new revision; the administrator's connection revision remained unchanged. Both subjects' identity/admission/method facts and all client grant-core, consent and revocation ledgers were unchanged. Each snapshot used six provider metadata GETs and 16 D1 SELECT transports without selecting credential envelopes, token/cookie/password values or upstream identifiers; refresh-token rows were not queried. These comparisons complement native behavior but do not independently bind a specific native profile/token to a portal grant.

Reconnection initially returned `Europe/Madrid` as `assumed` for the participant, whereas its earlier context had been `user-confirmed`; the administrator's zone stayed confirmed. The owner then reported explicitly saving the participant's zone as `user-confirmed`. The initial assumed-zone observation is retained rather than rewritten as continuity. A fourth pair of fresh native context calls then confirmed `Europe/Madrid` as `user-confirmed` for both profiles, and a fourth provider snapshot preserved the same identity/client ledgers and administrator connection revision. This gives eight effective context reads and four provider snapshots in total.

The installed Hermes source was `5894e750c3dba980d43b25aa29e3958149ba2c61`; 66 selected runtime source seams were checked, not every transitive import. Pure controls covered 21 native projection/guard cases and 13 provider-comparison cases. The first private final-settings wrapper failed locally because a Path reader received pin-path strings, before creating a mode directory, child or network request. That failed attempt remains recorded. A new minimally adapted wrapper passed a RED/GREEN path regression and offline gates before the fresh final native/provider checks; no consumed mode was replayed, and no product defect or application fix is inferred.

This is a bounded direct registry/MCP harness observation, not a conversational, all-18-tool, raw-wire or protocol-wide acceptance test. Effective registry reads do not count unique wire RPCs, all HTTP requests or automatic client refreshes. No manual token/cache/TTL/clock operation was performed.

No live replacement with another upstream identity, same-identity password update, stale prepared-reference dispatch, browser-cookie/session continuity or denial, deletion, restore or physical erasure was tested. Preserved session counts are not browser continuity evidence. The runtime was not changed or redeployed, and no purchase or plan change occurred. Cost/capacity remains [owner-deferred](hosted-pilot-cost.md#owner-directed-deferral-2026-10-27), and #84/#69 remain open. See the [acceptance ledger](hosted-pilot-acceptance.md#actual-participant-disconnection-and-same-account-reconnection-2026-10-27).

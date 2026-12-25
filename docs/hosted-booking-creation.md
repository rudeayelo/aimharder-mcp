# Hosted confirmed booking creation

Current confirmation policy (2026-10-30): two independent [account preferences](write-confirmations.md) control confirmation for booking creation and activity publication, both enabled by default. Cancellation, late credit-loss and activity deletion confirmations remain mandatory. Exact preparation, fresh checks, role policy, single-use execution and no uncertain replay still apply.

Issue [#77](https://github.com/rudeayelo/aimharder-mcp/issues/77) adds the first complete remote sporting write and reusable account coordination. The [coordination ADR](adr/2026-10-19-confirmed-hosted-action-coordination.md) records the storage, dispatch and recovery decisions. The implementation was initially validated synthetically; the [October 21 actual Hermes checkpoint](#actual-hermes-booking-creation-2026-10-21) now confirms one separately authorized real booking.

## Actual Hermes booking creation (2026-10-21)

Actual parent **30255 exited 0**, with maintained Hermes child exit 0/reaped and no timeout. The remote OAuth profile/configuration and installed d4af4b0 client bytes were verified; no local `npx` server was substituted. The owner had confirmed the gym zone and the exact real action in a separate reply. Five requested registry calls covered context, one fresh preparation, one execution, upcoming bookings and schedule. Every material safe-preview field matched the original human-shown preview, excluding **only `expiresAt`**. The original reply remained bound to that exact intent; no newly shown expiry/confirmation is claimed. The expired reference was never loaded/replayed; the new reference stayed in memory, valid for at most two minutes and checked before dispatch.

The supported per-thread Hermes approval callback received **one request/one once approval**, consumed it and restored the prior callback, without session/permanent approval or changing untrusted mode. Execution returned **`confirmed` / observed state `booked`** for the exact target. A separate own-account upcoming read found one exact booked match; the complete schedule retained the target, but its projection does **not** establish account booking state. This is actual creation/read-back evidence; no cancellation was performed. Unique RPC, raw upstream response and credit balance/effect were not observed. No installed Hermes patch, server/client configuration change, new OAuth consent, direct store/cache/TTL/clock edit or automatic write replay occurred.

Earlier preparation-only parents **40128/15030 passed** without execution, but their references expired during the human handoff; the expiry guard stopped before any execute dispatch. **56678 remains exit 1**: one fresh material-matched preparation and one execute-registry call ended with an uncertain wrapper/`AssertionError`, no booked upcoming match, and the exact raw client error unretained. A provider journal SELECT within retention, a later zero-row recheck, matching deployment/admission and the mandatory pre-POST journal source support no upstream POST for that attempt; no raw egress trace was captured. The missing manual-driver approval callback was then reproduced by **synthetic** installed-client probe **6270 exit 0**: no callback reached no acquisition; a strict one-use callback reached a sentinel acquisition, with repeat/wrong-tool/wrong-server/unapproved/permanent approval denied and callbacks restored. That probe made no live RPC/network request and does not retroactively pass 56678. The later successful run used the supported callback, without an installed-client fix.

Private sanitized driver/run/client results and the root-reviewed 14-file digest manifest establish the actual pass. Booking details/identifiers remain private. The existing coordination, confirmation and API decisions are unchanged; no implementation or archive input changed. At that Hermes checkpoint, ChatGPT creation/cancellation and other action/lifecycle/cost gates remained open.

## Owner-reported ChatGPT creation (2026-10-21)

The later [manual ChatGPT creation checkpoint](hosted-pilot-acceptance.md#owner-reported-chatgpt-creation-with-native-read-back-2026-10-21) reports a ready/unbooked full preview, one created execution and booked upcoming read. Separate native context/upcoming reads corroborate one projected booked target, with no end time/date horizon. The actual new confirmation message, references, arguments, timestamps and wire were not captured; no independent POST count, ChatGPT subject binding or retention-fix attribution is inferred. Earlier failed checkpoints remain preserved. No cancellation is authorized; #84/#69 remain open.

## Participant journey

1. Authorize the MCP client and connect your own AimHarder account. No zone setup is needed: a gym without a stored zone uses the [service-selected `Europe/Madrid`](adr/2026-10-28-hosted-frontend-madrid-time-zone.md), still reported as `assumed`.
2. Call `prepare_booking_creation` with the existing exact class name, gym-local date/start/end time and optional verified gym. Inspect the full preview; missing, ambiguous, booked, waitlisted or unsupported targets receive no executable reference.
3. The client must show the exact gym/class/date/time and obtain one separate account-holder confirmation. Only then call `execute_booking_creation` with its fresh reference and `confirmed: true`. There is no additional credit-use acknowledgement.
4. Read the outcome. Fresh original-account schedule/upcoming reads determine confirmed, waitlisted, rejected or uncertain state; stale preflight sends nothing. An uncertain result requires manual inspection before any newly prepared action. No response or process failure causes automatic replay.

Failure to save post-send recovery details still attempts fresh original-account read-back and returns its honest result with a recovery-limit notice. Failure to save the final internal phase marker cannot discard a result already reconciled; the earlier durable dispatch fence still prevents replay. If response interpretation could not be saved, later restart recovery can be less conclusive than the response available now.

Both roles have booking creation without a feature switch. Existing [tool contracts](tools.md#prepare_booking_creation) and [API evidence limits](api-research.md#live-standard-open-box-cycle-2026-09-25) remain current. A synthetic `confirmed: true` is not evidence that a real person confirmed a real action; each live write still needs its exact separate confirmation.

## Consumption and interruption

The implemented [residency amendment](adr/2026-10-21-bounded-preparation-residency.md) adds a coalesced, cancellable actor hold through unused references' original two-minute expiry. Consumption, expiry or connection/client invalidation releases it; a restart still loses unused permission. The isolated [native comparison](validation.md#bounded-preparation-residency-native-comparison-2026-10-21) passes; the code-only test-pilot activation and native context are verified, with the later [manual ChatGPT creation observation](#owner-reported-chatgpt-creation-2026-10-21) and remaining client/action acceptance recorded separately. It adds no durable executable permission, TTL extension or automatic retry.

The actor owns the full client operation, encrypted connection and preparation binding. It durably consumes permission before execution preflight. A purpose-specific encrypted D1 journal records minimal original operation facts before any possible send. The last private dispatch guard checks active verified participant, current client/grant/generation and exact connection revision together, then checks expiry. The guard is per execution request; a reused client never carries an old MCP client's authorization permanently.

| Interruption or invalid use | Result |
| --- | --- |
| Foreign, expired, wrong-gym, old-revision or duplicate reference | No new booking request; fresh preparation required |
| Restart before dispatch facts exist | Lost preparation cannot execute |
| Durable dispatch fence before a send, or lost write response | Retained record permits original-account read-only reconciliation, never replay |
| Restart after a result but before its receipt | Read-only recovery may observe the current original target; no repeated write |
| Original identity/revision unavailable or read-back incomplete | Uncertain original outcome; no replacement-account read or secret restoration |
| Recovery record expired or missing | No execution permission and no proof that the earlier action was absent or undone |

Preparations expire after two minutes; expiry is checked again after held preflight/final authorization. Up to 32 preparations and 64 live recovery records are retained per account. Recovery records expire ten minutes after consumption and are purged by account alarms/request sweeps and trusted global maintenance. They contain encrypted original identity/membership/source/preview plus minimal denial/response-issue flags, never passwords, cookies or raw responses. Later lifecycle tickets must reuse this coordination instead of redirecting in-flight work to a new account. Cancellation, activity policies, replacement/disconnection, suspension/deletion and restore authority are not implemented by this ticket.

## Operator activation and key maintenance

Apply `hosted/migrations/0006-action-journal.sql` exactly once through the authorized D1 path before deploying this bundle. Existing migration-ledger limitations still apply; do not replay prior migrations. No additional Durable Object class, public maintenance route or operator impersonation capability is introduced. Schema/code activation, anonymous smoke and actual client compatibility are separate root-operator work.

After this schema is active, a connection-only export is insufficient for retiring a vault key. Privately inventory both tables through the established D1 operator path and supply the actual offline command with:

```json
{"connections":[],"actions":[]}
```

`connections` contains only `userId,revision,envelope`. `actions` contains only `userId,revision,referenceDigest,action,expires,facts`; `facts` may be null for consumed-before-send records. These examples contain no real data. Keep actual encrypted snapshots and prepared SQL private, outside the repository, and pass keys through the protected process environment as described in the [vault runbook](hosted-aimharder-connection.md#rotation-and-recovery).

`pnpm vault:prepare-rotation` accepts that object on stdin, purges records expired at preparation time and conditionally rewraps all supplied unexpired action envelopes under the new key. Its output includes `actionInventoryProvided: true` and `actionRows`. Legacy connection-array input still works and reports `actionInventoryProvided: false`; it cannot establish a complete key-retirement inventory. No keys or decrypted facts are emitted. The command performs no provider mutation.

Review/apply exact prepared SQL; independently read back conditional update counts and active key-ID inventory in **both** `portal_aimharder_connection.envelope` and non-null, unexpired `portal_action_journal.facts`. New/concurrent operations may require another fresh snapshot; completion preserves rotated ciphertext. Purge expired rows through trusted D1 maintenance and verify that they are absent before retiring the old runtime key. Retain old recovery escrow for encrypted backup copies that still require it. Verify active-key-only original-account public recovery; do not infer success from command output alone. Missing ciphertext/keys or expired facts must never become permission to repeat a write. Full backup restoration, independent deletion/revocation enforcement and at-most-30-day retention remain later acceptance.

## Synthetic validation

Twelve added journeys cross actual portal/OAuth and SDK v2 HTTP, production workerd/D1/SQLite account objects and the real shared upstream client. Only external AimHarder HTTP, fixture time and fault scheduling around real D1 writes are synthetic. They establish exact preview/strict confirmation, both roles, duplicate/foreign/wrong-gym/revision/eligibility/expiry safety, current revocation while preflight is held, independent accounts with overlapping source IDs, bounded one-write transport/denial/waitlist/incomplete branches, persistent restart at consumption/dispatch/result boundaries, original-identity recovery denial, explicit uncertainty after connection loss, retained rejection/conflict evidence after restart, TTL maintenance actual offline journal+connection rotation followed by active-key-only recovery, and post-send response-fact/terminal bookkeeping failures across confirmed/rejected/uncertain results. Encrypted inventory/output omit credential and original-target canaries. Every unexpected external request fails the harness.

The fault scheduler throws before/after real durable writes and then restarts the persisted runtime; it does not claim to kill an actual production process in a particular instruction. A zero-write test after an interruption is not evidence that an earlier real request was absent. At that synthetic implementation checkpoint, actual provider/client behavior and real-source comparison remained unobserved. The later [Hermes creation checkpoint](#actual-hermes-booking-creation-2026-10-21) adds one actual confirmed hosted booking without changing the upstream contract. The later [ChatGPT observation](#owner-reported-chatgpt-creation-2026-10-21) has manual evidence and uncaptured-confirmation limits; cost/load and remaining lifecycle gates stay separate. The historical separately confirmed 9NBC cycle remains independent API evidence.


## Default-off technical observations (#99, 2026-10-29)

Hosted booking callbacks classify the trusted account result before MCP
serialization and record one tool completion in the invocation-local telemetry
buffer. Ready preparations and confirmed executions are successful; missing,
ambiguous, already-booked/cancelled, waitlisted, unsupported, stale and refused
results are expected denials. A normal cancellation's pending credit-loss result
is a distinct denial requiring the existing separate confirmation. An uncertain
execution creates the static `HostedWriteUncertain` issue; it does not assert
that the booking or cancellation failed. Unknown variants create only a static
classifier issue.

The exporter receives no preview, action reference, target, reservation, account,
gym or sporting payload. Preparation and execution retain separate random
request traces. Collection remains disabled by default, uses the existing
bounded one-attempt delivery, and changes no confirmation, consumption, queue,
recovery or dispatch contract. See the [technical observation validation](validation.md#booking-tool-observations-99-2026-10-29)
for synthetic evidence and the separate deployment/acceptance limits.

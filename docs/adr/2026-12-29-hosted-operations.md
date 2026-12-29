# ADR: operating the hosted service

Status: accepted on 2026-12-29 for [#211](https://github.com/rudeayelo/aimharder-mcp/issues/211). It amends the [deletion and restoration decision](2026-10-19-independent-deletion-and-controlled-restoration.md) and the [one hosted environment decision](2026-12-27-one-hosted-environment-on-the-final-domain.md). The procedure is in the [operations guide](../hosted-operations.md).

## Context

Before inviting people, the live service was checked:

- **A restore could not be done.** The protocol requires zero leases, and 192 had been left behind since 2026-10-19. Cloudflare stops a request when its client disconnects, so the `finally` that released the lease never ran. A disposable Worker on Cloudflare reproduced it: 12 cancelled requests left 12 rows. With the same work also passed to `waitUntil`, 12 cancelled requests left none, with a plain and with a streamed answer.
- **Nothing ran the protocol.** Its steps were functions and SQL to execute by hand.
- **Every release rewrote its own scripts.**
- **D1 keeps 30 days of history, not 7,** because the account is on Workers Paid.

## Decision

- **Every lease is released, also when the client disconnects.** One shared function takes the lease, does the work and releases it, and gives all of it to `waitUntil`. Requests, account operations and the account object's alarm use it.
- **An abandoned lease can be discarded.** It is one taken more than one hour before, with the gate closed. This does not assume that its execution ended: the final authorization of every sporting action requires its own lease row, so without it that execution can no longer send anything to AimHarder. A portal form is not checked again after it is admitted. It could still write only if its body took over an hour to arrive, and that is accepted.
- **Backups are D1 Time Travel only.** No copies are exported. It covers a bad release, a bad migration and a mistaken deletion. It does not cover losing the Cloudflare account or deleting the database: then people are invited again, and their classes, bookings and activity are untouched because they live in AimHarder. An export would be one more copy of encrypted passwords to protect and to expire.
- **Restore points stay limited to the last seven days,** although D1 offers 30.
- **The 23-day cleanup deadline does not change, and the documented maximum does.** The data of a deleted account normally leaves the backups 30 days after the deletion. If the cleanup failed until its deadline, at most 53 days after it. The pages of the service say 60 days, a round number with some margin.
- **One command restores.** It runs the whole protocol over Wrangler's remote D1 bindings and can be interrupted and run again. It asks Cloudflare for the native restore once for each checkpoint. Before asking, it writes a mark in the application database, in the row the reconciliation uses at the end. The restored copy comes from an earlier moment and cannot have it, so the mark shows whether the restore happened, without a new table.
- **Time Travel gives a moment at or before the one asked for.** On the live databases, which are written every five minutes, there is a point every 1 to 5 minutes. A restore says so, and the ten minutes before the time asked for have to be good too: after the migration ledger was created, because an earlier point could have no tables, and outside every closed interval and every deletion not purged yet.
- **The identity links travel in the seal.** They are part of the latest state from before the restore, so they are kept with it in the database that is never restored, and deleted with it when the service opens. They are keyed digests and the key is in neither database. A private file on the operator's computer was rejected: it could be lost between two runs and had to be protected.
- **The deployed Worker erases the memory of deleted accounts.** The command has no access to the account objects, so it waits for the scheduled maintenance instead, and does not open while any erasure is pending.
- **One command releases,** with a check, a deploy and a rollback. It calls the pinned Wrangler and the smoke script and does not reimplement them.
- **Migrations only add.** A migration that removes or renames something the previous version uses goes in a later release, so rolling back the Worker is always possible without touching the database.
- **Wrangler's migration ledger is adopted** (`d1_migrations`). Migrations are applied with `wrangler d1 migrations apply`, not by hand.
- **LogNorth alerts the agent that operates the service.** Each alert opens an issue and a repeated one adds a comment. LogNorth also requests `/sign-in` every minute and alerts after three failures in a row. Both run on the same machine, so nothing arrives while it is down.
- **No gradual deployments and no separate test environment** for twenty people.

## Consequences

- A request whose client left now runs to its end, up to the platform's limit for `waitUntil`. It already did its work before; now it also finishes cleaning up.
- The release of a lease can still fail. That never replaces the result of the work, and the operator can discard the lease later.
- A restore keeps the service closed for at least one maintenance run, up to five minutes, and for up to an hour if a request crashed just before it.
- If the answer to the native restore is lost and the database shows no change, the operator finishes that one step by hand. The command prefers stopping to restoring twice.
- Only one run at a time may restore. If two run at once and one stalls during the whole native restore of the other, Cloudflare could be asked twice. This gap is accepted: the guide says to use one terminal only.
- The ledger has to be adopted once in the existing database, comparing the schema first.
- Losing the Cloudflare account loses the accounts of the service.

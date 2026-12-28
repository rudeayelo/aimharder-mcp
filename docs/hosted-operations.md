# Operating the hosted service

How to release, go back, restore, watch and pay for the hosted service at `https://aimdeeper.com`. This is the current procedure. What happened on each date is in the [environment record](hosted-test-environment.md), and the reasons are in the [operations decision](adr/2026-12-29-hosted-operations.md).

Releasing and restoring reach real accounts: do them only when the maintainer asks.

## Before the first command

Run everything from `hosted/`, with the root and hosted dependencies installed from their lockfiles. Both commands read two environment variables:

| Variable | Value |
| --- | --- |
| `HOSTED_CONFIG` | Absolute path of the private Wrangler config |
| `CLOUDFLARE_API_TOKEN` | Token of the Cloudflare account, with edit permission for Workers and D1 |

The private config is a copy of [`wrangler.test.example.jsonc`](../hosted/wrangler.test.example.jsonc) kept outside the checkout, readable only by the operator:

- Fill in the account, the two database IDs and `RECOVERY_AUTHORITY_ID`.
- Make `main`, `assets.directory` and `migrations_dir` absolute paths to the checkout you release from.
- List every plain-text setting in `vars`: a release replaces the deployed set with this one. `LOGNORTH_RELEASE` is not needed, because the command sets it to the commit.
- Keep both compatibility flags. Without `global_fetch_strictly_public`, authenticated MCP requests fail.

Secrets are never in the config. They stay on the Worker between releases. To add or replace one, run `pnpm exec wrangler secret put <NAME> --config "$HOSTED_CONFIG"`: it takes effect at once, with the code that is live. A secret that new code needs goes in before that release.

## Release

```sh
pnpm release:hosted check
pnpm release:hosted deploy
```

`check` changes nothing on Cloudflare. It builds the Worker, asks Wrangler for a dry run and prints the commit, the live version, the migrations to apply and the settings that would change. It refuses:

- uncommitted changes, or a commit that is not `origin/main`;
- a config that points to another checkout;
- a recovery gate that is not open;
- a database without a migration ledger.

`deploy` runs the same checks and then:

1. applies the pending migrations;
2. deploys, reads the deployment back and prints which bindings appeared or disappeared, by name and type;
3. runs the [smoke checks](hosted-test-environment.md#anonymous-smoke-checks), repeating them for up to two minutes while the new version spreads;
4. prints the exact command to go back.

If the smoke checks still fail, go back first and investigate later.

**Migrations only add.** The previous version has to keep working on the new schema. Removing or renaming something it uses goes in a later release.

### Adopt the migration ledger

Wrangler records applied migrations in the table `d1_migrations`. A database whose migrations were applied by hand does not have it, and `check` says so. This is done once. It is also needed after restoring to a moment from before the ledger existed.

1. Compare the live schema with the one the migrations produce. `diff` has to print nothing:

   ```sh
   SCHEMA="SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE '%_cf_%' AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations' ORDER BY type,name"
   EXPECTED=$(mktemp -d)
   pnpm exec wrangler d1 migrations apply AUTH_DB --local --persist-to "$EXPECTED" --config "$HOSTED_CONFIG"
   pnpm exec wrangler d1 execute AUTH_DB --local --persist-to "$EXPECTED" --config "$HOSTED_CONFIG" --json --command "$SCHEMA" | sed '/"meta"/,$d' > "$EXPECTED/expected.json"
   pnpm exec wrangler d1 execute AUTH_DB --remote --config "$HOSTED_CONFIG" --json --command "$SCHEMA" | sed '/"meta"/,$d' > "$EXPECTED/live.json"
   diff "$EXPECTED/expected.json" "$EXPECTED/live.json"
   ```

   If something differs, stop. When the only difference is what the newest migrations create, those are not applied yet: leave them out of the next step.
2. Create the ledger with the names that are already applied. This writes all the files in `migrations/`:

   ```sh
   NAMES=$(ls migrations | sed "s/.*/('&')/" | paste -sd,)
   pnpm exec wrangler d1 execute AUTH_DB --remote --config "$HOSTED_CONFIG" --command "CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL); INSERT INTO d1_migrations(name) VALUES $NAMES"
   ```
3. `pnpm release:hosted check` now lists only what is really pending.

## Go back to an earlier version

```sh
pnpm release:hosted rollback <version>
```

Every release ends by printing this command with the right version. It puts that version back, with its code, settings and secrets, and runs the smoke checks. It does not touch the database, which is why migrations only add.

The smoke checks are those of the current checkout. After going back, a check of something that version did not have fails, and that is expected.

## Restore the data

Restoring takes the accounts, invitations, settings and connections back to a moment of the last seven days. It is for a bad migration or a mistaken deletion. A bad release only needs a rollback.

It does not cover losing the Cloudflare account or the database itself. Then people are invited again; their classes, bookings and activity are in AimHarder.

While it runs, usually less than 15 minutes, the service answers «Something went wrong» to everybody. Afterwards:

- everybody signs in and connects their AI apps again;
- pending invitations stop working and have to be sent again;
- accounts deleted since then stay deleted, and suspensions, roles and permissions stay as they are now;
- somebody who joined after that moment is no longer a participant and needs a new invitation;
- somebody whose saved connection changed after that moment gets a new one by signing in.

```sh
pnpm restore 2026-01-31T09:30:00Z
```

Write the time with its time zone. Use a checkout of the commit that is live, so that the migrations match. The command checks that the time can be restored and asks you to type `restore` before it closes the service. Then, saying each step:

1. It closes the gate, discards the abandoned leases and waits for the requests in progress to finish.
2. It seals who has access now, and saves the identity links in `restore-identity-links.json`, next to the private config and readable only by its owner.
3. It records the restore point and asks Cloudflare, once, to restore `AUTH_DB`. `RECOVERY_DB` is never restored.
4. It applies the migrations that are newer than the restored data.
5. It waits for the next five-minute maintenance of the Worker, which removes the deleted accounts from the restored data.
6. It applies the seal, puts the identity links back and opens the service.
7. It deletes the file with the identity links.

**If it stops, run it again with the same time.** It continues where it was. The service stays closed meanwhile. It never asks Cloudflare for the same restore twice: if the answer did not arrive, it says what the database shows and what to look at in the dashboard.

A lease is abandoned when it was taken more than one hour before and the gate is closed. So a request that crashed just before the restore can keep it waiting for up to an hour.

### Check it afterwards

- `pnpm smoke:test-environment` passes.
- An administrator signs in and sees the expected people in **Administration**.
- An AI app that was connected before is refused until it is authorized again.
- `restore-identity-links.json` is gone.

### The identity links were lost

Without that file, somebody whose saved connection the restore removed has no way in, and `owner:prepare` does not help as it is: the database allows one administrator invitation ever, and the used one is still there.

If nothing was restored yet, run the command again: it saves them again. If the data was already restored, the last resort needs the maintainer's decision. After the cleanup and before opening, turn the used invitation into an ordinary one (`UPDATE portal_invitation SET role='user' WHERE role='admin'`), give the SQL that `owner:prepare` writes another ID and apply it, for an address nobody uses here. That makes a **new** administrator account, without the settings of the old one, which stays active until the new one suspends it. The other people affected need new invitations.

### A cleanup is overdue

The maintenance has 23 days to remove the data of a deleted account from the live database. If it misses that deadline, the incident is recorded for good and the service refuses to open after a restore, because the promise about backups may be broken. There is no command to clear it. Tell the maintainer, with the last successful maintenance and what failed.

## Alerts

**Pending: the alert channel is being set up separately.** The design is:

- LogNorth sends each alert to the agent that operates the service.
- LogNorth requests `/sign-in` every minute, so a service that does not answer raises an alert.

What an alert can mean, by its code:

| Code | Meaning | What to do |
| --- | --- | --- |
| `RECOVERY_UNAVAILABLE` | The gate is closed or `RECOVERY_DB` does not answer; everybody gets 503 | Expected during a restore. Otherwise look at D1 in the Cloudflare dashboard |
| `MAINTENANCE_MAIN_FAILED` | A maintenance run could not finish | It retries every five minutes. Investigate if it repeats |
| `MAINTENANCE_MEMORY_FAILED` | A deleted account is still in the memory of the service | The same |
| `MAINTENANCE_OVERDUE` | A deleted account passed its 23 days | See [A cleanup is overdue](#a-cleanup-is-overdue) |

Nothing detects that the maintenance stopped running altogether. The [observability guide](hosted-observability.md) lists every event.

## Cost

About EUR 7.20 a month, under the EUR 10 target. The [cost page](hosted-pilot-cost.md) has the breakdown and the measured use.

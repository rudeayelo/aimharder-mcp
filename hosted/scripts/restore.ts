// pnpm restore <time>: takes the hosted service back to a moment of the last seven days. Guide: ../docs/hosted-operations.md
// Every step reads the databases to know whether it is done, so a run that stops is continued by the next one.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { getPlatformProxy } from 'wrangler';
import type { HostedEnvironment } from '../src/auth.ts';
import { authorizeRestorePoint, cleanRestorePoint, closeRecovery, discardAbandonedLeases, openRecovery, reconcileRecovery, recoveryHead, RESTORE_POINT_MARGIN, sealRecovery } from '../src/recovery-operator.ts';
import { pendingMigrations, privateConfig, redact, run, Stop, wrangler } from './release.ts';

export interface Restoring {
  env: HostedEnvironment;
  targetAt: number;
  /** Cloudflare's D1 Time Travel for the application database. */
  timeTravel: { bookmarkAt(time: number): Promise<string>; restore(bookmark: string): Promise<void> };
  migrate(): Promise<void>;
  confirm(): Promise<boolean>;
  say(line: string): void;
  /** About ten seconds between two looks at something that takes time. */
  pause(): Promise<void>;
}

const overdue = 'The data of a deleted account passed its cleanup deadline, so the service could not reopen after a restore. See «A cleanup is overdue» in docs/hosted-operations.md.';
const moment = (time: number) => new Date(time).toISOString();

export async function restoreService({ env, targetAt, timeTravel, migrate, confirm, say, pause }: Restoring): Promise<void> {
  const recovery = env.RECOVERY_DB!, application = env.AUTH_DB;
  const query = async (sql: string) => (await application.prepare(sql).all<Record<string, unknown>>()).results;
  const authorized = (checkpoint: string) => recovery.prepare('SELECT bookmark,targetAt FROM recovery_restore WHERE checkpoint=?').bind(checkpoint).first<{ bookmark: string; targetAt: number }>();
  /**
   * The native restore leaves no trace of its own, so the application database carries a mark before it:
   * the restored copy, from an earlier moment, cannot have it. It uses the row that the reconciliation
   * writes at the end, with the current epoch, which reopening refuses. It goes from «authorized» to «requested»
   * once, so of two runs at the same time only one asks Cloudflare.
   */
  const markAuthorized = (epoch: number, checkpoint: string) => application.prepare(`INSERT INTO portal_recovery_checkpoint(id,epoch,checkpoint,auditId) VALUES (1,?,?,'authorized')
    ON CONFLICT(id) DO UPDATE SET epoch=excluded.epoch,checkpoint=excluded.checkpoint,auditId=excluded.auditId WHERE portal_recovery_checkpoint.checkpoint<>excluded.checkpoint`).bind(epoch, checkpoint).run();
  const markRequested = async (checkpoint: string) => (await application.prepare("UPDATE portal_recovery_checkpoint SET auditId='requested' WHERE id=1 AND checkpoint=? AND auditId='authorized'").bind(checkpoint).run()).meta.changes === 1;
  const marked = async (checkpoint: string) => {
    const row = await application.prepare('SELECT auditId FROM portal_recovery_checkpoint WHERE id=1 AND checkpoint=?').bind(checkpoint).first<{ auditId: string }>();
    return row?.auditId === 'authorized' || row?.auditId === 'requested' ? row.auditId : null;
  };
  const maintenance = async () => {
    const last = () => recovery.prepare('SELECT lastAttemptAt,status FROM recovery_watchdog WHERE id=1').first<{ lastAttemptAt: number; status: string }>();
    const before = (await last())?.lastAttemptAt;
    say('Waiting for the next maintenance run of the deployed service (every five minutes), which removes deleted accounts from the restored data.');
    for (let look = 0; look < 90; look++) {
      await pause();
      const now = await last();
      if (now?.status === 'overdue') throw new Stop(`${overdue} The service stays closed.`);
      if (now && now.lastAttemptAt !== before && now.status === 'ok') return;
    }
    throw new Stop('No maintenance run finished well in 15 minutes. The service stays closed. Check that the scheduled runs of the Worker work, then run this command again.');
  };

  let head = await recoveryHead(env);
  const open = head.gate === 'open';
  if (open && await recovery.prepare('SELECT checkpoint FROM recovery_restore WHERE targetAt=?').bind(targetAt).first())
    return say('The restore to that time had already finished and the service is open. Nothing was changed. Check it with the list in docs/hosted-operations.md.');
  if (!open) say('The service is already closed. Continuing.');
  // Until the restore point is recorded, the time can still change, so every run checks it and asks.
  const requireClean = async (state: string) => {
    if (!await cleanRestorePoint(env, targetAt)) throw new Stop(`The service cannot go back to that time. It has to be in the last seven days, not while the service was closed for a restore, nor while a deleted account was still being removed, nor in the ten minutes after either: Cloudflare gives a moment that can be a few minutes before. ${state}`);
  };
  if (!await authorized(head.checkpoint)) {
    const state = open ? 'Nothing was changed.' : 'The service stays closed. It opens again only by finishing a restore.';
    if (await recovery.prepare("SELECT userId FROM recovery_deleted WHERE status='overdue' LIMIT 1").first()) throw new Stop(`${overdue} ${state}`);
    await requireClean(state);
    // Before the ledger there may be no tables at all.
    const since = await pendingMigrations(query) && Number((await query('SELECT MIN(unixepoch(applied_at))*1000 AS since FROM d1_migrations'))[0]?.since);
    if (!since) throw new Stop(`The database has no migration ledger, so it cannot be restored: nothing would say which migrations the restored data needs. Follow «Adopt the migration ledger» in docs/hosted-operations.md. ${state}`);
    if (targetAt < since + RESTORE_POINT_MARGIN) throw new Stop(`The service cannot go back to that time. Cloudflare gives a moment that can be a few minutes before, and the migration ledger exists only since ${moment(since)}. Use a time after ${moment(since + RESTORE_POINT_MARGIN)}. ${state}`);
    await timeTravel.bookmarkAt(targetAt);
    say(`The service will go back to ${moment(targetAt)}, or a few minutes before: Cloudflare gives the closest earlier moment it keeps. What people changed here since then is lost; AimHarder keeps its classes, bookings and activity.`);
    say('It is closed to everybody until this ends, usually less than 15 minutes. Then everybody signs in again and connects their AI apps again.');
    if (!await confirm()) throw new Stop(state);
  }

  // A deletion that was already admitted changes the checkpoint until the last lease ends, so it is read again after that.
  await closeRecovery(env, head.checkpoint);
  say('The service is closed.');
  for (let waiting = false; ; waiting = true) {
    const { discarded } = await discardAbandonedLeases(env);
    if (discarded) say(`Abandoned leases discarded: ${discarded}.`);
    const active = (await recovery.prepare('SELECT COUNT(*) AS n FROM recovery_lease').first<{ n: number }>())!.n;
    if (!active) break;
    if (!waiting) say(`Waiting for ${active} requests to finish. One that crashed is discarded an hour after it started.`);
    await pause();
  }
  head = await recoveryHead(env);
  const { checkpoint, epoch } = head;

  if (!await authorized(checkpoint)) {
    // The wait can take an hour, and the time may have left the last seven days.
    await requireClean('The service is closed. Run this command again with a later time.');
    if (!await recovery.prepare('SELECT checkpoint FROM recovery_snapshot WHERE checkpoint=?').bind(checkpoint).first()) await sealRecovery(env, checkpoint);
    say('Sealed who has access now and how they sign in.');
    await markAuthorized(epoch, checkpoint);
    await authorizeRestorePoint(env, checkpoint, await timeTravel.bookmarkAt(targetAt), targetAt);
  }
  const restore = (await authorized(checkpoint))!;
  if (restore.targetAt !== targetAt) throw new Stop(`The restore that was started goes back to ${moment(restore.targetAt)}. Run this command again with that time.`);

  const before = await marked(checkpoint);
  const notRestored = (what: string) => new Stop([
    `${what} The database still has its later data. This command never asks twice. The service stays closed.`,
    'Look at Time Travel of that database in the Cloudflare dashboard. If no restore is running there, do it by hand, and then run this command again:',
    `  pnpm exec wrangler d1 time-travel restore AUTH_DB --config "$HOSTED_CONFIG" --bookmark ${restore.bookmark}`,
  ].join('\n'));
  if (before === 'requested') throw notRestored('An earlier run stopped while it asked Cloudflare to restore the database, so Cloudflare may have been asked or not.');
  if (before === 'authorized') {
    if (!await markRequested(checkpoint)) throw new Stop('Another run of this command is asking Cloudflare to restore the database. Let that one finish.');
    say('Asking Cloudflare to restore the database.');
    const failure = await timeTravel.restore(restore.bookmark).then(() => null, error => redact(String(error)));
    if (await marked(checkpoint)) throw notRestored(failure ? `Cloudflare was asked to restore the database and it failed: ${failure}.` : 'Cloudflare confirmed the restore, but it does not show.');
    if (failure) throw new Stop('Cloudflare did not confirm the restore, but the database already has its earlier data. Look at Time Travel of that database in the Cloudflare dashboard and, when no restore is running, run this command again to continue.');
  }
  say(`The database has its data from ${moment(targetAt)}, or a few minutes before.`);

  const pending = await pendingMigrations(query);
  if (!pending) throw new Stop('The restored data is from before the migration ledger. Follow «Adopt the migration ledger» in docs/hosted-operations.md and run this command again.');
  if (pending.length) {
    say(`Applying the migrations since then: ${pending.join(', ')}.`);
    await migrate();
  }
  await maintenance();
  await reconcileRecovery(env, checkpoint);
  say('Deleted accounts, suspensions, roles and identity links are as they were before the restore.');
  while ('memoryPending' in await openRecovery(env, checkpoint)) {
    say('The service still holds a deleted account in memory.');
    await maintenance();
  }
  say('The service is open. Check it with the list in docs/hosted-operations.md.');
}

/** Only what the restore needs of the private config, with both databases remote: without `remote`, Wrangler would open empty local ones. */
async function main([time, ...rest]: string[]) {
  const targetAt = /T.*(Z|[+-]\d\d:\d\d)$/.test(time ?? '') ? Date.parse(time!) : NaN;
  if (rest.length || Number.isNaN(targetAt)) throw new Stop('Use: pnpm restore <time>, with its time zone, for example 2026-01-31T09:30:00Z');
  Object.assign(process.env, { WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG: 'error', WRANGLER_WRITE_LOGS: 'false' });
  const { configPath, account_id, vars, d1_databases } = privateConfig();
  const [auth, authority] = ['AUTH_DB', 'RECOVERY_DB'].map(binding => d1_databases.find((database: { binding: string }) => database.binding === binding));
  if (!account_id || !vars.RECOVERY_AUTHORITY_ID || !auth?.database_id || !authority?.database_id || auth.database_id === authority.database_id)
    throw new Stop('The private config needs account_id, RECOVERY_AUTHORITY_ID and two different databases, AUTH_DB and RECOVERY_DB.');
  const timeTravel = async (method: string, path: string) => {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account_id}/d1/database/${auth.database_id}/time_travel/${path}`, { method, headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } });
    const answer = await response.json() as { success: boolean; result: { bookmark?: string }; errors?: { message: string }[] };
    if (!answer.success || !answer.result.bookmark) throw new Error(`Cloudflare Time Travel answered ${response.status}: ${answer.errors?.map(error => error.message).join('; ')}`);
    return answer.result.bookmark;
  };
  const directory = await mkdtemp(join(tmpdir(), 'hosted-restore-'));
  try {
    const bindings = join(directory, 'wrangler.json');
    await writeFile(bindings, JSON.stringify({ name: 'hosted-restore', account_id, compatibility_date: '2026-10-12', compatibility_flags: ['nodejs_compat'],
      d1_databases: [auth, authority].map(({ binding, database_name, database_id }) => ({ binding, database_name, database_id, remote: true })) }), { mode: 0o600 });
    const proxy = await getPlatformProxy<HostedEnvironment>({ configPath: bindings, persist: false });
    try {
      await restoreService({
        env: { ...proxy.env, RECOVERY_AUTHORITY_ID: String(vars.RECOVERY_AUTHORITY_ID) }, targetAt,
        timeTravel: { bookmarkAt: at => timeTravel('GET', `bookmark?timestamp=${encodeURIComponent(moment(at))}`), restore: async bookmark => { await timeTravel('POST', `restore?bookmark=${encodeURIComponent(bookmark)}`); } },
        migrate: async () => { wrangler(run, configPath!, 'd1', 'migrations', 'apply', 'AUTH_DB', '--remote'); },
        confirm: async () => {
          const prompt = createInterface({ input: process.stdin, output: process.stdout });
          try { return await prompt.question('Type «restore» to close the service and continue: ') === 'restore'; } finally { prompt.close(); }
        },
        say: line => console.info(line),
        pause: () => new Promise(done => setTimeout(done, 10_000)),
      });
    } finally { await proxy.dispose(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}

if (process.argv[1]?.endsWith('/restore.mjs')) try { await main(process.argv.slice(2)); } catch (error) {
  console.error(error instanceof Stop ? error.message : `The command stopped: ${redact(String(error))}\nRun it again with the same time to continue.`);
  process.exitCode = 1;
}

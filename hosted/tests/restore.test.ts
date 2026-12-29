// `pnpm restore` against two real local D1 databases. Only Cloudflare's Time Travel, the deployed Worker's
// scheduled maintenance and the operator's answer are played by the test.
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import type { HostedEnvironment } from '../src/auth.js';
import { maintainDeletedAccounts } from '../src/recovery-maintenance.js';
import { recordDeletedMemoryErased } from '../src/recovery-authority.js';
import { restoreService } from '../scripts/restore.ts';
import { initializeTestRecovery } from './recovery-fixture.js';

const minute = 60_000, newest = '0011-self-registered-apps.sql';
let miniflare: Miniflare, real: HostedEnvironment;
type Copy = { db: D1Database; tables: { name: string; rows: Record<string, unknown>[] }[] };
/** The application database at the restore point, and both databases just before the restore. */
let earlier: Copy, latest: Copy[];
let restorePoint = 0, targetAt = 0, nativeRestores = 0, memoryErased = false;
const output: string[] = [];

async function copy(db: D1Database): Promise<Copy> {
  const names = (await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'sqlite_%'").all<{ name: string }>()).results;
  return { db, tables: await Promise.all(names.map(async ({ name }) => ({ name, rows: (await db.prepare(`SELECT * FROM "${name}"`).all<Record<string, unknown>>()).results }))) };
}
async function putBack({ db, tables }: Copy) {
  await db.batch([db.prepare('PRAGMA defer_foreign_keys=ON'), ...tables.map(({ name }) => db.prepare(`DELETE FROM "${name}"`)),
    ...tables.filter(({ rows }) => rows.length).map(({ name, rows }) => { const columns = Object.keys(rows[0]!);
      return db.prepare(`INSERT INTO "${name}" (${columns.map(key => `"${key}"`).join()}) SELECT ${columns.map(key => `value->>'${key}'`).join()} FROM json_each(?)`).bind(JSON.stringify(rows)); })]);
}

beforeAll(async () => {
  miniflare = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default {}', compatibilityDate: '2026-10-12', d1Databases: ['AUTH_DB', 'RECOVERY_DB'] }));
  await initializeTestRecovery(miniflare);
  real = { AUTH_DB: await miniflare.getD1Database('AUTH_DB'), RECOVERY_DB: await miniflare.getD1Database('RECOVERY_DB'), RECOVERY_AUTHORITY_ID: 'synthetic-authority' } as unknown as HostedEnvironment;
  const files = (await readdir('migrations')).sort();
  for (const file of files) await (real.AUTH_DB as D1Database).exec((await readFile(`migrations/${file}`, 'utf8')).replaceAll('\n', ' '));
  await real.AUTH_DB.exec('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
  await real.AUTH_DB.batch(files.map(file => real.AUTH_DB.prepare("INSERT INTO d1_migrations(name,applied_at) VALUES (?,datetime('now','-3 days'))").bind(file)));
  await seed();
});
afterAll(async () => { await miniflare?.dispose(); });

async function admit(user: string, role: string) {
  await real.AUTH_DB.batch([
    real.AUTH_DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,1,1,1)').bind(user, user, `${user}@example.invalid`),
    real.AUTH_DB.prepare("INSERT INTO portal_invitation(id,email,tokenDigest,expiresAt,role,createdAt,acceptedAt,acceptedUserId) VALUES (?,?,?,1,?,1,1,?)").bind(`invitation-${user}`, `${user}@example.invalid`, `digest-${user}`, role, user),
    real.AUTH_DB.prepare('INSERT INTO portal_participant(userId,invitationId,role,admittedAt) VALUES (?,?,?,1)').bind(user, `invitation-${user}`, role),
    real.AUTH_DB.prepare('INSERT INTO portal_aimharder_identity VALUES (?,?,?)').bind(user, `identity-${user}`, `old-email-${user}`),
    real.AUTH_DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES (?,9999999999999,?,1,1,?)").bind(`session-${user}`, `token-${user}`, user),
  ]);
}
/** At the restore point: three people. Since then: one changed email, one was suspended, one deleted the account and one joined. */
async function seed() {
  restorePoint = Date.now() - 60 * minute;
  for (const [user, role] of [['person-admin', 'admin'], ['person-suspended', 'user'], ['person-deleted', 'user']] as const) await admit(user, role);
  // Apps register themselves, so there can be many. One of them was disabled later.
  await real.AUTH_DB.prepare("INSERT INTO oauthClient(id,clientId,redirectUris,disabled) SELECT 'client-'||value,'app.'||value,'[]',0 FROM json_each(?)").bind(JSON.stringify([...Array(101).keys()])).run();
  earlier = await copy(real.AUTH_DB);
  earlier.tables.find(table => table.name === 'd1_migrations')!.rows.pop();
  await admit('person-late', 'user');
  await real.AUTH_DB.batch([
    real.AUTH_DB.prepare("UPDATE portal_aimharder_identity SET emailDigest='new-email' WHERE userId='person-admin'"),
    real.AUTH_DB.prepare("UPDATE portal_participant SET status='suspended',accessGeneration=1 WHERE userId='person-suspended'"),
    real.AUTH_DB.prepare("UPDATE oauthClient SET disabled=1 WHERE clientId='app.7'"),
    real.AUTH_DB.prepare("DELETE FROM portal_participant WHERE userId='person-deleted'"), real.AUTH_DB.prepare("DELETE FROM user WHERE id='person-deleted'"),
  ]);
  const deletedAt = Date.now() - 30 * minute;
  await real.RECOVERY_DB!.batch([
    real.RECOVERY_DB!.prepare("INSERT INTO recovery_deleted(userId,deletedAt,cleanupDeadline,purgePending,purgedAt,status) VALUES ('person-deleted',?,?,0,?,'cleaned')").bind(deletedAt, deletedAt + 23 * 86400000, deletedAt),
    real.RECOVERY_DB!.prepare("INSERT INTO recovery_invitation VALUES ('invitation-person-deleted','person-deleted')"),
    real.RECOVERY_DB!.prepare("INSERT INTO recovery_lease VALUES ('crashed',0,?),('still-running',0,?)").bind(Date.now() - 90 * minute, Date.now()),
  ]);
  latest = [await copy(real.AUTH_DB), await copy(real.RECOVERY_DB!)];
}
beforeEach(startAgain);
async function startAgain() {
  await Promise.all(latest.map(putBack));
  targetAt = restorePoint; nativeRestores = 0; memoryErased = false; output.length = 0;
}

/** One run of the command. Each change it makes leaves a new state behind, and the process stops in the `stopAt`th one: before the operation that follows the change. */
async function runOnce({ stopAt = Infinity, loseAnswer = false, refuse = false, confirmed = true } = {}): Promise<{ stopped: boolean; error?: string }> {
  let states = 0, changed = true, stopped = false;
  const step = <T>(operation: () => Promise<T>, changes = true): Promise<T> => {
    if (stopped || changed && ++states === stopAt) { stopped = true; return Promise.reject(new Error('The process stopped')); }
    changed = changes;
    return operation();
  };
  type Wrapped = { inner: D1PreparedStatement };
  const statement = (inner: D1PreparedStatement): unknown => ({ inner, bind: (...values: unknown[]) => statement(inner.bind(...values)), run: () => step(() => inner.run()), all: () => step(() => inner.all(), false), first: () => step(() => inner.first(), false) });
  const database = (db: D1Database) => ({ prepare: (sql: string) => statement(db.prepare(sql)), batch: (list: unknown[]) => step(() => db.batch((list as Wrapped[]).map(({ inner }) => inner))) }) as unknown as D1Database;
  try {
    await restoreService({
      env: { ...real, AUTH_DB: database(real.AUTH_DB), RECOVERY_DB: database(real.RECOVERY_DB!) }, targetAt,
      timeTravel: {
        bookmarkAt: time => step(async () => `bookmark-of-${time}`, false),
        restore: bookmark => step(async () => { expect(bookmark).toBe(`bookmark-of-${targetAt}`); if (refuse) throw new Error('Cloudflare Time Travel answered 403: not allowed'); await nativeRestore(); if (loseAnswer) throw new Error('No answer'); }),
      },
      migrate: () => step(async () => { await real.AUTH_DB.prepare('INSERT INTO d1_migrations(name) VALUES (?)').bind(newest).run(); }),
      confirm: () => step(async () => confirmed),
      say: line => output.push(line),
      // Time passes: the last request ends and the deployed Worker runs its maintenance. It erases memory late: only once the command has reconciled and wants to open.
      pause: () => step(async () => {
        await real.RECOVERY_DB!.prepare("DELETE FROM recovery_lease WHERE id='still-running'").run();
        const { memoryPurgeSubjects } = await maintainDeletedAccounts(real);
        if (await real.RECOVERY_DB!.prepare('SELECT auditId FROM recovery_projection_audit WHERE completedAt IS NOT NULL').first()) for (const subject of memoryPurgeSubjects) { memoryErased = true; await recordDeletedMemoryErased(real, subject); }
      }),
    });
    return { stopped };
  } catch (error) { output.push((error as Error).message); return { stopped, error: (error as Error).message }; }
}
async function nativeRestore() { nativeRestores++; await putBack(earlier); }
const gate = async () => (await real.RECOVERY_DB!.prepare('SELECT gate FROM recovery_head').first<{ gate: string }>())!.gate;

async function expectRestored() {
  expect(await gate()).toBe('open');
  expect(nativeRestores).toBe(1);
  // The deleted person did not come back, nor the one the restore point does not have.
  expect((await real.AUTH_DB.prepare('SELECT userId,role,status FROM portal_participant ORDER BY userId').all()).results).toEqual([
    { userId: 'person-admin', role: 'admin', status: 'active' }, { userId: 'person-suspended', role: 'user', status: 'suspended' }]);
  // They sign in with what they had just before the restore, and every old session ended.
  expect((await real.AUTH_DB.prepare('SELECT userId,emailDigest FROM portal_aimharder_identity ORDER BY userId').all()).results).toEqual([
    { userId: 'person-admin', emailDigest: 'new-email' }, { userId: 'person-suspended', emailDigest: 'old-email-person-suspended' }]);
  expect((await real.AUTH_DB.prepare('SELECT id FROM session').all()).results).toEqual([]);
  expect((await real.AUTH_DB.prepare('SELECT clientId FROM oauthClient WHERE disabled').all()).results).toEqual([{ clientId: 'app.7' }]);
  expect((await real.AUTH_DB.prepare('SELECT name FROM d1_migrations').all()).results).toHaveLength((await readdir('migrations')).length);
  // It reopened only after the deployed Worker erased the deleted person's memory.
  expect(memoryErased).toBe(true);
  // The seal, which has the keyed digests of the links, is gone.
  expect(await real.RECOVERY_DB!.prepare('SELECT checkpoint FROM recovery_snapshot').first()).toBeNull();
  expect(output.join('\n')).not.toMatch(/person-|@|email-|identity-p|synthetic/);
}

test('the restore can stop after any of its changes and the next run finishes it, with one native restore', async () => {
  let finished = false, byHand = 0;
  for (let stopAt = 1; !finished; stopAt++) {
    await startAgain();
    finished = !(await runOnce({ stopAt })).stopped;
    if (!finished && await gate() === 'open' && nativeRestores) {
      // It stopped with everything done. Run again, it says so and does not ask.
      expect(await runOnce({ confirmed: false })).toEqual({ stopped: false });
      expect(output.at(-1)).toContain('finished');
    } else if (!finished) {
      const next = await runOnce();
      // Asked and not answered: the command leaves the only native restore to the operator, and then goes on.
      if (next.error) { expect(next.error, `stopped in state ${stopAt}`).toContain('do it by hand'); byHand++; await nativeRestore(); expect(await runOnce()).toEqual({ stopped: false }); }
    }
    await expectRestored().catch((error: Error) => { error.message = `Stopped in state ${stopAt}: ${error.message}`; throw error; });
  }
  expect(byHand).toBe(1);
}, 120_000);

test('a restore whose answer is lost stops, says what the database shows and is not asked for again', async () => {
  expect((await runOnce({ loseAnswer: true })).error).toContain('did not confirm the restore, but the database already has its earlier data');
  expect(await gate()).toBe('closed');
  expect(await runOnce()).toEqual({ stopped: false });
  await expectRestored();
});

test('of two runs that continue the same restore at once, only one asks Cloudflare', async () => {
  let stopAt = 1;
  // Up to the first state in which the restore point is recorded and Cloudflare was not asked.
  do { await startAgain(); await runOnce({ stopAt: stopAt++ }); } while (!await real.RECOVERY_DB!.prepare('SELECT checkpoint FROM recovery_restore').first());
  const runs = await Promise.all([runOnce(), runOnce()]);
  expect(nativeRestores).toBe(1);
  expect(runs.map(run => run.error).filter(Boolean)).toEqual([expect.stringContaining('Another run')]);
  await expectRestored();
});

test('a restore that Cloudflare refuses stops with its reason', async () => {
  expect((await runOnce({ refuse: true })).error).toContain('Cloudflare Time Travel answered 403: not allowed');
  expect(await gate()).toBe('closed');
});

test('a restore that would leave an administrator without a way to sign in does not finish', async () => {
  await real.AUTH_DB.prepare("DELETE FROM portal_aimharder_identity WHERE userId='person-admin'").run();
  expect((await runOnce()).error).toContain('administrator');
  expect(await gate()).toBe('closed');
  expect(await real.AUTH_DB.prepare('SELECT epoch FROM portal_recovery_checkpoint').first()).toBeNull();
});

test('a closed service with no restore recorded yet still asks before it goes back to the time given', async () => {
  let stopAt = 1;
  do { await startAgain(); await runOnce({ stopAt: stopAt++ }); } while (await gate() === 'open');
  targetAt = restorePoint - minute;
  expect((await runOnce({ confirmed: false })).error).toContain('stays closed');
  targetAt = Date.now() - 8 * 86400000;
  expect((await runOnce()).error).toContain('last seven days');
  expect(nativeRestores).toBe(0);
  targetAt = restorePoint;
  expect(await runOnce()).toEqual({ stopped: false });
  await expectRestored();
});

test('a time that cannot be restored, an overdue cleanup, or an operator who does not confirm, leaves the service open', async () => {
  targetAt = Date.now() - 8 * 86400000;
  expect((await runOnce()).error).toContain('last seven days');
  targetAt = restorePoint;
  expect((await runOnce({ confirmed: false })).error).toBe('Nothing was changed.');
  // Time Travel can give a moment some minutes before the one asked for: here, one from before an old deletion was purged…
  const purged = (at: number) => real.RECOVERY_DB!.prepare('UPDATE recovery_deleted SET deletedAt=?,purgedAt=?').bind(restorePoint - 48 * 60 * minute, at).run();
  await purged(restorePoint - 9 * minute);
  expect((await runOnce()).error).toContain('few minutes before');
  await purged(restorePoint - 11 * minute);
  expect((await runOnce({ confirmed: false })).error).toBe('Nothing was changed.');
  // …one while the service was closed for another restore…
  await real.RECOVERY_DB!.prepare('INSERT INTO recovery_interval(epoch,closedAt,openedAt) VALUES (99,?,?)').bind(restorePoint - 30 * minute, restorePoint - 9 * minute).run();
  expect((await runOnce()).error).toContain('few minutes before');
  await startAgain();
  // …or one without the tables.
  await real.AUTH_DB.prepare("UPDATE d1_migrations SET applied_at=datetime(?,'unixepoch')").bind(Math.floor((restorePoint - 9 * minute) / 1000)).run();
  expect((await runOnce()).error).toContain('few minutes before');
  await real.AUTH_DB.exec('ALTER TABLE d1_migrations RENAME TO no_ledger');
  try { expect((await runOnce()).error).toContain('no migration ledger'); } finally { await real.AUTH_DB.exec('ALTER TABLE no_ledger RENAME TO d1_migrations'); }
  await startAgain();
  await real.RECOVERY_DB!.prepare("UPDATE recovery_deleted SET status='overdue'").run();
  expect((await runOnce()).error).toContain('cleanup deadline');
  expect(await gate()).toBe('open');
  expect(nativeRestores).toBe(0);
});

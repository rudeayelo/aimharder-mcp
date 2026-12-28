import type { HostedEnvironment } from './auth.js';

/** Independent security state. Never restore this database with AUTH_DB. */
export const recoverySchema = [
  `CREATE TABLE recovery_head (authorityId TEXT PRIMARY KEY, epoch INTEGER NOT NULL, gate TEXT NOT NULL CHECK(gate IN ('open','closed')), closedAt INTEGER, checkpoint TEXT NOT NULL)`,
  `CREATE TABLE recovery_lease (id TEXT PRIMARY KEY, epoch INTEGER NOT NULL, startedAt INTEGER NOT NULL)`,
  `CREATE TABLE recovery_deleted (userId TEXT PRIMARY KEY, deletedAt INTEGER NOT NULL, cleanupDeadline INTEGER NOT NULL, purgePending INTEGER NOT NULL DEFAULT 1 CHECK(purgePending IN (0,1)), purgedAt INTEGER, memoryClearedAt INTEGER, lastAttemptAt INTEGER, lastSuccessAt INTEGER, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','cleaned','failed','overdue')))`,
  `CREATE TABLE recovery_invitation (id TEXT PRIMARY KEY,userId TEXT NOT NULL)`,
  `CREATE TABLE recovery_snapshot (checkpoint TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE recovery_restore (checkpoint TEXT PRIMARY KEY, bookmark TEXT NOT NULL, targetAt INTEGER NOT NULL, authorizedAt INTEGER NOT NULL)`,
  `CREATE TABLE recovery_projection_audit (checkpoint TEXT PRIMARY KEY,auditId TEXT NOT NULL,startedAt INTEGER NOT NULL,completedAt INTEGER)`,
  `CREATE TABLE recovery_watchdog (id INTEGER PRIMARY KEY CHECK(id=1),lastAttemptAt INTEGER NOT NULL,lastSuccessAt INTEGER,status TEXT NOT NULL,lastPurgedCount INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE recovery_interval (epoch INTEGER PRIMARY KEY, closedAt INTEGER NOT NULL, openedAt INTEGER)`,
];
export async function recoveryAvailable(env: HostedEnvironment): Promise<boolean> {
  if (!env.RECOVERY_DB || !env.RECOVERY_AUTHORITY_ID) return false;
  return Boolean(await env.RECOVERY_DB.prepare('SELECT authorityId FROM recovery_head WHERE authorityId=?').bind(env.RECOVERY_AUTHORITY_ID).first());
}
async function acquireRecoveryLease(env: HostedEnvironment,parent:string|null): Promise<string | null> {
  if (!env.RECOVERY_DB || !env.RECOVERY_AUTHORITY_ID) return null;
  const id=crypto.randomUUID();
  const inserted=await env.RECOVERY_DB.prepare(`INSERT INTO recovery_lease(id,epoch,startedAt) SELECT ?,epoch,? FROM recovery_head WHERE authorityId=? AND ((? IS NULL AND gate='open') OR EXISTS(SELECT 1 FROM recovery_lease parent WHERE parent.id=? AND parent.epoch=recovery_head.epoch))`).bind(id,Date.now(),env.RECOVERY_AUTHORITY_ID,parent,parent).run();
  return inserted.meta.changes ? id : null;
}
/**
 * Runs `work` under its own lease; null when no lease is granted. The platform stops a request
 * whose client disconnects, so all of it, from taking the lease to releasing it, is also given to
 * `waitUntil`: it finishes and leaves no lease behind. A failed release never replaces the result
 * of the work, which may be a completed write; the operator can discard a lease left that way.
 */
export async function withRecoveryLease<T>(env: HostedEnvironment, parent: string | null, work: (lease: string) => Promise<T>): Promise<T | null> {
  // Starts before anything is awaited: a streamed answer ends the parent lease as soon as its headers
  // leave, and a child asked for after that is refused.
  const leased = (async () => {
    const lease = await acquireRecoveryLease(env, parent);
    if (!lease) return null;
    try { return await work(lease); }
    finally { await env.RECOVERY_DB!.prepare('DELETE FROM recovery_lease WHERE id=?').bind(lease).run().catch(() => undefined); }
  })();
  const settled = leased.catch(() => undefined);
  // Loaded here because the operator scripts and tests import this file under Node, which has no such module.
  const { waitUntil } = await import('cloudflare:workers');
  waitUntil(settled);
  return leased;
}
export async function recoveryEpoch(env:HostedEnvironment):Promise<number>{
  const row=await env.RECOVERY_DB!.prepare('SELECT epoch FROM recovery_head WHERE authorityId=?').bind(env.RECOVERY_AUTHORITY_ID).first<{epoch:number}>();
  if(!row)throw new Error('Independent recovery authority unavailable');return row.epoch;
}
export async function recoveryAdmission(env: HostedEnvironment, subject?: string): Promise<boolean> {
  if (!env.RECOVERY_DB || !env.RECOVERY_AUTHORITY_ID || !env.RECOVERY_LEASE) return false;
  return Boolean(await env.RECOVERY_DB.prepare(`SELECT l.id FROM recovery_lease l JOIN recovery_head h ON h.authorityId=? AND h.epoch=l.epoch WHERE l.id=?${subject ? ' AND NOT EXISTS(SELECT 1 FROM recovery_deleted WHERE userId=?)' : ''}`).bind(env.RECOVERY_AUTHORITY_ID,env.RECOVERY_LEASE,...(subject?[subject]:[])).first());
}
export async function deletedIdentity(env: HostedEnvironment, subject: string): Promise<boolean> {
  if (!await recoveryAvailable(env)) throw new Error('Independent recovery authority unavailable');
  return Boolean(await env.RECOVERY_DB!.prepare('SELECT userId FROM recovery_deleted WHERE userId=?').bind(subject).first());
}
export async function recordDeletion(env: HostedEnvironment, subject: string, invitations: string[]) {
  if (!await recoveryAdmission(env,subject)) throw new Error('Independent recovery authority unavailable');
  const deletedAt=Date.now();
  await env.RECOVERY_DB!.batch([
    env.RECOVERY_DB!.prepare('INSERT OR IGNORE INTO recovery_deleted(userId,deletedAt,cleanupDeadline) VALUES (?,?,?)').bind(subject,deletedAt,deletedAt+23*86400000),
    ...invitations.map(id=>env.RECOVERY_DB!.prepare('INSERT OR IGNORE INTO recovery_invitation(id,userId) VALUES (?,?)').bind(id,subject)),
    env.RECOVERY_DB!.prepare('UPDATE recovery_head SET checkpoint=? WHERE authorityId=?').bind(crypto.randomUUID(),env.RECOVERY_AUTHORITY_ID),
  ]);
}
export async function invitationAllowed(env: HostedEnvironment, id:string):Promise<boolean> {
  if(!await recoveryAdmission(env))return false;
  return !await env.RECOVERY_DB!.prepare('SELECT id FROM recovery_invitation WHERE id=?').bind(id).first();
}

/** Acknowledged before erasure; retries must not replace unfinished evidence. */
export async function recordDeletionPending(env:HostedEnvironment,subject:string){
 const result=await env.RECOVERY_DB!.prepare('UPDATE recovery_deleted SET purgePending=1 WHERE userId=?').bind(subject).run();
 if(result.meta.changes!==1)throw new Error('Independent purge evidence unavailable');
}

export async function recordDeletionPurged(env:HostedEnvironment,subject:string,residual:boolean){
 const now=Date.now();
 await env.RECOVERY_DB!.prepare(`UPDATE recovery_deleted SET purgedAt=COALESCE(purgedAt,?),lastAttemptAt=?,lastSuccessAt=?,status=CASE WHEN status='overdue' OR (cleanupDeadline<? AND (?=1 OR purgePending=1 OR purgedAt IS NULL)) THEN 'overdue' ELSE 'cleaned' END,purgePending=0 WHERE userId=?`).bind(now,now,now,now,residual?1:0,subject).run();
}

export async function recordDeletedMemoryErased(env:HostedEnvironment,subject:string){
 await env.RECOVERY_DB!.prepare('UPDATE recovery_deleted SET memoryClearedAt=? WHERE userId=?').bind(Date.now(),subject).run();
}

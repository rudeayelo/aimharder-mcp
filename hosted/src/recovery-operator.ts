/** Trusted operator module; not an HTTP route. `scripts/restore.ts` runs these steps in order. */
import type { HostedEnvironment } from './auth.js';
import {eraseDeletedAccountMemory} from './account-connection.js';
import {recordDeletedMemoryErased,recoveryAvailable} from './recovery-authority.js';
import {deletedPayloadPresent,maintainDeletedAccounts} from './recovery-maintenance.js';
interface Head {authorityId:string;epoch:number;gate:'open'|'closed';closedAt:number|null;checkpoint:string;}
import { retentionAuditPlan, projectionPlan, securitySnapshotSchema, type SecuritySnapshot } from './recovery-plan.js';
export async function recoveryHead(env:HostedEnvironment):Promise<Head>{
  if(!await recoveryAvailable(env))throw new Error('Independent authority unavailable');
  const value=await env.RECOVERY_DB!.prepare('SELECT * FROM recovery_head WHERE authorityId=?').bind(env.RECOVERY_AUTHORITY_ID).first<Head>();
  if(!value)throw new Error('Independent authority unavailable');return value;
}
async function drained(env:HostedEnvironment,checkpoint:string){
  const value=await recoveryHead(env);
  const leases=await env.RECOVERY_DB!.prepare('SELECT COUNT(*) AS count FROM recovery_lease').first<{count:number}>();
  if(value.gate!=='closed'||value.checkpoint!==checkpoint||leases?.count!==0)throw new Error('Recovery is not closed and drained');
  return value;
}
export async function closeRecovery(env:HostedEnvironment,expectedCheckpoint:string){
  const now=Date.now();
  await env.RECOVERY_DB!.batch([
    env.RECOVERY_DB!.prepare("UPDATE recovery_head SET gate='closed',closedAt=? WHERE authorityId=? AND checkpoint=? AND gate='open'").bind(now,env.RECOVERY_AUTHORITY_ID,expectedCheckpoint),
    env.RECOVERY_DB!.prepare("INSERT OR IGNORE INTO recovery_interval(epoch,closedAt) SELECT epoch,closedAt FROM recovery_head WHERE authorityId=? AND checkpoint=? AND gate='closed'").bind(env.RECOVERY_AUTHORITY_ID,expectedCheckpoint),
  ]);
  const value=await recoveryHead(env);
  if(value.checkpoint!==expectedCheckpoint||value.gate!=='closed')throw new Error('Recovery checkpoint changed');
  return {checkpoint:value.checkpoint,epoch:value.epoch,leases:(await env.RECOVERY_DB!.prepare('SELECT COUNT(*) AS count FROM recovery_lease').first<{count:number}>())!.count};
}
/** A lease taken more than an hour ago is abandoned once the gate is closed: its execution crashed, or its release failed.
 * This does not assume that the execution ended. Every action's final authorization requires its own lease row, so without
 * it that execution can no longer act. */
export async function discardAbandonedLeases(env:HostedEnvironment){
  if((await recoveryHead(env)).gate!=='closed')throw new Error('Leases are discarded only while the gate is closed');
  const removed=await env.RECOVERY_DB!.prepare("DELETE FROM recovery_lease WHERE startedAt<? AND EXISTS(SELECT 1 FROM recovery_head WHERE authorityId=? AND gate='closed')").bind(Date.now()-3600000,env.RECOVERY_AUTHORITY_ID).run();
  return {discarded:removed.meta.changes};
}
export async function sealRecovery(env:HostedEnvironment,checkpoint:string){
  await drained(env,checkpoint);
  const users=(await env.AUTH_DB.prepare(`SELECT p.userId,p.role,p.status,p.accessGeneration,c.revision FROM portal_participant p LEFT JOIN portal_aimharder_connection c ON c.userId=p.userId`).all<SecuritySnapshot['users'][number]>()).results;
  const policies=(await env.AUTH_DB.prepare('SELECT role,publication,deletion FROM portal_activity_policy').all<SecuritySnapshot['policies'][number]>()).results;
  const clients=(await env.AUTH_DB.prepare('SELECT clientId,disabled FROM oauthClient').all<SecuritySnapshot['clients'][number]>()).results;
  await env.RECOVERY_DB!.prepare('INSERT INTO recovery_snapshot(checkpoint,value) VALUES (?,?)').bind(checkpoint,JSON.stringify({users,policies,clients})).run();
  return {checkpoint,participants:users.length};
}
/** Whether the service may go back to this moment: within the last seven days, and outside every closed interval and every deletion that was not purged yet. */
export async function cleanRestorePoint(env:HostedEnvironment,targetAt:number):Promise<boolean>{
  const now=Date.now();
  if(!Number.isSafeInteger(targetAt)||targetAt>now||targetAt<now-7*86400000)return false;
  if(await env.RECOVERY_DB!.prepare('SELECT epoch FROM recovery_interval WHERE closedAt<=? AND (openedAt IS NULL OR openedAt>=?)').bind(targetAt,targetAt).first())return false;
  return !await env.RECOVERY_DB!.prepare('SELECT userId FROM recovery_deleted WHERE deletedAt<=? AND (purgedAt IS NULL OR purgedAt>=?) LIMIT 1').bind(targetAt,targetAt).first();
}
export async function authorizeRestorePoint(env:HostedEnvironment,checkpoint:string,bookmark:string,targetAt:number){
  const value=await drained(env,checkpoint);
  const seal=await env.RECOVERY_DB!.prepare('SELECT checkpoint FROM recovery_snapshot WHERE checkpoint=?').bind(checkpoint).first();
  if(!seal||!bookmark||bookmark.length>256||targetAt>=value.closedAt!||!await cleanRestorePoint(env,targetAt))throw new Error('Restore point is outside a clean retained interval');
  await env.RECOVERY_DB!.prepare('INSERT INTO recovery_restore(checkpoint,bookmark,targetAt,authorizedAt) VALUES (?,?,?,?)').bind(checkpoint,bookmark,targetAt,Date.now()).run();
  return {checkpoint,bookmark,targetAt};
}
export async function reconcileRecovery(env:HostedEnvironment,checkpoint:string){
  const value=await drained(env,checkpoint);
  const sealed=await env.RECOVERY_DB!.prepare('SELECT value FROM recovery_snapshot WHERE checkpoint=?').bind(checkpoint).first<{value:string}>();
  if(!sealed)throw new Error('Latest pre-restore security snapshot unavailable');
  if(!await env.RECOVERY_DB!.prepare('SELECT checkpoint FROM recovery_restore WHERE checkpoint=?').bind(checkpoint).first())throw new Error('Native restore point has not been authorized');
  const snapshot=securitySnapshotSchema.parse(JSON.parse(sealed.value));
  const deletions=(await env.RECOVERY_DB!.prepare('SELECT userId FROM recovery_deleted').all<{userId:string}>()).results;
  const invitations=(await env.RECOVERY_DB!.prepare('SELECT id,userId FROM recovery_invitation').all<{id:string;userId:string}>()).results;
  const residual:string[]=[];
  for(const row of deletions)if(await deletedPayloadPresent(env,row.userId,invitations.filter(invitation=>invitation.userId===row.userId).map(invitation=>invitation.id)))residual.push(row.userId);
  const auditId=crypto.randomUUID();const audit=retentionAuditPlan(deletions.map(row=>row.userId),residual,checkpoint,auditId,Date.now());
  await env.RECOVERY_DB!.batch(audit.before.map(statement=>env.RECOVERY_DB!.prepare(statement.sql).bind(...statement.params)));
  const statements=projectionPlan(snapshot,deletions.map(row=>row.userId),invitations.map(row=>row.id),value.epoch,checkpoint,auditId);
  await env.AUTH_DB.batch(statements.map(statement=>env.AUTH_DB.prepare(statement.sql).bind(...statement.params)));
  await env.RECOVERY_DB!.batch(audit.after.map(statement=>env.RECOVERY_DB!.prepare(statement.sql).bind(...statement.params)));
  return {checkpoint,nextEpoch:value.epoch+1};
}
export interface IdentityLink {userId:string;identityDigest:string;emailDigest:string|null;}
/** Who signs in as whom, as it was before the native restore. Only people in the reconciled database get theirs, so nobody deleted comes back. */
export async function restoreIdentityLinks(env:HostedEnvironment,links:IdentityLink[]){
  await env.AUTH_DB.batch([
    env.AUTH_DB.prepare('DELETE FROM portal_aimharder_identity'),
    env.AUTH_DB.prepare("INSERT INTO portal_aimharder_identity (userId,identityDigest,emailDigest) SELECT value->>'userId',value->>'identityDigest',value->>'emailDigest' FROM json_each(?) WHERE value->>'userId' IN (SELECT userId FROM portal_participant)").bind(JSON.stringify(links)),
  ]);
  if(await env.AUTH_DB.prepare("SELECT userId FROM portal_participant WHERE role='admin' AND status='active' AND userId NOT IN (SELECT userId FROM portal_aimharder_identity)").first())throw new Error('An active administrator has no identity link and could not sign in');
}
export async function openRecovery(env:HostedEnvironment,checkpoint:string){
  const value=await drained(env,checkpoint);
  const applied=await env.AUTH_DB.prepare('SELECT epoch,checkpoint,auditId FROM portal_recovery_checkpoint WHERE id=1').first<{epoch:number;checkpoint:string;auditId:string}>();
  if(applied?.epoch!==value.epoch+1||applied.checkpoint!==checkpoint)throw new Error('Restore projection has not been reconciled');
  const audit=await env.RECOVERY_DB!.prepare('SELECT auditId,completedAt FROM recovery_projection_audit WHERE checkpoint=?').bind(checkpoint).first<{auditId:string;completedAt:number|null}>();
  if(!audit||audit.auditId!==applied.auditId||audit.completedAt===null)throw new Error('Restore retention audit has not completed');
  const maintenance=await maintainDeletedAccounts(env);
  // Without the account objects, only the deployed Worker's maintenance can erase their memory: it stays pending until then.
  if(maintenance.memoryPurgeSubjects.length&&!env.ACCOUNT_CONNECTIONS)return {memoryPending:maintenance.memoryPurgeSubjects.length};
  // No public leases remain here; normal scheduled persistence cleanup never
  // waits for memory erasure behind an original account operation.
  for(const subject of maintenance.memoryPurgeSubjects){await eraseDeletedAccountMemory(env,subject);await recordDeletedMemoryErased(env,subject);}
  if(maintenance.status!=='ok')throw new Error('Recovery cleanup requires operator attention');
  await env.RECOVERY_DB!.batch([
    env.RECOVERY_DB!.prepare("UPDATE recovery_interval SET openedAt=? WHERE epoch=? AND openedAt IS NULL").bind(Date.now(),value.epoch),
    env.RECOVERY_DB!.prepare("UPDATE recovery_head SET gate='open',epoch=epoch+1,closedAt=NULL,checkpoint=? WHERE authorityId=? AND gate='closed' AND checkpoint=? AND NOT EXISTS(SELECT 1 FROM recovery_lease)").bind(crypto.randomUUID(),env.RECOVERY_AUTHORITY_ID,checkpoint),
    env.RECOVERY_DB!.prepare('DELETE FROM recovery_snapshot WHERE checkpoint=?').bind(checkpoint),
  ]);
  if((await recoveryHead(env)).gate!=='open')throw new Error('Recovery did not reopen');
  return {epoch:value.epoch+1};
}

import { z } from 'zod';
const opaque=z.string().min(1).max(256);
export const securitySnapshotSchema=z.object({
 users:z.array(z.object({userId:opaque,role:z.enum(['admin','user']),status:z.enum(['active','suspended']),accessGeneration:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER-1),revision:opaque.nullable()}).strict()).max(100),
 policies:z.array(z.object({role:z.enum(['admin','user']),publication:z.union([z.literal(0),z.literal(1)]),deletion:z.union([z.literal(0),z.literal(1)])}).strict()).length(2),
 clients:z.array(z.object({clientId:opaque,disabled:z.number().int().nullable()}).strict()),
 /** Who signs in as whom: keyed digests, whose key is in neither database. */
 links:z.array(z.object({userId:opaque,identityDigest:opaque,emailDigest:opaque.nullable()}).strict()),
}).strict().superRefine((value,ctx)=>{
 for(const [kind,ids] of [['users',value.users.map(row=>row.userId)],['clients',value.clients.map(row=>row.clientId)],['policies',value.policies.map(row=>row.role)]] as const)if(new Set(ids).size!==ids.length)ctx.addIssue({code:'custom',message:`Duplicate ${kind}`});
});
export type SecuritySnapshot=z.infer<typeof securitySnapshotSchema>;
export interface RecoveryStatement {sql:string;params:(string|number|null)[];}
export function projectionPlan(snapshot:SecuritySnapshot,deleted:string[],invites:string[],epoch:number,checkpoint:string,auditId:string):RecoveryStatement[]{
 const forbidden=new Set(deleted);const users=snapshot.users.filter(row=>!forbidden.has(row.userId));
 const statements:RecoveryStatement[]=[];
 const add=(sql:string,...params:(string|number|null)[])=>statements.push({sql,params});
 // `account` holds only sign-in data from before the AimHarder sign-in, which nothing reads: a restore does not bring it back.
 for(const table of ['session','account','verification','oauthAccessToken','oauthRefreshToken','oauthConsent','portal_mcp_grant','portal_mcp_revocation','portal_action_journal','portal_pending_admission','portal_verification_delivery'])add(`DELETE FROM ${table}`);
 const notPermitted=users.length?`userId NOT IN (${users.map(()=>'?').join(',')})`:'1';
 add(`DELETE FROM portal_participant WHERE ${notPermitted}`,...users.map(row=>row.userId));
 add(`DELETE FROM user WHERE ${users.length?`id NOT IN (${users.map(()=>'?').join(',')})`:'1'}`,...users.map(row=>row.userId));
 for(const id of invites){add('INSERT OR IGNORE INTO portal_deleted_invitation(id) VALUES (?)',id);add('DELETE FROM portal_invitation WHERE id=?',id);}
 add('DELETE FROM portal_invitation WHERE acceptedAt IS NOT NULL AND acceptedUserId IS NULL');
 add('UPDATE portal_invitation SET revokedAt=COALESCE(revokedAt,?) WHERE acceptedAt IS NULL',Date.now());
 for(const row of users)add('UPDATE portal_participant SET role=?,status=?,accessGeneration=? WHERE userId=?',row.role,row.status,row.accessGeneration+1,row.userId);
 for(const row of snapshot.policies)add('UPDATE portal_activity_policy SET publication=?,deletion=? WHERE role=?',row.publication,row.deletion,row.role);
 add('UPDATE oauthClient SET disabled=1');
 // One statement for all of them: apps register themselves, so there is no small limit to their number.
 add("UPDATE oauthClient SET disabled=sealed.value->>'disabled' FROM json_each(?) AS sealed WHERE oauthClient.clientId=sealed.value->>'clientId'",JSON.stringify(snapshot.clients));
 for(const row of users)add('DELETE FROM portal_aimharder_connection WHERE userId=? AND (? IS NULL OR revision<>?)',row.userId,row.revision,row.revision);
 // Only people who are still here get their link, so nobody deleted comes back.
 add('DELETE FROM portal_aimharder_identity');
 add("INSERT INTO portal_aimharder_identity(userId,identityDigest,emailDigest) SELECT value->>'userId',value->>'identityDigest',value->>'emailDigest' FROM json_each(?) WHERE value->>'userId' IN (SELECT userId FROM portal_participant)",JSON.stringify(snapshot.links));
 // Marker is LAST: the application database is one batch and the authority another, and no transaction covers both.
 add('INSERT OR REPLACE INTO portal_recovery_checkpoint(id,epoch,checkpoint,auditId) VALUES (1,?,?,?)',epoch+1,checkpoint,auditId);
 return statements;
}

/** The operator records deadline evidence before deleting it. The completion postlude, on SQLite's
 * own clock, catches a deadline crossed while the cleanup ran. */
export function retentionAuditPlan(deleted:string[],residual:string[],checkpoint:string,auditId:string,preparedAt:number){
 const clock="MAX(?,CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";
 const present=new Set(residual);const before:RecoveryStatement[]=[];const after:RecoveryStatement[]=[];
 for(const userId of deleted){
  before.push({sql:`UPDATE recovery_deleted SET purgePending=CASE WHEN ?=1 THEN 1 ELSE purgePending END,status=CASE WHEN status='overdue' OR (cleanupDeadline<${clock} AND (?=1 OR purgePending=1 OR purgedAt IS NULL)) THEN 'overdue' ELSE status END WHERE userId=?`,params:[present.has(userId)?1:0,preparedAt,present.has(userId)?1:0,userId]});
  after.push({sql:`UPDATE recovery_deleted SET purgedAt=COALESCE(purgedAt,${clock}),lastAttemptAt=${clock},lastSuccessAt=${clock},status=CASE WHEN status='overdue' OR (cleanupDeadline<${clock} AND (?=1 OR purgePending=1 OR purgedAt IS NULL)) THEN 'overdue' ELSE 'cleaned' END,purgePending=0 WHERE userId=?`,params:[preparedAt,preparedAt,preparedAt,preparedAt,present.has(userId)?1:0,userId]});
 }
 before.push({sql:`INSERT OR REPLACE INTO recovery_projection_audit(checkpoint,auditId,startedAt,completedAt) VALUES (?,?,${clock},NULL)`,params:[checkpoint,auditId,preparedAt]});
 after.push({sql:`UPDATE recovery_projection_audit SET completedAt=${clock} WHERE checkpoint=? AND auditId=?`,params:[preparedAt,checkpoint,auditId]});
 return {before,after};
}

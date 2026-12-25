/** Activity permissions by role: whether Users and Administrators may post and delete workouts. */
import { AimHarderError } from '../../src/errors.js';
import type { HostedEnvironment } from './auth.js';
export type ActivityFeature = 'publication' | 'deletion';
export type Role = 'admin' | 'user';
/** The four switches: each role, each feature. */
export type ActivityPolicy = Record<Role, Record<ActivityFeature, boolean>>;

export async function activityAllowed(env: HostedEnvironment, subject: string, feature: ActivityFeature): Promise<boolean> {
  const row = await env.AUTH_DB.prepare(`SELECT f.publication,f.deletion FROM portal_activity_policy f JOIN portal_participant p ON p.role=f.role JOIN user u ON u.id=p.userId WHERE p.userId=? AND p.status='active' AND u.emailVerified=1`).bind(subject).first<{publication:number;deletion:number}>();
  return row?.[feature] === 1;
}
/** The role policy of this service refused the feature. It keeps the `ACCESS_RESTRICTED` code but is not an AimHarder answer. */
export class ActivityNotAllowed extends AimHarderError {
  constructor(readonly feature: ActivityFeature) { super('ACCESS_RESTRICTED'); }
}
export async function requireActivityPermission(env: HostedEnvironment, subject: string, feature: ActivityFeature) {
  if (!await activityAllowed(env, subject, feature)) throw new ActivityNotAllowed(feature);
}

type PolicyRow = { role: Role; publication: number; deletion: number };
function policyOf(rows: PolicyRow[]): ActivityPolicy {
  const policy: ActivityPolicy = { user: { publication: false, deletion: false }, admin: { publication: false, deletion: false } };
  for (const row of rows) policy[row.role] = { publication: row.publication === 1, deletion: row.deletion === 1 };
  return policy;
}

/** The stored policy. */
export async function readActivityPolicy(env: HostedEnvironment): Promise<ActivityPolicy> {
  return policyOf((await env.AUTH_DB.prepare('SELECT role,publication,deletion FROM portal_activity_policy').all<PolicyRow>()).results);
}

/**
 * Saves all four switches in one batch, which D1 applies as one transaction:
 * either every switch changes or none does. Each statement checks, inside that
 * transaction, that `actorId` is still an active verified administrator, so a
 * suspension that commits first leaves the policy untouched. Returns the
 * values this write committed, or null when the actor no longer qualifies. It
 * applies at once to everyone in each role, including prepared actions, which
 * check the policy again.
 */
export async function saveActivityPolicy(env: HostedEnvironment, actorId: string, policy: ActivityPolicy): Promise<ActivityPolicy | null> {
  const results = await env.AUTH_DB.batch((['user', 'admin'] as const).map(role =>
    env.AUTH_DB.prepare(`UPDATE portal_activity_policy SET publication=?,deletion=? WHERE role=?
      AND EXISTS (SELECT 1 FROM portal_participant a JOIN user u ON u.id=a.userId WHERE a.userId=? AND a.role='admin' AND a.status='active' AND u.emailVerified=1)
      RETURNING role,publication,deletion`).bind(Number(policy[role].publication), Number(policy[role].deletion), role, actorId)));
  const rows = results.flatMap(result => result.results as PolicyRow[]);
  return rows.length === 2 ? policyOf(rows) : null;
}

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

/** The stored policy. */
export async function readActivityPolicy(env: HostedEnvironment): Promise<ActivityPolicy> {
  const { results } = await env.AUTH_DB.prepare('SELECT role,publication,deletion FROM portal_activity_policy').all<{ role: Role; publication: number; deletion: number }>();
  const policy: ActivityPolicy = { user: { publication: false, deletion: false }, admin: { publication: false, deletion: false } };
  for (const row of results) policy[row.role] = { publication: row.publication === 1, deletion: row.deletion === 1 };
  return policy;
}

/**
 * Saves all four switches in one batch, which D1 applies as one transaction:
 * either every switch changes or none does. It applies at once to everyone in
 * each role, including prepared actions, which check the policy again.
 */
export async function saveActivityPolicy(env: HostedEnvironment, policy: ActivityPolicy): Promise<void> {
  await env.AUTH_DB.batch((['user', 'admin'] as const).map(role =>
    env.AUTH_DB.prepare('UPDATE portal_activity_policy SET publication=?,deletion=? WHERE role=?').bind(Number(policy[role].publication), Number(policy[role].deletion), role)));
}

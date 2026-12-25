/**
 * Where a signed-in person belongs (#112), read from what is stored and never
 * from AimHarder. A person who ever authorized an AI app is in Settings;
 * anyone else is in first setup, at D1 without an AimHarder connection and at
 * D5 with one (D3 before it with several gyms). `/`, the onboarding pages and
 * the onboarding forms ask it, so a page or form from an old tab leads to the
 * step the person is at now.
 */
import type { HostedEnvironment } from './auth.js';
import { accountOperation } from './account-connection.js';

/** `severalGyms`: the step count is 3 (with D3) instead of 2. `signInRejected`: AimHarder rejected the stored sign-in; `aimharderEmail` is the stored one, for the reconnect dialog. */
export type SetupStep = { kind: 'settings'; connected: boolean; signInRejected: boolean; aimharderEmail: string } | { kind: 'connect' } | { kind: 'app'; severalGyms: boolean; aimharderEmail: string };

type Stored = { status?: string; aimharderEmail?: string; defaultGymSaved?: boolean; signInRejected?: boolean };

/**
 * «Ever authorized» is a row in `portal_mcp_grant`: the row is written when the
 * app first exchanges its authorization code, and revoking marks it revoked and
 * never deletes it. «Several gyms» is a stored default gym: connecting saves one
 * only when AimHarder returned more than one (#113). The account object answers
 * `stored` from its own storage, without signing in to AimHarder.
 */
export async function setupStep(env: HostedEnvironment, userId: string): Promise<SetupStep> {
  const row = await env.AUTH_DB.prepare(`SELECT EXISTS (SELECT 1 FROM portal_mcp_grant WHERE userId=?1) AS authorized,
    EXISTS (SELECT 1 FROM portal_aimharder_connection WHERE userId=?1) AS connected`).bind(userId).first<{ authorized: number; connected: number }>();
  const stored = row?.connected ? await (await accountOperation(env, userId, { kind: 'stored' })).json().catch(() => null) as Stored | null : null;
  // Empty when no connection is stored or the account object cannot read it.
  const aimharderEmail = stored?.status === 'stored' ? stored.aimharderEmail ?? '' : '';
  if (row?.authorized) return { kind: 'settings', connected: Boolean(row.connected), signInRejected: stored?.signInRejected === true, aimharderEmail };
  if (!row?.connected) return { kind: 'connect' };
  // A connection the account object cannot read is still a connection: the person stays at D5.
  return { kind: 'app', severalGyms: stored?.defaultGymSaved === true, aimharderEmail };
}

/** The page of each step. */
export const stepPath: Record<SetupStep['kind'], string> = { settings: '/', connect: '/setup', app: '/setup/app' };

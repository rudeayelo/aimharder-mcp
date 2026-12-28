/**
 * Where a signed-in person belongs (#112), read from what is stored and never
 * from AimHarder. A person who ever authorized an AI app is in Settings;
 * anyone else is in first setup, at choosing the AI app (after the default gym
 * with several gyms). `/`, the first setup pages and their form ask it, so a
 * page or form from an old tab leads to the step the person is at now.
 */
import type { HostedEnvironment } from './auth.js';
import { accountOperation } from './account-connection.js';

/** A place in first setup's count. With one gym there is one thing to do and no count. */
export type Step = { current: number; total: number };

/** `signInRejected`: AimHarder rejected the saved password; `aimharderEmail` is the saved one, for the form that asks for it again. */
export type SetupStep = { kind: 'settings' | 'app'; severalGyms: boolean; signInRejected: boolean; aimharderEmail: string };

type Stored = { aimharderEmail?: string; defaultGymSaved?: boolean; signInRejected?: boolean };

/**
 * «Ever authorized» is a row in `portal_mcp_grant`: the row is written when the
 * app first exchanges its authorization code, and revoking marks it revoked and
 * never deletes it. «Several gyms» is a stored default gym: the first sign-in
 * saves one only when AimHarder returned more than one (#113). The account
 * object answers `stored` from its own storage, without signing in to AimHarder.
 */
export async function setupStep(env: HostedEnvironment, userId: string): Promise<SetupStep> {
  const authorized = await env.AUTH_DB.prepare('SELECT 1 FROM portal_mcp_grant WHERE userId=? LIMIT 1').bind(userId).first();
  const stored = await (await accountOperation(env, userId, { kind: 'stored' })).json().catch(() => null) as Stored | null;
  // Without a readable connection the email is empty and the rest is false.
  return { kind: authorized ? 'settings' : 'app', severalGyms: stored?.defaultGymSaved === true, signInRejected: stored?.signInRejected === true, aimharderEmail: stored?.aimharderEmail ?? '' };
}

/** The page to open for it: Settings, or where first setup starts. */
export const stepPath = (step: SetupStep) => step.kind === 'settings' ? '/' : step.severalGyms && !step.signInRejected ? '/setup/gym' : '/setup/app';

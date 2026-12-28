import { APIError } from 'better-auth/api';
import { recoveryAdmission, invitationAllowed } from './recovery-authority.js';
import type { HostedEnvironment } from './auth.js';

export const invitationLifetime = 7 * 24 * 60 * 60 * 1000;
export function normalizeEmail(email: string) { return email.toLowerCase(); }
export async function digest(value: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
    byte => byte.toString(16).padStart(2, '0')).join('');
}
export function denyAdmission(): never {
  throw new APIError('FORBIDDEN', { code: 'ADMISSION_REQUIRED', message: 'Portal access is unavailable.' });
}
export interface Invitation { id: string; email: string; role: 'admin' | 'user'; }
/** An invitation that can still be used now, whoever the address belongs to, or null. */
export async function openInvitation(env: HostedEnvironment, token: string): Promise<Invitation | null> {
  if (!token || token.length > 256) return null;
  const row = await env.AUTH_DB.prepare(
    'SELECT id,email,role FROM portal_invitation WHERE tokenDigest=? AND revokedAt IS NULL AND acceptedAt IS NULL AND expiresAt>?'
  ).bind(await digest(token), Date.now()).first<Invitation>();
  return row && await invitationAllowed(env, row.id) ? row : null;
}
/**
 * What an invitation link can still do, for the page that opens it. `expired`
 * is an unused invitation past its seven days; `unusable` is accepted,
 * withdrawn, unknown or closed by a deletion, deliberately one answer.
 */
export type InvitationState = 'valid' | 'expired' | 'unusable';
export async function invitationState(env: HostedEnvironment, token: string): Promise<InvitationState> {
  if (await openInvitation(env, token)) return 'valid';
  const row = token.length > 256 ? null : await env.AUTH_DB.prepare('SELECT id FROM portal_invitation WHERE tokenDigest=? AND revokedAt IS NULL AND acceptedAt IS NULL AND expiresAt<=?')
    .bind(await digest(token), Date.now()).first<{ id: string }>();
  return row && await invitationAllowed(env, row.id) ? 'expired' : 'unusable';
}
export async function participant(env: HostedEnvironment, userId: string) {
  if(!await recoveryAdmission(env,userId))return null;
  return env.AUTH_DB.prepare(
    'SELECT p.userId,p.role,p.accessGeneration FROM portal_participant p JOIN user u ON u.id=p.userId WHERE p.userId=? AND p.status=\'active\' AND u.emailVerified=1'
  ).bind(userId).first<{ userId: string; role: 'admin' | 'user'; accessGeneration: number }>();
}

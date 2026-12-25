/** Invitations: issue, list and revoke. The JSON API lives here; the administration pages use the same functions. */
import { z } from 'zod';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { digest, invitationLifetime, normalizeEmail, participant } from './admission.js';
import { mailConfigured, sendPortalMail } from './mail.js';
import type { Locale } from './ui/i18n.js';
import { preferencesOf } from './ui/preferences.js';

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
export type InvitationRow = { id: string; email: string; expiresAt: number; status: InvitationStatus };

/** Newest first, at most `limit` (the API shows 100). */
export async function listInvitations(env: HostedEnvironment, limit = 100): Promise<InvitationRow[]> {
  const { results } = await env.AUTH_DB.prepare(
    `SELECT id,email,expiresAt,CASE WHEN acceptedAt IS NOT NULL THEN 'accepted' WHEN revokedAt IS NOT NULL THEN 'revoked' WHEN expiresAt<=? THEN 'expired' ELSE 'pending' END AS status FROM portal_invitation ORDER BY createdAt DESC LIMIT ?`
  ).bind(Date.now(), limit).all<InvitationRow>();
  return results;
}

/** One invitation's status, or null when it no longer exists. */
export async function invitationStatus(env: HostedEnvironment, id: string): Promise<InvitationStatus | null> {
  const row = await env.AUTH_DB.prepare(
    `SELECT CASE WHEN acceptedAt IS NOT NULL THEN 'accepted' WHEN revokedAt IS NOT NULL THEN 'revoked' WHEN expiresAt<=? THEN 'expired' ELSE 'pending' END AS status FROM portal_invitation WHERE id=?`
  ).bind(Date.now(), id).first<{ status: InvitationStatus }>();
  return row?.status ?? null;
}

/**
 * What happened to an invitation request. `not-delivered`: it was created and
 * the email failed; `revoked` says whether this request then revoked it (it
 * stays false when it was accepted or revoked in the meantime).
 */
export type IssueOutcome =
  | { kind: 'sent'; id: string; email: string }
  | { kind: 'unavailable' } | { kind: 'invalid' } | { kind: 'already-joined' }
  | { kind: 'not-delivered'; email: string; revoked: boolean };

/** `locale`: the portal language of the administrator who sends it, which the email is written in. */
export async function issueInvitation(env: HostedEnvironment, input: unknown, locale: Locale): Promise<IssueOutcome> {
  if (!mailConfigured(env)) { env.TELEMETRY?.httpOutcome({ outcome: 'denied', code: 'EMAIL_UNAVAILABLE' }); return { kind: 'unavailable' }; }
  const parsed = z.object({ email: z.email().max(254) }).strict().safeParse(input);
  if (!parsed.success) return { kind: 'invalid' };
  const email = normalizeEmail(parsed.data.email);
  const existing = await env.AUTH_DB.prepare('SELECT p.userId FROM portal_participant p JOIN user u ON u.id=p.userId WHERE u.email=?').bind(email).first();
  if (existing) return { kind: 'already-joined' };
  const id = crypto.randomUUID();
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  await env.AUTH_DB.prepare('INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,createdAt) VALUES (?,?,?,?,?)')
    .bind(id, email, await digest(token), Date.now() + invitationLifetime, Date.now()).run();
  const url = new URL('/accept-invitation', env.BASE_URL);
  url.searchParams.set('token', token);
  try { await sendPortalMail(env, { kind: 'invitation', to: email, url: url.href, locale }); }
  catch {
    const revoked = await env.AUTH_DB.prepare('UPDATE portal_invitation SET revokedAt=? WHERE id=? AND acceptedAt IS NULL').bind(Date.now(), id).run();
    return { kind: 'not-delivered', email, revoked: Boolean(revoked.meta.changes) };
  }
  return { kind: 'sent', id, email };
}

/** True when this call revoked it; false when it was already accepted or revoked, or does not exist. */
export async function revokeInvitation(env: HostedEnvironment, id: string): Promise<boolean> {
  const result = await env.AUTH_DB.prepare('UPDATE portal_invitation SET revokedAt=? WHERE id=? AND acceptedAt IS NULL AND revokedAt IS NULL').bind(Date.now(), id).run();
  return Boolean(result.meta.changes);
}

const issueAnswers: Record<Exclude<IssueOutcome['kind'], 'sent'>, [string, number]> = {
  unavailable: ['Email delivery is unavailable. Please try later.', 503],
  invalid: ['Enter a valid email address.', 400],
  'already-joined': ['This participant has already joined.', 409],
  'not-delivered': ['The invitation could not be delivered. Please try later.', 503],
};

/** `/api/portal/invitations…`: the JSON API for administrators. */
export async function handleInvitations(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/api/portal/invitations')) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ message: 'Sign in required.' }, { status: 401 });
  const actor = await participant(env, session.user.id);
  if (actor?.role !== 'admin') return Response.json({ message: 'Administrator access required.' }, { status: 403 });
  if (request.method !== 'GET' && request.headers.get('origin') !== new URL(env.BASE_URL).origin)
    return Response.json({ message: 'Request origin rejected.' }, { status: 403 });
  if (path === '/api/portal/invitations' && request.method === 'GET') return Response.json({ invitations: await listInvitations(env) });
  if (path === '/api/portal/invitations' && request.method === 'POST') {
    // The address is only read once email can be sent, as before.
    const outcome = await issueInvitation(env, mailConfigured(env) ? await request.json().catch(() => null) : null, preferencesOf(request).locale);
    if (outcome.kind === 'sent') return Response.json({ id: outcome.id, message: 'Invitation sent. It expires in seven days.' }, { status: 201 });
    const [message, status] = issueAnswers[outcome.kind];
    return Response.json({ message }, { status });
  }
  const revoke = /^\/api\/portal\/invitations\/([^/]+)\/revoke$/.exec(path);
  if (revoke && request.method === 'POST') {
    const revoked = await revokeInvitation(env, revoke[1]!);
    return Response.json({ message: revoked ? 'Invitation revoked.' : 'This invitation cannot be revoked.' }, { status: revoked ? 200 : 409 });
  }
  return new Response(null, { status: 405 });
}

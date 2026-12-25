import { z } from 'zod';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { digest, invitationLifetime, normalizeEmail, participant } from './admission.js';
import { mailConfigured, sendPortalMail } from './mail.js';
import { administration } from './messages/administration.js';
import { labelOf } from './ui/i18n.js';
import { escape } from './ui/html.js';
import { button, form, link, message, table, textField } from './ui/components.js';
import { page } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

export async function listInvitations(env: HostedEnvironment) {
  const { results } = await env.AUTH_DB.prepare(
    `SELECT id,email,expiresAt,CASE WHEN acceptedAt IS NOT NULL THEN 'accepted' WHEN revokedAt IS NOT NULL THEN 'revoked' WHEN expiresAt<=? THEN 'expired' ELSE 'pending' END AS status FROM portal_invitation ORDER BY createdAt DESC LIMIT 100`
  ).bind(Date.now()).all<{ id: string; email: string; expiresAt: number; status: string }>();
  return results;
}
/**
 * Administrator-only page; anybody else is told what access it needs.
 * `adminPage` is the page that was asked for, which Language and Theme return to.
 */
export function administratorRequired(request: Request, status: number, adminPage: string): Response {
  const t = administration(preferencesOf(request).locale);
  return page(request, { title: t.adminRequired, status, returnTo: adminPage, body: link(t.signIn, '/sign-in') });
}

export function invitationUnavailable(request: Request, status: number): Response {
  const t = administration(preferencesOf(request).locale);
  return page(request, {
    title: t.invitationUnavailable, status, layout: 'settings', returnTo: '/admin/invitations',
    body: `${message({ tone: 'error', body: t.invitationUnavailableBody })}${link(t.manageInvitations, '/admin/invitations')}`,
  });
}

/** `GET /admin/invitations`: issue and revoke invitations. */
export async function handleInvitationsPage(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  if (request.method !== 'GET' || new URL(request.url).pathname !== '/admin/invitations') return null;
  const session = await auth.api.getSession({ headers: request.headers });
  const actor = session && await participant(env, session.user.id);
  if (actor?.role !== 'admin') return administratorRequired(request, session ? 403 : 401, '/admin/invitations');
  const t = administration(preferencesOf(request).locale);
  const invitations = await listInvitations(env);
  const rows = invitations.map(item => [
    escape(item.email), escape(labelOf(t.invitationStatus, item.status)), new Date(item.expiresAt).toISOString().slice(0, 10),
    item.status === 'pending' ? `<form method="post" action="/portal/invitations/${escape(item.id)}/revoke">${button({ label: t.revoke, tone: 'secondary', compact: true })}</form>` : '',
  ]);
  return page(request, {
    title: t.manageInvitations, layout: 'settings',
    body: `<p>${escape(t.invitePrompt)}</p>${form('/portal/invitations', `${textField({ label: t.participantEmail, name: 'email', type: 'email', required: true })}${button({ label: t.sendInvitation })}`)}${table([t.email, t.status, t.expires, t.action], rows)}`,
  });
}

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
    if (!mailConfigured(env)) {env.TELEMETRY?.httpOutcome({outcome:'denied',code:'EMAIL_UNAVAILABLE'});return Response.json({ message: 'Email delivery is unavailable. Please try later.' }, { status: 503 });}
    const parsed = z.object({ email: z.email().max(254) }).strict().safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ message: 'Enter a valid email address.' }, { status: 400 });
    const email = normalizeEmail(parsed.data.email);
    const existing = await env.AUTH_DB.prepare('SELECT p.userId FROM portal_participant p JOIN user u ON u.id=p.userId WHERE u.email=?').bind(email).first();
    if (existing) return Response.json({ message: 'This participant has already joined.' }, { status: 409 });
    const id = crypto.randomUUID();
    const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
    await env.AUTH_DB.prepare('INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,createdAt) VALUES (?,?,?,?,?)')
      .bind(id, email, await digest(token), Date.now() + invitationLifetime, Date.now()).run();
    const url = new URL('/accept-invitation', env.BASE_URL);
    url.searchParams.set('token', token);
    // In the portal language of the administrator who sends it.
    try { await sendPortalMail(env, { kind: 'invitation', to: email, url: url.href, locale: preferencesOf(request).locale }); }
    catch {
      await env.AUTH_DB.prepare('UPDATE portal_invitation SET revokedAt=? WHERE id=? AND acceptedAt IS NULL').bind(Date.now(), id).run();
      return Response.json({ message: 'The invitation could not be delivered. Please try later.' }, { status: 503 });
    }
    return Response.json({ id, message: 'Invitation sent. It expires in seven days.' }, { status: 201 });
  }
  const revoke = /^\/api\/portal\/invitations\/([^/]+)\/revoke$/.exec(path);
  if (revoke && request.method === 'POST') {
    const result = await env.AUTH_DB.prepare('UPDATE portal_invitation SET revokedAt=? WHERE id=? AND acceptedAt IS NULL AND revokedAt IS NULL')
      .bind(Date.now(), revoke[1]).run();
    return Response.json({ message: result.meta.changes ? 'Invitation revoked.' : 'This invitation cannot be revoked.' }, { status: result.meta.changes ? 200 : 409 });
  }
  return new Response(null, { status: 405 });
}

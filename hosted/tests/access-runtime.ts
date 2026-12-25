// The Worker runtime the access tests run: the real Worker, Better Auth, D1 and
// workerd with the synthetic participant fixture. Only Resend and Google's token
// endpoint are synthetic: mail lands in `mail`, and a Google code answers with
// the profile registered for it in `googleProfiles`.
import { readFile, readdir } from 'node:fs/promises';
import { expect } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildWorker } from '../build.mjs';
import { initializeTestRecovery } from './recovery-fixture.js';

export const origin = 'http://localhost:8787';
export const authSecret = 'synthetic-access-secret-with-at-least-32-characters';
export const mail: { to: string; subject: string; text: string }[] = [];
/** A Google code and the profile Google proves for it; `emailVerified` defaults to true. */
export const googleProfiles = new Map<string, { email: string; sub: string; emailVerified?: boolean }>();
/**
 * The synthetic provider's behavior: `failures` sends fail with 500 first; while
 * `held` is set, each send waits until `release()` and counts in `waiting`.
 */
export const mailProvider = {
  failures: 0,
  waiting: 0,
  held: null as Promise<void> | null,
  hold() { let open!: () => void; this.held = new Promise(resolve => { open = resolve; }); this.release = () => { this.held = null; open(); }; },
  release() {},
};
/** Mail and Google configured. */
export const openBindings = { MAIL_FROM: 'noreply@example.invalid', RESEND_API_KEY: 'synthetic-resend-key',
  GOOGLE_CLIENT_ID: 'synthetic-google-client', GOOGLE_CLIENT_SECRET: 'synthetic-google-secret' };

export async function buildAccessWorker() {
  return buildWorker('tests/access-fixture-worker.ts', 'dist/access-fixture-worker.js');
}

export async function accessRuntime(bindings: Record<string, string>, assetsDirectory?: string): Promise<Miniflare> {
  const instance = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: 'dist/access-fixture-worker.js', compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    ...(assetsDirectory ? { assets: { directory: assetsDirectory, routerConfig: { has_user_worker: true } } } : {}),
    d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: authSecret, ...bindings },
    outboundService: async request => {
      if (request.url === 'https://api.resend.com/emails' && request.method === 'POST') {
        const body = await request.json() as { to: string[]; subject: string; text: string };
        if (mailProvider.failures > 0) { mailProvider.failures--; return new Response('synthetic outage', { status: 500 }); }
        if (mailProvider.held) { mailProvider.waiting++; await mailProvider.held; mailProvider.waiting--; }
        mail.push({ to: body.to[0]!, subject: body.subject, text: body.text });
        return Response.json({ id: 'synthetic-message' });
      }
      if (request.url === 'https://oauth2.googleapis.com/token' && request.method === 'POST') {
        const code = new URLSearchParams(await request.text()).get('code')!;
        const profile = googleProfiles.get(code);
        if (!profile) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        googleProfiles.delete(code);
        const now = Math.floor(Date.now() / 1000);
        const idToken = [{ alg: 'RS256', typ: 'JWT' }, { email: profile.email, sub: profile.sub, email_verified: profile.emailVerified ?? true, name: 'Synthetic Google Participant',
          iss: 'https://accounts.google.com', aud: 'synthetic-google-client', iat: now, exp: now + 3600 }]
          .map(part => Buffer.from(JSON.stringify(part)).toString('base64url')).concat('synthetic-signature').join('.');
        return Response.json({ access_token: 'synthetic-access', token_type: 'Bearer', expires_in: 3600, id_token: idToken });
      }
      throw new Error(`Unexpected external request ${request.url}`);
    },
  }));
  await instance.ready; await initializeTestRecovery(instance);
  const database = await instance.getD1Database('AUTH_DB');
  for (const name of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${name}`, 'utf8')).replaceAll('\n', ' '));
  expect((await instance.dispatchFetch(`${origin}/__fixture`)).status).toBe(200);
  return instance;
}

export const invitationLink = /https?:\/\/\S+\/accept-invitation\?token=[^\s<>"]+/;
export const verificationLink = /https?:\/\/\S+\/api\/auth\/verify-email\?[^\s<>"]+/;
/** The recovery link the email shows: the portal's own page with the token. */
export const resetLink = /https?:\/\/\S+\/reset-password\?token=[^\s<>"]+/;
/** The latest link of a kind sent to `email`. */
/** Waits until `ready()` holds: background work, such as a delivery after the answer, finishes on its own time. */
export async function until(ready: () => boolean, what: string) {
  await expect.poll(ready, { message: what, timeout: 5_000 }).toBe(true);
}
/**
 * Runs `send` and returns the link of the one new message of that kind to
 * `email`. Recovery and new verification links are sent after the answer.
 */
export async function nextLink(email: string, pattern: RegExp, send: () => Promise<unknown>): Promise<string> {
  const count = () => mail.filter(item => item.to === email && pattern.test(item.text)).length;
  const before = count();
  await send();
  await until(() => count() === before + 1, `a new message to ${email}`);
  return lastLink(email, pattern);
}
export function lastLink(email: string, pattern: RegExp): string {
  const message = mail.findLast(item => item.to === email && pattern.test(item.text));
  expect(message, `a message to ${email}`).toBeDefined();
  return pattern.exec(message!.text)![0];
}

/** An invitation issued by `admin` through the administration API, with the token its email carries. */
export async function invite(worker: Miniflare, admin: string, email: string) {
  const issued = await worker.dispatchFetch(`${origin}/api/portal/invitations`, { method: 'POST', redirect: 'manual',
    headers: { origin, cookie: admin, 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
  expect(issued.status).toBe(201);
  const { id } = await issued.json() as { id: string };
  return { id, token: new URL(lastLink(email, invitationLink)).searchParams.get('token')! };
}

/** An invitation written straight to the database, for a runtime that cannot send its email. */
export async function seedInvitation(worker: Miniflare, token: string, email: string) {
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))).toString('hex');
  await (await worker.getD1Database('AUTH_DB')).prepare('INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,createdAt) VALUES (?,?,?,?,?)')
    .bind(`invitation-${token}`, email, digest, Date.now() + 3_600_000, Date.now()).run();
}

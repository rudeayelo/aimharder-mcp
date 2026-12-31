// Invitations, their email and the access pages around them, at the public
// Worker boundary with the real Better Auth, D1 and account object. Only
// AimHarder and Resend are synthetic.
import { brand } from '../src/brand.js';
import { initializeTestRecovery } from './recovery-fixture.js';
import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildWorker } from '../build.mjs';
import { SyntheticAimHarder } from './aimharder-portal-fixture.js';
import { accountObjects, cookieOf, invite, postSignIn, vault, readInEnglish } from './sign-in-fixture.js';

let worker: Miniflare;
const origin = 'http://localhost:8787';
const messages: { to: string; subject: string; text: string; html: string }[] = [];
let failedSends = 0;
let mailFails = false;
let mailFailureStatus = 503;
let mailAcknowledgement = '{"id":"synthetic-message"}';
const upstream = new SyntheticAimHarder();
let accounts = 0;
/** Somebody with an AimHarder account, and the fields they type to sign in. */
function person() {
  const id = 6000 + ++accounts;
  const fields = { email: `athlete-${id}@example.invalid`, password: `synthetic-password-${id}` };
  upstream.accounts.set(fields.email, { id, password: fields.password, gyms: [{ role: 'client', gym: 'North gym', centre_url: 'north.aimharder.es', boid: 200 }] });
  return fields;
}
const signIn = (fields: Record<string, string>, on = worker) => postSignIn(on, origin, fields);
const get = (path: string, cookie = '') => worker.dispatchFetch(origin + path, { redirect: 'manual', headers: { cookie } });
const location = (response: { headers: { get(name: string): string | null } }) => response.headers.get('location');
const heading = (html: string) => /<h1 class="page-title">([^<]*)<\/h1>/.exec(html)?.[1];
/** The values of the hidden fields called `name`. */
const hidden = (html: string, name: string) => [...html.matchAll(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`, 'g'))].map(match => match[1]!.replaceAll('&amp;', '&'));
function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return worker.dispatchFetch(origin + path, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body), redirect: 'manual',
  });
}
beforeAll(async () => {
  await buildWorker('tests/portal-fixture-worker.ts', 'dist/portal-fixture-worker.js');
  worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: 'dist/portal-fixture-worker.js',
    compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    d1Databases: ['AUTH_DB','RECOVERY_DB'], durableObjects: accountObjects,
    bindings: { RECOVERY_AUTHORITY_ID:'synthetic-authority', AUTH_SECRET: 'synthetic-local-auth-secret-at-least-32-characters', BASE_URL: origin, ...vault,
      MAIL_FROM: 'noreply@example.invalid', RESEND_API_KEY: 'synthetic-resend-key' },
    outboundService: async request => {
      if (request.url === 'https://api.resend.com/emails' && request.method === 'POST') {
        expect(request.headers.get('authorization')).toBe('Bearer synthetic-resend-key');
        expect(request.headers.get('content-type')).toBe('application/json');
        const body = await request.json() as { from: string; to: string[]; subject: string; text: string; html: string };
        expect(body.from).toBe('noreply@example.invalid');
        expect(body.to).toHaveLength(1);
        const message = { ...body, to: body.to[0]! };
        if (mailFails) {
          failedSends++;
          return new Response('synthetic-private-provider-error', { status: mailFailureStatus,
            headers: { location: 'https://untrusted-mail.invalid/redirect' } });
        }
        messages.push(message);
        return new Response(mailAcknowledgement, { headers: { 'content-type': 'application/json' } });
      }
      return upstream.answer(request as unknown as Request);
    },
  }));
  await readInEnglish(worker).ready; await initializeTestRecovery(worker);
  const database = await worker.getD1Database('AUTH_DB');
  for (const migration of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${migration}`, 'utf8')).replaceAll('\n', ' '));
  await worker.dispatchFetch(origin + '/__fixture');
});
afterAll(async () => { await worker?.dispose(); });
let adminCookie = '';
/** Issues an invitation as the administrator and answers its ID and the token its email carries. */
async function issue(email: string) {
  const response = await post('/api/portal/invitations', { email }, { cookie: adminCookie });
  expect(response.status).toBe(201);
  const { id } = await response.json() as { id: string };
  return { id, token: new URL(messages.findLast(item => item.to === email)!.text.match(/http\S+/)![0]!).searchParams.get('token')! };
}

test('the owner accepts the first invitation with AimHarder and administers; only an administrator issues, lists and revokes invitations', async () => {
  const owner = await signIn({ invitation: 'synthetic-owner-invitation', ...person() });
  expect(owner.status).toBe(303);
  adminCookie = cookieOf(owner);
  expect((await post('/api/portal/invitations', { email: 'outsider@example.invalid' })).status).toBe(401);

  const { id, token } = await issue('member@example.invalid');
  const page = await get(`/accept-invitation?token=${encodeURIComponent(token)}`);
  expect(page.headers.get('referrer-policy')).toBe('strict-origin');
  const memberCookie = cookieOf(await signIn({ invitation: token, ...person() }));
  expect((await post('/api/portal/invitations', { email: 'other@example.invalid' }, { cookie: memberCookie })).status).toBe(403);
  const text = await (await get('/api/portal/invitations', adminCookie)).text();
  expect(text).toContain('accepted');
  expect(text).not.toContain(token);
  expect(text).not.toContain('tokenDigest');
  expect((await post(`/api/portal/invitations/${id}/revoke`, {}, { cookie: adminCookie })).status).toBe(409);

  for (const request of [
    post('/api/portal/invitations', { email: 'cross-origin@example.invalid' }, { cookie: adminCookie, origin: 'https://attacker.invalid' }),
    worker.dispatchFetch(origin + '/portal/invitations', { method: 'POST', headers: { origin: 'https://attacker.invalid', cookie: adminCookie }, body: 'email=cross-origin@example.invalid' }),
    worker.dispatchFetch(origin + '/portal/sign-in', { method: 'POST', headers: { origin: 'null', 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=synthetic@example.invalid&password=synthetic' }),
  ]) expect((await request).status).toBe(403);

  expect((await worker.dispatchFetch(origin + '/portal/sign-out', { method: 'POST', redirect: 'manual', headers: { origin, cookie: memberCookie, 'content-type': 'application/x-www-form-urlencoded' }, body: '' })).status).toBe(303);
  expect(await (await get('/api/auth/get-session', memberCookie)).json()).toBe(null);
});

test('an invitation that cannot be used says why, on arrival and from an open form, without asking AimHarder; used, withdrawn and unknown are one answer', async () => {
  const expired = await issue('expired@example.invalid');
  // Synthetic clock: the invitation's seven days are over.
  await (await worker.getD1Database('AUTH_DB')).prepare('UPDATE portal_invitation SET expiresAt=? WHERE id=?').bind(Date.now() - 1, expired.id).run();
  const expiredPage = await get(`/accept-invitation?token=${expired.token}`);
  expect(expiredPage.status).toBe(410);
  const expiredHtml = await expiredPage.text();
  expect(heading(expiredHtml)).toBe('This invitation has expired');
  expect(expiredHtml).toContain('Invitations work for 7 days. Ask for a new one.');
  expect(expiredHtml).toContain(`href="mailto:${brand.supportEmail}"`);

  const withdrawn = await issue('withdrawn@example.invalid');
  expect((await post(`/api/portal/invitations/${withdrawn.id}/revoke`, {}, { cookie: adminCookie })).status).toBe(200);
  const used = await issue('used@example.invalid');
  expect((await signIn({ invitation: used.token, ...person() })).status).toBe(303);
  const unknown = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const answers = await Promise.all([withdrawn.token, used.token, unknown].map(async token => {
    const response = await get(`/accept-invitation?token=${token}`);
    return { status: response.status, html: (await response.text()).replaceAll(token, 'TOKEN') };
  }));
  expect(answers[0]!.status).toBe(410);
  expect(heading(answers[0]!.html)).toBe('This invitation can’t be used');
  expect(answers[0]!.html).toContain('It was already accepted or withdrawn. If you accepted it, sign in. If not, ask for a new invitation.');
  expect(answers[1]).toEqual(answers[0]);
  expect(answers[2]).toEqual(answers[0]);

  upstream.calls.length = 0;
  for (const [token, title] of [[expired.token, 'This invitation has expired'], [withdrawn.token, 'This invitation can’t be used']] as const)
    expect(heading(await (await signIn({ invitation: token, ...person() })).text())).toBe(title);
  expect(upstream.calls).toEqual([]);
});

test('signed-out pages go to Sign in and come back; only portal pages are accepted as the way back', async () => {
  const member = person();
  await signIn({ invitation: (await issue('way-back@example.invalid')).token, ...member });
  for (const path of ['/connections', '/connect-clients', '/account', '/admin/invitations']) {
    const signedOut = await get(path);
    expect([signedOut.status, location(signedOut)], path).toEqual([303, `/sign-in?${new URLSearchParams({ next: path })}`]);
  }
  const fresh = await (await get('/sign-in?next=%2Faccount')).text();
  expect(fresh).not.toContain('You were signed out');
  expect(hidden(fresh, 'next')).toContain('/account');
  // The browser still carried a session that no longer counts.
  const ended = await get('/account', 'better-auth.session_token=synthetic-ended-session; portal_lang=es');
  expect(location(ended)).toBe('/sign-in?next=%2Faccount&expired=1');
  const banner = await (await get(location(ended)!, 'portal_lang=es')).text();
  expect(banner).toContain('Se cerró tu sesión');
  expect(banner).toContain('Inicia sesión para volver a Cuenta.');
  // A failed attempt keeps the way back.
  const failed = await (await signIn({ ...member, password: 'synthetic-wrong-password', next: '/account' })).text();
  expect(hidden(failed.split('<footer')[0]!, 'next')).toEqual(['/account']);
  const returned = await signIn({ ...member, next: '/account' });
  expect([returned.status, location(returned)]).toEqual([303, '/account']);

  for (const next of ['https://attacker.example/', '//attacker.example/x', '/\\attacker.example', '/%2F%2Fattacker.example', '/%2e%2e//attacker.example',
    '/sign-in/..//attacker.example', '/api/auth/sign-out', '/portal/sign-out', '/mcp', 'javascript:alert(1)']) {
    const page = await (await get(`/sign-in?${new URLSearchParams({ next })}`)).text();
    expect(page.split('<footer')[0], next).not.toContain('name="next"');
    expect(location(await signIn({ ...member, next })), next).toBe('/');
  }
  // API routes keep their JSON answers.
  const apiAnswer = await get('/api/portal/connections');
  expect([apiAnswer.status, apiAnswer.headers.get('content-type')]).toEqual([401, 'application/json']);
});

test('the invitation email is sent as HTML and plain text in the language of the administrator who sends it, with nothing that runs, tracks or loads from elsewhere', async () => {
  for (const [locale, subject, title, asks, lifetime] of [
    ['en', `Your ${brand.name} invitation`, 'You’re invited', 'Accept with your AimHarder email and password', 'The link works for 7 days.'],
    ['es', `Tu invitación a ${brand.name}`, 'Tienes una invitación', 'Acepta con tu correo y tu contraseña de AimHarder', 'El enlace funciona durante 7 días.'],
  ] as const) {
    // The longest address the form accepts: its request still fits the provider bound (mail.ts refuses a bigger one).
    const email = `${locale}${'a'.repeat(62)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(52)}.invalid`;
    const sent = await worker.dispatchFetch(origin + '/portal/invitations', { method: 'POST', redirect: 'manual',
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded', cookie: `${adminCookie}; portal_lang=${locale}` }, body: new URLSearchParams({ email }).toString() });
    expect(sent.status).toBe(201);
    const message = messages.findLast(item => item.to === email)!;
    const link = message.text.match(/http\S+/)![0]!;
    expect(message.subject).toBe(subject);
    // Plain text: subject first, how to accept right before the link alone on its line, the lifetime, support and disclosure.
    expect(message.text.startsWith(`${subject}\n\n`)).toBe(true);
    expect(message.text).toContain(`\n\n${asks}:\n\n${link}\n\n${lifetime}\n\n`);
    expect(message.text).toContain(`${brand.name} · ${brand.domain}`);
    expect(message.text).toContain(brand.supportEmail);
    expect(Math.max(...message.text.split('\n').filter(line => line !== link).map(line => line.length))).toBeLessThanOrEqual(54);
    // HTML: the same link on the button and in the fallback, escaped; two logo images from BASE_URL.
    const escaped = link.replaceAll('&', '&amp;');
    expect(message.html).toContain(`<html lang="${locale}">`);
    expect(message.html).toContain(`>${title}</h1>`);
    expect(message.html).toContain(`${asks}. ${lifetime}`);
    expect(/class="button-label" href="([^"]+)"/.exec(message.html)![1]).toBe(escaped);
    expect(message.html).toContain(`>${escaped}</a>`);
    const images = [...message.html.matchAll(/<img\b[^>]*>/g)].map(match => match[0]);
    expect(images).toHaveLength(2);
    for (const image of images) expect(image).toContain(`alt="${brand.name}"`);
    // Nothing that runs, tracks or loads from elsewhere: every address is the link, BASE_URL or mailto.
    expect(message.html).not.toMatch(/<script|@import|@font-face|url\(/i);
    for (const [, address = ''] of message.html.matchAll(/(?:href|src)="([^"]+)"/g))
      expect(address === escaped || address.startsWith(`${origin}/assets/email/`) || address === `mailto:${brand.supportEmail}`, address).toBe(true);
    for (const [, set = ''] of message.html.matchAll(/srcset="([^"]+)"/g))
      for (const candidate of set.split(', ')) expect(candidate.startsWith(`${origin}/assets/email/`), candidate).toBe(true);
  }
});

test('an invitation that could not be delivered is withdrawn and the administrator is told', async () => {
  mailFails = true;
  try { expect((await post('/api/portal/invitations', { email: 'undelivered@example.invalid' }, { cookie: adminCookie })).status).toBe(503); }
  finally { mailFails = false; }
  const data = await (await get('/api/portal/invitations', adminCookie)).json() as { invitations: { email: string; status: string }[] };
  expect(data.invitations.find(item => item.email === 'undelivered@example.invalid')?.status).toBe('revoked');
});

test('Resend redirects, credential errors and rate limits fail safely without following or retrying the send', async () => {
  mailFails = true;
  try {
    for (const status of [302, 401, 429, 503]) {
      mailFailureStatus = status;
      const before = failedSends;
      const response = await post('/api/portal/invitations', { email: `failure-${status}@example.invalid` }, { cookie: adminCookie });
      expect(response.status).toBe(503);
      expect(await response.text()).toBe('{"message":"The invitation could not be delivered. Please try later."}');
      expect(failedSends - before).toBe(1);
    }
  } finally { mailFails = false; mailFailureStatus = 503; }
});

test('a successful provider status without a bounded message acknowledgement is unavailable to the participant', async () => {
  try {
    for (const [index, body] of ['{}', 'not-json', '{"id":"' + 'x'.repeat(5000) + '"}'].entries()) {
      mailAcknowledgement = body;
      const response = await post('/api/portal/invitations', { email: `bad-ack-${index}@example.invalid` }, { cookie: adminCookie });
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain(body);
    }
  } finally { mailAcknowledgement = '{"id":"synthetic-message"}'; }
});

test('the production entry has no fixture routes, and without a complete mail configuration it signs people in but sends no invitation', async () => {
  await buildWorker();
  for (const configuration of [{}, { RESEND_API_KEY: ' ', MAIL_FROM: 'noreply@example.invalid' }, { RESEND_API_KEY: 'synthetic-key', MAIL_FROM: 'noreply@example.invalid\r\nBcc: hidden@example.invalid' }]) {
    const production = new Miniflare(convertV4MiniflareOptions({
      modules: true, scriptPath: 'dist/worker.js', compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
      d1Databases: ['AUTH_DB','RECOVERY_DB'], durableObjects: accountObjects,
      bindings: { RECOVERY_AUTHORITY_ID:'synthetic-authority', AUTH_SECRET: 'synthetic-unconfigured-secret-at-least-32-characters', BASE_URL: origin, ...vault, ...configuration },
      outboundService: request => upstream.answer(request as unknown as Request),
    }));
    try {
      await production.ready; await initializeTestRecovery(production);
      const db = await production.getD1Database('AUTH_DB');
      for (const file of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
        await db.exec((await readFile(`migrations/${file}`, 'utf8')).replaceAll('\n', ' '));
      for (const path of ['/__fixture', '/__mail', '/api/portal/bootstrap'])
        expect((await production.dispatchFetch(origin + path)).status).toBe(404);
      const owner = await signIn({ invitation: await invite(production, 'owner@example.invalid', { role: 'admin' }), ...person() }, production);
      expect(owner.status).toBe(303);
      const denied = await production.dispatchFetch(origin + '/api/portal/invitations', { method: 'POST', headers: { origin, 'content-type': 'application/json', cookie: cookieOf(owner) }, body: '{"email":"closed@example.invalid"}' });
      expect(denied.status).toBe(503);
      expect(upstream.unexpected).toEqual([]);
    } finally { await production.dispose(); }
  }
});

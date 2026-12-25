/**
 * Settings › Account at the public Worker boundary (#172, #155, #156): change
 * and add the portal password, link and unlink Google, sign in again for a
 * task that needs a fresh session, and the last-method rule under concurrent
 * requests. Real workerd, D1 and Better Auth; only Google's token endpoint and
 * Resend are synthetic.
 */
import { brand } from '../src/brand.js';
import { initializeTestRecovery } from './recovery-fixture.js';
import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildWorker } from '../build.mjs';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const origin = 'http://localhost:8791';
const password = 'synthetic-account-password';
let worker: Miniflare;
const mail: { to: string[]; subject: string; text: string }[] = [];
const googleCodes = new Map<string, { email: string; sub: string }>();
let admin = '';

type Answer = { status: number; headers: { get(name: string): string | null; getSetCookie(): string[] } };
const cookies = (response: Answer) => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
/** The browser's cookie jar after a response: new values replace old ones of the same name. */
function jar(before: string, response: Answer) {
  const values = new Map(before.split('; ').filter(Boolean).map(pair => [pair.split('=')[0]!, pair] as const));
  for (const pair of cookies(response).split('; ').filter(Boolean)) values.set(pair.split('=')[0]!, pair);
  return [...values.values()].join('; ');
}
const post = (path: string, body: unknown, cookie = '', invitation = '') => worker.dispatchFetch(origin + path, { method: 'POST', redirect: 'manual',
  headers: { origin, 'content-type': 'application/json', cookie, 'x-portal-invitation': invitation }, body: JSON.stringify(body) });
const form = (path: string, fields: Record<string, string>, cookie = '') => worker.dispatchFetch(origin + path, { method: 'POST', redirect: 'manual',
  headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
const get = (path: string, cookie = '') => worker.dispatchFetch(origin + path, { redirect: 'manual', headers: { cookie } });
const messageUrl = (email: string, subject: string) => mail.findLast(item => item.to[0] === email && item.subject === subject)!.text.match(/http[^\s]+/)![0]!;
const signIn = (email: string, secret = password) => post('/api/auth/sign-in/email', { email, password: secret });
const methods = async (cookie: string) => (await (await get('/api/auth/list-accounts', cookie)).json() as { id: string; providerId: string }[]);

async function invite(email: string) {
  const issued = await post('/api/portal/invitations', { email }, admin);
  expect(issued.status).toBe(201);
  return new URL(messageUrl(email, `Your ${brand.name} invitation`)).searchParams.get('token')!;
}
async function passwordParticipant(email: string) {
  expect((await post('/api/auth/sign-up/email', { email, name: 'Synthetic Participant', password }, '', await invite(email))).status).toBe(200);
  await worker.dispatchFetch(messageUrl(email, `Verify your email for ${brand.name}`), { redirect: 'manual' });
  return cookies(await signIn(email));
}
/** Follow a portal form's 303 to Google and come back with this Google profile. */
async function throughGoogle(started: Answer, email: string, cookie = '') {
  expect(started.status).toBe(303);
  const google = new URL(started.headers.get('location')!);
  expect(google.origin).toBe('https://accounts.google.com');
  const code = crypto.randomUUID();
  googleCodes.set(code, { email, sub: `google-${email}` });
  return worker.dispatchFetch(`${origin}/api/auth/callback/google?code=${code}&state=${google.searchParams.get('state')}`, {
    redirect: 'manual', headers: { cookie: jar(cookie, started) } });
}
const googleSignIn = async (email: string) => throughGoogle(await form('/portal/google', {}), email);
async function googleParticipant(email: string) {
  return cookies(await throughGoogle(await form('/portal/google', { invitation: await invite(email) }), email));
}
/** Authorize the operator-registered AI app for this person; its access and refresh tokens. */
async function aiApp(cookie: string) {
  const verifier = 'synthetic-account-settings-verifier-more-than-forty-three-characters';
  const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url');
  const authorize = await worker.dispatchFetch(origin + '/api/auth/oauth2/authorize?' + new URLSearchParams({ client_id: 'synthetic-ai-app', redirect_uri: 'http://127.0.0.1:9/callback',
    response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', scope: 'openid profile offline_access mcp:access', state: 'synthetic-state',
    resource: origin + '/mcp', prompt: 'consent' }), { headers: { cookie }, redirect: 'manual' });
  expect(authorize.status).toBe(200);
  const consent = await post('/api/auth/oauth2/consent', { accept: true, oauth_query: new URL((await authorize.json() as { url: string }).url, origin).search.slice(1) }, cookie);
  const code = new URL((await consent.json() as { url: string }).url).searchParams.get('code')!;
  const tokens = await worker.dispatchFetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'synthetic-ai-app', redirect_uri: 'http://127.0.0.1:9/callback', code, code_verifier: verifier, resource: origin + '/mcp' }) });
  expect(tokens.status).toBe(200);
  return await tokens.json() as { access_token: string; refresh_token: string };
}
/** Whether the AI app still works: it lists the MCP tools with its access token, and its refresh token renews the grant. */
async function aiAppWorks(app: { access_token: string; refresh_token: string }) {
  const client = new Client({ name: 'synthetic-ai-app', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  const tools = await client.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
    requestInit: { headers: { authorization: `Bearer ${app.access_token}` } },
    fetch: (url, init) => worker.dispatchFetch(String(url), init as never) as never,
  })).then(() => client.listTools()).then(list => list.tools.length > 0, () => false).finally(() => client.close());
  const refresh = await worker.dispatchFetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: 'synthetic-ai-app', refresh_token: app.refresh_token, resource: origin + '/mcp' }) });
  if (refresh.ok) app.refresh_token = (await refresh.json() as { refresh_token: string }).refresh_token;
  return { tools, refresh: refresh.status };
}
/** Synthetic time: the session was created six minutes ago. */
async function age(cookie: string) {
  const session = await (await get('/api/auth/get-session', cookie)).json() as { session: { id: string } };
  await (await worker.getD1Database('AUTH_DB')).prepare('UPDATE session SET createdAt=? WHERE id=?').bind(Date.now() - 6 * 60_000, session.session.id).run();
}

beforeAll(async () => {
  await buildWorker('tests/portal-fixture-worker.ts', 'dist/account-settings-fixture-worker.js');
  worker = new Miniflare(convertV4MiniflareOptions({ modules: true, scriptPath: 'dist/account-settings-fixture-worker.js',
    compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'], d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: 'synthetic-account-settings-secret-at-least-32-characters',
      RESEND_API_KEY: 'synthetic-resend-key', MAIL_FROM: 'noreply@example.invalid',
      GOOGLE_CLIENT_ID: 'synthetic-google-client', GOOGLE_CLIENT_SECRET: 'synthetic-google-secret' },
    outboundService: async request => {
      // The MCP endpoint reads the portal's own signing keys.
      if (request.url === origin + '/api/auth/jwks') return worker.dispatchFetch(request.url);
      if (request.url === 'https://api.resend.com/emails' && request.method === 'POST') {
        mail.push(await request.json() as typeof mail[number]);
        return Response.json({ id: 'synthetic-message' });
      }
      if (request.url === 'https://oauth2.googleapis.com/token' && request.method === 'POST') {
        const code = new URLSearchParams(await request.text()).get('code')!;
        const profile = googleCodes.get(code);
        if (!profile) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        googleCodes.delete(code);
        const jwt = [Buffer.from('{"alg":"RS256","typ":"JWT"}').toString('base64url'),
          Buffer.from(JSON.stringify({ ...profile, email_verified: true, name: 'Synthetic Google Participant', iss: 'https://accounts.google.com',
            aud: 'synthetic-google-client', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'synthetic-signature'].join('.');
        return Response.json({ access_token: 'synthetic-access', token_type: 'Bearer', expires_in: 3600, id_token: jwt });
      }
      throw new Error('Unexpected outbound request');
    },
  }));
  await worker.ready; await initializeTestRecovery(worker);
  const db = await worker.getD1Database('AUTH_DB');
  for (const file of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await db.exec((await readFile(`migrations/${file}`, 'utf8')).replaceAll('\n', ' '));
  await worker.dispatchFetch(origin + '/__fixture');
  // The operator registers each AI app; this one is synthetic.
  await db.batch([
    db.prepare('INSERT INTO oauthClient (id,clientId,name,redirectUris,tokenEndpointAuthMethod,applicationType,grantTypes,responseTypes,requirePKCE,scopes,skipConsent) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind('synthetic-ai-app', 'synthetic-ai-app', 'Synthetic AI app', JSON.stringify(['http://127.0.0.1:9/callback']), 'none', 'native',
        JSON.stringify(['authorization_code', 'refresh_token']), JSON.stringify(['code']), 1, JSON.stringify(['openid', 'profile', 'offline_access', 'mcp:access']), 0),
    db.prepare('INSERT OR IGNORE INTO oauthResource (id,identifier,name,allowedScopes) VALUES (?,?,?,?)').bind('synthetic-resource', origin + '/mcp', 'MCP account queries', JSON.stringify(['mcp:access'])),
    db.prepare('INSERT INTO oauthClientResource (id,clientId,resourceId) VALUES (?,?,?)').bind('synthetic-ai-app-resource', 'synthetic-ai-app', origin + '/mcp'),
  ]);
  expect((await post('/api/auth/sign-up/email', { email: 'owner@example.invalid', name: 'Owner', password }, '', 'synthetic-owner-invitation')).status).toBe(200);
  await worker.dispatchFetch(messageUrl('owner@example.invalid', `Verify your email for ${brand.name}`), { redirect: 'manual' });
  admin = cookies(await signIn('owner@example.invalid'));
});
afterAll(async () => { await worker?.dispose(); });

test('changing the portal password refuses a wrong current or short new password without a change, then keeps this browser and signs out the others', async () => {
  const email = 'change-password@example.invalid';
  const cookie = await passwordParticipant(email);
  const otherDevice = cookies(await signIn(email));
  const app = await aiApp(cookie);
  expect(await aiAppWorks(app)).toEqual({ tools: true, refresh: 200 });
  const accountPage = await get('/account', cookie);
  expect(accountPage.headers.get('cache-control')).toBe('no-store');
  const html = await accountPage.text();
  expect(html).toContain(email);
  expect(html).toContain('href="/account/change-password"');
  expect(html).not.toContain('href="/account/add-password"');

  const wrong = await form('/portal/account/change-password', { currentPassword: 'not-the-password', newPassword: 'synthetic-new-password' }, cookie);
  expect(wrong.status).toBe(400);
  expect(await wrong.text()).toContain('That is not your current password.');
  const short = await form('/portal/account/change-password', { currentPassword: password, newPassword: 'short' }, cookie);
  expect(short.status).toBe(400);
  expect(await short.text()).toContain('Use at least 8 characters.');
  expect((await signIn(email)).status).toBe(200);
  expect((await get('/account', otherDevice)).status).toBe(200);

  const changed = await form('/portal/account/change-password', { currentPassword: password, newPassword: 'synthetic-new-password' }, cookie);
  expect(changed.status).toBe(200);
  expect(await changed.text()).toContain('Password changed');
  expect((await get('/account', jar(cookie, changed))).status).toBe(200);
  // The other device's ended session goes to Sign in and back to Account.
  expect((await get('/account', otherDevice)).headers.get('location')).toBe('/sign-in?next=%2Faccount&expired=1');
  expect((await signIn(email)).status).toBe(401);
  expect((await signIn(email, 'synthetic-new-password')).status).toBe(200);
  expect(await aiAppWorks(app)).toEqual({ tools: true, refresh: 200 });
});

test('an overlong current password is reported on its own field, and a change that fails after the new password was written says only what the portal knows', async () => {
  const email = 'change-unconfirmed@example.invalid';
  const cookie = await passwordParticipant(email);
  const long = await (await form('/portal/account/change-password', { currentPassword: 'x'.repeat(129), newPassword: 'synthetic-new-password' }, cookie)).text();
  expect(long).toContain('id="field-currentPassword-error"');
  expect(long).not.toContain('id="field-newPassword-error"');

  // A storage fault after the password write: this browser's replacement session cannot be created.
  const userId = (await (await get('/api/auth/get-session', cookie)).json() as { user: { id: string } }).user.id;
  const db = await worker.getD1Database('AUTH_DB');
  await db.exec(`CREATE TRIGGER synthetic_session_fault BEFORE INSERT ON session WHEN NEW.userId='${userId}' BEGIN SELECT RAISE(ABORT, 'synthetic session fault'); END`);
  try {
    const failed = await form('/portal/account/change-password', { currentPassword: password, newPassword: 'synthetic-new-password' }, cookie);
    expect(failed.status).toBeGreaterThanOrEqual(500);
    const html = await failed.text();
    expect(html).toContain('Password change not confirmed');
    expect(html).toContain('href="/sign-in"');
    expect(html).toContain('href="/recover"');
    expect(html).not.toContain('Nothing was changed');
  } finally { await db.exec('DROP TRIGGER synthetic_session_fault'); }
  // The new password was saved: the page did not claim otherwise.
  expect((await signIn(email, 'synthetic-new-password')).status).toBe(200);
});

test('a Google-only account never sees the change form, and adds a password only after a fresh Google sign-in that returns to the form without adding it', async () => {
  const email = 'google-only@example.invalid';
  let cookie = await googleParticipant(email);
  const html = await (await get('/account', cookie)).text();
  expect(html).toContain('Your only sign-in method');
  expect(html).toContain('href="/account/add-password"');
  expect(html).not.toContain('href="/account/change-password"');
  expect(html).not.toContain('href="/account/unlink-google"');
  expect((await get('/account/change-password', cookie)).headers.get('location')).toBe('/account');
  expect((await form('/portal/account/change-password', { currentPassword: 'x', newPassword: 'synthetic-new-password' }, cookie)).headers.get('location')).toBe('/account');

  await age(cookie);
  const again = await (await get('/account/add-password', cookie)).text();
  expect(again).toContain('Sign in again to continue');
  expect(again).toContain('<input type="hidden" name="task" value="add-password">');
  expect(again).not.toContain('type="password"');
  const stale = await form('/portal/add-password', { password }, cookie);
  expect(stale.status).toBe(403);
  expect(await stale.text()).toContain('Continue with Google');

  // Picking another Google account that has its own portal account ends in that account's Account page.
  const other = 'google-only-other@example.invalid';
  await googleParticipant(other);
  const elsewhere = await throughGoogle(await form('/portal/google', { task: 'add-password' }, cookie), other, cookie);
  const resumed = new URL(elsewhere.headers.get('location')!);
  expect(resumed.pathname).toBe('/account/add-password');
  expect((await get(resumed.pathname + resumed.search, jar(cookie, elsewhere))).headers.get('location')).toBe('/account');

  const back = await throughGoogle(await form('/portal/google', { task: 'add-password' }, cookie), email, cookie);
  const location = new URL(back.headers.get('location')!);
  expect(location.pathname).toBe('/account/add-password');
  cookie = jar(cookie, back);
  expect(await (await get(location.pathname + location.search, cookie)).text()).toContain('name="password"');
  expect((await signIn(email)).status).toBe(401);

  // Any JSON value may reach the API: `null` gets the same 400 as a missing password.
  expect((await post('/api/portal/password', null, cookie)).status).toBe(400);
  const short = await form('/portal/add-password', { password: 'short' }, cookie);
  expect(short.status).toBe(400);
  expect(await short.text()).toContain('Use at least 8 characters.');
  const added = await form('/portal/add-password', { password }, cookie);
  expect(added.status).toBe(200);
  const after = await added.text();
  expect(after).toContain('Portal password added');
  expect(after).toContain('href="/account/unlink-google"');
  expect((await signIn(email)).status).toBe(200);
});

test('linking and unlinking Google ask for a fresh password sign-in that returns to the task, and after unlinking Google no longer reaches the account', async () => {
  const email = 'unlink@example.invalid';
  let cookie = await passwordParticipant(email);
  await age(cookie);
  const stale = await form('/portal/link-google', {}, cookie);
  expect(stale.status).toBe(403);
  const again = await stale.text();
  expect(again).toContain('<input type="hidden" name="task" value="link-google">');
  // Language and Theme return to the prompt, which stays open.
  expect(again).toContain(`href="/lang/es?next=${encodeURIComponent('/account/link-google')}"`);
  expect(await (await get('/account/link-google', cookie)).text()).toContain('<input type="hidden" name="task" value="link-google">');
  expect(again).toContain('name="password"');
  expect(again).not.toContain('Continue with Google');
  const failed = await form('/portal/account/sign-in-again', { task: 'link-google', email, password: 'not-the-password' }, cookie);
  expect(failed.status).toBe(401);
  expect(await failed.text()).toContain('Email or password is incorrect');
  const renewed = await form('/portal/account/sign-in-again', { task: 'link-google', email, password }, cookie);
  expect(renewed.headers.get('location')).toBe('/account');
  cookie = jar(cookie, renewed);
  expect((await methods(cookie)).map(method => method.providerId)).toEqual(['credential']);

  const linked = await throughGoogle(await form('/portal/link-google', {}, cookie), email, cookie);
  expect(linked.headers.get('location')).toBe(origin + '/account');
  expect(await (await get('/account', cookie)).text()).toContain('href="/account/unlink-google"');

  await age(cookie);
  expect(await (await get('/account/unlink-google', cookie)).text()).toContain('<input type="hidden" name="task" value="unlink-google">');
  // Another valid portal login continues in its own account, never in this task.
  const other = 'unlink-other@example.invalid';
  await passwordParticipant(other);
  const elsewhere = await form('/portal/account/sign-in-again', { task: 'unlink-google', email: other, password }, cookie);
  expect(elsewhere.headers.get('location')).toBe('/account');
  expect((await (await get('/api/auth/get-session', jar(cookie, elsewhere))).json() as { user: { email: string } }).user.email).toBe(other);
  const back = await form('/portal/account/sign-in-again', { task: 'unlink-google', email, password }, cookie);
  expect(back.headers.get('location')).toBe('/account/unlink-google');
  cookie = jar(cookie, back);
  const confirmation = await (await get('/account/unlink-google', cookie)).text();
  expect(confirmation).toContain('Unlink Google?');
  expect(confirmation).toContain('action="/portal/account/unlink-google"');
  expect((await methods(cookie)).map(method => method.providerId).sort()).toEqual(['credential', 'google']);

  const app = await aiApp(cookie);
  const unlinked = await form('/portal/account/unlink-google', {}, cookie);
  expect(unlinked.headers.get('location')).toBe('/account');
  const google = await googleSignIn(email);
  expect(google.headers.get('location')).toContain('error=account_not_linked');
  expect(await (await get('/api/auth/get-session', cookies(google))).json()).toBeNull();
  expect((await methods(cookie)).map(method => method.providerId)).toEqual(['credential']);
  expect((await signIn(email)).status).toBe(200);
  expect(await (await get('/account', cookie)).text()).toContain('action="/portal/link-google"');
  expect(await aiAppWorks(app)).toEqual({ tools: true, refresh: 200 });
});

test('the last sign-in method survives concurrent removals', async () => {
  // Nothing removes a password: with it fixed, Google is the only method that can go.
  const both = 'concurrent-both@example.invalid';
  let cookie = await passwordParticipant(both);
  cookie = jar(cookie, await throughGoogle(await form('/portal/link-google', {}, cookie), both, cookie));
  const idOf = async (provider: string) => (await methods(cookie)).find(method => method.providerId === provider)!.id;
  const [credentialId, googleId] = [await idOf('credential'), await idOf('google')];
  expect((await post('/api/auth/unlink-account', { accountId: credentialId }, cookie)).status).toBe(403);
  expect((await methods(cookie)).map(method => method.providerId).sort()).toEqual(['credential', 'google']);
  // Removing both at once leaves the password.
  const results = await Promise.all([
    form('/portal/account/unlink-google', {}, cookie),
    post('/api/auth/unlink-account', { accountId: googleId }, cookie),
    post('/api/auth/unlink-account', { accountId: credentialId }, cookie),
  ]);
  expect(results[2]!.status).toBe(403);
  expect((await methods(cookie)).map(method => method.providerId)).toEqual(['credential']);
  expect((await signIn(both)).status).toBe(200);

  // Google only: Google cannot be unlinked, also while a password is being added.
  const only = 'concurrent-google@example.invalid';
  const onlyCookie = await googleParticipant(only);
  const onlyGoogle = (await methods(onlyCookie))[0]!.id;
  expect((await post('/api/auth/unlink-account', { accountId: onlyGoogle }, onlyCookie)).status).toBe(403);
  await Promise.all([
    form('/portal/add-password', { password }, onlyCookie),
    post('/api/auth/unlink-account', { accountId: onlyGoogle }, onlyCookie),
  ]);
  const remaining = (await methods(onlyCookie)).map(method => method.providerId);
  expect(remaining).toContain('credential');
  expect((await signIn(only)).status).toBe(200);

  // An old session cannot unlink through the maintained endpoint either.
  const stale = 'stale-unlink@example.invalid';
  let staleCookie = await googleParticipant(stale);
  staleCookie = jar(staleCookie, await form('/portal/add-password', { password }, staleCookie));
  await age(staleCookie);
  const staleGoogle = (await methods(staleCookie)).find(method => method.providerId === 'google')!.id;
  expect((await post('/api/auth/unlink-account', { accountId: staleGoogle }, staleCookie)).status).toBe(403);
  expect((await form('/portal/account/unlink-google', {}, staleCookie)).status).toBe(403);
  expect((await methods(staleCookie)).map(method => method.providerId).sort()).toEqual(['credential', 'google']);
});

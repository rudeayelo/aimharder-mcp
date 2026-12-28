// Signing in with the AimHarder account (#201, #203): the real Worker, D1,
// Better Auth and account object, with a synthetic AimHarder at the outbound
// boundary. What each case must show: the page, the session, what was stored
// and how many requests AimHarder received.
import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startPortal, SyntheticAimHarder, type Portal } from './aimharder-portal-fixture.js';
import { allowApp, App, chatgpt, pressInConsent, registerApps, workerFetch } from './ai-apps-fixture.js';
import { cookieOf, identityKey, invite, postSignIn, vault } from './sign-in-fixture.js';
import { encryptConnection } from '../src/vault.js';

const origin = 'http://localhost:8821';
const telemetryOrigin = 'https://telemetry.example.invalid';
/** AimHarder, the telemetry collector and the fixture's meeting point: everything this Worker sends out. */
class Outside extends SyntheticAimHarder {
  readonly telemetry: string[] = [];
  /** Admissions wait here until this many have arrived. */
  meeting = { expected: 0, arrived: 0, open: () => {}, all: Promise.resolve() };
  expect(expected: number) { let open = () => {}; const all = new Promise<void>(resolve => { open = resolve; }); this.meeting = { expected, arrived: 0, open, all }; }
  override async answer(request: Request): Promise<Response> {
    if (new URL(request.url).hostname === 'synthetic-scheduler.invalid') {
      if (++this.meeting.arrived >= this.meeting.expected) this.meeting.open();
      await this.meeting.all;
      return new Response(null, { status: 204 });
    }
    if (new URL(request.url).origin !== telemetryOrigin) return super.answer(request);
    this.telemetry.push(await request.text());
    return new Response(null, { status: 202 });
  }
}
const upstream = new Outside();
let portal: Portal;
const gym = (id: string, boid: number) => ({ role: 'client', gym: `Gym ${id}`, centre_url: `${id}.aimharder.es`, boid });
type Athlete = { id: number; email: string; password: string };
let accounts = 0;
/** A new person at AimHarder, with their own email, password and ID. */
function person(gyms = [gym('north', 200)]): Athlete {
  const id = 70_001_000 + ++accounts;
  const email = `athlete-${id}@example.invalid`;
  upstream.accounts.set(email, { id, password: `synthetic-password-${id}`, gyms });
  return { id, email, password: `synthetic-password-${id}` };
}
const get = (path: string, cookie = '') => portal.worker.dispatchFetch(origin + path, { headers: { cookie }, redirect: 'manual' });
const sessionOf = async (cookie: string) => (await get('/api/auth/get-session', cookie)).json() as Promise<{ user: { id: string; email: string } } | null>;
// Each attempt comes from its own address, so only the test of the limit meets the limit.
let addresses = 0;
const signIn = (athlete: Pick<Athlete, 'email' | 'password'>, fields: Record<string, string> = {}, address = `198.51.100.${++addresses}`, headers: Record<string, string> = {}) =>
  postSignIn(portal.worker, origin, { email: athlete.email, password: athlete.password, ...fields }, { 'cf-connecting-ip': address, ...headers });
const logins = () => upstream.calls.filter(call => call === 'POST /api/login').length;
const database = () => portal.worker.getD1Database('AUTH_DB');
const count = async (sql: string, ...values: unknown[]) => (await (await database()).prepare(`SELECT COUNT(*) AS n ${sql}`).bind(...values).first<{ n: number }>())!.n;

/** Somebody who accepted an invitation and is signed in. */
async function participant(invited: string, athlete = person(), role: 'user' | 'admin' = 'user') {
  const response = await signIn(athlete, { invitation: await invite(portal.worker, invited, { role }) });
  expect(response.status).toBe(303);
  const cookie = cookieOf(response);
  return { ...athlete, cookie, userId: (await sessionOf(cookie))!.user.id };
}
/** Asks for the account context from an AI app, with the authorization it already has. */
async function askFrom(app: App) {
  const client = new Client({ name: 'synthetic-app', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), { fetch: workerFetch(portal), requestInit: { headers: { authorization: `Bearer ${app.savedTokens!.access_token}` } } }));
    return await client.callTool({ name: 'get_account_context', arguments: {} }) as { isError?: boolean; structuredContent?: unknown; content: { text: string }[] };
  } finally { await client.close(); }
}
const authorizedApp = async (cookie: string) => { const app = new App(chatgpt.id, chatgpt.callback); await allowApp(portal, app, cookie); return app; };
/** The access token a refresh gives, which needs the grant to be alive. */
async function refresh(app: App) {
  const response = await portal.worker.dispatchFetch(`${origin}/api/auth/oauth2/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: app.id, refresh_token: app.savedTokens!.refresh_token!, resource: `${origin}/mcp` }).toString() });
  expect(response.status).toBe(200);
  app.savedTokens = await response.json() as NonNullable<App['savedTokens']>;
}

beforeAll(async () => { portal = await startPortal(upstream, 'aimharder-sign-in-worker', origin, {
  LOGNORTH_ENABLED: 'true', LOGNORTH_URL: telemetryOrigin, LOGNORTH_API_KEY: `lgn-${'a'.repeat(64)}`, LOGNORTH_ENVIRONMENT: 'synthetic', LOGNORTH_RELEASE: 'sign-in' });
  await registerApps(portal);
});
beforeEach(() => { upstream.calls.length = 0; upstream.overrides.clear(); });
afterAll(async () => { await portal?.dispose(); expect(upstream.unexpected).toEqual([]); });

test('an invited person signs in with an AimHarder email that is not the invited one, and lands in first setup', async () => {
  const athlete = person();
  const token = await invite(portal.worker, 'invited@example.invalid');
  const page = await (await get(`/accept-invitation?token=${token}`)).text();
  expect(page).toContain('Accept your invitation');
  expect(page).toContain('name="email"');
  const response = await signIn(athlete, { invitation: token });
  expect(response.status).toBe(303);
  expect(response.headers.get('location')).toBe('/');
  const cookie = cookieOf(response);
  // The invited address stays the person's address here; the AimHarder email is only the sign-in.
  expect((await sessionOf(cookie))?.user.email).toBe('invited@example.invalid');
  expect(await (await get('/api/portal/aimharder', cookie)).json()).toMatchObject({ status: 'connected', selectedGym: { id: 'north' }, aimharderEmail: athlete.email });
  expect((await get('/', cookie)).headers.get('location')).toBe('/setup/app');
});

test('an accepted invitation admits nobody else; its person returns with the AimHarder email, and a wrong password says one thing', async () => {
  const athlete = person();
  const token = await invite(portal.worker, 'returning@example.invalid');
  const first = cookieOf(await signIn(athlete, { invitation: token }));
  const second = await signIn(person(), { invitation: token });
  expect(second.status).toBe(410);
  expect(await second.text()).toContain('can’t be used');
  expect(second.headers.getSetCookie().join()).not.toContain('session_token');
  const again = await signIn(athlete);
  expect([again.status, again.headers.get('location')]).toEqual([303, '/']);
  expect((await sessionOf(cookieOf(again)))!.user.id).toBe((await sessionOf(first))!.user.id);

  const wrong = await signIn({ ...athlete, password: 'not-the-password' });
  const page = await wrong.text();
  expect(wrong.status).toBe(401);
  expect(page).toContain('We couldn’t sign you in');
  expect(page).toContain(`value="${athlete.email}"`);
  expect(page).not.toContain('not-the-password');
  expect(wrong.headers.getSetCookie().join()).not.toContain('session_token');

  // An email nobody here signs in with gets the same answer, and AimHarder is not asked.
  upstream.calls.length = 0;
  const unknown = await signIn(person());
  expect(unknown.status).toBe(401);
  expect(await unknown.text()).toContain('We couldn’t sign you in');
  expect(upstream.calls).toEqual([]);
});

// The case that matters most: somebody changes the password in AimHarder and
// signs in here with the new one.
for (const noticed of [false, true]) test(`a new AimHarder password just works here, ${noticed ? 'after an AI app was refused with the old one' : 'before any AI app noticed'}`, async () => {
  const athlete = await participant(`changed-${noticed}@example.invalid`);
  const app = await authorizedApp(athlete.cookie);
  expect(await askFrom(app)).toMatchObject({ structuredContent: { selectedGym: { id: 'north' } } });
  await (await database()).prepare('UPDATE portal_aimharder_connection SET updatedAt=1 WHERE userId=?').bind(athlete.userId).run();
  // Signing in with nothing changed leaves the saved connection as it was, and the other browser signed in.
  expect((await signIn(athlete)).status).toBe(303);
  expect(await count('FROM portal_aimharder_connection WHERE userId=? AND updatedAt=1', athlete.userId)).toBe(1);
  expect(await sessionOf(athlete.cookie)).not.toBeNull();

  upstream.changePassword(athlete.email, 'synthetic-new-password');
  if (noticed) {
    const refused = await askFrom(app);
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toContain(`${origin}/sign-in`);
    expect(await (await get('/', athlete.cookie)).text()).toContain('AimHarder didn’t accept your saved password');
  }
  // The old password no longer opens anything, even while it is still the saved one.
  expect((await signIn(athlete)).status).toBe(401);

  upstream.calls.length = 0;
  const response = await signIn({ email: athlete.email, password: 'synthetic-new-password' });
  expect([response.status, response.headers.get('location')]).toEqual([303, '/']);
  expect(logins()).toBe(1);
  const cookie = cookieOf(response);
  const settings = await (await get('/', cookie)).text();
  expect(settings).not.toContain('didn’t accept');
  expect(settings).not.toContain('role="status"');
  expect(await (await get('/account', cookie)).text()).not.toContain('didn’t accept');
  // Another browser signed in with the old password is out; the AI app keeps its authorization.
  expect(await sessionOf(athlete.cookie)).toBeNull();
  expect(await askFrom(app)).toMatchObject({ structuredContent: { selectedGym: { id: 'north' } } });
  await refresh(app);
  expect(await askFrom(app)).toMatchObject({ structuredContent: { selectedGym: { id: 'north' } } });
  expect((await signIn(athlete)).status).toBe(401);
});

test('a new AimHarder email needs a new invitation, which moves the same account to it', async () => {
  const athlete = await participant('old-address@example.invalid');
  const other = await participant('neighbour@example.invalid');
  const account = upstream.accounts.get(athlete.email)!;
  upstream.accounts.delete(athlete.email);
  const moved = { email: 'moved-athlete@example.invalid', password: athlete.password };
  upstream.accounts.set(moved.email, account);
  upstream.calls.length = 0;
  expect((await signIn(moved)).status).toBe(401);
  expect(upstream.calls).toEqual([]);
  const response = await signIn(moved, { invitation: await invite(portal.worker, 'new-address@example.invalid') });
  expect(response.status).toBe(303);
  expect((await sessionOf(cookieOf(response)))!.user).toMatchObject({ id: athlete.userId, email: 'new-address@example.invalid' });
  expect((await signIn(moved)).status).toBe(303);

  // An email that now belongs to somebody else's AimHarder account does not open its former owner's.
  upstream.accounts.set(other.email, { ...upstream.accounts.get(person().email)!, password: other.password });
  expect((await signIn(other)).status).toBe(401);
  // With an invitation that person gets an account of their own.
  const newcomer = await signIn(other, { invitation: await invite(portal.worker, 'newcomer@example.invalid') });
  expect(newcomer.status).toBe(303);
  expect((await sessionOf(cookieOf(newcomer)))!.user.id).not.toBe(other.userId);
});

test('a suspended person stays out, with an invitation too, and the invitation is not spent', async () => {
  const athlete = await participant('suspended@example.invalid');
  const administrator = await participant('administrator@example.invalid', person(), 'admin');
  const suspended = await portal.worker.dispatchFetch(`${origin}/api/portal/participants/${athlete.userId}/suspend`, { method: 'POST', headers: { origin, cookie: administrator.cookie } });
  expect(suspended.status).toBe(204);
  upstream.calls.length = 0;
  expect((await signIn(athlete)).status).toBe(401);
  expect(upstream.calls).toEqual([]);
  const token = await invite(portal.worker, 'suspended-again@example.invalid');
  const refused = await signIn(athlete, { invitation: token });
  expect(refused.status).toBe(401);
  expect(refused.headers.getSetCookie().join()).not.toContain('session_token');
  expect(await sessionOf(athlete.cookie)).toBeNull();
  expect((await signIn(person(), { invitation: token })).status).toBe(303);
});

test('a sign-in delayed until after a newer password was saved changes nothing and opens nothing', async () => {
  const athlete = await participant('delayed@example.invalid');
  const app = await authorizedApp(athlete.cookie);
  // AimHarder has accepted the old password and its answer is still on the way.
  let arrive = () => {};
  upstream.hold = new Promise(resolve => { arrive = resolve; });
  upstream.calls.length = 0;
  const delayed = signIn(athlete);
  await expect.poll(() => upstream.calls).toContain('GET /api/whoami');
  upstream.hold = undefined;
  upstream.accounts.get(athlete.email)!.password = 'synthetic-newer-password';
  const newer = await signIn({ ...athlete, password: 'synthetic-newer-password' });
  expect(newer.status).toBe(303);
  arrive();
  const late = await delayed;
  expect(late.status).toBe(503);
  expect(await late.text()).toContain('Something went wrong');
  expect(late.headers.getSetCookie().join()).not.toContain('session_token');
  expect(await sessionOf(cookieOf(newer))).not.toBeNull();
  // The newer password is the saved one: AimHarder ends the earlier session, and an AI app still works.
  upstream.changePassword(athlete.email, 'synthetic-newer-password');
  expect(await askFrom(app)).toMatchObject({ structuredContent: { selectedGym: { id: 'north' } } });
});

test('the same form sent twice with a new password signs in twice, and neither answer ends the other session', async () => {
  const athlete = await participant('sent-twice@example.invalid');
  upstream.changePassword(athlete.email, 'synthetic-sent-twice');
  upstream.calls.length = 0;
  // AimHarder has accepted both before either answer arrives.
  const sent: { arrive: () => void; answer: ReturnType<typeof signIn> }[] = [];
  for (const nth of [1, 2]) {
    let arrive = () => {};
    upstream.hold = new Promise(resolve => { arrive = resolve; });
    sent.push({ arrive, answer: signIn({ ...athlete, password: 'synthetic-sent-twice' }) });
    await expect.poll(() => upstream.calls.filter(call => call === 'GET /api/whoami').length).toBe(nth);
  }
  upstream.hold = undefined;
  const cookies: string[] = [];
  for (const { arrive, answer } of sent) {
    arrive();
    const response = await answer;
    expect(response.status).toBe(303);
    cookies.push(cookieOf(response));
  }
  for (const cookie of cookies) expect((await sessionOf(cookie))?.user.id).toBe(athlete.userId);
  // The browser from before the change is out.
  expect(await sessionOf(athlete.cookie)).toBeNull();
});

test('a suspension in the middle of a sign-in wins: the invitation is kept, and no failure is forgotten', async () => {
  const athlete = await participant('suspended-midway@example.invalid');
  const db = await database();
  const suspended = "UPDATE portal_participant SET status='suspended',accessGeneration=accessGeneration+1";
  // Suspended while the sign-in is about to use a new invitation.
  const token = await invite(portal.worker, 'suspended-midway-again@example.invalid');
  upstream.expect(2);
  const using = signIn(athlete, { invitation: token }, undefined, { 'x-fixture-hold-admission': '1' });
  await expect.poll(() => upstream.meeting.arrived).toBe(1);
  await db.prepare(`${suspended} WHERE userId=?`).bind(athlete.userId).run();
  upstream.meeting.open();
  const stopped = await using;
  expect(stopped.status).toBe(401);
  expect(stopped.headers.getSetCookie().join()).not.toContain('session_token');
  expect(await count("FROM portal_invitation WHERE email='suspended-midway-again@example.invalid' AND acceptedAt IS NULL")).toBe(1);
  expect(await count("FROM user WHERE id=? AND email='suspended-midway@example.invalid'", athlete.userId)).toBe(1);

  // Suspended between saving the connection and opening the session.
  const active = "UPDATE portal_participant SET status='active' WHERE userId=?";
  await db.prepare(active).bind(athlete.userId).run();
  await db.prepare('DELETE FROM portal_sign_in_attempt').run();
  const wrong = { ...athlete, password: 'not-the-password' };
  for (let attempt = 0; attempt < 4; attempt++) expect((await signIn(wrong)).status).toBe(401);
  upstream.changePassword(athlete.email, 'synthetic-changed-midway');
  await db.exec(`CREATE TRIGGER suspend_midway AFTER UPDATE ON portal_aimharder_connection BEGIN ${suspended} WHERE userId=NEW.userId; END`);
  const refused = await signIn({ ...athlete, password: 'synthetic-changed-midway' }).finally(() => db.exec('DROP TRIGGER suspend_midway'));
  expect(refused.status).toBe(503);
  expect(refused.headers.getSetCookie().join()).not.toContain('session_token');
  await db.prepare(active).bind(athlete.userId).run();
  expect([(await signIn(wrong)).status, (await signIn(wrong)).status]).toEqual([401, 429]);
});

test('without its identity key the service signs nobody in, says so as its own failure and asks AimHarder nothing', async () => {
  const athlete = await participant('no-key@example.invalid');
  upstream.calls.length = 0;
  for (const key of ['missing', 'too-short']) {
    const response = await signIn(athlete, {}, undefined, { 'x-fixture-identity-key': key });
    expect(response.status).toBe(503);
    expect(await response.text()).toContain('Something went wrong');
    expect(response.headers.getSetCookie().join()).not.toContain('session_token');
  }
  expect(upstream.calls).toEqual([]);
});

test('two invitations used at once by one AimHarder account make one person, and one invitation used at once by two admits one', async () => {
  const athlete = person();
  const people = await count('FROM portal_participant');
  // Both have looked, found nobody and are about to write.
  const together = (attempts: [Athlete, string][]) => {
    upstream.expect(attempts.length);
    return Promise.all(attempts.map(([who, invitation]) => signIn(who, { invitation }, undefined, { 'x-fixture-hold-admission': '1' })));
  };
  const tokens = [await invite(portal.worker, 'race-one@example.invalid'), await invite(portal.worker, 'race-two@example.invalid')];
  const both = await together(tokens.map(invitation => [athlete, invitation]));
  expect(both.map(response => response.status)).toEqual([303, 303]);
  const [one, two] = await Promise.all(both.map(response => sessionOf(cookieOf(response))));
  expect(one!.user.id).toBe(two!.user.id);
  expect(await count('FROM portal_participant')).toBe(people + 1);

  const shared = await invite(portal.worker, 'race-shared@example.invalid');
  const rivals = await together([[person(), shared], [person(), shared]]);
  expect(rivals.map(response => response.status).sort()).toEqual([303, 410]);
  expect(await count('FROM portal_participant')).toBe(people + 2);
});

test('a sign-in that stops after admission and before the connection is saved opens nothing, and the next one finishes it', async () => {
  const athlete = person();
  const db = await database();
  await db.exec("CREATE TRIGGER stop_saving BEFORE INSERT ON portal_aimharder_connection BEGIN SELECT RAISE(ABORT, 'synthetic'); END");
  const stopped = await signIn(athlete, { invitation: await invite(portal.worker, 'interrupted@example.invalid') }).finally(() => db.exec('DROP TRIGGER stop_saving'));
  expect(stopped.headers.getSetCookie().join()).not.toContain('session_token');
  expect(stopped.status).toBeGreaterThanOrEqual(400);
  const response = await signIn(athlete);
  expect(response.status).toBe(303);
  const cookie = cookieOf(response);
  expect((await sessionOf(cookie))!.user.email).toBe('interrupted@example.invalid');
  expect(await (await get('/api/portal/aimharder', cookie)).json()).toMatchObject({ status: 'connected' });
});

test('five failed attempts for an email and twenty from an address stop here, not at AimHarder, even at once', async () => {
  const athlete = await participant('limited@example.invalid');
  const wrong = { ...athlete, password: 'not-the-password' };
  upstream.calls.length = 0;
  const statuses = (await Promise.all(Array.from({ length: 9 }, () => signIn(wrong)))).map(response => response.status).sort();
  expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429, 429, 429]);
  expect(logins()).toBe(5);
  // The right password waits too, and with an invitation as well.
  for (const fields of [{}, { invitation: await invite(portal.worker, 'limited-again@example.invalid') }]) {
    const stopped = await signIn(athlete, fields);
    expect(stopped.status).toBe(429);
    expect(await stopped.text()).toContain('Too many attempts');
  }
  expect(logins()).toBe(5);
  // Fifteen minutes later it works, and a success forgets the failures before it.
  const later = async () => (await database()).prepare('UPDATE portal_sign_in_attempt SET createdAt=createdAt-?').bind(15 * 60_000).run();
  await later();
  for (let attempt = 0; attempt < 4; attempt++) expect((await signIn(wrong)).status).toBe(401);
  expect((await signIn(athlete)).status).toBe(303);
  for (let attempt = 0; attempt < 2; attempt++) expect((await signIn(wrong)).status).toBe(401);
  await later();

  // One address: many emails, whether or not anybody here has them.
  const address = '203.0.113.9';
  expect((await signIn(wrong, {}, address)).status).toBe(401);
  const strangers = (await Promise.all(Array.from({ length: 24 }, () => signIn(person(), {}, address)))).map(response => response.status);
  expect(strangers.filter(status => status === 429)).toHaveLength(5);
  expect((await signIn(athlete, {}, address)).status).toBe(429);
  // Its own person signs in from elsewhere; that address has still failed twenty times.
  expect((await signIn(athlete)).status).toBe(303);
  expect((await signIn(person(), {}, address)).status).toBe(429);
  await later();
});

test('when AimHarder does not judge the details nobody signs in, the message says so, and the attempt does not count', async () => {
  const athlete = await participant('unanswered@example.invalid');
  const failures: [string, () => Response | Promise<Response>, string][] = [
    ['403', () => new Response('', { status: 403 }), 'AimHarder is limiting access'],
    ['429', () => new Response('', { status: 429 }), 'AimHarder is limiting access'],
    ['503', () => new Response('', { status: 503 }), 'AimHarder is not responding'],
    ['an answer nobody knows', () => Response.json({ data: {} }), 'Something went wrong'],
    ['no connection', () => { throw new Error('synthetic network failure'); }, 'AimHarder is not responding'],
  ];
  for (const [name, answer, title] of [...failures, ...failures]) {
    upstream.overrides.set('POST /api/login', answer);
    const response = await signIn(athlete);
    expect(response.status, name).toBe(503);
    expect(await response.text(), name).toContain(title);
    expect(response.headers.getSetCookie().join(), name).not.toContain('session_token');
  }
  // It never answers: this service stops waiting.
  upstream.overrides.set('POST /api/login', () => new Promise(() => {}));
  const waited = await signIn(athlete);
  expect(await waited.text()).toContain('AimHarder is not responding');
  upstream.overrides.clear();
  expect((await signIn(athlete)).status).toBe(303);
}, 40_000);

test('no usable gym: a new person is told so and keeps the invitation, and somebody already here still gets in', async () => {
  const athlete = person([]);
  const token = await invite(portal.worker, 'no-gym@example.invalid');
  const refused = await signIn(athlete, { invitation: token });
  expect(refused.status).toBe(403);
  expect(await refused.text()).toContain('No gym we can use');
  upstream.accounts.get(athlete.email)!.gyms = [gym('north', 200)];
  expect((await signIn(athlete, { invitation: token })).status).toBe(303);
  // Somebody here without a gym left goes where the account can be deleted, unless they were going somewhere.
  upstream.accounts.get(athlete.email)!.gyms = [];
  const landings = [await signIn(athlete), await signIn(athlete, { next: '/connections' })];
  expect(landings.map(response => [response.status, response.headers.get('location')])).toEqual([[303, '/account'], [303, '/connections']]);
  const account = await (await get('/account', cookieOf(landings[0]!))).text();
  expect(account).toContain('No gym we can use');
  expect(account).toContain('href="/account/delete"');
});

test('an AI app that sends somebody to sign in gets them back, after a wrong password too', async () => {
  const athlete = await participant('from-an-app@example.invalid');
  const app = new App(chatgpt.id, chatgpt.callback);
  const transport = new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), { authProvider: app, fetch: workerFetch(portal) });
  await expect(new Client({ name: 'synthetic-app', version: '1' }).connect(transport)).rejects.toThrow();
  /** Where the authorize endpoint sends the browser. */
  const authorize = async (request: string | URL, cookie = '') =>
    new URL((await (await workerFetch(portal)(new URL(request, origin), { headers: { cookie, accept: 'application/json' } })).json() as { url: string }).url, origin);
  const page = await authorize(app.authorizationUrl!);
  const form = await (await get(page.pathname + page.search)).text();
  expect(form).toContain(`${chatgpt.name} sent you here to connect.`);
  const oauthQuery = /name="oauth_query" value="([^"]+)"/.exec(form)![1]!.replaceAll('&amp;', '&');
  const wrong = await signIn({ ...athlete, password: 'not-the-password' }, { oauth_query: oauthQuery });
  const retry = await wrong.text();
  expect(retry).toContain(`${chatgpt.name} sent you here to connect.`);
  const response = await signIn(athlete, { oauth_query: /name="oauth_query" value="([^"]+)"/.exec(retry)![1]!.replaceAll('&amp;', '&') });
  const cookie = cookieOf(response);
  const consent = await authorize(response.headers.get('location')!, cookie);
  expect(consent.pathname).toBe('/consent');
  const decided = await pressInConsent(portal, await (await get(consent.pathname + consent.search, cookie)).text(), 'Allow', cookie);
  await transport.finishAuth(new URL(decided.headers.get('location')!).searchParams);
  expect(await askFrom(app)).toMatchObject({ structuredContent: { selectedGym: { id: 'north' } } });
});

test('the password, the AimHarder email and its ID stay out of logs, telemetry and readable columns', async () => {
  const athlete = await participant('private@example.invalid');
  await signIn({ ...athlete, password: 'mistyped-secret-password' });
  upstream.overrides.set('POST /api/login', () => new Response('', { status: 503 }));
  await signIn(athlete);
  await expect.poll(() => upstream.telemetry.length).toBeGreaterThan(0);
  const db = await database();
  const stored: string[] = [];
  const tables = (await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'").all<{ name: string }>()).results;
  for (const { name } of tables) stored.push(JSON.stringify((await db.prepare(`SELECT * FROM "${name}"`).all()).results));
  expect(stored.join()).toContain('private@example.invalid');
  for (const [place, text] of Object.entries({ telemetry: upstream.telemetry.join(), logs: portal.logs.join(), columns: stored.join() }))
    for (const secret of [athlete.password, 'mistyped-secret-password', athlete.email, String(athlete.id)]) expect(text.includes(secret), `${place} has a secret`).toBe(false);
});

test('the ways in that this service no longer has are closed', async () => {
  const { cookie } = await participant('closed@example.invalid');
  for (const path of ['sign-in/email', 'sign-up/email', 'sign-in/social', 'link-social', 'unlink-account', 'request-password-reset', 'reset-password', 'change-password', 'verify-password', 'send-verification-email', 'change-email', 'update-user'])
    expect((await portal.worker.dispatchFetch(`${origin}/api/auth/${path}`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: '{}' })).status, path).toBe(404);
  for (const path of ['callback/google?code=x&state=y', 'callback/other?code=x', 'reset-password/synthetic-token?callbackURL=/', 'verify-email?token=x', 'list-accounts'])
    expect((await get(`/api/auth/${path}`, cookie)).status, path).toBe(404);
  // No route opens a session without AimHarder's answer.
  expect((await portal.worker.dispatchFetch(`${origin}/api/auth/open-portal-session`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"userId":"portal-fixture"}' })).status).toBe(404);
  for (const path of ['/recover', '/reset-password', '/aimharder', '/aimharder/replace', '/account/change-password', '/account/link-google'])
    expect((await get(path, cookie)).status, path).toBe(404);
  for (const path of ['aimharder', 'aimharder/replace', 'aimharder/password', 'aimharder/disconnect', 'password'])
    expect((await portal.worker.dispatchFetch(`${origin}/api/portal/${path}`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: '{}' })).status, path).toBeGreaterThanOrEqual(404);
});

/** Runs the operator's offline command over exported rows, as docs/hosted-test-environment.md says. */
function prepareLinks(rows: unknown) {
  return spawnSync(process.execPath, ['scripts/prepare-identity-links.ts'], { input: JSON.stringify(rows), encoding: 'utf8',
    env: { PATH: process.env.PATH, ...vault } });
}
test('the operator command lets people who connected AimHarder before sign in, and leaves a repeated account to the operator', async () => {
  const db = await database();
  const joined = await Promise.all(['one', 'two', 'three'].map(name => participant(`earlier-${name}@example.invalid`)));
  const everybody = (await db.prepare('SELECT userId FROM portal_participant ORDER BY userId').all<{ userId: string }>()).results.map(row => row.userId);
  const people = everybody.filter(userId => joined.some(person => person.userId === userId));
  await db.batch(['portal_aimharder_identity', 'portal_aimharder_connection'].map(table => db.prepare(`DELETE FROM ${table}`)));
  // As the previous version left them: a saved connection and no link. Two people had connected one AimHarder account.
  const [early, twice] = [person(), person()];
  const connect = async (userId: string, athlete: Athlete) => {
    const revision = crypto.randomUUID();
    const envelope = await encryptConnection(vault, userId, revision, { identity: athlete.id, configuration: { username: athlete.email, password: athlete.password, gymTimeZones: {}, defaultGym: undefined } as never });
    await db.prepare('INSERT INTO portal_aimharder_connection (userId,revision,envelope,updatedAt) VALUES (?,?,?,1)').bind(userId, revision, envelope).run();
  };
  await connect(people[0]!, early);
  await connect(people[1]!, twice);
  await connect(people[2]!, twice);
  expect((await signIn(early)).status).toBe(401);
  // A link from the first deployment, whose person disconnected AimHarder while the earlier version was back.
  const gone = everybody.find(userId => !people.includes(userId))!;
  await db.prepare("INSERT INTO portal_aimharder_identity (userId,identityDigest,emailDigest) VALUES (?,'synthetic-stale-identity','synthetic-stale-email')").bind(gone).run();

  const exported = (await db.prepare('SELECT p.role,p.status,c.userId,c.revision,c.envelope FROM portal_participant p LEFT JOIN portal_aimharder_connection c ON c.userId=p.userId ORDER BY p.userId').all()).results;
  const run = prepareLinks(exported);
  expect(run.status, run.stderr).toBe(0);
  const plan = JSON.parse(run.stdout) as { links: number; sql: string };
  expect(plan).toMatchObject({ participants: exported.length, links: 1, withoutConnection: exported.length - 3, repeated: [[1, 2].map(index => { const row = everybody.indexOf(people[index]!); return { row: row + 1, revision: exported[row]!.revision }; })] });
  for (const secret of [early.email, twice.email, String(early.id), String(twice.id), early.password, ...people]) expect(run.stdout.includes(secret)).toBe(false);

  // It replaces the whole table, so a stale link goes and applying it twice is the same as applying it once.
  for (let time = 0; time < 2; time++) await db.exec(plan.sql);
  expect((await db.prepare('SELECT userId FROM portal_aimharder_identity').all()).results).toEqual([{ userId: people[0] }]);
  const response = await signIn(early);
  expect(response.status).toBe(303);
  expect((await sessionOf(cookieOf(response)))!.user.id).toBe(people[0]);
  expect((await signIn(twice)).status).toBe(401);

  const unreadable = prepareLinks([{ ...exported.find(row => row.envelope), envelope: 'synthetic-not-an-envelope' }]);
  expect([unreadable.status, unreadable.stdout]).toEqual([1, '']);
});

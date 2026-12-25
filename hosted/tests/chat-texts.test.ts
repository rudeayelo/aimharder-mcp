import { initializeTestRecovery } from './recovery-fixture.js';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { buildWorker } from '../build.mjs';

// What a hosted person reads in the chat: the code stays, the text names the
// portal page that fixes the problem, and no local-server advice leaks through.
const localAdvice = /restart|AIMHARDER_|environment variable/i;
const zoneTalk = /time.?zone|\bzone\b|IANA/i;
const syntheticKey = Buffer.alloc(32, 17).toString('base64');
let origin = '';
let worker: Miniflare;
let directory: string;
let rejectSignIn = false;
let upstreamDown = false;
/** Upcoming bookings answer 401 once, then fail after the client's one reauthentication. */
let failAfterRetry: 'off' | 'expire' | 'fail' = 'off';
const unexpected: string[] = [];
const writes: string[] = [];
function failOutbound(): never { unexpected.push('Unexpected outbound request'); throw new Error('Unexpected outbound request'); }
const gyms = [{ role: 'client', gym: 'A gym', centre_url: 'shared-gym.aimharder.es', boid: 200 }];
const portalCookies = new Map<string,string>();
const session = { id: 501, time: '07:00 - 08:00', timeid: '0700_60', classId: 10, className: 'Metcon', ocupation: 8, limit: 20, limitc: 20, enabled: 1, resadmin: 0, cancelledId: null, bookState: null };
const daily = { clasesDisp: 'Clases disponibles', day: 'Source label', bookings: [session], timetable: [{ id: '0700_60', time: '07:00 - 08:00' }], seminars: [] };

async function freePort() {
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
function post(path: string, body: unknown, cookie = '') {
  return worker.dispatchFetch(origin + path, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'manual' });
}
async function token(cookie: string) {
  const verifier = 'synthetic-chat-texts-verifier-more-than-forty-three-characters';
  const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url');
  const query = new URLSearchParams({ client_id: 'fixture-client', redirect_uri: 'http://127.0.0.1:9999/callback', response_type: 'code',
    code_challenge: challenge, code_challenge_method: 'S256', scope: 'openid profile offline_access mcp:access', state: 'synthetic-state', resource: origin + '/mcp', prompt: 'consent' });
  const authorize = await worker.dispatchFetch(origin + '/api/auth/oauth2/authorize?' + query, { headers: { cookie }, redirect: 'manual' });
  expect(authorize.status).toBe(200);
  const url = new URL((await authorize.json() as { url: string }).url, origin);
  const consent = await post('/api/auth/oauth2/consent', { accept: true, oauth_query: url.search.slice(1) }, cookie);
  const callback = new URL((await consent.json() as { url: string }).url);
  const response = await worker.dispatchFetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'fixture-client', redirect_uri: 'http://127.0.0.1:9999/callback',
      code: callback.searchParams.get('code')!, code_verifier: verifier, resource: origin + '/mcp' }).toString() });
  return (await response.json() as { access_token: string }).access_token;
}
type ToolResult = { isError?: boolean; structuredContent?: Record<string, unknown>; content: Array<{ type: string; text: string }> };
async function withClient<T>(use: (client: Client) => Promise<T>) {
  const client = new Client({ name: 'synthetic-chat-texts', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { requestInit: { headers: { authorization: `Bearer ${await token(participant())}` } } }));
    return await use(client);
  } finally { await client.close(); }
}
const call = (name: string, args: Record<string, unknown> = {}) => withClient(client => client.callTool({ name, arguments: args }) as Promise<ToolResult>);
const tools = () => withClient(async client => (await client.listTools()).tools);
/** The JSON object a chat client shows for a failed tool call. */
function failure(result: ToolResult) {
  expect(result.isError).toBe(true);
  return JSON.parse(result.content[0]!.text) as { status?: string; message?: string; error?: { code: string; message: string } };
}
const participant = () => portalCookies.get('participant@example.invalid')!;
/** Each test sets its own connection state; a save without zones keeps the hosted Madrid default. */
async function disconnect() { expect((await post('/api/portal/aimharder/disconnect', {}, participant())).status).toBe(200); }
async function connect(settings: Record<string, unknown> = {}) {
  await disconnect();
  expect((await post('/api/portal/aimharder', { username: 'upstream@example.invalid', password: 'synthetic-upstream-password', ...settings }, participant())).status).toBe(200);
}
const connectionPage = () => origin + '/aimharder';

beforeAll(async () => {
  await buildWorker('tests/account-connection-fixture-worker.ts', 'dist/chat-texts-fixture-worker.js');
  directory = await mkdtemp(join(tmpdir(), 'aimharder-chat-texts-'));
  const port = await freePort();
  origin = `http://localhost:${port}`;
  worker = new Miniflare(convertV4MiniflareOptions({ modules: true, scriptPath: 'dist/chat-texts-fixture-worker.js', port,
    compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'], d1Databases: ['AUTH_DB', 'RECOVERY_DB'], resourcePersistencePath: directory,
    durableObjects: { ACCOUNT_CONNECTIONS: { className: 'AccountConnection', useSQLite: true } },
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: 'synthetic-chat-texts-auth-secret-long-enough',
      VAULT_KEYS: JSON.stringify({ first: syntheticKey }), VAULT_ACTIVE_KEY_ID: 'first' },
    outboundService: async request => {
      const url = new URL(request.url);
      if (url.origin === origin) return worker.dispatchFetch(request);
      if (request.url === 'https://login.aimharder.es/api/login' && request.method === 'POST') {
        const body = await request.json() as { password: string };
        if (rejectSignIn || body.password !== 'synthetic-upstream-password') return Response.json({ data: { auth: { authOK: false } } });
        return Response.json({ data: { userData: { id: 42 }, auth: { authOK: true } } }, { headers: { 'set-cookie': 'amhrdrauth=synthetic-a; Domain=.aimharder.es; Path=/; HttpOnly' } });
      }
      if (request.url === 'https://aimharder.es/api/whoami') return Response.json({ data: [{ id: 42, roles: gyms }] });
      if (upstreamDown) return new Response('synthetic outage', { status: 500 });
      if (url.pathname === '/api/bookings') return rejectSignIn ? new Response(null, { status: 401 }) : Response.json({ ...daily, bookings: [{ ...session, bookState: writes.length ? 1 : null }] });
      if (url.pathname === '/api/nextBookings') {
        if (failAfterRetry === 'expire') { failAfterRetry = 'fail'; return new Response(null, { status: 401 }); }
        if (failAfterRetry === 'fail') return new Response('synthetic outage', { status: 500 });
        return Response.json({ nextClasses: [], history: [] });
      }
      if (url.pathname === '/api/activityCalendar') return Response.json({ workouts: { '2026-10-25': { rates: { ids: [421] }, TIPOWODs: {} } } });
      if (url.pathname === '/api/activity/workout') return new Response(null, { status: 401 });
      if (url.pathname === '/api/book') { writes.push(url.pathname); return Response.json({ bookState: 1 }); }
      return failOutbound();
    },
  }));
  await worker.ready; await initializeTestRecovery(worker);
  const db = await worker.getD1Database('AUTH_DB');
  for (const file of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await db.exec((await readFile('migrations/' + file, 'utf8')).replaceAll('\n', ' '));
  expect((await worker.dispatchFetch(origin + '/__fixture')).status).toBe(200);
  const signIn = await post('/api/auth/sign-in/email', { email: 'participant@example.invalid', password: 'synthetic-portal-password' });
  portalCookies.set('participant@example.invalid', signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; '));
});
afterAll(async () => { await worker?.dispose(); if (directory) await rm(directory, { recursive: true, force: true }); });
beforeEach(() => { rejectSignIn = false; upstreamDown = false; failAfterRetry = 'off'; writes.length = 0; });
afterEach(() => expect(unexpected.splice(0)).toEqual([]));

test('each connection problem names the portal page that fixes it, never local server advice', async () => {
  // Not connected: Settings › AimHarder connection.
  await disconnect();
  for (const name of ['get_account_context', 'get_class_sessions']) {
    const answer = failure(await call(name, name === 'get_class_sessions' ? { startDate: '2026-10-25', endDate: '2026-10-25' } : {}));
    expect(answer.status).toBe('not-connected');
    expect(answer.message).toContain(connectionPage());
  }

  // Connected without zones: the chat sees no zone setup, the metadata stays truthful.
  await connect();
  const context = await call('get_account_context');
  expect(context.structuredContent).toMatchObject({ selectedGym: { id: 'shared-gym', timeZone: 'Europe/Madrid', timeZoneStatus: 'assumed' } });
  expect(JSON.stringify(context.structuredContent!.notices)).not.toMatch(zoneTalk);
  const schedule = await call('get_class_sessions', { startDate: '2026-10-25', endDate: '2026-10-25' });
  expect(schedule.structuredContent).toMatchObject({ gym: { timeZoneStatus: 'assumed' }, sessions: [{ classType: { name: 'Metcon' } }] });
  expect(JSON.stringify(schedule.structuredContent!.notices)).not.toMatch(zoneTalk);
  // Occupancy is still not eligibility.
  expect(JSON.stringify(schedule.structuredContent!.notices)).toMatch(/eligib/i);

  // AimHarder no longer accepts the saved sign-in: reconnect in the AimHarder connection.
  rejectSignIn = true;
  const signIn = failure(await call('get_class_sessions', { startDate: '2026-10-25', endDate: '2026-10-25' }));
  expect(signIn.error?.code).toBe('AUTHENTICATION_FAILED');
  expect(signIn.error?.message).toContain('reconnect with the new one in Settings › AimHarder connection');
  expect(signIn.error?.message).toContain(connectionPage());
  expect(JSON.stringify(signIn)).not.toMatch(localAdvice);
  rejectSignIn = false;
  expect((await post('/api/portal/aimharder/password', { password: 'synthetic-upstream-password' }, participant())).status).toBe(200);

  // AimHarder does not respond: no page to visit, try later.
  upstreamDown = true;
  const down = failure(await call('get_upcoming_bookings'));
  expect(down.error?.code).toBe('REQUEST_FAILED');
  expect(down.error?.message).not.toContain(connectionPage());
  expect(down.error?.message).toMatch(/later/i);
  upstreamDown = false;

  // A read that fails after its one retry must not claim that nothing was retried.
  failAfterRetry = 'expire';
  const retried = failure(await call('get_upcoming_bookings'));
  expect(failAfterRetry).toBe('fail');
  expect(retried.error?.code).toBe('REQUEST_FAILED');
  expect(retried.error?.message).not.toMatch(/did not retry|no further retry/i);

  // A new membership leaves no default gym: choose it again in Settings › AimHarder connection.
  gyms.push({ role: 'client', gym: 'Second gym', centre_url: 'second-gym.aimharder.es', boid: 201 });
  try {
    const choose = failure(await call('get_account_context'));
    expect(choose.error?.code).toBe('DEFAULT_GYM_REQUIRED');
    expect(choose.error?.message).toContain(connectionPage());
    expect(JSON.stringify(choose)).not.toMatch(localAdvice);
  } finally { gyms.pop(); }
});

test('a saved default gym that is no longer available names the step to choose it again', async () => {
  gyms.push({ role: 'client', gym: 'Second gym', centre_url: 'second-gym.aimharder.es', boid: 201 });
  try { await connect({ defaultGym: 'second-gym' }); } finally { gyms.pop(); }
  const invalidated = failure(await call('get_account_context'));
  expect(invalidated.error?.code).toBe('GYM_NOT_ACCESSIBLE');
  expect(invalidated.error?.message).toMatch(/default gym/i);
  expect(invalidated.error?.message).toContain(connectionPage());
});

test('a partial activity read ended by a rejected sign-in names the password step in both representations', async () => {
  await connect();
  rejectSignIn = true;
  const partial = await call('get_personal_activity', { startDate: '2026-10-25', endDate: '2026-10-25' });
  rejectSignIn = false;
  try {
    expect(partial.isError).not.toBe(true);
    expect(partial.structuredContent).toMatchObject({ entries: [], coverage: { status: 'incomplete', completedDates: [] } });
    for (const reason of [(partial.structuredContent!.coverage as { reason: string }).reason, JSON.parse(partial.content[0]!.text).coverage.reason]) {
      expect(reason).toContain('reconnect with the new one in Settings › AimHarder connection');
      expect(reason).toContain(connectionPage());
      expect(reason).not.toMatch(localAdvice);
    }
  } finally { expect((await post('/api/portal/aimharder/password', { password: 'synthetic-upstream-password' }, participant())).status).toBe(200); }
});

test('a possibly sent booking whose recovery facts cannot be opened reads as uncertain, never as try later', async () => {
  await connect();
  const prepared = await call('prepare_booking_creation', { date: '2026-10-25', className: 'Metcon', startTime: '07:00', endTime: '08:00' });
  const reference = prepared.structuredContent!.actionReference;
  expect((await call('execute_booking_creation', { actionReference: reference, confirmed: true })).structuredContent).toMatchObject({ status: 'confirmed' });
  expect(writes).toHaveLength(1);
  // Another instance holds the sent write's journal, and its facts no longer open.
  await (await worker.getD1Database('AUTH_DB')).prepare("UPDATE portal_action_journal SET instance='another-instance', facts='unopenable' WHERE action='booking-create'").run();
  const recovered = failure(await call('execute_booking_creation', { actionReference: reference, confirmed: true }));
  expect(recovered.error?.code).toBe('ACTION_OUTCOME_UNCERTAIN');
  expect(recovered.error?.message).not.toMatch(/later/i);
  expect(writes).toHaveLength(1);
});

test('a role that may not publish activity entries reads as a service rule, not an AimHarder denial', async () => {
  await connect();
  const denied = failure(await call('prepare_activity_publication', { sourceActivityId: 1, activityDate: '2026-10-25', blockResults: [{ blockIndex: 0, kind: 'rounds', value: 5 }] }));
  expect(denied.error?.code).toBe('ACCESS_RESTRICTED');
  expect(denied.status).toBe('unavailable');
  expect(denied.error?.message).toMatch(/service does not allow/i);
  expect(denied.error?.message).not.toMatch(/AimHarder denied/i);
  expect(denied.error?.message).not.toContain(connectionPage());
});

test('a stale booking keeps its no-send outcome without mentioning a time zone', async () => {
  await connect();
  const prepared = await call('prepare_booking_creation', { date: '2026-10-25', className: 'Metcon', startTime: '07:00', endTime: '08:00' });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready', gym: { timeZoneStatus: 'assumed' } });
  expect(JSON.stringify(prepared.structuredContent!.notices)).not.toMatch(zoneTalk);
  gyms[0]!.gym = 'Renamed gym';
  try {
    const stale = await call('execute_booking_creation', { actionReference: prepared.structuredContent!.actionReference, confirmed: true });
    expect(stale.structuredContent).toMatchObject({ status: 'stale', observedState: 'unknown' });
    expect(JSON.stringify(stale.structuredContent!.notices)).not.toMatch(zoneTalk);
    expect(JSON.stringify(stale.structuredContent!.notices)).toMatch(/no booking request was sent/i);
    expect(writes).toEqual([]);
  } finally { gyms[0]!.gym = 'A gym'; }
});

test('tool descriptions ask for no zone setup and keep confirmations and evidence limits', async () => {
  const listed = await tools();
  for (const tool of listed) expect(tool.description, tool.name).not.toMatch(zoneTalk);
  for (const tool of listed) expect(tool.description, tool.name).not.toMatch(localAdvice);
  const description = (name: string) => listed.find(tool => tool.name === name)!.description!;
  expect(description('get_class_sessions')).toMatch(/not attendance or booking eligibility/i);
  expect(description('execute_late_booking_cancellation')).toMatch(/confirmedCreditLoss: true/);
  for (const name of ['prepare_booking_cancellation', 'prepare_activity_deletion', 'execute_activity_deletion']) expect(description(name)).toMatch(/always show the exact full preview/i);
});

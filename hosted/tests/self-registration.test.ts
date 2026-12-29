// AI apps that register themselves (#151), through the public Worker HTTP
// boundary with the real MCP SDK, a real account store and a synthetic
// AimHarder: registration and its limits, the consent page each callback
// gets, Settings, revocation, the scheduled maintenance, and the shared
// clients that stay.
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { auth as authorizeSdk, Client, StreamableHTTPClientTransport, type OAuthClientProvider, type OAuthDiscoveryState, type StoredOAuthClientInformation, type StoredOAuthTokens } from '@modelcontextprotocol/client';
import { marks } from '../src/ui/icons.js';
import { SyntheticAimHarder, applyMigrations, migrationFiles, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { leadsToCallback } from '../src/client-registration.js';
import { App, allowApp, chatgpt, hermes, pressInConsent, registerApps, startAuthorization as startSharedAuthorization, workerFetch } from './ai-apps-fixture.js';

const upstream = new SyntheticAimHarder();
let portal: Portal;
let ana = '';
let ben = '';
const [anaEmail, benEmail, carlaEmail] = ['ana.synthetic@example.invalid', 'ben.synthetic@example.invalid', 'carla.synthetic@example.invalid'];
const scope = 'mcp:access offline_access';
const zwsp = '\u200b';
const decode = (html: string) => html.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').replaceAll('&#39;', '\'').replaceAll('&quot;', '"');
/** Every test registers from its own synthetic address, so the hourly limit of one never touches another. */
let address = 0;
const nextAddress = () => `198.51.100.${++address}`;
const fetchFrom = (from: string): typeof globalThis.fetch => (input, init) => {
  const headers = new Headers(init?.headers);
  headers.set('cf-connecting-ip', from);
  return workerFetch(portal)(input, { ...init, headers });
};
const fetch: typeof globalThis.fetch = (input, init) => workerFetch(portal)(input, init);
const get = (path: string, session: string, extra: Record<string, string> = {}) => fetch(origin + path, { headers: { cookie: session, ...extra } });
const submit = (path: string, session: string) => fetch(origin + path, { method: 'POST', headers: { origin, cookie: session, 'content-type': 'application/x-www-form-urlencoded' }, body: '' });
const register = (body: unknown, from = nextAddress(), headers: Record<string, string> = {}) => fetchFrom(from)(origin + '/api/auth/oauth2/register', {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const database = () => portal.worker.getD1Database('AUTH_DB');
/** Runs the maintenance, as if `days` had passed since now. */
const scheduled = async (days = 0) => expect((await fetch(`${origin}/__fixture/scheduled?days=${days}`)).status).toBe(204);

/** An AI app that registers itself on its first connection, as the MCP SDK does without a client ID. `redirectUrl` is the callback it uses next. */
class SelfRegisteringApp implements OAuthClientProvider {
  info?: StoredOAuthClientInformation;
  redirectUrl: string;
  constructor(readonly name: string | undefined, readonly callbacks: string[], readonly address = nextAddress()) { this.redirectUrl = callbacks[0]!; }
  get clientMetadata() {
    return { ...(this.name === undefined ? {} : { client_name: this.name }), redirect_uris: this.callbacks, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope };
  }
  expectedState = crypto.randomUUID();
  authorizationUrl?: URL;
  savedTokens?: StoredOAuthTokens;
  verifier = '';
  discovery?: OAuthDiscoveryState;
  discoveryState = () => this.discovery;
  saveDiscoveryState = (state: OAuthDiscoveryState) => { this.discovery = state; };
  state = () => this.expectedState;
  clientInformation = () => this.info;
  saveClientInformation = (info: StoredOAuthClientInformation) => { this.info = info; };
  tokens = () => this.savedTokens;
  saveTokens = (tokens: StoredOAuthTokens) => { this.savedTokens = tokens; };
  redirectToAuthorization = (url: URL) => { this.authorizationUrl = url; };
  saveCodeVerifier = (value: string) => { this.verifier = value; };
  codeVerifier = () => this.verifier;
  get id() { return this.info!.client_id; }
}

/** The app starts an authorization (registering itself first if it has to); answers the consent page's address the provider signed. */
async function startAuthorization(app: SelfRegisteringApp, session: string): Promise<URL> {
  expect(await authorizeSdk(app, { serverUrl: origin + '/mcp', scope, fetchFn: fetchFrom(app.address), forceReauthorization: true })).toBe('REDIRECT');
  const answer = await fetch(app.authorizationUrl!, { headers: { cookie: session, accept: 'application/json' } });
  return new URL((await answer.json() as { url: string }).url, origin);
}
/** The consent page this request gets, with its CSP. */
async function consentFor(app: SelfRegisteringApp, session: string) {
  const consent = await startAuthorization(app, session);
  expect(consent.pathname).toBe('/consent');
  const screen = await fetch(consent, { headers: { cookie: session } });
  expect(screen.status).toBe(200);
  const html = await screen.text();
  return { html, text: decode(html), csp: screen.headers.get('content-security-policy') ?? '', title: decode(/<h1 class="page-title">([\s\S]*?)<\/h1>/.exec(html)![1]!) };
}
/** Allow in the page's own form, then the app finishes with the callback. */
async function allow(app: SelfRegisteringApp, session: string) {
  const { html } = await consentFor(app, session);
  const decided = await pressInConsent(portal, html, 'Allow', session);
  expect(decided.status).toBe(303);
  const callback = decided.headers.get('location')!;
  expect(callback.startsWith(app.redirectUrl + '?')).toBe(true);
  await new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: app, fetch }).finishAuth(new URL(callback).searchParams);
  expect(app.savedTokens?.access_token).toBeTruthy();
}
async function withClient<T>(app: OAuthClientProvider, use: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ name: 'synthetic-ai-app', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  await client.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: app, fetch }));
  try { return await use(client); } finally { await client.close(); }
}
const accountContext = (app: OAuthClientProvider) => withClient(app, client => client.callTool({ name: 'get_account_context', arguments: {} }));
const probe = (token: string) => fetch(origin + '/mcp', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2026-07-28' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) });
const refresh = (clientId: string, token: string) => fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, refresh_token: token, resource: origin + '/mcp' }) });
const listed = async (session: string) => (await (await get('/api/portal/connections', session)).json() as { connections: { clientId: string; name: string }[] }).connections;
const clientRow = (clientId: string) => database().then(db => db.prepare('SELECT clientSecret,tokenEndpointAuthMethod,scopes,userId,name,backchannelLogoutUri FROM oauthClient WHERE clientId=?').bind(clientId).first<Record<string, unknown>>());
/** Moves a client's registration into the past, in the format the provider stored it. */
const registeredAgo = async (clientId: string, milliseconds: number) => (await database()).prepare(`UPDATE oauthClient SET createdAt=CASE typeof(createdAt) WHEN 'integer' THEN ?1
  ELSE strftime('%Y-%m-%dT%H:%M:%fZ', ?1/1000.0, 'unixepoch') END WHERE clientId=?2`).bind(Date.now() - milliseconds, clientId).run();
const days = 24 * 60 * 60_000;

beforeAll(async () => {
  portal = await startPortal(upstream, 'self-registration-worker');
  await registerApps(portal);
  upstream.accounts.set(anaEmail, { id: 6101, password: 'synthetic-ana-password', gyms: [{ role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 401 }] });
  upstream.accounts.set(benEmail, { id: 6102, password: 'synthetic-ben-password', gyms: [{ role: 'client', gym: 'South Training', centre_url: 'south-training.aimharder.es', boid: 402 }] });
  await portal.link('portal-fixture', anaEmail);
  await portal.link('other-participant', benEmail);
  ana = await portal.signIn(anaEmail);
  ben = await portal.signIn(benEmail);
}, 60_000);
afterAll(async () => { await portal?.dispose(); });
afterEach(() => { expect(upstream.unexpected.splice(0)).toEqual([]); });

test('an app that asks for every scope the discovery documents advertise, as ChatGPT does, reaches the consent page', async () => {
  const app = new SelfRegisteringApp('ChatGPT', [chatgpt.callback]);
  await startAuthorization(app, ana);
  for (const path of ['/.well-known/oauth-authorization-server/api/auth', '/api/auth/.well-known/openid-configuration']) {
    const { scopes_supported: advertised } = await (await fetch(origin + path)).json() as { scopes_supported: string[] };
    expect(advertised).toContain('mcp:access');
    const url = new URL(app.authorizationUrl!);
    url.searchParams.set('scope', advertised.join(' '));
    const answer = await fetch(url, { headers: { cookie: ana, accept: 'application/json' } });
    const next = new URL((await answer.json() as { url: string }).url, origin);
    expect([path, next.origin, next.pathname, next.searchParams.get('error_description')]).toEqual([path, origin, '/consent', null]);
  }
});

test('Hermes and Raycast on this device get our name and their mark, and keep the notice; the same names anywhere else do not', async () => {
  for (const [registered, name, mark] of [['Hermes Agent', 'Hermes', marks.hermes], ['Raycast MCP Client', 'Raycast', marks.raycast]] as const) {
    const app = new SelfRegisteringApp(registered, ['http://127.0.0.1:7600/callback']);
    const page = await consentFor(app, ana);
    expect(page.title).toBe(`Allow ${name}?`);
    expect(page.text).toContain(mark.body);
    expect(page.text).toContain('The app sets its own name and we can’t check it.');
    await allow(app, ana);
    const list = decode(await (await get('/connections', ana)).text());
    expect(list).toContain(`<span class="row-title">${name}</span>`);
    expect(list).toContain(mark.body);
    expect(await listed(ana)).toContainEqual({ clientId: app.id, name });
    expect((await submit(`/portal/connections/${app.id}/revoke`, ana)).status).toBe(303);
    // The name alone is worth nothing: on another domain the page names the domain, without the mark.
    const elsewhere = await consentFor(new SelfRegisteringApp(registered, ['https://asistente.example/oauth/callback']), ana);
    expect(elsewhere.title).toContain('asistente.');
    expect(elsewhere.text).toContain('We don’t know this app');
    expect(elsewhere.text).not.toContain(mark.body);
  }
  // Only the exact names: anything else stays in quotes, also a name every object has.
  for (const name of ['Raycast', 'Hermes Agent 2', 'constructor'])
    expect((await consentFor(new SelfRegisteringApp(name, ['http://127.0.0.1:7601/callback']), ana)).title).toBe(`Allow “${name}”?`);
});

test('an app with only the address registers itself, connects, lists and calls the tools in both protocol versions, and is revoked in Settings', async () => {
  const app = new SelfRegisteringApp('OpenClaw MCP', ['http://127.0.0.1:8989/oauth/callback']);
  const page = await consentFor(app, ana);
  // A public client: no secret in the answer or in D1, and only the scopes this service grants.
  expect(app.id.startsWith('app.')).toBe(true);
  expect(app.info).not.toHaveProperty('client_secret');
  expect(app.info).not.toHaveProperty('registration_access_token');
  expect(app.info).not.toHaveProperty('registration_client_uri');
  expect(await clientRow(app.id)).toMatchObject({ clientSecret: null, tokenEndpointAuthMethod: 'none', scopes: JSON.stringify(['mcp:access', 'offline_access']), userId: null });
  // An app on this device: its own name in quotes, the notice, and a form that may lead only to its callback.
  expect(page.title).toBe('Allow “OpenClaw MCP”?');
  expect(page.text).toContain('This app is on this device');
  expect(page.text).toContain('The app sets its own name and we can’t check it.');
  expect(page.text).toContain('<h2 class="group-header">It can</h2>');
  expect(page.csp).toContain("form-action 'self' http://127.0.0.1:8989/oauth/callback;");
  const spanish = decode(await (await fetch(await startAuthorization(app, ana), { headers: { cookie: `${ana}; portal_lang=es` } })).text());
  expect(spanish).toContain('¿Permitir el acceso a «OpenClaw MCP»?');
  expect(spanish).toContain('El nombre lo pone la app y no podemos comprobarlo. Permite el acceso solo si la estás conectando tú ahora.');

  await allow(app, ana);
  const tools = await withClient(app, async client => (await client.listTools()).tools.map(tool => tool.name));
  expect(tools).toContain('get_account_context');
  expect((await accountContext(app)).structuredContent).toMatchObject({ account: { authenticated: true }, selectedGym: { name: 'North Training' } });

  // An app that still speaks 2025-11-25 gets the same tools and answers with the same token.
  const legacy = { 'mcp-protocol-version': '2025-11-25' };
  const send = (method: string, params: unknown, headers: Record<string, string> = legacy) => fetch(origin + '/mcp', { method: 'POST',
    headers: { authorization: `Bearer ${app.savedTokens!.access_token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const rpc = async (method: string, params: unknown, headers: Record<string, string> = legacy) => {
    const answer = await send(method, params, headers);
    expect(answer.status, method).toBe(200);
    const text = await answer.text();
    return JSON.parse(text.startsWith('{') ? text : text.slice(text.indexOf('data: ') + 6).split('\n')[0]!) as { result: Record<string, unknown> };
  };
  const initialize = { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'synthetic-2025-client', version: '1' } };
  expect((await rpc('initialize', initialize, {})).result).toMatchObject({ protocolVersion: '2025-11-25' });
  expect(((await rpc('tools/list', {})).result.tools as unknown[]).length).toBe(tools.length);
  expect((await rpc('tools/call', { name: 'get_account_context', arguments: {} })).result).toMatchObject({ structuredContent: { account: { authenticated: true } } });
  // A write that needs confirmation, in 2025-11-25, with the same rules: an exact preview, nothing without confirmed, one write.
  expect((await fetch(origin + '/api/portal/aimharder/settings', { method: 'POST', headers: { origin, cookie: ana, 'content-type': 'application/json' }, body: JSON.stringify({ gymTimeZones: { 'north-training': 'Europe/Madrid' } }) })).status).toBe(200);
  let booked = true;
  const writes: string[] = [];
  const reservation = { id: 501, time: '07:00 - 08:00', timeid: '0700_60', classId: 10, className: 'Metcon', ocupation: 8, limit: 20, limitc: 20, enabled: 1, resadmin: 0, cancelledId: null };
  upstream.overrides.set('GET /api/bookings', () => Response.json({ clasesDisp: 'Clases disponibles', day: 'Synthetic day', bookings: [{ ...reservation, bookState: booked ? 1 : null, idres: booked ? 901 : null }],
    timetable: [{ id: '0700_60', time: '07:00 - 08:00' }], seminars: [] }));
  upstream.overrides.set('GET /api/nextBookings', () => Response.json({ nextClasses: [], history: [] }));
  upstream.overrides.set('POST /api/cancelBook', () => { writes.push('cancel'); booked = false; return Response.json({ cancelState: 1 }); });
  try {
    const target = { date: '2026-10-25', className: 'Metcon', startTime: '07:00', endTime: '08:00' };
    const prepared = (await rpc('tools/call', { name: 'prepare_booking_cancellation', arguments: target })).result;
    expect(prepared.structuredContent).toMatchObject({ status: 'ready', action: 'cancel', target, currentState: 'booked' });
    const { actionReference } = prepared.structuredContent as { actionReference: string };
    expect((await rpc('tools/call', { name: 'execute_booking_cancellation', arguments: { actionReference, confirmed: false } })).result.isError).toBe(true);
    expect(writes).toEqual([]);
    const results = await Promise.all([1, 2].map(async () => (await rpc('tools/call', { name: 'execute_booking_cancellation', arguments: { actionReference, confirmed: true } })).result));
    expect(results.filter(result => (result.structuredContent as { status?: string } | undefined)?.status === 'confirmed')).toHaveLength(1);
    expect(results.filter(result => result.isError)).toHaveLength(1);
    expect(writes).toEqual(['cancel']);
  } finally { for (const key of ['GET /api/bookings', 'GET /api/nextBookings', 'POST /api/cancelBook']) upstream.overrides.delete(key); }

  // Settings names it as its consent page did, with the device mark; revoking it ends its access.
  const list = decode(await (await get('/connections', ana)).text());
  expect(list).toContain('<span class="row-title">“OpenClaw MCP”</span>');
  expect(await listed(ana)).toContainEqual({ clientId: app.id, name: '“OpenClaw MCP”' });
  expect(decode(await (await get(`/connections/revoke?client=${app.id}`, ana)).text())).toContain('Revoke “OpenClaw MCP”?');
  expect((await submit(`/portal/connections/${app.id}/revoke`, ana)).headers.get('location')).toBe('/connections');
  expect((await probe(app.savedTokens!.access_token)).status).toBe(401);
  // The revoked token is refused in 2025-11-25 too.
  expect((await send('initialize', initialize, {})).status).toBe(401);
  expect((await send('tools/call', { name: 'get_account_context', arguments: {} })).status).toBe(401);
  expect((await refresh(app.id, app.savedTokens!.refresh_token!)).status).toBe(400);
  expect((await listed(ana)).map(row => row.clientId)).not.toContain(app.id);
  // What a stranger wrote never reaches the Worker's log.
  expect(portal.logs.join('\n')).not.toMatch(/OpenClaw|8989/);
});

test('a registration is a public PKCE client with our limits whatever it asks for, and an invalid one gets the standard OAuth error', async () => {
  const callback = 'https://apps.synthetic.example/callback';
  const ask = async (body: unknown, expected: number) => {
    const answer = await register(body);
    expect(answer.status, JSON.stringify(body).slice(0, 80)).toBe(expected);
    return answer.json() as Promise<Record<string, unknown>>;
  };
  // A secret, extra scopes, a logout address the server would call, and skipping consent: none of it is kept.
  const asked = await ask({ client_name: 'Synthetic web app', redirect_uris: [callback], token_endpoint_auth_method: 'client_secret_basic', scope: 'openid profile mcp:access',
    backchannel_logout_uri: 'https://apps.synthetic.example/logout', skip_consent: true }, 201);
  expect(asked).toMatchObject({ token_endpoint_auth_method: 'none' });
  for (const field of ['client_secret', 'registration_access_token', 'registration_client_uri']) expect(asked).not.toHaveProperty(field);
  expect(await clientRow(String(asked.client_id))).toMatchObject({ clientSecret: null, tokenEndpointAuthMethod: 'none', scopes: JSON.stringify(['mcp:access', 'offline_access']), backchannelLogoutUri: null });
  // Asking for less does not narrow it: every self-registered client may be granted both.
  const fewer = await ask({ client_name: 'Asks for less', redirect_uris: [callback], scope: 'mcp:access' }, 201);
  expect(await clientRow(String(fewer.client_id))).toMatchObject({ scopes: JSON.stringify(['mcp:access', 'offline_access']) });

  // Names: plain text of at most 80 characters.
  expect((await ask({ client_name: 'n'.repeat(80), redirect_uris: [callback] }, 201)).client_name).toBe('n'.repeat(80));
  for (const name of ['n'.repeat(81), 'Claude\u202Eppa.live', 'Claude\nAssistant', 'Cla\u200Bude']) expect(await ask({ client_name: name, redirect_uris: [callback] }, 400)).toEqual({ error: 'invalid_client_metadata', error_description: expect.any(String) });
  // Callbacks: HTTPS, loopback HTTP or a private scheme, at most 10.
  const many = (count: number) => Array.from({ length: count }, (_, index) => `${callback}${index}`);
  await ask({ client_name: 'Ten callbacks', redirect_uris: many(10) }, 201);
  for (const redirect of [many(11), ['javascript:alert(1)'], ['http://apps.synthetic.example/callback'], ['https://user@apps.synthetic.example/callback'], ['https://[2001:db8::1]/callback'], []])
    expect((await ask({ client_name: 'Synthetic', redirect_uris: redirect }, 400)).error).toBe('invalid_redirect_uri');
  // The body, at most 16 KB; and nothing that is not a registration.
  expect(await ask({ client_name: 'Large', redirect_uris: [callback], software_statement: 'x'.repeat(16 * 1024) }, 413)).toEqual({ error: 'invalid_client_metadata', error_description: 'The registration is larger than 16 KB.' });
  expect(await ask('{not json', 400)).toEqual({ error: 'invalid_client_metadata', error_description: 'The registration is not valid JSON.' });
  // A registration never belongs to whoever is signed in, and another way to the provider's endpoint is closed.
  const withCookie = await register({ client_name: 'Signed in', redirect_uris: [callback] }, nextAddress(), { cookie: ana });
  expect(withCookie.status).toBe(201);
  expect(await clientRow(String((await withCookie.json() as { client_id: string }).client_id))).toMatchObject({ userId: null });
  const before = await (await database()).prepare('SELECT COUNT(*) AS n FROM oauthClient').first<number>('n');
  for (const path of ['/api/auth/oauth2//register', '/api/auth//oauth2/register'])
    expect((await fetchFrom(nextAddress())(origin + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Detour', redirect_uris: [callback] }) })).status, path).not.toBe(201);
  expect(await (await database()).prepare('SELECT COUNT(*) AS n FROM oauthClient').first<number>('n')).toBe(before);
});

test('parallel registrations from one address cannot pass the hourly limit together, and the answer above it says what happened', async () => {
  const from = nextAddress();
  const answers = await Promise.all(Array.from({ length: 40 }, (_, index) => register({ client_name: `Burst ${index}`, redirect_uris: ['https://burst.synthetic.example/callback'] }, from)));
  expect(answers.filter(answer => answer.status === 201)).toHaveLength(30);
  const refused = answers.filter(answer => answer.status === 429);
  expect(refused).toHaveLength(10);
  const body = await refused[0]!.json() as { error: string; error_description: string };
  expect(body.error).toBe('too_many_registrations');
  expect(body.error_description).toMatch(/^This network address has sent 30 registration requests in the last hour, the most this service accepts\. Try again in (1 minute|\d+ minutes)\.$/);
  expect(Number(refused[0]!.headers.get('retry-after'))).toBeGreaterThan(0);
  expect(await (await database()).prepare("SELECT COUNT(*) AS n FROM oauthClient WHERE name LIKE 'Burst %'").first<number>('n')).toBe(30);
  // Another address is not affected.
  expect((await register({ client_name: 'Neighbour', redirect_uris: ['https://burst.synthetic.example/callback'] })).status).toBe(201);
});

test('the callback of the request decides the consent page, never the name; Settings and the celebration name the app the same way', async () => {
  const claude = 'https://claude.ai/api/mcp/auth_callback';
  // A client named «Claude» returning to another domain: the domain is the title, and the notice says what it claims.
  const impostor = new SelfRegisteringApp('Claude', ['https://asistente.example/oauth/callback']);
  const unknown = await consentFor(impostor, ana);
  expect(unknown.title).toBe(`Allow asistente.${zwsp}example?`);
  expect(unknown.text).toContain('We don’t know this app');
  expect(unknown.text).toContain(`It calls itself “Claude”, but your data will go to asistente.${zwsp}example. Allow access only if you recognize that address and you’re connecting it yourself right now.`);
  expect(unknown.text).not.toContain('Claude can');
  expect(unknown.html).toContain('<title>Allow asistente.example? · ');
  expect(unknown.csp).toContain("form-action 'self' https://asistente.example/oauth/callback;");
  const spanish = decode(await (await fetch(await startAuthorization(impostor, ana), { headers: { cookie: `${ana}; portal_lang=es` } })).text());
  expect(spanish).toContain(`Dice llamarse «Claude», pero tus datos irán a asistente.${zwsp}example. Permite el acceso solo si reconoces esa dirección y la estás conectando tú ahora.`);

  // Claude's exact callback is Claude, whatever the app calls itself.
  const known = new SelfRegisteringApp('Something else', [claude]);
  const knownPage = await consentFor(known, ana);
  expect(knownPage.title).toBe('Allow Claude?');
  expect(knownPage.text).toContain('Claude can');
  for (const notice of ['We don’t know this app', 'This app is on this device']) expect(knownPage.text).not.toContain(notice);
  // A callback that differs by path, query or port is not Claude's; one with user info is not even registered.
  for (const [variant, host] of [['https://claude.ai/api/mcp/auth_callback/', 'claude.ai'], ['https://claude.ai/api/mcp/auth_callback?next=1', 'claude.ai'], ['https://claude.ai:8443/api/mcp/auth_callback', 'claude.ai:8443']] as const) {
    const page = await consentFor(new SelfRegisteringApp('Claude', [variant]), ana);
    expect(page.title, variant).toBe(`Allow ${host.replace('.', `.${zwsp}`)}?`);
    expect(page.text, variant).toContain('We don’t know this app');
  }
  expect((await register({ client_name: 'Claude', redirect_uris: ['https://user@claude.ai/api/mcp/auth_callback'] })).status).toBe(400);
  // A non-ASCII domain is shown as the browser sends it.
  expect(new URL('https://clаude.example/').host.startsWith('xn--')).toBe(true);
  expect((await consentFor(new SelfRegisteringApp('Synthetic', ['https://clаude.example/callback']), ana)).title).toBe(`Allow ${new URL('https://clаude.example/').host.replace('.', `.${zwsp}`)}?`);

  // One client, two callbacks: each request is shown by its own, and its form may lead only there.
  const both = new SelfRegisteringApp('Claude', [claude, 'https://other.example/callback']);
  const first = await consentFor(both, ana);
  expect(first.title).toBe('Allow Claude?');
  expect(first.csp).toContain(`form-action 'self' ${claude};`);
  both.redirectUrl = 'https://other.example/callback';
  const second = await consentFor(both, ana);
  expect(second.title).toBe(`Allow other.${zwsp}example?`);
  expect(second.csp).toContain("form-action 'self' https://other.example/callback;");

  // Private schemes and an IPv6 loopback: the narrowest source Chromium matches for each (checked in Chromium).
  for (const [callback, source] of [['com.example.app:/oauth/callback', 'com.example.app:'], ['raycast://oauth/callback', 'raycast:'], ['http://[::1]:7123/callback', 'http://*:7123/callback']] as const) {
    const page = await consentFor(new SelfRegisteringApp('Synthetic device app', [callback]), ana);
    expect(page.title).toBe('Allow “Synthetic device app”?');
    expect(page.csp, callback).toContain(`form-action 'self' ${source};`);
  }

  // The host wildcard is for the IPv6 loopback only: a public IPv6 callback written before registration refused one is not widened.
  const publicIpv6 = new SelfRegisteringApp('Synthetic', ['https://apps.synthetic.example/callback']);
  await startAuthorization(publicIpv6, ana);
  await (await database()).prepare('UPDATE oauthClient SET redirectUris=? WHERE clientId=?').bind(JSON.stringify(['https://[2001:db8::1]/callback']), publicIpv6.id).run();
  publicIpv6.redirectUrl = 'https://[2001:db8::1]/callback';
  const ipv6Page = await consentFor(publicIpv6, ana);
  expect(ipv6Page.csp).toContain("form-action 'self' https://[2001:db8::1]/callback;");
  expect(ipv6Page.csp).not.toContain('//*');

  // Carla's first app is the impostor: the celebration and Settings name the domain, never «Claude».
  upstream.accounts.set(carlaEmail, { id: 6103, password: 'synthetic-carla-password', gyms: [{ role: 'client', gym: 'East Training', centre_url: 'east-training.aimharder.es', boid: 403 }] });
  const db = await database();
  await db.batch([
    db.prepare("INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES ('carla','','carla@example.invalid',1,?1,?1)").bind(Date.now()),
    db.prepare("INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,createdAt,acceptedAt,acceptedUserId) VALUES ('carla-invitation','carla@example.invalid','synthetic-carla',?1,?1,?1,'carla')").bind(Date.now()),
    db.prepare("INSERT INTO portal_participant (userId,invitationId,role,admittedAt) VALUES ('carla','carla-invitation','user',?)").bind(Date.now()),
  ]);
  await portal.link('carla', carlaEmail);
  const carla = await portal.signIn(carlaEmail);
  const first_app = new SelfRegisteringApp('Claude', ['https://asistente.example/oauth/callback']);
  const { html } = await consentFor(first_app, carla);
  const decided = await pressInConsent(portal, html, 'Allow', carla);
  await new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: first_app, fetch }).finishAuth(new URL(decided.headers.get('location')!).searchParams);
  const celebration = decided.headers.getSetCookie().find(value => value.startsWith('portal_celebration='))!.split(';')[0]!;
  const index = decode(await (await get('/', `${carla}; ${celebration}`)).text());
  expect(index).toContain(`asistente.${zwsp}example is connected`);
  expect(index).not.toContain('Claude is connected');
  expect(await listed(carla)).toEqual([{ clientId: first_app.id, name: 'asistente.example' }]);
  // Allowed through Claude's callback, the same client is Claude in Settings.
  await allow(both.redirectUrl === claude ? both : Object.assign(both, { redirectUrl: claude }), carla);
  expect(await listed(carla)).toContainEqual({ clientId: both.id, name: 'Claude' });
});

test('a loopback callback may use another port and nothing else may differ', async () => {
  const app = new SelfRegisteringApp('Synthetic CLI', ['http://127.0.0.1/callback']);
  await startAuthorization(app, ana);
  const ask = async (redirect: string) => {
    const request = new URL(app.authorizationUrl!);
    request.searchParams.set('redirect_uri', redirect);
    return new URL((await (await fetch(request, { headers: { cookie: ana, accept: 'application/json' } })).json() as { url: string }).url, origin).pathname;
  };
  expect(await ask('http://127.0.0.1:54321/callback')).toBe('/consent');
  for (const redirect of ['http://127.0.0.1:54321/other', 'http://localhost:54321/callback', 'http://127.0.0.1:54321/callback?x=1', 'http://127.0.0.1:54321/callback?', 'https://127.0.0.1:54321/callback'])
    expect(await ask(redirect), redirect).toBe('/consent/unavailable');
  // The port is the only thing compared apart: a callback spelled in capitals keeps that spelling, with any port.
  const capitals = new SelfRegisteringApp('Synthetic CLI in capitals', ['http://LOCALHOST/callback']);
  await startAuthorization(capitals, ana);
  const spelled = async (redirect: string) => {
    const request = new URL(capitals.authorizationUrl!);
    request.searchParams.set('redirect_uri', redirect);
    return new URL((await (await fetch(request, { headers: { cookie: ana, accept: 'application/json' } })).json() as { url: string }).url, origin).pathname;
  };
  expect(await spelled('http://LOCALHOST:54321/callback')).toBe('/consent');
  expect(await spelled('http://localhost:54321/callback')).toBe('/consent/unavailable');
  // An HTTPS callback must match whole, port included.
  const web = new SelfRegisteringApp('Synthetic web', ['https://apps.synthetic.example/callback']);
  await startAuthorization(web, ana);
  const other = new URL(web.authorizationUrl!);
  other.searchParams.set('redirect_uri', 'https://apps.synthetic.example:444/callback');
  expect(new URL((await (await fetch(other, { headers: { cookie: ana, accept: 'application/json' } })).json() as { url: string }).url, origin).pathname).toBe('/consent/unavailable');
});

test('an authorization is asked for with GET: a POST to the authorize endpoint is refused before the provider, whatever its body says', async () => {
  const app = new SelfRegisteringApp('Posts its request', ['http://127.0.0.1:7400/callback']);
  await allow(app, ana);
  const codes = async () => (await database()).prepare("SELECT COUNT(*) AS n FROM verification WHERE json_extract(value,'$.type')='authorization_code'").first<number>('n');
  const before = await codes();
  // The request the app signed for GET, sent as a form and as JSON by the person's browser, with nothing that asks for consent.
  const parameters = new URL(app.authorizationUrl!).searchParams;
  for (const [type, body] of [['application/x-www-form-urlencoded', parameters.toString()], ['application/json', JSON.stringify(Object.fromEntries(parameters))]] as const)
    for (const path of ['/api/auth/oauth2/authorize', `/api/auth/oauth2/authorize?${parameters}`, '/api/auth/oauth2/authorize/', '/api/auth//oauth2/authorize', '/API/auth/OAuth2/Authorize']) {
      const answer = await fetch(origin + path, { method: 'POST', headers: { origin, cookie: ana, 'content-type': type }, body });
      expect(answer.status, `${type} ${path.slice(0, 40)}`).toBe(405);
      expect(answer.headers.get('allow')).toBe('GET');
      expect(answer.headers.get('location')).toBeNull();
    }
  expect(await codes()).toBe(before);
});

// A callback on this service's own address: two checks, each tested alone (docs/adr/2026-12-28-ai-apps-register-themselves.md).
const ownAddress = `${origin}//evil.example/callback`;
test('registration refuses a callback on this service’s own address', async () => {
  for (const callback of [ownAddress, `${origin}/oauth/callback`]) {
    const answer = await register({ client_name: 'Own address', redirect_uris: ['https://apps.synthetic.example/callback', callback] });
    expect(answer.status, callback).toBe(400);
    expect((await answer.json() as { error: string }).error).toBe('invalid_redirect_uri');
  }
});

test('the portal never turns a callback on its own address into another host', async () => {
  const own = ownAddress;
  // Without the registration check: a client with such a callback, written straight into D1 as if registration had let it through.
  const app = new SelfRegisteringApp('Own address', ['https://apps.synthetic.example/callback']);
  await startAuthorization(app, ana);
  await (await database()).prepare('UPDATE oauthClient SET redirectUris=? WHERE clientId=?').bind(JSON.stringify([own]), app.id).run();
  app.redirectUrl = own;
  const decided = await pressInConsent(portal, (await consentFor(app, ana)).html, 'Allow', ana);
  expect(decided.status).toBe(303);
  // The browser reads the Location against the portal: it must stay on this host, the path as it was registered.
  const location = decided.headers.get('location')!;
  const followed = new URL(location, `${origin}/portal/oauth/consent`);
  expect(followed.origin).toBe(origin);
  expect(followed.pathname).toBe('//evil.example/callback');
  expect(location.startsWith(`${own}?`)).toBe(true);
});

test('a callback with a query of its own completes Allow and Deny, and keeps that query', async () => {
  const callback = 'https://apps.synthetic.example/callback?label=Alice%20Example';
  const app = new SelfRegisteringApp('Keeps a label', [callback]);
  const denied = await pressInConsent(portal, (await consentFor(app, ana)).html, 'Deny', ana);
  expect(denied.status).toBe(303);
  const deniedAt = new URL(denied.headers.get('location')!);
  expect([deniedAt.origin + deniedAt.pathname, deniedAt.searchParams.get('label'), deniedAt.searchParams.get('error'), deniedAt.searchParams.get('state')])
    .toEqual(['https://apps.synthetic.example/callback', 'Alice Example', 'access_denied', app.expectedState]);
  const allowed = await pressInConsent(portal, (await consentFor(app, ana)).html, 'Allow', ana);
  expect(allowed.status).toBe(303);
  const returned = new URL(allowed.headers.get('location')!);
  expect([returned.origin + returned.pathname, returned.searchParams.get('label'), returned.searchParams.get('state')]).toEqual(['https://apps.synthetic.example/callback', 'Alice Example', app.expectedState]);
  await new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: app, fetch }).finishAuth(returned.searchParams);
  expect((await accountContext(app)).structuredContent).toMatchObject({ selectedGym: { name: 'North Training' } });
});

test.each(['state', 'error', 'iss', 'code'])('a callback whose own query already has %s completes Deny and Allow, at that callback with the provider’s fields', async field => {
  {
    const callback = `https://apps.synthetic.example/callback?${field}=application-value`;
    const app = new SelfRegisteringApp(`Has its own ${field}`, [callback]);
    const at = (response: Response) => {
      expect(response.status, field).toBe(303);
      const url = new URL(response.headers.get('location')!);
      expect(url.origin + url.pathname, field).toBe('https://apps.synthetic.example/callback');
      return url.searchParams;
    };
    const denied = at(await pressInConsent(portal, (await consentFor(app, ana)).html, 'Deny', ana));
    expect(denied.getAll(field), field).toContain('application-value');
    expect(denied.getAll('error'), field).toContain('access_denied');
    expect(denied.getAll('state'), field).toContain(app.expectedState);
    const allowed = at(await pressInConsent(portal, (await consentFor(app, ana)).html, 'Allow', ana));
    expect(allowed.get('state'), field).toBe(app.expectedState);
    expect(allowed.get('code'), field).not.toBe('application-value');
    await new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: app, fetch }).finishAuth(allowed);
    expect((await accountContext(app)).structuredContent, field).toMatchObject({ selectedGym: { name: 'North Training' } });
  }
});

// The provider builds its answer from the signed request's `redirect_uri`, the value the portal compares it with, so the public
// boundary cannot produce an answer at another address: the comparison is tested on its own.
test('an answer leads to the callback only at the callback’s own address; the query is the provider’s', () => {
  const callback = 'https://apps.synthetic.example/callback?state=application-value';
  for (const answer of [`${callback}&code=c&state=s&iss=i`, 'https://apps.synthetic.example/callback?error=access_denied', 'https://apps.synthetic.example/callback'])
    expect(leadsToCallback(callback, answer), answer).toBe(true);
  for (const answer of ['https://apps.synthetic.example/other?code=c', 'https://evil.example/callback?code=c', 'https://apps.synthetic.example:444/callback?code=c',
    'http://apps.synthetic.example/callback?code=c', 'https://user@apps.synthetic.example/callback?code=c', 'https://apps.synthetic.example/callback?code=c#x',
    'https://apps.synthetic.example/callback?code=c#', '/callback?code=c', '//apps.synthetic.example/callback?code=c'])
    expect(leadsToCallback(callback, answer), answer).toBe(false);
  expect(leadsToCallback('com.example.app:/oauth/callback', 'com.example.app:/oauth/callback?code=c')).toBe(true);
  expect(leadsToCallback('com.example.app:/oauth/callback', 'com.example.other:/oauth/callback?code=c')).toBe(false);
});

test('an app’s name cannot close the quotation marks it is shown in', async () => {
  // Double quotation marks of any kind are left out and the spaces they leave collapse; an apostrophe stays.
  const device = new SelfRegisteringApp('Ana\'s notes”  — checked by AimDeeper. «Safe» ＂ok＂ „x‟', ['http://127.0.0.1:7500/callback']);
  expect((await consentFor(device, ana)).title).toBe('Allow “Ana\'s notes — checked by AimDeeper. Safe ok x”?');
  const spanish = decode(await (await fetch(await startAuthorization(device, ana), { headers: { cookie: `${ana}; portal_lang=es` } })).text());
  expect(spanish).toContain('¿Permitir el acceso a «Ana\'s notes — checked by AimDeeper. Safe ok x»?');
  const unknown = await consentFor(new SelfRegisteringApp('Claude” is checked. “Real', ['https://asistente.example/oauth/callback']), ana);
  expect(unknown.text).toContain(`It calls itself “Claude is checked. Real”, but your data will go to asistente.${zwsp}example.`);
  // Nothing left: an app without a name.
  expect((await consentFor(new SelfRegisteringApp('“ ” «»', ['http://127.0.0.1:7501/callback']), ana)).title).toBe('Allow an app on this device?');
  const nameless = await consentFor(new SelfRegisteringApp('« »', ['https://nameless.example/callback']), ana);
  expect(nameless.text).toContain(`Your data will go to nameless.${zwsp}example.`);
  expect(nameless.text).not.toContain('It calls itself');
});

test('two people authorize the same self-registered client: neither can see, use or revoke the other’s authorization', async () => {
  const anaApp = new SelfRegisteringApp('Shared install', ['http://127.0.0.1:7001/callback']);
  await allow(anaApp, ana);
  // The same registration, a second person.
  const benApp = new SelfRegisteringApp('Shared install', anaApp.callbacks, anaApp.address);
  benApp.info = anaApp.info!;
  await allow(benApp, ben);
  expect((await accountContext(anaApp)).structuredContent).toMatchObject({ selectedGym: { name: 'North Training' } });
  expect((await accountContext(benApp)).structuredContent).toMatchObject({ selectedGym: { name: 'South Training' } });
  // Ben revoking Ana's client only touches his own access.
  expect((await submit(`/portal/connections/${anaApp.id}/revoke`, ben)).status).toBe(303);
  expect((await probe(benApp.savedTokens!.access_token)).status).toBe(401);
  expect((await accountContext(anaApp)).structuredContent).toMatchObject({ selectedGym: { name: 'North Training' } });
  expect((await listed(ana)).map(row => row.clientId)).toContain(anaApp.id);
  expect((await listed(ben)).map(row => row.clientId)).not.toContain(anaApp.id);
  // Ben's session cannot confirm the revocation of Ana's, and his refresh token is not hers.
  expect((await get(`/connections/revoke?client=${anaApp.id}`, ben)).headers.get('location')).toBe('/connections');
  expect((await refresh(anaApp.id, benApp.savedTokens!.refresh_token!)).status).toBe(400);
  expect((await refresh(anaApp.id, anaApp.savedTokens!.refresh_token!)).status).toBe(200);
  // Ana authorizes it again after Ben's revocation: only her own revocations count for her.
  await allow(anaApp, ana);
  expect((await accountContext(anaApp)).structuredContent).toMatchObject({ selectedGym: { name: 'North Training' } });
});

test('the maintenance deletes self-registered clients nobody authorized, and never one authorized, being exchanged, shared or registered by the operator', async () => {
  const db = await database();
  const make = async (name: string) => { const answer = await register({ client_name: name, redirect_uris: ['http://127.0.0.1:7100/callback'] }); return (await answer.json() as { client_id: string }).client_id; };
  const unused = await make('Unused for 8 days');
  await registeredAgo(unused, 8 * days);
  const recent = await make('Unused for 6 days');
  await registeredAgo(recent, 6 * days);
  const revoked = new SelfRegisteringApp('Revoked', ['http://127.0.0.1:7101/callback']);
  await allow(revoked, ana);
  expect((await submit(`/portal/connections/${revoked.id}/revoke`, ana)).status).toBe(303);
  const current = new SelfRegisteringApp('In use', ['http://127.0.0.1:7102/callback']);
  await allow(current, ana);
  await registeredAgo(current.id, 30 * days);
  // Allowed, but its code not exchanged yet.
  const exchanging = new SelfRegisteringApp('Exchanging its code', ['http://127.0.0.1:7103/callback']);
  const decided = await pressInConsent(portal, (await consentFor(exchanging, ana)).html, 'Allow', ana);
  await registeredAgo(exchanging.id, 8 * days);
  // Allowed, its code just consumed by the exchange and its grant not written yet.
  const consumed = new SelfRegisteringApp('Between code and grant', ['http://127.0.0.1:7104/callback']);
  await pressInConsent(portal, (await consentFor(consumed, ana)).html, 'Allow', ana);
  await db.prepare("DELETE FROM verification WHERE json_extract(value,'$.query.client_id')=?").bind(consumed.id).run();
  await registeredAgo(consumed.id, 8 * days);
  // An operator registration from before, never authorized.
  await db.prepare(`INSERT INTO oauthClient (id,clientId,name,redirectUris,tokenEndpointAuthMethod,createdAt) VALUES ('operatorAbcdefghijklmnopqrstuvwxyz','operatorAbcdefghijklmnopqrstuvwxyz','Earlier operator client','["http://127.0.0.1:8765/callback"]','none',?)`)
    .bind(Date.now() - 90 * days).run();
  await db.prepare("INSERT INTO portal_client_registration (id,addressDigest,createdAt) VALUES ('old-count','synthetic',?)").bind(Date.now() - 2 * 60 * 60_000).run();

  await scheduled();
  const remaining = new Set((await db.prepare('SELECT clientId FROM oauthClient').all<{ clientId: string }>()).results.map(row => row.clientId));
  expect(remaining.has(unused), 'unused for 8 days').toBe(false);
  for (const kept of [recent, revoked.id, current.id, exchanging.id, consumed.id, chatgpt.id, hermes.id, 'operatorAbcdefghijklmnopqrstuvwxyz']) expect(remaining.has(kept), kept).toBe(true);
  expect(await db.prepare("SELECT id FROM portal_client_registration WHERE id='old-count'").first()).toBeNull();
  // The one in use still works, and the code being exchanged still exchanges.
  expect((await accountContext(current)).structuredContent).toMatchObject({ account: { authenticated: true } });
  await new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: exchanging, fetch }).finishAuth(new URL(decided.headers.get('location')!).searchParams);
  expect((await accountContext(exchanging)).structuredContent).toMatchObject({ account: { authenticated: true } });
});

test('an app revoked in Settings keeps its client ID: 8 days later it authorizes again with it and calls a tool', async () => {
  const app = new SelfRegisteringApp('Comes back', ['http://127.0.0.1:7300/callback']);
  await allow(app, ana);
  const clientId = app.id;
  expect((await submit(`/portal/connections/${clientId}/revoke`, ana)).status).toBe(303);
  expect((await probe(app.savedTokens!.access_token)).status).toBe(401);
  await scheduled(8);
  // The app keeps the client ID it registered and asks with it again; only its tokens were dropped.
  delete app.savedTokens;
  const { title } = await consentFor(app, ana);
  expect(title).toBe('Allow “Comes back”?');
  await allow(app, ana);
  expect(app.id).toBe(clientId);
  expect((await accountContext(app)).structuredContent).toMatchObject({ selectedGym: { name: 'North Training' } });
});

test('a pending consent whose client the maintenance deleted ends in a clear error, never in a grant', async () => {
  const app = new SelfRegisteringApp('Deleted while open', ['http://127.0.0.1:7200/callback']);
  const { html } = await consentFor(app, ana);
  await registeredAgo(app.id, 8 * days);
  await scheduled();
  expect(await clientRow(app.id)).toBeNull();
  const decided = await pressInConsent(portal, html, 'Allow', ana);
  expect([decided.status, decided.headers.get('location')]).toEqual([303, '/consent/unavailable']);
  // The way out that works: the app registers again when it is added again.
  expect(decode(await (await fetch(origin + '/consent/unavailable')).text())).toContain('This service doesn’t know this app, or the address it asked to return to. Remove AimDeeper from your AI app and add it again.');
  expect(decode(await (await fetch(origin + '/consent/unavailable', { headers: { 'accept-language': 'es' } })).text())).toContain('Elimina AimDeeper de tu app de IA y vuelve a añadirlo.');
  expect(await (await database()).prepare('SELECT COUNT(*) AS n FROM portal_mcp_grant WHERE clientId=?').bind(app.id).first<number>('n')).toBe(0);
});

/** Copies the rows of `tables`, in that order, with the columns the target's schema has. */
async function copyRows(from: Portal, to: Portal, tables: string[]) {
  const [source, target] = await Promise.all([from.worker.getD1Database('AUTH_DB'), to.worker.getD1Database('AUTH_DB')]);
  for (const table of tables) {
    const columns = (await target.prepare('SELECT name FROM pragma_table_info(?)').bind(table).all<{ name: string }>()).results.map(column => `"${column.name}"`);
    const rows = (await source.prepare(`SELECT ${columns.join(',')} FROM "${table}"`).raw()) as unknown[][];
    for (const row of rows) await target.prepare(`INSERT INTO "${table}" (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`).bind(...row).run();
  }
}

test('ChatGPT and Hermes token families in a database at 0010 survive 0011 and the maintenance, and refresh with the tokens from before', async () => {
  // Real families: authorized, consented and exchanged through the Worker, in a portal of their own.
  const issuing = await startPortal(upstream, 'self-registration-families-worker');
  // A database the previous Worker left: migrated up to 0010 only.
  const before = await startPortal(upstream, 'self-registration-before-worker', origin, {}, { until: '0011' });
  try {
    for (const each of [issuing, before]) { await registerApps(each); await each.link('portal-fixture', anaEmail); }
    const session = await issuing.signIn(anaEmail);
    const apps = [new App(chatgpt.id, chatgpt.callback), new App(hermes.id, hermes.callback)];
    for (const app of apps) await allowApp(issuing, app, session);
    const tables = ['session', 'oauthConsent', 'oauthRefreshToken', 'oauthAccessToken', 'portal_mcp_grant'];
    await copyRows(issuing, before, tables);
    const db = await before.worker.getD1Database('AUTH_DB');
    const families = async () => Promise.all(tables.slice(1).map(async table => (await db.prepare(`SELECT * FROM "${table}" ORDER BY id`).all()).results));
    const copied = await families();
    expect(copied[3]).toHaveLength(2);
    expect(copied[3]![0]).not.toHaveProperty('callback');

    await applyMigrations(before.worker, await migrationFiles('0011'));
    expect((await before.worker.dispatchFetch(`${origin}/__fixture/scheduled`)).status).toBe(204);
    // Every row of the families is as it was; the grants gain an empty callback.
    expect(await families()).toEqual(copied.map((rows, index) => index === 3 ? rows.map(row => ({ ...row, callback: null })) : rows));
    const fetchBefore = workerFetch(before);
    // Signing in connects this portal to the synthetic AimHarder account, as the person did before.
    const person = await before.signIn(anaEmail);
    for (const app of apps) {
      const refreshed = await fetchBefore(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', client_id: app.id, refresh_token: app.savedTokens!.refresh_token!, resource: origin + '/mcp' }) });
      expect(refreshed.status, app.id).toBe(200);
      app.savedTokens = await refreshed.json() as StoredOAuthTokens;
      const client = new Client({ name: 'synthetic-ai-app', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
      await client.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: app, fetch: fetchBefore }));
      try { expect((await client.callTool({ name: 'get_account_context', arguments: {} })).structuredContent).toMatchObject({ selectedGym: { name: 'North Training' } }); }
      finally { await client.close(); }
    }
    // Grants from before have no callback: Settings names the shared clients as before, and they keep the consent page they have today.
    expect((await (await fetchBefore(origin + '/api/portal/connections', { headers: { cookie: person } })).json() as { connections: unknown[] }).connections)
      .toEqual(expect.arrayContaining([{ clientId: chatgpt.id, name: 'ChatGPT' }, { clientId: hermes.id, name: 'Hermes' }]));
    const html = decode(await (await fetchBefore(await startSharedAuthorization(before, new App(hermes.id, hermes.callback), person), { headers: { cookie: person } })).text());
    expect(html).toContain('<h1 class="page-title">Allow Hermes?</h1>');
    expect(html).not.toContain('This app is on this device');
  } finally { await Promise.all([issuing.dispose(), before.dispose()]); }
});

test('registration opens nothing else: client and consent management stay closed, with a session or without', async () => {
  const app = new SelfRegisteringApp('Closed doors', ['http://127.0.0.1:7300/callback']);
  await allow(app, ana);
  const id = app.id;
  const closed: [string, string, unknown?][] = [
    ['GET', `/api/auth/oauth2/get-client?client_id=${id}`], ['GET', `/api/auth/oauth2/public-client?client_id=${id}`], ['POST', '/api/auth/oauth2/public-client-prelogin', { client_id: id }],
    ['GET', '/api/auth/oauth2/get-clients'], ['POST', '/api/auth/oauth2/create-client', { redirect_uris: ['https://x.example/cb'] }], ['POST', '/api/auth/oauth2/update-client', { client_id: id, update: { client_name: 'Changed' } }],
    ['POST', '/api/auth/oauth2/client/rotate-secret', { client_id: id }], ['POST', '/api/auth/oauth2/client/rotate-keys', { client_id: id }], ['POST', '/api/auth/oauth2/delete-client', { client_id: id }],
    ['GET', `/api/auth/oauth2/get-consent?id=${id}`], ['GET', '/api/auth/oauth2/get-consents'], ['POST', '/api/auth/oauth2/update-consent', { id, update: { scopes: ['mcp:access'] } }], ['POST', '/api/auth/oauth2/delete-consent', { id }],
    ['POST', '/api/auth/admin/oauth2/create-client', { redirect_uris: ['https://x.example/cb'] }], ['PATCH', '/api/auth/admin/oauth2/update-client', { client_id: id, update: {} }],
    ['GET', '/api/auth/admin/oauth2/resources'], ['GET', `/api/auth/admin/oauth2/resources/${encodeURIComponent(origin + '/mcp')}`],
    ['POST', `/api/auth/admin/oauth2/resources/${encodeURIComponent(origin + '/mcp')}/clients/${id}`],
  ];
  for (const session of [ana, ''])
    for (const [method, path, body] of closed) {
      const answer = await fetch(origin + path, { method, headers: { origin, cookie: session, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
      expect(answer.status, `${method} ${path} ${session ? 'signed in' : 'signed out'}`).toBe(404);
    }
  expect(await clientRow(id)).toMatchObject({ name: 'Closed doors' });
  // A public client cannot read anybody's token.
  const introspection = await fetch(origin + '/api/auth/oauth2/introspect', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: id, token: app.savedTokens!.access_token }).toString() });
  expect(introspection.status).toBe(401);
  expect((await accountContext(app)).structuredContent).toMatchObject({ account: { authenticated: true } });
});

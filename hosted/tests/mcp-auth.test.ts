import { initializeTestRecovery } from './recovery-fixture.js';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildWorker } from '../build.mjs';
const origin = 'http://localhost:8793';
let worker: Miniflare;
let cookie = '';
let callbackServer: Server;
// The loopback callback listens on a port the system picks, registered for the synthetic clients after seeding.
let callbackOrigin = '';
const pendingClients = new Map<string, ParticipantClient>();
function barrier() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
let codeWriteBarrier: { ready: ReturnType<typeof barrier>; resume: ReturnType<typeof barrier> } | undefined;
let revocationBatchBarrier: typeof codeWriteBarrier;
let consentWriteBarrier: typeof codeWriteBarrier;
beforeAll(async () => {
  await buildWorker('tests/mcp-auth-fixture-worker.ts', 'dist/mcp-auth-fixture-worker.js');
  worker = new Miniflare(convertV4MiniflareOptions({ modules: true, scriptPath: 'dist/mcp-auth-fixture-worker.js',
    port: 8793, compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    d1Databases: ['AUTH_DB','RECOVERY_DB'], bindings: { RECOVERY_AUTHORITY_ID:'synthetic-authority', AUTH_SECRET: 'synthetic-auth-secret-with-at-least-thirty-two-characters', BASE_URL: origin },
    outboundService: async request => {
      if (new URL(request.url).origin === origin) return worker.dispatchFetch(request);
      if (request.url === 'https://synthetic-scheduler.invalid/code-write' && codeWriteBarrier) {
        codeWriteBarrier.ready.resolve();
        await codeWriteBarrier.resume.promise;
        return new Response(null);
      }
      if (request.url === 'https://synthetic-scheduler.invalid/revocation-batch' && revocationBatchBarrier) {
        revocationBatchBarrier.ready.resolve();
        await revocationBatchBarrier.resume.promise;
        return new Response(null);
      }
      if (request.url === 'https://synthetic-scheduler.invalid/consent-write' && consentWriteBarrier) {
        consentWriteBarrier.ready.resolve();
        await consentWriteBarrier.resume.promise;
        return new Response(null);
      }
      throw new Error('Unexpected external request');
    },
  }));
  await worker.ready; await initializeTestRecovery(worker);
  callbackServer = createServer((request, response) => {
    void (async () => {
      const callback = new URL(request.url!, callbackOrigin);
      const provider = pendingClients.get(callback.searchParams.get('state') ?? '');
      if (callback.pathname !== '/callback' || !provider) { response.writeHead(400).end(); return; }
      try {
        const transport = new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: provider });
        await transport.finishAuth(callback.searchParams);
        response.writeHead(200).end('Authorized');
      } catch { response.writeHead(400).end('Authorization rejected'); }
    })();
  });
  await new Promise<void>(resolve => callbackServer.listen(0, '127.0.0.1', resolve));
  callbackOrigin = `http://127.0.0.1:${(callbackServer.address() as AddressInfo).port}`;
  const database = await worker.getD1Database('AUTH_DB');
  for (const name of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${name}`, 'utf8')).replaceAll('\n', ' '));
  await database.prepare('INSERT INTO oauthResource (id,identifier,name,allowedScopes) VALUES (?,?,?,?)')
    .bind('old-feasibility-resource', origin + '/mcp', 'Previous feasibility resource', '["mcp:read"]').run();
  expect((await fetch(origin + '/__fixture')).status).toBe(200);
  await database.prepare("UPDATE oauthClient SET redirectUris=? WHERE clientId IN ('fixture-client','other-client')").bind(JSON.stringify([`${callbackOrigin}/callback`])).run();
  const signIn = await fetch(origin + '/api/auth/sign-in/email', { method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'participant@example.invalid', password: 'synthetic-portal-password' }) });
  expect(signIn.status).toBe(200);
  cookie = signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
});
afterAll(async () => { await worker?.dispose(); if (callbackServer) await new Promise<void>((resolve, reject) => callbackServer.close(error => error ? reject(error) : resolve())); });
test('a verified participant can inspect their connected clients without exposing tokens', async () => {
  const denied = await fetch(origin + '/api/portal/connections');
  expect(denied.status).toBe(401);
  const response = await fetch(origin + '/api/portal/connections', { headers: { cookie } });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ connections: [] });
});

import { auth as authorizeSdk, Client, StreamableHTTPClientTransport, type OAuthClientProvider, type StoredOAuthTokens, type OAuthDiscoveryState } from '@modelcontextprotocol/client';
class ParticipantClient implements OAuthClientProvider {
  constructor(readonly id = 'fixture-client') { pendingClients.set(this.expectedState, this); }
  readonly expectedState = crypto.randomUUID();
  // Read when used: the module-level client is built before the callback server has its port.
  get redirectUrl() { return `${callbackOrigin}/callback`; }
  get clientMetadata() { return { redirect_uris: [this.redirectUrl], token_endpoint_auth_method: 'none' as const,
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: 'openid profile offline_access mcp:access' }; }
  authorizationUrl?: URL;
  savedTokens?: StoredOAuthTokens;
  verifier = '';
  discovery?: OAuthDiscoveryState;
  discoveryState = () => this.discovery;
  saveDiscoveryState = (state: OAuthDiscoveryState) => { this.discovery = state; };
  state = () => this.expectedState;
  clientInformation = () => ({ client_id: this.id, ...this.clientMetadata });
  tokens = () => this.savedTokens;
  saveTokens = (tokens: StoredOAuthTokens) => { this.savedTokens = tokens; };
  redirectToAuthorization = (url: URL) => { this.authorizationUrl = url; };
  saveCodeVerifier = (value: string) => { this.verifier = value; };
  codeVerifier = () => this.verifier;
}
const sdk = new ParticipantClient();
async function browserCallback(provider: ParticipantClient, accept = true, session = cookie) {
  const response = await fetch(provider.authorizationUrl!, { headers: { cookie: session, accept: 'application/json' }, redirect: 'manual' });
  expect(response.status).toBe(200);
  const target = new URL((await response.json() as { url: string }).url, origin);
  expect(target.pathname).toBe('/consent');
  const screen = await fetch(target, { headers: { cookie: session } });
  expect(screen.status).toBe(200);
  // Consent allows forms to this origin and the client's exact registered callback, and runs no script.
  expect(screen.headers.get('content-security-policy')).toBe(`default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self' ${callbackOrigin}/callback; frame-ancestors 'none'; base-uri 'none'`);
  const tamperedCallback = new URL(target);
  tamperedCallback.searchParams.set('redirect_uri', 'https://attacker.invalid/callback');
  const rejectedPage = await fetch(tamperedCallback, { headers: { cookie: session }, redirect: 'manual' });
  expect([rejectedPage.status, rejectedPage.headers.get('location')]).toEqual([303, '/consent/unavailable']);
  const html = await screen.text();
  expect(html).not.toContain('<script');
  expect(html).toContain(provider.id === 'fixture-client' ? 'Synthetic MCP harness' : 'Other synthetic client');
  expect(html).toContain('Allow');
  const consent = await fetch(origin + '/portal/oauth/consent', { method: 'POST', redirect: 'manual',
    headers: { origin, cookie: session, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ oauth_query: target.search.slice(1), accept: String(accept) }) });
  expect(consent.status).toBe(303);
  return new URL(consent.headers.get('location')!);
}
test('SDK discovery, browser consent, PKCE callback, protected MCP and refresh work before AimHarder is connected', async () => {
  expect(await authorizeSdk(sdk, { serverUrl: origin + '/mcp', scope: sdk.clientMetadata.scope })).toBe('REDIRECT');
  expect(sdk.discovery?.resourceMetadata?.scopes_supported).toEqual(['mcp:access']);
  const callback = await browserCallback(sdk);
  expect(callback.origin).toBe(callbackOrigin);
  expect(callback.searchParams.get('state')).toBe(sdk.state());
  const pendingApproval = await fetch(origin + '/api/portal/connections', { headers: { cookie } });
  expect(await pendingApproval.json()).toEqual({ connections: [] });
  expect((await fetch(callback)).status).toBe(200);
  expect(sdk.savedTokens?.access_token).toBeTruthy();
  const client = new Client({ name: 'synthetic-oauth-sdk', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: sdk }));
    expect((await client.listTools()).tools.map(tool => tool.name)).toEqual(['get_account_context']);
    const result = await client.callTool({ name: 'get_account_context', arguments: {} });
    expect(result).toMatchObject({ isError: true, content: [{ type: 'text', text: 'No AimHarder connection is configured for this portal account.' }] });
  } finally { await client.close(); }
  let requestedRefresh = false;
  expect(await authorizeSdk(sdk, { serverUrl: origin + '/mcp', fetchFn: async (input, init) => {
    if (String(input).endsWith('/oauth2/token')) requestedRefresh = String(init?.body).includes('grant_type=refresh_token');
    return fetch(input, init);
  } })).toBe('AUTHORIZED');
  expect(requestedRefresh).toBe(true);
  expect(sdk.savedTokens!.refresh_token).toBeTruthy();
});

async function grant(provider: ParticipantClient) {
  expect(await authorizeSdk(provider, { serverUrl: origin + '/mcp', scope: provider.clientMetadata.scope, forceReauthorization: true })).toBe('REDIRECT');
  provider.authorizationUrl!.searchParams.set('prompt', 'consent');
  const callback = await browserCallback(provider);
  expect(callback.searchParams.get('state')).toBe(provider.state());
  expect((await fetch(callback)).status).toBe(200);
}
function probe(token: string) {
  return fetch(origin + '/mcp', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2026-07-28' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) });
}
test('revoking one client immediately rejects its JWT and refresh while preserving the other client and portal identity', async () => {
  const other = new ParticipantClient('other-client');
  await grant(other);
  const before = await fetch(origin + '/api/portal/connections', { headers: { cookie } });
  expect(await before.json()).toEqual({ connections: expect.arrayContaining([
    { clientId: 'fixture-client', name: 'Synthetic MCP harness' }, { clientId: 'other-client', name: 'Other synthetic client' },
  ]) });
  const wrongOrigin = await fetch(origin + '/api/portal/connections/fixture-client/revoke', { method: 'POST', headers: { origin: 'https://attacker.invalid', cookie } });
  expect(wrongOrigin.status).toBe(403);
  const revoked = await fetch(origin + '/api/portal/connections/fixture-client/revoke', { method: 'POST', headers: { origin, cookie } });
  expect(revoked.status).toBe(204);
  expect((await probe(sdk.savedTokens!.access_token)).status).toBe(401);
  const refresh = await fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: sdk.id, refresh_token: sdk.savedTokens!.refresh_token!, resource: origin + '/mcp' }) });
  expect(refresh.status).toBe(400);
  const originalIdentity = await (await fetch(origin + '/api/auth/get-session', { headers: { cookie } })).json() as { user: { id: string } };
  expect(originalIdentity.user.id).toBe('portal-fixture');
  const otherLogin = await fetch(origin + '/api/auth/sign-in/email', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'other@example.invalid', password: 'synthetic-portal-password' }) });
  expect(otherLogin.status).toBe(200);
  const foreignCookie = otherLogin.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const foreignList = await fetch(origin + '/api/portal/connections', { headers: { cookie: foreignCookie } });
  expect(await foreignList.json()).toEqual({ connections: [] });
  expect((await fetch(origin + '/api/portal/connections/other-client/revoke', { method: 'POST', headers: { origin, cookie: foreignCookie } })).status).toBe(204);
  const remainingClient = new Client({ name: 'remaining-client', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  try {
    await remainingClient.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { requestInit: { headers: { authorization: `Bearer ${other.savedTokens!.access_token}` } } }));
    expect((await remainingClient.listTools()).tools.map(tool => tool.name)).toEqual(['get_account_context']);
  } finally { await remainingClient.close(); }
  const after = await fetch(origin + '/api/portal/connections', { headers: { cookie } });
  expect(await after.json()).toEqual({ connections: [{ clientId: 'other-client', name: 'Other synthetic client' }] });
  expect((await fetch(origin + '/', { headers: { cookie } })).status).toBe(200);
});

test('portal password login preserves the signed OAuth continuation without accepting an external return URL', async () => {
  const fresh = new ParticipantClient('other-client');
  await authorizeSdk(fresh, { serverUrl: origin + '/mcp', forceReauthorization: true });
  const authorization = await fetch(fresh.authorizationUrl!, { headers: { accept: 'application/json' }, redirect: 'manual' });
  const login = new URL((await authorization.json() as { url: string }).url, origin);
  expect(login.pathname).toBe('/sign-in');
  const screen = await (await fetch(login)).text();
  expect(screen).toContain('name="oauth_query"');
  // D8: the page names the registered app that sent the reader.
  expect(screen).toContain('Other synthetic client sent you here to connect.');
  expect(screen).not.toContain('/resend-verification');
  const response = await fetch(origin + '/portal/sign-in', { method: 'POST', redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({
      email: 'participant@example.invalid', password: 'synthetic-portal-password', oauth_query: login.search.slice(1), returnTo: 'https://attacker.invalid/' }) });
  expect(response.status).toBe(303);
  const next = new URL(response.headers.get('location')!, origin);
  expect(next.origin).toBe(origin);
  expect(next.pathname).toBe('/api/auth/oauth2/authorize');
  expect(next.searchParams.get('state')).toBe(fresh.state());
});

test('after a failed sign-in from an AI app, changing language or theme keeps its authorization request, and signing in then finishes it', async () => {
  const fresh = new ParticipantClient('other-client');
  await authorizeSdk(fresh, { serverUrl: origin + '/mcp', forceReauthorization: true });
  const authorization = await fetch(fresh.authorizationUrl!, { headers: { accept: 'application/json' }, redirect: 'manual' });
  const login = new URL((await authorization.json() as { url: string }).url, origin);
  const request = login.pathname + login.search;
  const form = { 'content-type': 'application/x-www-form-urlencoded', origin };
  const failed = await fetch(origin + '/portal/sign-in', { method: 'POST', redirect: 'manual', headers: form,
    body: new URLSearchParams({ email: 'participant@example.invalid', password: 'not-the-password', oauth_query: login.search.slice(1) }) });
  expect(failed.status).toBe(401);
  const html = (await failed.text()).replaceAll('&amp;', '&');
  const languageLink = /href="(\/lang\/es\?[^"]*)"/.exec(html)![1]!;
  const themeNext = /name="next" value="([^"]*)"/.exec(html)![1]!;
  // Nothing typed into the form travels in a URL.
  for (const typed of ['participant', 'not-the-password']) expect(languageLink + themeNext).not.toContain(typed);

  const theme = await fetch(origin + '/preferences/theme', { method: 'POST', redirect: 'manual', headers: form, body: new URLSearchParams({ theme: 'dark', next: themeNext }) });
  expect([theme.status, theme.headers.get('location')]).toEqual([303, request]);
  const language = await fetch(origin + languageLink, { redirect: 'manual' });
  expect([language.status, language.headers.get('location')]).toEqual([303, request]);
  const preferences = [...language.headers.getSetCookie(), ...theme.headers.getSetCookie()].map(value => value.split(';')[0]).join('; ');

  const retry = await (await fetch(origin + request, { headers: { cookie: preferences } })).text();
  expect(retry).toContain('<html lang="es" data-theme="dark">');
  const oauthQuery = /name="oauth_query" value="([^"]*)"/.exec(retry)![1]!.replaceAll('&amp;', '&');
  const signIn = await fetch(origin + '/portal/sign-in', { method: 'POST', redirect: 'manual', headers: { ...form, cookie: preferences },
    body: new URLSearchParams({ email: 'participant@example.invalid', password: 'synthetic-portal-password', oauth_query: oauthQuery }) });
  expect(signIn.status).toBe(303);
  fresh.authorizationUrl = new URL(signIn.headers.get('location')!, origin);
  expect(fresh.authorizationUrl.pathname).toBe('/api/auth/oauth2/authorize');
  const session = signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const callback = await browserCallback(fresh, true, session);
  expect(callback.searchParams.get('state')).toBe(fresh.state());
  expect((await fetch(callback)).status).toBe(200);
  expect(fresh.savedTokens?.access_token).toBeTruthy();
});

test('the real loopback callback rejects a mismatched state and SDK rejects a mismatched issuer', async () => {
  const fresh = new ParticipantClient('other-client');
  await authorizeSdk(fresh, { serverUrl: origin + '/mcp', forceReauthorization: true });
  expect((await fetch(callbackOrigin + '/callback?code=synthetic-unused-code&state=foreign-state')).status).toBe(400);
  expect((await fetch(callbackOrigin + '/callback?' + new URLSearchParams({ code: 'synthetic-unused-code', state: fresh.state(), iss: 'https://attacker.invalid' }))).status).toBe(400);
  expect(fresh.savedTokens).toBeUndefined();
});

test('tampered consent state, wrong resource and an invalid PKCE verifier cannot produce usable authorization', async () => {
  const fresh = new ParticipantClient('other-client');
  await authorizeSdk(fresh, { serverUrl: origin + '/mcp', forceReauthorization: true });
  const authorization = await fetch(fresh.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  const target = new URL((await authorization.json() as { url: string }).url, origin);
  // Consent already exists, so request prompt=consent to obtain a signed screen.
  if (target.pathname !== '/consent') {
    fresh.authorizationUrl!.searchParams.set('prompt', 'consent');
  }
  const prompt = await fetch(fresh.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  const signed = new URL((await prompt.json() as { url: string }).url, origin);
  const altered = new URLSearchParams(signed.search);
  altered.set('state', 'attacker-state');
  const tampered = await fetch(origin + '/portal/oauth/consent', { method: 'POST', redirect: 'manual',
    headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ accept: 'true', oauth_query: altered.toString() }) });
  expect(tampered.status).toBeGreaterThanOrEqual(400);
  const codeUrl = new URL((await (await fetch(origin + '/api/auth/oauth2/consent', { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ accept: true, oauth_query: signed.search.slice(1) }) })).json() as { url: string }).url);
  const tokenRequest = (resource: string, verifier: string) => fetch(origin + '/api/auth/oauth2/token', { method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: fresh.id, code: codeUrl.searchParams.get('code')!, code_verifier: verifier, redirect_uri: fresh.redirectUrl, resource }) });
  expect((await tokenRequest('https://attacker.invalid/mcp', fresh.verifier)).status).toBe(400);
  // Invalid resource consumes the one-time code. A separate valid authorization
  // is needed to test a bad verifier without relying on code replay.
  await authorizeSdk(fresh, { serverUrl: origin + '/mcp', forceReauthorization: true });
  const issued = await fetch(fresh.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  const nextTarget = new URL((await issued.json() as { url: string }).url, origin);
  let nextCode = nextTarget.searchParams.get('code');
  if (nextTarget.pathname === '/consent') {
    const consentAgain = await fetch(origin + '/api/auth/oauth2/consent', { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify({ accept: true, oauth_query: nextTarget.search.slice(1) }) });
    nextCode = new URL((await consentAgain.json() as { url: string }).url).searchParams.get('code');
  }
  expect(nextCode).toBeTruthy();
  const badVerifier = await fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({
    grant_type: 'authorization_code', client_id: fresh.id, code: nextCode!, code_verifier: 'incorrect-code-verifier-with-at-least-forty-three-characters', redirect_uri: fresh.redirectUrl, resource: origin + '/mcp' }) });
  expect(badVerifier.status).toBe(400);
  expect((await probe('synthetic-invalid-token')).status).toBe(401);
});

test('an already signed token stops working when authoritative participant admission becomes inactive or unverified', async () => {
  const existing = new ParticipantClient('other-client');
  await grant(existing);
  const db = await worker.getD1Database('AUTH_DB');
  await db.prepare("UPDATE portal_participant SET status='suspended' WHERE userId='portal-fixture'").run();
  expect((await probe(existing.savedTokens!.access_token)).status).toBe(401);
  expect((await fetch(origin + '/api/portal/connections', { headers: { cookie } })).status).toBe(403);
  expect((await fetch(origin + '/api/auth/get-session', { headers: { cookie } })).status).toBe(403);
  expect((await fetch(origin + '/api/auth/get-session/', { headers: { cookie } })).status).toBe(403);
  const refresh = await fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({
    grant_type: 'refresh_token', client_id: existing.id, refresh_token: existing.savedTokens!.refresh_token!, resource: origin + '/mcp' }) });
  expect(refresh.status).toBe(400);
  await db.prepare("UPDATE portal_participant SET status='active' WHERE userId='portal-fixture'").run();
  await db.prepare("UPDATE user SET emailVerified=0 WHERE id='portal-fixture'").run();
  expect((await probe(existing.savedTokens!.access_token)).status).toBe(401);
  await db.prepare("UPDATE user SET emailVerified=1 WHERE id='portal-fixture'").run();
});

test('a concurrent refresh cannot revive a revoked client, and a fresh grant does not revive its previous JWT', async () => {
  const fresh = new ParticipantClient('fixture-client');
  await grant(fresh);
  expect((await probe(sdk.savedTokens!.access_token)).status).toBe(401);
  const oldAccess = fresh.savedTokens!.access_token;
  const [refresh, revoke] = await Promise.all([
    fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: fresh.id, refresh_token: fresh.savedTokens!.refresh_token!, resource: origin + '/mcp' }) }),
    fetch(origin + '/api/portal/connections/fixture-client/revoke', { method: 'POST', headers: { origin, cookie } }),
  ]);
  expect(revoke.status).toBe(204);
  expect((await probe(oldAccess)).status).toBe(401);
  expect([200, 400]).toContain(refresh.status);
  if (refresh.ok) {
    const tokens = await refresh.json() as { access_token: string; refresh_token: string };
    expect((await probe(tokens.access_token)).status).toBe(401);
    const retry = await fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: fresh.id, refresh_token: tokens.refresh_token, resource: origin + '/mcp' }) });
    expect(retry.status).toBe(400);
  }
});

test('client registration allows only the exact approved callback, including its loopback port', async () => {
  const fresh = new ParticipantClient('other-client');
  await authorizeSdk(fresh, { serverUrl: origin + '/mcp', forceReauthorization: true });
  const otherPort = new URL(callbackOrigin).port === '9988' ? 9989 : 9988;
  fresh.authorizationUrl!.searchParams.set('redirect_uri', `http://127.0.0.1:${otherPort}/callback`);
  const response = await fetch(fresh.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  // The provider refuses it, and the portal says the app can't connect: no code, no consent, no callback.
  expect(await response.json()).toEqual({ redirect: true, url: `${origin}/consent/unavailable` });
});

test('an authorization that already read consent cannot restore a client revoked before code issuance', async () => {
  const existing = new ParticipantClient('fixture-client');
  await grant(existing);
  await authorizeSdk(existing, { serverUrl: origin + '/mcp', forceReauthorization: true });
  const authorization = await fetch(existing.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  const consent = new URL((await authorization.json() as { url: string }).url, origin);
  expect(consent.pathname).toBe('/consent');
  codeWriteBarrier = { ready: barrier(), resume: barrier() };
  const issuance = fetch(origin + '/api/auth/oauth2/consent', {
    method: 'POST', headers: { origin, cookie, 'content-type': 'application/json', 'x-fixture-pause-code': 'true' },
    body: JSON.stringify({ accept: true, oauth_query: consent.search.slice(1) }),
  });
  try {
    await codeWriteBarrier.ready.promise;
    expect((await fetch(origin + '/api/portal/connections/fixture-client/revoke', { method: 'POST', headers: { origin, cookie } })).status).toBe(204);
    codeWriteBarrier.resume.resolve();
    const response = await issuance;
    expect(response.status).toBe(200);
    const callback = new URL((await response.json() as { url: string }).url, origin);
    expect(callback.searchParams.get('code')).toBeTruthy();
    const exchange = await fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: existing.id, code: callback.searchParams.get('code')!,
        code_verifier: existing.verifier, redirect_uri: existing.redirectUrl, resource: origin + '/mcp' }) });
    expect(exchange.status).toBe(400);
    expect((await probe(existing.savedTokens!.access_token)).status).toBe(401);
    // Only a later authorization with a fresh explicit consent may reconnect.
    await grant(existing);
    const reconnected = new Client({ name: 'reconnected-client', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    try {
      await reconnected.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: existing }));
      expect((await reconnected.listTools()).tools.map(tool => tool.name)).toEqual(['get_account_context']);
    } finally { await reconnected.close(); }
  } finally {
    codeWriteBarrier.resume.resolve();
    await issuance;
    codeWriteBarrier = undefined;
  }
});

test('an authorization started while revocation awaits its atomic batch cannot survive that batch', async () => {
  const existing = new ParticipantClient('fixture-client');
  await grant(existing);
  await authorizeSdk(existing, { serverUrl: origin + '/mcp', forceReauthorization: true });
  const authorization = await fetch(existing.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  const consent = new URL((await authorization.json() as { url: string }).url, origin);
  expect(consent.pathname).toBe('/consent');
  revocationBatchBarrier = { ready: barrier(), resume: barrier() };
  const revocation = fetch(origin + '/api/portal/connections/fixture-client/revoke', {
    method: 'POST', headers: { origin, cookie, 'x-fixture-pause-revocation': 'true' },
  });
  try {
    await revocationBatchBarrier.ready.promise;
    const response = await fetch(origin + '/api/auth/oauth2/consent', { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ accept: true, oauth_query: consent.search.slice(1) }) });
    const callback = new URL((await response.json() as { url: string }).url, origin);
    expect(callback.searchParams.get('code')).toBeTruthy();
    revocationBatchBarrier.resume.resolve();
    expect((await revocation).status).toBe(204);
    const exchange = await fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: existing.id, code: callback.searchParams.get('code')!,
        code_verifier: existing.verifier, redirect_uri: existing.redirectUrl, resource: origin + '/mcp' }) });
    expect(exchange.status).toBe(400);
    expect((await probe(existing.savedTokens!.access_token)).status).toBe(401);
  } finally {
    revocationBatchBarrier.resume.resolve();
    await revocation;
    revocationBatchBarrier = undefined;
  }
});

test('a consent write delayed past revocation cannot make a later authorization skip fresh consent', async () => {
  const existing = new ParticipantClient('fixture-client');
  expect((await fetch(origin + '/api/portal/connections/fixture-client/revoke', { method: 'POST', headers: { origin, cookie } })).status).toBe(204);
  await authorizeSdk(existing, { serverUrl: origin + '/mcp', forceReauthorization: true });
  const started = await fetch(existing.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  const consent = new URL((await started.json() as { url: string }).url, origin);
  expect(consent.pathname).toBe('/consent');
  consentWriteBarrier = { ready: barrier(), resume: barrier() };
  const staleConsent = fetch(origin + '/api/auth/oauth2/consent', { method: 'POST',
    headers: { origin, cookie, 'content-type': 'application/json', 'x-fixture-pause-consent-write': 'true' },
    body: JSON.stringify({ accept: true, oauth_query: consent.search.slice(1) }) });
  try {
    await consentWriteBarrier.ready.promise;
    expect((await fetch(origin + '/api/portal/connections/fixture-client/revoke', { method: 'POST', headers: { origin, cookie } })).status).toBe(204);
    consentWriteBarrier.resume.resolve();
    const stale = await staleConsent;
    expect(stale.status).toBe(200);
    const callback = new URL((await stale.json() as { url: string }).url, origin);
    const exchange = await fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: existing.id, code: callback.searchParams.get('code')!,
        code_verifier: existing.verifier, redirect_uri: existing.redirectUrl, resource: origin + '/mcp' }) });
    expect(exchange.status).toBe(400);
    const listed = await fetch(origin + '/api/portal/connections', { headers: { cookie } });
    expect((await listed.json() as { connections: { clientId: string }[] }).connections)
      .not.toContainEqual(expect.objectContaining({ clientId: existing.id }));
    const html = await (await fetch(origin + '/connections', { headers: { cookie } })).text();
    expect(html).not.toContain('Synthetic MCP harness');
    expect(html).not.toContain('/portal/connections/fixture-client/revoke');
    await authorizeSdk(existing, { serverUrl: origin + '/mcp', forceReauthorization: true });
    existing.authorizationUrl!.searchParams.delete('prompt');
    const restart = await fetch(existing.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
    const next = new URL((await restart.json() as { url: string }).url, origin);
    expect(next.pathname).toBe('/consent');
    expect(next.searchParams.has('code')).toBe(false);
  } finally {
    consentWriteBarrier.resume.resolve();
    await staleConsent;
    consentWriteBarrier = undefined;
  }
});

test('a consent page opened without a session goes through Sign in with the same request and finishes there', async () => {
  const fresh = new ParticipantClient('other-client');
  await authorizeSdk(fresh, { serverUrl: origin + '/mcp', forceReauthorization: true });
  fresh.authorizationUrl!.searchParams.set('prompt', 'consent');
  const authorization = await fetch(fresh.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  const consent = new URL((await authorization.json() as { url: string }).url, origin);
  expect(consent.pathname).toBe('/consent');
  // The session ended before the reader decided.
  const signedOut = await fetch(consent, { redirect: 'manual' });
  expect(signedOut.status).toBe(303);
  const login = new URL(signedOut.headers.get('location')!, origin);
  expect(`${login.pathname}${login.search}`).toBe(`/sign-in${consent.search}`);
  const signIn = await fetch(origin + '/portal/sign-in', { method: 'POST', redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email: 'participant@example.invalid', password: 'synthetic-portal-password', oauth_query: login.search.slice(1) }) });
  expect(signIn.status).toBe(303);
  fresh.authorizationUrl = new URL(signIn.headers.get('location')!, origin);
  expect(fresh.authorizationUrl.pathname).toBe('/api/auth/oauth2/authorize');
  const callback = await browserCallback(fresh, true, signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; '));
  expect(callback.searchParams.get('state')).toBe(fresh.state());
  expect((await fetch(callback)).status).toBe(200);
  expect(fresh.savedTokens?.access_token).toBeTruthy();
});

test('a password reset signs out portal sessions and keeps AI apps connected, as «Password updated» says', async () => {
  const connected = new ParticipantClient('other-client');
  await grant(connected);
  const accepted = (await probe(connected.savedTokens!.access_token)).status;
  expect(accepted).not.toBe(401);
  // Synthetic initial state: the reset link the recovery email would carry,
  // with dates stored as Better Auth writes them (ISO text).
  const now = new Date().toISOString();
  await (await worker.getD1Database('AUTH_DB')).prepare('INSERT INTO verification (id,identifier,value,expiresAt,createdAt,updatedAt) VALUES (?,?,?,?,?,?)')
    .bind('synthetic-reset', 'reset-password:synthetic-reset-token', 'portal-fixture', new Date(Date.now() + 60_000).toISOString(), now, now).run();
  const reset = await fetch(origin + '/portal/reset-password', { method: 'POST', redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: 'synthetic-reset-token', password: 'synthetic-portal-password' }) });
  expect(reset.status).toBe(200);
  expect(await reset.text()).toContain('You were signed out on your other devices. Your AI apps stay connected.');
  expect(await (await fetch(origin + '/api/auth/get-session', { headers: { cookie } })).json()).toBe(null);
  expect((await probe(connected.savedTokens!.access_token)).status).toBe(accepted);
  const refreshed = await fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: connected.id, refresh_token: connected.savedTokens!.refresh_token!, resource: origin + '/mcp' }) });
  expect(refreshed.status).toBe(200);
  // Later tests sign in again with the same password.
  const signIn = await fetch(origin + '/api/auth/sign-in/email', { method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'participant@example.invalid', password: 'synthetic-portal-password' }) });
  cookie = signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
});

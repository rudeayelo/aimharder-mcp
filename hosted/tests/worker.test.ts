import { initializeTestRecovery } from './recovery-fixture.js';
import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { buildWorker } from '../build.mjs';
import { accountObjects, enter, vault } from './sign-in-fixture.js';
const authSecret = 'synthetic-local-auth-secret-at-least-32-characters';
let worker: Miniflare;
const upstream: string[] = [];
let receiverMode='success';
const observations: {events: Array<Record<string, any>>}[] = [];
beforeAll(async () => {
  await buildWorker('tests/fixture-worker.ts', 'dist/fixture-worker.js');
  worker = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: 'dist/fixture-worker.js',
      compatibilityDate: '2026-10-12',
      compatibilityFlags: ['nodejs_compat'],
      outboundService: async (request) => {
        const url = new URL(request.url);
        if (url.origin === 'https://telemetry.example.invalid') {
          if(receiverMode==='timeout')return new Promise<Response>(()=>{});
          if(receiverMode==='rejected')return new Response(null,{status:503});
          observations.push(await request.json() as {events: Array<Record<string, any>>});
          return Response.json({created: observations.at(-1)!.events.length}, {status: 201});
        }
        if (url.origin === 'http://localhost:8787') return worker.dispatchFetch(request);
        upstream.push(`${request.method} ${request.url}`);
        if (request.url === 'https://login.aimharder.es/api/login' && request.method === 'POST') {
          const body = await request.json();
          expect(body).toMatchObject({
            username: 'upstream@example.invalid',
            password: 'synthetic-upstream-password',
          });
          return Response.json(
            { data: { userData: { id: 42 }, auth: { authOK: true } } },
            {
              headers: {
                'set-cookie': 'amhrdrauth=synthetic-cookie; Domain=.aimharder.es; Path=/; HttpOnly',
              },
            }
          );
        }
        if (request.url === 'https://aimharder.es/api/whoami' && request.method === 'GET') {
          expect(request.headers.get('cookie')).toBe('amhrdrauth=synthetic-cookie');
          return Response.json({
            data: [
              {
                id: 42,
                roles: [
                  { role: 'client', gym: 'Synthetic gym', centre_url: 'sample-gym.aimharder.es', boid: 200 },
                ],
              },
            ],
          });
        }
        throw new Error('Unexpected outbound request');
      },
      d1Databases: ['AUTH_DB','RECOVERY_DB'],
      durableObjects: accountObjects,
      bindings: { RECOVERY_AUTHORITY_ID:'synthetic-authority',
        LOGNORTH_ENABLED: 'true', LOGNORTH_URL: 'https://telemetry.example.invalid', LOGNORTH_API_KEY: 'lgn-'+ 'a'.repeat(64), LOGNORTH_ENVIRONMENT: 'synthetic', LOGNORTH_RELEASE: 'test-97',
        AUTH_SECRET: authSecret, ...vault,
        BASE_URL: 'http://localhost:8787',
      },
    })
  );
  await worker.ready; await initializeTestRecovery(worker);
  const database = await worker.getD1Database('AUTH_DB');
  for (const file of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${file}`, 'utf8')).replaceAll('\n', ' '));
});
afterAll(async () => {
  await worker?.dispose();
});

test('unauthenticated MCP requests advertise maintained OAuth discovery without reaching upstream', async () => {
  const denied = await worker.dispatchFetch('http://localhost:8787/mcp', { method: 'POST' });
  expect(denied.status).toBe(401);
  // Telemetry is sent after the answer: a busy machine takes longer than any fixed wait.
  await expect.poll(() => observations.flatMap(batch => batch.events), { timeout: 5000 }).toContainEqual(expect.objectContaining({context: expect.objectContaining({event_type: 'http.completed', path: '/mcp', outcome: 'denied', http_status: 401})}));
  expect(denied.headers.get('www-authenticate')).toContain('oauth-protected-resource');
  const metadata = await worker.dispatchFetch(
    'http://localhost:8787/.well-known/oauth-protected-resource/mcp'
  );
  expect(await metadata.json()).toMatchObject({
    resource: 'http://localhost:8787/mcp',
    authorization_servers: ['http://localhost:8787/api/auth'],
  });
});

test('a signed-in participant authorizes a PKCE client and queries their synthetic AimHarder account', async () => {
  const seed = await worker.dispatchFetch('http://localhost:8787/__fixture');
  expect(seed.status).toBe(200);
  const cookie = await enter(worker, 'http://localhost:8787', { userId: 'portal-fixture', email: 'upstream@example.invalid', id: 42 });
  const verifier = 'synthetic-code-verifier-at-least-forty-three-characters';
  const challenge = Buffer.from(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  ).toString('base64url');
  const query = new URLSearchParams({
    client_id: 'fixture-client',
    redirect_uri: 'http://127.0.0.1:9999/callback',
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    scope: 'openid profile offline_access mcp:access',
    state: 'synthetic-state',
    resource: 'http://localhost:8787/mcp',
  });
  const authorize = await worker.dispatchFetch(`http://localhost:8787/api/auth/oauth2/authorize?${query}`, {
    headers: { cookie, accept: 'text/html' },
    redirect: 'manual',
  });
  expect(authorize.status).toBe(200);
  const consentUrl = new URL(((await authorize.json()) as { url: string }).url, 'http://localhost:8787');
  expect(consentUrl.pathname).toBe('/consent');
  const consent = await worker.dispatchFetch('http://localhost:8787/api/auth/oauth2/consent', {
    method: 'POST',
    headers: { cookie, origin: 'http://localhost:8787', 'content-type': 'application/json' },
    body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
  });
  expect(consent.status).toBe(200);
  const consentResult = (await consent.json()) as { url: string };
  const callback = new URL(consentResult.url);
  expect(callback.searchParams.get('state')).toBe('synthetic-state');
  const code = callback.searchParams.get('code');
  expect(code).toBeTruthy();
  const tokenResponse = await worker.dispatchFetch('http://localhost:8787/api/auth/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: 'fixture-client',
      redirect_uri: 'http://127.0.0.1:9999/callback',
      code: code!,
      code_verifier: verifier,
      resource: 'http://localhost:8787/mcp',
    }).toString(),
  });
  expect(tokenResponse.status).toBe(200);
  const tokens = (await tokenResponse.json()) as { access_token: string; refresh_token: string };
  expect(tokens.refresh_token).toBeTruthy();
  const clientHeaders=new Headers({ authorization: `Bearer ${tokens.access_token}` });
  const client = new Client(
    { name: 'worker-feasibility-harness', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } }
  );
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL('/mcp', await worker.ready), {
        requestInit: { headers: clientHeaders },
      })
    );
    const result = await client.callTool({ name: 'get_account_context', arguments: {} });
    expect(result.isError).not.toBe(true);
    const toolCompleted=()=>observations.flatMap(batch=>batch.events).find(event=>event.context.event_type==='mcp.tool.completed');
    const sameTrace=()=>observations.flatMap(batch=>batch.events).filter(event=>event.trace_id===toolCompleted()?.trace_id);
    await expect.poll(()=>toolCompleted()?sameTrace().length:0,{timeout:5000}).toBe(2);
    const toolEvent=toolCompleted();
    expect(toolEvent?.context).toMatchObject({tool:'get_account_context',outcome:'success'});
    const correlated=sameTrace();
    expect(correlated).toHaveLength(2);
    expect(correlated.map(event=>event.context.event_type)).toEqual(['mcp.tool.completed','http.completed']);
    expect(result.structuredContent).toMatchObject({
      account: { authenticated: true },
      selectedGym: { id: 'sample-gym', name: 'Synthetic gym' },
    });
    for(const mode of ['rejected','timeout','disabled']){
      receiverMode=mode;
      if(mode==='disabled')clientHeaders.set('x-fixture-telemetry-off','true');
      const started=performance.now();
      const comparison=await client.callTool({name:'get_account_context',arguments:{}});
      expect(comparison).toEqual(result);
      expect(performance.now()-started).toBeLessThan(1000);
      const leases=await (await worker.getD1Database('RECOVERY_DB')).prepare('SELECT COUNT(*) AS count FROM recovery_lease').first<{count:number}>();
      expect(leases?.count).toBe(0);
    }
    receiverMode='success';
    await new Promise(resolve=>setTimeout(resolve,2100));
    for (const secret of ['synthetic-cookie', 'synthetic-upstream-password', 'upstream@example.invalid'])
      expect(JSON.stringify(result)).not.toContain(secret);
    // The portal sign-in, then one per call.
    expect(upstream).toEqual(Array.from({length:5},()=>['POST https://login.aimharder.es/api/login','GET https://aimharder.es/api/whoami']).flat());
  } finally {
    await client.close();
  }
});

test('unapproved client IDs and registration cannot fetch attacker-controlled metadata', async () => {
  const before = upstream.length;
  const discovery = await worker.dispatchFetch(
    'http://localhost:8787/.well-known/oauth-authorization-server/api/auth'
  );
  const metadata = (await discovery.json()) as Record<string, unknown>;
  // Apps register themselves (ADR 2026-12-28), but nothing they send is fetched.
  expect(metadata.registration_endpoint).toBe('http://localhost:8787/api/auth/oauth2/register');
  expect(metadata.client_id_metadata_document_supported).not.toBe(true);
  const register = (body: unknown) => worker.dispatchFetch('http://localhost:8787/api/auth/oauth2/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  expect((await register({ redirect_uris: ['http://169.254.169.254/callback'], client_uri: 'http://169.254.169.254/metadata' })).status).toBe(400);
  const metadataUrls = {
    client_uri: 'http://169.254.169.254/metadata',
    logo_uri: 'http://169.254.169.254/logo.png',
    jwks_uri: 'http://169.254.169.254/jwks.json',
    sector_identifier_uri: 'http://169.254.169.254/sector.json',
  };
  const registered = await register({ redirect_uris: ['https://attacker.invalid/callback'], client_name: 'Synthetic app', ...metadataUrls });
  expect(registered.status).toBe(201);
  expect(JSON.stringify(await registered.json())).not.toContain('169.254.169.254');
  const query = new URLSearchParams({
    client_id: 'https://attacker.invalid/client.json',
    response_type: 'code',
    redirect_uri: 'https://attacker.invalid/callback',
  });
  const authorization = await worker.dispatchFetch(
    `http://localhost:8787/api/auth/oauth2/authorize?${query}`,
    { redirect: 'manual' }
  );
  // The provider refuses the unknown client; the portal tells the person this app can't connect.
  expect(await authorization.json()).toEqual({ redirect: true, url: 'http://localhost:8787/consent/unavailable' });
  const invalidBearer = await worker.dispatchFetch('http://localhost:8787/mcp', {
    method: 'POST',
    headers: { authorization: 'Bearer synthetic-invalid-token' },
  });
  expect(invalidBearer.status).toBe(401);
  expect(upstream).toHaveLength(before);
});

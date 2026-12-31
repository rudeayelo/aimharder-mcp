// The operator's offline registration (scripts/prepare-mcp-client.ts) against
// the shared clients of src/ai-app-clients.ts: the SQL generated for the harness's own
// origin, applied to its real account store, registers exactly the client ID,
// callback and scopes named there, carries a real consent, code exchange and
// refresh, and applying it twice fails without changing anything.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { SyntheticAimHarder, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { App, allowApp, chatgpt as sharedChatgpt, hermes as sharedHermes, workerFetch } from './ai-apps-fixture.js';

const deployment = 'https://portal.example.invalid';
let portal: Portal;
let cookie = '';
let parent = '';
beforeAll(async () => {
  // The harness serves an HTTPS origin, as the script requires, and the SQL is generated for it.
  const upstream = new SyntheticAimHarder();
  upstream.accounts.set('ana.synthetic@example.invalid', { id: 5101, password: 'synthetic-aimharder-password', gyms: [{ role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 }] });
  portal = await startPortal(upstream, 'prepare-client-worker', deployment);
  await portal.link('portal-fixture', 'ana.synthetic@example.invalid');
  cookie = await portal.signIn('ana.synthetic@example.invalid');
  parent = await mkdtemp(join(tmpdir(), 'prepare-client-'));
}, 60_000);
afterAll(async () => { await portal?.dispose(); if (parent) await rm(parent, { recursive: true, force: true }); });

const prepare = (kind: string, out: string) => promisify(execFile)(process.execPath, ['scripts/prepare-mcp-client.ts'],
  { env: { PATH: process.env.PATH, MCP_CLIENT_KIND: kind, BASE_URL: deployment, MCP_CLIENT_OUTPUT_DIR: out } });

type Registered = { clientId: string; userId: string | null; redirectUris: string; scopes: string; tokenEndpointAuthMethod: string; requirePKCE: number; skipConsent: number; resourceId: string };
async function registered(clientId: string): Promise<Registered | null> {
  return (await portal.worker.getD1Database('AUTH_DB')).prepare(`SELECT c.clientId,c.userId,c.redirectUris,c.scopes,c.tokenEndpointAuthMethod,c.requirePKCE,c.skipConsent,r.resourceId
    FROM oauthClient c JOIN oauthClientResource r ON r.clientId=c.clientId WHERE c.clientId=?`).bind(clientId).first<Registered>();
}
async function snapshot() {
  const database = await portal.worker.getD1Database('AUTH_DB');
  return Promise.all(['oauthClient', 'oauthResource', 'oauthClientResource'].map(async table => (await database.prepare(`SELECT * FROM ${table} ORDER BY id`).all()).results));
}

test('the generated registration is exactly the shared client, and applying it twice fails without changing anything', async () => {
  const database = await portal.worker.getD1Database('AUTH_DB');
  const sql: Record<string, string> = {};
  for (const kind of ['chatgpt', 'hermes']) {
    await prepare(kind, join(parent, kind));
    sql[kind] = await readFile(join(parent, kind, 'mcp-client.sql'), 'utf8');
    await database.exec(sql[kind]!.replaceAll('\n', ' '));
  }

  // No owner: deleting a person's account cascades from oauthClient.userId and must never remove a client others use.
  const chatgpt = await registered(sharedChatgpt.id);
  expect(chatgpt).toMatchObject({ userId: null, redirectUris: JSON.stringify(['https://chatgpt.com/connector_platform_oauth_redirect']), tokenEndpointAuthMethod: 'none', requirePKCE: 1, skipConsent: 0, resourceId: `${deployment}/mcp` });
  expect((JSON.parse(chatgpt!.scopes) as string[]).join(' ')).toBe('openid profile offline_access mcp:access');
  const hermes = await registered(sharedHermes.id);
  expect(hermes).toMatchObject({ userId: null, redirectUris: JSON.stringify(['http://127.0.0.1:8765/callback']), tokenEndpointAuthMethod: 'none', requirePKCE: 1, skipConsent: 0, resourceId: `${deployment}/mcp` });
  expect(hermes!.scopes).toBe(chatgpt!.scopes);

  // The registered rows carry a real authorization: consent, code exchange with PKCE, a tool call and a refresh.
  const fetch = workerFetch(portal);
  const app = new App(hermes!.clientId, JSON.parse(hermes!.redirectUris)[0] as string);
  await allowApp(portal, app, cookie);
  const client = new Client({ name: 'synthetic-hermes', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${deployment}/mcp`), { authProvider: app, fetch }));
  try { expect((await client.callTool({ name: 'get_account_context', arguments: {} })).structuredContent).toMatchObject({ selectedGym: { name: 'North Training' } }); } finally { await client.close(); }
  const refreshed = await fetch(`${deployment}/api/auth/oauth2/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: app.id, refresh_token: app.savedTokens!.refresh_token!, resource: `${deployment}/mcp` }) });
  expect(refreshed.status).toBe(200);
  expect(await refreshed.json()).toHaveProperty('access_token');

  // Applying either a second time is refused and leaves every row as it was.
  const before = await snapshot();
  for (const kind of ['chatgpt', 'hermes']) await expect(database.exec(sql[kind]!.replaceAll('\n', ' ')), kind).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
  // A second preparation never overwrites an earlier one.
  await expect(prepare('hermes', join(parent, 'hermes'))).rejects.toThrow();
  expect(await readFile(join(parent, 'hermes', 'mcp-client.sql'), 'utf8')).toBe(sql.hermes);
});

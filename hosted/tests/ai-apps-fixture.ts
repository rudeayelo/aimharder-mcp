// The two pilot AI apps as the operator registers them, and an app's side of
// an authorization through the real MCP SDK, for tests at the Worker boundary.
import { expect } from 'vitest';
import { auth as authorizeSdk, StreamableHTTPClientTransport, type OAuthClientProvider, type OAuthDiscoveryState, type StoredOAuthTokens } from '@modelcontextprotocol/client';
import { origin, type Portal } from './aimharder-portal-fixture.js';

export const scope = 'openid profile offline_access mcp:access';
// Registered as the operator registration would: one exact callback each.
export const chatgpt = { id: 'synthetic-chatgpt', name: 'ChatGPT', callback: 'https://chatgpt.com/connector_platform_oauth_redirect' };
export const hermes = { id: 'synthetic-hermes', name: 'Hermes', callback: 'http://127.0.0.1:8765/callback' };

export class App implements OAuthClientProvider {
  readonly clientMetadata;
  constructor(readonly id: string, readonly redirectUrl: string) {
    this.clientMetadata = { redirect_uris: [redirectUrl], token_endpoint_auth_method: 'none' as const, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope };
  }
  readonly expectedState = crypto.randomUUID();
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

/** The Worker as the app and the portal reach it, never following a redirect. */
export const workerFetch = (portal: Portal) => ((input: RequestInfo | URL, init?: RequestInit) =>
  portal.worker.dispatchFetch(input as never, { redirect: 'manual', ...init } as never)) as unknown as typeof globalThis.fetch;

export async function registerApps(portal: Portal) {
  const database = await portal.worker.getD1Database('AUTH_DB');
  for (const client of [chatgpt, hermes]) await database.batch([
    database.prepare(`INSERT INTO oauthClient (id,clientId,name,redirectUris,tokenEndpointAuthMethod,applicationType,grantTypes,responseTypes,requirePKCE,scopes,skipConsent)
      VALUES (?,?,?,?,'none',?,'["authorization_code","refresh_token"]','["code"]',1,'["openid","profile","offline_access","mcp:access"]',0)`).bind(client.id, client.id, client.name, JSON.stringify([client.callback]), client === hermes ? 'native' : 'web'),
    database.prepare('INSERT INTO oauthClientResource (id,clientId,resourceId) VALUES (?,?,?)').bind(`${client.id}-resource`, client.id, `${origin}/mcp`),
  ]);
}

/** Starts an authorization from the app and returns the consent page's address the provider signed. */
export async function startAuthorization(portal: Portal, app: App, session: string): Promise<URL> {
  const fetch = workerFetch(portal);
  expect(await authorizeSdk(app, { serverUrl: origin + '/mcp', scope, fetchFn: fetch, forceReauthorization: true })).toBe('REDIRECT');
  const response = await fetch(app.authorizationUrl!, { headers: { cookie: session, accept: 'application/json' } });
  const target = new URL((await response.json() as { url: string }).url, origin);
  expect(target.pathname).toBe('/consent');
  return target;
}

/** Allows the app in the portal and finishes its authorization as the app does with the callback. */
export async function allowApp(portal: Portal, app: App, session: string) {
  const fetch = workerFetch(portal);
  const consent = await startAuthorization(portal, app, session);
  const decided = await fetch(origin + '/portal/oauth/consent', { method: 'POST', headers: { origin, cookie: session, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ oauth_query: consent.search.slice(1), accept: 'true' }).toString() });
  expect(decided.status).toBe(303);
  await new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: app, fetch }).finishAuth(new URL(decided.headers.get('location')!).searchParams);
}

// The two pilot AI apps as the operator registers them, and an app's side of
// an authorization through the real MCP SDK, for tests at the Worker boundary.
import { expect } from 'vitest';
import { auth as authorizeSdk, StreamableHTTPClientTransport, type OAuthClientProvider, type OAuthDiscoveryState, type StoredOAuthTokens } from '@modelcontextprotocol/client';
import type { Portal } from './aimharder-portal-fixture.js';
import { aiAppClients } from '../src/ai-app-clients.js';

export const scope = 'openid profile offline_access mcp:access';
// The one client each app shares, as the guides show it and the operator registers it: one exact callback each.
export const chatgpt = { id: aiAppClients.chatgpt.clientId, name: aiAppClients.chatgpt.name, callback: aiAppClients.chatgpt.callback };
export const hermes = { id: aiAppClients.hermes.clientId, name: aiAppClients.hermes.name, callback: aiAppClients.hermes.callback };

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
    database.prepare('INSERT INTO oauthClientResource (id,clientId,resourceId) VALUES (?,?,?)').bind(`${client.id}-resource`, client.id, `${portal.origin}/mcp`),
  ]);
}

/** Starts an authorization from the app and returns the consent page's address the provider signed. */
export async function startAuthorization(portal: Portal, app: App, session: string): Promise<URL> {
  const fetch = workerFetch(portal);
  expect(await authorizeSdk(app, { serverUrl: portal.origin + '/mcp', scope, fetchFn: fetch, forceReauthorization: true })).toBe('REDIRECT');
  const response = await fetch(app.authorizationUrl!, { headers: { cookie: session, accept: 'application/json' } });
  const target = new URL((await response.json() as { url: string }).url, portal.origin);
  expect(target.pathname).toBe('/consent');
  return target;
}

const unescape = (value: string) => value.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');

/**
 * Presses Allow or Deny in the consent page's own form, as a browser does: its
 * action, its hidden fields and the pressed button's name and value, read from the HTML.
 */
export function pressInConsent(portal: Portal, html: string, label: 'Allow' | 'Deny', session: string): Promise<Response> {
  const form = /<form[^>]*method="post"[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/.exec(html);
  expect(form, 'consent form').not.toBeNull();
  const [, action, inner] = form!;
  const fields = new URLSearchParams();
  for (const [, name, value] of inner!.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)) fields.append(unescape(name!), unescape(value!));
  const button = [...inner!.matchAll(/<button[^>]*name="([^"]+)"[^>]*value="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)].find(([, , , text]) => text!.replace(/<[^>]+>/g, '').trim() === label);
  expect(button, `${label} button`).toBeDefined();
  fields.append(button![1]!, button![2]!);
  return workerFetch(portal)(portal.origin + unescape(action!), { method: 'POST', headers: { origin: portal.origin, cookie: session, 'content-type': 'application/x-www-form-urlencoded' }, body: fields.toString() });
}

/** The consent page the provider sent the app to, as the signed-in person sees it. */
export async function consentPage(portal: Portal, consent: URL, session: string): Promise<string> {
  const screen = await workerFetch(portal)(consent, { headers: { cookie: session } });
  expect(screen.status).toBe(200);
  return screen.text();
}

/** Allows the app in the portal and finishes its authorization as the app does with the callback. `observe` sees the consent's answer. */
export async function allowApp(portal: Portal, app: App, session: string, observe?: (decided: Response) => void) {
  const fetch = workerFetch(portal);
  const consent = await startAuthorization(portal, app, session);
  const decided = await pressInConsent(portal, await consentPage(portal, consent, session), 'Allow', session);
  expect(decided.status).toBe(303);
  observe?.(decided);
  await new StreamableHTTPClientTransport(new URL(portal.origin + '/mcp'), { authProvider: app, fetch }).finishAuth(new URL(decided.headers.get('location')!).searchParams);
}

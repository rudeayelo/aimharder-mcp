/**
 * AI apps (MCP client connections): the list and its revoke confirmation
 * (E13, F1), choosing an app and its guide in Settings (D5, D6), consent
 * (D10) and the two ways an authorization request ends without it: the app
 * is not set up for this service (D11) or the request expired (D12).
 *
 * D11 and D12 come from what the authorization server answers: the client
 * errors of its authorize endpoint, and the expiry of its signed request. A
 * callback leaves this portal only when it is registered for that client in
 * one of the shapes `appOfCallback` accepts; any other is never followed or
 * shown.
 */
import type { createAuth, HostedEnvironment } from './auth.js';
import { participant } from './admission.js';
import { revokeClient } from './oauth-grants.js';
import { brand } from './brand.js';
import { aiAppList, aiAppNames, appOfCallback, chooseAppContent, guideContent, guideDescription, type AiApp } from './ai-apps.js';
import { aiApps } from './messages/ai-apps.js';
import { common } from './messages/common.js';
import { escape, hiddenFields } from './ui/html.js';
import { actionRow, button, mark, pageTitle, settingsGroup, textRows } from './ui/components.js';
import { page, readBy, somethingWentWrong } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';
import { portalDate } from './ui/i18n.js';
import { consentSignIn } from './portal.js';

/** The pages that answer without a session: an authorization request can end before sign-in. */
const unavailablePath = '/consent/unavailable';
const expiredPath = '/consent/expired';
/** The authorize endpoint's answers that mean the app is not set up for this service. */
const clientErrors = new Set(['invalid_client', 'client_disabled', 'unauthorized_client', 'invalid_redirect']);
const guidePath = (app: AiApp) => `/connect-clients/${app}`;
const guidePaths: Record<string, AiApp> = Object.fromEntries(aiAppList.map(app => [guidePath(app), app]));

const seeOther = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

type Client = { name: string; redirectUris: string };
/** The registered callbacks of a client, or none when it is unknown or disabled. */
async function registeredCallbacks(env: HostedEnvironment, clientId: string): Promise<{ name: string; callbacks: string[] } | null> {
  const client = await env.AUTH_DB.prepare('SELECT name,redirectUris FROM oauthClient WHERE clientId=? AND COALESCE(disabled,0)=0').bind(clientId).first<Client>();
  const callbacks = client && callbacksOf(client.redirectUris);
  return client && callbacks ? { name: client.name, callbacks } : null;
}

/** A client's stored `redirectUris`, or null when they cannot be read. */
function callbacksOf(redirectUris: string): string[] | null {
  let callbacks: unknown;
  try { callbacks = JSON.parse(redirectUris); } catch { return null; }
  return Array.isArray(callbacks) ? callbacks.filter((uri): uri is string => typeof uri === 'string') : null;
}

/** The app a callback belongs to, when it is registered for this client and has a supported shape. */
function registeredApp(callbacks: string[], callback: string): AiApp | null {
  return callbacks.includes(callback) ? appOfCallback(callback) : null;
}

/** The provider's error page for a client it does not accept (`/api/auth/error?error=invalid_client`), as a URL. */
function isClientRejection(env: HostedEnvironment, location: string | null | undefined): boolean {
  if (!location) return false;
  let url: URL;
  try { url = new URL(location, env.BASE_URL); } catch { return false; }
  return url.origin === new URL(env.BASE_URL).origin && url.pathname === '/api/auth/error' && clientErrors.has(url.searchParams.get('error') ?? '');
}

/** The signed request's expiry has passed (the provider checks the signature on the decision itself). */
function expired(query: URLSearchParams): boolean {
  const seconds = Number(query.get('exp'));
  return Number.isFinite(seconds) && seconds * 1000 < Date.now();
}

/** The app a registered client belongs to, from its callbacks; null when they are not all one supported app. */
function appOfClient(redirectUris: string): AiApp | null {
  const callbacks = callbacksOf(redirectUris);
  if (!callbacks?.length) return null;
  const apps = new Set(callbacks.map(appOfCallback));
  return apps.size === 1 ? [...apps][0]! : null;
}

type Authorized = { clientId: string; name: string; redirectUris: string; authorizedAt: unknown };
/** This participant's authorized AI apps: a current, unrevoked grant and consent for an enabled client. */
async function authorizedApps(env: HostedEnvironment, userId: string): Promise<Authorized[]> {
  const rows = await env.AUTH_DB.prepare(`SELECT c.clientId,c.name,c.redirectUris,MAX(o.updatedAt) AS authorizedAt FROM oauthConsent o
    JOIN oauthClient c ON c.clientId=o.clientId
    JOIN portal_mcp_grant g ON g.userId=o.userId AND g.clientId=o.clientId
    WHERE o.userId=? AND COALESCE(c.disabled,0)=0 AND g.revokedAt IS NULL
    AND g.revocationGeneration=COALESCE((SELECT generation FROM portal_mcp_revocation r WHERE r.userId=g.userId AND r.clientId=g.clientId),0)
    GROUP BY c.clientId ORDER BY c.name,c.clientId`).bind(userId).all<Authorized>();
  return rows.results;
}

/**
 * The celebration cookie: left by the consent response when a person
 * authorizes their first app, read and cleared by the Settings index. It
 * says only «show it» and lives a short time; the app's name comes from the
 * person's own authorizations, so a forged cookie shows at most this layer.
 */
const celebrationCookie = 'portal_celebration';
const celebrationSeconds = 30 * 60;
export function celebrationCookieHeader(request: Request, show: boolean): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${celebrationCookie}=${show ? '1' : ''}; Path=/; Max-Age=${show ? celebrationSeconds : 0}; SameSite=Lax; HttpOnly${secure}`;
}
export const celebrating = (request: Request) => (request.headers.get('cookie') ?? '').split(';').some(part => part.trim() === `${celebrationCookie}=1`);

/** The name of the app this participant authorized last, among the ones still authorized: the celebration names it. */
export async function latestAuthorizedApp(env: HostedEnvironment, userId: string): Promise<string | null> {
  const apps = await authorizedApps(env, userId);
  const latest = apps.reduce<Authorized | null>((found, app) => !found || (dateOf(app.authorizedAt)?.getTime() ?? 0) > (dateOf(found.authorizedAt)?.getTime() ?? 0) ? app : found, null);
  return latest?.name.trim() || null;
}

function dateOf(value: unknown): Date | null {
  const date = typeof value === 'number' ? new Date(value) : typeof value === 'string' ? new Date(/^\d+$/.test(value) ? Number(value) : value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

const revokePath = (clientId: string) => `/connections/revoke?${new URLSearchParams({ client: clientId })}`;

/** E13: the authorized apps, each with Revoke, then the way to connect one more. */
function listBody(request: Request, apps: Authorized[]): string {
  const { locale } = preferencesOf(request);
  const t = aiApps(locale);
  const rows = apps.map(app => {
    const kind = appOfClient(app.redirectUris);
    const date = dateOf(app.authorizedAt);
    return actionRow({ title: app.name, line: date ? t.authorizedOn(portalDate(locale, date)) : undefined, leadingHtml: kind ? mark(kind) : undefined,
      actionHtml: button({ label: t.revoke, tone: 'secondary', compact: true, href: revokePath(app.clientId), ariaLabel: t.revokeApp(app.name) }) });
  }).join('');
  const list = apps.length ? settingsGroup({ title: t.authorized, content: rows }) : `<p class="text-secondary">${escape(t.noApps)}</p>`;
  return `${list}<div class="cluster cluster--end">${button({ label: apps.length ? t.connectAnotherApp : t.connectApp, href: '/connect-clients', leadingIcon: 'plus' })}</div>`;
}

/** D11: the app is not set up for this service. */
function unavailablePage(request: Request): Response {
  const t = aiApps(preferencesOf(request).locale);
  // Two paragraphs under the title, 8 px below it as the frame sets them: the shell's `description` holds one line of text.
  return page(request, { title: t.cantConnectTitle, heading: false,
    body: `<div class="page-head">${pageTitle(t.cantConnectTitle)}<div class="prose text-secondary"><p>${escape(t.cantConnectBody)}</p><p>${escape(t.writeTo)} <a href="mailto:${escape(brand.supportEmail)}">${escape(brand.supportEmail)}</a></p></div></div>` });
}

/** D12: the authorization request expired before a decision. */
function expiredPage(request: Request): Response {
  const t = aiApps(preferencesOf(request).locale);
  return page(request, { title: t.expiredTitle, description: t.expiredBody, body: '' });
}

/** D10: what the app asks for, in words. Only what the request's scopes ask for is listed. */
function consentPage(request: Request, url: URL, client: { name: string; app: AiApp; callback: URL }): Response {
  const t = aiApps(preferencesOf(request).locale);
  const scopes = new Set((url.searchParams.get('scope') ?? '').split(' '));
  const abilities = scopes.has('mcp:access') ? [t.seeData, t.actForYou] : [];
  const decision = `<form class="stack stack--tight" method="post" action="/portal/oauth/consent">${hiddenFields({ oauth_query: url.search.slice(1) })}${button({ label: t.allow, name: 'accept', value: 'true', block: true })}${button({ label: t.deny, name: 'accept', value: 'false', tone: 'secondary', block: true })}</form>`;
  return page(request, {
    title: t.allowQuestion(client.name), heading: false,
    // The form may lead only to this client's registered callback, after this portal.
    mcpCallback: `${client.callback.origin}${client.callback.pathname}`,
    body: `<div class="stack stack--tight">${mark(client.app, { large: true })}${pageTitle(t.allowQuestion(client.name))}</div>${abilities.length ? settingsGroup({ title: t.appCan(client.name), content: textRows(abilities), plain: true }) : ''}<p class="text-secondary">${escape(t.neverSeesPassword)}</p>${decision}`,
  });
}

export async function handleConnections(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  // The authorize endpoint answers a client it does not accept with its own error page; the portal says D11 instead.
  if (path === '/api/auth/oauth2/authorize' && request.method === 'GET') {
    const response = await auth.handler(request);
    if (isClientRejection(env, response.headers.get('location'))) return seeOther(unavailablePath);
    if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
      const answer = await response.clone().json().catch(() => null) as { url?: string } | null;
      if (isClientRejection(env, answer?.url)) return Response.json({ redirect: true, url: new URL(unavailablePath, env.BASE_URL).href }, { headers: { 'cache-control': 'no-store' } });
    }
    return response;
  }
  if (request.method === 'GET' && path === unavailablePath) return unavailablePage(request);
  if (request.method === 'GET' && path === expiredPath) return expiredPage(request);
  const revoke = /^\/(?:api\/)?portal\/connections\/([^/]+)\/revoke$/.exec(path);
  if (!revoke && !guidePaths[path] && !['/connect-clients', '/connections', '/connections/revoke', '/api/portal/connections', '/consent', '/portal/oauth/consent'].includes(path)) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session && path === '/portal/oauth/consent' && request.method === 'POST') {
    // A decision after the session ended: sign in again with the app's signed request, which leads back to consent.
    return consentSignIn(String((await request.formData()).get('oauth_query') ?? ''));
  }
  if (!session) return Response.json({ error: 'Sign in to the portal.' }, { status: 401 });
  const actor = await participant(env, session.user.id);
  if (!actor) return Response.json({ error: 'Portal access is unavailable.' }, { status: 403 });
  readBy(request, actor);
  const locale = preferencesOf(request).locale;
  const t = aiApps(locale);
  const serverUrl = new URL('/mcp', env.BASE_URL).href;

  if (request.method === 'GET' && path === '/connect-clients') return page(request, {
    title: t.chooseApp, layout: 'settings', tab: 'ai-apps', back: { href: '/connections', place: common(locale).aiApps },
    body: chooseAppContent(locale, { guideHref: guidePath }),
  });
  const guide = guidePaths[path];
  if (request.method === 'GET' && guide) return page(request, {
    title: t.guideTitle(aiAppNames[guide]), description: guideDescription(locale, guide), layout: 'settings', tab: 'ai-apps', back: { href: '/connections', place: common(locale).aiApps }, scripts: ['copy.js'],
    body: guideContent(locale, guide, { serverUrl, chooseHref: '/connect-clients' }),
  });

  if (revoke && request.method === 'POST') {
    if (request.headers.get('origin') !== new URL(env.BASE_URL).origin) return new Response(null, { status: 403 });
    let clientId: string;
    try { clientId = decodeURIComponent(revoke[1]!); } catch { return new Response(null, { status: 400 }); }
    if (clientId.length > 256) return new Response(null, { status: 400 });
    // Idempotent and scoped to this participant: an app already revoked, or never theirs, ends in the same list.
    await revokeClient(env, session.user.id, clientId);
    return path.startsWith('/api/') ? new Response(null, { status: 204 }) : seeOther('/connections');
  }

  if (path === '/consent' && request.method === 'GET') {
    const redirectUri = url.searchParams.get('redirect_uri') ?? '';
    const client = await registeredCallbacks(env, url.searchParams.get('client_id') ?? '');
    const app = client && registeredApp(client.callbacks, redirectUri);
    if (!client || !app) return seeOther(unavailablePath);
    if (expired(url.searchParams)) return seeOther(expiredPath);
    return consentPage(request, url, { name: client.name, app, callback: new URL(redirectUri) });
  }

  if (path === '/portal/oauth/consent' && request.method === 'POST') {
    if (request.headers.get('origin') !== new URL(env.BASE_URL).origin) return new Response(null, { status: 403 });
    const form = await request.formData();
    // Allow and Deny post the signed request exactly as the provider issued it.
    const oauthQuery = String(form.get('oauth_query') ?? '');
    const query = new URLSearchParams(oauthQuery);
    const response = await auth.handler(new Request(`${env.BASE_URL}/api/auth/oauth2/consent`, { method: 'POST',
      headers: { cookie: request.headers.get('cookie') ?? '', origin: new URL(env.BASE_URL).origin, 'content-type': 'application/json' },
      body: JSON.stringify({ accept: form.get('accept') === 'true', oauth_query: oauthQuery }) }));
    const answer = await response.json().catch(() => null) as { url?: unknown; error?: unknown; code?: unknown } | null;
    if (!response.ok) {
      // The provider refuses an expired request as an invalid signature; only an expiry that has passed is called one.
      if ((answer?.error === 'invalid_signature' || answer?.code === 'INVALID_SIGNATURE') && expired(query)) return seeOther(expiredPath);
      return somethingWentWrong(request, 'access', response.status);
    }
    const target = typeof answer?.url === 'string' ? answer.url : '';
    if (isClientRejection(env, target)) return seeOther(unavailablePath);
    let callback: URL | undefined;
    try { callback = new URL(target, env.BASE_URL); } catch { /* not a URL */ }
    // An answer within the portal (signing in again, for one) is the provider's next step: follow it here.
    if (callback?.origin === new URL(env.BASE_URL).origin) return seeOther(callback.pathname + callback.search);
    // Leave the portal only for a callback registered for this client, without its query.
    const client = await registeredCallbacks(env, query.get('client_id') ?? '');
    if (!callback || !client || !registeredApp(client.callbacks, `${callback.origin}${callback.pathname}`)) return seeOther(unavailablePath);
    const leave = seeOther(callback.href);
    // The first app this person allows: Settings celebrates it once (D15). The grant
    // ledger keeps a row for every app ever authorized, revoked ones included.
    if (form.get('accept') === 'true' && callback.searchParams.has('code')
      && !await env.AUTH_DB.prepare('SELECT 1 FROM portal_mcp_grant WHERE userId=? LIMIT 1').bind(session.user.id).first())
      leave.headers.append('set-cookie', celebrationCookieHeader(request, true));
    return leave;
  }

  if (request.method !== 'GET' || !['/api/portal/connections', '/connections', '/connections/revoke'].includes(path)) return new Response(null, { status: 405 });
  const apps = await authorizedApps(env, session.user.id);
  if (path === '/api/portal/connections') return Response.json({ connections: apps.map(app => ({ clientId: app.clientId, name: app.name })) }, { headers: { 'cache-control': 'no-store' } });
  if (path === '/connections/revoke') {
    // F1 over the list. Only an app this participant has authorized now is named; any other ends in the list.
    const target = apps.find(app => app.clientId === url.searchParams.get('client'));
    if (!target) return seeOther('/connections');
    return page(request, { title: t.revokeQuestion(target.name), layout: 'settings', tab: 'ai-apps', body: listBody(request, apps),
      layer: { kind: 'confirmation', title: t.revokeQuestion(target.name), body: t.revokeBody(target.name),
        confirm: { label: t.revoke, action: `/portal/connections/${encodeURIComponent(target.clientId)}/revoke` }, cancel: { label: t.cancel, href: '/connections' } } });
  }
  return page(request, { title: common(locale).aiApps, layout: 'settings', tab: 'ai-apps', body: listBody(request, apps) });
}

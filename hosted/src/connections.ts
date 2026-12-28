/**
 * AI apps (MCP client connections): the list and its revoke confirmation
 * (E13, F1), «Connect an app» and the app guides in Settings (D5, D6),
 * consent (D10) and the two ways an authorization request ends without it:
 * this service does not know the app or its callback (D11) or the request
 * expired (D12).
 *
 * D11 and D12 come from what the authorization server answers: the client
 * errors of its authorize endpoint, and the expiry of its signed request. A
 * callback leaves this portal only when it is registered for that client
 * (`callbackRegistered`) and `presentation` can name it; any other is never
 * followed or shown. The callback of the request, never the app's name,
 * decides how consent names it, and Settings names it the same way from the
 * callback its grant returned to.
 */
import { providerPages, type createAuth, type HostedEnvironment } from './auth.js';
import { participant } from './admission.js';
import { revokeClient } from './oauth-grants.js';
import { brand } from './brand.js';
import { aiAppList, aiAppNames, appOfCallback, breakableHost, connectContent, guideContent, guideDescription, presentation, presentedMark, presentedName, type Presentation } from './ai-apps.js';
import { callbackRegistered } from './client-registration.js';
import type { AiApp } from './ai-app-clients.js';
import { aiApps } from './messages/ai-apps.js';
import { common } from './messages/common.js';
import { escape, hiddenFields } from './ui/html.js';
import { actionRow, button, mark, message, pageTitle, settingsGroup, textRows } from './ui/components.js';
import type { Locale } from './ui/i18n.js';
import { page, readBy, somethingWentWrong } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';
import { portalDate } from './ui/i18n.js';
import { consentSignIn } from './portal.js';
import { celebrationCookieHeader } from './celebration-cookie.js';

/** The pages that answer without a session: an authorization request can end before sign-in. */
const unavailablePath = '/consent/unavailable';
const expiredPath = '/consent/expired';
/** The authorize endpoint's answers that mean the app is not set up for this service. */
const clientErrors = new Set(['invalid_client', 'client_disabled', 'unauthorized_client', 'invalid_redirect']);
const guidePath = (app: AiApp) => `/connect-clients/${app}`;
const guidePaths: Record<string, AiApp> = Object.fromEntries(aiAppList.map(app => [guidePath(app), app]));

const seeOther = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

type Client = { name: string | null; redirectUris: string };
/** The registered callbacks of a client, or none when it is unknown or disabled. */
async function registeredCallbacks(env: HostedEnvironment, clientId: string): Promise<{ clientId: string; name: string | null; callbacks: string[] } | null> {
  const client = await env.AUTH_DB.prepare('SELECT name,redirectUris FROM oauthClient WHERE clientId=? AND COALESCE(disabled,0)=0').bind(clientId).first<Client>();
  const callbacks = client && callbacksOf(client.redirectUris);
  return client && callbacks ? { clientId, name: client.name, callbacks } : null;
}

/** A client's stored `redirectUris`, or null when they cannot be read. */
function callbacksOf(redirectUris: string): string[] | null {
  let callbacks: unknown;
  try { callbacks = JSON.parse(redirectUris); } catch { return null; }
  return Array.isArray(callbacks) ? callbacks.filter((uri): uri is string => typeof uri === 'string') : null;
}

/** How this request's callback names the client, when it is registered for it and the portal may show it. */
function registeredPresentation(client: { clientId: string; name: string | null; callbacks: string[] }, callback: string): Presentation | null {
  return callbackRegistered(client.callbacks, callback) ? presentation(client, callback) : null;
}

/**
 * The CSP source that lets the consent form lead to this callback: an HTTP(S)
 * callback by its address without the query, the IPv6 loopback by its port and
 * path, a private scheme by its scheme (the narrowest sources Chromium matches). `;` and `,` would end the
 * source, so they are percent-encoded (CSP compares paths decoded).
 */
function formActionSource(callback: URL): string {
  const path = callback.pathname.replaceAll(';', '%3B').replaceAll(',', '%2C');
  // CSP has no IPv6 host: Chromium drops `http://[::1]:…` and blocks Allow, so the host is a wildcard on that port and path.
  // Only for the loopback: registration refuses any other IPv6 callback, and one from before is named as written, which blocks Allow.
  if (callback.hostname === '[::1]') return `${callback.protocol}//*${callback.port ? `:${callback.port}` : ''}${path}`;
  if (callback.protocol === 'http:' || callback.protocol === 'https:') return `${callback.origin}${path}`;
  // Chromium reads no host in a private scheme (`raycast://oauth/callback`): a source with one never matched.
  return callback.protocol;
}

/** The portal pages the provider may answer a decision with, which the portal follows itself: signing in again, the consent page, its error page. */
const providerSteps = new Set<string>([providerPages.login, providerPages.consent, '/api/auth/error']);

/** The path and query of the provider's next step within the portal, or null when the answer is anything else (a callback). */
function providerStep(env: HostedEnvironment, target: string): string | null {
  let url: URL;
  try { url = new URL(target, env.BASE_URL); } catch { return null; }
  return url.origin === new URL(env.BASE_URL).origin && providerSteps.has(url.pathname) ? url.pathname + url.search : null;
}

/**
 * Whether `target` is what the provider makes of this request's callback, as
 * written: Allow sets `code`, `state` and `iss` on it (URL.searchParams, which
 * reserializes its query), Deny appends `error`, `error_description`, `state`
 * and `iss` to its query as written. Nothing else may differ.
 */
function returnsToCallback(redirectUri: string, target: string): boolean {
  let answer: URL;
  let made: URL;
  try { answer = new URL(target); made = new URL(redirectUri); } catch { return false; }
  const returned = (keys: string[]) => keys.flatMap(key => { const value = answer.searchParams.get(key); return value === null ? [] : [[key, value] as [string, string]]; });
  if (answer.searchParams.has('code')) for (const [key, value] of returned(['code', 'state', 'iss'])) made.searchParams.set(key, value);
  else {
    const added = new URLSearchParams(returned(['error', 'error_description', 'state', 'iss'])).toString();
    if (!added) return false;
    made.search = made.search ? `${made.search}${made.search.endsWith('&') ? '' : '&'}${added}` : added;
  }
  return made.href === target;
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

/** The app an operator-registered client belongs to, from its callbacks; null when they are not all one supported app. */
function appOfClient(redirectUris: string): AiApp | null {
  const callbacks = callbacksOf(redirectUris);
  if (!callbacks?.length) return null;
  const apps = new Set(callbacks.map(appOfCallback));
  return apps.size === 1 ? [...apps][0]! : null;
}

type AuthorizedRow = { clientId: string; name: string | null; redirectUris: string; callback: string | null; authorizedAt: unknown };
type Authorized = { clientId: string; shown: Presentation; authorizedAt: unknown };
/**
 * This participant's authorized AI apps: a current, unrevoked grant and consent
 * for an enabled client, each named as its consent page named it, from the
 * callback of its latest current grant. Grants from before that was kept are
 * operator clients, named as they always were.
 */
async function authorizedApps(env: HostedEnvironment, userId: string): Promise<Authorized[]> {
  const rows = await env.AUTH_DB.prepare(`SELECT c.clientId,c.name,c.redirectUris,MAX(o.updatedAt) AS authorizedAt,
    (SELECT l.callback FROM portal_mcp_grant l WHERE l.userId=o.userId AND l.clientId=c.clientId AND l.revokedAt IS NULL
      AND l.revocationGeneration=COALESCE((SELECT r.generation FROM portal_mcp_revocation r WHERE r.userId=l.userId AND r.clientId=l.clientId),0) ORDER BY l.rowid DESC LIMIT 1) AS callback
    FROM oauthConsent o
    JOIN oauthClient c ON c.clientId=o.clientId
    JOIN portal_mcp_grant g ON g.userId=o.userId AND g.clientId=o.clientId
    WHERE o.userId=? AND COALESCE(c.disabled,0)=0 AND g.revokedAt IS NULL
    AND g.revocationGeneration=COALESCE((SELECT generation FROM portal_mcp_revocation r WHERE r.userId=g.userId AND r.clientId=g.clientId),0)
    GROUP BY c.clientId ORDER BY c.name,c.clientId`).bind(userId).all<AuthorizedRow>();
  return rows.results.flatMap(row => {
    const app = row.callback === null ? appOfClient(row.redirectUris) : null;
    const shown: Presentation | null = row.callback !== null ? presentation(row, row.callback)
      : { kind: 'app', name: row.name?.trim() || (app ? aiAppNames[app] : row.clientId), mark: app };
    return shown ? [{ clientId: row.clientId, shown, authorizedAt: row.authorizedAt }] : [];
  });
}

/** The name of `clientId` when it is among this participant's current authorizations: the celebration names it as its consent page did. */
export async function authorizedAppName(env: HostedEnvironment, userId: string, clientId: string, locale: Locale): Promise<string | null> {
  const app = (await authorizedApps(env, userId)).find(found => found.clientId === clientId);
  return app ? presentedName(locale, app.shown) : null;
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
    const date = dateOf(app.authorizedAt);
    const name = presentedName(locale, app.shown);
    return actionRow({ title: name, line: date ? t.authorizedOn(portalDate(locale, date)) : undefined, leadingHtml: presentedMark(app.shown) || undefined,
      actionHtml: button({ label: t.revoke, tone: 'secondary', compact: true, href: revokePath(app.clientId), ariaLabel: t.revokeApp(name) }) });
  }).join('');
  const list = apps.length ? settingsGroup({ title: t.authorized, content: rows }) : `<p class="text-secondary">${escape(t.noApps)}</p>`;
  return `${list}<div class="cluster cluster--end">${button({ label: apps.length ? t.connectAnotherApp : t.connectApp, href: '/connect-clients', leadingIcon: 'plus' })}</div>`;
}

/** D11: the app is not set up for this service. */
function unavailablePage(request: Request): Response {
  const t = aiApps(preferencesOf(request).locale);
  // Two paragraphs under the title, 8 px below it as the frame sets them: the shell's `description` holds one line of text.
  return page(request, { title: t.cantConnectTitle, heading: false,
    body: `<div class="page-head">${pageTitle(t.cantConnectTitle)}<div class="prose text-secondary"><p>${escape(t.cantConnectBody(brand.name))}</p><p>${escape(t.writeTo)} <a href="mailto:${escape(brand.supportEmail)}">${escape(brand.supportEmail)}</a></p></div></div>` });
}

/** D12: the authorization request expired before a decision. */
function expiredPage(request: Request): Response {
  const t = aiApps(preferencesOf(request).locale);
  return page(request, { title: t.expiredTitle, description: t.expiredBody, body: '' });
}

/**
 * D10: what the app asks for, in words, under a title that names it as the
 * callback of this request decides. Only what the request's scopes ask for is
 * listed. An app on this device or an unknown domain gets its notice.
 */
function consentPage(request: Request, url: URL, shown: Presentation, callback: URL): Response {
  const { locale } = preferencesOf(request);
  const t = aiApps(locale);
  const scopes = new Set((url.searchParams.get('scope') ?? '').split(' '));
  const abilities = scopes.has('mcp:access') ? [t.seeData, t.actForYou] : [];
  const named = shown.kind === 'device' && !shown.name ? t.deviceApp : presentedName(locale, shown);
  const title = t.allowQuestion(named);
  const host = shown.kind === 'unknown' ? escape(breakableHost(shown.host)) : '';
  const notice = shown.kind === 'device' ? message({ tone: 'info', title: t.deviceTitle, body: t.deviceBody })
    : shown.kind === 'unknown' ? message({ tone: 'warning', title: t.unknownTitle, bodyHtml: `<p>${t.unknownBody(shown.name ? escape(shown.name) : null, host)}</p>` }) : '';
  const decision = `<form class="stack stack--tight" method="post" action="/portal/oauth/consent">${hiddenFields({ oauth_query: url.search.slice(1) })}${button({ label: t.allow, name: 'accept', value: 'true', block: true })}${button({ label: t.deny, name: 'accept', value: 'false', tone: 'secondary', block: true })}</form>`;
  return page(request, {
    // The document title without the break opportunities.
    title: t.allowQuestion(shown.kind === 'unknown' ? shown.host : named), heading: false,
    // The form may lead only to this request's callback, after this portal.
    mcpCallback: formActionSource(callback),
    body: `<div class="stack stack--tight">${presentedMark(shown, { large: true })}${pageTitle(title)}</div>${notice}${abilities.length ? settingsGroup({ title: shown.kind === 'app' ? t.appCan(shown.name) : t.itCan, content: textRows(abilities), plain: true }) : ''}<p class="text-secondary">${escape(t.neverSeesPassword)}</p>${decision}`,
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
    title: t.connectApp, layout: 'settings', tab: 'ai-apps', back: { href: '/connections', place: common(locale).aiApps }, scripts: ['copy.js'],
    body: connectContent(locale, { serverUrl, guideHref: guidePath }),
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
    const shown = client && registeredPresentation(client, redirectUri);
    if (!client || !shown) return seeOther(unavailablePath);
    if (expired(url.searchParams)) return seeOther(expiredPath);
    return consentPage(request, url, shown, new URL(redirectUri));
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
    // The app's registration was deleted while its page was open (the maintenance): D11, as for any app this service does not know.
    if (!response.ok && !await registeredCallbacks(env, query.get('client_id') ?? '')) return seeOther(unavailablePath);
    if (!response.ok) {
      // The provider refuses an expired request as an invalid signature; only an expiry that has passed is called one.
      if ((answer?.error === 'invalid_signature' || answer?.code === 'INVALID_SIGNATURE') && expired(query)) return seeOther(expiredPath);
      return somethingWentWrong(request, 'access', response.status);
    }
    const target = typeof answer?.url === 'string' ? answer.url : '';
    if (isClientRejection(env, target)) return seeOther(unavailablePath);
    // The provider's next step within the portal (signing in again, for one): only its own pages, followed here.
    const step = providerStep(env, target);
    if (step) return seeOther(step);
    // Anything else is a callback, even on this host: leave only for this request's registered callback, as the provider makes it, kept absolute.
    const client = await registeredCallbacks(env, query.get('client_id') ?? '');
    const redirectUri = query.get('redirect_uri') ?? '';
    if (!client || !registeredPresentation(client, redirectUri) || !returnsToCallback(redirectUri, target)) return seeOther(unavailablePath);
    const leave = seeOther(target);
    // The first app this person allows, with AimHarder connected: Settings celebrates it once (D15).
    // The grant ledger gets a row when an app first exchanges its code and keeps it when the app
    // is revoked, so no row means no app was ever authorized.
    const clientId = query.get('client_id') ?? '';
    if (form.get('accept') === 'true' && new URL(target).searchParams.has('code') && await env.AUTH_DB.prepare(`SELECT
        NOT EXISTS (SELECT 1 FROM portal_mcp_grant WHERE userId=?1) AND EXISTS (SELECT 1 FROM portal_aimharder_connection WHERE userId=?1) AS first`)
      .bind(session.user.id).first<number>('first'))
      leave.headers.append('set-cookie', celebrationCookieHeader(request, clientId));
    return leave;
  }

  if (request.method !== 'GET' || !['/api/portal/connections', '/connections', '/connections/revoke'].includes(path)) return new Response(null, { status: 405 });
  const apps = await authorizedApps(env, session.user.id);
  if (path === '/api/portal/connections') return Response.json({ connections: apps.map(app => ({ clientId: app.clientId, name: app.shown.kind === 'unknown' ? app.shown.host : presentedName(locale, app.shown) })) }, { headers: { 'cache-control': 'no-store' } });
  if (path === '/connections/revoke') {
    // F1 over the list. Only an app this participant has authorized now is named; any other ends in the list.
    const target = apps.find(app => app.clientId === url.searchParams.get('client'));
    if (!target) return seeOther('/connections');
    const name = presentedName(locale, target.shown);
    return page(request, { title: t.revokeQuestion(name), layout: 'settings', tab: 'ai-apps', body: listBody(request, apps),
      layer: { kind: 'confirmation', title: t.revokeQuestion(name), body: t.revokeBody(name),
        confirm: { label: t.revoke, action: `/portal/connections/${encodeURIComponent(target.clientId)}/revoke` }, cancel: { label: t.cancel, href: '/connections' } } });
  }
  return page(request, { title: common(locale).aiApps, layout: 'settings', tab: 'ai-apps', body: listBody(request, apps) });
}

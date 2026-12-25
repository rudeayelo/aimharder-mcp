import type { createAuth, HostedEnvironment } from './auth.js';
import { participant } from './admission.js';
import { revokeClient } from './oauth-grants.js';
import { brand } from './brand.js';
import { aiApps } from './messages/ai-apps.js';
import { escape, hiddenFields } from './ui/html.js';
import { actionRow, button, copyBlock, message } from './ui/components.js';
import { page } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

const code = (text: string) => `<code>${escape(text)}</code>`;

export async function handleConnections(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  const revoke = /^\/(?:api\/)?portal\/connections\/([^/]+)\/revoke$/.exec(url.pathname);
  if (!revoke && !['/connect-clients', '/connections', '/api/portal/connections', '/consent', '/portal/oauth/consent'].includes(url.pathname)) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: 'Sign in to the portal.' }, { status: 401 });
  const actor = await participant(env, session.user.id);
  if (!actor) return Response.json({ error: 'Portal access is unavailable.' }, { status: 403 });
  const locale = preferencesOf(request).locale;
  const t = aiApps(locale);
  if (url.pathname === '/connect-clients' && request.method === 'GET') return page(request, {
    title: t.connectClients, layout: 'settings', tab: 'ai-apps', administrator: actor.role === 'admin', scripts: ['copy.js'],
    body: `${copyBlock({ label: t.serverUrl, value: `${env.BASE_URL}/mcp`, locale })}<div class="prose"><p>${t.operatorClient(code('openid profile offline_access mcp:access'))}</p><p>${escape(t.chatgpt)}</p><p>${t.hermes(code, brand.slug)}</p><p>${escape(t.consentReview)}</p><p>${t.refresh(`<a href="/connections">${escape(t.connectedClients)}</a>`)}</p></div>`,
  });
  if (revoke && request.method === 'POST') {
    if (request.headers.get('origin') !== new URL(env.BASE_URL).origin) return new Response(null, { status: 403 });
    let clientId: string;
    try { clientId = decodeURIComponent(revoke[1]!); } catch { return new Response(null, { status: 400 }); }
    if (clientId.length > 256) return new Response(null, { status: 400 });
    await revokeClient(env, session.user.id, clientId);
    return url.pathname.startsWith('/api/') ? new Response(null, { status: 204 }) : new Response(null, { status: 303, headers: { location: '/connections' } });
  }
  if (url.pathname === '/consent' && request.method === 'GET') {
    const client = await env.AUTH_DB.prepare('SELECT name,redirectUris FROM oauthClient WHERE clientId=? AND COALESCE(disabled,0)=0').bind(url.searchParams.get('client_id') ?? '').first<{ name: string; redirectUris: string }>();
    const redirectUri = url.searchParams.get('redirect_uri') ?? '';
    let callback: URL;
    try {
      const registered = client && JSON.parse(client.redirectUris);
      if (!client || !Array.isArray(registered) || !registered.includes(redirectUri)) throw new Error();
      callback = new URL(redirectUri);
      const chatgpt = callback.origin === 'https://chatgpt.com';
      const hermes = callback.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(callback.hostname) && Boolean(callback.port);
      if ((!chatgpt && !hermes) || callback.username || callback.password || callback.hash) throw new Error();
    } catch { return page(request, { title: t.clientUnavailable, status: 400, body: message({ tone: 'error', body: t.startAgain }) }); }
    return page(request, {
      title: t.authorizeClient, mcpCallbackOrigin: callback.origin,
      body: `<div class="prose"><p>${escape(t.requestsAccess(client.name, brand.name))}</p><p>${escape(t.authorizesAccess)}</p><p>${escape(t.scopes)}: ${escape(url.searchParams.get('scope') ?? '')}</p></div><form class="stack stack--tight" method="post" action="/portal/oauth/consent">${hiddenFields({ oauth_query: url.search.slice(1) })}${button({ label: t.authorize, name: 'accept', value: 'true', block: true })}${button({ label: t.deny, name: 'accept', value: 'false', tone: 'secondary', block: true })}</form>`,
    });
  }
  if (url.pathname === '/portal/oauth/consent' && request.method === 'POST') {
    if (request.headers.get('origin') !== new URL(env.BASE_URL).origin) return new Response(null, { status: 403 });
    const form = await request.formData();
    const response = await auth.handler(new Request(`${env.BASE_URL}/api/auth/oauth2/consent`, { method: 'POST',
      headers: { cookie: request.headers.get('cookie') ?? '', origin: new URL(env.BASE_URL).origin, 'content-type': 'application/json' },
      body: JSON.stringify({ accept: form.get('accept') === 'true', oauth_query: String(form.get('oauth_query') ?? '') }) }));
    if (!response.ok) return page(request, { title: t.authorizationUnavailable, status: response.status, returnTo: '/', body: message({ tone: 'error', body: t.startAgain }) });
    const result = await response.json() as { url: string };
    return new Response(null, { status: 303, headers: { location: result.url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  }
  if (request.method !== 'GET' || !['/api/portal/connections', '/connections'].includes(url.pathname)) return new Response(null, { status: 405 });
  const rows = await env.AUTH_DB.prepare(`SELECT c.clientId,c.name FROM oauthConsent o
    JOIN oauthClient c ON c.clientId=o.clientId
    JOIN portal_mcp_grant g ON g.userId=o.userId AND g.clientId=o.clientId
    WHERE o.userId=? AND COALESCE(c.disabled,0)=0 AND g.revokedAt IS NULL
    AND g.revocationGeneration=COALESCE((SELECT generation FROM portal_mcp_revocation r WHERE r.userId=g.userId AND r.clientId=g.clientId),0)
    GROUP BY c.clientId`).bind(session.user.id).all();
  if (url.pathname === '/connections') return page(request, {
    title: t.connectedClients, layout: 'settings', tab: 'ai-apps', administrator: actor.role === 'admin',
    body: `<p>${escape(t.revokeIntro)}</p>${rows.results.length ? `<div class="group-body">${rows.results.map(item => actionRow({ title: String(item.name), actionHtml: `<form method="post" action="/portal/connections/${encodeURIComponent(String(item.clientId))}/revoke">${button({ label: t.revoke, tone: 'secondary', compact: true })}</form>` })).join('')}</div>` : `<p class="text-secondary">${escape(t.noClients)}</p>`}`,
  });
  return Response.json({ connections: rows.results }, { headers: { 'cache-control': 'no-store' } });
}

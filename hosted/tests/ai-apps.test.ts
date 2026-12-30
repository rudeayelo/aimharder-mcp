// AI apps through the public Worker HTTP boundary, with the real MCP SDK, a
// real account store and a synthetic AimHarder: choosing an app and its
// guide, consent, the list, and revoking one app without touching the other,
// the account. Then the ways an
// authorization request ends without consent (D11, D12, Deny).
import { get as httpGet } from 'node:http';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { auth as authorizeSdk, Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { brand } from '../src/brand.js';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { App, allowApp, consentPage, pressInConsent, chatgpt, hermes, registerApps, scope, startAuthorization as startAuthorizationFor, workerFetch } from './ai-apps-fixture.js';

const upstream = new SyntheticAimHarder();
let portal: Portal;
let cookie = '';
const [anaEmail, benEmail] = ['ana.synthetic@example.invalid', 'ben.synthetic@example.invalid'];
const fetch: typeof globalThis.fetch = (input, init) => workerFetch(portal)(input, init);
const get = (path: string, session = cookie, extra: Record<string, string> = {}) => fetch(origin + path, { headers: { cookie: session, ...extra } });
const submit = (path: string, fields: Record<string, string>, session = cookie) => fetch(origin + path, { method: 'POST', headers: { origin, cookie: session, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
const decode = (html: string) => html.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').replaceAll('&#39;', '\'').replaceAll('&quot;', '"');

/**
 * Opens an address as a browser navigation does. The test's fetch always
 * sends `Sec-Fetch-Mode: cors`, so this goes through the Worker's HTTP port.
 */
async function navigate(url: URL): Promise<[number | undefined, string | undefined]> {
  const listening = await portal.worker.ready;
  return new Promise((resolve, reject) => {
    httpGet(new URL(url.pathname + url.search, listening), { headers: { host: url.host, accept: 'text/html', 'sec-fetch-mode': 'navigate' } }, answer => {
      answer.resume();
      resolve([answer.statusCode, answer.headers.location]);
    }).on('error', reject);
  });
}

const startAuthorization = (app: App, session = cookie) => startAuthorizationFor(portal, app, session);

/** Allows the app in the portal and finishes its authorization as the app would with the callback. */
async function allow(app: App, check?: (html: string, response: Response) => void) {
  const consent = await startAuthorization(app);
  const screen = await fetch(consent, { headers: { cookie } });
  expect(screen.status).toBe(200);
  const html = await screen.text();
  check?.(html, screen);
  const decided = await pressInConsent(portal, html, 'Allow', cookie);
  expect(decided.status).toBe(303);
  const callback = new URL(decided.headers.get('location')!);
  expect(`${callback.origin}${callback.pathname}`).toBe(app.redirectUrl);
  await new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: app, fetch }).finishAuth(callback.searchParams);
  expect(app.savedTokens?.access_token).toBeTruthy();
}

async function accountContext(app: App) {
  const client = new Client({ name: 'synthetic-ai-app', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  await client.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: app, fetch }));
  try { return await client.callTool({ name: 'get_account_context', arguments: {} }); } finally { await client.close(); }
}
const probe = (token: string) => fetch(origin + '/mcp', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2026-07-28' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) });
const refresh = (app: App) => fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'refresh_token', client_id: app.id, refresh_token: app.savedTokens!.refresh_token!, resource: origin + '/mcp' }) });

beforeAll(async () => {
  portal = await startPortal(upstream, 'ai-apps-worker');
  await registerApps(portal);
  upstream.accounts.set(anaEmail, { id: 5101, password: 'synthetic-aimharder-password', gyms: [{ role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 }] });
  upstream.accounts.set(benEmail, { id: 5102, password: 'synthetic-ben-password', gyms: [{ role: 'client', gym: 'South Training', centre_url: 'south-training.aimharder.es', boid: 302 }] });
  await portal.link('portal-fixture', anaEmail);
  await portal.link('other-participant', benEmail);
  cookie = await portal.signIn(anaEmail);
}, 60_000);
afterAll(async () => { await portal?.dispose(); });
afterEach(() => { expect(upstream.unexpected.splice(0)).toEqual([]); });

test('a participant chooses an app, follows its guide, allows two apps and revokes one without touching the other or the account', async () => {
  // E13 empty, then D5 and the two guides, with this deployment's address.
  const empty = await (await get('/connections')).text();
  expect(empty).toContain('No AI apps yet.');
  expect(empty).toContain('href="/connect-clients"');
  expect(empty).toContain('Connect an app');
  // «Connect an app»: the address any app needs, and the apps with a guide of their own.
  const choose = decode(await (await get('/connect-clients')).text());
  expect(choose).toContain('<h1 class="page-title">Connect an app</h1>');
  expect(choose).toContain(`<code>${origin}/mcp</code>`);
  expect(choose).toContain('The app opens this portal. You don’t need keys or a client ID.');
  for (const app of ['chatgpt', 'hermes']) expect(choose).toContain(`href="/connect-clients/${app}"`);
  expect(choose).not.toContain('Claude');
  const chooseSpanish = decode(await (await get('/connect-clients', `${cookie}; portal_lang=es`)).text());
  for (const text of ['Copia esta dirección', 'Búscalo como <strong>servidor MCP</strong> o <strong>conector personalizado</strong>. Si pregunta por la autenticación, elige <strong>OAuth</strong>.', 'Paso a paso'])
    expect(chooseSpanish).toContain(text);
  // The guides ask only for the address: the app registers itself, so there is no client ID to copy or ask for.
  const chatgptGuide = decode(await (await get('/connect-clients/chatgpt')).text());
  const copied = (html: string) => [...html.matchAll(/<p class="field-label">([^<]*)<\/p><div class="copy-block-box"><code>([^<]*)<\/code>/g)].map(([, label, value]) => [label, value]);
  expect(copied(chatgptGuide)).toEqual([['Server URL', `${origin}/mcp`]]);
  expect(chatgptGuide).toContain('Under authentication, choose <strong>OAuth</strong>. Leave the client ID empty.');
  expect(chatgptGuide).toContain('href="https://chatgpt.com/plugins" target="_blank" rel="noreferrer"');
  const hermesGuide = decode(await (await get('/connect-clients/hermes')).text());
  expect(hermesGuide).toContain(`url: "${origin}/mcp"`);
  const config = `<code>mcp_servers:\n  aimdeeper:\n    url: "${origin}/mcp"\n    auth: oauth</code>`;
  expect(hermesGuide).toContain(config);
  const spanish = decode(await (await get('/connect-clients/chatgpt', `${cookie}; portal_lang=es`)).text());
  expect(copied(spanish)).toEqual([['URL del servidor', `${origin}/mcp`]]);
  const spanishHermes = decode(await (await get('/connect-clients/hermes', `${cookie}; portal_lang=es`)).text());
  expect(spanish).toContain('En la autenticación, elige <strong>OAuth</strong>. Deja vacío el ID de cliente.');
  expect(spanishHermes).toContain(config);
  // The steps say nothing of support (the page's footer still gives its address).
  for (const guide of [chatgptGuide, hermesGuide, spanish, spanishHermes]) expect(guide.slice(guide.indexOf('<div class="guide">'), guide.lastIndexOf('</main>'))).not.toMatch(/support|soporte|aimdeeper-(chatgpt|hermes)/i);

  // D10: what the app asks for in words, no script, and a form that may lead only to its registered callback.
  const chatgptApp = new App(chatgpt.id, chatgpt.callback);
  await allow(chatgptApp, (html, response) => {
    expect(html).toContain('<h1 class="page-title">Allow ChatGPT?</h1>');
    // Consent never states less than mcp:access grants: both lines, posting included.
    expect(html).toContain('<li class="text-row">See your classes, bookings, workouts, activity and RMs</li>');
    expect(html).toContain('<li class="text-row">Book, cancel and post for you, following your confirmation settings</li>');
    expect(html).toContain('It never sees your AimHarder password.');
    expect(html).not.toContain('<script');
    expect(response.headers.get('content-security-policy')).toContain(`form-action 'self' ${chatgpt.callback};`);
  });
  const hermesApp = new App(hermes.id, hermes.callback);
  await allow(hermesApp);
  for (const app of [chatgptApp, hermesApp]) expect((await accountContext(app)).structuredContent).toMatchObject({ account: { authenticated: true }, selectedGym: { name: 'North Training' } });

  // The list: the date the app was allowed, on the gym's calendar, in the portal language.
  const database = await portal.worker.getD1Database('AUTH_DB');
  const stored = await database.prepare('SELECT updatedAt FROM oauthConsent WHERE clientId=?').bind(chatgpt.id).first<{ updatedAt: unknown }>();
  const lateEvening = Date.UTC(2026, 10, 11, 23, 30);
  await database.prepare('UPDATE oauthConsent SET updatedAt=? WHERE clientId=?').bind(typeof stored!.updatedAt === 'number' ? lateEvening : new Date(lateEvening).toISOString(), chatgpt.id).run();
  const list = await (await get('/connections')).text();
  expect(list).toContain('Authorized on 12 Nov 2026');
  expect(list).toContain('Connect another app');
  expect(await (await get('/connections', `${cookie}; portal_lang=es`)).text()).toContain('Autorizada el 12 nov 2026');

  // F1 is a page of its own over the list; confirming revokes ChatGPT only.
  const confirm = await get(`/connections/revoke?client=${chatgpt.id}`);
  expect(confirm.status).toBe(200);
  // It needs an authorized app, so its CSP is checked here rather than in portal-ui.test.ts.
  expect(confirm.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  const confirmHtml = decode(await confirm.text());
  expect(confirmHtml).toContain('Revoke ChatGPT?');
  expect(confirmHtml).toContain('ChatGPT can no longer use your account. Your other AI apps stay.');
  expect(confirmHtml).toContain(`action="/portal/connections/${chatgpt.id}/revoke"`);
  expect(confirmHtml).not.toContain('<script');
  const revoked = await submit(`/portal/connections/${chatgpt.id}/revoke`, {});
  expect([revoked.status, revoked.headers.get('location')]).toEqual([303, '/connections']);
  expect((await probe(chatgptApp.savedTokens!.access_token)).status).toBe(401);
  expect((await refresh(chatgptApp)).status).toBe(400);
  expect((await accountContext(hermesApp)).structuredContent).toMatchObject({ account: { authenticated: true } });
  expect(await (await get('/api/portal/aimharder')).json()).toMatchObject({ status: 'connected' });
  const after = await (await get('/connections')).text();
  expect(after).toContain('Hermes');
  expect(after).not.toContain('ChatGPT');

  // Revoking it again ends in the same list, with no error.
  for (const again of [await get(`/connections/revoke?client=${chatgpt.id}`), await submit(`/portal/connections/${chatgpt.id}/revoke`, {})])
    expect([again.status, again.headers.get('location')]).toEqual([303, '/connections']);

  // Another participant never sees, confirms or revokes this participant's app.
  const other = await portal.signIn(benEmail);
  const foreignConfirm = await get(`/connections/revoke?client=${hermes.id}`, other);
  expect([foreignConfirm.status, foreignConfirm.headers.get('location')]).toEqual([303, '/connections']);
  expect(await (await get('/connections', other)).text()).toContain('No AI apps yet.');
  expect((await submit(`/portal/connections/${hermes.id}/revoke`, {}, other)).status).toBe(303);
  expect((await accountContext(hermesApp)).structuredContent).toMatchObject({ account: { authenticated: true } });
});

test('an app that is not set up, an expired request, Deny and a callback no longer registered each end where the provider says, never at an unregistered callback', async () => {
  // D11 from the authorize endpoint: an unknown client, and a callback not registered for a known one.
  const who = await portal.signIn(benEmail);
  const app = new App(hermes.id, hermes.callback);
  await startAuthorization(app, who);
  // Another loopback port is the same callback (RFC 8252); another path is not.
  for (const [clientId, redirectUri] of [['synthetic-unknown-client', hermes.callback], [hermes.id, 'http://127.0.0.1:9988/other-callback']] as const) {
    const request = new URL(app.authorizationUrl!);
    request.searchParams.set('client_id', clientId);
    request.searchParams.set('redirect_uri', redirectUri);
    // A browser navigation gets a redirect; a script's fetch gets the provider's JSON redirect.
    expect(await navigate(request), clientId).toEqual([303, '/consent/unavailable']);
    const scripted = await fetch(request, { headers: { accept: 'application/json' } });
    expect(await scripted.json(), clientId).toEqual({ redirect: true, url: origin + '/consent/unavailable' });
  }
  const unavailable = await fetch(origin + '/consent/unavailable');
  expect(unavailable.status).toBe(200);
  const unavailableHtml = decode(await unavailable.text());
  expect(unavailableHtml).toContain('This app can’t connect');
  expect(unavailableHtml).toContain(`<a href="mailto:${brand.supportEmail}">${brand.supportEmail}</a>`);

  // A consent address that names a callback this client has not registered is never shown.
  const consent = await startAuthorization(app, who);
  const tampered = new URL(consent);
  tampered.searchParams.set('redirect_uri', 'https://attacker.invalid/callback');
  const tamperedPage = await fetch(tampered, { headers: { cookie: who } });
  expect([tamperedPage.status, tamperedPage.headers.get('location')]).toEqual([303, '/consent/unavailable']);

  // D12: the request's signed expiry has passed. The page offers no Allow, and a late decision is refused as expired.
  const late = new URL(consent);
  late.searchParams.set('exp', String(Math.floor(Date.now() / 1000) - 60));
  const latePage = await fetch(late, { headers: { cookie: who } });
  expect([latePage.status, latePage.headers.get('location')]).toEqual([303, '/consent/expired']);
  const lateDecision = await submit('/portal/oauth/consent', { oauth_query: late.search.slice(1), accept: 'true' }, who);
  expect([lateDecision.status, lateDecision.headers.get('location')]).toEqual([303, '/consent/expired']);
  expect(await (await fetch(origin + '/consent/expired')).text()).toContain('This request has expired');
  // A signature that does not match a request still in time is not called expired.
  const forged = new URL(consent);
  forged.searchParams.set('state', 'synthetic-forged-state');
  const forgedDecision = await submit('/portal/oauth/consent', { oauth_query: forged.search.slice(1), accept: 'true' }, who);
  expect(forgedDecision.status).toBe(400);
  expect(await forgedDecision.text()).toContain('Something went wrong');

  // A request without mcp:access is shown without the account lines it does not ask for.
  const identityOnly = new URL(app.authorizationUrl!);
  identityOnly.searchParams.set('scope', 'openid profile offline_access');
  const identityConsent = new URL((await (await fetch(identityOnly, { headers: { cookie: who, accept: 'application/json' } })).json() as { url: string }).url, origin);
  expect(identityConsent.pathname).toBe('/consent');
  const identityHtml = decode(await consentPage(portal, identityConsent, who));
  expect(identityHtml).toContain('Allow Hermes?');
  for (const line of ['Hermes can', 'See your classes', 'Book, cancel and post']) expect(identityHtml).not.toContain(line);

  // Deny returns to the registered callback with access_denied, and nothing is authorized.
  const denied = await pressInConsent(portal, await consentPage(portal, consent, who), 'Deny', who);
  expect(denied.status).toBe(303);
  const deniedCallback = new URL(denied.headers.get('location')!);
  expect([`${deniedCallback.origin}${deniedCallback.pathname}`, deniedCallback.searchParams.get('error')]).toEqual([hermes.callback, 'access_denied']);
  expect(await (await get('/api/portal/connections', who)).json()).toEqual({ connections: [] });

  // The callback stops being registered between the page and the decision: the portal does not follow it.
  const database = await portal.worker.getD1Database('AUTH_DB');
  const pending = await consentPage(portal, await startAuthorization(app, who), who);
  await database.prepare('UPDATE oauthClient SET redirectUris=? WHERE clientId=?').bind(JSON.stringify(['http://127.0.0.1:8765/other-callback']), hermes.id).run();
  try {
    const unfollowed = await pressInConsent(portal, pending, 'Deny', who);
    expect([unfollowed.status, unfollowed.headers.get('location')]).toEqual([303, '/consent/unavailable']);
  } finally {
    await database.prepare('UPDATE oauthClient SET redirectUris=? WHERE clientId=?').bind(JSON.stringify([hermes.callback]), hermes.id).run();
  }
});

test('an app’s request survives signing in: Allow after the session ended goes to Sign in, and a request asking for a fresh sign-in finishes after one', async () => {
  const signInAgain = async (signInPage: string) => {
    const signedIn = await fetch(origin + '/portal/sign-in', { method: 'POST', headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: benEmail, password: upstream.accounts.get(benEmail)!.password, oauth_query: new URL(signInPage, origin).search.slice(1) }).toString() });
    expect(signedIn.status).toBe(303);
    const session = signedIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
    const resumed = await fetch(new URL(signedIn.headers.get('location')!, origin), { headers: { cookie: session, accept: 'application/json' } });
    return { session, next: new URL((await resumed.json() as { url: string }).url, origin) };
  };

  // Allow pressed after the session ended: Sign in with the signed request, then consent again, never a raw error.
  const app = new App(hermes.id, hermes.callback);
  const session = await portal.signIn(benEmail);
  const consent = await startAuthorization(app, session);
  // The page was open while signed in; its Allow is pressed once the session is gone.
  const signedOut = await pressInConsent(portal, await consentPage(portal, consent, session), 'Allow', '');
  expect(signedOut.status).toBe(303);
  const signInPage = signedOut.headers.get('location')!;
  expect(new URL(signInPage, origin).pathname).toBe('/sign-in');
  expect(new URL(signInPage, origin).searchParams.get('client_id')).toBe(hermes.id);
  expect((await signInAgain(signInPage)).next.pathname).toBe('/consent');

  // prompt=login: the provider asks for a sign-in, and the one just made satisfies it.
  const fresh = new App(hermes.id, hermes.callback);
  await startAuthorization(fresh, session);
  const request = new URL(fresh.authorizationUrl!);
  request.searchParams.set('prompt', 'login');
  const asked = await fetch(request, { headers: { cookie: session, accept: 'application/json' } });
  const loginPage = new URL((await asked.json() as { url: string }).url, origin);
  expect(loginPage.pathname).toBe('/sign-in');
  const { session: signedIn, next } = await signInAgain(loginPage.pathname + loginPage.search);
  expect(next.pathname).toBe('/consent');
  await allowApp(portal, new App(hermes.id, hermes.callback), signedIn);

  // The resumed request is not signed, so consent and the registered callback are what protect the person:
  // a forged continuation never reaches an unregistered callback and never skips consent.
  const forged = new URL(loginPage);
  for (const name of ['sig', 'exp']) forged.searchParams.delete(name);
  forged.searchParams.set('redirect_uri', 'https://attacker.invalid/callback');
  expect((await signInAgain(forged.pathname + forged.search)).next.pathname).toBe('/consent/unavailable');
  forged.searchParams.set('redirect_uri', hermes.callback);
  forged.searchParams.delete('prompt');
  expect((await signInAgain(forged.pathname + forged.search)).next.pathname).toBe('/consent');
  // Asking to skip every prompt gets an error at the registered callback, never a code.
  forged.searchParams.set('prompt', 'none');
  const { next: skipped } = await signInAgain(forged.pathname + forged.search);
  expect([`${skipped.origin}${skipped.pathname}`, skipped.searchParams.has('code'), skipped.searchParams.has('error')]).toEqual([hermes.callback, false, true]);
});

test('the ChatGPT client gets no code at an unregistered chatgpt.com callback or with a wrong PKCE verifier, and another participant can neither see nor revoke it', async () => {
  const owner = await portal.signIn(benEmail);
  const stranger = await portal.signIn(anaEmail);

  // A chatgpt.com callback this client has not registered: D11 at authorize, and a consent address naming it is never shown.
  const app = new App(chatgpt.id, chatgpt.callback);
  const consent = await startAuthorization(app, owner);
  const unregistered = 'https://chatgpt.com/connector/oauth/synthetic-unregistered';
  const request = new URL(app.authorizationUrl!);
  request.searchParams.set('redirect_uri', unregistered);
  expect(await navigate(request)).toEqual([303, '/consent/unavailable']);
  const tampered = new URL(consent);
  tampered.searchParams.set('redirect_uri', unregistered);
  const tamperedPage = await fetch(tampered, { headers: { cookie: owner } });
  expect([tamperedPage.status, tamperedPage.headers.get('location')]).toEqual([303, '/consent/unavailable']);

  // Allowed through the page's own form, the code is useless without the app's PKCE verifier.
  const decided = await pressInConsent(portal, await consentPage(portal, consent, owner), 'Allow', owner);
  const callback = new URL(decided.headers.get('location')!);
  expect(`${callback.origin}${callback.pathname}`).toBe(chatgpt.callback);
  const exchange = (verifier: string) => fetch(origin + '/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: callback.searchParams.get('code')!, redirect_uri: chatgpt.callback, client_id: chatgpt.id, code_verifier: verifier, resource: origin + '/mcp' }) });
  const wrong = await exchange('synthetic-wrong-verifier-synthetic-wrong-verifier-0123');
  expect(wrong.status).toBe(400);
  expect(await wrong.json()).not.toHaveProperty('access_token');

  // Another participant: not in their list, no confirmation page, and their revoke leaves the owner's access working.
  const owned = new App(chatgpt.id, chatgpt.callback);
  await allowApp(portal, owned, owner);
  expect((await (await get('/api/portal/connections', owner)).json() as { connections: unknown[] }).connections).toContainEqual({ clientId: chatgpt.id, name: 'ChatGPT' });
  expect((await (await get('/api/portal/connections', stranger)).json() as { connections: { clientId: string }[] }).connections.map(app => app.clientId)).not.toContain(chatgpt.id);
  const foreignConfirm = await get(`/connections/revoke?client=${chatgpt.id}`, stranger);
  expect([foreignConfirm.status, foreignConfirm.headers.get('location')]).toEqual([303, '/connections']);
  expect((await submit(`/portal/connections/${chatgpt.id}/revoke`, {}, stranger)).status).toBe(303);
  // Still authorized: the call answers for its owner (a revoked token gets 401).
  expect((await accountContext(owned)).structuredContent).toMatchObject({ account: { authenticated: true } });
  expect((await (await get('/api/portal/connections', owner)).json() as { connections: unknown[] }).connections).toContainEqual({ clientId: chatgpt.id, name: 'ChatGPT' });
});

test('two participants authorize the one Hermes client: each sees and revokes only their own access, and the other keeps working', async () => {
  const people = { ana: cookie, ben: await portal.signIn(benEmail) };
  // Explicit start: neither has Hermes authorized.
  for (const session of Object.values(people)) expect((await submit(`/portal/connections/${hermes.id}/revoke`, {}, session)).status).toBe(303);
  const ana = new App(hermes.id, hermes.callback);
  const ben = new App(hermes.id, hermes.callback);
  await allowApp(portal, ana, people.ana);
  await allowApp(portal, ben, people.ben);
  // Each token answers for its own person: Ana's gym, and Ben's.
  const answersForAna = async (app: App) => expect((await accountContext(app)).structuredContent).toMatchObject({ account: { authenticated: true }, selectedGym: { name: 'North Training' } });
  const answersForBen = async (app: App) => expect((await accountContext(app)).structuredContent).toMatchObject({ account: { authenticated: true }, selectedGym: { name: 'South Training' } });
  const listed = async (session: string) => (await (await get('/api/portal/connections', session)).json() as { connections: { clientId: string }[] }).connections.filter(app => app.clientId === hermes.id);
  for (const session of Object.values(people)) expect(await listed(session)).toEqual([{ clientId: hermes.id, name: 'Hermes' }]);
  await answersForAna(ana);
  await answersForBen(ben);

  // Ana revokes Hermes: her access ends, Ben's stays and still answers for Ben.
  expect((await submit(`/portal/connections/${hermes.id}/revoke`, {}, people.ana)).status).toBe(303);
  expect((await probe(ana.savedTokens!.access_token)).status).toBe(401);
  expect((await refresh(ana)).status).toBe(400);
  expect(await listed(people.ana)).toEqual([]);
  expect(await listed(people.ben)).toEqual([{ clientId: hermes.id, name: 'Hermes' }]);
  await answersForBen(ben);
  expect((await refresh(ben)).status).toBe(200);

  // Ana connects again: her new access answers for her, her old one stays revoked, and Ben is untouched.
  const again = new App(hermes.id, hermes.callback);
  await allowApp(portal, again, people.ana);
  await answersForAna(again);
  expect((await probe(ana.savedTokens!.access_token)).status).toBe(401);
  expect(await listed(people.ben)).toEqual([{ clientId: hermes.id, name: 'Hermes' }]);
  await answersForBen(ben);

  // Ben revokes Hermes: his access ends, Ana's stays and still answers for Ana.
  expect((await submit(`/portal/connections/${hermes.id}/revoke`, {}, people.ben)).status).toBe(303);
  expect((await probe(ben.savedTokens!.access_token)).status).toBe(401);
  expect(await listed(people.ben)).toEqual([]);
  expect(await listed(people.ana)).toEqual([{ clientId: hermes.id, name: 'Hermes' }]);
  await answersForAna(again);
});

test('ChatGPT’s stable callback holds: the server names itself in its metadata and in every authorization response, after Allow, Deny and an error (RFC 9207)', async () => {
  const resourceMetadata = await (await fetch(origin + '/.well-known/oauth-protected-resource/mcp')).json() as { authorization_servers: string[] };
  const issuer = resourceMetadata.authorization_servers[0]!;
  const metadata = await (await fetch(`${origin}/.well-known/oauth-authorization-server${new URL(issuer).pathname}`)).json() as { issuer: string; authorization_response_iss_parameter_supported: unknown };
  expect(metadata.authorization_response_iss_parameter_supported).toBe(true);
  // Compared exactly, as ChatGPT does: no normalizing of slashes, paths, ports or case.
  expect(resourceMetadata.authorization_servers).toEqual([metadata.issuer]);

  /** Where an authorization response sends the app: a redirect, or the provider's JSON redirect to a script. */
  const responseAt = async (response: Response) => {
    const location = response.headers.get('location') ?? (await response.json() as { url: string }).url;
    const callback = new URL(location);
    expect(`${callback.origin}${callback.pathname}`).toBe(chatgpt.callback);
    return callback.searchParams;
  };
  // Explicit start: this participant has not authorized ChatGPT.
  expect((await submit(`/portal/connections/${chatgpt.id}/revoke`, {})).status).toBe(303);
  for (const label of ['Deny', 'Allow'] as const) {
    const app = new App(chatgpt.id, chatgpt.callback);
    const answer = await responseAt(await pressInConsent(portal, await consentPage(portal, await startAuthorization(app), cookie), label, cookie));
    expect([answer.get('iss'), answer.has(label === 'Allow' ? 'code' : 'error')], label).toEqual([metadata.issuer, true]);
  }
  // Successful answers come only after Allow: the service asks for consent on every fresh authorization.
  const app = new App(chatgpt.id, chatgpt.callback);
  expect(await authorizeSdk(app, { serverUrl: origin + '/mcp', scope, fetchFn: fetch, forceReauthorization: true })).toBe('REDIRECT');
  // An error the authorize endpoint sends back to the app: a scope it never grants.
  const unknownScope = new URL(app.authorizationUrl!);
  unknownScope.searchParams.set('scope', 'openid mcp:everything');
  const refused = await responseAt(await fetch(unknownScope, { headers: { cookie, accept: 'application/json' } }));
  expect([refused.get('iss'), refused.get('error')]).toEqual([metadata.issuer, 'invalid_scope']);
});

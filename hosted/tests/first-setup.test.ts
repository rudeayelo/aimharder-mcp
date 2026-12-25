// First setup and the Settings index (#112) through the public Worker HTTP
// boundary, with a real account store, the real MCP SDK as the AI app and a
// synthetic AimHarder: where each combination of connection, gyms and
// authorized apps lands, that coming back resumes there without asking
// AimHarder, that no page after a form posts it again or shows a password,
// D3's choice, and the celebration once after the first authorized app.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { App, allowApp, chatgpt, hermes, registerApps, workerFetch } from './ai-apps-fixture.js';

const upstream = new SyntheticAimHarder();
let portal: Portal;
let cookie = '';
const email = 'lmoreno.synthetic@example.invalid';
const password = 'synthetic-aimharder-password-canary';
const north = { role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 };
const south = { role: 'client', gym: 'South Training', centre_url: 'south-training.aimharder.es', boid: 302 };

const fetch: typeof globalThis.fetch = (input, init) => workerFetch(portal)(input, init);
const get = (path: string, extra: Record<string, string> = {}) => fetch(origin + path, { headers: { cookie, ...extra } });
const submit = (path: string, fields: Record<string, string>) => fetch(origin + path, {
  method: 'POST', headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(),
});
/** Where a GET lands: the redirect's target, or the page itself. */
const lands = async (path: string, extra: Record<string, string> = {}) => {
  const response = await get(path, extra);
  return response.status === 303 ? response.headers.get('location') : `${response.status} ${path}`;
};
const status = async () => await (await get('/api/portal/aimharder')).json() as { status: string; selectedGym?: { id: string } };
const steps = (html: string) => /<p class="steps-caption">([^<]+)<\/p>/.exec(html)?.[1];
const csp = (options: { script?: boolean; kettle?: boolean } = {}) => `default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self';${options.script || options.kettle ? " script-src 'self';" : ''}${options.kettle ? " connect-src 'self';" : ''} form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;

beforeAll(async () => {
  portal = await startPortal(upstream, 'first-setup-worker');
  await registerApps(portal);
  cookie = await portal.signIn('participant@example.invalid');
}, 60_000);
afterAll(async () => { await portal?.dispose(); });
// Every test starts as a person who just signed in for the first time: no connection, no app ever authorized.
beforeEach(async () => {
  upstream.accounts.set(email, { id: 4101, password, gyms: [north] });
  upstream.accounts.set('several.synthetic@example.invalid', { id: 4102, password, gyms: [north, south] });
  const database = await portal.worker.getD1Database('AUTH_DB');
  await database.batch(['portal_mcp_grant', 'portal_mcp_revocation', 'oauthConsent', 'oauthAccessToken', 'oauthRefreshToken', 'portal_aimharder_connection']
    .map(table => database.prepare(`DELETE FROM ${table} WHERE userId='portal-fixture'`)));
  await database.prepare(`UPDATE portal_participant SET role='user' WHERE userId='portal-fixture'`).run();
});
afterEach(() => { expect(upstream.unexpected.splice(0)).toEqual([]); upstream.down = false; upstream.calls.length = 0; });

/** D1 as onboarding posts it. */
const connect = (username = email) => submit('/portal/aimharder', { participant: 'portal-fixture', setup: 'connect', username, password });
/** D3 as onboarding posts it. */
const chooseGym = (fields: Record<string, string> = {}) => submit('/portal/aimharder/settings', { setup: 'gym', ...fields });
/** The celebration cookie for an app. */
const celebrating = (clientId: string) => ({ cookie: `${cookie}; portal_celebration=${clientId}` });

test('onboarding resumes at the stored step, moves on from D1 without a script, never posts twice and never asks AimHarder to decide', async () => {
  // Never connected, never authorized: every signed-in page of onboarding and `/` lead to D1.
  for (const path of ['/', '/setup', '/setup/connected', '/setup/gym', '/setup/app', '/setup/app/chatgpt']) expect(await lands(path), path).toBe(path === '/setup' ? '200 /setup' : '/setup');
  const d1 = await get('/setup');
  expect(d1.headers.get('content-security-policy')).toBe(csp());
  const d1Html = await d1.text();
  expect(steps(d1Html)).toBe('Step 1 of 2');
  expect(d1Html).toContain('<input type="hidden" name="participant" value="portal-fixture"><input type="hidden" name="setup" value="connect">');
  expect(d1Html).not.toContain('<script');

  // A failure stays at D1 with its step and keeps only the email.
  const rejected = await submit('/portal/aimharder', { participant: 'portal-fixture', setup: 'connect', username: email, password: 'synthetic-wrong-password-canary' });
  const rejectedHtml = await rejected.text();
  expect(steps(rejectedHtml)).toBe('Step 1 of 2');
  expect(rejectedHtml).toContain('AimHarder didn’t accept this email and password.');
  expect(rejectedHtml).not.toContain('synthetic-wrong-password-canary');

  // D1 success is its own page after the form's redirect: Back reaches a GET, never the form's POST.
  const connected = await connect();
  expect([connected.status, connected.headers.get('location')]).toEqual([303, '/setup/connected']);
  upstream.calls.length = 0;
  const success = await get('/setup/connected');
  expect(success.headers.get('refresh')).toBe('2; url=/setup/app?connected=1');
  const successHtml = await success.text();
  expect(steps(successHtml)).toBe('Step 1 of 2');
  expect(successHtml).toMatch(/<p class="button [^"]*button--success" role="status">/);
  expect(successHtml).toContain('<div class="form form--settled">');
  expect(successHtml).toContain(`value="${email}"`);
  expect(successHtml).toContain('<a class="link" href="/setup/app?connected=1">Continue');
  expect(successHtml).not.toContain(password);
  expect(successHtml).not.toContain('action="/portal/aimharder"');
  // Opening it again saves nothing and asks AimHarder nothing.
  await get('/setup/connected');
  expect(upstream.calls).toEqual([]);

  // One gym: D5 is step 2 of 2 and says once, for screen readers, that AimHarder is connected.
  const d5 = await (await get('/setup/app?connected=1')).text();
  expect(steps(d5)).toBe('Step 2 of 2');
  expect(d5).toContain('<p class="visually-hidden">AimHarder connected.</p>');
  expect(d5).toContain('href="/setup/app/chatgpt"');
  expect(await (await get('/setup/app')).text()).not.toContain('AimHarder connected.');
  const guide = await get('/setup/app/hermes');
  const guideHtml = await guide.text();
  expect(steps(guideHtml)).toBe('Step 2 of 2');
  expect(guideHtml).toContain('href="/setup/app"');
  // The same guide as in Settings: the shared client ID is in config.yaml.
  expect(guideHtml).toContain('client_id: &quot;askharder-hermes&quot;');
  expect(guide.headers.get('content-security-policy')).toBe(csp({ script: true }));

  // Coming back resumes at D5, also while AimHarder does not answer: the step is read from what is stored.
  upstream.down = true;
  for (const path of ['/', '/setup', '/setup/gym']) expect(await lands(path), path).toBe('/setup/app');
  expect(await lands('/setup/app')).toBe('200 /setup/app');
  expect(upstream.calls).toEqual([]);
});

test('with several gyms D3 comes between D1 and D5, preselects nothing, refuses Continue without a choice and changes only the default', async () => {
  expect((await connect('several.synthetic@example.invalid')).status).toBe(303);
  expect((await get('/setup/connected')).headers.get('refresh')).toBe('2; url=/setup/gym?connected=1');
  expect(steps(await (await get('/setup/connected')).text())).toBe('Step 1 of 3');
  const d3 = await get('/setup/gym?connected=1');
  expect(d3.headers.get('content-security-policy')).toBe(csp({ script: true }));
  const d3Html = await d3.text();
  expect(steps(d3Html)).toBe('Step 2 of 3');
  expect(d3Html).toContain('<p class="visually-hidden">AimHarder connected.</p>');
  expect(d3Html).toContain('<title>AimHarder connected. Choose your default gym');
  expect(d3Html).toContain('<option value="" selected disabled>Choose a gym</option>');
  expect(d3Html).not.toMatch(/<option value="[a-z-]+" selected>/);
  expect(d3Html).toContain('action="/portal/aimharder/settings"');
  expect(d3Html).toContain(' novalidate>');

  // Continue without a choice: the field's error, and the first gym stays the default.
  const empty = await chooseGym();
  expect(empty.status).toBe(400);
  const emptyHtml = await empty.text();
  expect(emptyHtml).toContain('Choose a gym to continue.');
  expect(steps(emptyHtml)).toBe('Step 2 of 3');
  expect(await status()).toMatchObject({ selectedGym: { id: 'north-training' } });

  const chosen = await chooseGym({ defaultGym: 'south-training' });
  expect([chosen.status, chosen.headers.get('location')]).toEqual([303, '/setup/app']);
  expect(await status()).toMatchObject({ status: 'connected', selectedGym: { id: 'south-training' } });
  expect(steps(await (await get('/setup/app')).text())).toBe('Step 3 of 3');
  // Leaving at D3 is safe: coming back goes on to D5.
  expect(await lands('/')).toBe('/setup/app');

  // AimHarder not answering at D3 never sends the person back: the page says so and goes on.
  upstream.down = true;
  const down = await (await get('/setup/gym')).text();
  expect(down).toContain('AimHarder isn’t responding');
  expect(down).toContain('<a class="link" href="/setup/app">Continue');
});

test('saving Settings with one gym during onboarding keeps it a two-step setup', async () => {
  expect((await connect()).status).toBe(303);
  // The settings form as the page draws it with one gym: nothing to choose, so no gym is sent.
  expect(await (await get('/aimharder')).text()).not.toContain('name="defaultGym"');
  expect((await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1' })).status).toBe(200);
  expect(await lands('/setup/gym')).toBe('/setup/app');
  expect(steps(await (await get('/setup/app')).text())).toBe('Step 2 of 2');
});

test('the first app authorized with AimHarder connected is celebrated once over Settings, only while that app is authorized; forged, late and signed-out cookies show nothing', async () => {
  // A cookie nobody earned: without an authorization the person is still in onboarding.
  expect(await lands('/', celebrating(chatgpt.id))).toBe('/setup');

  expect((await connect()).status).toBe(303);
  let left: Response | undefined;
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie, response => { left = response; });
  // The cookie names the app that earned it.
  expect(left!.headers.getSetCookie().find(value => value.startsWith('portal_celebration='))).toBe(`portal_celebration=${chatgpt.id}; Path=/; Max-Age=1800; SameSite=Lax; HttpOnly`);
  for (const path of ['/setup', '/setup/connected', '/setup/gym', '/setup/app', '/setup/app/hermes']) expect(await lands(path), path).toBe('/');

  // A cookie for an app this person has not authorized, or not shaped like one, shows nothing and is cleared.
  for (const value of [hermes.id, '1', '<script>']) {
    const forged = await get('/', { cookie: `${cookie}; portal_celebration=${value}` });
    expect(await forged.text(), value).not.toContain('class="layer"');
    expect(forged.headers.getSetCookie(), value).toContain('portal_celebration=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly');
  }

  // D15 over the index, named from the person's own authorizations, then cleared.
  const celebration = await get('/', celebrating(chatgpt.id));
  expect(celebration.status).toBe(200);
  expect(celebration.headers.get('content-security-policy')).toBe(csp({ kettle: true }));
  expect(celebration.headers.getSetCookie()).toContain('portal_celebration=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly');
  const html = await celebration.text();
  expect(html).toContain('<h1 class="page-title" id="layer-title">ChatGPT is connected</h1>');
  expect(html).toContain('Ask it anything about your gym, your bookings and your workouts.');
  expect(html).toMatch(/<div class="kettle-stage" data-kettle="\/assets\/kettle\/kettle-body-32k\.[0-9a-f]{12}\.sog"><img src="\/assets\/kettle\/kettle-poster-celebration\.[0-9a-f]{12}\.webp" alt="" width="240" height="320"><\/div>/);
  expect(html).toMatch(/<a class="button button--primary button--block" href="\/"><span class="button-label">Done<\/span><\/a>/);
  expect(html).toMatch(/<script src="\/assets\/celebration\.[0-9a-f]{12}\.js" defer><\/script>/);
  expect(html).toContain('<div class="shell" inert>');

  // Without the cookie: the index alone, which opens the AimHarder tab on wide screens before drawing.
  const index = await get('/');
  expect(index.headers.get('content-security-policy')).toBe(csp({ script: true }));
  const indexHtml = await index.text();
  expect(indexHtml).not.toContain('class="layer"');
  expect(indexHtml).toMatch(/<script src="\/assets\/settings-wide\.[0-9a-f]{12}\.js"><\/script>/);
  for (const href of ['/aimharder', '/connections', '/account']) expect(indexHtml).toContain(`<a class="list-row" href="${href}">`);
  expect(indexHtml).not.toContain('AimHarder needs attention');
  expect(indexHtml).not.toContain('Administration');

  // A second app is not the first: no cookie.
  let second: Response | undefined;
  await allowApp(portal, new App(hermes.id, hermes.callback), cookie, response => { second = response; });
  expect(second!.headers.getSetCookie().some(value => value.startsWith('portal_celebration='))).toBe(false);

  // An earned cookie for an app revoked since shows nothing.
  expect((await submit(`/portal/connections/${chatgpt.id}/revoke`, {})).status).toBe(303);
  expect(await (await get('/', celebrating(chatgpt.id))).text()).not.toContain('class="layer"');

  // Signing out clears a celebration not seen yet.
  const signedOut = await submit('/portal/sign-out', {});
  expect(signedOut.headers.getSetCookie()).toContain('portal_celebration=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly');
  cookie = await portal.signIn('participant@example.invalid');

  // Revoking every app and disconnecting AimHarder keeps the person in Settings; the index says what is missing.
  expect((await submit(`/portal/connections/${hermes.id}/revoke`, {})).status).toBe(303);
  expect((await submit('/portal/aimharder/disconnect', {})).status).toBe(303);
  const missing = await (await get('/', celebrating(hermes.id))).text();
  expect(missing).toContain('<p class="message-title">AimHarder needs attention</p>');
  expect(missing).toContain('<a class="link" href="/aimharder">Connect AimHarder');
  expect(missing).toContain('<span class="row-attention">');
  expect(missing).not.toContain('class="layer"');
});

test('an app authorized before AimHarder is connected is not celebrated, and both Settings pages say what is missing', async () => {
  let left: Response | undefined;
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie, response => { left = response; });
  expect(left!.headers.getSetCookie().some(value => value.startsWith('portal_celebration='))).toBe(false);
  expect(await lands('/setup')).toBe('/');
  const index = await get('/', celebrating(chatgpt.id));
  expect(index.headers.getSetCookie()).toContain('portal_celebration=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly');
  const html = await index.text();
  expect(html).toContain('Your AI apps can’t reach your gym until you connect your AimHarder account.');
  expect(html).not.toContain('class="layer"');
  // On wide screens Settings opens on the AimHarder tab, which says the same above its connect form.
  const tab = await (await get('/aimharder')).text();
  expect(tab).toContain('<p class="message-title">AimHarder needs attention</p>');
  expect(tab).toContain('Your AI apps can’t reach your gym until you connect your AimHarder account.');
  // With no app authorized now, the tab is the plain connect form.
  expect((await submit(`/portal/connections/${chatgpt.id}/revoke`, {})).status).toBe(303);
  expect(await (await get('/aimharder')).text()).not.toContain('AimHarder needs attention');
});

test('the index says AimHarder rejected the stored sign-in, from what the account remembers, until a sign-in goes through again', async () => {
  expect((await connect()).status).toBe(303);
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie);
  const notice = async () => {
    upstream.calls.length = 0;
    const html = await (await get('/?later=1')).text();
    // The index never asks AimHarder.
    expect(upstream.calls).toEqual([]);
    return html.includes('We could not verify your AimHarder sign-in, so your AI apps cannot reach your gym right now.');
  };
  expect(await notice()).toBe(false);

  // AimHarder not answering is not a rejection.
  upstream.down = true;
  expect(await (await get('/aimharder')).text()).toContain('AimHarder is not responding');
  upstream.down = false;
  expect(await notice()).toBe(false);

  // The stored password no longer works: the next use of it is rejected and the index says so.
  upstream.changePassword(email, 'synthetic-changed-password-canary');
  await get('/aimharder');
  expect(await notice()).toBe(true);
  // Settings opens with the reconnect dialog over the index, which loads no script under it.
  const index = await get('/');
  expect(index.headers.get('content-security-policy')).toBe(csp());
  const dialogHtml = await index.text();
  expect(dialogHtml).toContain('<div class="shell" inert>');
  const dialog = dialogHtml.slice(dialogHtml.indexOf('role="dialog"'));
  expect(dialog).toContain('AimHarder did not accept your sign-in');
  expect(dialog).toContain(`<dd>${email}</dd>`);
  expect(dialog).toContain('action="/portal/aimharder/password"');
  expect(dialog).toContain('href="/?later=1"');
  // Not now: the index with its notice, whose action draws the dialog over the index again; on wide screens it opens the connection tab.
  const later = await get('/?later=1');
  const html = await later.text();
  expect(html).not.toContain('role="dialog"');
  expect(html).toContain('<a class="link" href="/">Reconnect');
  expect(html).toContain('<span class="row-attention">');
  expect(html).toMatch(/<script src="\/assets\/settings-wide\.[0-9a-f]{12}\.js"><\/script>/);

  // A new password that AimHarder also rejects leaves it; one that it accepts clears it.
  expect((await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-wrong-password-canary' })).status).toBe(503);
  expect(await notice()).toBe(true);
  expect((await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-changed-password-canary' })).status).toBe(200);
  expect(await notice()).toBe(false);

  // Rejected again, then disconnected: the notice is the one for no connection.
  upstream.changePassword(email, password);
  await get('/aimharder');
  expect(await notice()).toBe(true);
  expect((await submit('/portal/aimharder/disconnect', {})).status).toBe(303);
  const disconnected = await (await get('/')).text();
  expect(disconnected).not.toContain('We could not verify');
  expect(disconnected).toContain('Your AI apps can’t reach your gym until you connect your AimHarder account.');
});

test('a form from an old tab sends nothing once its step is over, and a connect form drawn for another person starts again', async () => {
  // D1 from another person's session: nothing reaches AimHarder.
  const other = await submit('/portal/aimharder', { participant: 'someone-else', setup: 'connect', username: email, password });
  expect([other.status, other.headers.get('location')]).toEqual([303, '/']);
  const unnamed = await submit('/portal/aimharder', { username: email, password });
  expect([unnamed.status, unnamed.headers.get('location')]).toEqual([303, '/']);
  expect(upstream.calls).toEqual([]);

  // D1 again after connecting (several gyms): on to the current step, nothing sent.
  expect((await connect('several.synthetic@example.invalid')).status).toBe(303);
  upstream.calls.length = 0;
  const again = await connect();
  expect([again.status, again.headers.get('location')]).toEqual([303, '/setup/app']);
  expect(upstream.calls).toEqual([]);

  // D3 from an old tab after the first app was authorized: to Settings, nothing saved.
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie);
  upstream.calls.length = 0;
  const late = await chooseGym({ defaultGym: 'south-training' });
  expect([late.status, late.headers.get('location')]).toEqual([303, '/']);
  expect(upstream.calls).toEqual([]);
  expect(await status()).toMatchObject({ selectedGym: { id: 'north-training' } });
});

test('administrators get the way into Administration under the three entries', async () => {
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie);
  const database = await portal.worker.getD1Database('AUTH_DB');
  await database.prepare(`UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture'`).run();
  const html = await (await get('/')).text();
  expect(html).toContain('<div class="group-body narrow-only"><a class="list-row" href="/admin">');
  expect(html).toContain('<div class="group-body wide-only"><a class="list-row" href="/admin/invitations">');
});

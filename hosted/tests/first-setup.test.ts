// First setup and the Settings index (#112) through the public Worker HTTP
// boundary, with a real account store, the real MCP SDK as the AI app and a
// synthetic AimHarder: where a person lands after signing in, that coming back
// resumes there without asking AimHarder, the gym choice, and the celebration
// once after the first authorized app.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { App, allowApp, chatgpt, hermes, registerApps, workerFetch } from './ai-apps-fixture.js';

const upstream = new SyntheticAimHarder();
let portal: Portal;
let cookie = '';
const email = 'lmoreno.synthetic@example.invalid';
const several = 'several.synthetic@example.invalid';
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
}, 60_000);
afterAll(async () => { await portal?.dispose(); });
// Every test starts as a person who just signed in for the first time: nothing saved, no app ever authorized.
beforeEach(async () => {
  upstream.accounts.set(email, { id: 4101, password, gyms: [north] });
  upstream.accounts.set(several, { id: 4102, password, gyms: [north, south] });
  const database = await portal.worker.getD1Database('AUTH_DB');
  await database.batch(['portal_mcp_grant', 'portal_mcp_revocation', 'oauthConsent', 'oauthAccessToken', 'oauthRefreshToken', 'portal_aimharder_connection']
    .map(table => database.prepare(`DELETE FROM ${table} WHERE userId='portal-fixture'`)));
  await database.prepare(`UPDATE portal_participant SET role='user' WHERE userId='portal-fixture'`).run();
});
afterEach(() => { expect(upstream.unexpected.splice(0)).toEqual([]); upstream.down = false; upstream.calls.length = 0; });

/** The participant signs in with this AimHarder account. */
async function enter(as = email) { await portal.link('portal-fixture', as); cookie = await portal.signIn(as); }
/** The gym step's form. */
const chooseGym = (fields: Record<string, string> = {}) => submit('/portal/aimharder/settings', { setup: 'gym', ...fields });
/** The celebration cookie for an app. */
const celebrating = (clientId: string) => ({ cookie: `${cookie}; portal_celebration=${clientId}` });

test('with one gym first setup is choosing the AI app, without a count, and coming back resumes there without asking AimHarder', async () => {
  await enter();
  upstream.calls.length = 0;
  // Also while AimHarder does not answer: the step is read from what is stored.
  upstream.down = true;
  for (const path of ['/', '/setup/gym']) expect(await lands(path), path).toBe('/setup/app');
  const choose = await (await get('/setup/app')).text();
  expect(steps(choose)).toBeUndefined();
  expect(choose).toContain('href="/setup/app/chatgpt"');
  const guide = await get('/setup/app/hermes');
  const guideHtml = await guide.text();
  expect(steps(guideHtml)).toBeUndefined();
  expect(guideHtml).toContain('href="/setup/app"');
  // The same guide as in Settings: the shared client ID is in config.yaml.
  expect(guideHtml).toContain(`client_id: &quot;${hermes.id}&quot;`);
  expect(guide.headers.get('content-security-policy')).toBe(csp({ script: true }));
  expect(upstream.calls).toEqual([]);
  upstream.down = false;
  // Saving Settings with one gym sends no gym and adds no gym step.
  expect((await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1' })).status).toBe(200);
  expect(await lands('/')).toBe('/setup/app');
});

test('with several gyms the gym comes first: it preselects nothing, refuses Continue without a choice and changes only the default', async () => {
  await enter(several);
  expect(await lands('/')).toBe('/setup/gym');
  const page = await get('/setup/gym');
  expect(page.headers.get('content-security-policy')).toBe(csp({ script: true }));
  const html = await page.text();
  expect(steps(html)).toBe('Step 1 of 2');
  expect(html).toContain('<option value="" selected disabled>Choose a gym</option>');
  expect(html).not.toMatch(/<option value="[a-z-]+" selected>/);
  expect(html).toContain('action="/portal/aimharder/settings"');
  expect(html).toContain(' novalidate>');

  // Continue without a choice: the field's error, and the first gym stays the default.
  const empty = await chooseGym();
  expect(empty.status).toBe(400);
  const emptyHtml = await empty.text();
  expect(emptyHtml).toContain('Choose a gym to continue.');
  expect(steps(emptyHtml)).toBe('Step 1 of 2');
  expect(await status()).toMatchObject({ selectedGym: { id: 'north-training' } });

  const chosen = await chooseGym({ defaultGym: 'south-training' });
  expect([chosen.status, chosen.headers.get('location')]).toEqual([303, '/setup/app']);
  expect(await status()).toMatchObject({ status: 'connected', selectedGym: { id: 'south-training' } });
  for (const path of ['/setup/app', '/setup/app/chatgpt']) expect(steps(await (await get(path)).text()), path).toBe('Step 2 of 2');

  // AimHarder not answering never holds the person here: the page says so and goes on.
  upstream.down = true;
  const down = await (await get('/setup/gym')).text();
  expect(down).toContain('AimHarder is not responding');
  expect(down).toContain('<a class="link" href="/setup/app">Continue');
});

test('the first app authorized is celebrated once over Settings, only while that app is authorized; forged, late and signed-out cookies show nothing', async () => {
  // A cookie nobody earned: without an authorization the person is still in onboarding.
  await enter();
  expect(await lands('/', celebrating(chatgpt.id))).toBe('/setup/app');

  let left: Response | undefined;
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie, response => { left = response; });
  // The cookie names the app that earned it.
  expect(left!.headers.getSetCookie().find(value => value.startsWith('portal_celebration='))).toBe(`portal_celebration=${chatgpt.id}; Path=/; Max-Age=1800; SameSite=Lax; HttpOnly`);
  for (const path of ['/setup/gym', '/setup/app', '/setup/app/hermes']) expect(await lands(path), path).toBe('/');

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

  // Without the cookie: the index alone, which opens the Account tab on wide screens before drawing.
  const index = await get('/');
  expect(index.headers.get('content-security-policy')).toBe(csp({ script: true }));
  const indexHtml = await index.text();
  expect(indexHtml).not.toContain('class="layer"');
  expect(indexHtml).toMatch(/<script src="\/assets\/settings-wide\.[0-9a-f]{12}\.js"><\/script>/);
  for (const href of ['/account', '/connections']) expect(indexHtml).toContain(`<a class="list-row" href="${href}">`);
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
  await enter();

  // Revoking every app keeps the person in Settings.
  expect((await submit(`/portal/connections/${hermes.id}/revoke`, {})).status).toBe(303);
  expect(await lands('/')).toBe('200 /');
});

test('the index knows from what the account remembers that AimHarder rejected the saved password, and does not celebrate over it', async () => {
  await enter();
  const later = async (extra?: Record<string, string>) => {
    upstream.calls.length = 0;
    const html = await (await get('/?later=1', extra)).text();
    // The index never asks AimHarder.
    expect(upstream.calls).toEqual([]);
    return html;
  };
  // «Not now» reaches Account and the AI apps before any app was authorized too.
  upstream.changePassword(email, 'synthetic-first-change-canary');
  await get('/account');
  expect(await later()).toContain('<a class="list-row" href="/account">');
  await enter();
  expect(await lands('/?later=1')).toBe('/setup/app');

  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie);
  // AimHarder not answering is not a rejection.
  upstream.down = true;
  expect(await (await get('/account')).text()).toContain('AimHarder is not responding');
  upstream.down = false;
  expect(await later()).not.toContain('AimHarder needs attention');

  upstream.changePassword(email, 'synthetic-changed-password-canary');
  await get('/account');
  const html = await later(celebrating(chatgpt.id));
  expect(html).toContain('AimHarder needs attention');
  expect(html).toContain('<a class="link" href="/">Sign in again');
  expect(html).toContain('<span class="row-attention">');
  expect(html).not.toContain('class="layer"');
  expect(html).toMatch(/<script src="\/assets\/settings-wide\.[0-9a-f]{12}\.js"><\/script>/);
  await enter();
  expect(await later()).not.toContain('AimHarder needs attention');
});

test('the gym form from an old tab saves nothing once first setup is over', async () => {
  await enter(several);
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie);
  upstream.calls.length = 0;
  const late = await chooseGym({ defaultGym: 'south-training' });
  expect([late.status, late.headers.get('location')]).toEqual([303, '/']);
  expect(upstream.calls).toEqual([]);
  expect(await status()).toMatchObject({ selectedGym: { id: 'north-training' } });
});

test('administrators get the way into Administration under the two entries', async () => {
  await enter();
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie);
  const database = await portal.worker.getD1Database('AUTH_DB');
  await database.prepare(`UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture'`).run();
  const html = await (await get('/')).text();
  expect(html).toContain('<div class="group-body narrow-only"><a class="list-row" href="/admin">');
  expect(html).toContain('<div class="group-body wide-only"><a class="list-row" href="/admin/invitations">');
});

// Settings › Account and the saved password AimHarder rejects, through the
// public Worker HTTP boundary with a real account store and a synthetic
// AimHarder: every state a person can reach, what each form answers, and that
// the AimHarder password never comes back in a page.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { allowApp, App, hermes, registerApps } from './ai-apps-fixture.js';
import { account } from '../src/messages/account.js';
import { access } from '../src/messages/access.js';

const upstream = new SyntheticAimHarder();
let portal: Portal;
let cookie = '';
const email = 'lmoreno.synthetic@example.invalid';
const password = 'synthetic-aimharder-password-canary';
const gyms = [
  { role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 },
  { role: 'client', gym: 'South Training', centre_url: 'south-training.aimharder.es', boid: 302 },
];

const get = (path: string, extra: Record<string, string> = {}) => portal.worker.dispatchFetch(origin + path, { headers: { cookie, ...extra }, redirect: 'manual' });
const submit = (path: string, fields: Record<string, string>, extra: Record<string, string> = {}) => portal.worker.dispatchFetch(origin + path, {
  method: 'POST', redirect: 'manual', headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded', ...extra }, body: new URLSearchParams(fields).toString(),
});
const status = async () => await (await get('/api/portal/aimharder')).json() as { status: string; selectedGym?: { id: string }; writeConfirmationPolicy?: { bookingCreation: boolean; activityPublication: boolean } };
/** The settings form's controls as the page renders them. */
const switchOf = (html: string, name: string) => new RegExp(`role="switch" name="${name}" value="true"( checked)?>`).exec(html)?.[1] === ' checked';
const selectedGym = (html: string) => /<option value="([^"]*)" selected>/.exec(html)?.[1];
/** The complete page CSP; only the settings form (no password on it) may load a script. */
const csp = (script: boolean) => `default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self';${script ? " script-src 'self';" : ''} form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;
/** Signs in with the synthetic account's current password. */
async function enter() { cookie = await portal.signIn(email); }

beforeAll(async () => { portal = await startPortal(upstream, 'account-pages-worker'); await registerApps(portal); }, 60_000);
afterAll(async () => { await portal?.dispose(); });
// Each test starts with the same synthetic account and no stored connection.
beforeEach(async () => {
  upstream.accounts.set(email, { id: 4101, password, gyms: [...gyms] });
  await portal.link('portal-fixture', email);
  await (await portal.worker.getD1Database('AUTH_DB')).prepare('DELETE FROM portal_aimharder_connection').run();
});
afterEach(() => { expect(upstream.unexpected.splice(0)).toEqual([]); upstream.down = false; upstream.failNextIdentity = 0; upstream.overrides.clear(); });

test('Account shows the AimHarder email, the gym and the confirmations, signing out and deletion; without a saved sign-in it leads to signing in', async () => {
  await enter();
  const response = await get('/account');
  const html = await response.text();
  expect(html).toContain(`<dt>Email</dt><dd>${email}</dd>`);
  expect(selectedGym(html)).toBe('north-training');
  expect(html).toContain('>South Training</option>');
  expect(switchOf(html, 'requireBookingConfirmation') && switchOf(html, 'requirePublicationConfirmation')).toBe(true);
  expect(html).toContain('action="/portal/sign-out"');
  expect(html).toContain('href="/account/delete"');
  expect(html).not.toContain(password);
  // The settings form shows Saving while it posts; the page where a password is typed loads no script.
  expect(html).toMatch(/<script src="\/assets\/pending\.[0-9a-f]{12}\.js" defer><\/script>/);
  expect(response.headers.get('content-security-policy')).toBe(csp(true));
  expect((await get('/sign-in')).headers.get('content-security-policy')).toBe(csp(false));

  // Signed in by the previous version, before this service kept a sign-in.
  await (await portal.worker.getD1Database('AUTH_DB')).prepare('DELETE FROM portal_aimharder_connection').run();
  for (const [path, next] of [['/account', '/sign-in?next=%2Faccount'], ['/connections', '/sign-in?next=%2Fconnections'], ['/', '/sign-in']] as const)
    expect([(await get(path)).status, (await get(path)).headers.get('location')], path).toEqual([303, next]);
});

test('saving settings answers Saved or Not saved itself, keeps the choices that were not saved, and never changes the stored ones on failure', async () => {
  await enter();
  const fields = { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'south-training', requirePublicationConfirmation: 'true' };
  const saved = await submit('/portal/aimharder/settings', fields);
  expect(saved.status).toBe(200);
  const savedHtml = await saved.text();
  expect(savedHtml).toContain('<p class="message-title">Settings saved</p>');
  expect(selectedGym(savedHtml)).toBe('south-training');
  expect([switchOf(savedHtml, 'requireBookingConfirmation'), switchOf(savedHtml, 'requirePublicationConfirmation')]).toEqual([false, true]);
  // Language and Theme on the answer go back to the page, which has no message: no URL can claim a save.
  expect(savedHtml).toContain('href="/lang/es?next=%2Faccount"');
  expect(await (await get('/account')).text()).not.toContain('Settings saved');
  expect(await status()).toMatchObject({ selectedGym: { id: 'south-training' }, writeConfirmationPolicy: { bookingCreation: false, activityPublication: true } });

  // AimHarder fails while saving but answers again: Not saved, with the choices as they were sent.
  upstream.failNextIdentity = 1;
  const notSaved = await submit('/portal/aimharder/settings', { ...fields, defaultGym: 'north-training', requireBookingConfirmation: 'true' });
  expect(notSaved.status).toBe(503);
  const notSavedHtml = await notSaved.text();
  expect(notSavedHtml).toContain('Settings not saved');
  expect(notSavedHtml).toContain('Nothing was saved. Try again in a few minutes.');
  expect(selectedGym(notSavedHtml)).toBe('north-training');
  expect(switchOf(notSavedHtml, 'requireBookingConfirmation')).toBe(true);
  expect(await status()).toMatchObject({ selectedGym: { id: 'south-training' }, writeConfirmationPolicy: { bookingCreation: false } });

  // AimHarder stays down: Not saved and E9b, without a settings form to fill in again.
  upstream.down = true;
  const down = await (await submit('/portal/aimharder/settings', fields)).text();
  expect(down).toContain('Settings not saved');
  expect(down).toContain('AimHarder is not responding');
  expect(down).not.toContain('action="/portal/aimharder/settings"');
  upstream.down = false;
  expect(await status()).toMatchObject({ selectedGym: { id: 'south-training' }, writeConfirmationPolicy: { bookingCreation: false } });
});

test('with one gym there is no default gym to choose, saving still works, and losing the saved gym asks for it again', async () => {
  // Connected with two gyms, North is saved as the default; then the account keeps North only.
  await enter();
  upstream.accounts.get(email)!.gyms = [gyms[0]!];
  const page = await (await get('/account')).text();
  expect(page).not.toContain('name="defaultGym"');
  expect(page).not.toContain('Default gym');
  expect(page).toContain(`<dt>Email</dt><dd>${email}</dd>`);
  // The form as the page draws it: no gym in it.
  const saved = await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', requireBookingConfirmation: 'true' });
  expect(saved.status).toBe(200);
  const savedHtml = await saved.text();
  expect(savedHtml).toContain('Settings saved');
  expect(savedHtml).not.toContain('name="defaultGym"');
  expect(await status()).toMatchObject({ status: 'connected', selectedGym: { id: 'north-training' }, writeConfirmationPolicy: { bookingCreation: true, activityPublication: false } });
  // Saving sent no gym, yet the default saved earlier is kept: when South comes back, North is still the default.
  upstream.accounts.get(email)!.gyms = [...gyms];
  expect(await status()).toMatchObject({ status: 'connected', selectedGym: { id: 'north-training' } });

  // E8 with one gym: the saved default is South, and the account now reaches only North.
  expect((await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'south-training' })).status).toBe(200);
  upstream.accounts.get(email)!.gyms = [gyms[0]!];
  const again = await (await get('/account')).text();
  expect(again).toContain('Choose your default gym again');
  expect(again).toContain('name="defaultGym"');
  expect(again).toContain('>North Training</option>');
});

test('a changed membership asks for the gym again, and an AimHarder that does not answer is never called a rejected password', async () => {
  await enter();
  const membership = upstream.accounts.get(email)!;
  // E8: the stored default gym (the first one, North) is gone.
  membership.gyms = [gyms[1]!, { role: 'client', gym: 'East Training', centre_url: 'east-training.aimharder.es', boid: 303 }];
  const again = await (await get('/account')).text();
  expect(again).toContain('Choose your default gym again');
  expect(again).toContain('<option value="" selected disabled>Choose a gym</option>');
  const missing = await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1' });
  expect(missing.status).toBe(422);
  expect(await missing.text()).toContain('Choose a gym to continue.');
  expect((await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'east-training' })).status).toBe(200);

  // E9b: not responding, too many requests, a maintenance page, another account behind the session.
  const maintenance = () => new Response('<html><body>Maintenance</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
  const refused = () => new Response('', { status: 429 });
  const otherAccount = () => Response.json({ data: [{ id: 9999, roles: gyms }] });
  const unavailable = () => new Response('', { status: 503 });
  for (const [answer, title] of [[unavailable, 'AimHarder is not responding'], [refused, 'Something went wrong'], [maintenance, 'Something went wrong'], [otherAccount, 'Something went wrong']] as const) {
    upstream.overrides.set('GET /api/whoami', answer);
    const html = await (await get('/account')).text();
    expect(html).toContain(title);
    expect(html).not.toContain('AimHarder needs attention');
    expect(html).not.toContain('action="/portal/aimharder/settings"');
    // The email, signing out and deletion stay at hand.
    for (const kept of [`<dd>${email}</dd>`, 'action="/portal/sign-out"', 'href="/account/delete"']) expect(html).toContain(kept);
    upstream.overrides.clear();
  }
});

test('a saved password AimHarder rejects: `/` asks for the new one with the email filled in, Not now leads to Settings and its notice, and signing in settles it', async () => {
  await enter();
  await allowApp(portal, new App(hermes.id, hermes.callback), cookie);
  upstream.changePassword(email, 'synthetic-changed-password');
  // Saving the settings is what finds out: not saved, and why.
  const notSaved = await (await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'south-training' })).text();
  expect(notSaved).toContain('Settings not saved');
  expect(notSaved).toContain('AimHarder needs attention');
  expect(notSaved).not.toContain('action="/portal/aimharder/settings"');

  const before = upstream.calls.length;
  const asked = await get('/');
  const html = await asked.text();
  // Reads what the account remembers, without contacting AimHarder.
  expect(upstream.calls.length).toBe(before);
  expect(asked.headers.get('content-security-policy')).toBe(csp(false));
  expect(html).toContain('AimHarder didn’t accept your saved password');
  expect(html).toContain(`value="${email}"`);
  expect(html).toContain('action="/portal/sign-in"');
  expect(html).toContain('href="/?later=1"');
  // Not now: Settings with its notice, whose action leads back to the form.
  const later = await (await get('/?later=1')).text();
  expect(later).toContain('AimHarder needs attention');
  expect(later).not.toContain('type="password"');
  expect(await (await get('/account')).text()).toContain('AimHarder needs attention');
  expect((await get('/connections')).status).toBe(200);

  // A failed attempt takes the warning's place and keeps «Not now».
  const wrong = await submit('/portal/sign-in', { rejected: '1', email, password: 'synthetic-still-wrong-canary' });
  const wrongHtml = await wrong.text();
  expect(wrong.status).toBe(401);
  expect(wrongHtml).toContain('We couldn’t sign you in');
  expect(wrongHtml).not.toContain('AimHarder didn’t accept your saved password');
  expect(wrongHtml).not.toContain('First time here?');
  expect(wrongHtml).toContain('href="/?later=1"');
  expect(wrongHtml).not.toContain('synthetic-still-wrong-canary');
  upstream.overrides.set('POST /api/login', () => new Response('', { status: 503 }));
  expect(await (await submit('/portal/sign-in', { rejected: '1', email, password: 'synthetic-changed-password' })).text()).toContain('AimHarder is not responding');
  upstream.overrides.clear();

  await enter();
  const settled = await (await get('/account')).text();
  expect(settled).not.toContain('AimHarder needs attention');
  expect(selectedGym(settled)).toBe('north-training');
  expect(await (await get('/')).text()).not.toContain('AimHarder needs attention');

  // A saved sign-in this service can no longer read is replaced the same way.
  await (await portal.worker.getD1Database('AUTH_DB')).prepare('UPDATE portal_aimharder_connection SET envelope = ?').bind('not-an-envelope').run();
  const unreadable = await (await get('/account')).text();
  expect(unreadable).toContain('Something went wrong');
  expect(unreadable).toContain('href="/account/delete"');
  await enter();
  expect(await (await get('/account')).text()).toContain(`<dd>${email}</dd>`);
});

test('every text in Spanish says «gimnasio» and «apps de IA», never «box», «clientes MCP» or «borrar»', async () => {
  await enter();
  const html = await (await get('/account', { cookie: `${cookie}; portal_lang=es` })).text();
  expect(html).toContain('Gimnasio predeterminado');
  // The gyms here are named «… Training», so «box» could only come from a text.
  for (const text of [html, JSON.stringify(account('es')), JSON.stringify(access('es'))]) expect(text).not.toMatch(/\bbox\b|clientes MCP|borra/i);
});

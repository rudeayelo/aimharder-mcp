// The AimHarder connection in Settings, through the public Worker HTTP
// boundary with a real account store and a synthetic AimHarder: every state a
// person can reach, what each form answers, and that the AimHarder password
// never comes back in a page.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { brand } from '../src/brand.js';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';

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
/** The connection form's controls as the page renders them. */
const switchOf = (html: string, name: string) => new RegExp(`role="switch" name="${name}" value="true"( checked)?>`).exec(html)?.[1] === ' checked';
const selectedGym = (html: string) => /<option value="([^"]*)" selected>/.exec(html)?.[1];
/** The complete page CSP; only the settings form (no password on it) may load a script. */
const csp = (script: boolean) => `default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self';${script ? " script-src 'self';" : ''} form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;

/** Connects the participant's AimHarder account from the Settings form. */
async function connectAs(username = email, secret = password) {
  const response = await submit('/portal/aimharder', { participant: 'portal-fixture', username, password: secret });
  expect(response.status).toBe(303);
}

beforeAll(async () => {
  portal = await startPortal(upstream, 'aimharder-connection-pages-worker');
  cookie = await portal.signIn('participant@example.invalid');
}, 60_000);
afterAll(async () => { await portal?.dispose(); });
// Each test starts with the same synthetic accounts and no stored connection.
beforeEach(async () => {
  upstream.accounts.set(email, { id: 4101, password, gyms: [...gyms] });
  upstream.accounts.set('other-account.synthetic@example.invalid', { id: 4102, password: 'synthetic-other-password', gyms: [gyms[1]!, gyms[0]!] });
  upstream.accounts.set('no-gym.synthetic@example.invalid', { id: 4103, password: 'synthetic-no-gym-password', gyms: [] });
  await portal.worker.dispatchFetch(`${origin}/api/portal/aimharder/disconnect`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: '{}' });
});
afterEach(() => { expect(upstream.unexpected.splice(0)).toEqual([]); upstream.down = false; upstream.failNextIdentity = 0; upstream.overrides.clear(); });

test('connecting from Settings tells each failure apart, keeps only the email, and saves the first of several gyms as the default', async () => {
  const notConnectedPage = await get('/aimharder');
  expect(notConnectedPage.headers.get('content-security-policy')).toBe(csp(false));
  const notConnected = await notConnectedPage.text();
  expect(notConnected).toContain('Your AI apps stay authorized.');
  expect(notConnected).toContain('action="/portal/aimharder"');
  expect(notConnected).toContain('<input type="hidden" name="participant" value="portal-fixture">');
  expect(notConnected).not.toContain('<script');
  // Sub-pages need a connection; the update-password page is gone.
  for (const path of ['/aimharder/reconnect', '/aimharder/replace', '/aimharder/disconnect']) expect((await get(path)).headers.get('location'), path).toBe('/aimharder');
  expect((await get('/aimharder/password')).status).toBe(404);

  const connect = (fields: Record<string, string>) => submit('/portal/aimharder', { participant: 'portal-fixture', ...fields });
  // D4a: AimHarder rejects the email and password; the field says so.
  const rejected = await connect({ username: email, password: 'synthetic-wrong-password-canary' });
  expect(rejected.status).toBe(503);
  const rejectedHtml = await rejected.text();
  expect(rejectedHtml).toContain('AimHarder didn’t accept this email and password.');
  expect(rejectedHtml).toContain('aria-invalid="true"');
  expect(rejectedHtml).toContain(`value="${email}"`);
  expect(rejectedHtml).not.toContain('synthetic-wrong-password-canary');
  // D4b: AimHarder does not respond.
  upstream.down = true;
  const unavailable = await (await connect({ username: email, password })).text();
  expect(unavailable).toContain('AimHarder isn’t responding');
  expect(unavailable).toContain('Nothing was saved. Try again in a few minutes.');
  expect(unavailable).not.toContain(password);
  upstream.down = false;
  // D4c: the account has no gym this service can use.
  const noGym = await (await connect({ username: 'no-gym.synthetic@example.invalid', password: 'synthetic-no-gym-password' })).text();
  expect(noGym).toContain('No gym we can use');
  expect(noGym).not.toContain('synthetic-no-gym-password');
  expect((await status()).status).toBe('not-connected');

  // Several gyms: the first one AimHarder returns becomes the default.
  const connected = await connect({ username: email, password });
  expect([connected.status, connected.headers.get('location')]).toEqual([303, '/aimharder']);
  expect(await status()).toMatchObject({ status: 'connected', selectedGym: { id: 'north-training' }, writeConfirmationPolicy: { bookingCreation: true, activityPublication: true } });
  const settings = await get('/aimharder');
  const html = await settings.text();
  expect(html).toContain(`<dt>Email</dt><dd>${email}</dd>`);
  expect(selectedGym(html)).toBe('north-training');
  expect(html).toContain('>South Training</option>');
  expect(switchOf(html, 'requireBookingConfirmation') && switchOf(html, 'requirePublicationConfirmation')).toBe(true);
  for (const href of ['/aimharder/replace', '/aimharder/disconnect']) expect(html).toContain(`href="${href}"`);
  expect(html).not.toContain('Update AimHarder password');
  expect(html).toContain(`Your AimHarder account will be unlinked from your ${brand.name} account.`);
  expect(html).not.toContain(password);
  // The settings form shows Saving while it posts; it is the only page here with a script.
  expect(html).toMatch(/<script src="\/assets\/pending\.[0-9a-f]{12}\.js" defer><\/script>/);
  expect(settings.headers.get('content-security-policy')).toBe(csp(true));
  // Pages where a password is typed, and the confirmation, load no script.
  for (const path of ['/aimharder/replace', '/aimharder/disconnect']) {
    const response = await get(path);
    expect(response.headers.get('content-security-policy'), path).toBe(csp(false));
    expect(await response.text(), path).not.toContain('<script');
  }

  // D4d: connecting again while a connection exists changes nothing.
  const again = await connect({ username: 'other-account.synthetic@example.invalid', password: 'synthetic-other-password' });
  expect(again.status).toBe(409);
  const againHtml = await again.text();
  expect(againHtml).toContain('AimHarder is already connected');
  expect(againHtml).not.toContain('synthetic-other-password');
  expect(await status()).toMatchObject({ selectedGym: { id: 'north-training' } });
});

test('saving settings answers Saved or Not saved itself, keeps the choices that were not saved, and never changes the stored ones on failure', async () => {
  await connectAs();
  const fields = { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'south-training', requirePublicationConfirmation: 'true' };
  const saved = await submit('/portal/aimharder/settings', fields);
  expect(saved.status).toBe(200);
  const savedHtml = await saved.text();
  expect(savedHtml).toContain('<p class="message-title">Settings saved</p>');
  expect(selectedGym(savedHtml)).toBe('south-training');
  expect([switchOf(savedHtml, 'requireBookingConfirmation'), switchOf(savedHtml, 'requirePublicationConfirmation')]).toEqual([false, true]);
  // Language and Theme on the answer go back to the page, which has no message: no URL can claim a save.
  expect(savedHtml).toContain('href="/lang/es?next=%2Faimharder"');
  expect(await (await get('/aimharder')).text()).not.toContain('Settings saved');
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
  await connectAs();
  upstream.accounts.get(email)!.gyms = [gyms[0]!];
  const page = await (await get('/aimharder')).text();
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
  const again = await (await get('/aimharder')).text();
  expect(again).toContain('Choose your default gym again');
  expect(again).toContain('name="defaultGym"');
  expect(again).toContain('>North Training</option>');
});

test('a changed membership asks for the gym again, and a sign-in AimHarder stops accepting leaves only the repair actions', async () => {
  await connectAs();
  const account = upstream.accounts.get(email)!;
  // E8: the stored default gym (the first one, North) is gone.
  account.gyms = [gyms[1]!, { role: 'client', gym: 'East Training', centre_url: 'east-training.aimharder.es', boid: 303 }];
  const again = await (await get('/aimharder')).text();
  expect(again).toContain('Choose your default gym again');
  expect(again).toContain('Your gym memberships changed. Your AimHarder sign-in is kept.');
  expect(again).toContain('<option value="" selected disabled>Choose a gym</option>');
  const missing = await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1' });
  expect(missing.status).toBe(422);
  expect(await missing.text()).toContain('Choose a gym to continue.');
  expect((await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'east-training' })).status).toBe(200);

  // E9b: AimHarder not responding is not a rejection: Replace account and Disconnect, no dialog.
  upstream.down = true;
  const down = await (await get('/aimharder')).text();
  expect(down).toContain('AimHarder is not responding');
  expect(down).not.toContain('role="dialog"');
  upstream.down = false;
  // Nothing was rejected: the dialog's own address leads to the connection.
  expect((await get('/aimharder/reconnect')).headers.get('location')).toBe('/aimharder');

  // E9a: AimHarder rejects the stored sign-in. Saving the settings is what finds out first: not saved,
  // and the reconnect dialog over the page, with the notice beneath it.
  upstream.changePassword(email, 'synthetic-changed-password');
  const notSaved = await (await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'east-training' })).text();
  expect(notSaved).toContain('<div class="shell" inert>');
  expect(notSaved.slice(0, notSaved.indexOf('role="dialog"'))).toContain('Settings not saved');
  expect(notSaved.slice(notSaved.indexOf('role="dialog"'))).toContain('action="/portal/aimharder/password"');
  expect(notSaved).not.toContain('action="/portal/aimharder/settings"');
  // The page opens with the reconnect dialog over its repair actions.
  const rejected = await get('/aimharder');
  expect(rejected.status).toBe(200);
  expect(rejected.headers.get('content-security-policy')).toBe(csp(false));
  const rejectedHtml = await rejected.text();
  const dialog = (html: string) => html.slice(html.indexOf('role="dialog"'));
  expect(rejectedHtml).toContain('<div class="shell" inert>');
  expect(dialog(rejectedHtml)).toContain('AimHarder did not accept your sign-in');
  expect(dialog(rejectedHtml)).toContain('If you changed your AimHarder password, enter the new one.');
  expect(dialog(rejectedHtml)).toContain(`<dt>AimHarder email</dt><dd>${email}</dd>`);
  expect(dialog(rejectedHtml)).toContain('action="/portal/aimharder/password"');
  expect(dialog(rejectedHtml)).toContain('type="password"');
  expect(dialog(rejectedHtml)).toContain('>Reconnect</span></button>');
  expect(dialog(rejectedHtml)).toContain('href="/aimharder?later=1"');
  expect(dialog(rejectedHtml)).toContain('>Not now</span></a>');
  // It names the participant it was drawn for, as the connect form does.
  expect(dialog(rejectedHtml)).toContain('<input type="hidden" name="participant" value="portal-fixture">');
  expect(rejectedHtml).not.toContain('<script');
  for (const html of [down, rejectedHtml]) {
    expect(html).not.toContain('action="/portal/aimharder/settings"');
    expect(html).not.toContain('href="/aimharder/password"');
    for (const href of ['/aimharder/replace', '/aimharder/disconnect']) expect(html).toContain(`href="${href}"`);
  }
  // Not now: the page with its notice, whose action opens the dialog again.
  const later = await (await get('/aimharder?later=1')).text();
  expect(later).not.toContain('role="dialog"');
  expect(later).toContain('AimHarder did not accept your sign-in');
  expect(later).toContain('<a class="link" href="/aimharder/reconnect">Reconnect');
  // The dialog's own address reads what the account remembers, without contacting AimHarder.
  const before = upstream.calls.length;
  const own = await get('/aimharder/reconnect');
  expect(upstream.calls.length).toBe(before);
  const ownHtml = await own.text();
  expect(dialog(ownHtml)).toContain('action="/portal/aimharder/password"');
  expect(dialog(ownHtml)).toContain(`<dd>${email}</dd>`);
  expect(ownHtml).not.toContain('<script');

  // A dialog drawn for someone else (another person signed in on this browser since), or a form
  // without its participant, sends nothing to AimHarder and starts again.
  const beforeForeign = upstream.calls.length;
  for (const fields of [{ participant: 'another-participant', password: 'synthetic-changed-password' }, { password: 'synthetic-changed-password' }]) {
    const foreign = await submit('/portal/aimharder/password', fields);
    expect([foreign.status, foreign.headers.get('location')]).toEqual([303, '/']);
  }
  expect(upstream.calls.length).toBe(beforeForeign);
  // A password AimHarder does not accept, then AimHarder not responding: said inside the dialog, the field empty again each time.
  const wrong = await (await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-still-wrong-canary' })).text();
  expect(dialog(wrong)).toContain('AimHarder didn’t accept this password.');
  expect(dialog(wrong)).toContain('aria-invalid="true"');
  expect(wrong).not.toContain('synthetic-still-wrong-canary');
  expect(wrong).toContain('href="/lang/es?next=%2Faimharder%2Freconnect"');
  upstream.down = true;
  const notResponding = await (await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-changed-password' })).text();
  expect(dialog(notResponding)).toContain('Password not updated');
  expect(dialog(notResponding)).toContain('AimHarder is not responding. Nothing was changed. Try again later.');
  expect(notResponding).not.toContain('synthetic-changed-password');
  upstream.down = false;
  // A success returns to the connection page with its result, and the dialog is gone.
  const updated = await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-changed-password' });
  expect(updated.status).toBe(200);
  const updatedHtml = await updated.text();
  expect(updatedHtml).toContain('AimHarder password updated');
  expect(updatedHtml).not.toContain('role="dialog"');
  expect(selectedGym(updatedHtml)).toBe('east-training');
  expect(updatedHtml).not.toContain('synthetic-changed-password');
  expect((await get('/aimharder/reconnect')).headers.get('location')).toBe('/aimharder');

  // In Spanish.
  upstream.changePassword(email, 'synthetic-spanish-password');
  const spanish = dialog(await (await get('/aimharder', { cookie: `${cookie}; portal_lang=es` })).text());
  for (const text of ['AimHarder no ha aceptado tu acceso', 'Si has cambiado tu contraseña de AimHarder, escribe la nueva.', '>Reconectar<', '>Ahora no<']) expect(spanish).toContain(text);
  upstream.changePassword(email, 'synthetic-changed-password');

  // Memberships drop the saved gym while the password is outdated: the verified password is still
  // saved, and the page asks for the gym again instead of blaming AimHarder.
  upstream.accounts.get(email)!.gyms = [gyms[0]!, gyms[1]!];
  upstream.changePassword(email, 'synthetic-third-password');
  const stale = await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-third-password' });
  expect(stale.status).toBe(200);
  const staleHtml = await stale.text();
  expect(staleHtml).toContain('AimHarder password updated');
  expect(staleHtml).toContain('Choose your default gym again');
  expect(staleHtml).not.toContain('not responding');
  expect((await status()).status).toBe('selection-required');
});

test('replacing the account verifies it first, keeps only the email after a failure, and makes its first gym the default', async () => {
  await connectAs();
  const page = await (await get('/aimharder/replace')).text();
  expect(page).toContain('Verifies the other account first. AI apps stay authorized.');
  expect(page).toContain('action="/portal/aimharder/replace"');
  expect(page).not.toContain('<script');
  const replace = (fields: Record<string, string>) => submit('/portal/aimharder/replace', fields);
  const rejected = await (await replace({ username: 'other-account.synthetic@example.invalid', password: 'synthetic-replace-canary' })).text();
  expect(rejected).toContain('AimHarder didn’t accept this email and password.');
  expect(rejected).toContain('value="other-account.synthetic@example.invalid"');
  expect(rejected).not.toContain('synthetic-replace-canary');
  expect(await (await replace({ username: 'no-gym.synthetic@example.invalid', password: 'synthetic-no-gym-password' })).text()).toContain('No gym we can use');
  expect(await status()).toMatchObject({ selectedGym: { id: 'north-training' } });
  const replaced = await replace({ username: 'other-account.synthetic@example.invalid', password: 'synthetic-other-password' });
  expect(replaced.status).toBe(200);
  const html = await replaced.text();
  expect(html).toContain('AimHarder account replaced');
  expect(html).toContain('<dd>other-account.synthetic@example.invalid</dd>');
  expect(selectedGym(html)).toBe('south-training');
  expect(html).not.toContain('synthetic-other-password');
});

test('disconnecting asks first, says both confirmations go back to on, and they do', async () => {
  await connectAs();
  expect((await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'north-training' })).status).toBe(200);
  expect(await status()).toMatchObject({ writeConfirmationPolicy: { bookingCreation: false, activityPublication: false } });
  const confirm = await get('/aimharder/disconnect');
  expect(confirm.status).toBe(200);
  const html = await confirm.text();
  expect(html).toContain('role="dialog" aria-modal="true"');
  expect(html).toContain('Disconnect AimHarder?');
  expect(html).toContain('resets both confirmations to on');
  expect(html).toContain('action="/portal/aimharder/disconnect"');
  expect(html).toContain('href="/aimharder"');
  // Opening the confirmation changes nothing.
  expect((await status()).status).toBe('connected');
  const disconnected = await submit('/portal/aimharder/disconnect', {});
  expect([disconnected.status, disconnected.headers.get('location')]).toEqual([303, '/aimharder']);
  expect(await (await get('/aimharder')).text()).toContain('Your AI apps stay authorized.');
  await connectAs();
  expect(await status()).toMatchObject({ writeConfirmationPolicy: { bookingCreation: true, activityPublication: true } });
});

test('every connection text in Spanish says «gimnasio» and «apps de IA», never «box» or «clientes MCP»', async () => {
  await connectAs();
  const spanish = { cookie: `${cookie}; portal_lang=es` };
  const pages = await Promise.all(['/aimharder', '/aimharder/replace', '/aimharder/disconnect'].map(async path => (await get(path, spanish)).text()));
  expect(pages[0]).toContain('Gimnasio predeterminado');
  expect(pages[0]).toContain('Las cancelaciones y eliminaciones siempre piden confirmación.');
  // The gyms here are named «… Training», so «box» could only come from a text.
  for (const html of pages) expect(html).not.toMatch(/\bbox\b|clientes MCP|borrad/i);
  const { aimharderConnection } = await import('../src/messages/aimharder-connection.js');
  expect(JSON.stringify(aimharderConnection('es'))).not.toMatch(/\bbox\b|clientes MCP|borra/i);
});

test('answers AimHarder did not reject never blame the password, and an unreadable answer keeps every repair action', async () => {
  const maintenance = () => new Response('<html><body>Maintenance</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
  const refused = () => new Response('', { status: 429 });
  const otherAccount = () => Response.json({ data: [{ id: 9999, roles: gyms }] });
  const blamesPassword = (html: string) => /didn’t accept|did not accept/.test(html);
  const connect = () => submit('/portal/aimharder', { participant: 'portal-fixture', username: email, password });

  // Connect (D4): too many requests and a different account behind the session are not a rejected password.
  for (const [path, answer] of [['POST /api/login', refused], ['GET /api/whoami', otherAccount]] as const) {
    upstream.overrides.set(path, answer);
    const html = await (await connect()).text();
    expect(blamesPassword(html), path).toBe(false);
    expect(html, path).toContain('Connection not saved');
    upstream.overrides.clear();
  }
  expect((await status()).status).toBe('not-connected');

  await connectAs();
  // The status page: a maintenance page instead of JSON, a refusal, another account. Each keeps Manage and Disconnect.
  for (const [path, answer] of [['GET /api/whoami', maintenance], ['GET /api/whoami', otherAccount]] as const) {
    upstream.overrides.set(path, answer);
    const html = await (await get('/aimharder')).text();
    expect(blamesPassword(html), path).toBe(false);
    expect(html, path).toContain('Something went wrong');
    for (const href of ['/aimharder/replace', '/aimharder/disconnect']) expect(html, path).toContain(`href="${href}"`);
    expect(html, path).not.toContain('role="dialog"');
    expect(html, path).not.toContain('action="/portal/aimharder/settings"');
    upstream.overrides.clear();
  }
  upstream.changePassword(email, 'synthetic-changed-password');
  upstream.overrides.set('POST /api/login', refused);
  const restricted = await (await get('/aimharder')).text();
  expect(blamesPassword(restricted)).toBe(false);
  expect(restricted).toContain('href="/aimharder/disconnect"');
  // A refusal is not a rejection: no reconnect dialog.
  expect(restricted).not.toContain('role="dialog"');
  // Reconnecting: a refused or mismatched sign-in leaves the password untouched, without saying it was wrong.
  const update = await (await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-changed-password' })).text();
  expect(blamesPassword(update)).toBe(false);
  expect(update).toContain('Password not updated');
  upstream.overrides.clear();
  upstream.overrides.set('GET /api/whoami', otherAccount);
  const mismatch = await (await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-changed-password' })).text();
  expect(blamesPassword(mismatch)).toBe(false);
  expect(mismatch).toContain('Password not updated');
});

test('a stored connection that cannot be decrypted can still be disconnected', async () => {
  await connectAs();
  const database = await portal.worker.getD1Database('AUTH_DB');
  await database.prepare('UPDATE portal_aimharder_connection SET envelope = ?').bind('not-an-envelope').run();
  const confirm = await get('/aimharder/disconnect');
  expect(confirm.status).toBe(200);
  expect(await confirm.text()).toContain('action="/portal/aimharder/disconnect"');
  const disconnected = await submit('/portal/aimharder/disconnect', {});
  expect(disconnected.headers.get('location')).toBe('/aimharder');
  expect((await status()).status).toBe('not-connected');
});

test('a confirmation turned off survives a password update and a replacement', async () => {
  await connectAs();
  const policy = async () => (await status()).writeConfirmationPolicy;
  expect((await submit('/portal/aimharder/settings', { bookingConfirmationPresent: '1', publicationConfirmationPresent: '1', defaultGym: 'north-training', requirePublicationConfirmation: 'true' })).status).toBe(200);
  expect(await policy()).toEqual({ bookingCreation: false, activityPublication: true });
  upstream.changePassword(email, 'synthetic-changed-password');
  expect((await submit('/portal/aimharder/password', { participant: 'portal-fixture', password: 'synthetic-changed-password' })).status).toBe(200);
  expect(await policy()).toEqual({ bookingCreation: false, activityPublication: true });
  expect((await submit('/portal/aimharder/replace', { username: 'other-account.synthetic@example.invalid', password: 'synthetic-other-password' })).status).toBe(200);
  expect(await policy()).toEqual({ bookingCreation: false, activityPublication: true });
});

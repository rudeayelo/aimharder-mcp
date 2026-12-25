// Every AimHarder connection state in a real Chromium, reached the way a
// person reaches it (a stored connection, a synthetic AimHarder, a submitted
// form): text contrast in Light and Dark, a focus indicator on every
// focusable element, and 200% text on a 320px phone in Spanish.
// With PORTAL_SCREENSHOTS=<directory> it also saves a screenshot of every
// state, mobile and desktop, Light and Dark, English and Spanish.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { focusWalk, lowContrast, overflowProblems } from './browser-checks.js';

const shots = process.env.PORTAL_SCREENSHOTS;
const candidates = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
const upstream = new SyntheticAimHarder();
const email = 'lmoreno.synthetic@example.invalid';
const password = 'synthetic-aimharder-password';
const gyms = [
  { role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 },
  { role: 'client', gym: 'South Training', centre_url: 'south-training.aimharder.es', boid: 302 },
];
let portal: Portal;
let browser: Browser;
let cookie = '';

beforeAll(async () => {
  const executablePath = process.env.KETTLE_CHROMIUM ?? candidates.find(candidate => existsSync(candidate));
  if (!executablePath) throw new Error('No Chromium found; set KETTLE_CHROMIUM to a Chromium or Chrome executable');
  portal = await startPortal(upstream, 'aimharder-connection-browser-worker');
  cookie = await portal.signIn('participant@example.invalid');
  browser = await chromium.launch({ executablePath });
  if (shots) await mkdir(shots, { recursive: true });
}, 60_000);
afterAll(async () => { await browser?.close(); await portal?.dispose(); expect(upstream.unexpected).toEqual([]); });

const post = (path: string, fields: Record<string, string>) => portal.worker.dispatchFetch(origin + path, {
  method: 'POST', redirect: 'manual', headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(),
});
/** Same synthetic accounts and no stored connection. */
async function reset() {
  upstream.down = false; upstream.failNextIdentity = 0;
  upstream.accounts.set(email, { id: 4101, password, gyms: [...gyms] });
  upstream.accounts.set('other-account.synthetic@example.invalid', { id: 4102, password: 'synthetic-other-password', gyms: [gyms[1]!] });
  upstream.accounts.set('no-gym.synthetic@example.invalid', { id: 4103, password: 'synthetic-no-gym-password', gyms: [] });
  await portal.worker.dispatchFetch(`${origin}/api/portal/aimharder/disconnect`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: '{}' });
}
async function connected() {
  await reset();
  expect((await post('/portal/aimharder', { participant: 'portal-fixture', username: email, password })).status).toBe(303);
}
/** Connected, and AimHarder now rejects the stored password. */
async function rejected() {
  await connected();
  upstream.changePassword(email, 'synthetic-changed-password');
}
/** The reconnect dialog's controls, in Tab order: the password, Reconnect, Not now. */
const reconnectKeys = ['password]', 'Reconnect]', '/aimharder?later=1]'];

type State = { name: string; path: string; prepare: () => Promise<void>; act?: (page: Page) => Promise<void> };
const fill = async (page: Page, fields: Record<string, string>, then: string) => {
  for (const [selector, value] of Object.entries(fields)) await page.fill(selector, value);
  // A layer's form when one is open: the page beneath it is inert.
  await page.locator('.layer form button[type="submit"], .shell:not([inert]) form button[type="submit"]').first().click();
  // The answer is a new page; the selector is not on the page that was submitted.
  await page.waitForSelector(then);
};
const states: State[] = [
  { name: 'f5-not-connected', path: '/aimharder', prepare: reset },
  { name: 'd4a-rejected', path: '/aimharder', prepare: reset, act: page => fill(page, { '#connect-username': email, '#connect-password': 'synthetic-wrong-password' }, '[aria-invalid="true"]') },
  { name: 'd4b-not-responding', path: '/aimharder', prepare: reset, act: async page => { upstream.down = true; await fill(page, { '#connect-username': email, '#connect-password': password }, '.message'); } },
  { name: 'd4c-no-gym', path: '/aimharder', prepare: reset, act: page => fill(page, { '#connect-username': 'no-gym.synthetic@example.invalid', '#connect-password': 'synthetic-no-gym-password' }, '.message--error') },
  // Another tab connected while this one still showed the form.
  { name: 'd4d-already-connected', path: '/aimharder', prepare: reset, act: async page => {
    expect((await post('/portal/aimharder', { participant: 'portal-fixture', username: email, password })).status).toBe(303);
    await fill(page, { '#connect-username': 'other-account.synthetic@example.invalid', '#connect-password': 'synthetic-other-password' }, '.message');
  } },
  { name: 'e7-connected', path: '/aimharder', prepare: connected },
  // One gym: nothing to choose, no default gym select.
  { name: 'e7-one-gym', path: '/aimharder', prepare: async () => { await connected(); upstream.accounts.get(email)!.gyms = [gyms[0]!]; } },
  { name: 'e8-choose-gym-again', path: '/aimharder', prepare: async () => {
    await connected();
    upstream.accounts.get(email)!.gyms = [gyms[1]!, { role: 'client', gym: 'East Training', centre_url: 'east-training.aimharder.es', boid: 303 }];
  } },
  // E9a: the reconnect dialog over the connection page; after «Not now», the page with its notice.
  { name: 'e9a-reconnect', path: '/aimharder', prepare: rejected },
  { name: 'e9a-reconnect-rejected', path: '/aimharder', prepare: rejected, act: page => fill(page, { '#reconnect-password': 'synthetic-wrong-password' }, '[aria-invalid="true"]') },
  { name: 'e9a-reconnect-not-responding', path: '/aimharder', prepare: rejected, act: async page => { upstream.down = true; await fill(page, { '#reconnect-password': 'synthetic-changed-password' }, '.layer .message--error'); } },
  { name: 'e9a-reconnected', path: '/aimharder', prepare: rejected, act: page => fill(page, { '#reconnect-password': 'synthetic-changed-password' }, '.message--success') },
  // Saving the settings is what finds the rejection: not saved beneath, the dialog over it.
  { name: 'e9a-reconnect-after-save', path: '/aimharder', prepare: connected, act: async page => { upstream.changePassword(email, 'synthetic-changed-password'); await fill(page, {}, '.layer #reconnect-password'); } },
  { name: 'e9a-not-now', path: '/aimharder', prepare: rejected, act: async page => { await page.click('.layer a[href="/aimharder?later=1"]'); await page.waitForSelector('a[href="/aimharder/reconnect"]'); } },
  { name: 'e9b-not-responding', path: '/aimharder', prepare: async () => { await connected(); upstream.down = true; } },
  { name: 'e12-saving', path: '/aimharder', prepare: connected, act: async page => {
    // The page as it stands while the save is on its way: a listener after the page's own keeps the
    // form from leaving (a held navigation would freeze the page for Playwright) and records whether
    // the page's script had already stopped each press.
    await page.evaluate(() => addEventListener('submit', event => {
      ((window as unknown as { presses?: boolean[] }).presses ??= []).push(event.defaultPrevented);
      event.preventDefault();
    }));
    await page.click('form button[type="submit"]');
    await page.click('form button[type="submit"]');
    expect(await page.evaluate(() => (window as unknown as { presses: boolean[] }).presses), 'the second press is stopped').toEqual([false, true]);
    expect(await page.locator('form button[aria-busy="true"] svg.spinner').count()).toBe(1);
  } },
  { name: 'e12-saved', path: '/aimharder', prepare: connected, act: page => fill(page, {}, '.message--success') },
  { name: 'e12-not-saved', path: '/aimharder', prepare: connected, act: async page => { upstream.failNextIdentity = 1; await fill(page, {}, '.message--error'); } },
  { name: 'e11-replace', path: '/aimharder/replace', prepare: connected },
  { name: 'e11-rejected', path: '/aimharder/replace', prepare: connected, act: page => fill(page, { '#replace-username': 'other-account.synthetic@example.invalid', '#replace-password': 'synthetic-wrong-password' }, '[aria-invalid="true"]') },
  { name: 'e11-replaced', path: '/aimharder/replace', prepare: connected, act: page => fill(page, { '#replace-username': 'other-account.synthetic@example.invalid', '#replace-password': 'synthetic-other-password' }, '.message--success') },
  { name: 'f4-disconnect', path: '/aimharder/disconnect', prepare: connected },
];

type Options = { theme?: 'light' | 'dark'; locale?: 'en' | 'es'; width?: number; textScale?: number };
async function open(state: State, options: Options = {}): Promise<{ page: Page; context: BrowserContext; done(): Promise<void> }> {
  await state.prepare();
  const width = options.width ?? 1440;
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 800 : 900 } });
  await context.route('**/*', async route => {
    const request = route.request();
    const body = request.postDataBuffer();
    const response = await portal.worker.dispatchFetch(request.url(), { method: request.method(), headers: await request.allHeaders(), redirect: 'manual', ...(body ? { body } : {}) });
    const headers = Object.fromEntries([...response.headers].filter(([name]) => name !== 'set-cookie'));
    await route.fulfill({ status: response.status, headers, body: Buffer.from(await response.arrayBuffer()) });
  });
  await context.addCookies([
    ...(options.theme ? [{ name: 'portal_theme', value: options.theme }] : []),
    ...(options.locale ? [{ name: 'portal_lang', value: options.locale }] : []),
    ...cookie.split('; ').map(pair => { const [name, ...value] = pair.split('='); return { name: name!, value: value.join('=') }; }),
  ].map(entry => ({ ...entry, url: origin })));
  const page = await context.newPage();
  if (options.textScale) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 * options.textScale, fixed: 13 * options.textScale } });
  }
  await page.goto(origin + state.path);
  await page.evaluate(() => document.fonts.ready);
  await state.act?.(page);
  return { page, context, async done() {
    await context.close();
    upstream.down = false;
  } };
}

test('every connection state meets WCAG AA contrast in Light and Dark, and saving shows a busy Save that cannot send twice', async () => {
  for (const state of states) for (const theme of ['light', 'dark'] as const) {
    const { page, done } = await open(state, { theme });
    expect(await page.locator('h1').count(), state.name).toBe(1);
    expect(await lowContrast(page), `${theme} ${state.name}`).toEqual([]);
    await done();
  }
  expect(upstream.calls.filter(call => call === 'GET /api/whoami').length).toBeGreaterThan(0);
}, 240_000);

test('every focusable element of every connection state shows a focus indicator when reached by keyboard, and the disconnect and reconnect layers keep the keyboard inside them', async () => {
  for (const state of states) {
    const { page, done } = await open(state);
    const seen = await focusWalk(page);
    // The disconnect confirmation and the reconnect dialog keep the keyboard in their layer: the page beneath is inert.
    if (state.name === 'f4-disconnect') expect(seen.map(focused => focused.key.split('[')[1]), state.name).toEqual(['Disconnect]', '/aimharder]']);
    else if (['e9a-reconnect', 'e9a-reconnect-rejected', 'e9a-reconnect-not-responding', 'e9a-reconnect-after-save'].includes(state.name)) expect(seen.map(focused => focused.key.split('[')[1]), state.name).toEqual(reconnectKeys);
    else expect(seen.length, state.name).toBeGreaterThan(5);
    for (const focused of seen) expect(focused.indicator, `${state.name} ${focused.key}`).toBe(true);
    if (shots && ['e7-connected', 'd4a-rejected', 'f4-disconnect', 'e9a-reconnect'].includes(state.name)) {
      await page.locator('form button[type="submit"], .button--destructive').first().focus();
      await page.screenshot({ path: `${shots}/focus-${state.name}-desktop-en-light.png` });
    }
    await done();
  }
}, 240_000);

test('the reconnect dialog takes the focus without a script, and the keyboard leaves it through Not now, back to the page and its notice', async () => {
  const { page, done } = await open(states.find(state => state.name === 'e9a-reconnect')!, { width: 390 });
  // No page script: the browser's autofocus puts the focus in the layer.
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.layer')), undefined, { timeout: 5000 });
  expect(await page.evaluate(() => document.querySelector('.shell')!.hasAttribute('inert'))).toBe(true);
  expect(await page.locator('script').count()).toBe(0);
  for (let step = 0; step < 3; step++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Not now');
  await page.keyboard.press('Enter');
  await page.waitForURL(`${origin}/aimharder?later=1`);
  expect(await page.locator('.layer').count()).toBe(0);
  expect(await page.locator('a[href="/aimharder/reconnect"]').count()).toBe(1);
  await done();
}, 60_000);

test('200% text on a 320px phone, in Spanish, keeps every connection state readable: no sideways scrolling, no clipped controls', async () => {
  for (const state of states) {
    const { page, done } = await open(state, { width: 320, textScale: 2, locale: 'es' });
    expect(await page.evaluate(() => getComputedStyle(document.body).fontSize), state.name).toBe('32px');
    expect(await overflowProblems(page), state.name).toEqual([]);
    // A layer is fixed to the screen and scrolls inside itself: the screen at its top and at its end.
    if (shots && await page.locator('.layer').count()) for (const end of ['top', 'bottom'] as const) {
      await page.locator('.layer').evaluate((layer, end) => { layer.scrollTop = end === 'top' ? 0 : layer.scrollHeight; }, end);
      await page.screenshot({ path: `${shots}/text-200-${state.name}-mobile-es-${end}.png` });
    }
    else if (shots) await page.screenshot({ path: `${shots}/text-200-${state.name}-mobile-es.png`, fullPage: true });
    await done();
  }
}, 240_000);

test.runIf(Boolean(shots))('review screenshots of every state', async () => {
  for (const state of states) for (const locale of ['en', 'es'] as const) for (const theme of ['light', 'dark'] as const) for (const width of [390, 1440]) {
    const { page, done } = await open(state, { locale, theme, width });
    await page.screenshot({ path: `${shots}/${state.name}-${width < 600 ? 'mobile' : 'desktop'}-${locale}-${theme}.png`, fullPage: true });
    await done();
  }
}, 600_000);

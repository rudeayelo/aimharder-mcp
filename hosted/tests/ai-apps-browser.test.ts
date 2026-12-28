// Every AI app state in a real Chromium, reached the way a person reaches it
// (an app authorized through the real MCP SDK, a signed consent request):
// text contrast in Light and Dark, a focus indicator on every focusable
// element, and 200% text on a 320px phone in Spanish.
// With PORTAL_SCREENSHOTS=<directory> it also saves a screenshot of every
// state, mobile and desktop, Light and Dark, English and Spanish.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { App, allowApp, chatgpt, hermes, registerApps, startAuthorization, workerFetch } from './ai-apps-fixture.js';
import { focusWalk, lowContrast, overflowProblems } from './browser-checks.js';

const shots = process.env.PORTAL_SCREENSHOTS;
const candidates = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
const upstream = new SyntheticAimHarder();
let portal: Portal;
let browser: Browser;
let cookie = '';

beforeAll(async () => {
  const executablePath = process.env.KETTLE_CHROMIUM ?? candidates.find(candidate => existsSync(candidate));
  if (!executablePath) throw new Error('No Chromium found; set KETTLE_CHROMIUM to a Chromium or Chrome executable');
  portal = await startPortal(upstream, 'ai-apps-browser-worker');
  await registerApps(portal);
  upstream.accounts.set('ana.synthetic@example.invalid', { id: 5101, password: 'synthetic-aimharder-password', gyms: [{ role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 }] });
  await portal.link('portal-fixture', 'ana.synthetic@example.invalid');
  cookie = await portal.signIn('ana.synthetic@example.invalid');
  browser = await chromium.launch({ executablePath });
  if (shots) await mkdir(shots, { recursive: true });
}, 60_000);
afterAll(async () => { await browser?.close(); await portal?.dispose(); expect(upstream.unexpected).toEqual([]); });

/** No app authorized. */
async function noApps() {
  for (const app of [chatgpt, hermes]) await workerFetch(portal)(`${origin}/portal/connections/${app.id}/revoke`, { method: 'POST', headers: { origin, cookie } });
}
/** ChatGPT authorized, as the one-app frame shows it. */
async function oneApp() {
  await noApps();
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie);
}

type State = { name: string; path: () => Promise<string> };
const at = (path: string, prepare: () => Promise<void> = async () => {}) => async () => { await prepare(); return path; };
const states: State[] = [
  { name: 'e13-empty', path: at('/connections', noApps) },
  { name: 'e13-one-app', path: at('/connections', oneApp) },
  { name: 'f1-revoke', path: at(`/connections/revoke?client=${chatgpt.id}`, oneApp) },
  { name: 'd5-choose', path: at('/connect-clients') },
  { name: 'd6-guide-chatgpt', path: at('/connect-clients/chatgpt') },
  { name: 'd6-guide-hermes', path: at('/connect-clients/hermes') },
  { name: 'd10-consent', path: async () => { const consent = await startAuthorization(portal, new App(chatgpt.id, chatgpt.callback), cookie); return consent.pathname + consent.search; } },
  { name: 'd11-cant-connect', path: at('/consent/unavailable') },
  { name: 'd12-expired', path: at('/consent/expired') },
];

type Options = { theme?: 'light' | 'dark'; locale?: 'en' | 'es'; width?: number; textScale?: number };
async function open(state: State, options: Options = {}): Promise<{ page: Page; context: BrowserContext }> {
  const path = await state.path();
  const width = options.width ?? 1440;
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 800 : 900 } });
  await context.route('**/*', async route => {
    const request = route.request();
    // The app's callback is not the portal: a stand-in page records where the browser was sent.
    if (new URL(request.url()).origin !== origin) return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Callback</title><h1>Callback</h1>' });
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
  const response = await page.goto(origin + path);
  expect(response?.status(), state.name).toBe(200);
  await page.evaluate(() => document.fonts.ready);
  return { page, context };
}

test('every AI app state meets WCAG AA contrast in Light and Dark', async () => {
  for (const state of states) for (const theme of ['light', 'dark'] as const) {
    const { page, context } = await open(state, { theme });
    expect(await page.locator('h1').count(), state.name).toBe(1);
    expect(await lowContrast(page), `${theme} ${state.name}`).toEqual([]);
    await context.close();
  }
}, 240_000);

test('pressing Allow or Deny on the consent page takes the browser to the app’s registered callback, with a code or with access_denied', async () => {
  const consent = states.find(state => state.name === 'd10-consent')!;
  for (const [label, expected] of [['Allow', 'code'], ['Deny', 'error']] as const) {
    const { page, context } = await open(consent);
    // Route handlers never see a redirect's target, so the browser goes offline:
    // the portal is still answered by the handler, and the callback request stops at the network.
    await context.setOffline(true);
    // The form-action policy lets the redirect through only to this callback; a blocked one is never requested.
    const leaving = page.waitForEvent('requestfailed', { predicate: request => new URL(request.url()).origin !== origin, timeout: 10_000 });
    await page.getByRole('button', { name: label }).click();
    const request = await leaving;
    expect(request.failure()?.errorText, label).toBe('net::ERR_INTERNET_DISCONNECTED');
    const callback = new URL(request.url());
    expect(`${callback.origin}${callback.pathname}`, label).toBe(chatgpt.callback);
    expect(callback.searchParams.has(expected), label).toBe(true);
    if (label === 'Deny') expect(callback.searchParams.get('error')).toBe('access_denied');
    await context.close();
  }
}, 120_000);

test('every focusable element of every AI app state shows a focus indicator when reached by keyboard, and the revoke layer keeps the keyboard inside it', async () => {
  for (const state of states) {
    const { page, context } = await open(state);
    const seen = await focusWalk(page);
    // The revoke confirmation keeps the keyboard in its layer: the page beneath is inert.
    if (state.name === 'f1-revoke') expect(seen.map(focused => focused.key.split('[')[1]), state.name).toEqual(['Revoke]', '/connections]']);
    else expect(seen.length, state.name).toBeGreaterThan(3);
    for (const focused of seen) expect(focused.indicator, `${state.name} ${focused.key}`).toBe(true);
    if (shots && ['e13-one-app', 'f1-revoke', 'd10-consent', 'd6-guide-hermes'].includes(state.name)) {
      await page.locator('.layer .button, form button[type="submit"], .copy-block button, .action-row .button').first().focus();
      await page.screenshot({ path: `${shots}/focus-${state.name}-desktop-en-light.png` });
    }
    await context.close();
  }
}, 240_000);

test('200% text on a 320px phone, in Spanish, keeps every AI app state readable: no sideways scrolling, no clipped controls', async () => {
  for (const state of states) {
    const { page, context } = await open(state, { width: 320, textScale: 2, locale: 'es' });
    expect(await page.evaluate(() => getComputedStyle(document.body).fontSize), state.name).toBe('32px');
    expect(await overflowProblems(page), state.name).toEqual([]);
    if (shots) await page.screenshot({ path: `${shots}/text-200-${state.name}-mobile-es.png`, fullPage: true });
    await context.close();
  }
}, 240_000);

test.runIf(Boolean(shots))('review screenshots of every state', async () => {
  for (const state of states) for (const locale of ['en', 'es'] as const) for (const theme of ['light', 'dark'] as const) for (const width of [375, 1440]) {
    const { page, context } = await open(state, { locale, theme, width });
    await page.screenshot({ path: `${shots}/${state.name}-${width < 600 ? 'mobile' : 'desktop'}-${locale}-${theme}.png`, fullPage: true });
    await context.close();
  }
}, 600_000);

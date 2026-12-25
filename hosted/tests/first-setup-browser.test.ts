// First setup and the Settings index in a real Chromium, reached the way a
// person reaches them (a typed AimHarder sign-in, the real MCP SDK as the AI
// app): D1 moves on by itself without a script and Back never posts or shows
// the password again; D15 animates the Kettle once without a CSP violation,
// and keeps its poster and a working Done without WebGL, with reduced motion
// or when its script fails; every page meets contrast, focus and 200% text.
// With PORTAL_SCREENSHOTS=<directory> it also saves a screenshot of every
// state, mobile and desktop, Light and Dark, English and Spanish.
import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright-core';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { App, allowApp, chatgpt, registerApps, workerFetch } from './ai-apps-fixture.js';
import { focusWalk, lowContrast, overflowProblems } from './browser-checks.js';

const shots = process.env.PORTAL_SCREENSHOTS;
const candidates = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
const upstream = new SyntheticAimHarder();
const email = 'lmoreno.synthetic@example.invalid';
const password = 'synthetic-aimharder-password-canary';
const north = { role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 };
const south = { role: 'client', gym: 'South Training', centre_url: 'south-training.aimharder.es', boid: 302 };
let portal: Portal;
let browser: Browser;
let server: Server;
let cookie = '';

/**
 * The Worker behind an ephemeral local port, for the requests the route handler
 * below never sees: Chromium does not always hand it the target of a redirect.
 */
async function listen(): Promise<number> {
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const headers = Object.entries(request.headers).flatMap(([name, value]) => value === undefined ? [] : [[name, Array.isArray(value) ? value.join(', ') : value] as [string, string]]);
    const answer = await portal.worker.dispatchFetch(origin + (request.url ?? '/'), { method: request.method ?? 'GET', headers, redirect: 'manual', ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) });
    const body = Buffer.from(await answer.arrayBuffer());
    const out: Record<string, string | string[]> = Object.fromEntries([...answer.headers].filter(([name]) => !['set-cookie', 'transfer-encoding', 'content-encoding', 'mf-content-encoding'].includes(name)));
    if (answer.headers.getSetCookie().length) out['set-cookie'] = answer.headers.getSetCookie();
    response.writeHead(answer.status, { ...out, 'content-length': String(body.length) });
    response.end(body);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as { port: number }).port;
}

beforeAll(async () => {
  const executablePath = process.env.KETTLE_CHROMIUM ?? candidates.find(candidate => existsSync(candidate));
  if (!executablePath) throw new Error('No Chromium found; set KETTLE_CHROMIUM to a Chromium or Chrome executable');
  portal = await startPortal(upstream, 'first-setup-browser-worker');
  await registerApps(portal);
  cookie = await portal.signIn('participant@example.invalid');
  // Software WebGL, as in the Kettle checks, so the animation runs without a GPU.
  const port = await listen();
  browser = await chromium.launch({ executablePath, args: [
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    `--host-resolver-rules=MAP ${new URL(origin).host} 127.0.0.1:${port}, MAP * ~NOTFOUND`,
  ] });
  if (shots) await mkdir(shots, { recursive: true });
}, 60_000);
afterAll(async () => { await browser?.close(); server?.close(); await portal?.dispose(); expect(upstream.unexpected).toEqual([]); });
beforeEach(() => { upstream.down = false; });

const post = (path: string, fields: Record<string, string>) => workerFetch(portal)(origin + path, {
  method: 'POST', headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(),
});
/** A person who just signed in for the first time: no connection, no app ever authorized. */
async function firstSignIn() {
  upstream.accounts.set(email, { id: 4101, password, gyms: [north] });
  upstream.accounts.set('several.synthetic@example.invalid', { id: 4102, password, gyms: [north, south] });
  const database = await portal.worker.getD1Database('AUTH_DB');
  await database.batch(['portal_mcp_grant', 'portal_mcp_revocation', 'oauthConsent', 'oauthAccessToken', 'oauthRefreshToken', 'portal_aimharder_connection']
    .map(table => database.prepare(`DELETE FROM ${table} WHERE userId='portal-fixture'`)));
}
const connected = (username = email) => async () => {
  await firstSignIn();
  expect((await post('/portal/aimharder', { participant: 'portal-fixture', setup: 'connect', username, password })).status).toBe(303);
};
/** Connected and ChatGPT authorized; returns the celebration cookie the consent answer set. */
async function authorized(): Promise<string> {
  await connected()();
  let set = '';
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie, decided => { set = decided.headers.getSetCookie().find(value => value.startsWith('portal_celebration=')) ?? ''; });
  return set.split(';')[0]!;
}

/** Authorized, and AimHarder rejects the stored password the next time it is used. */
async function signInRejected() {
  await authorized();
  upstream.changePassword(email, 'synthetic-changed-password-canary');
  await workerFetch(portal)(origin + '/aimharder', { headers: { cookie } });
}

type State = { name: string; path: string; prepare: () => Promise<string | void>; width?: number };
const states: State[] = [
  { name: 'd1-connect', path: '/setup', prepare: firstSignIn },
  { name: 'd1-connected', path: '/setup/connected', prepare: connected() },
  { name: 'd3-gym', path: '/setup/gym?connected=1', prepare: connected('several.synthetic@example.invalid') },
  { name: 'd3-not-responding', path: '/setup/gym', prepare: async () => { await connected('several.synthetic@example.invalid')(); upstream.down = true; } },
  { name: 'd5-choose', path: '/setup/app?connected=1', prepare: connected() },
  { name: 'd6-guide', path: '/setup/app/chatgpt', prepare: connected() },
  { name: 'd6-guide-hermes', path: '/setup/app/hermes', prepare: connected() },
  // The index is the mobile Settings page; a wide screen opens the AimHarder tab instead.
  { name: 'settings-index', path: '/', prepare: async () => { await authorized(); }, width: 375 },
  { name: 'settings-index-attention', path: '/', prepare: async () => { await firstSignIn(); await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie); }, width: 375 },
  // AimHarder rejected the stored sign-in: the reconnect dialog over the index, in every width; after «Not now», the index with its notice.
  { name: 'settings-index-reconnect', path: '/', prepare: signInRejected },
  { name: 'settings-index-not-now', path: '/?later=1', width: 390, prepare: signInRejected },
  { name: 'f5-apps-waiting', path: '/aimharder', prepare: async () => { await firstSignIn(); await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie); } },
  { name: 'd15-celebration', path: '/', prepare: authorized },
];

type Options = {
  theme?: 'light' | 'dark'; locale?: 'en' | 'es'; width?: number; textScale?: number;
  context?: BrowserContextOptions; extraCookie?: string; setup?: (context: BrowserContext) => Promise<unknown>;
};
type Opened = { page: Page; context: BrowserContext; downloaded: Map<string, number>; violations: () => Promise<string[]> };
async function open(path: string, options: Options = {}): Promise<Opened> {
  const width = options.width ?? 1440;
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 800 : 900 }, ...options.context });
  const downloaded = new Map<string, number>();
  await context.route('**/*', async route => {
    const request = route.request();
    const body = request.postDataBuffer();
    const response = await portal.worker.dispatchFetch(request.url(), { method: request.method(), headers: await request.allHeaders(), redirect: 'manual', ...(body ? { body } : {}) });
    // Cookies the portal sets reach the browser, so D15 is cleared as it would be.
    const headers: Record<string, string> = Object.fromEntries([...response.headers].filter(([name]) => name !== 'set-cookie'));
    if (response.headers.getSetCookie().length) headers['set-cookie'] = response.headers.getSetCookie().join('\n');
    const bytes = Buffer.from(await response.arrayBuffer());
    downloaded.set(new URL(request.url()).pathname, bytes.length);
    await route.fulfill({ status: response.status, headers, body: bytes });
  });
  const pairs = [cookie, options.extraCookie].filter(Boolean).join('; ');
  await context.addCookies([
    ...(options.theme ? [{ name: 'portal_theme', value: options.theme }] : []),
    ...(options.locale ? [{ name: 'portal_lang', value: options.locale }] : []),
    ...pairs.split('; ').map(pair => { const [name, ...value] = pair.split('='); return { name: name!, value: value.join('=') }; }),
  ].map(entry => ({ ...entry, url: origin })));
  await context.addInitScript(() => {
    // When WebGL draws: the celebration test reads the Kettle's motion from it.
    const draws: number[] = ((window as unknown as { draws: number[] }).draws = []);
    for (const kind of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const) {
      const original = WebGL2RenderingContext.prototype[kind] as (...args: unknown[]) => void;
      (WebGL2RenderingContext.prototype as unknown as Record<string, unknown>)[kind] = function (this: WebGL2RenderingContext, ...args: unknown[]) { draws.push(performance.now()); return original.apply(this, args); };
    }
    const seen: string[] = ((window as unknown as { violations: string[] }).violations = []);
    addEventListener('securitypolicyviolation', event => seen.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  // Registered after the portal handler, so it is asked first.
  await options.setup?.(context);
  const page = await context.newPage();
  if (options.textScale) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 * options.textScale, fixed: 13 * options.textScale } });
  }
  await page.goto(origin + path);
  await page.evaluate(() => document.fonts.ready);
  return { page, context, downloaded, violations: () => page.evaluate(() => (window as unknown as { violations: string[] }).violations) };
}
async function openState(state: State, options: Options = {}) {
  const extraCookie = await state.prepare();
  const opened = await open(state.path, { ...(state.width ? { width: state.width } : {}), ...options, ...(extraCookie ? { extraCookie } : {}) });
  upstream.down = false;
  return opened;
}

test('D1 moves on to the next step by itself without a script, and Back neither posts the form again nor shows the password', async () => {
  await firstSignIn();
  // `/` sends here (tests/first-setup.test.ts); a route handler never sees the target of a redirect Chromium navigated to itself.
  const { page, context } = await open('/setup', { width: 375 });
  await page.fill('#connect-username', email);
  await page.fill('#connect-password', password);
  await page.click('form button[type="submit"]');
  await page.waitForURL(`${origin}/setup/connected`);
  if (shots) await page.screenshot({ path: `${shots}/flow-d1-connected-mobile-en.png`, fullPage: true });
  const logins = upstream.calls.length;
  // The server's refresh moves on: the page loads no script.
  expect(await page.locator('script').count()).toBe(0);
  await page.waitForURL(`${origin}/setup/app?connected=1`, { timeout: 10_000 });
  expect(await page.locator('p.visually-hidden', { hasText: 'AimHarder connected.' }).count()).toBe(1);

  // The form's redirect replaced its POST in the history: Back reaches D1's success as a GET.
  await page.goBack();
  expect(new URL(page.url()).pathname).toBe('/setup/connected');
  expect(await page.content()).not.toContain(password);
  expect(upstream.calls.length, 'no page reached by Back asked AimHarder again').toBe(logins);
  await context.close();
}, 60_000);

test('the celebration plays the Kettle once and it comes back to rest, without a CSP violation, and Done leads to Settings', async () => {
  const celebration = states.find(state => state.name === 'd15-celebration')!;
  const { page, context, downloaded, violations } = await openState(celebration);
  await page.waitForFunction(() => {
    const stage = document.querySelector('.kettle-stage');
    return stage?.querySelector('canvas') && [...stage.querySelectorAll('img')].every(image => getComputedStyle(image).visibility === 'hidden');
  }, undefined, { timeout: 30_000 });
  // The Kettle moves and comes back to rest. The module draws only when the pose changes, so its
  // draws over time are the motion: tilted-spin is 24 exposures at 12 fps, about 2 s, then stillness.
  await page.waitForFunction(() => {
    const draws = (window as unknown as { draws: number[] }).draws;
    return draws.length > 0 && performance.now() - draws.at(-1)! > 1_500;
  }, undefined, { timeout: 30_000, polling: 250 });
  const draws = await page.evaluate(() => (window as unknown as { draws: number[] }).draws);
  const exposures = new Set(draws.map(time => Math.round(time / 40))).size;
  expect(exposures, 'separate moments the Kettle was drawn').toBeGreaterThanOrEqual(12);
  expect(draws.at(-1)! - draws[0]!, 'how long it moved, ms').toBeGreaterThan(1_200);
  if (shots) await page.screenshot({ path: `${shots}/d15-kettle-at-rest-desktop-en.png` });
  expect(await violations()).toEqual([]);
  // What the page downloads (uncompressed), for the delivery report.
  if (shots) await writeFile(`${shots}/d15-downloads.json`, JSON.stringify({ total: [...downloaded.values()].reduce((sum, bytes) => sum + bytes, 0), ...Object.fromEntries(downloaded) }, null, 2));
  // Done goes to Settings; a wide screen opens its AimHarder tab.
  await page.getByRole('link', { name: 'Done' }).click();
  await page.waitForURL(`${origin}/aimharder`);
  expect(await page.locator('.layer').count()).toBe(0);
  await context.close();
}, 90_000);

test('without WebGL, with reduced motion or when the script fails, the celebration keeps its poster and Done still works', async () => {
  const cases: { name: string; options: Options; setup?: (context: BrowserContext) => Promise<unknown> }[] = [
    { name: 'no-webgl', options: {}, setup: context => context.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith('webgl') ? null : (original as (...args: unknown[]) => RenderingContext | null).call(this, kind, ...rest);
      } as typeof original;
    }) },
    { name: 'reduced-motion', options: { context: { reducedMotion: 'reduce' } } },
    { name: 'script-fails', options: {}, setup: context => context.route(/\/assets\/celebration\.[0-9a-f]+\.js$/, route => route.abort()) },
  ];
  for (const variant of cases) {
    const set = await authorized();
    const { page, context } = await open('/', { ...variant.options, width: 375, extraCookie: set, ...(variant.setup ? { setup: variant.setup } : {}) });
    // Long enough for the module to have replaced the poster, had it been going to.
    await page.waitForTimeout(1_500);
    const visible = await page.evaluate(() => [...document.querySelectorAll('.kettle-stage img')]
      .filter(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0 && getComputedStyle(image).visibility !== 'hidden').length);
    expect(visible, variant.name).toBeGreaterThan(0);
    if (shots) await page.screenshot({ path: `${shots}/d15-poster-${variant.name}-mobile-en.png` });
    await page.getByRole('link', { name: 'Done' }).click();
    await page.waitForURL(`${origin}/`);
    expect(await page.locator('.layer').count(), variant.name).toBe(0);
    await context.close();
  }
}, 120_000);

test('after «Not now» a wide screen opens the AimHarder tab without the dialog, and its notice opens the dialog again', async () => {
  await signInRejected();
  const wide = await open('/?later=1', { width: 1440 });
  await wide.page.waitForURL(`${origin}/aimharder?later=1`);
  expect(await wide.page.locator('.layer').count()).toBe(0);
  await wide.page.click('a[href="/aimharder/reconnect"]');
  await wide.page.waitForURL(`${origin}/aimharder/reconnect`);
  expect(await wide.page.locator('.layer #reconnect-password').count()).toBe(1);
  await wide.context.close();
}, 60_000);

test('every first setup and Settings index state meets WCAG AA contrast in Light and Dark', async () => {
  for (const state of states) for (const theme of ['light', 'dark'] as const) {
    const { page, context } = await openState(state, { theme });
    // Under D15 the index is inert: only the layer's heading is there for the reader.
    expect(await page.locator('h1').evaluateAll(headings => headings.filter(heading => !heading.closest('[inert]')).length), state.name).toBe(1);
    expect(await lowContrast(page), `${theme} ${state.name}`).toEqual([]);
    await context.close();
  }
}, 240_000);

test('every focusable element of every state shows a focus indicator when reached by keyboard, and D15 and the reconnect dialog keep the keyboard inside their layer', async () => {
  for (const state of states) {
    const { page, context } = await openState(state);
    const seen = await focusWalk(page);
    if (state.name === 'd15-celebration') expect(seen.map(focused => focused.key.split('[')[1]), state.name).toEqual(['/]']);
    else if (state.name === 'settings-index-reconnect') expect(seen.map(focused => focused.key.split('[')[1]), state.name).toEqual(['password]', 'Reconnect]', '/?later=1]']);
    else expect(seen.length, state.name).toBeGreaterThan(3);
    for (const focused of seen) expect(focused.indicator, `${state.name} ${focused.key}`).toBe(true);
    await context.close();
  }
}, 240_000);

test('200% text on a 320px phone, in Spanish, keeps every state readable: no sideways scrolling, no clipped controls', async () => {
  for (const state of states) {
    const { page, context } = await openState(state, { width: 320, textScale: 2, locale: 'es' });
    expect(await page.evaluate(() => getComputedStyle(document.body).fontSize), state.name).toBe('32px');
    expect(await overflowProblems(page), state.name).toEqual([]);
    if (shots) await page.screenshot({ path: `${shots}/text-200-${state.name}-mobile-es.png`, fullPage: true });
    await context.close();
  }
}, 240_000);

test.runIf(Boolean(shots))('review screenshots of every state', async () => {
  for (const state of states) for (const locale of ['en', 'es'] as const) for (const theme of ['light', 'dark'] as const) for (const width of [390, 1440]) {
    const { page, context } = await openState({ ...state, width: state.width ?? width }, { locale, theme, width: state.width ?? width, context: { reducedMotion: 'reduce' } });
    await page.screenshot({ path: `${shots}/${state.name}-${width < 600 ? 'mobile' : 'desktop'}-${locale}-${theme}.png`, fullPage: true });
    await context.close();
  }
}, 600_000);

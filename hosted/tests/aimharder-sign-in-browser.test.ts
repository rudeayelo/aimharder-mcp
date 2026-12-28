// Signing in with AimHarder in a real Chromium: the ways in, first setup,
// Settings and Account, each state reached the way a person reaches it, with
// the production Worker and a synthetic AimHarder. The journeys check what a
// password manager reads and that no page is a dead end; every state is
// checked for contrast in Light and Dark, a focus indicator, and 200% text on
// a 320px phone in Spanish. With PORTAL_SCREENSHOTS=<directory> it also saves
// each state under the name of its Figma frame.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { App, allowApp, chatgpt, registerApps, scope } from './ai-apps-fixture.js';
import { focusWalk, lowContrast, overflowProblems } from './browser-checks.js';
import { invite, postSignIn } from './sign-in-fixture.js';

const shots = process.env.PORTAL_SCREENSHOTS;
const candidates = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
const upstream = new SyntheticAimHarder();
const email = 'lmoreno.box@example.net';
const [password, changed] = ['synthetic-aimharder-password', 'synthetic-changed-password'];
const north = { role: 'client', gym: 'Box Norte Training', centre_url: 'box-norte.aimharder.es', boid: 301 };
const south = { role: 'client', gym: 'Box Sur Training', centre_url: 'box-sur.aimharder.es', boid: 302 };
let portal: Portal;
let browser: Browser;
/** The session of the person the current state is about; empty while signed out. */
let cookie = '';

beforeAll(async () => {
  const executablePath = process.env.KETTLE_CHROMIUM ?? candidates.find(candidate => existsSync(candidate));
  if (!executablePath) throw new Error('No Chromium found; set KETTLE_CHROMIUM to a Chromium or Chrome executable');
  portal = await startPortal(upstream, 'aimharder-sign-in-browser-worker');
  await registerApps(portal);
  // Chromium reaches the portal's origin at the Worker runtime's own ephemeral port, and no other host.
  const { port } = new URL(String(await portal.worker.ready));
  browser = await chromium.launch({ executablePath, args: [`--host-resolver-rules=MAP ${new URL(origin).host} 127.0.0.1:${port}, MAP * ~NOTFOUND`] });
  if (shots) await mkdir(shots, { recursive: true });
}, 60_000);
afterAll(async () => { await browser?.close(); await portal?.dispose(); expect(upstream.unexpected).toEqual([]); });

const database = () => portal.worker.getD1Database('AUTH_DB');
/** Signed out, nothing saved, no app ever authorized and no attempt counted. */
async function clean(gyms = [north]) {
  cookie = '';
  upstream.down = false; upstream.overrides.clear();
  upstream.accounts.set(email, { id: 4101, password, gyms });
  await portal.link('portal-fixture', email);
  const db = await database();
  await db.batch(['portal_mcp_grant', 'portal_mcp_revocation', 'oauthConsent', 'oauthAccessToken', 'oauthRefreshToken', 'portal_aimharder_connection']
    .map(table => db.prepare(`DELETE FROM ${table} WHERE userId='portal-fixture'`)));
  await db.exec("DELETE FROM portal_sign_in_attempt; UPDATE portal_participant SET role='user' WHERE userId='portal-fixture';");
}
async function signedIn(gyms = [north]) { await clean(gyms); cookie = await portal.signIn(email); }
/** Signed in with ChatGPT authorized: past first setup. */
async function settled(gyms = [north, south]) { await signedIn(gyms); await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie); }
/** The password changed in AimHarder, and the saved one was refused since. */
async function rejected() {
  await settled();
  upstream.changePassword(email, changed);
  await portal.worker.dispatchFetch(`${origin}/account`, { headers: { cookie } });
}
const signInAction = 'form[action="/portal/sign-in"] button';
async function submit(page: Page, value = 'synthetic-wrong-password', as = email) {
  await page.fill('input[name=email]', as);
  await page.fill('input[name=password]', value);
  await Promise.all([page.waitForEvent('load'), page.locator(signInAction).click()]);
}
const invitation = async (options: { expiresAt?: number } = {}) => `/accept-invitation?token=${await invite(portal.worker, `invited-${crypto.randomUUID()}@example.invalid`, options)}`;
/** ChatGPT opens its authorization, as an MCP client does. */
const authorization = () => `/api/auth/oauth2/authorize?${new URLSearchParams({ client_id: chatgpt.id, redirect_uri: chatgpt.callback, response_type: 'code', scope,
  code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeunt8_7XcvtvfSxUIqI', code_challenge_method: 'S256', state: 'synthetic-state', resource: `${origin}/mcp` })}`;

type State = { name: string; prepare?: () => Promise<void>; path: string | (() => string | Promise<string>); act?: (page: Page) => Promise<void>; /** Drawn, and reachable, on a phone only. */ phone?: boolean };
/** The Round 11 frames, by their names. P1 is in administration-browser.test.ts and the email in portal-browser.test.ts. */
const frames: State[] = [
  { name: 'i1-invitation-default', path: () => invitation() },
  { name: 'i2-invitation-refused', path: () => invitation(), act: page => submit(page) },
  { name: 'i3-invitation-no-usable-gym', prepare: async () => { await clean([]); await (await database()).exec('DELETE FROM portal_aimharder_identity;'); }, path: () => invitation(), act: async page => {
    await submit(page, password);
    expect(await page.locator('.message--error').innerText()).toMatch(/No gym we can use|No hay ningún gimnasio/);
  } },
  { name: 's1-sign-in-default', path: '/sign-in' },
  { name: 's2a-sign-in-refused', path: '/sign-in', act: page => submit(page) },
  { name: 's2b-sign-in-too-many-attempts', prepare: async () => { await clean(); for (let n = 0; n < 5; n++) await postSignIn(portal.worker, origin, { email, password: 'synthetic-wrong-password' }); }, path: '/sign-in', act: page => submit(page) },
  { name: 's2c-sign-in-aimharder-limiting-access', path: '/sign-in', act: async page => { upstream.overrides.set('POST /api/login', () => new Response('', { status: 429 })); await submit(page); } },
  { name: 's2d-sign-in-aimharder-not-responding', path: '/sign-in', act: async page => { upstream.down = true; await submit(page); } },
  { name: 's3-sign-in-saved-password-rejected', prepare: rejected, path: '/' },
  { name: 's5-sign-in-from-an-ai-app', path: authorization },
  { name: 's6-sign-in-session-expired', prepare: async () => { await clean(); cookie = 'better-auth.session_token=synthetic-ended-session'; }, path: '/account' },
  { name: 'g1-first-setup-choose-ai-app-one-gym', prepare: () => signedIn(), path: '/' },
  { name: 'g2-first-setup-choose-gym-several-gyms', prepare: () => signedIn([north, south]), path: '/' },
  { name: 'g3-first-setup-choose-ai-app-several-gyms', prepare: () => signedIn([north, south]), path: '/', act: async page => {
    await page.selectOption('select[name=defaultGym]', { label: north.gym });
    await Promise.all([page.waitForEvent('load'), page.locator('main form button').click()]);
  } },
  { name: 't1-settings-default', prepare: () => settled(), path: '/', phone: true },
  { name: 't1-settings-ai-apps-tab', prepare: () => settled(), path: '/connections' },
  { name: 't2-settings-administrator', prepare: async () => { await settled(); await (await database()).exec("UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture';"); }, path: '/', phone: true },
  { name: 't3-settings-aimharder-needs-attention', prepare: rejected, path: '/?later=1', phone: true },
  { name: 'u1-account-several-gyms', prepare: () => settled(), path: '/account' },
  { name: 'u2-account-one-gym', prepare: () => settled([north]), path: '/account' },
  { name: 'u3-delete-account-confirm', prepare: () => settled(), path: '/account/delete' },
  { name: 'u4-account-aimharder-needs-attention', prepare: rejected, path: '/account' },
  { name: 'u5-account-no-usable-gym', prepare: async () => { await settled(); upstream.accounts.get(email)!.gyms = []; }, path: '/account' },
];
/** States without a frame of their own: the same parts, with another result. */
const others: State[] = [
  { name: 'invitation-expired', path: () => invitation({ expiresAt: Date.now() - 1 }) },
  { name: 'invitation-unusable', path: '/accept-invitation?token=synthetic' },
  { name: 'saved-password-rejected-attempt-refused', prepare: rejected, path: '/', act: page => submit(page) },
  { name: 'account-choose-gym-again', prepare: async () => { await settled(); upstream.accounts.get(email)!.gyms = [south]; }, path: '/account' },
  { name: 'account-not-responding', prepare: async () => { await settled(); upstream.down = true; }, path: '/account' },
  { name: 'account-saved', prepare: () => settled(), path: '/account', act: async page => { await Promise.all([page.waitForEvent('load'), page.locator('form[action="/portal/aimharder/settings"] button[type=submit]').click()]); } },
];

type Variant = { locale?: 'en' | 'es'; theme?: 'light' | 'dark'; width?: number; textScale?: number };
async function visit(variant: Variant = {}): Promise<{ page: Page; context: BrowserContext }> {
  const width = variant.width ?? 1280;
  const context = await browser.newContext({ viewport: { width, height: 800 }, ...(shots ? { deviceScaleFactor: 2 } : {}) });
  await context.addCookies([
    ...(variant.theme ? [{ name: 'portal_theme', value: variant.theme }] : []),
    ...(variant.locale ? [{ name: 'portal_lang', value: variant.locale }] : []),
    ...cookie.split('; ').filter(Boolean).map(pair => { const [name, ...value] = pair.split('='); return { name: name!, value: value.join('=') }; }),
  ].map(entry => ({ ...entry, url: origin })));
  const page = await context.newPage();
  if (variant.textScale) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 * variant.textScale, fixed: 13 * variant.textScale } });
  }
  return { page, context };
}
async function open(state: State, variant: Variant = {}) {
  await (state.prepare ?? clean)();
  const opened = await visit({ ...variant, ...(state.phone && !variant.width ? { width: 390 } : {}) });
  await opened.page.goto(origin + (typeof state.path === 'string' ? state.path : await state.path()));
  await state.act?.(opened.page);
  await opened.page.evaluate(() => document.fonts.ready);
  return opened;
}
const at = (page: Page) => { const url = new URL(page.url()); return url.pathname + url.search; };
const text = (page: Page) => page.locator('main').innerText();

test('an invited person accepts with the AimHarder account, chooses the gym and reaches the AI apps; later an AI app opens its own sign-in and continues to its consent', async () => {
  await clean();
  const newcomer = { email: 'newcomer.synthetic@example.net', password: 'synthetic-newcomer-password' };
  upstream.accounts.set(newcomer.email, { id: 4177, password: newcomer.password, gyms: [north, south] });
  const { page, context } = await visit();
  await page.goto(origin + await invitation());
  // What a password manager needs to offer the person's AimHarder sign-in.
  const fields = () => page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>('form[action="/portal/sign-in"] input:not([type=hidden])')]
    .map(({ name, type, autocomplete, readOnly }) => ({ name, type, autocomplete, readOnly })));
  const expected = [{ name: 'email', type: 'email', autocomplete: 'username', readOnly: false }, { name: 'password', type: 'password', autocomplete: 'current-password', readOnly: false }];
  expect(await fields()).toEqual(expected);

  // A mistyped password keeps the invitation and the email; the right one goes on.
  await submit(page, 'synthetic-mistyped', newcomer.email);
  expect(await page.locator('.message--error').innerText()).toContain('Check your AimHarder email and password.');
  expect(await page.inputValue('input[name=email]')).toBe(newcomer.email);
  expect(await page.inputValue('input[name=password]')).toBe('');
  await submit(page, newcomer.password, newcomer.email);
  expect(at(page)).toBe('/setup/gym');
  await page.selectOption('select[name=defaultGym]', { label: south.gym });
  await Promise.all([page.waitForEvent('load'), page.locator('main form button').click()]);
  expect(at(page)).toBe('/setup/app');
  await context.close();

  // On another device ChatGPT opens its sign-in: a wrong password keeps the request, the right one continues to the consent.
  const app = await visit();
  await app.page.goto(origin + authorization());
  expect(new URL(app.page.url()).pathname).toBe('/sign-in');
  expect(await text(app.page)).toContain('ChatGPT sent you here to connect.');
  await submit(app.page, 'synthetic-mistyped', newcomer.email);
  expect(await text(app.page)).toContain('ChatGPT sent you here to connect.');
  await submit(app.page, newcomer.password, newcomer.email);
  expect(new URL(app.page.url()).pathname).toBe('/consent');
  await app.context.close();
}, 60_000);

test('after a password change the portal asks for the new one; Not now leaves Settings usable, and signing in from its notice settles it', async () => {
  for (const width of [390, 1280]) {
    await rejected();
    const { page, context } = await visit({ width });
    await page.goto(origin);
    expect(await text(page)).toContain('AimHarder didn’t accept your saved password');
    expect(await page.inputValue('input[name=email]')).toBe(email);
    await page.getByRole('link', { name: 'Not now' }).click();
    // A wide screen opens Settings on Account; a phone shows the index.
    if (width > 600) await page.waitForURL(`${origin}/account`); else await page.waitForURL(`${origin}/?later=1`);
    await page.getByRole('link', { name: 'Sign in again' }).click();
    await page.waitForURL(`${origin}/`);
    await submit(page, changed);
    if (width > 600) await page.waitForURL(`${origin}/account`);
    expect(await text(page)).not.toContain('needs attention');
    await context.close();
  }
}, 60_000);

test('every state meets WCAG AA contrast in Light and Dark, and shows where the keyboard is', async () => {
  for (const state of [...frames, ...others]) {
    for (const theme of ['light', 'dark'] as const) {
      const { page, context } = await open(state, { theme });
      // Beneath a confirmation the page is inert: only the layer's heading is there for the reader.
      expect(await page.locator('h1').evaluateAll(headings => headings.filter(heading => !heading.closest('[inert]')).length), state.name).toBe(1);
      expect(await lowContrast(page), `${theme} ${state.name}`).toEqual([]);
      if (theme === 'light') {
        const seen = await focusWalk(page);
        for (const focused of seen) expect(focused.indicator, `${state.name} ${focused.key}`).toBe(true);
        const keys = seen.map(focused => focused.key.split('[')[1]);
        if (state.name.startsWith('s3')) expect(keys.slice(1, 6), state.name).toEqual(['email]', 'password]', 'Sign in]', '/?later=1]', 'https://login.aimharder.com/forgot]']);
        else expect(keys.length, state.name).toBeGreaterThan(state.name.startsWith('u3') ? 2 : 4);
      }
      await context.close();
    }
  }
}, 240_000);

test('200% text on a 320px phone, in Spanish, keeps every state readable: no sideways scrolling, no clipped controls', async () => {
  for (const state of [...frames, ...others]) {
    const { page, context } = await open(state, { width: 320, textScale: 2, locale: 'es' });
    expect(await page.evaluate(() => getComputedStyle(document.body).fontSize), state.name).toBe('32px');
    expect(await overflowProblems(page), state.name).toEqual([]);
    if (shots) await page.screenshot({ path: `${shots}/text-200-${state.name}-es.png`, fullPage: true });
    await context.close();
  }
}, 240_000);

test.runIf(Boolean(shots))('review screenshots of every state, named as the frames', async () => {
  for (const state of [...frames, ...others]) for (const width of [390, 1280]) for (const [suffix, variant] of [['light', { theme: 'light' }], ['dark', { theme: 'dark' }], ['es', { theme: 'light', locale: 'es' }]] as const) {
    if (width > 600 && suffix === 'es') continue;
    const { page, context } = await open(state, { ...variant, width });
    // On a wide screen Settings opens on Account once its script runs.
    if (state.phone && width > 600) await page.waitForURL(`${origin}/account`);
    await page.screenshot({ path: `${shots}/${width > 600 ? 'desktop' : 'mobile'}-${state.name}-${suffix}.png`, fullPage: true });
    await context.close();
  }
}, 600_000);

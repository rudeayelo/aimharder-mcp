// The portal in a real Chromium: text contrast in Light and Dark, a visible
// focus indicator on every focusable element, and 200% text on a small phone;
// and the three emails at email widths, Light, Dark and with images blocked.
// Chromium's requests are answered by the local Worker runtime (no port).
// With PORTAL_SCREENSHOTS=<directory> it also saves the review screenshots.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { buildWorker } from '../build.mjs';
import { initializeTestRecovery } from './recovery-fixture.js';
import { brand } from '../src/brand.js';
import { focusWalk, lowContrast, overflowProblems } from './browser-checks.js';
import { seedAdministration } from './administration-seed.js';

const origin = 'http://localhost:8787';
const shots = process.env.PORTAL_SCREENSHOTS;
const candidates = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
let worker: Miniflare;
let browser: Browser;
let session: { name: string; value: string }[] = [];

beforeAll(async () => {
  const executablePath = process.env.KETTLE_CHROMIUM ?? candidates.find(candidate => existsSync(candidate));
  if (!executablePath) throw new Error('No Chromium found; set KETTLE_CHROMIUM to a Chromium or Chrome executable');
  const { assetsDirectory } = await buildWorker('tests/portal-browser-worker.ts', 'dist/portal-browser-worker.js');
  worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: 'dist/portal-browser-worker.js', compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    assets: { directory: assetsDirectory, routerConfig: { has_user_worker: true } }, d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: 'synthetic-browser-secret-with-at-least-32-characters',
      GOOGLE_CLIENT_ID: 'synthetic-google-client', GOOGLE_CLIENT_SECRET: 'synthetic-google-secret' },
    outboundService: () => { throw new Error('Unexpected external request'); },
  }));
  await worker.ready; await initializeTestRecovery(worker);
  const database = await worker.getD1Database('AUTH_DB');
  for (const name of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${name}`, 'utf8')).replaceAll('\n', ' '));
  await worker.dispatchFetch(`${origin}/__fixture`);
  const signIn = await worker.dispatchFetch(`${origin}/api/auth/sign-in/email`, { method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'participant@example.invalid', password: 'synthetic-portal-password' }) });
  await seedAdministration(database);
  session = signIn.headers.getSetCookie().map(cookie => { const [name, ...value] = cookie.split(';')[0]!.split('='); return { name: name!, value: value.join('=') }; });
  browser = await chromium.launch({ executablePath });
  if (shots) await mkdir(shots, { recursive: true });
}, 60_000);
afterAll(async () => { await browser?.close(); await worker?.dispose(); });

type Options = { theme?: 'light' | 'dark'; locale?: 'en' | 'es'; signedIn?: boolean; width?: number; textScale?: number };

async function open(path: string, options: Options = {}): Promise<{ page: Page; context: BrowserContext }> {
  const width = options.width ?? 1440;
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 800 : 900 } });
  await context.route('**/*', async route => {
    const request = route.request();
    const body = request.postDataBuffer();
    const response = await worker.dispatchFetch(request.url(), { method: request.method(), headers: await request.allHeaders(), redirect: 'manual', ...(body ? { body } : {}) });
    const headers = Object.fromEntries([...response.headers].filter(([name]) => name !== 'set-cookie'));
    const cookies = response.headers.getSetCookie();
    await route.fulfill({ status: response.status, headers: cookies.length ? { ...headers, 'set-cookie': cookies.join('\n') } : headers, body: Buffer.from(await response.arrayBuffer()) });
  });
  await context.addCookies([
    ...(options.theme ? [{ name: 'portal_theme', value: options.theme }] : []),
    ...(options.locale ? [{ name: 'portal_lang', value: options.locale }] : []),
    ...(options.signedIn ? session : []),
  ].map(cookie => ({ ...cookie, url: origin })));
  const page = await context.newPage();
  if (options.textScale) {
    // The reader's browser text size, as the font-size setting sets it.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 * options.textScale, fixed: 13 * options.textScale } });
  }
  const response = await page.goto(origin + path);
  expect(response?.ok() || response?.status() === 403, path).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  return { page, context };
}

const pages = ['/sign-in', '/faq', '/__something-went-wrong', '/gallery', '/consent/unavailable', '/consent/expired'];
/** Administration pages, seen by the fixture participant as an administrator; the last one is a confirmation layer. */
const administrationPages = ['/admin', '/admin/invitations', '/admin/participants', '/admin/permissions', '/admin/participants?suspend=other-participant'];

test('text meets WCAG AA contrast on every page and component, in Light and Dark', async () => {
  for (const theme of ['light', 'dark'] as const) for (const path of [...pages, '/account', '/account/change-password', '/account/delete', ...administrationPages]) {
    const { page, context } = await open(path, { theme, signedIn: true });
    await page.evaluate(() => { for (const details of document.querySelectorAll('details')) details.open = true; });
    expect(await lowContrast(page), `${theme} ${path}`).toEqual([]);
    await context.close();
  }
}, 120_000);

test('every focusable element shows a focus indicator, different from its resting style, when reached by keyboard', async () => {
  for (const path of ['/sign-in', '/gallery', '/account']) {
    const { page, context } = await open(path, { signedIn: path !== '/sign-in' });
    const seen: string[] = [];
    for (const focused of await focusWalk(page)) {
      seen.push(focused.key);
      expect(focused.indicator, `${path} ${focused.key}`).toBe(true);
    }
    expect(seen.length, path).toBeGreaterThan(path === '/gallery' ? 40 : 8);
    if (path === '/sign-in') {
      expect(seen.slice(0, 4).map(key => key.split('[')[0])).toEqual(['a#.logo', 'input#field-email.field-input', 'input#field-password.field-input', 'button#.button button--primary button--block']);
      if (shots) { await page.locator('#field-password').focus(); await page.keyboard.press('Tab'); await page.screenshot({ path: `${shots}/focus-sign-in-button.png` }); }
    }
    await context.close();
  }
}, 120_000);

test('a Settings section shows Back to Settings and its title on a phone and the tab bar on a wide screen; a page inside a section keeps its own Back and title', async () => {
  for (const [path, inside] of [['/account', false], ['/connections', false], ['/account/change-password', true]] as const) for (const width of [375, 1440]) {
    const { page, context } = await open(path, { signedIn: true, width });
    const wide = width > 600;
    const shown = await page.evaluate(() => {
      const visible = (element: Element) => { const box = element.getBoundingClientRect(); return box.width > 1 && box.height > 1; };
      return {
        title: visible(document.querySelector('h1')!),
        tabs: [...document.querySelectorAll('.tabs')].some(visible),
        back: [...document.querySelectorAll('.back')].filter(visible).map(element => element.getAttribute('href')),
      };
    });
    expect(shown, `${path} ${width}`).toEqual({ title: inside || !wide, tabs: wide, back: inside ? ['/account'] : wide ? [] : ['/'] });
    // One h1, which assistive technology reads in both sizes.
    expect(await page.getByRole('heading', { level: 1 }).count(), `${path} ${width}`).toBe(1);
    await context.close();
  }
}, 120_000);

test('the page title sits 24 px under Back, as the frames draw it, on a phone and on a wide screen', async () => {
  for (const path of ['/account', '/account/change-password', '/admin/permissions', '/admin/participants']) for (const width of [375, 1440]) {
    // A section's own page shows Back only on a phone.
    if (path === '/account' && width > 600) continue;
    const { page, context } = await open(path, { signedIn: true, width });
    const gap = await page.evaluate(() => {
      const visible = (element: Element) => { const box = element.getBoundingClientRect(); return box.width > 1 && box.height > 1; };
      const back = [...document.querySelectorAll('.back')].find(visible)!;
      return Math.round(document.querySelector('h1')!.getBoundingClientRect().top - back.getBoundingClientRect().bottom);
    });
    expect(gap, `${path} ${width}`).toBe(24);
    await context.close();
  }
}, 120_000);

test('rows and titles keep the frames\' measures: row names, row heights, separators and the text under a title', async () => {
  const { page, context } = await open('/gallery', { width: 375 });
  const measured = await page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect();
    const weight = (selector: string) => getComputedStyle(document.querySelector(selector)!).fontWeight;
    const navigating = [...document.querySelectorAll('.list-row')].find(row => !row.querySelector('.row-description'))!;
    const action = [...document.querySelectorAll('.action-row')].find(row => row.querySelector('.row-title--regular') && row.querySelector('.button'))!;
    const lines = (count: number) => [...document.querySelectorAll('.action-row')].find(row => row.querySelectorAll('.row-description').length === count - 1 && row.querySelector('.row-title')!.getClientRects().length === 1 && box(row.querySelector('.row-title')!).height < 30)!;
    const separated = document.querySelector('.group-body > * + *')!;
    const head = document.querySelector('.page-head')!;
    const layerText = [...document.querySelectorAll('.layer-text')].find(text => text.querySelector('p'))!;
    return {
      singleLineName: weight('.action-row .row-title--regular'), secondLineName: weight('.action-row .row-title:not(.row-title--regular)'),
      detailName: weight('.detail-row dt'), navigatingName: weight('.list-row .row-title'),
      navigatingRow: Math.round(box(navigating).height), actionRow: Math.round(box(action).height),
      twoLineRow: Math.round(box(lines(2)).height), threeLineRow: Math.round(box(lines(3)).height),
      actionEnd: Math.round(box(action).right - box(action.querySelector('.button')!).right),
      separatorStart: Math.round(parseFloat(getComputedStyle(separated, '::before').left)),
      underTitle: Math.round(box(head.querySelector('.page-description')!).top - box(head.querySelector('.page-title')!).bottom),
      underLayerTitle: Math.round(box(layerText.querySelector('p')!).top - box(layerText.querySelector('.page-title')!).bottom),
    };
  });
  expect(measured).toEqual({ singleLineName: '400', secondLineName: '500', detailName: '400', navigatingName: '500',
    navigatingRow: 64, actionRow: 64, twoLineRow: 62, threeLineRow: 84, actionEnd: 16, separatorStart: 16, underTitle: 8, underLayerTitle: 12 });
  await context.close();
}, 60_000);

test('a confirmation layer keeps the keyboard inside it: the page beneath is inert and focus starts in the layer', async () => {
  const database = await worker.getD1Database('AUTH_DB');
  const cookie = session.map(item => `${item.name}=${item.value}`).join('; ');
  const userId = (await (await worker.dispatchFetch(`${origin}/api/auth/get-session`, { headers: { cookie } })).json() as { user: { id: string } }).user.id;
  // Unlinking Google needs it next to the password.
  await database.prepare("INSERT INTO account (id,accountId,providerId,userId,createdAt,updatedAt) VALUES ('browser-google','browser-google-subject','google',?,?,?)").bind(userId, Date.now(), Date.now()).run();
  try {
    for (const [path, controls] of [['/account/delete', ['checkbox', 'Delete account', 'Cancel']], ['/account/unlink-google', ['Unlink Google', 'Cancel']]] as const) {
      const { page, context } = await open(path, { signedIn: true, width: 375 });
      // The browser applies autofocus at its next rendering step, not at load: wait for it (no page script is involved).
      await page.waitForFunction(() => Boolean(document.activeElement?.closest('.layer')), undefined, { timeout: 5000 });
      const reached: string[] = [];
      for (let step = 0; step < 8; step++) {
        await page.keyboard.press('Tab');
        const focused = await page.evaluate(() => {
          const element = document.activeElement;
          if (!element || element === document.body) return null;
          return { inLayer: Boolean(element.closest('.layer')), name: element instanceof HTMLInputElement ? element.type : element.textContent!.trim() };
        });
        if (!focused) continue;
        expect(focused.inLayer, `${path} reached ${focused.name}`).toBe(true);
        reached.push(focused.name);
      }
      expect([...new Set(reached)], path).toEqual(controls);
      await context.close();
    }
  } finally { await database.prepare("DELETE FROM account WHERE id='browser-google'").run(); }
}, 120_000);

test('200% text on a 320px phone keeps every page readable: no sideways scrolling, no clipped controls', async () => {
  for (const path of [...pages, '/account', '/account/change-password', ...administrationPages]) {
    const { page, context } = await open(path, { width: 320, textScale: 2, locale: 'es', signedIn: path.startsWith('/account') || path.startsWith('/admin') });
    expect(await page.evaluate(() => getComputedStyle(document.body).fontSize), path).toBe('32px');
    const problems = await overflowProblems(page);
    expect(problems, path).toEqual([]);
    if (shots) await page.screenshot({ path: `${shots}/text-200${path.replaceAll('/', '-')}-mobile-es.png`, fullPage: true });
    await context.close();
  }
}, 120_000);

test('the three emails keep their width and contrast at 600 and 390, Light and Dark, English and Spanish, and with images blocked', async () => {
  for (const kind of ['invitation', 'verification', 'recovery'] as const) for (const locale of ['en', 'es'] as const)
    for (const width of [600, 390]) for (const scheme of ['light', 'dark', 'blocked'] as const) {
      const name = `email-${kind}-${width}-${locale}-${scheme}`;
      // Email clients show the email at their own width; dark is the reader's system setting.
      const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme === 'dark' ? 'dark' : 'light' });
      await context.route('**/*', async route => {
        if (scheme === 'blocked' && route.request().resourceType() === 'image') return route.abort();
        const response = await worker.dispatchFetch(route.request().url());
        await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
      });
      const page = await context.newPage();
      expect((await page.goto(`${origin}/gallery/email/${kind}/${locale}`))?.ok(), name).toBe(true);
      await page.waitForLoadState('load');
      const result = await page.evaluate(() => {
        const visible = [...document.images].filter(image => image.getClientRects().length);
        return {
          scrollWidth: document.documentElement.scrollWidth,
          logos: visible.map(image => ({ variant: image.className, alt: image.alt, loaded: image.complete && image.naturalWidth > 0 })),
        };
      });
      // A 72-character token wraps inside the link: the email never gets wider than the window.
      expect(result.scrollWidth, name).toBeLessThanOrEqual(width);
      expect(result.logos, name).toEqual([{ variant: scheme === 'dark' ? 'logo-dark' : 'logo-light', alt: brand.name, loaded: scheme !== 'blocked' }]);
      expect(await lowContrast(page), name).toEqual([]);
      if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
      await context.close();
    }
}, 300_000);

test.runIf(Boolean(shots))('review screenshots', async () => {
  for (const [name, path, options] of [
    ['sign-in', '/sign-in', {}], ['faq', '/faq', {}], ['something-went-wrong', '/__something-went-wrong', {}], ['account', '/account', { signedIn: true }],
  ] as const)
    for (const locale of ['en', 'es'] as const) for (const theme of ['light', 'dark'] as const) for (const width of [390, 1440]) {
      const { page, context } = await open(path, { ...options, locale, theme, width });
      if (name === 'faq') await page.locator('details.faq-item').first().evaluate(details => { (details as HTMLDetailsElement).open = true; });
      await page.screenshot({ path: `${shots}/${name}-${width < 600 ? 'mobile' : 'desktop'}-${locale}-${theme}.png`, fullPage: true });
      await context.close();
    }
  // Sign in with a wrong password (C3), and the footer's Language menu open.
  for (const width of [375, 1440]) {
    const { page, context } = await open('/sign-in', { width });
    await page.fill('#field-email', 'participant@example.invalid');
    await page.fill('#field-password', 'not-the-password');
    await page.click('button.button--primary');
    await page.waitForSelector('.message--error');
    await page.screenshot({ path: `${shots}/sign-in-error-${width < 600 ? 'mobile' : 'desktop'}-en-light.png`, fullPage: true });
    await page.click('.language summary');
    await page.locator('.shell-footer').screenshot({ path: `${shots}/footer-language-open-${width < 600 ? 'mobile' : 'desktop'}.png` });
    await context.close();
  }
  for (const locale of ['en', 'es'] as const) for (const theme of ['light', 'dark'] as const) {
    const { page, context } = await open('/gallery', { locale, theme, width: 1440 });
    await page.screenshot({ path: `${shots}/gallery-${locale}-${theme}.png`, fullPage: true });
    await context.close();
  }
  for (const path of ['/setup', '/account', '/connections', '/connect-clients']) {
    const { page, context } = await open(path, { signedIn: true, width: 1440 });
    await page.screenshot({ path: `${shots}/existing${path.replaceAll('/', '-')}-desktop-en-light.png`, fullPage: true });
    await context.close();
  }
}, 300_000);

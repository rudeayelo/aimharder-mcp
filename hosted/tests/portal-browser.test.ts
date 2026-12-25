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

/** Text whose contrast with its background is below WCAG AA (4.5:1, or 3:1 for large text). */
function lowContrast(page: Page) {
  return page.evaluate(() => {
    const parse = (value: string) => [...value.matchAll(/rgba?\(([^)]+)\)/g)].map(match => {
      const [r, g, b, a = 1] = match[1]!.split(/[\s,/]+/).filter(Boolean).map(Number) as [number, number, number, number?];
      return { r, g, b, a };
    });
    const over = (top: { r: number; g: number; b: number; a: number }, bottom: { r: number; g: number; b: number }) =>
      ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
    const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const channel = (value: number) => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => {
      const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
      return (light + 0.05) / (dark + 0.05);
    };
    /** Possible backgrounds behind an element: every stop of a gradient, alpha layers composited. */
    const backgrounds = (element: Element): { r: number; g: number; b: number; a: number }[] => {
      const layers: { r: number; g: number; b: number; a: number }[] = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.backgroundImage.includes('gradient')) {
          const stops = parse(style.backgroundImage);
          return stops.map(stop => layers.reduceRight((below, layer) => over(layer, below), stop));
        }
        const [color] = parse(style.backgroundColor);
        if (color && color.a > 0) {
          if (color.a >= 1) return [layers.reduceRight((below, layer) => over(layer, below), color)];
          layers.push(color);
        }
      }
      return [layers.reduceRight((below, layer) => over(layer, below), { r: 255, g: 255, b: 255, a: 1 })];
    };
    const failures: string[] = [];
    for (const element of document.querySelectorAll('body *')) {
      if (!(element instanceof HTMLElement) || element.closest('[aria-hidden=true], .visually-hidden, :disabled, [aria-disabled=true], option, svg')) continue;
      if (![...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())) continue;
      if (!element.getClientRects().length) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const [color] = parse(style.color);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      for (const background of backgrounds(element)) {
        const value = ratio(color!.a < 1 ? over(color!, background) : color!, background);
        if (value < (large ? 3 : 4.5)) failures.push(`${element.tagName.toLowerCase()}.${element.className} «${element.textContent!.trim().slice(0, 40)}» ${value.toFixed(2)}`);
      }
    }
    return failures;
  });
}

const pages = ['/sign-in', '/faq', '/__something-went-wrong', '/gallery'];

test('text meets WCAG AA contrast on every page and component, in Light and Dark', async () => {
  for (const theme of ['light', 'dark'] as const) for (const path of [...pages, '/aimharder', '/account', '/account/change-password', '/account/delete']) {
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
    for (let step = 0; step < 300; step++) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        // Stop when focus leaves the page or comes back to an element already visited.
        if (!element || element === document.body || element.dataset.focusVisited) return null;
        element.dataset.focusVisited = 'true';
        // The indicator is what changes on focus: the same element's ring or outline, focused and not.
        const ring = () => { const style = getComputedStyle(element); return `${style.boxShadow}|${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`; };
        const focusedRing = ring();
        element.blur();
        const restingRing = ring();
        element.focus();
        const indicator = focusedRing !== restingRing;
        return { key: `${element.tagName.toLowerCase()}#${element.id}.${element.className}[${element.getAttribute('name') ?? element.getAttribute('href') ?? element.textContent?.trim().slice(0, 20)}]`, indicator };
      });
      if (!focused) break;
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

test('rows and titles keep the frames\' measures: row names, row heights, separators and the text under a title', async () => {
  const { page, context } = await open('/gallery', { width: 375 });
  const measured = await page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect();
    const weight = (selector: string) => getComputedStyle(document.querySelector(selector)!).fontWeight;
    const navigating = [...document.querySelectorAll('.list-row')].find(row => !row.querySelector('.row-description'))!;
    const action = [...document.querySelectorAll('.action-row')].find(row => row.querySelector('.row-title--regular') && row.querySelector('.button'))!;
    const separated = document.querySelector('.group-body > * + *')!;
    const head = document.querySelector('.page-head')!;
    const layerText = [...document.querySelectorAll('.layer-text')].find(text => text.querySelector('p'))!;
    return {
      singleLineName: weight('.action-row .row-title--regular'), secondLineName: weight('.action-row .row-title:not(.row-title--regular)'),
      detailName: weight('.detail-row dt'), navigatingName: weight('.list-row .row-title'),
      navigatingRow: Math.round(box(navigating).height), actionRow: Math.round(box(action).height),
      actionEnd: Math.round(box(action).right - box(action.querySelector('.button')!).right),
      separatorStart: Math.round(parseFloat(getComputedStyle(separated, '::before').left)),
      underTitle: Math.round(box(head.querySelector('.page-description')!).top - box(head.querySelector('.page-title')!).bottom),
      underLayerTitle: Math.round(box(layerText.querySelector('p')!).top - box(layerText.querySelector('.page-title')!).bottom),
    };
  });
  expect(measured).toEqual({ singleLineName: '400', secondLineName: '500', detailName: '400', navigatingName: '500',
    navigatingRow: 64, actionRow: 64, actionEnd: 16, separatorStart: 16, underTitle: 8, underLayerTitle: 12 });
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
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest('.layer'))), path).toBe(true);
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
  for (const path of [...pages, '/account', '/account/change-password']) {
    const { page, context } = await open(path, { width: 320, textScale: 2, locale: 'es', signedIn: path.startsWith('/account') });
    expect(await page.evaluate(() => getComputedStyle(document.body).fontSize), path).toBe('32px');
    const problems = await page.evaluate(() => {
      const found: string[] = [];
      if (document.documentElement.scrollWidth > window.innerWidth) found.push(`page is ${document.documentElement.scrollWidth}px wide`, ...[...document.querySelectorAll<HTMLElement>('body *')].filter(element => element.getBoundingClientRect().right > window.innerWidth + 1).map(element => `${element.tagName.toLowerCase()}.${element.className} ends at ${Math.round(element.getBoundingClientRect().right)}`).slice(0, 8));
      for (const element of document.querySelectorAll<HTMLElement>('.button, .tabs a, summary, .link, .field-label, .message, .list-row'))
        if (element.getClientRects().length && !element.closest('.gallery-layer') && (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1))
          found.push(`${element.className} «${element.textContent!.trim().slice(0, 30)}» clipped`);
      return found;
    });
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
    ['sign-in', '/sign-in', {}], ['faq', '/faq', {}], ['something-went-wrong', '/__something-went-wrong', {}],
  ] as const)
    for (const locale of ['en', 'es'] as const) for (const theme of ['light', 'dark'] as const) for (const width of [375, 1440]) {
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
  for (const path of ['/', '/account', '/aimharder', '/connections', '/connect-clients']) {
    const { page, context } = await open(path, { signedIn: true, width: 1440 });
    await page.screenshot({ path: `${shots}/existing${path === '/' ? '-home' : path.replaceAll('/', '-')}-desktop-en-light.png`, fullPage: true });
    await context.close();
  }
}, 300_000);

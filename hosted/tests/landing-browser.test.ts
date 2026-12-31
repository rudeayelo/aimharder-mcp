// The landing in a real Chromium: what moves, that it stops off-screen, in a
// hidden tab and with reduced motion, that the page is complete without movement or script, and that
// it can be read and used at any width, with large text and with a keyboard.
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright-core';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { brand } from '../src/brand.js';
import { focusWalk, lowContrast, overflowProblems } from './browser-checks.js';

const candidates = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
const upstream = new SyntheticAimHarder();
let portal: Portal;
let browser: Browser;

beforeAll(async () => {
  const executablePath = process.env.KETTLE_CHROMIUM ?? candidates.find(candidate => existsSync(candidate));
  if (!executablePath) throw new Error('No Chromium found; set KETTLE_CHROMIUM to a Chromium or Chrome executable');
  portal = await startPortal(upstream, 'landing-browser-worker');
  // Software WebGL, as in the Kettle checks, so the Kettle draws without a GPU.
  browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}, 60_000);
afterAll(async () => { await browser?.close(); await portal?.dispose(); expect(upstream.unexpected).toEqual([]); });

type Options = { /** Runs before the page opens: what its requests get, or what the browser has. */ before?: (context: BrowserContext) => Promise<unknown>; width?: number; height?: number; locale?: 'en' | 'es'; theme?: 'light' | 'dark'; textScale?: number; context?: BrowserContextOptions };
/** `frames`: how many frames the Kettle has drawn, each with several draw calls. `background`: how many the living backgrounds have, together. */
type Watch = { violations: string[]; draws: number; frames: number; background: number };
async function open(options: Options = {}) {
  const width = options.width ?? 1280;
  const context = await browser.newContext({ viewport: { width, height: options.height ?? (width < 600 ? 844 : 900) }, ...options.context });
  /** Every address the page asks for, and when it asked for the Kettle, against its own load event. */
  const requested: string[] = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    requested.push(url.origin === origin ? url.pathname : url.href);
    if (url.origin !== origin) return route.abort();
    const response = await portal.worker.dispatchFetch(url.href, { headers: await route.request().allHeaders(), redirect: 'manual' });
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
  });
  await context.addCookies([
    { name: 'portal_lang', value: options.locale ?? 'en', url: origin },
    ...(options.theme ? [{ name: 'portal_theme', value: options.theme, url: origin }] : []),
  ]);
  await context.addInitScript(() => {
    const watch = { violations: [] as string[], draws: 0, frames: 0, background: 0 };
    let frame: unknown;
    const drawn = () => { watch.draws++; if (frame !== document.timeline.currentTime) { frame = document.timeline.currentTime; watch.frames++; } };
    Object.assign(window, { watch });
    addEventListener('securitypolicyviolation', event => watch.violations.push(`${event.violatedDirective} ${event.blockedURI}`));
    const draw = WebGL2RenderingContext.prototype.drawElementsInstanced, plain = WebGL2RenderingContext.prototype.drawElements;
    const triangles = WebGLRenderingContext.prototype.drawArrays;
    WebGLRenderingContext.prototype.drawArrays = function (...args) { watch.background++; return triangles.apply(this, args); };
    WebGL2RenderingContext.prototype.drawElementsInstanced = function (...args) { drawn(); return draw.apply(this, args); };
    WebGL2RenderingContext.prototype.drawElements = function (...args) { drawn(); return plain.apply(this, args); };
  });
  await options.before?.(context);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  if (options.textScale) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 * options.textScale, fixed: 13 * options.textScale } });
  }
  await page.goto(origin);
  return { page, context, requested, errors };
}
const watch = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { watch: Watch }).watch }));
const center = (page: Page, selector: string) => page.locator(selector).evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
/** CSS and Web Animations that are running under an element. */
const running = (page: Page, selector: string) => page.locator(selector).evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length);
/** The questions' conversation as it reads now. */
const slots = (page: Page) => page.locator('.ask-play').evaluate(play => [...play.children].map(bubble => (bubble as HTMLElement).dataset.slot).join(' '));

test('the hero plays once and rests as it was written, with the live Kettle in the picture’s place; no CSP violation, nothing from another origin', async () => {
  const { page, context, requested, errors } = await open();
  const talk = page.locator('.hero-talk'), chat = page.locator('.hero-chat'), before = await chat.boundingBox();
  const fontsReady = await page.evaluate(() => document.fonts.ready.then(() => performance.now()));
  await page.waitForSelector('.hero-talk[data-talk=playing]');
  await page.waitForSelector('.hero-kettle.is-live canvas', { timeout: 30_000 });
  // The Kettle's script and body are asked for only after the page has everything of its own.
  const [script, loaded] = await page.evaluate(() => [
    performance.getEntriesByType('resource').find(entry => entry.name.includes('/landing-kettle.'))!.startTime,
    (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).loadEventStart,
  ]);
  expect(script).toBeGreaterThanOrEqual(loaded!);
  await page.waitForSelector('.hero-talk[data-talk=done]', { timeout: 30_000 });
  expect(await talk.locator('.bubble').evaluateAll(bubbles => bubbles.map(bubble => [getComputedStyle(bubble).opacity, bubble.classList.contains('writing')]))).toEqual(Array(4).fill(['1', false]));
  expect(await chat.boundingBox()).toEqual(before);
  // A written answer has its final lines from the first word: nothing on the page shifts, by the browser's own measure.
  expect(await page.evaluate(after => new Promise(resolve => {
    new PerformanceObserver(list => resolve((list.getEntries() as (PerformanceEntry & { sources: { node: Element | null }[] })[]).filter(shift => shift.startTime > after).map(shift => [Math.round(shift.startTime - after), ...shift.sources.map(({ node }) => node?.className || node?.nodeName)]))).observe({ type: 'layout-shift', buffered: true });
    setTimeout(resolve, 500, []);
  }), fontsReady)).toEqual([]);
  expect((await watch(page)).draws).toBeGreaterThan(0);
  expect((await watch(page)).violations).toEqual([]);
  expect(errors).toEqual([]);
  // Assistive technology gets the conversation once, and no field: it is only a picture of one.
  const said = await page.locator('.hero-chat').ariaSnapshot();
  expect([said.split('Book me into').length - 1, said.includes('Your message')]).toEqual([1, false]);
  // The drawing's Kettle has a file for each layout, and only the one that shows is loaded.
  await center(page, '.net-flow');
  await page.waitForFunction(() => (document.querySelector('.net-kettle img') as HTMLImageElement).complete);
  expect(requested.filter(path => path.includes('kettle-network'))).toEqual([expect.stringContaining('network-wide')]);
  expect(requested.filter(address => !address.startsWith('/'))).toEqual([]);
  await context.close();
}, 90_000);

/** The hero's conversation as it reads now: whether it plays, how many of its bubbles are being written and how many show, and what its field has. */
const heroTalk = (page: Page) => page.locator('.hero-talk').evaluate(talk => ({ state: (talk as HTMLElement).dataset.talk, writing: talk.querySelectorAll('.writing').length, shown: [...talk.children].filter(bubble => getComputedStyle(bubble).opacity === '1').length, field: (talk.nextElementSibling as HTMLElement).innerText.trim() }));
const finished = { state: 'done', writing: 0, shown: 4, field: 'Your message…' };
test('a message goes up from the words typed in the field, which are on the same lines as in its bubble, and the field keeps its size', async () => {
  for (const options of [{ locale: 'en' }, { locale: 'es', width: 390 }] as const) {
    const { page, context } = await open(options);
    await page.waitForSelector('.hero-talk[data-talk=playing]');
    const seen = page.locator('.hero-chat').evaluate(chat => new Promise<{ typed: number[][]; sent: number[][]; heights: number[] }>(resolve => {
      const talk = chat.querySelector<HTMLElement>('.hero-talk')!, field = chat.querySelector<HTMLElement>('.hero-field')!, heights = new Set<number>(), typed: number[][] = [], sent: number[][] = [];
      const words = (element: Element) => { const range = document.createRange(); range.selectNodeContents(element); const { left, top, width, height } = range.getBoundingClientRect(); return [left, top, width, height].map(Math.round); };
      new MutationObserver(changes => {
        heights.add(field.offsetHeight);
        // Told before the next frame: a sent bubble is still where its movement starts.
        if (field.classList.contains('is-pressed')) typed.push(words(field.querySelector('.hero-typed')!));
        for (const { target } of changes) if (target instanceof Element && target.matches('.bubble--person.is-said')) sent.push(words(target));
        if (talk.dataset.talk === 'done') resolve({ typed, sent, heights: [...heights] });
      }).observe(chat, { subtree: true, attributes: true, attributeFilter: ['class', 'data-talk'] });
    }));
    await center(page, '.hero-chat');
    const { typed, sent, heights } = await seen;
    expect(typed, options.locale).toHaveLength(2);
    expect(heights, options.locale).toHaveLength(1);
    typed.forEach((box, message) => box.forEach((value, side) => expect(Math.abs(value - sent[message]![side]!), `${options.locale}, message ${message + 1}: ${box} → ${sent[message]}`).toBeLessThanOrEqual(1)));
    await context.close();
  }
}, 60_000);

test('an answer is written on the same lines it rests on, never larger than there, and its dots stay where they are', async () => {
  for (const options of [{ width: 390, locale: 'es' }, { width: 1280, locale: 'en' }] as const) {
    const { page, context } = await open(options);
    await center(page, '.hero-chat');
    // [lines while it is written, lines at rest, places its dots have had, how much higher than at rest it has been] of each answer.
    const lines = await page.locator('.hero-talk').evaluate(talk => new Promise<number[][]>(resolve => {
      const seen: number[][] = [], dots = [new Set<number>(), new Set<number>()], over = [0, 0], rows = (words: Element[]) => new Set(words.map(word => Math.round(word.getBoundingClientRect().top))).size;
      const look = () => {
        const copy = talk.querySelector('.writing');
        const answers = [...talk.querySelectorAll('.bubble--answer:not(.writing)')], bubble = answers.find(answer => !answer.classList.contains('is-said'));
        if (copy && bubble) {
          const range = document.createRange();
          range.selectNodeContents(bubble.querySelector('span')!);
          const rest = new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
          const answer = answers.indexOf(bubble);
          over[answer] = Math.max(over[answer]!, Math.round((copy as HTMLElement).offsetHeight - (bubble as HTMLElement).offsetHeight));
          // Inside the bubble, which itself comes in from below.
          dots[answer]!.add(Math.round(copy.querySelector('.dots b')!.getBoundingClientRect().top - copy.getBoundingClientRect().top));
          seen[answer] = [rows([...copy.querySelectorAll('i')]), rest, dots[answer]!.size, over[answer]!];
        }
        if ((talk as HTMLElement).dataset.talk === 'done') resolve(seen); else requestAnimationFrame(look);
      };
      look();
    }));
    expect(lines).toHaveLength(2);
    for (const [written, rests, places, over] of lines) expect([written, places, over], String(options.width)).toEqual([rests, 1, 0]);
    await context.close();
  }
}, 60_000);

/** A window so low that the conversation starts under it. */
const beforeTheTalk = 160;
/** The living background needs a GPU, and this browser draws with the processor: the page is told that it has one. */
const withGPU = (context: BrowserContext) => context.addInitScript(() => {
  const read = WebGLRenderingContext.prototype.getParameter, unmaskedRenderer = 0x9246;
  WebGLRenderingContext.prototype.getParameter = function (name) { return name === unmaskedRenderer ? 'A GPU' : read.call(this, name); };
});
/** The hero with its live Kettle and its conversation still to begin: first only the part of the Kettle that stands under the chat is on screen. */
async function openKettleFirst(before?: Options['before']) {
  const opened = await open({ height: beforeTheTalk, ...(before && { before }) }), { page } = opened;
  await page.waitForSelector('.hero-talk[data-talk=playing]');
  await page.locator('.hero-chat').evaluate(chat => scrollTo({ top: scrollY + chat.getBoundingClientRect().bottom + 4, behavior: 'instant' }));
  await page.waitForSelector('.hero-kettle.is-live', { timeout: 30_000 });
  expect(await page.locator('.hero-talk .is-said, .hero-talk .writing').count()).toBe(0);
  return { ...opened, begin: async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  } };
}
const background = async (page: Page) => (await watch(page)).background;
const moves = async (page: Page, message: string) => { const now = await background(page); await expect.poll(() => background(page), { message, timeout: 10_000 }).toBeGreaterThan(now + 2); };
/** After the frame that may be on its way. */
const isStill = async (page: Page, message: string) => { await page.waitForTimeout(500); const now = await background(page); await page.waitForTimeout(1000); expect(await background(page), message).toBe(now); };
/** Headless Chromium has no tab to hide: the page is told what a browser would tell it. */
const hide = (page: Page, hidden: boolean) => page.evaluate(hidden => { Object.defineProperty(document, 'hidden', { configurable: true, value: hidden }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
/** Whether the page still listens to the mouse for the Kettle. */
async function followsMouse(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'window' });
  const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId! });
  await cdp.detach();
  return listeners.some(({ type }) => type === 'pointermove');
}

test('the Kettle has an emote for each answer: one while the first is on its way, one when the second is written', async () => {
  // A Kettle that only takes note, and of how many bubbles had been said: the frames an emote draws depend on the machine.
  const { page, context, begin } = await openKettleFirst(context => context.route('**/landing-kettle.*.js', route => route.fulfill({ contentType: 'text/javascript', body: `
    window.played = [];
    export const liveKettle = async stage => {
      stage.classList.add('is-live');
      return { state: {}, stop() {}, play: clip => window.played.push([clip, document.querySelectorAll('.hero-talk .is-said').length]) };
    };` })));
  await begin();
  await page.waitForSelector('.hero-talk[data-talk=done]', { timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { played: [string, number][] }).played)).toEqual([['look-around', 1], ['tilted-spin', 3]]);
  await context.close();
}, 60_000);

test('the background of the hero and of the closing moves only where it can be seen, and follows a change of reduced motion while the page is open', async () => {
  const { page, context } = await open({ before: withGPU, context: { reducedMotion: 'reduce' } });
  await isStill(page, 'reduced motion');
  expect(await page.locator('.living').count()).toBe(0);
  // Nobody scrolls: the hero was already on screen.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForSelector('.hero .living.is-live', { timeout: 30_000 });
  await moves(page, 'the hero');
  await hide(page, true);
  await isStill(page, 'a hidden tab');
  await hide(page, false);
  await moves(page, 'the tab again');
  await center(page, '.net-flow');
  await isStill(page, 'off-screen');
  await center(page, '.end-footer');
  await page.waitForSelector('.end .living.is-live');
  await moves(page, 'the closing');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await isStill(page, 'reduced motion turned on');
  expect(await page.locator('.living:visible').count()).toBe(0);
  await context.close();
}, 60_000);

test('the hero is finished at once when it leaves the screen or reduced motion is turned on, and does not start afterwards', async () => {
  const leaves = await open({ width: 390 });
  await center(leaves.page, '.hero-chat');
  await leaves.page.waitForSelector('.hero-field.has-text');
  await center(leaves.page, '.end-footer');
  await expect.poll(() => heroTalk(leaves.page), { timeout: 2000 }).toEqual(finished);
  await leaves.context.close();

  // The first message is sent: the Kettle draws because it looks around.
  const turnsOn = await openKettleFirst(), frames = async () => (await watch(turnsOn.page)).frames, resting = await frames();
  await turnsOn.begin();
  await turnsOn.page.waitForSelector('.hero-talk .writing');
  await expect.poll(frames, { timeout: 5000 }).toBeGreaterThan(resting);
  await turnsOn.page.emulateMedia({ reducedMotion: 'reduce' });
  // Without reading any style before: that would change the order in which the browser tells the page.
  await turnsOn.page.waitForFunction(() => document.querySelector<HTMLElement>('.hero-talk')!.dataset.talk === 'done', undefined, { timeout: 2000 });
  expect(await heroTalk(turnsOn.page)).toEqual(finished);
  await turnsOn.page.waitForTimeout(500);
  const stopped = await frames();
  await turnsOn.page.waitForTimeout(1000);
  expect(await frames()).toBe(stopped);
  await turnsOn.context.close();

  // Turned on before the conversation has come into view.
  const waits = await open({ height: beforeTheTalk });
  await waits.page.waitForSelector('.hero-talk[data-talk=playing]');
  await waits.page.emulateMedia({ reducedMotion: 'reduce' });
  await waits.page.setViewportSize({ width: 1280, height: 900 });
  await waits.page.waitForTimeout(1000);
  expect(await heroTalk(waits.page)).toEqual(finished);
  await waits.context.close();
}, 60_000);

test('the conversation does not stay blank where its field cannot be seen, and ends at once when the tab is hidden with a message on its way up', async () => {
  // So low that the chat is on screen and its field is not.
  const low = await open({ height: 360 });
  await low.page.waitForSelector('.hero-talk[data-talk=playing]');
  expect((await low.page.locator('.hero-field').boundingBox())!.y).toBeGreaterThan(360);
  await expect.poll(() => heroTalk(low.page), { timeout: 10_000 }).toEqual(finished);
  await low.context.close();

  const { page, context } = await open();
  // Hidden before the next frame after sending: the bubble is still where its way up starts.
  const place = await page.locator('.hero-talk').evaluate(talk => new Promise<{ transform: string; moving: number }>(resolve => new MutationObserver((_, observer) => {
    const sent = talk.querySelector('.bubble.is-said');
    if (!sent) return;
    observer.disconnect();
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    resolve({ transform: getComputedStyle(sent).transform, moving: sent.getAnimations().length });
  }).observe(talk, { subtree: true, attributes: true, attributeFilter: ['class'] })));
  expect(place).toEqual({ transform: 'none', moving: 0 });
  expect(await heroTalk(page)).toEqual(finished);
  await page.waitForTimeout(2000);
  expect(await heroTalk(page)).toEqual(finished);
  await context.close();
}, 60_000);

test('a Kettle that cannot be drawn leaves its picture and nothing running, and its body is not loaded for a hero nobody sees or who asked for less motion', async () => {
  const noWebGL = (context: BrowserContext) => context.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) { return kind.startsWith('webgl') ? null : get.call(this, kind, ...rest); } as typeof get;
  });
  const noBody = (context: BrowserContext) => context.route('**/*.sog', route => route.fulfill({ status: 503 }));
  for (const [name, before] of [['no WebGL', noWebGL], ['no body', noBody], ['WebGL lost', undefined]] as const) {
    const { page, context, errors } = await open(before ? { before } : {});
    if (before) await page.waitForFunction(() => performance.getEntriesByType('resource').some(entry => entry.name.includes('/landing-kettle.')));
    else {
      await page.waitForSelector('.hero-kettle.is-live canvas', { timeout: 30_000 });
      expect(await followsMouse(page), name).toBe(true);
      await page.evaluate(() => document.querySelector<HTMLCanvasElement>('.hero-live canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
    }
    await page.waitForTimeout(1000);
    await expect.poll(() => followsMouse(page), { message: name }).toBe(false);
    expect(await page.locator('.hero-live canvas').count(), name).toBe(0);
    expect(await page.locator('.hero-kettle img').evaluate(image => getComputedStyle(image).visibility), name).toBe('visible');
    // Without a GPU the background is the styles' own, and still.
    expect(await page.locator('.living').count(), name).toBe(0);
    expect(errors, name).toEqual([]);
    await context.close();
  }

  // The Kettle's script takes its time; meanwhile the reader goes on, or asks for less motion.
  for (const change of ['scrolls away', 'reduced motion'] as const) {
    let arrive = () => {}, asked = () => {};
    const held = new Promise<void>(resolve => { arrive = resolve; }), requestedScript = new Promise<void>(resolve => { asked = resolve; });
    const { page, context, requested } = await open({ before: context => context.route('**/landing-kettle.*', async route => { asked(); await held; await route.fallback(); }) });
    const bodies = () => requested.filter(path => path.endsWith('.sog')).length;
    await requestedScript;
    if (change === 'reduced motion') await page.emulateMedia({ reducedMotion: 'reduce' });
    else await center(page, '.end-footer');
    await page.waitForTimeout(300);
    arrive();
    await page.waitForTimeout(1500);
    expect(bodies(), change).toBe(0);
    if (change === 'scrolls away') { await center(page, '.hero-kettle'); await expect.poll(bodies, { timeout: 5000 }).toBe(1); }
    await context.close();
  }
}, 90_000);

test('the questions and the drawing move on screen, and nothing runs off-screen or in a hidden tab', async () => {
  const { page, context } = await open({ width: 390 });
  await page.waitForSelector('.hero-kettle.is-live', { timeout: 30_000 });
  for (const [section, stage] of [['.ask', '.ask-stage'], ['.net', '.net-flow']] as const) {
    await center(page, stage);
    await page.waitForSelector(`${section} [data-motion=running], ${section}[data-motion=running]`);
    await expect.poll(() => running(page, section)).toBeGreaterThan(0);
    if (section === '.ask') { const start = await slots(page); await expect.poll(() => slots(page), { timeout: 10_000 }).not.toBe(start); }
    await hide(page, true);
    await expect.poll(() => running(page, section), { message: `${section} hidden` }).toBe(0);
    await hide(page, false);
    await expect.poll(() => running(page, section)).toBeGreaterThan(0);
  }
  // At the end of the page all of it is off-screen: no animation, no conversation, no WebGL.
  await center(page, '.end-footer');
  for (const section of ['.hero', '.ask', '.net']) await expect.poll(() => running(page, section), { message: section }).toBe(0);
  const [talk, { draws }] = [await slots(page), await watch(page)];
  await page.mouse.move(100, 100);
  await page.waitForTimeout(4000);
  expect(await slots(page)).toBe(talk);
  expect((await watch(page)).draws).toBe(draws);
  await context.close();
}, 90_000);

test('without JavaScript, and with reduced motion, the page is still, complete and readable, without a live Kettle or a living background', async () => {
  for (const [name, context] of [['no script', { javaScriptEnabled: false }], ['reduced motion', { reducedMotion: 'reduce' }]] as const) {
    const opened = await open({ width: 390, context });
    const { page, requested } = opened;
    await page.waitForLoadState('networkidle');
    for (const bubble of await page.locator('.hero-talk .bubble').all()) expect(await bubble.evaluate(element => getComputedStyle(element).opacity), name).toBe('1');
    expect(await page.locator('.hero-field').innerText(), name).toContain('Your message…');
    expect(await page.locator('.hero-kettle img').isVisible(), name).toBe(true);
    // The first two exchanges are on the page; the rest are for assistive technology.
    const exchanges = await page.locator('.ask-talk li').evaluateAll(items => items.map(item => item.getBoundingClientRect().height > 1));
    expect(exchanges, name).toEqual([true, true, false, false, false, false]);
    expect(await page.locator('.net-app').first().isVisible(), name).toBe(true);
    expect(await page.locator('.living').count(), name).toBe(0);
    expect(await page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length), name).toBe(0);
    expect(requested.filter(path => /landing-kettle|\.sog/.test(path)), name).toEqual([]);
    const answer = page.locator('#faq .faq-answer').first();
    expect(await answer.isVisible(), name).toBe(false);
    await page.locator('#faq summary').first().click();
    expect(await answer.isVisible(), name).toBe(true);
    await opened.context.close();
  }
}, 60_000);

test('the keyboard goes through the page in reading order with a visible focus, and the text has AA contrast in both themes', async () => {
  const { page, context } = await open({ before: withGPU });
  await page.waitForSelector('.hero-talk[data-talk=done]', { timeout: 30_000 });
  const seen = await focusWalk(page);
  expect(seen.filter(({ indicator }) => !indicator)).toEqual([]);
  expect(seen.map(({ key }) => /\[(.*)\]$/.exec(key)![1])).toEqual([
    '/', '#how-it-works', '#faq', '/sign-in', '/sign-in', `mailto:${brand.supportEmail}`,
    ...Array(5).fill(expect.anything()), '/sign-in', 'https://github.com/rudeayelo/aimharder-mcp', '/privacy', `mailto:${brand.supportEmail}`, expect.anything(), expect.anything(),
  ]);
  await context.close();
  for (const theme of ['light', 'dark'] as const) for (const width of [1280, 390]) {
    const { page, context } = await open({ theme, width, context: { reducedMotion: 'reduce' } });
    await page.locator('#faq details').evaluateAll(items => items.forEach(item => { (item as HTMLDetailsElement).open = true; }));
    expect(await lowContrast(page), `${theme} ${width}`).toEqual([]);
    await context.close();
  }
}, 90_000);

/** Text or controls that end outside the window: the hero clips what does not fit instead of widening the page. */
const cut = (page: Page) => page.locator(':is(h1, h2, p, .button, .bubble, .hero-placeholder, .net-name, summary, .end-links a):visible').evaluateAll(elements => elements
  .filter(element => !element.closest('.ask-texture, .ask-play, .visually-hidden, .ask-talk li:nth-child(n + 3), .ask-talk.is-behind'))
  .filter(element => { const { left, right } = element.getBoundingClientRect(); return left < 0 || right > innerWidth + 0.5 || element.scrollWidth > element.clientWidth + 1; })
  .map(element => `${element.tagName}.${element.className} «${element.textContent!.trim().slice(0, 30)}»`));

test('no sideways scrolling or cut text from 320 to 1920, nor with 200% text on a phone, in both languages', async () => {
  for (const locale of ['en', 'es'] as const) {
    const { page, context } = await open({ locale, context: { reducedMotion: 'reduce' } });
    for (const width of [320, 390, 640, 768, 1119, 1120, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect([...await overflowProblems(page), ...await cut(page)], `${locale} ${width}`).toEqual([]);
    }
    await context.close();
    const large = await open({ locale, width: 390, textScale: 2 });
    await large.page.waitForSelector('.hero-talk[data-talk]');
    expect([...await overflowProblems(large.page), ...await cut(large.page)], `${locale} 200%`).toEqual([]);
    await large.context.close();
  }
}, 90_000);

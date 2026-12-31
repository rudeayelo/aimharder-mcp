// Administration in a real Chromium: keyboard focus through the pages, and the
// Loading state of a pressed button while its form is on the way. With
// PORTAL_SCREENSHOTS=<directory> it also saves a screenshot of every state of
// the frames, mobile (390px) and desktop (1280px), Light and Dark,
// English and Spanish. Chromium's requests are answered by the local Worker
// runtime (no port); only the mail provider and AimHarder are synthetic.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { buildWorker } from '../build.mjs';
import { initializeTestRecovery } from './recovery-fixture.js';
import { seedAdministration } from './administration-seed.js';
import { SyntheticAimHarder } from './aimharder-portal-fixture.js';
import { accountObjects, enter, upstreamPassword, vault, readInEnglish } from './sign-in-fixture.js';

const origin = 'http://localhost:8787';
const secret = 'synthetic-browser-secret-with-at-least-32-characters';
const upstream = new SyntheticAimHarder();
const shots = process.env.PORTAL_SCREENSHOTS;
const candidates = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
let browser: Browser;
let mailing: Miniflare;
let noMail: Miniflare;
let mailFails = false;
let assetsDirectory = '';
/** While set, form posts wait for it: the page shows its Loading state meanwhile. */
const sessions = new Map<Miniflare, { name: string; value: string }[]>();

async function runtime(mail: boolean): Promise<Miniflare> {
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: 'dist/administration-browser-worker.js', compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    assets: { directory: assetsDirectory, routerConfig: { has_user_worker: true } }, d1Databases: ['AUTH_DB', 'RECOVERY_DB'], durableObjects: accountObjects,
    bindings: { ...vault, RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: secret,
      ...(mail ? { MAIL_FROM: 'noreply@example.invalid', RESEND_API_KEY: 'synthetic-resend-key' } : {}) },
    outboundService: request => {
      if (request.url !== 'https://api.resend.com/emails') return upstream.answer(request as unknown as Request);
      return mailFails ? new Response('synthetic-provider-error', { status: 503 }) : Response.json({ id: 'synthetic-message' });
    },
  }));
  await readInEnglish(worker).ready; await initializeTestRecovery(worker);
  const database = await worker.getD1Database('AUTH_DB');
  for (const name of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${name}`, 'utf8')).replaceAll('\n', ' '));
  await worker.dispatchFetch(`${origin}/__fixture`);
  await seedAdministration(database);
  sessions.set(worker, await signIn(worker, 'portal-fixture'));
  return worker;
}
/** Signs a seeded participant in with a synthetic AimHarder account of their own. */
async function signIn(worker: Miniflare, userId: string) {
  const [email, id] = [`${userId}@athletes.invalid`, userId === 'portal-fixture' ? 7101 : 7102];
  upstream.accounts.set(email, { id, password: upstreamPassword, gyms: [{ role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 }] });
  return (await enter(worker, origin, { userId, email, id })).split('; ').map(cookie => { const [name, ...value] = cookie.split('='); return { name: name!, value: value.join('=') }; });
}

beforeAll(async () => {
  const executablePath = process.env.KETTLE_CHROMIUM ?? candidates.find(candidate => existsSync(candidate));
  if (!executablePath) throw new Error('No Chromium found; set KETTLE_CHROMIUM to a Chromium or Chrome executable');
  ({ assetsDirectory } = await buildWorker('tests/mcp-auth-fixture-worker.ts', 'dist/administration-browser-worker.js'));
  [mailing, noMail] = await Promise.all([runtime(true), runtime(false)]);
  browser = await chromium.launch({ executablePath });
  if (shots) await mkdir(shots, { recursive: true });
}, 120_000);
afterAll(async () => { await browser?.close(); await mailing?.dispose(); await noMail?.dispose(); });

type Options = { worker?: Miniflare; theme?: 'light' | 'dark'; locale?: 'en' | 'es'; width?: number; textScale?: number; session?: { name: string; value: string }[] };

async function open(path: string, options: Options = {}): Promise<{ page: Page; context: BrowserContext }> {
  const worker = options.worker ?? mailing;
  const width = options.width ?? 1280;
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 800 } });
  await context.route('**/*', async route => {
    const request = route.request();
    const body = request.postDataBuffer();
    const sent = await request.allHeaders();
    let response = await worker.dispatchFetch(request.url(), { method: request.method(), headers: sent, redirect: 'manual', ...(body ? { body } : {}) });
    // Chromium does not route the request that follows a fulfilled redirect, so a form's 303 is followed here.
    // The browser then shows the next page under the form's URL; what the server answered is unchanged.
    if (request.method() === 'POST' && response.status === 303) {
      const { 'content-type': _type, 'content-length': _length, ...headers } = sent;
      response = await worker.dispatchFetch(new URL(response.headers.get('location')!, request.url()).href, { headers, redirect: 'manual' });
    }
    const headers = Object.fromEntries([...response.headers].filter(([name]) => name !== 'set-cookie'));
    const cookies = response.headers.getSetCookie();
    await route.fulfill({ status: response.status, headers: cookies.length ? { ...headers, 'set-cookie': cookies.join('\n') } : headers, body: Buffer.from(await response.arrayBuffer()) });
  });
  await context.addCookies([
    ...(options.theme ? [{ name: 'portal_theme', value: options.theme }] : []),
    ...(options.locale ? [{ name: 'portal_lang', value: options.locale }] : []),
    ...(options.session ?? sessions.get(worker)!),
  ].map(cookie => ({ ...cookie, url: origin })));
  const page = await context.newPage();
  if (options.textScale) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 * options.textScale, fixed: 13 * options.textScale } });
  }
  await page.goto(origin + path);
  await page.evaluate(() => document.fonts.ready);
  return { page, context };
}

/**
 * Presses the button and returns with its Loading state on screen, before the
 * form leaves the page: the first submission is cancelled, and `pending.js`
 * still marks the button (Chromium does not paint or run scripts in a page whose
 * form request is held, so the page is caught before that). `release` sends the form.
 */
async function pressAndHold(page: Page, selector: string) {
  await page.evaluate(target => {
    const form = document.querySelector<HTMLButtonElement>(target)!.form!;
    form.addEventListener('submit', event => event.preventDefault(), { once: true });
  }, selector);
  await page.click(selector);
  await page.waitForSelector(`${selector}[aria-busy=true] .spinner`);
  return async () => {
    await Promise.all([page.waitForNavigation(), page.evaluate(target => document.querySelector<HTMLButtonElement>(target)!.form!.submit(), selector)]);
    await page.evaluate(() => document.fonts.ready);
  };
}

test('keyboard reaches every control of Invitations and Permissions in order, each with a visible focus indicator', async () => {
  for (const [path, expected] of [
    ['/admin/invitations', ['input#field-email', 'button[Send invitation]', 'a[/admin/invitations?revoke=seed-ana]', 'a[/admin/invitations?revoke=seed-alejandro]']],
    ['/admin/permissions', ['input[user-publication]', 'input[user-deletion]', 'input[admin-publication]', 'input[admin-deletion]', 'button[Save permissions]']],
  ] as const) {
    const { page, context } = await open(path);
    const seen: string[] = [];
    for (let step = 0; step < 60; step++) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        if (!element || element === document.body || element.dataset.focusVisited) return null;
        element.dataset.focusVisited = 'true';
        // A button's ring has a short transition: read the end state, not a frame of it.
        const ring = () => { for (const animation of element.getAnimations()) animation.finish(); const style = getComputedStyle(element); return `${style.boxShadow}|${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`; };
        const focusedRing = ring();
        element.blur();
        const restingRing = ring();
        element.focus();
        const label = element.id ? `#${element.id}` : `[${element.getAttribute('name') ?? element.getAttribute('href') ?? element.textContent?.trim()}]`;
        return { key: `${element.tagName.toLowerCase()}${label}`, indicator: focusedRing !== restingRing };
      });
      if (!focused) break;
      seen.push(focused.key);
      expect(focused.indicator, `${path} ${focused.key}`).toBe(true);
    }
    // Back (to Settings on desktop), the three tabs, then the page's own controls in reading order.
    const start = seen.indexOf(expected[0]!);
    expect(seen.slice(start, start + expected.length), path).toEqual(expected);
    expect(seen.slice(0, start), path).toEqual(expect.arrayContaining(['a[/admin/invitations]', 'a[/admin/participants]', 'a[/admin/permissions]']));
    if (shots) {
      await page.locator(path === '/admin/invitations' ? 'a[href="/admin/invitations?revoke=seed-ana"]' : 'input[name="user-deletion"]').focus();
      await page.screenshot({ path: `${shots}/focus${path.replaceAll('/', '-')}-desktop-en-light.png` });
    }
    await context.close();
  }
}, 60_000);

test('a pressed button shows its Loading state until the next page arrives, a second press sends nothing more, and Back shows it ready again', async () => {
  const { page, context } = await open('/admin/permissions', { width: 390 });
  await page.click('input[name="user-publication"]');
  const posts: string[] = [];
  page.on('request', request => { if (request.method() === 'POST') posts.push(request.url()); });
  const release = await pressAndHold(page, '.cluster--end button');
  // A second press while the first is on its way is cancelled by the page.
  expect(await page.evaluate(() => {
    const form = document.querySelector<HTMLButtonElement>('.cluster--end button')!.form!;
    // pending.js listens on the document, after this listener: read the event once the press is over.
    let second: Event | undefined;
    form.addEventListener('submit', event => { second = event; }, { once: true });
    document.querySelector<HTMLButtonElement>('.cluster--end button')!.click();
    return second?.defaultPrevented;
  })).toBe(true);
  if (shots) await page.screenshot({ path: `${shots}/h7-permissions-saving-mobile-en-light.png`, fullPage: true });
  // The page restored by Back (back-forward cache) is ready again: no Loading, and a press marks it again.
  expect(await page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    const button = document.querySelector<HTMLButtonElement>('.cluster--end button')!;
    const ready = [button.getAttribute('aria-busy'), button.querySelector('.spinner')];
    button.form!.addEventListener('submit', event => event.preventDefault(), { once: true });
    button.click();
    return [...ready, button.getAttribute('aria-busy')];
  })).toEqual([null, null, 'true']);
  await release();
  expect(posts).toHaveLength(1);
  expect(await page.locator('.message--success').textContent()).toContain('Permissions saved');
  expect(await page.locator('input[name="user-publication"]').isChecked()).toBe(true);
  // Put the stored policy back for the other checks.
  await page.click('input[name="user-publication"]');
  await Promise.all([page.waitForNavigation(), page.click('.cluster--end button')]);
  await context.close();
}, 60_000);

test.runIf(Boolean(shots))('screenshots of every administration state', async () => {
  const database = await mailing.getD1Database('AUTH_DB');
  const quiet = await noMail.getD1Database('AUTH_DB');
  const name = (frame: string, width: number, locale: string, theme: string) => `${shots}/${frame}-${width < 600 ? 'mobile' : 'desktop'}-${locale}-${theme}.png`;
  type Step = (page: Page) => Promise<void>;
  const shoot = async (frame: string, path: string, options: Options & { steps?: Step; full?: boolean } = {}) => {
    const variants = options.locale ? [[options.locale, options.theme ?? 'light']] : [['en', 'light'], ['en', 'dark']];
    for (const width of options.width ? [options.width] : [390, 1280]) for (const [locale, theme] of variants) {
      const { page, context } = await open(path, { ...options, width, locale: locale as 'en' | 'es', theme: theme as 'light' | 'dark' });
      await options.steps?.(page);
      await page.screenshot({ path: name(frame, width, locale!, theme!), fullPage: options.full ?? true });
      await context.close();
    }
  };
  const send = (email: string, validate = true): Step => async page => {
    if (!validate) await page.evaluate(() => { document.querySelector('form')!.noValidate = true; });
    await page.fill('#field-email', email);
    await Promise.all([page.waitForNavigation(), page.click('.cluster--end button')]);
  };
  const reset = async () => {
    await database.exec("DELETE FROM portal_invitation WHERE email IN ('david.romero@example.com') AND acceptedAt IS NULL;");
    await database.exec("UPDATE portal_invitation SET revokedAt=NULL WHERE id='seed-ana'; UPDATE portal_participant SET status='active' WHERE userId='other-participant'; UPDATE portal_participant SET status='suspended' WHERE userId='seed-pablo'; UPDATE portal_activity_policy SET publication=0,deletion=0 WHERE role='user'; UPDATE portal_activity_policy SET publication=1,deletion=1 WHERE role='admin';");
  };

  // H0 way in, H1 index, H8 no access. The Settings index is for someone who has authorized an app (#112): a revoked grant is enough.
  await database.exec("INSERT OR IGNORE INTO portal_mcp_grant (id,userId,clientId,revocationGeneration,revokedAt) VALUES ('h0-ever-authorized','portal-fixture','fixture-client',0,0);");
  for (const locale of ['en', 'es'] as const) {
    await shoot('h0-settings-as-an-administrator', '/', { width: 390, locale });
    await shoot('h0-settings-as-an-administrator', '/connections', { width: 1280, locale });
  }
  await shoot('h0-settings-as-an-administrator', '/', { width: 390, locale: 'en', theme: 'dark' });
  await shoot('h0-settings-as-an-administrator', '/connections', { width: 1280, locale: 'en', theme: 'dark' });
  await shoot('h1-administration-index', '/admin', { width: 390 });
  const member = await signIn(mailing, 'other-participant');
  await shoot('h8-no-access', '/admin/invitations', { session: member });

  // H2 Invitations.
  for (const locale of ['es'] as const) for (const path of ['/admin/invitations', '/admin/participants', '/admin/permissions'])
    await shoot(`${path.split('/')[2] === 'invitations' ? 'h2' : path.split('/')[2] === 'participants' ? 'h4' : 'h7'}${path.replace('/admin/', '-')}-default`, path, { locale });
  await shoot('h2-invitations-default', '/admin/invitations');
  for (const width of [390, 1280]) for (const theme of ['light', 'dark'] as const) {
    const { page, context } = await open('/admin/invitations', { width, theme });
    await page.fill('#field-email', 'david.romero@example.com');
    const release = await pressAndHold(page, '.cluster--end button');
    await page.screenshot({ path: name('h2-invitations-sending', width, 'en', theme), fullPage: true });
    await release();
    await page.screenshot({ path: name('h2-invitations-sent', width, 'en', theme), fullPage: true });
    await context.close();
    await reset();
  }
  await shoot('h2-invitations-invalid-email', '/admin/invitations', { steps: send('david.romero.example.com', false) });
  await shoot('h2-invitations-already-a-participant', '/admin/invitations', { steps: send('lucia.moreno@example.com') });
  await shoot('h2-invitations-email-delivery-unavailable', '/admin/invitations', { worker: noMail, steps: send('david.romero@example.com') });
  mailFails = true;
  try { await shoot('h2-invitations-could-not-be-delivered', '/admin/invitations', { steps: async page => { await send('david.romero@example.com')(page); await reset(); } }); }
  finally { mailFails = false; }

  // H3 Revoke.
  await shoot('h3-revoke-invitation-confirm', '/admin/invitations?revoke=seed-ana', { full: false });
  for (const width of [390, 1280]) for (const theme of ['light', 'dark'] as const) {
    const { page, context } = await open('/admin/invitations?revoke=seed-ana', { width, theme });
    const release = await pressAndHold(page, '.layer form button');
    await page.screenshot({ path: name('h3-revoke-invitation-confirm-loading', width, 'en', theme) });
    // Another administrator revokes it first.
    await database.exec("UPDATE portal_invitation SET acceptedAt=1 WHERE id='seed-ana';");
    await release();
    await page.screenshot({ path: name('h3-revoke-invitation-no-longer-possible', width, 'en', theme), fullPage: true });
    await database.exec("UPDATE portal_invitation SET acceptedAt=NULL WHERE id='seed-ana';");
    await context.close();
  }

  // H4 Participants, H5 Suspend, H6 Reactivate.
  await shoot('h4-participants-default', '/admin/participants');
  await shoot('h5-suspend-confirm', '/admin/participants?suspend=other-participant', { full: false });
  await shoot('h5-suspend-confirm', '/admin/participants?suspend=other-participant', { width: 390, locale: 'es', full: false });
  await shoot('h6-reactivate-confirm', '/admin/participants?reactivate=seed-pablo', { full: false });
  await shoot('h6-reactivate-confirm', '/admin/participants?reactivate=seed-pablo', { width: 390, locale: 'es', full: false });
  for (const [frame, path, button] of [['h5-suspend-confirm-loading', '/admin/participants?suspend=other-participant', 'suspended'], ['h6-reactivate-confirm-loading', '/admin/participants?reactivate=seed-pablo', 'active']] as const)
    for (const width of [390, 1280]) for (const theme of ['light', 'dark'] as const) {
      const { page, context } = await open(path, { width, theme });
      const release = await pressAndHold(page, '.layer form button');
      await page.screenshot({ path: name(frame, width, 'en', theme) });
      if (button === 'suspended') {
        // Another administrator suspends her first: «Nothing changed».
        await database.exec("UPDATE portal_participant SET status='suspended' WHERE userId='other-participant';");
        await release();
        await page.screenshot({ path: name('h4-participants-nothing-changed', width, 'en', theme), fullPage: true });
      } else await release();
      await context.close();
      await reset();
    }
  await quiet.exec("UPDATE portal_participant SET status='suspended' WHERE userId<>'portal-fixture'; DELETE FROM portal_participant WHERE status='suspended';");
  await shoot('h4-participants-only-yourself', '/admin/participants', { worker: noMail });

  // H7 Permissions.
  await shoot('h7-permissions-default', '/admin/permissions');
  const save: Step = async page => { await page.click('input[name="user-publication"]'); await Promise.all([page.waitForNavigation(), page.click('.cluster--end button')]); };
  await shoot('h7-permissions-saved', '/admin/permissions', { steps: async page => { await save(page); await reset(); } });
  await database.exec("CREATE TRIGGER screenshot_policy_failure BEFORE UPDATE ON portal_activity_policy BEGIN SELECT RAISE(ABORT,'synthetic'); END;");
  try { await shoot('h7-permissions-could-not-be-saved', '/admin/permissions', { steps: save }); }
  finally { await database.exec('DROP TRIGGER screenshot_policy_failure;'); }
  await shoot('h7-permissions-saving', '/admin/permissions', { steps: async page => {
    await page.click('input[name="user-publication"]');
    await pressAndHold(page, '.cluster--end button');
  } });


  // H9 Could not load, and the 100-row limit.
  await quiet.exec('ALTER TABLE portal_invitation RENAME TO synthetic_unavailable;');
  try { await shoot('h9-could-not-load', '/admin/invitations', { worker: noMail }); }
  finally { await quiet.exec('ALTER TABLE synthetic_unavailable RENAME TO portal_invitation;'); }
  const now = Date.now();
  await quiet.batch(Array.from({ length: 100 }, (_, index) => quiet.prepare('INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,createdAt,revokedAt) VALUES (?,?,?,?,?,?)')
    .bind(`bulk-${index}`, `bulk-${index}@example.com`, `bulk-${index}`, now - 86_400_000, now - 200 * 86_400_000 + index, now)));
  await shoot('h2-invitations-100-row-limit', '/admin/invitations', { worker: noMail });

  // 200% text on a 320px phone.
  for (const path of ['/admin', '/admin/invitations', '/admin/participants', '/admin/permissions', '/admin/participants?suspend=other-participant'])
    for (const locale of ['en', 'es'] as const) {
      const { page, context } = await open(path, { width: 320, textScale: 2, locale });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
      await page.screenshot({ path: `${shots}/text-200${path.replace(/[/?=]/g, '-')}-mobile-${locale}.png`, fullPage: true });
      await context.close();
    }
}, 600_000);

// The access journey (#107) in a real Chromium: invitation, verification, sign
// in, recovery, Google and an AI app's sign-in, with the fields password
// managers read. Chromium's requests are answered by the local Worker runtime
// on an ephemeral local port; Google's consent screen and the mail sender are synthetic.
// With PORTAL_SCREENSHOTS=<directory> it also saves every access state in
// English and Spanish, Light and Dark, on a phone and a desktop.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer, request as httpRequest, type IncomingHttpHeaders, type Server } from 'node:http';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Miniflare } from 'miniflare';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { accessRuntime, buildAccessWorker, googleProfiles, invite as issue, lastLink, nextLink, openBindings, origin, resetLink, seedInvitation, verificationLink } from './access-runtime.js';
import { focusWalk, lowContrast, overflowProblems } from './browser-checks.js';

const shots = process.env.PORTAL_SCREENSHOTS;
const candidates = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'];
const password = 'synthetic-browser-password';
const closedToken = 'synthetic-closed-invitation';
/** An admitted person whose portal password the recovery states reset. */
const recovering = 'recovering@example.invalid';
let open: Miniflare;
let closed: Miniflare;
let browser: Browser;
let admin = '';
let people = 0;
let server: Server;
/** The runtime the local server answers with: the one the current browser context visits. */
let serving: Miniflare;

/** One request to the serving runtime's own HTTP listener, headers exactly as given. */
async function upstream(method: string, path: string, headers: Record<string, string | string[] | undefined>, body?: Buffer) {
  const address = new URL(await serving.ready);
  return new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const outgoing = httpRequest({ host: address.hostname, port: address.port, method, path, headers }, answer => {
      const chunks: Buffer[] = [];
      answer.on('data', chunk => chunks.push(chunk as Buffer));
      answer.on('end', () => resolve({ status: answer.statusCode!, headers: answer.headers, body: Buffer.concat(chunks) }));
    });
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

/**
 * The Worker behind an ephemeral local port; Chromium reaches the portal origin
 * there and no other host. Raw HTTP keeps the browser's own request headers.
 */
async function listen(): Promise<number> {
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const answer = await upstream(request.method ?? 'GET', request.url ?? '/', request.headers, Buffer.concat(chunks));
    const { 'transfer-encoding': _, ...headers } = answer.headers;
    response.writeHead(answer.status, { ...headers, 'content-length': String(answer.body.length) });
    response.end(answer.body);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as { port: number }).port;
}

beforeAll(async () => {
  const executablePath = process.env.KETTLE_CHROMIUM ?? candidates.find(candidate => existsSync(candidate));
  if (!executablePath) throw new Error('No Chromium found; set KETTLE_CHROMIUM to a Chromium or Chrome executable');
  const { assetsDirectory } = await buildAccessWorker();
  open = await accessRuntime(openBindings, assetsDirectory);
  // No mail sender: the A9 state.
  closed = await accessRuntime({ GOOGLE_CLIENT_ID: openBindings.GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET: openBindings.GOOGLE_CLIENT_SECRET }, assetsDirectory);
  await seedInvitation(closed, closedToken, 'closed@example.invalid');
  const signIn = await open.dispatchFetch(`${origin}/portal/sign-in`, { method: 'POST', redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ email: 'participant@example.invalid', password: 'synthetic-portal-password' }).toString() });
  admin = signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const signUp = await open.dispatchFetch(`${origin}/portal/sign-up`, { method: 'POST', redirect: 'manual', headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ invitation: (await invite(recovering)).token, email: recovering, password }).toString() });
  expect(signUp.status).toBe(200);
  expect((await open.dispatchFetch(lastLink(recovering, verificationLink), { redirect: 'manual' })).status).toBe(302);
  const port = await listen();
  browser = await chromium.launch({ executablePath, args: [`--host-resolver-rules=MAP ${new URL(origin).host} 127.0.0.1:${port}, MAP * ~NOTFOUND`] });
  if (shots) await mkdir(shots, { recursive: true });
}, 120_000);
afterAll(async () => { await browser?.close(); server?.close(); await open?.dispose(); await closed?.dispose(); });

type Variant = { locale?: 'en' | 'es'; theme?: 'light' | 'dark'; width?: number; textScale?: number };
/** Who the synthetic Google consent screen signs in as; 'unfinished' never completes the token exchange. */
type Google = { account: string };

async function visit(on: Miniflare, variant: Variant = {}): Promise<{ page: Page; context: BrowserContext; google: Google }> {
  const width = variant.width ?? 1440;
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 800 : 900 } });
  const google: Google = { account: '' };
  serving = on;
  // Synthetic Google: the portal's redirect to Google's consent screen comes back
  // as Google's answer, the callback with a code for `google.account`.
  await context.route(url => url.href === `${origin}/portal/google`, async route => {
    const request = route.request();
    const started = await upstream(request.method(), new URL(request.url()).pathname, { ...await request.allHeaders(), host: new URL(origin).host }, request.postDataBuffer() ?? undefined);
    const headers = Object.fromEntries(Object.entries(started.headers).filter(([name]) => name !== 'transfer-encoding')
      .map(([name, value]) => [name, Array.isArray(value) ? value.join('\n') : value ?? '']));
    const answer = { status: started.status, body: started.body, headers };
    const location = headers['location'] ?? '';
    if (!location.startsWith('https://accounts.google.com/')) return route.fulfill(answer);
    const consent = new URL(location);
    const callback = new URL(consent.searchParams.get('redirect_uri')!);
    callback.searchParams.set('state', consent.searchParams.get('state')!);
    const code = crypto.randomUUID();
    if (google.account !== 'unfinished') googleProfiles.set(code, { email: google.account, sub: `google-${google.account}` });
    callback.searchParams.set('code', code);
    await route.fulfill({ ...answer, headers: { ...answer.headers, location: callback.href } });
  });
  await context.addCookies([
    ...(variant.theme ? [{ name: 'portal_theme', value: variant.theme }] : []),
    ...(variant.locale ? [{ name: 'portal_lang', value: variant.locale }] : []),
  ].map(cookie => ({ ...cookie, url: origin })));
  const page = await context.newPage();
  if (variant.textScale) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 * variant.textScale, fixed: 13 * variant.textScale } });
  }
  return { page, context, google };
}

const go = (page: Page, path: string) => page.goto(path.startsWith('http') ? path : origin + path);
/** Click and wait for the page the click leads to. */
async function press(page: Page, selector: string) {
  await Promise.all([page.waitForEvent('load'), page.locator(selector).click()]);
}
const title = (page: Page) => page.locator('h1').textContent();
const path = (page: Page) => { const url = new URL(page.url()); return url.pathname; };
/** What a password manager reads from a form's visible fields. */
const fieldsOf = (page: Page, action: string) => page.evaluate(action => [...document.querySelectorAll<HTMLInputElement>(`form[action="${action}"] input:not([type=hidden])`)]
  .map(input => ({ name: input.name, type: input.type, autocomplete: input.autocomplete, readOnly: input.readOnly })), action);

const invite = (email: string) => issue(open, admin, email);
const person = (name: string) => `${name}-${++people}@example.invalid`;
/** An AI app's authorization request, as an MCP client opens it. */
const authorization = () => `/api/auth/oauth2/authorize?${new URLSearchParams({ response_type: 'code', client_id: 'fixture-client',
  redirect_uri: 'http://127.0.0.1:9999/callback', scope: 'openid mcp:access', state: 'synthetic-state',
  code_challenge: 'synthetic-code-challenge-0123456789-abcdefghijklmnop', code_challenge_method: 'S256', resource: `${origin}/mcp` })}`;

test('an invited person accepts, verifies, signs in and resets the portal password; others come with Google or from an AI app', async () => {
  const email = person('lucia');
  const { token } = await invite(email);
  let { page, context, google } = await visit(open);
  await go(page, `/accept-invitation?token=${token}`);
  expect(await title(page)).toBe('Accept your invitation');
  // A password manager saves the new password for the invited email, which cannot be changed.
  expect(await fieldsOf(page, '/portal/sign-up')).toEqual([
    { name: 'email', type: 'email', autocomplete: 'username', readOnly: true },
    { name: 'password', type: 'password', autocomplete: 'new-password', readOnly: false },
  ]);
  expect(await page.inputValue('input[name=email]')).toBe(email);
  await page.fill('input[name=password]', password);
  await press(page, 'form[action="/portal/sign-up"] button');
  expect(await title(page)).toBe('Check your email');
  await go(page, lastLink(email, verificationLink));
  expect(await title(page)).toBe('Email verified');
  await press(page, 'main a.button');
  expect(path(page)).toBe('/sign-in');
  expect(await fieldsOf(page, '/portal/sign-in')).toEqual([
    { name: 'email', type: 'email', autocomplete: 'username', readOnly: false },
    { name: 'password', type: 'password', autocomplete: 'current-password', readOnly: false },
  ]);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', password);
  await press(page, 'form[action="/portal/sign-in"] button');
  // Signing in lands on `/`, which sends someone who never authorized an app to first setup.
  expect(path(page)).toBe('/setup');
  await context.close();

  // Forgot the password: the link from the email sets a new one.
  ({ page, context } = await visit(open));
  await go(page, '/sign-in');
  await press(page, 'main a[href="/recover"]');
  expect(await title(page)).toBe('Reset your portal password');
  await page.fill('input[name=email]', email);
  const reset = await nextLink(email, resetLink, () => press(page, 'form[action="/portal/recovery"] button'));
  expect(await title(page)).toBe('Check your email');
  await go(page, reset);
  expect(path(page)).toBe('/reset-password');
  expect(await fieldsOf(page, '/portal/reset-password')).toEqual([{ name: 'password', type: 'password', autocomplete: 'new-password', readOnly: false }]);
  await page.fill('input[name=password]', 'synthetic-browser-new-password');
  await press(page, 'form[action="/portal/reset-password"] button');
  expect(await title(page)).toBe('Password updated');
  await press(page, 'main a.button');
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'synthetic-browser-new-password');
  await press(page, 'form[action="/portal/sign-in"] button');
  expect(path(page)).toBe('/setup');
  await context.close();

  // Another invited person accepts with Google and lands on first setup.
  const googleEmail = person('google');
  const googleInvitation = await invite(googleEmail);
  ({ page, context, google } = await visit(open));
  await go(page, `/accept-invitation?token=${googleInvitation.token}`);
  google.account = googleEmail;
  await press(page, 'form[action="/portal/google"] button');
  expect(page.url()).toBe(`${origin}/setup`);
  await context.close();

  // An AI app opens its sign-in: a wrong password keeps the request, the right one continues to its consent.
  ({ page, context } = await visit(open));
  await go(page, authorization());
  expect(path(page)).toBe('/sign-in');
  expect(await page.locator('main').textContent()).toContain('Synthetic MCP harness sent you here to connect.');
  await page.fill('input[name=email]', 'participant@example.invalid');
  await page.fill('input[name=password]', 'not-the-password');
  await press(page, 'form[action="/portal/sign-in"] button');
  expect(await page.locator('.message--error').textContent()).toContain('Email or password is incorrect');
  expect(await page.locator('main').textContent()).toContain('Synthetic MCP harness sent you here to connect.');
  await page.fill('input[name=password]', 'synthetic-portal-password');
  await press(page, 'form[action="/portal/sign-in"] button');
  expect(path(page)).toBe('/consent');
  await context.close();
}, 120_000);

/** Each access state, reached the way a person reaches it. */
const states: [name: string, reach: (page: Page, google: Google) => Promise<unknown>, on?: () => Miniflare][] = [
  ['a2-accept-invitation', async page => go(page, `/accept-invitation?token=${(await invite(person('a2'))).token}`)],
  ['a3-check-your-email', async page => {
    await go(page, `/accept-invitation?token=${(await invite(person('a3'))).token}`);
    await page.fill('input[name=password]', password);
    await press(page, 'form[action="/portal/sign-up"] button');
  }],
  ['a4a-invitation-expired', async page => {
    const { id, token } = await invite(person('a4a'));
    await (await open.getD1Database('AUTH_DB')).prepare('UPDATE portal_invitation SET expiresAt=? WHERE id=?').bind(Date.now() - 1, id).run();
    await go(page, `/accept-invitation?token=${token}`);
  }],
  ['a4b-invitation-unusable', async page => {
    const { id, token } = await invite(person('a4b'));
    await open.dispatchFetch(`${origin}/api/portal/invitations/${id}/revoke`, { method: 'POST', headers: { origin, cookie: admin } });
    await go(page, `/accept-invitation?token=${token}`);
  }],
  ['a4d-password-too-short', async page => {
    await go(page, `/accept-invitation?token=${(await invite(person('a4d'))).token}`);
    // The browser's own minimum-length check is skipped, as an older browser or a script would.
    await page.evaluate(() => { for (const form of document.forms) form.noValidate = true; });
    await page.fill('input[name=password]', 'short');
    await press(page, 'form[action="/portal/sign-up"] button');
  }],
  ['a6a-wrong-google-account', async (page, google) => {
    await go(page, `/accept-invitation?token=${(await invite(person('a6a'))).token}`);
    google.account = 'someone-else@example.invalid';
    await press(page, 'form[action="/portal/google"] button');
  }],
  ['a6b-google-failed', async (page, google) => {
    await go(page, '/sign-in');
    google.account = person('stranger');
    await press(page, 'form[action="/portal/google"] button');
  }],
  ['a7-existing-account', async (page, google) => {
    await go(page, '/sign-in');
    google.account = 'participant@example.invalid';
    await press(page, 'form[action="/portal/google"] button');
  }],
  ['a8-google-unavailable', async (page, google) => {
    await go(page, `/accept-invitation?token=${(await invite(person('a8'))).token}`);
    google.account = 'unfinished';
    await press(page, 'form[action="/portal/google"] button');
  }],
  ['a9-email-unavailable', async page => {
    await go(page, `/accept-invitation?token=${closedToken}`);
    await page.fill('input[name=password]', password);
    await press(page, 'form[action="/portal/sign-up"] button');
  }, () => closed],
  ['b2-email-verified', async page => {
    const email = person('b2');
    await go(page, `/accept-invitation?token=${(await invite(email)).token}`);
    await page.fill('input[name=password]', password);
    await press(page, 'form[action="/portal/sign-up"] button');
    await go(page, lastLink(email, verificationLink));
  }],
  ['b3a-verification-link-expired', page => go(page, '/api/auth/verify-email?token=synthetic-expired-link&callbackURL=%2Fverification-result')],
  ['b3b-invitation-ended', async page => {
    const email = person('b3b');
    const { id, token } = await invite(email);
    await go(page, `/accept-invitation?token=${token}`);
    await page.fill('input[name=password]', password);
    await press(page, 'form[action="/portal/sign-up"] button');
    await open.dispatchFetch(`${origin}/api/portal/invitations/${id}/revoke`, { method: 'POST', headers: { origin, cookie: admin } });
    await go(page, lastLink(email, verificationLink));
  }],
  ['b4-resend-verification', page => go(page, '/resend-verification')],
  ['b5-resend-requested', async page => {
    await go(page, '/resend-verification');
    await page.fill('input[name=email]', 'lucia@example.invalid');
    await press(page, 'form[action="/portal/send-verification"] button');
  }],
  ['b6-verify-first', async page => {
    const email = person('b6');
    await go(page, `/accept-invitation?token=${(await invite(email)).token}`);
    await page.fill('input[name=password]', password);
    await press(page, 'form[action="/portal/sign-up"] button');
    await go(page, '/sign-in');
    await page.fill('input[name=email]', email);
    await page.fill('input[name=password]', password);
    await press(page, 'form[action="/portal/sign-in"] button');
  }],
  ['c1-sign-in', page => go(page, '/sign-in')],
  ['c3-incorrect', async page => {
    await go(page, '/sign-in');
    await page.fill('input[name=email]', 'participant@example.invalid');
    await page.fill('input[name=password]', 'not-the-password');
    await press(page, 'form[action="/portal/sign-in"] button');
  }],
  ['c5-recover', page => go(page, '/recover')],
  ['c6-recovery-requested', async page => {
    await go(page, '/recover');
    await page.fill('input[name=email]', 'lucia@example.invalid');
    await press(page, 'form[action="/portal/recovery"] button');
  }],
  ['c8-set-new-password', async page => {
    await go(page, '/recover');
    await page.fill('input[name=email]', recovering);
    await go(page, await nextLink(recovering, resetLink, () => press(page, 'form[action="/portal/recovery"] button')));
  }],
  ['c10b-new-password-too-short', async page => {
    await go(page, '/recover');
    await page.fill('input[name=email]', recovering);
    await go(page, await nextLink(recovering, resetLink, () => press(page, 'form[action="/portal/recovery"] button')));
    await page.evaluate(() => { for (const form of document.forms) form.noValidate = true; });
    await page.fill('input[name=password]', 'short');
    await press(page, 'form[action="/portal/reset-password"] button');
  }],
  ['c9-password-updated', async page => {
    await go(page, '/recover');
    await page.fill('input[name=email]', recovering);
    await go(page, await nextLink(recovering, resetLink, () => press(page, 'form[action="/portal/recovery"] button')));
    await page.fill('input[name=password]', password);
    await press(page, 'form[action="/portal/reset-password"] button');
  }],
  ['c10a-recovery-link-expired', async page => {
    // A link already used.
    await go(page, '/recover');
    await page.fill('input[name=email]', recovering);
    const link = await nextLink(recovering, resetLink, () => press(page, 'form[action="/portal/recovery"] button'));
    await go(page, link);
    await page.fill('input[name=password]', password);
    await press(page, 'form[action="/portal/reset-password"] button');
    await go(page, link);
  }],
  ['d8-sign-in-from-ai-app', page => go(page, authorization())],
  ['e15-signed-out', async page => {
    await page.context().addCookies([{ name: 'better-auth.session_token', value: 'synthetic-ended-session', url: origin }]);
    await go(page, '/aimharder');
  }],
];

test('access pages meet WCAG AA contrast in Light and Dark, show focus by keyboard and keep 200% text readable on a 320px phone', async () => {
  for (const [name, reach, on] of states) for (const theme of ['light', 'dark'] as const) {
    const { page, context, google } = await visit(on?.() ?? open, { theme });
    await reach(page, google);
    expect(await lowContrast(page), `${theme} ${name}`).toEqual([]);
    await context.close();
  }
  for (const [name, reach, on] of states) {
    const { page, context, google } = await visit(on?.() ?? open, { width: 320, textScale: 2, locale: 'es' });
    await reach(page, google);
    expect(await overflowProblems(page), name).toEqual([]);
    if (shots) await page.screenshot({ path: `${shots}/text-200-${name}-mobile-es.png`, fullPage: true });
    await context.close();
  }
  // Keyboard: the invitation form in reading order, each stop with a visible indicator.
  const { page, context } = await visit(open);
  await states[0]![1](page, { account: '' });
  const seen: string[] = [];
  for (const focused of await focusWalk(page)) {
    seen.push(focused.key);
    expect(focused.indicator, focused.key).toBe(true);
  }
  expect(seen.slice(0, 5).map(key => key.split('[')[0])).toEqual(['a#.logo', 'input#field-email.field-input', 'input#field-password.field-input',
    'button#.button button--primary button--block', 'button#.button button--secondary button--block button--google theme-light']);
  if (shots) { await page.locator('#field-password').focus(); await page.keyboard.press('Tab'); await page.screenshot({ path: `${shots}/focus-a2-create-account.png` }); }
  await context.close();
}, 600_000);

test.runIf(Boolean(shots))('review screenshots of every access state', async () => {
  for (const [name, reach, on] of states)
    for (const locale of ['en', 'es'] as const) for (const theme of ['light', 'dark'] as const) for (const width of [375, 1440]) {
      const { page, context, google } = await visit(on?.() ?? open, { locale, theme, width });
      await reach(page, google);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${shots}/${name}-${width < 600 ? 'mobile' : 'desktop'}-${locale}-${theme}.png`, fullPage: true });
      await context.close();
    }
}, 1_800_000);

// The portal shell at the public Worker boundary, with Static Assets served by
// the local runtime: files and their caching, the CSP of each kind of page,
// and language and theme preferences that need no script.
import { readFile, readdir } from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildWorker } from '../build.mjs';
import { messages } from '../src/ui/i18n.js';
import { SyntheticAimHarder } from './aimharder-portal-fixture.js';
import { initializeTestRecovery } from './recovery-fixture.js';
import { accountObjects, cookieOf as sessionOf, enter, invite, upstreamPassword, vault, readInEnglish } from './sign-in-fixture.js';

const origin = 'http://localhost:8787';
const secret = 'synthetic-portal-ui-secret-with-at-least-32-characters';
const upstream = new SyntheticAimHarder();
const person = { userId: 'portal-fixture', email: 'ana.synthetic@example.invalid', id: 5101 };
let worker: Miniflare;
let session = '';
const get = (path: string, headers: Record<string, string> = {}) => worker.dispatchFetch(origin + path, { redirect: 'manual', headers });
const postForm = (path: string, fields: Record<string, string>, headers: Record<string, string> = {}) => worker.dispatchFetch(origin + path, {
  method: 'POST', redirect: 'manual', headers: { origin, 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(fields),
});
const cookieOf = (response: { headers: { getSetCookie(): string[] } }, name: string) => response.headers.getSetCookie().find(value => value.startsWith(`${name}=`));

beforeAll(async () => {
  const { assetsDirectory } = await buildWorker('tests/mcp-auth-fixture-worker.ts', 'dist/portal-ui-worker.js');
  worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: 'dist/portal-ui-worker.js', compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    assets: { directory: assetsDirectory, routerConfig: { has_user_worker: true } },
    d1Databases: ['AUTH_DB', 'RECOVERY_DB'], durableObjects: accountObjects,
    bindings: { ...vault, RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: secret,
      MAIL_FROM: 'noreply@example.invalid', RESEND_API_KEY: 'synthetic-resend-key' },
    outboundService: request => upstream.answer(request as unknown as Request),
  }));
  await readInEnglish(worker).ready; await initializeTestRecovery(worker);
  const database = await worker.getD1Database('AUTH_DB');
  for (const name of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${name}`, 'utf8')).replaceAll('\n', ' '));
  expect((await get('/__fixture')).status).toBe(200);
  upstream.accounts.set(person.email, { id: person.id, password: upstreamPassword, gyms: [{ role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 }] });
  session = await enter(worker, origin, person);
}, 60_000);
afterAll(async () => { await worker?.dispose(); });

test('Static Assets serves hashed files with long caching, and a missing file is a plain 404 that shadows no page', async () => {
  const html = await (await get('/sign-in')).text();
  const stylesheet = /<link rel="stylesheet" href="(\/assets\/portal\.[0-9a-f]{12}\.css)">/.exec(html)![1]!;
  const css = await get(stylesheet);
  expect(css.status).toBe(200);
  expect(css.headers.get('content-type')).toMatch(/^text\/css/);
  expect(css.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  expect(css.headers.get('x-content-type-options')).toBe('nosniff');
  const font = /url\((\/assets\/fonts\/geist-latin-wght-normal\.[0-9a-f]{12}\.woff2)\)/.exec(await css.text())![1]!;
  expect((await get(font)).headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  expect((await get(stylesheet, { 'if-none-match': css.headers.get('etag')! })).status).toBe(304);

  for (const path of ['/assets/portal.000000000000.css', '/assets/', '/_headers']) {
    const missing = await get(path);
    expect(missing.status, path).toBe(404);
    expect(missing.headers.get('cache-control') ?? '', path).not.toContain('immutable');
  }
  // Pages and endpoints still reach the Worker.
  expect((await get('/sign-in')).headers.get('content-type')).toBe('text/html; charset=utf-8');
  expect((await get('/api/auth/get-session')).status).toBe(200);
});

test('each kind of page has its complete CSP, and pages where a password is typed or an app is authorized run no script', async () => {
  const database = await worker.getD1Database('AUTH_DB');
  const kinds = [
    // [path, signed in, script it loads (copy.js or pending.js)]
    ['/sign-in', false, false],
    // An unknown invitation shows why it cannot be used.
    ['/accept-invitation?token=synthetic', false, false],
    ['/faq', false, false],
    ['/privacy', false, false],
    ['/account', true, 'pending'],
    ['/account/delete', true, false],
    // First setup, the Settings index and the celebration need a state of their own: tests/first-setup.test.ts.
    // The revoke confirmation needs an authorized app: tests/ai-apps.test.ts.
    ['/connections', true, false],
    ['/connect-clients', true, 'copy'],
    ['/connect-clients/chatgpt', true, 'copy'],
    ['/connect-clients/hermes', true, 'copy'],
    // The prompts an authorization ends on, reachable without signing in. Consent itself
    // is checked with a real authorization request in mcp-auth.test.ts and ai-apps.test.ts.
    ['/consent/unavailable', false, false],
    ['/consent/expired', false, false],
    ['/admin', true, false],
    ['/admin/invitations', true, 'pending'],
    ['/admin/participants', true, 'pending'],
    ['/admin/permissions', true, 'pending'],
  ] as const;
  await database.prepare("UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture'").run();
  try {
    for (const [path, signedIn, script] of kinds) {
      const response = await get(path, signedIn ? { cookie: session } : {});
      expect(response.status, path).toBe(path.startsWith('/accept-invitation') ? 410 : 200);
      expect(response.headers.get('content-security-policy'), path).toBe(`default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self';${script ? " script-src 'self';" : ''} form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);
      const html = await response.text();
      expect(html, path).not.toMatch(/<style|\sstyle=/);
      if (script) expect(html.match(/<script[^>]*>/g), path).toEqual([expect.stringMatching(new RegExp(`^<script src="/assets/${script}\\.[0-9a-f]{12}\\.js" defer>$`))]);
      else expect(html, path).not.toContain('<script');
    }
  } finally { await database.prepare("UPDATE portal_participant SET role='user' WHERE userId='portal-fixture'").run(); }
});

/** A page as a crawler asks for it, without Accept-Language, which the test's fetch always sends: this goes through the Worker's HTTP port. */
async function getWithoutLanguage(path: string, headers: Record<string, string> = {}): Promise<string> {
  const listening = await worker.ready;
  return new Promise<string>((resolve, reject) => {
    httpGet(new URL(path, listening), { headers: { host: new URL(origin).host, ...headers } }, answer => {
      let body = '';
      answer.setEncoding('utf8').on('data', chunk => { body += chunk; }).on('end', () => resolve(body));
    }).on('error', reject);
  });
}

test('language follows the saved choice, then the browser, then Spanish when the request names none, and returns to the same page', async () => {
  expect(await getWithoutLanguage('/sign-in')).toContain('<html lang="es">');
  expect(await getWithoutLanguage('/sign-in', { cookie: 'portal_lang=en' })).toContain('<html lang="en">');
  // A shared link, for a crawler that names no language.
  const shared = await getWithoutLanguage('/');
  expect(shared).toContain('<html lang="es">');
  expect(shared).toContain('<meta property="og:title" content="Más entrenar, menos tocar la pantalla">');
  expect(shared).toMatch(/<meta property="og:image" content="http:\/\/localhost:8787\/assets\/social\/card-es\.[0-9a-f]{12}\.png">/);
  // A reader of another language gets English; `*` names none.
  for (const [header, locale] of [['*', 'es'], ['*;q=0.5', 'es'], ['fr-FR, fr;q=0.9', 'en'], ['en-GB', 'en'], ['es-ES', 'es']] as const)
    expect(await (await get('/sign-in', { 'accept-language': header })).text(), header).toContain(`<html lang="${locale}">`);
  const browserSpanish = await (await get('/sign-in', { 'accept-language': 'fr-FR, es;q=0.8, en;q=0.5' })).text();
  expect(browserSpanish).toContain('<html lang="es">');
  expect(browserSpanish).toContain('<h1 class="page-title">Inicia sesión con tu cuenta de AimHarder</h1>');

  const chosen = await get('/lang/en?next=%2Fsign-in%3Fexpired%3D1');
  expect(chosen.status).toBe(303);
  expect(chosen.headers.get('location')).toBe('/sign-in?expired=1');
  const saved = cookieOf(chosen, 'portal_lang')!;
  expect(saved).toMatch(/^portal_lang=en; Path=\/; Max-Age=31536000; SameSite=Lax; HttpOnly/);
  const english = await (await get('/sign-in', { cookie: saved.split(';')[0]!, 'accept-language': 'es' })).text();
  expect(english).toContain('<html lang="en">');
  // The language menu links back to the page it is on.
  expect(english).toContain('href="/lang/es?next=%2Fsign-in" lang="es" hreflang="es"');

  // The choice survives signing in: the session cookie and the language cookie are independent.
  const spanish = cookieOf(await get('/lang/es?next=/account'), 'portal_lang')!.split(';')[0]!;
  const signIn = await postForm('/portal/sign-in', { email: person.email, password: upstreamPassword }, { cookie: spanish });
  expect(cookieOf(signIn, 'portal_lang')).toBeUndefined();
  const signedIn = sessionOf(signIn);
  const account = await (await get('/account', { cookie: `${signedIn}; ${spanish}` })).text();
  expect(account).toContain('<h1 class="page-title page-title--section">Cuenta</h1>');
  expect(account).toContain('Confirmaciones');
  expect(account).toContain('aria-current="page">Cuenta</a>');
});

test('the return path of every preference control accepts only portal pages on this origin, within a bounded length', async () => {
  for (const next of ['https://attacker.example/', '//attacker.example/x', '/\\attacker.example', '\t//attacker.example',
    '/.//attacker.example', '/a/..//attacker.example', '/api/auth/sign-out', '/portal/sign-out', '/assets/x', '/lang/es', '/mcp', 'javascript:alert(1)', '',
    '/missing', '/%2Fsign-in', '/sign-in/', '/sign-in%3Fa', `/sign-in?state=${'a'.repeat(5000)}`]) {
    expect((await get(`/lang/es?next=${encodeURIComponent(next)}`)).headers.get('location'), next).toBe('/');
    expect((await postForm('/preferences/theme', { theme: 'dark', next })).headers.get('location'), next).toBe('/');
  }
  expect((await get(`/lang/es?next=${encodeURIComponent('/faq?next=/account')}`)).headers.get('location')).toBe('/faq?next=/account');
  // A long signed authorization request still fits.
  const authorization = `/sign-in?state=${'a'.repeat(2000)}&sig=${'b'.repeat(64)}`;
  expect((await get(`/lang/es?next=${encodeURIComponent(authorization)}`)).headers.get('location')).toBe(authorization);
  // The FAQ's Back button uses the same rule.
  const faq = await (await get(`/faq?next=${encodeURIComponent('https://attacker.example/')}`)).text();
  const back = (html: string) => /<a class="[^"]*\bback\b[^"]*" href="([^"]*)"/.exec(html)?.[1];
  expect(back(faq)).toBe('/');
  const fromConnections = await (await get('/faq?next=/connections')).text();
  expect(back(fromConnections)).toBe('/connections');
  // On the FAQ, its own footer link keeps that return path instead of nesting another one.
  expect(fromConnections).toContain('<a href="/faq?next=%2Fconnections">');
});

test('theme is a form that cycles System, Light and Dark, is rendered by the server, and rejects other origins', async () => {
  const system = await (await get('/faq')).text();
  expect(system).toContain('<html lang="en">');
  expect(system).toContain('<input type="hidden" name="theme" value="light"><input type="hidden" name="next" value="/faq"><button type="submit" aria-label="Switch to light theme">');

  const dark = await postForm('/preferences/theme', { theme: 'dark', next: '/faq' });
  expect([dark.status, dark.headers.get('location')]).toEqual([303, '/faq']);
  const cookie = cookieOf(dark, 'portal_theme')!.split(';')[0]!;
  expect(cookie).toBe('portal_theme=dark');
  const darkPage = await (await get('/faq', { cookie })).text();
  expect(darkPage).toContain('<html lang="en" data-theme="dark">');
  expect(darkPage).toContain('name="theme" value="system"');
  expect(darkPage).toContain('aria-label="Use system theme"');

  const cleared = await postForm('/preferences/theme', { theme: 'system', next: '/faq' }, { cookie });
  expect(cookieOf(cleared, 'portal_theme')).toMatch(/^portal_theme=; Path=\/; Max-Age=0;/);

  const rejected = await postForm('/preferences/theme', { theme: 'dark', next: '/faq' }, { origin: 'https://attacker.example' });
  expect(rejected.status).toBe(403);
  expect(cookieOf(rejected, 'portal_theme')).toBeUndefined();
  expect(await rejected.text()).toContain('Something went wrong');
});

test('a portal page, whose address can carry a private token, shares only the name of the site', async () => {
  const invitation = await invite(worker, 'invited.synthetic@example.invalid');
  for (const [path, status] of [[`/accept-invitation?token=${invitation}`, 200], ['/accept-invitation?token=synthetic', 410], ['/admin', 403]] as const) {
    const response = await get(path, path === '/admin' ? { cookie: session } : {});
    expect(response.status, path).toBe(status);
    const head = (await response.text()).split('</head>')[0]!;
    expect(head.match(/<meta (?:property="og:|name="(?:twitter:|description))[^>]*>/g), path).toEqual(['<meta property="og:site_name" content="AimDeeper">']);
  }
});

test('the FAQ links AI apps only for participants', async () => {
  expect(await (await get('/faq')).text()).not.toContain('href="/connections"');
  expect(await (await get('/faq', { cookie: session })).text()).toContain('<a class="link" href="/connections">Go to AI apps');
});

test('anyone can read Privacy, in their language, from the footer of any page, and get back to where they were', async () => {
  for (const [path, cookie] of [['/sign-in', ''], ['/connections', session]] as const) {
    const footer = /<footer[\s\S]*<\/footer>/.exec(await (await get(path, { cookie })).text())![0];
    const href = /<a href="(\/privacy[^"]*)">Privacy<\/a>/.exec(footer)![1]!;
    const response = await get(href, { cookie });
    expect(response.status, path).toBe(200);
    const html = await response.text();
    expect(html).toContain('<h1 class="page-title">Privacy</h1>');
    expect(/<a class="[^"]*\bback\b[^"]*" href="([^"]*)"/.exec(html)?.[1]).toBe(path);
    // The FAQ and Privacy lead to each other without losing that page.
    expect(html).toContain(`<a href="/faq?next=${encodeURIComponent(path)}">`);
  }
  const spanish = await (await get('/privacy', { 'accept-language': 'es' })).text();
  expect(spanish).toContain('<h1 class="page-title">Privacidad</h1>');
  // Every entry of the contents leads to its section.
  const entries = [...spanish.matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)];
  expect(entries.length).toBe(spanish.match(/<section id=/g)!.length);
  for (const [, id, title] of entries) expect(spanish).toContain(`<section id="${id}"><h2 class="section-title">${title}</h2>`);
});

/** Every address a portal form posts to, and the page a reader who opens it is taken to. */
const formAddresses = [
  ['/portal/sign-in', '/sign-in'],
  ['/portal/oauth/consent', '/consent'],
  ['/portal/sign-out', '/account'],
  ['/portal/aimharder/settings', '/account'],
  ['/portal/account/delete', '/account/delete'],
  ['/portal/connections/fixture-client/revoke', '/connections'],
  ['/portal/invitations', '/admin/invitations'],
  ['/portal/invitations/synthetic/revoke', '/admin/invitations'],
  ['/portal/participants/other-participant/suspend', '/admin/participants'],
  ['/portal/participants/other-participant/reactivate', '/admin/participants'],
  ['/portal/permissions', '/admin/permissions'],
  ['/preferences/theme', '/'],
] as const;

test('opening the address of any form leads to its page, never to a blank one, signed in or not', async () => {
  for (const [address, home] of formAddresses) {
    const opened = await get(address);
    expect([opened.status, opened.headers.get('location')], address).toEqual([303, home]);
    for (const cookie of ['', session]) {
      let response = await get(address, cookie ? { cookie } : {});
      for (let hop = 0; hop < 5 && response.status === 303; hop++) response = await get(response.headers.get('location')!, cookie ? { cookie } : {});
      // The page's own rules apply: Sign in first, and «No access» for a participant who is not an administrator.
      expect(response.status, `${address} ${cookie ? 'signed in' : 'signed out'}`).toBe(cookie && home.startsWith('/admin/') ? 403 : 200);
      // `/` without a session is the landing, whose title is its headline.
      expect(await response.text(), address).toContain(home === '/' && !cookie ? '<section class="hero">' : '<h1 class="page-title');
    }
  }
  // The JSON API keeps its answers.
  expect((await get('/api/portal/account/delete')).status).toBe(405);
  expect((await get('/api/portal/aimharder/settings', { cookie: session })).status).toBe(405);
});

test('a Spanish catalog without every English text does not compile', () => {
  // @ts-expect-error Spanish lacks `b`.
  messages({ en: { a: 'A', b: 'B' }, es: { a: 'A' } });
  // @ts-expect-error A message that takes a value must take it in both languages.
  messages({ en: { a: (name: string) => name }, es: { a: 'A' } });
});

test('a portal page that fails in the production Worker shows «Something went wrong» with its status; endpoints keep their answers', async () => {
  // No recovery authority: every request fails before routing.
  await buildWorker('src/worker.ts', 'dist/portal-errors-worker.js');
  const production = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: 'dist/portal-errors-worker.js', compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: secret },
    outboundService: () => { throw new Error('Unexpected external request'); },
  }));
  readInEnglish(production);
  try {
    const request = (path: string, init: RequestInit = {}) => production.dispatchFetch(origin + path, { redirect: 'manual', ...init } as never);
    for (const [path, init, back] of [
      // `/` is the public landing for a visitor and Settings for a signed-in person.
      ['/', {}, 'href="/sign-in">Back to Sign in'],
      ['/', { headers: { cookie: 'better-auth.session_token=synthetic.invalid' } }, 'href="/account">Back to Settings'],
      ['/sign-in', {}, 'href="/sign-in">Back to Sign in'],
      ['/account', {}, 'href="/account">Back to Settings'],
      // A form's address opened directly waits for recovery like any other request.
      ['/portal/sign-in', {}, 'href="/sign-in">Back to Sign in'],
      ['/portal/sign-in', { method: 'POST', headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=a%40example.invalid&password=synthetic' }, 'href="/sign-in">Back to Sign in'],
    ] as const) {
      const response = await request(path, init);
      expect(response.status, path).toBe(503);
      expect(response.headers.get('content-type'), path).toBe('text/html; charset=utf-8');
      expect(response.headers.get('content-security-policy'), path).toContain("default-src 'none'");
      const html = await response.text();
      expect(html, path).toContain('Something went wrong');
      expect(html.match(/<meta property="og:[^>]*>/g), path).toEqual(['<meta property="og:site_name" content="AimDeeper">']);
      expect(html, path).toContain(back);
      expect(html, path).not.toContain('recovery');
    }
    for (const path of ['/api/auth/get-session', '/.well-known/oauth-authorization-server', '/api/portal/participants', '/missing']) {
      const response = await request(path);
      expect([response.status, await response.json()], path).toEqual([503, { error: 'Service recovery is unavailable.' }]);
    }
    const mcp = await request('/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect([mcp.status, await mcp.json()]).toEqual([503, { error: 'Service recovery is unavailable.' }]);

    // The same while recovery is closed; once it opens, the form's address leads to its page.
    await initializeTestRecovery(production);
    const recovery = await production.getD1Database('RECOVERY_DB');
    await recovery.exec("UPDATE recovery_head SET gate='closed'");
    expect((await request('/portal/sign-in')).status).toBe(503);
    await recovery.exec("UPDATE recovery_head SET gate='open'");
    expect((await request('/portal/sign-in')).status).toBe(303);

    // With recovery available but no portal database, a page that needs a session fails inside its handler.
    const failed = await request('/admin/participants', { headers: { cookie: 'better-auth.session_token=synthetic.invalid' } });
    expect(failed.status).toBe(500);
    const html = await failed.text();
    expect(html).toContain('Something went wrong');
    expect(html).not.toMatch(/D1|SQL|no such table|Error:/i);
    const endpoint = await request('/api/portal/participants', { headers: { cookie: 'better-auth.session_token=synthetic.invalid' } });
    expect(endpoint.headers.get('content-type') ?? '').not.toContain('text/html');
  } finally { await production.dispose(); }
}, 60_000);

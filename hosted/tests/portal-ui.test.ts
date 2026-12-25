// The portal shell at the public Worker boundary, with Static Assets served by
// the local runtime: files and their caching, the CSP of each kind of page,
// and language and theme preferences that need no script.
import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildWorker } from '../build.mjs';
import { messages } from '../src/ui/i18n.js';
import { initializeTestRecovery } from './recovery-fixture.js';

const origin = 'http://localhost:8787';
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
    d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: 'synthetic-portal-ui-secret-with-at-least-32-characters',
      MAIL_FROM: 'noreply@example.invalid', RESEND_API_KEY: 'synthetic-resend-key',
      GOOGLE_CLIENT_ID: 'synthetic-google-client', GOOGLE_CLIENT_SECRET: 'synthetic-google-secret' },
    outboundService: () => { throw new Error('Unexpected external request'); },
  }));
  await worker.ready; await initializeTestRecovery(worker);
  const database = await worker.getD1Database('AUTH_DB');
  for (const name of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${name}`, 'utf8')).replaceAll('\n', ' '));
  expect((await get('/__fixture')).status).toBe(200);
  const signIn = await postForm('/portal/sign-in', { email: 'participant@example.invalid', password: 'synthetic-portal-password' });
  expect(signIn.status).toBe(303);
  session = signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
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
  const google = "form-action 'self' https://accounts.google.com;";
  const self = "form-action 'self';";
  const kinds = [
    // [path, signed in, form-action, script it loads (copy.js or pending.js)]
    ['/sign-in', false, google, false],
    // An unknown invitation shows why it cannot be used, with no Google form.
    ['/accept-invitation?token=synthetic', false, self, false],
    ['/resend-verification', false, self, false],
    ['/google-result?error=ADMISSION_REQUIRED', false, self, false],
    ['/reset-password?token=synthetic', false, self, false],
    ['/recover', false, self, false],
    ['/verification-result', false, self, false],
    ['/faq', false, self, false],
    ['/account', true, google, false],
    ['/account/change-password', true, self, false],
    ['/account/delete', true, google, false],
    // First setup's D1; its later steps, the Settings index and the celebration need a stored connection
    // or an authorized app: tests/first-setup.test.ts.
    ['/setup', true, self, false],
    // The AimHarder connection pages need an account store: tests/aimharder-connection-pages.test.ts.
    // The revoke confirmation needs an authorized app: tests/ai-apps.test.ts.
    ['/connections', true, self, false],
    ['/connect-clients', true, self, false],
    ['/connect-clients/chatgpt', true, self, 'copy'],
    ['/connect-clients/hermes', true, self, 'copy'],
    // The prompts an authorization ends on, reachable without signing in. Consent itself
    // is checked with a real authorization request in mcp-auth.test.ts and ai-apps.test.ts.
    ['/consent/unavailable', false, self, false],
    ['/consent/expired', false, self, false],
    ['/admin', true, self, false],
    ['/admin/invitations', true, self, 'pending'],
    ['/admin/participants', true, self, 'pending'],
    ['/admin/permissions', true, self, 'pending'],
  ] as const;
  await database.prepare("UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture'").run();
  // A current reset link, so `/reset-password` shows its password form (dates as Better Auth writes them).
  const now = new Date().toISOString();
  await database.prepare('INSERT INTO verification (id,identifier,value,expiresAt,createdAt,updatedAt) VALUES (?,?,?,?,?,?)')
    .bind('synthetic-reset-page', 'reset-password:synthetic', 'portal-fixture', new Date(Date.now() + 3_600_000).toISOString(), now, now).run();
  try {
    for (const [path, signedIn, formAction, script] of kinds) {
      const response = await get(path, signedIn ? { cookie: session } : {});
      expect(response.status, path).toBe(path.startsWith('/accept-invitation') ? 410 : path.startsWith('/google-result') ? 403 : 200);
      expect(response.headers.get('content-security-policy'), path).toBe(`default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self';${script ? " script-src 'self';" : ''} ${formAction} frame-ancestors 'none'; base-uri 'none'`);
      const html = await response.text();
      expect(html, path).not.toMatch(/<style|\sstyle=/);
      if (script) expect(html.match(/<script[^>]*>/g), path).toEqual([expect.stringMatching(new RegExp(`^<script src="/assets/${script}\\.[0-9a-f]{12}\\.js" defer>$`))]);
      else expect(html, path).not.toContain('<script');
    }
  } finally { await database.prepare("UPDATE portal_participant SET role='user' WHERE userId='portal-fixture'").run(); }
});

test('language follows the saved choice, then the browser, then English, and returns to the same page', async () => {
  expect(await (await get('/sign-in')).text()).toContain('<html lang="en">');
  const browserSpanish = await (await get('/sign-in', { 'accept-language': 'fr-FR, es;q=0.8, en;q=0.5' })).text();
  expect(browserSpanish).toContain('<html lang="es">');
  expect(browserSpanish).toContain('<h1 class="page-title">Inicia sesión</h1>');

  const chosen = await get('/lang/en?next=%2Freset-password%3Ftoken%3Dsynthetic');
  expect(chosen.status).toBe(303);
  expect(chosen.headers.get('location')).toBe('/reset-password?token=synthetic');
  const saved = cookieOf(chosen, 'portal_lang')!;
  expect(saved).toMatch(/^portal_lang=en; Path=\/; Max-Age=31536000; SameSite=Lax; HttpOnly/);
  const english = await (await get('/sign-in', { cookie: saved.split(';')[0]!, 'accept-language': 'es' })).text();
  expect(english).toContain('<html lang="en">');
  // The language menu links back to the page it is on.
  expect(english).toContain('href="/lang/es?next=%2Fsign-in" lang="es" hreflang="es"');

  // The choice survives signing in: the session cookie and the language cookie are independent.
  const spanish = cookieOf(await get('/lang/es?next=/account'), 'portal_lang')!.split(';')[0]!;
  const signIn = await postForm('/portal/sign-in', { email: 'participant@example.invalid', password: 'synthetic-portal-password' }, { cookie: spanish });
  expect(cookieOf(signIn, 'portal_lang')).toBeUndefined();
  const signedIn = signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const account = await (await get('/account', { cookie: `${signedIn}; ${spanish}` })).text();
  expect(account).toContain('<h1 class="page-title page-title--section">Cuenta</h1>');
  expect(account).toContain('Métodos de acceso');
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

test('sign in names a wrong email or password on the same form, and the FAQ links AI apps only for participants', async () => {
  const failed = await postForm('/portal/sign-in', { email: 'participant@example.invalid', password: 'not-the-password' });
  expect(failed.status).toBe(401);
  const html = await failed.text();
  expect(html).toContain('Email or password is incorrect');
  expect(html).toContain('value="participant@example.invalid"');
  expect(html).not.toContain('not-the-password');

  expect(await (await get('/faq')).text()).not.toContain('href="/connections"');
  expect(await (await get('/faq', { cookie: session })).text()).toContain('<a class="link" href="/connections">Go to AI apps');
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
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: origin, AUTH_SECRET: 'synthetic-portal-ui-secret-with-at-least-32-characters' },
    outboundService: () => { throw new Error('Unexpected external request'); },
  }));
  try {
    const request = (path: string, init: RequestInit = {}) => production.dispatchFetch(origin + path, { redirect: 'manual', ...init } as never);
    for (const [path, init, back] of [
      ['/sign-in', {}, 'href="/sign-in">Back to Sign in'],
      ['/aimharder', {}, 'href="/aimharder">Back to Settings'],
      ['/portal/sign-in', { method: 'POST', headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=a%40example.invalid&password=synthetic' }, 'href="/sign-in">Back to Sign in'],
    ] as const) {
      const response = await request(path, init);
      expect(response.status, path).toBe(503);
      expect(response.headers.get('content-type'), path).toBe('text/html; charset=utf-8');
      expect(response.headers.get('content-security-policy'), path).toContain("default-src 'none'");
      const html = await response.text();
      expect(html, path).toContain('Something went wrong');
      expect(html, path).toContain(back);
      expect(html, path).not.toContain('recovery');
    }
    for (const path of ['/api/auth/get-session', '/.well-known/oauth-authorization-server', '/api/portal/aimharder', '/missing']) {
      const response = await request(path);
      expect([response.status, await response.json()], path).toEqual([503, { error: 'Service recovery is unavailable.' }]);
    }
    const mcp = await request('/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect([mcp.status, await mcp.json()]).toEqual([503, { error: 'Service recovery is unavailable.' }]);

    // With recovery available but no portal database, a page that needs a session fails inside its handler.
    await initializeTestRecovery(production);
    const failed = await request('/admin/participants', { headers: { cookie: 'better-auth.session_token=synthetic.invalid' } });
    expect(failed.status).toBe(500);
    const html = await failed.text();
    expect(html).toContain('Something went wrong');
    expect(html).not.toMatch(/D1|SQL|no such table|Error:/i);
    const endpoint = await request('/api/portal/participants', { headers: { cookie: 'better-auth.session_token=synthetic.invalid' } });
    expect(endpoint.headers.get('content-type') ?? '').not.toContain('text/html');
  } finally { await production.dispose(); }
}, 60_000);

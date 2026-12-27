import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { auth as authorizeSdk, Client, StreamableHTTPClientTransport, type OAuthClientProvider, type OAuthDiscoveryState, type StoredOAuthTokens } from '@modelcontextprotocol/client';
import { build, type Plugin } from 'esbuild';
import { buildWorker } from '../build.mjs';
import { brand, type Brand } from '../src/brand.js';
import { brand as fixtureBrand } from './brand-fixture.js';
import { initializeTestRecovery } from './recovery-fixture.js';

// Names and hosts that earlier iterations showed to users. None may reach a user again.
// (`[h]` keeps this file itself out of the repository check below.)
const retired = /\bAimHarder MCP\b|\bAimHarder Connect\b|AIHarder|aiharder\.link|ahmcp\.link|ask[h]arder|aimharder-mcp-hosted/i;
// Deployment identifiers that contain the domain or name but are not brand text: a rebrand must not
// move them silently (renaming the grant claim invalidates every grant, renaming a shared client ID
// disconnects everyone who uses that app, and the smoke target is a real host). Only these exact
// tokens are exempt; anything else on the same line is still checked.
const sharedClientIds = ['aimdeeper-chatgpt', 'aimdeeper-hermes'];
const deploymentTokens: Record<string, string[]> = {
  'src/oauth-grants.ts': ["'https://aimdeeper.com/mcp-grant'"],
  'src/ai-app-clients.ts': sharedClientIds.map(id => `'${id}'`),
  'scripts/smoke-test-environment.ts': ["'https://aimdeeper.com'"],
};
// The product's previous name and hosts, which the whole repository gave up: the first domain, the
// previous name with its domain, slug and client IDs, and a subdomain that was planned but never
// deployed. The other names in `retired` stay in more records, so for them only hosted source and
// what users see are checked.
const retiredAnywhere = /ahmcp\.link|ask[h]arder|pilot-test\.aim[d]eeper/i;
// The historical records that may name them, listed explicitly. A whole file is allowed only where
// every part is a record of its time (past ADR bodies, research); otherwise only the named `## `
// sections ('' is the text before the first one). Every section is checked on its own, and a listed
// heading must occur exactly once in its file. Anything else in the repository fails, whatever
// notes it carries. Each entry must still exist and still name one of them, so the list cannot
// silently go stale.
const previousDomain = ['ask', 'harder.com'].join(''); // split for the same reason as above
const retiredRecords: Record<string, 'whole file' | string[]> = {
  'CHANGELOG.md': ['## 0.5.7'],
  'docs/adr/2026-10-16-proposed-cloudflare-hosted-runtime.md': 'whole file',
  'docs/adr/2026-10-18-isolated-cloudflare-test-environment.md': 'whole file',
  'docs/adr/2026-10-18-resend-transactional-delivery.md': 'whole file',
  // Dated notes about the earlier renames; the decisions below them are current.
  'docs/adr/2026-10-28-hosted-observability-scope-and-privacy.md': [''],
  'docs/adr/2026-11-24-figma-design-source-of-truth.md': [''],
  // Superseded: the decision that chose the previous name.
  'docs/adr/2026-11-24-provisional-product-name-and-domain.md': 'whole file',
  'docs/adr/2026-12-25-first-gym-default-and-settings-connection-pages.md': ['## Decision'],
  'docs/adr/2026-12-25-one-shared-client-per-ai-app.md': ['## Amendment: the IDs change once with the AimDeeper host switch (2026-12-27)'],
  // Why the previous name was given up.
  'docs/adr/2026-12-27-product-name-aimdeeper.md': ['## Context'],
  'docs/research/2026-10-28-product-experience-references.md': 'whole file',
  'docs/hosted-admission.md': ['## Configured Resend stage (2026-10-18)', '## Read-only provider readiness (2026-10-18)'],
  'docs/hosted-feasibility.md': ['## Initial 20-participant cost envelope'],
  'docs/hosted-google.md': ['## Provider callback update observed (2026-10-18)'],
  'docs/hosted-pilot-cost.md': ['## Actual observations'],
  // Records of the two host switches and of the first mail setup; the rest of the file is checked.
  'docs/hosted-test-environment.md': [`## Host switch to ${previousDomain} (2026-11-26)`, '## Host switch to aimdeeper.com (2026-12-27)', '## Configured Resend deployment stage'],
  // Ledger entries written before the rename, and the rename itself; a new entry is never on this list.
  'docs/validation.md': ['', '## Resend delivery replacement (2026-10-18, issue #71)',
    '## Invited password portal (2026-10-18, local portion of issue #71)', '## Hosted brand module (#141, 2026-11-25)',
    `## Host switch to ${previousDomain}, repository part (#142, 2026-11-25)`,
    '## AI apps in Settings (#109, #110, 2026-12-25)', '## One shared client per AI app (#185, 2026-12-25)',
    '## Rename to AimDeeper, repository and design (2026-12-27)'],
};
const origin = 'http://localhost:8787';
const brandSource = fileURLToPath(new URL('../src/brand.ts', import.meta.url));
const workers: Miniflare[] = [];
afterAll(async () => { await Promise.all(workers.map(worker => worker.dispose())); });

class ParticipantClient implements OAuthClientProvider {
  readonly redirectUrl = 'http://127.0.0.1:9999/callback';
  readonly clientMetadata = { redirect_uris: [this.redirectUrl], token_endpoint_auth_method: 'none' as const,
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: 'openid profile offline_access mcp:access' };
  readonly expectedState = crypto.randomUUID();
  authorizationUrl?: URL; savedTokens?: StoredOAuthTokens; verifier = ''; discovery?: OAuthDiscoveryState;
  discoveryState = () => this.discovery;
  saveDiscoveryState = (state: OAuthDiscoveryState) => { this.discovery = state; };
  state = () => this.expectedState;
  clientInformation = () => ({ client_id: 'fixture-client', ...this.clientMetadata });
  tokens = () => this.savedTokens;
  saveTokens = (tokens: StoredOAuthTokens) => { this.savedTokens = tokens; };
  redirectToAuthorization = (url: URL) => { this.authorizationUrl = url; };
  saveCodeVerifier = (value: string) => { this.verifier = value; };
  codeVerifier = () => this.verifier;
}

function brandSwap(brandModule?: string): Plugin[] {
  return brandModule ? [{ name: 'brand-fixture', setup(build) {
    build.onResolve({ filter: /\/brand\.(js|ts)$/ }, args => resolve(args.resolveDir, args.path).replace(/\.js$/, '.ts') === brandSource ? { path: brandModule } : undefined);
  } }] : [];
}
const fixtureModule = fileURLToPath(new URL('./brand-fixture.ts', import.meta.url));

type Mail = { to: string; subject: string; text: string; html: string };
type Surfaces = { pages: Record<string, string>; stylesheet: string; server: unknown; resourceLabel: string | undefined; mail: Mail[] };

/** Every color value of a brand, nested depth stops included. */
const colorValues = (colors: Brand['colors']): string[] => Object.values(colors).flatMap(value =>
  typeof value === 'string' ? [value] : Object.values(value).flatMap(stops => Object.values(stops)));

/** Bundles the real Worker, optionally with another brand module, and walks what a participant sees. */
async function renderSurfaces(variant: string, brandModule?: string): Promise<Surfaces> {
  const script = `dist/brand-${variant}-worker.js`;
  const { assetsDirectory } = await buildWorker('tests/mcp-auth-fixture-worker.ts', script, { plugins: brandSwap(brandModule) });
  const mail: Mail[] = [];
  const worker: Miniflare = new Miniflare(convertV4MiniflareOptions({ modules: true, scriptPath: script,
    assets: { directory: assetsDirectory, routerConfig: { has_user_worker: true } },
    compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'], d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', AUTH_SECRET: 'synthetic-auth-secret-with-at-least-thirty-two-characters',
      BASE_URL: origin, MAIL_FROM: 'noreply@example.invalid', RESEND_API_KEY: 'synthetic-resend-key' },
    outboundService: async request => {
      if (new URL(request.url).origin === origin) return worker.dispatchFetch(request);
      if (request.url === 'https://api.resend.com/emails') {
        const message = await request.json() as { to: string[]; subject: string; text: string; html: string };
        mail.push({ to: message.to[0]!, subject: message.subject, text: message.text, html: message.html });
        return Response.json({ id: 'synthetic-message' });
      }
      throw new Error('Unexpected external request');
    } }));
  workers.push(worker);
  await worker.ready; await initializeTestRecovery(worker);
  const database = await worker.getD1Database('AUTH_DB');
  for (const name of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${name}`, 'utf8')).replaceAll('\n', ' '));
  const fetch = ((input: RequestInfo | URL, init?: RequestInit) => worker.dispatchFetch(input as never, init as never)) as unknown as typeof globalThis.fetch;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(origin + path, { method: 'POST',
    headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  expect((await fetch(origin + '/__fixture')).status).toBe(200);
  const signIn = await post('/api/auth/sign-in/email', { email: 'participant@example.invalid', password: 'synthetic-portal-password' });
  expect(signIn.status).toBe(200);
  const cookie = signIn.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const pages: Record<string, string> = {};
  // There is no public home: signed out, the portal starts at Sign in.
  const signedOutHome = await fetch(origin + '/', { redirect: 'manual' });
  expect([signedOutHome.status, signedOutHome.headers.get('location')], '/ signed out').toEqual([303, '/sign-in']);
  for (const [path, signedIn] of [['/sign-in', false], ['/accept-invitation?token=synthetic', false], ['/recover', false],
    ['/setup', true], ['/account', true], ['/connections', true], ['/connect-clients', true],
    ['/connect-clients/chatgpt', true], ['/connect-clients/hermes', true]] as const) {
    const response = await fetch(origin + path, signedIn ? { headers: { cookie } } : {});
    // An unknown invitation token is answered with «This invitation can’t be used».
    expect(response.status, path).toBe(path.startsWith('/accept-invitation') ? 410 : 200);
    pages[`${path}${signedIn ? ' (signed in)' : ''}`] = await response.text();
  }
  // The one stylesheet every page links, served by Static Assets from the same build.
  const stylesheetPath = /<link rel="stylesheet" href="(\/assets\/portal\.[0-9a-f]{12}\.css)">/.exec(pages['/sign-in']!)?.[1];
  expect(stylesheetPath, 'stylesheet link').toBeDefined();
  for (const [path, html] of Object.entries(pages)) expect(html, `${path} stylesheet`).toContain(`<link rel="stylesheet" href="${stylesheetPath}">`);
  const stylesheetResponse = await fetch(origin + stylesheetPath!);
  expect(stylesheetResponse.status).toBe(200);
  const stylesheet = await stylesheetResponse.text();

  // OAuth consent and the MCP server description, through the SDK a client uses.
  const sdk = new ParticipantClient();
  expect(await authorizeSdk(sdk, { serverUrl: origin + '/mcp', scope: sdk.clientMetadata.scope, fetchFn: fetch })).toBe('REDIRECT');
  const authorize = await fetch(sdk.authorizationUrl!, { headers: { cookie, accept: 'application/json' }, redirect: 'manual' });
  const consentUrl = new URL((await authorize.json() as { url: string }).url, origin);
  const consentPage = await fetch(consentUrl, { headers: { cookie } });
  expect(consentPage.status).toBe(200);
  pages['/consent (signed in)'] = await consentPage.text();
  const approved = await fetch(origin + '/portal/oauth/consent', { method: 'POST', redirect: 'manual',
    headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ oauth_query: consentUrl.search.slice(1), accept: 'true' }) });
  expect(approved.status).toBe(303);
  const transport = new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: sdk, fetch });
  await transport.finishAuth(new URL(approved.headers.get('location')!).searchParams);
  const client = new Client({ name: 'synthetic-brand-check', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  await client.connect(new StreamableHTTPClientTransport(new URL(origin + '/mcp'), { authProvider: sdk, fetch }));
  const server = client.getServerVersion();
  await client.close();
  // The label Better Auth seeds for the MCP resource, as stored after real authorization traffic.
  const resourceLabel = (await database.prepare('SELECT name FROM oauthResource WHERE identifier=?').bind(origin + '/mcp').first<{ name: string }>())?.name;

  // Emails: an invitation from an administrator, the invitee's verification, and a password reset.
  await database.prepare("UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture'").run();
  expect((await post('/api/portal/invitations', { email: 'invitee@example.invalid' }, { cookie })).status).toBe(201);
  const invitation = new URL(mail.find(message => message.to === 'invitee@example.invalid')!.text.match(/http\S+/)![0]!).searchParams.get('token')!;
  expect((await post('/api/auth/sign-up/email', { email: 'invitee@example.invalid', password: 'synthetic-invitee-password', name: 'Synthetic Invitee',
    callbackURL: origin + '/verification-result' }, { 'x-portal-invitation': invitation })).status).toBe(200);
  expect((await post('/api/auth/request-password-reset', { email: 'participant@example.invalid', redirectTo: origin + '/reset-password' })).status).toBe(200);
  // The recovery email is sent after the answer.
  await expect.poll(() => mail.length).toBe(3);
  return { pages, stylesheet, server, resourceLabel, mail };
}

/** Runs the operator's offline client-registration script and returns the resource label its SQL would store. */
async function preparedResourceLabel(variant: string, brandModule?: string): Promise<string | undefined> {
  let entry = 'scripts/prepare-mcp-client.ts';
  if (brandModule) {
    entry = `dist/prepare-mcp-client-${variant}.mjs`;
    await build({ entryPoints: ['scripts/prepare-mcp-client.ts'], outfile: entry, bundle: true, platform: 'node', format: 'esm', packages: 'external', plugins: brandSwap(brandModule) });
  }
  const parent = await mkdtemp(join(tmpdir(), 'brand-client-'));
  try {
    await promisify(execFile)(process.execPath, [entry], { env: { PATH: process.env.PATH, MCP_CLIENT_KIND: 'hermes', BASE_URL: 'https://example.invalid',
      MCP_CLIENT_OUTPUT_DIR: join(parent, 'out') } });
    const sql = await readFile(join(parent, 'out', 'mcp-client.sql'), 'utf8');
    return /INSERT OR IGNORE INTO oauthResource \(id,identifier,name,allowedScopes\) VALUES \('[^']*','[^']*','((?:[^']|'')*)'/.exec(sql)?.[1]?.replaceAll("''", "'");
  } finally { await rm(parent, { recursive: true, force: true }); }
}

/** The declarations of one token block of the stylesheet (`:root` for Light, `:root[data-theme=dark]` for Dark). */
function tokenBlock(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector}{`);
  const declarations: Record<string, string> = {};
  if (start < 0) return declarations;
  for (const declaration of css.slice(start + selector.length + 1, css.indexOf('}', start)).split(';')) {
    const at = declaration.indexOf(':');
    if (at > 0) declarations[declaration.slice(0, at).trim()] = declaration.slice(at + 1).trim();
  }
  return declarations;
}

/** Each branded field on its own, so a single field that stops reading the module fails by name. */
function expectBranded(surfaces: Surfaces, b: Brand, other: Brand) {
  for (const [path, html] of Object.entries(surfaces.pages)) {
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];
    expect(title, `${path} title`).toMatch(new RegExp(` · ${b.name}$`));
    expect(html, `${path} logo`).toContain(`<a class="logo" href="/" aria-label="${b.name}"><span class="logo-lead" aria-hidden="true">${b.wordmark.lead}</span><span class="logo-rest" aria-hidden="true">${b.wordmark.rest}</span></a>`);
    expect(html, `${path} support address`).toContain(`<a href="mailto:${b.supportEmail}">${b.supportEmail}</a>`);
    for (const color of colorValues(other.colors)) expect(html, `${path} colors`).not.toContain(color);
  }
  // Each brand color reaches the stylesheet through a color role Figma derives from it.
  const light = tokenBlock(surfaces.stylesheet, ':root');
  const dark = tokenBlock(surfaces.stylesheet, ':root[data-theme=dark]');
  const { colors } = b;
  for (const [role, mode, value] of [['--color-logo-lead', light, colors.primary], ['--color-surface-selected', light, colors.primary50],
    ['--color-text-link', dark, colors.primary300], ['--color-action-primary-bg', dark, colors.primary400],
    ['--color-action-primary-bg', light, colors.primary700], ['--color-text-link-hover', light, colors.primary800],
    ['--color-text-link-pressed', light, colors.primary900], ['--color-surface-selected', dark, colors.primary950],
    ['--color-accent-bg', light, colors.accent], ['--color-surface-accent', light, colors.accent100], ['--color-surface-accent', dark, colors.accent900],
    ['--button-depth-primary-top', light, colors.buttonDepthPrimary.light.top], ['--button-depth-primary-bottom', light, colors.buttonDepthPrimary.light.bottom],
    ['--button-depth-primary-top', dark, colors.buttonDepthPrimary.dark.top], ['--button-depth-primary-bottom', dark, colors.buttonDepthPrimary.dark.bottom]] as const)
    expect(mode[role], `${mode === light ? 'Light' : 'Dark'} ${role}`).toBe(value);
  for (const color of colorValues(other.colors)) expect(surfaces.stylesheet.toLowerCase(), 'stylesheet colors').not.toContain(color.toLowerCase());
  // The guides name the server as the brand does, at the deployment's address.
  expect(surfaces.pages['/connect-clients/hermes (signed in)'], 'Hermes command').toContain(`<code>hermes mcp login ${b.slug}</code>`);
  expect(surfaces.pages['/connect-clients/hermes (signed in)'], 'Hermes server name').toContain(`  ${b.slug}:\n    url: &quot;${origin}/mcp&quot;`);
  expect(surfaces.pages['/connect-clients/chatgpt (signed in)'], 'ChatGPT name').toContain(`Enter ${b.name} as the name.`);
  expect(surfaces.server, 'MCP server info').toMatchObject({ name: b.slug, title: b.name });
  expect(surfaces.resourceLabel, 'seeded OAuth resource label').toBe(b.name);
  const [invitation, verification] = surfaces.mail.filter(message => message.to === 'invitee@example.invalid');
  const recovery = surfaces.mail.find(message => message.to === 'participant@example.invalid');
  for (const [kind, message, subject] of [['invitation', invitation, `Your ${b.name} invitation`], ['verification', verification, `Verify your email for ${b.name}`],
    ['recovery', recovery, `Reset your ${b.name} password`]] as const) {
    expect(message, `${kind} email`).toBeDefined();
    expect(message!.subject, `${kind} email subject`).toBe(subject);
    expect(message!.text, `${kind} email text footer`).toContain(`Questions? Write to ${b.supportEmail}\n\n${b.name} · ${b.domain}\n`);
    expect(message!.html, `${kind} email footer`).toContain(`${b.name}</span> · ${b.domain}`);
    expect(message!.html, `${kind} email support link`).toContain(`<a class="link" href="mailto:${b.supportEmail}"`);
    expect(message!.html.match(/alt="[^"]*"/g), `${kind} email logo alt`).toEqual([`alt="${b.name}"`, `alt="${b.name}"`]);
  }
  const everything = JSON.stringify(surfaces);
  expect(everything).not.toContain(other.name);
}

test('every user-facing field reads the brand module and shows no retired name or host', async () => {
  const surfaces = await renderSurfaces('current');
  expectBranded(surfaces, brand, fixtureBrand);
  expect(JSON.stringify(surfaces)).not.toMatch(retired);
  expect(await preparedResourceLabel('current'), 'offline script resource label').toBe(brand.name);
}, 60_000);

test('changing the brand module changes every field', async () => {
  const surfaces = await renderSurfaces('fixture', fixtureModule);
  expectBranded(surfaces, fixtureBrand, brand);
  // The guides show the shared client IDs, which stay as they are (see deploymentTokens).
  expect(sharedClientIds.reduce((rest, id) => rest.replaceAll(id, ''), JSON.stringify(surfaces).toLowerCase())).not.toContain(brand.slug);
  expect(await preparedResourceLabel('fixture', fixtureModule), 'offline script resource label').toBe(fixtureBrand.name);
}, 60_000);

// Backstop only: the two tests above are the contract. This catches a retired name or a
// copied brand value typed whole into hosted source; it does not try to catch split strings.
test('no hosted source outside the brand module names the product, its domain, support address or colors', async () => {
  const values = [brand.name, brand.domain, brand.supportEmail, ...colorValues(brand.colors)];
  const offenders: string[] = [];
  for (const directory of ['src', 'scripts']) for (const file of await readdir(directory, { recursive: true })) {
    const path = `${directory}/${file}`;
    if (!/\.(ts|mjs|js)$/.test(path) || path === 'src/brand.ts') continue;
    (await readFile(path, 'utf8')).split('\n').forEach((line, index) => {
      const checked = (deploymentTokens[path] ?? []).reduce((rest, token) => rest.replaceAll(token, ''), line);
      const lower = checked.toLowerCase();
      if (values.some(value => lower.includes(value.toLowerCase()))) offenders.push(`${path}:${index + 1} hard-codes a brand value`);
      if (retired.test(checked)) offenders.push(`${path}:${index + 1} uses a retired name or host`);
    });
  }
  expect(offenders).toEqual([]);
});

test('retired product names and hosts appear only in the listed historical records', async () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const { stdout } = await promisify(execFile)('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  const offenders: string[] = [];
  const unused = new Set(Object.keys(retiredRecords));
  for (const file of stdout.split('\0').filter(Boolean)) {
    let text: string;
    try { text = await readFile(join(root, file), 'utf8'); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; } // deleted but still tracked
    const allowed = retiredRecords[file];
    if (!retiredAnywhere.test(text)) continue;
    if (allowed === 'whole file') { unused.delete(file); continue; }
    // One entry per heading occurrence, so a repeated title cannot hide an earlier section.
    const sections = text.split(/^(?=## )/m).map(part => ({ heading: part.startsWith('## ') ? part.split('\n')[0]! : '', part }));
    for (const { heading, part } of sections)
      if (retiredAnywhere.test(part) && !allowed?.includes(heading)) offenders.push(`${file}: ${heading || 'before the first section'}`);
    for (const heading of allowed ?? []) {
      const matches = sections.filter(section => section.heading === heading);
      const label = heading || '(before the first section)';
      if (matches.length !== 1) offenders.push(`${file}: listed section ${label} occurs ${matches.length} times`);
      else if (!retiredAnywhere.test(matches[0]!.part)) offenders.push(`${file}: listed section ${label} names none of them any more`);
    }
    unused.delete(file);
  }
  for (const file of unused) offenders.push(`${file}: listed but names none of them any more`);
  expect(offenders).toEqual([]);
});

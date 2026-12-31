// The production Worker with a real account store and a synthetic AimHarder,
// for the portal's pages. Only AimHarder's login and identity
// endpoints are answered, and what a test sets in `overrides`; any other
// outbound request fails the test.
import { readFile, readdir } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildWorker } from '../build.mjs';
import { initializeTestRecovery } from './recovery-fixture.js';
import { accountObjects, linkIdentity, signIn, vault, readInEnglish } from './sign-in-fixture.js';

export const origin = 'http://localhost:8813';
export const secret = 'synthetic-connection-pages-secret-long-enough';

export type Membership = { role: string; gym: string; centre_url: string; boid: number };
export type SyntheticAccount = { id: number; password: string; gyms: Membership[] };

/** AimHarder's answer to a wrong password, as observed (docs/api-research.md). */
export const rejectedSignIn = () => Response.json({ error: { code: '401', message: 'LOGIN_ERROR_LOGIN' } }, { status: 401 });

/** A synthetic AimHarder: accounts by email, and switches for «not responding». */
export class SyntheticAimHarder {
  readonly accounts = new Map<string, SyntheticAccount>();
  /** AimHarder answers every request with an error. */
  down = false;
  /** The next n identity requests fail, then AimHarder answers again. */
  failNextIdentity = 0;
  /** While set, identity requests wait for it. */
  hold: Promise<void> | undefined;
  /** Answers one AimHarder path («METHOD path», on any of its hosts) differently while set: a maintenance page, a refusal, another account, a gym's classes. */
  readonly overrides = new Map<string, () => Response | Promise<Response>>();
  /** Every request AimHarder received, as «METHOD path». */
  readonly calls: string[] = [];
  readonly unexpected: string[] = [];
  #sessions = new Map<string, string>();

  /** AimHarder now wants another password: its open sessions end, as after a real password change. */
  changePassword(email: string, password: string) {
    this.accounts.get(email)!.password = password;
    for (const [session, owner] of this.#sessions) if (owner === email) this.#sessions.delete(session);
  }

  async answer(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // AimHarder's own hosts: the login, the account and each gym's.
    if (url.protocol !== 'https:' || (url.hostname !== 'aimharder.es' && !url.hostname.endsWith('.aimharder.es'))) {
      this.unexpected.push(`${request.method} ${url.origin}${url.pathname}`);
      throw new Error('Unexpected outbound request');
    }
    this.calls.push(`${request.method} ${url.pathname}`);
    if (this.down) return new Response('unavailable', { status: 503 });
    const override = this.overrides.get(`${request.method} ${url.pathname}`);
    if (override) return override();
    if (url.pathname === '/api/login' && request.method === 'POST') {
      const body = await request.json() as { username: string; password: string };
      const account = this.accounts.get(body.username);
      if (!account || account.password !== body.password) return rejectedSignIn();
      const cookie = `synthetic-${account.id}-${crypto.randomUUID()}`;
      this.#sessions.set(cookie, body.username);
      return Response.json({ data: { userData: { id: account.id }, auth: { authOK: true } } }, { headers: { 'set-cookie': `amhrdrauth=${cookie}; Domain=.aimharder.es; Path=/; HttpOnly` } });
    }
    if (url.pathname === '/api/whoami' && request.method === 'GET') {
      if (this.hold) await this.hold;
      if (this.failNextIdentity > 0) { this.failNextIdentity--; return new Response('unavailable', { status: 503 }); }
      const email = this.#sessions.get(request.headers.get('cookie')?.replace(/^amhrdrauth=/, '') ?? '');
      const account = email && this.accounts.get(email);
      if (!account) return Response.json({ data: [] });
      return Response.json({ data: [{ id: account.id, roles: account.gyms }] });
    }
    this.unexpected.push(`${request.method} ${url.pathname}`);
    throw new Error('Unexpected AimHarder request');
  }
}

export type Portal = { worker: Miniflare; assetsDirectory: string; /** What the Worker wrote to its log. */ logs: string[]; /** The origin the Worker serves (its BASE_URL). */ origin: string; /** Links a provisioned participant to a synthetic AimHarder account. */ link(userId: string, email: string): Promise<void>; /** Signs in with a synthetic account's current password and answers the cookie. */ signIn(email: string): Promise<string>; dispose(): Promise<void> };

/** Starts the Worker (with its Static Assets) and provisions the synthetic participants. */
/** The Worker's migrations in order, from `from` (a filename prefix) on when given. */
export async function migrationFiles(from?: string): Promise<string[]> {
  const files = (await readdir('migrations')).filter(file => /^\d+.*\.sql$/.test(file)).sort();
  return from === undefined ? files : files.filter(file => file >= from);
}
export async function applyMigrations(worker: Miniflare, files: string[]) {
  const database = await worker.getD1Database('AUTH_DB');
  for (const file of files) await database.exec((await readFile(`migrations/${file}`, 'utf8')).replaceAll('\n', ' '));
}

/** `until`: apply only the migrations before this filename prefix, as a database that a deployment has not yet migrated. */
export async function startPortal(upstream: SyntheticAimHarder, name: string, base = origin, bindings: Record<string, string> = {}, options: { until?: string } = {}): Promise<Portal> {
  const { assetsDirectory } = await buildWorker('tests/account-connection-fixture-worker.ts', `dist/${name}.js`);
  const logs: string[] = [];
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: `dist/${name}.js`, compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    assets: { directory: assetsDirectory, routerConfig: { has_user_worker: true } }, d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
    durableObjects: accountObjects,
    bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', BASE_URL: base, AUTH_SECRET: secret, ...bindings, ...vault },
    handleStructuredLogs: log => logs.push(log.message),
    outboundService: async request => new URL(request.url).origin === base ? worker.dispatchFetch(request) : upstream.answer(request as unknown as Request),
  }));
  await readInEnglish(worker).ready;
  await initializeTestRecovery(worker);
  await applyMigrations(worker, (await migrationFiles()).filter(file => options.until === undefined || file < options.until!));
  if ((await worker.dispatchFetch(`${base}/__fixture`)).status !== 200) throw new Error('Fixture not provisioned');
  return {
    worker, assetsDirectory, logs, origin: base,
    link: (userId, email) => linkIdentity(worker, { userId, email, id: upstream.accounts.get(email)!.id }),
    signIn: email => signIn(worker, base, email, upstream.accounts.get(email)!.password),
    dispose: () => worker.dispose(),
  };
}

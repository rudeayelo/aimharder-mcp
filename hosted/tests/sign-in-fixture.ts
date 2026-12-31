// Signing in the way a person does: the AimHarder email and password posted to
// the real Worker. People provisioned by a fixture get their identity link from
// the same digests production writes.
import { createHash } from 'node:crypto';
import type { Miniflare } from 'miniflare';
import { emailDigest, identityDigest } from '../src/identity-digest.js';

/** What a Worker needs to sign people in: the account object, and synthetic vault and identity keys for its bindings. */
export const accountObjects = { ACCOUNT_CONNECTIONS: { className: 'AccountConnection', useSQLite: true } };
/** The key of the identity links, unrelated to any other secret of the Worker. */
export const identityKey = 'synthetic-identity-key-with-more-than-32-characters';
export const vault = { IDENTITY_KEY: identityKey, VAULT_KEYS: JSON.stringify({ first: Buffer.alloc(32, 23).toString('base64') }), VAULT_ACTIVE_KEY_ID: 'first' };

export const upstreamPassword = 'synthetic-upstream-password';

/** The request's options with English as its language, unless they already name one. */
function inEnglish(input: string | URL | Request, init?: RequestInit): RequestInit {
  // Not `instanceof Request`: Miniflare's own Request is another class.
  const headers = new Headers(init?.headers ?? (input as Request).headers);
  if (!headers.has('accept-language')) headers.set('accept-language', 'en');
  return { ...init, headers: [...headers] };
}

/**
 * The reader of a test has an English browser: a request that says no language
 * asks for English. To ask for none, send `'accept-language': '*'`.
 */
export function readInEnglish(worker: Miniflare): Miniflare {
  const dispatch = worker.dispatchFetch.bind(worker) as (input: unknown, init?: unknown) => ReturnType<Miniflare['dispatchFetch']>;
  worker.dispatchFetch = ((input: string | URL | Request, init?: RequestInit) => dispatch(input, inEnglish(input, init))) as unknown as Miniflare['dispatchFetch'];
  return worker;
}

/** The same reader, for a test that goes through the Worker's HTTP port. */
export const fetchInEnglish: typeof globalThis.fetch = (input, init) => globalThis.fetch(input, inEnglish(input, init));

/** Links a provisioned person to the AimHarder account they sign in with. */
export async function linkIdentity(worker: Miniflare, person: { userId: string; email: string; id: number }) {
  await (await worker.getD1Database('AUTH_DB')).prepare('INSERT OR REPLACE INTO portal_aimharder_identity (userId,identityDigest,emailDigest) VALUES (?,?,?)')
    .bind(person.userId, await identityDigest(identityKey, person.id), await emailDigest(identityKey, person.email)).run();
}

/** An invitation as an administrator's email carries it; answers its token. */
export async function invite(worker: Miniflare, email: string, options: { role?: 'user' | 'admin'; expiresAt?: number } = {}): Promise<string> {
  const token = `synthetic-invitation-${crypto.randomUUID()}`;
  await (await worker.getD1Database('AUTH_DB')).prepare('INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,role,createdAt) VALUES (?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), email, createHash('sha256').update(token).digest('hex'), options.expiresAt ?? Date.now() + 86_400_000, options.role ?? 'user', Date.now()).run();
  return token;
}

/** The sign-in form as a browser posts it. */
export function postSignIn(worker: Miniflare, origin: string, fields: Record<string, string>, headers: Record<string, string> = {}) {
  return worker.dispatchFetch(`${origin}/portal/sign-in`, { method: 'POST', redirect: 'manual',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(fields).toString() });
}

export const cookieOf = (response: { headers: { getSetCookie(): string[] } }) => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');

/** Signs in and answers the session cookie. */
export async function signIn(worker: Miniflare, origin: string, email: string, password = upstreamPassword): Promise<string> {
  const response = await postSignIn(worker, origin, { email, password });
  if (response.status !== 303) throw new Error(`Sign-in answered ${response.status}`);
  return cookieOf(response);
}

/** A provisioned person signs in with the AimHarder account they are linked to, which also saves the connection; answers the session cookie. */
export async function enter(worker: Miniflare, origin: string, person: { userId: string; email: string; id: number }): Promise<string> {
  await linkIdentity(worker, person);
  return signIn(worker, origin, person.email);
}

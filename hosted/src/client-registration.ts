/**
 * AI apps register themselves (docs/adr/2026-12-28-ai-apps-register-themselves.md):
 * what a registration may ask for, how many an address may make, how a
 * callback matches a registered one, and which self-registered clients the
 * scheduled maintenance deletes.
 *
 * Better Auth's `/oauth2/register` does the registration itself. Every request
 * reaches it only through `checkRegistration`, which turns it into a public PKCE
 * client with our limits; `auth.ts` refuses any that did not.
 *
 * Names and callbacks are written by strangers: they are stored in D1 and
 * shown on consent pages, and never logged or sent to telemetry.
 */
import type { HostedEnvironment } from './auth.js';
import { callerAddress } from './caller-address.js';
import { keyedDigest, usableIdentityKey } from './identity-digest.js';
import { loopbackHosts, selfRegisteredPrefix } from './ai-app-clients.js';

const bodyLimit = 16 * 1024;
/** How much of a larger body is read and dropped before answering, rather than resetting the connection. */
const readLimit = 1024 * 1024;
/** A consent this recent keeps its client: its code may be unexchanged, or consumed with its grant not yet written. */
const exchangeWindow = 60 * 60_000;
const registrationWindow = 60 * 60_000;
const registrationsPerAddress = 30;
const maxCallbacks = 10;
const maxName = 80;
/** A registration nobody authorized is deleted this long after it was made. */
const unusedLifetime = 7 * 24 * 60 * 60_000;
/** What a self-registered client may be granted. */
export const registrationScopes = ['mcp:access', 'offline_access'];
/** Control, format (direction marks, zero-width characters), separator, surrogate, private and unassigned characters. */
const hiddenCharacters = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Cn}]/u;

const noStore = { 'cache-control': 'no-store' };
/** An RFC 7591 error answer: the standard code and a description that says what happened. */
const refusal = (error: string, description: string, status = 400, headers: Record<string, string> = {}) =>
  Response.json({ error, error_description: description }, { status, headers: { ...noStore, ...headers } });

/** The body, or null when it is larger than the limit. */
async function boundedText(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > readLimit) { await request.body?.cancel(); return null; }
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    // Past the limit the rest is read and dropped, so the app receives the answer instead of a reset connection.
    if (size > readLimit) { await reader.cancel(); return null; }
    if (size <= bodyLimit) chunks.push(value);
  }
  if (size > bodyLimit) return null;
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

/**
 * Counts this registration before anything else is done with it, or answers
 * null when the address has reached the limit. One statement, so parallel
 * requests cannot pass together, as in `aimharder-sign-in.ts`.
 */
async function reserveRegistration(env: HostedEnvironment, identityKey: string, request: Request): Promise<{ retryAfter: number } | null> {
  const addressDigest = await keyedDigest(identityKey, 'registration-address', callerAddress(request));
  const now = Date.now();
  const reserved = await env.AUTH_DB.prepare(`INSERT INTO portal_client_registration (id,addressDigest,createdAt) SELECT ?1,?2,?3
    WHERE (SELECT COUNT(*) FROM portal_client_registration WHERE addressDigest=?2 AND createdAt>?4)<?5`)
    .bind(crypto.randomUUID(), addressDigest, now, now - registrationWindow, registrationsPerAddress).run();
  if (reserved.meta.changes) return null;
  const oldest = await env.AUTH_DB.prepare('SELECT MIN(createdAt) AS oldest FROM portal_client_registration WHERE addressDigest=? AND createdAt>?')
    .bind(addressDigest, now - registrationWindow).first<number>('oldest');
  return { retryAfter: Math.max(1, Math.ceil(((oldest ?? now) + registrationWindow - now) / 1000)) };
}

const minutes = (seconds: number) => { const count = Math.ceil(seconds / 60); return count === 1 ? '1 minute' : `${count} minutes`; };

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');

/**
 * What a registration may ask for, as the body Better Auth receives, or the
 * answer that refuses it. Only the fields an MCP app needs are kept, and it is
 * always a public client: whatever the request says, no secret is issued.
 */
function registrationBody(input: unknown, serviceOrigin: string): Record<string, unknown> | Response {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return refusal('invalid_client_metadata', 'The registration must be a JSON object.');
  const metadata = input as Record<string, unknown>;
  const callbacks = metadata.redirect_uris;
  if (!isStringList(callbacks) || !callbacks.length) return refusal('invalid_redirect_uri', 'The registration must list at least one callback.');
  if (callbacks.length > maxCallbacks) return refusal('invalid_redirect_uri', `The registration lists more than ${maxCallbacks} callbacks.`);
  for (const callback of callbacks) {
    let url: URL;
    try { url = new URL(callback); } catch { continue; /* The provider refuses what is not an absolute URL. */ }
    // A code sent to this service's own address could be read by a page of it, and the portal never leads a person back into itself as a callback.
    if (url.origin === serviceOrigin) return refusal('invalid_redirect_uri', 'This service doesn’t accept a callback on its own address.');
    // A CSP source cannot name an IPv6 host, so the consent form could not lead to one exactly; only the IPv6 loopback is allowed, over HTTP.
    if (url.protocol === 'https:' && url.hostname.startsWith('[')) return refusal('invalid_redirect_uri', 'This service doesn’t accept an HTTPS callback at an IPv6 address.');
  }
  const body: Record<string, unknown> = { redirect_uris: callbacks, token_endpoint_auth_method: 'none' };
  if (metadata.client_name !== undefined) {
    if (typeof metadata.client_name !== 'string') return refusal('invalid_client_metadata', 'client_name must be text.');
    const name = metadata.client_name.trim();
    if (hiddenCharacters.test(name)) return refusal('invalid_client_metadata', 'client_name must be plain text, without control or direction characters.');
    if ([...name].length > maxName) return refusal('invalid_client_metadata', `client_name must be at most ${maxName} characters.`);
    if (name) body.client_name = name;
  }
  // No scope is passed on: every self-registered client is registered with `registrationScopes`, whatever it asks for.
  for (const field of ['grant_types', 'response_types'] as const)
    if (metadata[field] !== undefined) body[field] = metadata[field];
  if (metadata.application_type !== undefined) body.application_type = metadata.application_type;
  return body;
}

/**
 * Checks a registration request at the Worker's boundary: its size, the
 * address's hourly count and its contents. Answers the body to hand to Better
 * Auth, or the response that refuses it.
 */
export async function checkRegistration(request: Request, env: HostedEnvironment): Promise<Record<string, unknown> | Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST', ...noStore } });
  const text = await boundedText(request);
  if (text === null) return refusal('invalid_client_metadata', `The registration is larger than ${bodyLimit / 1024} KB.`, 413);
  const identityKey = usableIdentityKey(env.IDENTITY_KEY);
  if (!identityKey) {
    env.TELEMETRY?.httpOutcome({ outcome: 'technical_failure', code: 'IDENTITY_KEY_UNAVAILABLE' });
    return refusal('temporarily_unavailable', 'Registration is unavailable right now. Try again later.', 503);
  }
  const limited = await reserveRegistration(env, identityKey, request);
  if (limited) return refusal('too_many_registrations',
    `This network address has sent ${registrationsPerAddress} registration requests in the last hour, the most this service accepts. Try again in ${minutes(limited.retryAfter)}.`,
    429, { 'retry-after': String(limited.retryAfter) });
  let input: unknown;
  try { input = JSON.parse(text); } catch { return refusal('invalid_client_metadata', 'The registration is not valid JSON.'); }
  return registrationBody(input, new URL(env.BASE_URL).origin);
}


/**
 * Whether `uri` is one of the registered callbacks: exactly, or with another
 * port on the same loopback address (RFC 8252, section 7.3). Nothing else may
 * differ. The authorization server and the portal both decide with this.
 */
export function callbackRegistered(registered: readonly string[], uri: string): boolean {
  if (registered.includes(uri)) return true;
  const asked = withoutLoopbackPort(uri);
  return asked !== null && registered.some(candidate => withoutLoopbackPort(candidate) === asked);
}

/**
 * Whether the provider's answer to a decision leads to the request's callback,
 * which `callbackRegistered` has already compared whole: the same scheme, user
 * info, host, port and path, as URL gives them for both, and no fragment. The
 * query is the provider's: it keeps the callback's own and adds its fields.
 */
export function leadsToCallback(redirectUri: string, answer: string): boolean {
  let callback: URL;
  let target: URL;
  try { callback = new URL(redirectUri); target = new URL(answer); } catch { return false; }
  const address = (url: URL) => [url.protocol, url.username, url.password, url.host, url.pathname].join('\n');
  return !answer.includes('#') && address(target) === address(callback);
}

/**
 * A loopback HTTP callback's text with only its port taken out, or null for
 * any other callback. The texts are compared as written: a parser would drop
 * an empty `?` or lower a host's capitals, and so change more than the port.
 */
function withoutLoopbackPort(text: string): string | null {
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== 'http:' || !loopbackHosts.has(url.hostname) || url.username || url.password) return null;
  const authority = /^(http:\/\/(?:\[[^\]/?#@]*\]|[^/?#:@\[\]]*))(?::\d*)?(?=[/?#]|$)/i.exec(text);
  return authority ? authority[1] + text.slice(authority[0].length) : null;
}

/**
 * Deletes the self-registered clients nobody authorized, 7 days or more after
 * their registration. A client with any grant stays, revoked or not: the app
 * keeps its client ID after a revocation and comes back with it. One statement,
 * which also keeps a client with a consent from the last hour: that covers
 * every unexpired authorization code (they last 10 minutes and are issued on
 * Allow) and the moment when the exchange has consumed the code but not yet
 * written the grant. A consent page still open for a
 * deleted client ends in an error when Allow is pressed, never in a grant.
 * Shared clients and operator registrations never have the prefix, so they are
 * never deleted.
 */
export async function removeUnusedRegistrations(env: HostedEnvironment, now: number) {
  const createdAt = "CASE WHEN typeof(c.createdAt)='integer' THEN c.createdAt ELSE CAST(strftime('%s',c.createdAt) AS INTEGER)*1000 END";
  const consentedAt = "CASE WHEN typeof(o.updatedAt)='integer' THEN o.updatedAt ELSE CAST(strftime('%s',o.updatedAt) AS INTEGER)*1000 END";
  await env.AUTH_DB.batch([
    env.AUTH_DB.prepare(`DELETE FROM oauthClient AS c WHERE substr(c.clientId,1,?1)=?2
      AND ${createdAt}<=?3 AND NOT EXISTS (SELECT 1 FROM portal_mcp_grant g WHERE g.clientId=c.clientId)
      AND NOT EXISTS (SELECT 1 FROM oauthConsent o WHERE o.clientId=c.clientId AND ${consentedAt}>?4)`)
      .bind(selfRegisteredPrefix.length, selfRegisteredPrefix, now - unusedLifetime, now - exchangeWindow),
    env.AUTH_DB.prepare('DELETE FROM portal_client_registration WHERE createdAt<=?').bind(now - registrationWindow),
  ]);
}

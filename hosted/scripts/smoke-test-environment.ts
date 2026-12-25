// Anonymous public HTTP checks only. Never accepts credentials or prints bodies.
import { aiAppClients, clientScopes } from '../src/ai-app-clients.ts';

let target: URL;
try { target = new URL(process.env.HOSTED_SMOKE_BASE_URL ?? 'https://pilot-test.askharder.com'); }
catch { throw new Error('Smoke target must be a valid origin.'); }
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
if (target.username || target.password || target.pathname !== '/' || target.search || target.hash ||
    (target.origin !== 'https://pilot-test.askharder.com' && !(loopback && target.protocol === 'http:')))
  throw new Error('Smoke target must be the isolated test HTTPS origin or a local HTTP loopback origin.');

const results: { check: string; status: number; result: 'passed' | 'skipped' }[] = [];
const mailStage = process.env.HOSTED_SMOKE_MAIL_STAGE ?? 'disabled';
if (!['disabled', 'configured'].includes(mailStage)) throw new Error('Smoke mail stage must be disabled or configured.');
const fail = (label: string, reason: string): never => { throw new Error(`Anonymous smoke check failed: ${label}: ${reason}`); };
/** One anonymous request; the label never carries a query string, and the body is only matched, never printed. */
async function check(path: string, expected: number, contains?: string, init?: RequestInit) {
  const label = `${init?.method ?? 'GET'} ${path.split('?')[0]}`;
  const response = await fetch(new URL(path, target), {
    ...init, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  if (response.status !== expected) fail(label, `status ${response.status}, expected ${expected}`);
  if (contains && !text.includes(contains)) fail(label, 'expected content is missing');
  results.push({ check: label, status: response.status, result: 'passed' });
  return { response, text };
}
/** The path a 303 points to, resolved against the target. */
function redirectsTo(response: Response, label: string): URL {
  const location = response.headers.get('location');
  const url = location ? new URL(location, target) : fail(label, 'redirect has no location');
  if (url.origin !== target.origin) fail(label, 'redirect leaves the origin');
  return url;
}

if (redirectsTo((await check('/', 303)).response, 'GET /').pathname !== '/sign-in') fail('GET /', 'does not redirect to /sign-in');
const signIn = await check('/sign-in', 200, 'Portal password');
await check('/recover', 200, 'Reset your portal password');
const admin = redirectsTo((await check('/admin/invitations', 303)).response, 'GET /admin/invitations');
if (admin.pathname !== '/sign-in' || admin.searchParams.get('next') !== '/admin/invitations')
  fail('GET /admin/invitations', 'does not redirect to sign-in with its return path');
await check('/api/portal/invitations', 401, 'Sign in required.');
for (const path of ['/__fixture', '/__mail', '/api/portal/bootstrap']) await check(path, 404);

// One hashed asset the sign-in page links is served for a year, immutable.
const asset = /\/assets\/[\w-]+\.[0-9a-f]{8,}\.\w+/.exec(signIn.text)?.[0] ?? fail('GET /sign-in', 'links no hashed asset');
const cached = (await check(asset, 200)).response.headers.get('cache-control') ?? '';
if (!/max-age=31536000\b/.test(cached) || !cached.includes('immutable')) fail('GET /assets/', 'is not cached for a year as immutable');

const deniedMcp = await check('/mcp', 401, undefined, { method: 'POST' });
if (!deniedMcp.response.headers.get('www-authenticate')?.includes('oauth-protected-resource'))
  fail('POST /mcp', 'anonymous challenge is missing');
const resource = JSON.parse((await check('/.well-known/oauth-protected-resource/mcp', 200, `${target.origin}/mcp`)).text) as { authorization_servers?: string[] };
const issuer = resource.authorization_servers?.[0] ?? fail('GET /.well-known/oauth-protected-resource/mcp', 'names no authorization server');
const issuerPath = new URL(issuer).pathname;
const authorization = JSON.parse((await check(`/.well-known/oauth-authorization-server${issuerPath}`, 200)).text) as { issuer?: string; authorization_response_iss_parameter_supported?: boolean };
if (authorization.issuer !== issuer) fail('GET /.well-known/oauth-authorization-server', 'issuer differs from the protected resource metadata');
if (authorization.authorization_response_iss_parameter_supported !== true)
  fail('GET /.well-known/oauth-authorization-server', 'does not identify itself in authorization responses');

// Each shared client starts an authorization that asks for sign-in. A fresh
// local preview has no registered clients, so loopback skips this check.
for (const [app, client] of Object.entries(aiAppClients)) {
  const label = `GET /api/auth/oauth2/authorize (${app})`;
  if (loopback) { results.push({ check: label, status: 0, result: 'skipped' }); continue; }
  const query = new URLSearchParams({
    response_type: 'code', client_id: client.clientId, redirect_uri: client.callback, scope: clientScopes.join(' '),
    // A fixed RFC 7636 example challenge: no code is ever exchanged.
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeunt8_7XcvtvfSxUIqI', code_challenge_method: 'S256',
    state: 'anonymous-smoke', resource: `${target.origin}/mcp`,
  });
  const response = await fetch(new URL(`${issuerPath}/oauth2/authorize?${query}`, target), { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(10_000) });
  // The authorization server answers a script with JSON naming the next page, and a browser with a redirect.
  const answer = response.ok && response.headers.get('content-type')?.includes('application/json')
    ? (await response.json().catch(() => null) as { url?: unknown } | null)?.url
    : (await response.body?.cancel(), response.status >= 300 && response.status < 400 ? response.headers.get('location') : null);
  if (typeof answer !== 'string') fail(label, `status ${response.status}, expected a redirect`);
  const next = new URL(answer as string, target);
  if (next.origin !== target.origin || next.pathname !== '/sign-in') fail(label, 'does not reach /sign-in (is the client registered?)');
  results.push({ check: label, status: response.status, result: 'passed' });
}

// Never probe enrollment/recovery when mail is configured: those are delivery-capable writes.
if (mailStage === 'disabled') {
  for (const path of ['/api/auth/sign-up/email', '/api/auth/request-password-reset'])
    await check(path, 503, 'Email delivery is unavailable.', {
      method: 'POST', headers: { origin: target.origin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'smoke@example.invalid', name: 'Anonymous Smoke', password: 'synthetic-unused-password' }),
    });
}
await check('/portal/recovery', 403, 'Your request was not completed.', {
  method: 'POST', headers: { origin: 'https://untrusted.example.invalid', 'content-type': 'application/x-www-form-urlencoded' },
  body: 'email=smoke%40example.invalid',
});
console.info(JSON.stringify({ target: loopback ? 'local-loopback' : 'isolated-test', mailStage, checks: results }));

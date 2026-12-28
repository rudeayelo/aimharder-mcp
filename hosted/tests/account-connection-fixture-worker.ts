// Only synthetic auth/bootstrap data; production handles every connection request.
import setup from './mcp-auth-fixture-worker.js';
import production from '../src/worker.js';
import type { HostedEnvironment } from '../src/auth.js';
export { AccountConnection } from '../src/account-connection.js';
/** Scheduling only: waits at the real write that uses an invitation, and at no other batch, so something else can happen first. */
const holdBeforeBatch = (database: D1Database): D1Database => new Proxy(database, { get(target, property) {
  if (property === 'batch') return async (statements: D1PreparedStatement[]) => {
    if (JSON.stringify(statements).includes('UPDATE portal_invitation SET acceptedUserId')) await fetch('https://synthetic-scheduler.invalid/admission');
    return target.batch(statements);
  };
  const value = Reflect.get(target, property);
  return typeof value === 'function' ? value.bind(target) : value;
} });
export default { fetch(request: Request, env: HostedEnvironment, ctx?: ExecutionContext) {
  const identityKey = request.headers.get('x-fixture-identity-key');
  if (identityKey === 'missing') { env = { ...env }; delete env.IDENTITY_KEY; }
  else if (identityKey) env = { ...env, IDENTITY_KEY: identityKey };
  if (new URL(request.url).pathname === '/__fixture') return setup.fetch(request, env);
  // The scheduled maintenance, run now (its outcome as the status).
  if (new URL(request.url).pathname === '/__fixture/scheduled') {
    // `?days=8` runs the maintenance as if that many days had passed: time is the one thing faked.
    const days = Number(new URL(request.url).searchParams.get('days') ?? 0);
    const realNow = Date.now;
    Date.now = () => realNow() + days * 24 * 60 * 60_000;
    return production.scheduled({ cron: '*/5 * * * *', scheduledTime: Date.now(), noRetry() {} } as ScheduledController, env, ctx ?? { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext)
      .then(() => new Response(null, { status: 204 }), () => new Response(null, { status: 503 }))
      .finally(() => { Date.now = realNow; });
  }
  return production.fetch(request, request.headers.has('x-fixture-hold-admission') ? { ...env, AUTH_DB: holdBeforeBatch(env.AUTH_DB) } : env, ctx);
} };

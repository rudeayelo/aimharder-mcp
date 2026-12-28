// Only synthetic auth/bootstrap data; production handles every connection request.
import setup from './mcp-auth-fixture-worker.js';
import production from '../src/worker.js';
import type { HostedEnvironment } from '../src/auth.js';
export { AccountConnection } from '../src/account-connection.js';
/** Scheduling only: waits at the real admission write, so two sign-ins can meet there. */
const holdBeforeBatch = (database: D1Database): D1Database => new Proxy(database, { get(target, property) {
  if (property === 'batch') return async (statements: D1PreparedStatement[]) => { await fetch('https://synthetic-scheduler.invalid/admission'); return target.batch(statements); };
  const value = Reflect.get(target, property);
  return typeof value === 'function' ? value.bind(target) : value;
} });
export default { fetch(request: Request, env: HostedEnvironment, ctx?: ExecutionContext) {
  if (new URL(request.url).pathname === '/__fixture') return setup.fetch(request, env);
  return production.fetch(request, request.headers.has('x-fixture-hold-admission') ? { ...env, AUTH_DB: holdBeforeBatch(env.AUTH_DB) } : env, ctx);
} };

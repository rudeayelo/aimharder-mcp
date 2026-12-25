/** Participants: list, suspend and reactivate. The JSON API lives here; the administration pages use the same functions. */
import { createAuth, type HostedEnvironment } from './auth.js';
import { participant } from './admission.js';

export type ParticipantRow = { userId: string; name: string; email: string; role: 'admin' | 'user'; status: 'active' | 'suspended'; connectionStatus: 'configured' | 'not-connected' };

/** Ordered by admission, at most `limit` (the API shows 100). Configuration presence only: no upstream connection is opened. */
export async function listParticipants(env: HostedEnvironment, limit = 100): Promise<ParticipantRow[]> {
  const { results } = await env.AUTH_DB.prepare(`SELECT p.userId,u.name,u.email,p.role,p.status,
    CASE WHEN c.userId IS NULL THEN 'not-connected' ELSE 'configured' END AS connectionStatus
    FROM portal_participant p JOIN user u ON u.id=p.userId LEFT JOIN portal_aimharder_connection c ON c.userId=p.userId
    ORDER BY p.admittedAt,p.userId LIMIT ?`).bind(limit).all<ParticipantRow>();
  return results;
}

/** One participant's status, or null when they are no longer in the portal. */
export async function participantStatus(env: HostedEnvironment, userId: string): Promise<ParticipantRow['status'] | null> {
  const row = await env.AUTH_DB.prepare('SELECT status FROM portal_participant WHERE userId=?').bind(userId).first<{ status: ParticipantRow['status'] }>();
  return row?.status ?? null;
}

export type StatusChange = 'suspend' | 'reactivate';
/** `changed`; `unchanged` when the participant was not in the expected status (or the actor no longer qualifies); `self`; `invalid` target. */
export type StatusOutcome = 'changed' | 'unchanged' | 'self' | 'invalid';

/**
 * Suspends or reactivates another participant. Suspension signs them out and
 * revokes their AI apps' access in the same batch; reactivation needs a new
 * authorization of every AI app.
 */
export async function changeParticipantStatus(env: HostedEnvironment, actorId: string, encodedTarget: string, change: StatusChange): Promise<StatusOutcome> {
  let target: string;
  try { target = decodeURIComponent(encodedTarget); } catch { return 'invalid'; }
  if (!target || target.length > 256) return 'invalid';
  if (target === actorId) return 'self';
  const expected = change === 'suspend' ? 'active' : 'suspended';
  const next = change === 'suspend' ? 'suspended' : 'active';
  const guard = `EXISTS (SELECT 1 FROM portal_participant target WHERE target.userId=? AND target.status=?)
    AND EXISTS (SELECT 1 FROM portal_participant administrator JOIN user u ON u.id=administrator.userId WHERE administrator.userId=? AND administrator.role='admin' AND administrator.status='active' AND u.emailVerified=1)`;
  const guarded = (sql: string, ...values: unknown[]) => env.AUTH_DB.prepare(sql).bind(...values, target, expected, actorId);
  // D1 serializes this entire batch. Every statement checks the same old status;
  // status changes last. No observer can admit a new generation while suspended.
  // Include clients without completed grants: their pending codes also carry a generation.
  const results = await env.AUTH_DB.batch([
    guarded(`INSERT INTO portal_mcp_revocation (userId,clientId,generation) SELECT ?,clientId,1 FROM oauthClient WHERE ${guard}
      ON CONFLICT(userId,clientId) DO UPDATE SET generation=generation+1`, target),
    guarded(`UPDATE portal_mcp_grant SET revokedAt=? WHERE userId=? AND ${guard}`, Date.now(), target),
    ...['oauthAccessToken', 'oauthRefreshToken', 'oauthConsent', 'session'].map(table => guarded(`DELETE FROM ${table} WHERE userId=? AND ${guard}`, target)),
    guarded(`UPDATE portal_participant SET status=?,accessGeneration=accessGeneration+1 WHERE userId=? AND ${guard}`, next, target),
  ]);
  return results.at(-1)?.meta.changes ? 'changed' : 'unchanged';
}

const statusAnswers: Record<Exclude<StatusOutcome, 'changed'>, [string, number]> = {
  invalid: ['Participant unavailable.', 400],
  self: ['You cannot suspend your own administrator access.', 409],
  unchanged: ['Participant state did not change.', 409],
};

/** `/api/portal/participants…`: the JSON API for administrators. */
export async function handleParticipants(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/api/portal/participants')) return null;
  const reply = (message: string, status: number) => Response.json({ message }, { status, headers: { 'cache-control': 'no-store' } });
  const session = await auth.api.getSession({ headers: request.headers });
  const actor = session && await participant(env, session.user.id);
  if (actor?.role !== 'admin') return reply('Administrator access required.', session ? 403 : 401);
  if (request.method === 'GET' && path === '/api/portal/participants')
    return Response.json({ participants: await listParticipants(env) }, { headers: { 'cache-control': 'no-store' } });
  if (request.method !== 'POST') return reply('Request unavailable.', 405);
  if (request.headers.get('origin') !== new URL(env.BASE_URL).origin) return reply('Request origin rejected.', 403);
  const action = /^\/api\/portal\/participants\/([^/]+)\/(suspend|reactivate)$/.exec(path);
  if (!action) return reply('Request unavailable.', 405);
  const outcome = await changeParticipantStatus(env, actor.userId, action[1]!, action[2] as StatusChange);
  if (outcome === 'changed') return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  return reply(...statusAnswers[outcome]);
}

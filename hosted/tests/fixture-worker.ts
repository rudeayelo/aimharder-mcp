// This entry point is only bundled by the local harness, never by build.mjs.
import { handleHostedRequest } from '../src/worker.js';
import type { HostedEnvironment } from '../src/auth.js';
export { AccountConnection } from '../src/account-connection.js';

export default {
  async fetch(request: Request, env: HostedEnvironment,ctx?:ExecutionContext) {
    if (new URL(request.url).pathname === '/__fixture') {
      const now = Date.now();
      await env.AUTH_DB.batch([
        env.AUTH_DB.prepare(
          'INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,?,?,?)'
        ).bind('portal-fixture', 'Fixture Participant', 'participant@example.invalid', 1, now, now),
        env.AUTH_DB.prepare(
          'INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,createdAt,acceptedAt,acceptedUserId) VALUES (?,?,?,?,?,?,?)'
        ).bind('fixture-invitation', 'participant@example.invalid', 'synthetic-not-a-capability', now, now, now, 'portal-fixture'),
        env.AUTH_DB.prepare(
          'INSERT INTO portal_participant (userId,invitationId,role,admittedAt) VALUES (?,?,?,?)'
        ).bind('portal-fixture', 'fixture-invitation', 'user', now),
        env.AUTH_DB.prepare(
          'INSERT INTO oauthClient (id,clientId,name,redirectUris,tokenEndpointAuthMethod,applicationType,grantTypes,responseTypes,requirePKCE,scopes,skipConsent) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
        ).bind(
          'fixture-client',
          'fixture-client',
          'Synthetic MCP harness',
          JSON.stringify(['http://127.0.0.1:9999/callback']),
          'none',
          'native',
          JSON.stringify(['authorization_code', 'refresh_token']),
          JSON.stringify(['code']),
          1,
          JSON.stringify(['openid', 'profile', 'offline_access', 'mcp:access']),
          0
        ),
        env.AUTH_DB.prepare(
          'INSERT OR IGNORE INTO oauthResource (id,identifier,name,allowedScopes) VALUES (?,?,?,?)'
        ).bind(
          'fixture-resource',
          `${env.BASE_URL}/mcp`,
          'MCP account queries',
          JSON.stringify(['mcp:access'])
        ),
        env.AUTH_DB.prepare('INSERT INTO oauthClientResource (id,clientId,resourceId) VALUES (?,?,?)').bind(
          'fixture-client-resource',
          'fixture-client',
          `${env.BASE_URL}/mcp`
        ),
      ]);
      return Response.json({ status: 'provisioned' });
    }
    return handleHostedRequest(request, {...env,...(request.headers.has('x-fixture-telemetry-off')?{LOGNORTH_ENABLED:'false'}:{})}, async (subject) =>
      subject === 'portal-fixture'
        ? {
            username: 'upstream@example.invalid',
            password: 'synthetic-upstream-password',
            gymTimeZones: {},
            defaultGym: undefined,
          }
        : null,ctx
    );
  },
};

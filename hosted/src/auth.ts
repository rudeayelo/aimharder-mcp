import type { TelemetryConfiguration, TelemetryInvocation } from './telemetry.js';
import { betterAuth, type BetterAuthPlugin } from 'better-auth';
import { z } from 'zod';
import { jwt } from 'better-auth/plugins';
import { mcp } from '@better-auth/mcp';
import { APIError, createAuthEndpoint, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { denyAdmission, digest, participant } from './admission.js';
import { issueGrantClaim, readIssuingGrant } from './oauth-grants.js';
import { brand } from './brand.js';

export interface HostedEnvironment extends TelemetryConfiguration {
  /** Invocation scoped; never persisted in account objects. */
  TELEMETRY?: TelemetryInvocation;
  AUTH_DB: D1Database;
  RECOVERY_DB?: D1Database;
  RECOVERY_AUTHORITY_ID?: string;
  /** Request scoped, never accepted from external headers. */
  RECOVERY_LEASE?: string;
  AUTH_SECRET: string;
  /** Keys the digests of who signs in with AimHarder (`identity-digest.ts`), and nothing else. */
  IDENTITY_KEY?: string;
  BASE_URL: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  ACCOUNT_CONNECTIONS?: DurableObjectNamespace;
  VAULT_KEYS?: string;
  VAULT_ACTIVE_KEY_ID?: string;
}

/**
 * Better Auth's own ways in and account changes. People sign in with AimHarder
 * (`aimharder-sign-in.ts`), so none of these exists here.
 */
const closedPaths = ['/sign-in/email', '/sign-in/social', '/sign-up/email', '/link-social', '/unlink-account', '/list-accounts', '/account-info',
  '/refresh-token', '/get-access-token', '/request-password-reset', '/reset-password', '/change-password', '/verify-password', '/send-verification-email', '/verify-email',
  '/change-email', '/update-user'];
/** The closed ones that carry a value in the path; `disabledPaths` compares whole paths only. */
const closedPatterns = ['/callback/:id', '/reset-password/:token'];

/** Opens a Better Auth session for a person this service has just recognized. Callable only from the server: it has no route. */
const portalSession = {
  id: 'portal-session',
  endpoints: {
    openPortalSession: createAuthEndpoint({ method: 'POST', body: z.object({ userId: z.string() }), metadata: { SERVER_ONLY: true } }, async ctx => {
      const user = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
      if (!user) denyAdmission();
      await setSessionCookie(ctx, { session: await ctx.context.internalAdapter.createSession(user.id), user });
      return ctx.json({ status: true });
    }),
  },
} satisfies BetterAuthPlugin;

// Request scoped: the issuing grant must never cross requests.
export function createAuth(env: HostedEnvironment) {
  let authorizationSnapshot: { userId: string; generations: Map<string, number> } | undefined;
  let issuingGrant: Awaited<ReturnType<typeof readIssuingGrant>> | undefined;
  const auth = betterAuth({
    baseURL: env.BASE_URL,
    secret: env.AUTH_SECRET,
    database: env.AUTH_DB,
    logger: { disabled: true },
    telemetry: { enabled: false },
    disabledPaths: closedPaths,
    hooks: {
      before: createAuthMiddleware(async ctx => {
        if (closedPatterns.includes(ctx.path)) throw new APIError('NOT_FOUND');
        let authorizationPrompt: string | undefined;
        // A cached portal cookie cannot authorize maintained account endpoints.
        const currentSession = await getSessionFromCtx(ctx, { disableCookieCache: true });
        if (currentSession && !['/sign-out', '/get-session'].includes(ctx.path) && !await participant(env, currentSession.user.id)) denyAdmission();
        if (['/oauth2/authorize', '/oauth2/consent', '/oauth2/continue'].includes(ctx.path)) {
          if (ctx.path === '/oauth2/authorize' && !authorizationSnapshot) {
            // Fresh authorizations always need an explicit decision. A stale
            // consent write must not silently reconnect after revocation.
            const prompts = new Set(String(ctx.query?.prompt ?? '').split(/\s+/).filter(Boolean));
            prompts.add('consent');
            authorizationPrompt = [...prompts].join(' ');
          }
          const session = currentSession;
          if (session && !await participant(env, session.user.id)) denyAdmission();
          if (session && !authorizationSnapshot) {
            // Snapshot before the maintained handler can read consent. A code
            // minted later must not adopt a revocation committed in between.
            const rows = await env.AUTH_DB.prepare(`SELECT c.clientId,COALESCE(r.generation,0) AS generation
              FROM portal_participant p JOIN user u ON u.id=p.userId JOIN session s ON s.userId=p.userId
              CROSS JOIN oauthClient c LEFT JOIN portal_mcp_revocation r ON r.userId=p.userId AND r.clientId=c.clientId
              WHERE p.userId=? AND p.status='active' AND u.emailVerified=1 AND s.id=? AND s.expiresAt>?`)
              .bind(session.user.id, session.session.id, Date.now()).all<{ clientId: string; generation: number }>();
            if (!rows.results.length) denyAdmission();
            authorizationSnapshot = { userId: session.user.id,
              generations: new Map(rows.results.map(row => [row.clientId, row.generation])) };
          }
        }
        if (ctx.path === '/oauth2/token') issuingGrant = await readIssuingGrant(env, ctx.body);

        if (authorizationPrompt) return { context: { query: { ...ctx.query, prompt: authorizationPrompt } } };
      }),
    },
    databaseHooks: {
      verification: { create: { before: async verification => {
        let value;
        try { value = JSON.parse(verification.value); }
        catch { return; /* Other verification formats belong to maintained flows. */ }
        if (value?.type !== 'authorization_code') return;
        if (!authorizationSnapshot || authorizationSnapshot.userId !== value.userId || typeof value.query?.client_id !== 'string') denyAdmission();
        return { data: { ...verification, value: JSON.stringify({ ...value,
          portalMcpGeneration: authorizationSnapshot.generations.get(value.query.client_id) ?? 0 }) } };
      } } },
      session: { create: { before: async session => { if (!await participant(env, session.userId)) denyAdmission(); } } },
    },
    plugins: [
      portalSession,
      jwt(),
      mcp({
        loginPage: '/sign-in',
        storeTokens: { hash: digest },
        customAccessTokenClaims: ({ user }) => issueGrantClaim(env, issuingGrant, user?.id),
        consentPage: '/consent',
        resource: `${env.BASE_URL}/mcp`,
        resources: [{ identifier: `${env.BASE_URL}/mcp`, name: brand.name, allowedScopes: ['mcp:access', 'offline_access'] }],
        resourceSeedMode: 'merge',
        scopes: ['openid', 'profile', 'offline_access', 'mcp:access'],
        grantTypes: ['authorization_code', 'refresh_token'],
        allowDynamicClientRegistration: false,
        allowUnauthenticatedClientRegistration: false,
        clientPrivileges: () => false,
        validateRedirectUri: (uri, registeredUris) => registeredUris.includes(uri),
      }),
    ],
  });
  return Object.assign(auth, {
    /** The answer that opens `userId`'s session in this browser: its cookies. */
    openSession: (request: Request, userId: string): Promise<Response> => {
      // The browser's previous session, whoever's it was, has no say in this one.
      const headers = new Headers(request.headers);
      headers.delete('cookie');
      return auth.api.openPortalSession({ body: { userId }, headers, asResponse: true });
    },
  });
}

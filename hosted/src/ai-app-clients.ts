/**
 * The one OAuth client each AI app shares (#185): the client ID the guides
 * show and the callback the operator registers for it with
 * `scripts/prepare-mcp-client.ts`. The IDs are fixed, readable and the same in
 * every environment, because each environment has its own database; they are
 * not secrets (the invitation, the sign-in and the consent decide who gets
 * in). Every person who connects the same app authorizes this one client, and
 * grants, consent and revocation stay per person and client.
 *
 * This module imports nothing, so the operator script can run it with Node directly.
 */
export type AiApp = 'chatgpt' | 'hermes';
/** The scopes every guide asks for: the fixed set the authorization server grants. */
export const clientScopes = ['openid', 'profile', 'offline_access', 'mcp:access'] as const;
/** The loopback port the Hermes guide's config.yaml pins (docs/hosted-mcp-authorization.md). */
export const hermesPort = 8765;
export const aiAppClients: Record<AiApp, { clientId: string; name: string; callback: string; applicationType: 'web' | 'native' }> = {
  // ChatGPT's stable callback: it uses it because this authorization server identifies itself (RFC 9207).
  chatgpt: { clientId: 'askharder-chatgpt', name: 'ChatGPT', callback: 'https://chatgpt.com/connector_platform_oauth_redirect', applicationType: 'web' },
  hermes: { clientId: 'askharder-hermes', name: 'Hermes', callback: `http://127.0.0.1:${hermesPort}/callback`, applicationType: 'native' },
};

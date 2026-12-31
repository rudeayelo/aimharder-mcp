/**
 * The one OAuth client each AI app shares (#185), for connections made with a
 * fixed client ID: that ID and the callback the operator registers for it with
 * `scripts/prepare-mcp-client.ts`. The guides no longer show it: apps register
 * themselves (docs/adr/2026-12-28-ai-apps-register-themselves.md). The IDs are fixed, readable and the same in
 * every environment, because each environment has its own database; they are
 * not secrets (the invitation, the sign-in and the consent decide who gets
 * in). Every person who connects the same app authorizes this one client, and
 * grants, consent and revocation stay per person and client.
 *
 * This module imports nothing, so the operator script can run it with Node directly.
 */
export type AiApp = 'chatgpt' | 'hermes';
/** The scopes the shared clients are registered with: the fixed set the authorization server grants. */
export const clientScopes = ['openid', 'profile', 'offline_access', 'mcp:access'] as const;
/** The loopback port the shared Hermes client registers (docs/hosted-mcp-authorization.md). */
const hermesPort = 8765;
/**
 * The web apps a consent page names (docs/adr/2026-12-28-ai-apps-register-themselves.md):
 * a self-registered client is shown as one of these only when the callback of
 * that request is exactly this one, whatever name it registered. A code sent
 * there reaches only whoever controls the address.
 */
export type KnownWebApp = 'chatgpt' | 'claude' | 'muse';
export const knownWebApps: Record<KnownWebApp, { name: string; callback: string }> = {
  chatgpt: { name: 'ChatGPT', callback: 'https://chatgpt.com/connector_platform_oauth_redirect' },
  // Claude's published callback for custom connectors, the one it registered here on 2026-12-29.
  claude: { name: 'Claude', callback: 'https://claude.ai/api/mcp/auth_callback' },
  // Muse (Meta): from a third-party report (mcptower.com), not observed by us.
  muse: { name: 'Muse', callback: 'https://agent.meta.ai/api/hatch/oauth/callback' },
};
/**
 * Every client an app registers itself gets an ID with this prefix, and no other
 * client can: operator registrations have fixed IDs (`aiAppClients`) or the 32
 * letters Better Auth generated, and the endpoints that would create one are
 * closed. The scheduled maintenance deletes only clients with it.
 */
export const selfRegisteredPrefix = 'app.';

/** The hosts of a loopback callback (RFC 8252, section 7.3), as `URL.hostname` gives them. */
export const loopbackHosts = new Set(['127.0.0.1', '[::1]', 'localhost']);
export const aiAppClients: Record<AiApp, { clientId: string; name: string; callback: string; applicationType: 'web' | 'native' }> = {
  // ChatGPT's stable callback: it uses it because this authorization server identifies itself (RFC 9207).
  chatgpt: { clientId: 'aimdeeper-chatgpt', name: 'ChatGPT', callback: knownWebApps.chatgpt.callback, applicationType: 'web' },
  hermes: { clientId: 'aimdeeper-hermes', name: 'Hermes', callback: `http://127.0.0.1:${hermesPort}/callback`, applicationType: 'native' },
};

// The celebration cookie (D15, #112), on its own so the consent answer, the Settings index and sign-out share it.
/**
 * The celebration cookie: left by the consent response when a person allows
 * their first app while AimHarder is connected, read and cleared by the
 * Settings index, cleared by signing out. Its value is the client ID of the
 * app that earned it, which is not private; the layer shows only while that
 * app is among this person's current authorizations, and its name comes from
 * them, so a forged cookie shows at most this person's own app once.
 */
const celebrationCookie = 'portal_celebration';
const celebrationSeconds = 30 * 60;
/** Client IDs as this service registers them; anything else in the cookie is ignored. */
const clientIdShape = /^[A-Za-z0-9._~-]{1,200}$/;
export function celebrationCookieHeader(request: Request, clientId: string | null): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  const value = clientId && clientIdShape.test(clientId) ? clientId : '';
  return `${celebrationCookie}=${value}; Path=/; Max-Age=${value ? celebrationSeconds : 0}; SameSite=Lax; HttpOnly${secure}`;
}
/** Whether the request carries the cookie at all, and the client ID in it when it has the expected shape. */
export function celebration(request: Request): { present: boolean; clientId: string | null } {
  const pair = (request.headers.get('cookie') ?? '').split(';').map(part => part.trim()).find(part => part.startsWith(`${celebrationCookie}=`));
  const value = pair?.slice(celebrationCookie.length + 1) ?? '';
  return { present: pair !== undefined, clientId: clientIdShape.test(value) ? value : null };
}

/**
 * The portal's pages: every path a person opens with GET, and where its
 * «Something went wrong» leads back to (`access`: Sign in; `settings`:
 * Settings). The router in `worker.ts` uses this list to answer a failed page
 * with that screen, and `safeReturnPath` accepts only these paths as a place
 * to send the reader back to. A new page is one more entry here.
 */
export type PageArea = 'access' | 'settings';

export const portalPages: Readonly<Record<string, PageArea>> = {
  '/': 'settings',
  '/sign-in': 'access',
  '/faq': 'access',
  '/recover': 'access',
  '/resend-verification': 'access',
  '/reset-password': 'access',
  '/verification-result': 'access',
  '/accept-invitation': 'access',
  '/google-result': 'access',
  '/consent': 'access',
  '/consent/unavailable': 'access',
  '/consent/expired': 'access',
  '/account': 'settings',
  '/account/change-password': 'settings',
  '/account/add-password': 'settings',
  '/account/unlink-google': 'settings',
  '/account/link-google': 'settings',
  '/account/delete': 'settings',
  '/aimharder': 'settings',
  '/aimharder/reconnect': 'settings',
  '/aimharder/replace': 'settings',
  '/aimharder/disconnect': 'settings',
  '/connections': 'settings',
  '/connections/revoke': 'settings',
  '/connect-clients': 'settings',
  '/admin': 'settings',
  '/connect-clients/chatgpt': 'settings',
  '/connect-clients/hermes': 'settings',
  '/setup': 'settings',
  '/setup/connected': 'settings',
  '/setup/gym': 'settings',
  '/setup/app': 'settings',
  '/setup/app/chatgpt': 'settings',
  '/setup/app/hermes': 'settings',
  '/admin/invitations': 'settings',
  '/admin/participants': 'settings',
  '/admin/permissions': 'settings',
};

/** Browser forms that belong to signing in; every other `/portal/*` form is a Settings form. */
const accessForms = new Set(['/portal/sign-in', '/portal/sign-up', '/portal/recovery', '/portal/reset-password', '/portal/send-verification', '/portal/google', '/portal/oauth/consent']);

/** Administration forms and the page each one answers for. */
const administrationForms: [RegExp, string][] = [
  [/^\/portal\/invitations(?:\/|$)/, '/admin/invitations'],
  [/^\/portal\/participants\//, '/admin/participants'],
  [/^\/portal\/permissions$/, '/admin/permissions'],
];

/**
 * Where Language and Theme return to from a failed Settings page or form: an
 * administration form goes back to its own administration page, anything else
 * to the AimHarder connection.
 */
export function settingsReturnPath(request: Request): string {
  const path = new URL(request.url).pathname;
  return (request.method === 'POST' && administrationForms.find(([form]) => form.test(path))?.[1]) || '/aimharder';
}

/** The area of a portal page or browser form, or null for API, MCP, OAuth and other endpoints. */
export function pageArea(request: Request): PageArea | null {
  const path = new URL(request.url).pathname;
  if (request.method === 'GET') return Object.hasOwn(portalPages, path) ? portalPages[path]! : null;
  if (request.method === 'POST' && path.startsWith('/portal/')) return accessForms.has(path) ? 'access' : 'settings';
  return null;
}

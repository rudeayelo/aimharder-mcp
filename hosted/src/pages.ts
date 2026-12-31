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
  '/privacy': 'access',
  '/accept-invitation': 'access',
  '/consent': 'access',
  '/consent/unavailable': 'access',
  '/consent/expired': 'access',
  '/account': 'settings',
  '/account/delete': 'settings',
  '/connections': 'settings',
  '/connections/revoke': 'settings',
  '/connect-clients': 'settings',
  '/admin': 'settings',
  '/connect-clients/chatgpt': 'settings',
  '/connect-clients/hermes': 'settings',
  '/setup/gym': 'settings',
  '/setup/app': 'settings',
  '/setup/app/chatgpt': 'settings',
  '/setup/app/hermes': 'settings',
  '/admin/invitations': 'settings',
  '/admin/participants': 'settings',
  '/admin/permissions': 'settings',
};

/**
 * The address of every browser form and the page it lives on (the main one,
 * for the AimHarder settings, which first setup's gym step also posts). Opening the
 * address leads to that page (`formPage`), a failed form shows the error
 * screen of that page's area, and a new form is one more entry here.
 */
const forms: [RegExp, string][] = [
  [/^\/portal\/sign-in$/, '/sign-in'],
  [/^\/portal\/oauth\/consent$/, '/consent'],
  [/^\/portal\/sign-out$/, '/account'],
  [/^\/portal\/aimharder\/settings$/, '/account'],
  [/^\/portal\/account\/delete$/, '/account/delete'],
  [/^\/portal\/connections\//, '/connections'],
  [/^\/portal\/invitations(?:\/|$)/, '/admin/invitations'],
  [/^\/portal\/participants\//, '/admin/participants'],
  [/^\/portal\/permissions$/, '/admin/permissions'],
  // The theme button is in every page's footer.
  [/^\/preferences\/theme$/, '/'],
];

const pageOfForm = (path: string) => forms.find(([form]) => form.test(path))?.[1];

/**
 * The page to show when a form's address is opened (GET) instead of posted to,
 * as a browser does with the address a failed form leaves it at; null for any
 * other request.
 */
export function formPage(request: Request): string | null {
  return request.method === 'GET' ? pageOfForm(new URL(request.url).pathname) ?? null : null;
}

/**
 * Where Language and Theme return to from a failed Settings page or form: an
 * administration form goes back to its own administration page, anything else
 * to Account.
 */
export function settingsReturnPath(request: Request): string {
  const page = request.method === 'POST' ? pageOfForm(new URL(request.url).pathname) : undefined;
  return page?.startsWith('/admin/') ? page : '/account';
}

/** A browser that carries a session, current or ended. */
export const sessionCookie = /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/;

/** The area of a portal page or browser form, or null for API, MCP, OAuth and other endpoints. */
export function pageArea(request: Request): PageArea | null {
  const path = new URL(request.url).pathname;
  if (request.method === 'GET') {
    const page = pageOfForm(path) ?? path;
    return Object.hasOwn(portalPages, page) ? portalPages[page]! : null;
  }
  if (request.method === 'POST' && path.startsWith('/portal/')) return portalPages[pageOfForm(path) ?? '/account']!;
  return null;
}

/** Whether a request is for the public landing: `/` from a browser without a session. */
export const isVisitorsHome = (request: Request): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === '/' && !sessionCookie.test(request.headers.get('cookie') ?? '');

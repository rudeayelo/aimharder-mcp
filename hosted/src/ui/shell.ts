/**
 * The page shell: document head, header (logo only), page column and footer
 * (FAQ, Privacy, support, disclosure, copyright, Language and Theme), plus the
 * response headers every portal page shares, including its CSP.
 */
import { brand } from '../brand.js';
import { isVisitorsHome, settingsReturnPath, type PageArea } from '../pages.js';
import { common } from '../messages/common.js';
import { attributes, escape, hiddenFields } from './html.js';
import { icon, message, layer, link, pageHead, pageTitle, backLink, tabBar, type LayerOptions, type SettingsTab } from './components.js';
import { localeNames, locales, type Locale } from './i18n.js';
import { preferencesOf, returnPathOf, safeReturnPath, type Preferences, type Theme } from './preferences.js';

declare const PORTAL_ASSETS: Record<string, string>;
/** Logical asset name → public hashed path, injected by build.mjs. */
export const assets: Record<string, string> = typeof PORTAL_ASSETS === 'undefined' ? {} : PORTAL_ASSETS;

export type Layout = 'access' | 'guide' | 'settings' | 'document';
export type PageScript = 'copy.js' | 'pending.js' | 'settings-wide.js' | 'celebration.js';
/** Runs before the page is drawn (the Settings index opens Account on wide screens), so it is not deferred. */
const blockingScripts: ReadonlySet<PageScript> = new Set(['settings-wide.js']);

export type PageOptions = {
  /** Document title and, unless `heading` is false, the page title. */
  title: string;
  body: string;
  status?: number | undefined;
  layout?: Layout | undefined;
  /**
   * Settings pages show the tab bar from the desktop breakpoint up, first and
   * full width, with this tab current. A section's own page (no `back`)
   * shows, below the breakpoint, Back to Settings and its title in
   * place of the tab bar; from the breakpoint up its title is read by
   * assistive technology only. One h1 serves both sizes.
   */
  tab?: SettingsTab | undefined;
  heading?: boolean | undefined;
  /**
   * A confirmation layer over this page (E4, F8). The page beneath is rendered
   * inert, so neither Tab nor assistive technology reaches it; the layer
   * carries the page's h1 and takes the first focus.
   */
  layer?: LayerOptions | undefined;
  /** The text right under the page title (the frames' page-title description). */
  description?: string | undefined;
  /** Markup above the page title, such as the message that explains why the page is shown again. */
  before?: string | undefined;
  back?: { href: string; place?: string | undefined };
  /** MCP consent: the client's registered callback, without its query (CSP form-action). */
  mcpCallback?: string | undefined;
  /** Scripts the page needs; pages where a password is typed or an app is authorized take none. */
  scripts?: PageScript[] | undefined;
  /**
   * The GET page Language, Theme, FAQ and Privacy return to. A page rendered in answer
   * to a POST passes one: the form page to retry from, with its query (such as
   * a signed authorization request), never a password or an email. Without
   * it, a GET page returns to itself and any other page to `/`.
   */
  returnTo?: string | undefined;
};

/**
 * The Content-Security-Policy of a page: own files only, no inline styles or
 * scripts. `kettle`: the page shows the live Kettle, whose script fetches its
 * body from this origin (kettle/README.md › Content-Security-Policy).
 */
export function contentSecurityPolicy(options: { mcpCallback?: string | undefined; scripts?: boolean | undefined; kettle?: boolean | undefined }): string {
  // Chrome applies form-action to the entire submission redirect chain.
  // MCP consent allows only the exact registered callback of the client asking.
  const formAction = `'self'${options.mcpCallback ? ` ${options.mcpCallback}` : ''}`;
  return `default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self';${options.scripts || options.kettle ? " script-src 'self';" : ''}${options.kettle ? " connect-src 'self';" : ''} form-action ${formAction}; frame-ancestors 'none'; base-uri 'none'`;
}

const nextTheme: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
const themeIcon = { system: 'sun-moon', light: 'sun', dark: 'moon' } as const;

export function logo(): string {
  return `<a class="logo" href="/" aria-label="${escape(brand.name)}"><span class="logo-lead" aria-hidden="true">${escape(brand.wordmark.lead)}</span><span class="logo-rest" aria-hidden="true">${escape(brand.wordmark.rest)}</span></a>`;
}

export function languageMenu(locale: Locale, next: string): string {
  const t = common(locale);
  const items = locales.map(code => `<a href="/lang/${code}?${new URLSearchParams({ next })}" lang="${code}" hreflang="${code}"${code === locale ? ' aria-current="true"' : ''}>${escape(localeNames[code])}${code === locale ? icon('check', 'sm') : ''}</a>`).join('');
  return `<details class="language"><summary aria-label="${escape(`${t.language}: ${localeNames[locale]}`)}">${icon('languages', 'sm')}<span>${escape(localeNames[locale])}</span>${icon('chevron-down', 'sm')}</summary><nav class="language-menu" aria-label="${escape(t.language)}">${items}</nav></details>`;
}

export function themeToggle(preferences: Preferences, next: string): string {
  const t = common(preferences.locale);
  const label = { light: t.switchToLight, dark: t.switchToDark, system: t.useSystemTheme }[nextTheme[preferences.theme]];
  return `<form class="theme-toggle" method="post" action="/preferences/theme">${hiddenFields({ theme: nextTheme[preferences.theme], next })}<button type="submit" aria-label="${escape(label)}">${icon(themeIcon[preferences.theme])}</button></form>`;
}

/** The footer's own pages, open to anyone. Both have a Back to the page the reader came from. */
const footerPages: readonly string[] = ['/faq', '/privacy'];

function footer(preferences: Preferences, next: string, footerPageNext: string): string {
  const t = common(preferences.locale);
  const pageLink = (path: string, label: string) => `<a href="${path}?${new URLSearchParams({ next: footerPageNext })}">${escape(label)}</a>`;
  return `<footer class="shell-footer"><nav class="footer-links" aria-label="${escape(brand.name)}">${pageLink('/faq', t.faq)}${pageLink('/privacy', t.privacy)}<a href="mailto:${escape(brand.supportEmail)}">${escape(brand.supportEmail)}</a></nav><p class="footer-disclosure">${escape(t.disclosure)}</p><div class="footer-bottom"><p>${escape(t.copyright(brand.name, new Date().getUTCFullYear()))}</p><div class="footer-preferences">${languageMenu(preferences.locale, next)}${themeToggle(preferences, next)}</div></div></footer>`;
}

/**
 * What a link preview reads in the head. The site's name goes on every page;
 * a portal page declares nothing else, because its address can carry a private token.
 */
export function openGraph(properties: Record<string, string | number> = {}): string {
  return Object.entries({ site_name: brand.name, ...properties }).map(([name, content]) => `<meta${attributes({ property: `og:${name}`, content })}>`).join('');
}

/** The response headers every page shares. */
export const pageHeaders = (policy: string) => ({
  'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
  // Origin-only referrers keep capabilities private without causing browser
  // form POSTs to serialize their Origin as null under no-referrer.
  'referrer-policy': 'strict-origin', 'x-content-type-options': 'nosniff',
  'content-security-policy': policy,
  // The page depends on the language and theme cookies and on Accept-Language.
  vary: 'Cookie, Accept-Language',
});

const administrators = new WeakSet<Request>();

/**
 * Records who reads this request, once the handler has the participant: an
 * administrator's Settings tab bar shows the way into Administration. A page
 * whose handler never calls it shows no way in.
 */
export function readBy(request: Request, reader: { role: string } | null | undefined): void {
  if (reader?.role === 'admin') administrators.add(request);
}

export function page(request: Request, options: PageOptions): Response {
  const preferences = preferencesOf(request);
  const url = new URL(request.url);
  const next = options.returnTo !== undefined ? safeReturnPath(options.returnTo, url.origin) : request.method === 'GET' ? returnPathOf(request) : '/';
  // On the FAQ and Privacy, their links keep the page the reader came from instead of nesting another return path.
  const footerPageNext = footerPages.includes(url.pathname) && request.method === 'GET' ? safeReturnPath(url.searchParams.get('next'), url.origin) : next;
  const layout = options.layout ?? 'access';
  const title = options.title === brand.name ? escape(brand.name) : `${escape(options.title)} · ${escape(brand.name)}`;
  const scripts = (options.scripts ?? []).map(name => `<script src="${escape(assets[name] ?? '')}"${blockingScripts.has(name) ? '' : ' defer'}></script>`).join('');
  const sectionTop = Boolean(options.tab) && !options.back;
  const intro = [
    options.tab ? tabBar(options.tab, preferences.locale, { administration: administrators.has(request) }) : '',
    // The Settings index is `/` (#112); the tab bar replaces this Back on wide screens.
    sectionTop ? backLink('/', preferences.locale, common(preferences.locale).settings, 'back back--narrow') : '',
    options.before ?? '',
    options.back ? backLink(options.back.href, preferences.locale, options.back.place) : '',
    options.heading === false || options.layer ? ''
      : options.description ? pageHead(options.title, options.description, sectionTop ? 'page-title page-title--section' : undefined)
      : pageTitle(options.title, sectionTop ? 'page-title page-title--section' : undefined),
  ].join('');
  const html = `<!doctype html><html lang="${preferences.locale}"${preferences.theme === 'system' ? '' : ` data-theme="${preferences.theme}"`}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${openGraph()}<link rel="stylesheet" href="${escape(assets['portal.css'] ?? '')}">${scripts}</head><body><div class="shell"${options.layer ? ' inert' : ''}><header class="shell-header">${logo()}</header><main class="shell-main shell-main--${layout}">${intro}${options.body}</main>${footer(preferences, next, footerPageNext)}</div>${options.layer ? layer({ ...options.layer, modal: true }) : ''}</body></html>`;
  return new Response(html, {
    status: options.status ?? 200,
    headers: pageHeaders(contentSecurityPolicy({ mcpCallback: options.mcpCallback, scripts: Boolean(options.scripts?.length), kettle: options.scripts?.includes('celebration.js') })),
  });
}

/**
 * Something went wrong: the request was not completed. `area` picks where the
 * reader goes back to; it never blames the reader.
 */
export function somethingWentWrong(request: Request, area: PageArea, status: number): Response {
  const t = common(preferencesOf(request).locale);
  // The public landing has no Settings to go back to.
  const settings = area === 'settings' && !isVisitorsHome(request);
  return page(request, {
    title: settings ? t.settings : t.signIn, status, layout: settings ? 'settings' : 'access', returnTo: settings ? settingsReturnPath(request) : '/sign-in',
    body: message({ tone: 'error', title: t.somethingWentWrong, bodyHtml: `<p>${escape(settings ? t.notCompletedSettings : t.notCompletedAccess)}</p>${link(settings ? t.backToSettings : t.backToSignIn, settings ? '/account' : '/sign-in')}` }),
  });
}

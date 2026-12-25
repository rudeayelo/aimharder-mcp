/**
 * Language and theme preferences: two cookies, set by a link (language) or a
 * form (theme), with no script. The server reads them on every page, so
 * `<html lang>` and `<html data-theme>` are right on the first paint.
 * Language: saved choice, then the browser's Accept-Language, then English.
 * Theme: saved choice, otherwise the system preference (`prefers-color-scheme`).
 */
import { defaultLocale, isLocale, preferredLocale, type Locale } from './i18n.js';

export const themes = ['system', 'light', 'dark'] as const;
export type Theme = (typeof themes)[number];
export type Preferences = { locale: Locale; theme: Theme };

const languageCookie = 'portal_lang';
const themeCookie = 'portal_theme';
const oneYear = 60 * 60 * 24 * 365;

function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return undefined;
}

export function preferencesOf(request: Request): Preferences {
  const saved = cookie(request, languageCookie);
  const theme = cookie(request, themeCookie);
  return {
    locale: isLocale(saved) ? saved : preferredLocale(request.headers.get('accept-language')) ?? defaultLocale,
    theme: theme === 'light' || theme === 'dark' ? theme : 'system',
  };
}

/** Paths a return link may never lead to: endpoints, files and the preference handlers themselves. */
const notPages = /^\/(?:api|portal|assets|lang|preferences|mcp|\.well-known)(?:\/|$)/;

/**
 * The one answer to «where may we send the reader back to?»: a page of this
 * portal on the same origin, as path and query. Anything else (another
 * origin, a protocol-relative or backslash path, an endpoint) becomes `/`.
 */
export function safeReturnPath(value: string | null | undefined, origin: string): string {
  // A backslash path (/\host) is protocol-relative to browsers; refuse it before URL parsing normalizes it.
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  let url: URL;
  try { url = new URL(value, origin); } catch { return '/'; }
  // Dot segments can normalize into a protocol-relative path (/.//host → //host).
  if (url.origin !== origin || url.pathname.startsWith('//') || notPages.test(url.pathname)) return '/';
  return `${url.pathname}${url.search}`;
}

/** The current page as a return path, for the footer's language and theme controls. */
export function returnPathOf(request: Request): string {
  const url = new URL(request.url);
  return safeReturnPath(`${url.pathname}${url.search}`, url.origin);
}

function setCookie(request: Request, name: string, value: string | null): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value ?? ''}; Path=/; Max-Age=${value === null ? 0 : oneYear}; SameSite=Lax; HttpOnly${secure}`;
}

function back(request: Request, next: string | null, cookieHeader: string): Response {
  const location = safeReturnPath(next, new URL(request.url).origin);
  return new Response(null, { status: 303, headers: { location, 'set-cookie': cookieHeader, 'cache-control': 'no-store' } });
}

/**
 * `GET /lang/<locale>?next=<path>` saves the language and returns to the page.
 * `POST /preferences/theme` (fields `theme`, `next`) saves the theme; `system`
 * clears it. A cross-origin theme form gets `rejected()`.
 */
export async function handlePreferences(request: Request, rejected: () => Response): Promise<Response | null> {
  const url = new URL(request.url);
  const language = /^\/lang\/([a-z]{2})$/.exec(url.pathname);
  if (language && request.method === 'GET' && isLocale(language[1]))
    return back(request, url.searchParams.get('next'), setCookie(request, languageCookie, language[1]));
  if (url.pathname === '/preferences/theme' && request.method === 'POST') {
    if (request.headers.get('origin') !== url.origin) return rejected();
    const form = await request.formData().catch(() => new FormData());
    const theme = form.get('theme');
    const next = typeof form.get('next') === 'string' ? String(form.get('next')) : null;
    if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return back(request, next, setCookie(request, themeCookie, null));
    return back(request, next, setCookie(request, themeCookie, theme === 'system' ? null : theme));
  }
  return null;
}

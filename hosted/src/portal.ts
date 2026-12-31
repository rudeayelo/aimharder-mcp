/**
 * Access area: the invitation, sign in and FAQ. `/` is the public landing
 * (`landing.ts`) without a session and the Settings index (`first-setup.ts`)
 * with one.
 *
 * People sign in with their AimHarder account (`aimharder-sign-in.ts`); the
 * invitation, Sign in and the saved password AimHarder rejected are one form
 * with one result. A signed-out visitor is never told whether an account
 * exists: the refusal says the same whether AimHarder rejected the details, was
 * not asked, or accepted them for somebody who may not enter.
 */
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { signInWithAimHarder, type SignInFailure } from './aimharder-sign-in.js';
import { invitationState, participant } from './admission.js';
import { common } from './messages/common.js';
import { brand } from './brand.js';
import { access } from './messages/access.js';
import { escape, hiddenFields } from './ui/html.js';
import { button, faq, form, link, message, pageHead, textField } from './ui/components.js';
import { privacyPage } from './privacy.js';
import { page, somethingWentWrong } from './ui/shell.js';
import { landingPage, repository } from './landing.js';
import { preferencesOf, returnPathOf, safeReturnPath } from './ui/preferences.js';
import { pageArea, sessionCookie } from './pages.js';
import { celebrationCookieHeader } from './celebration-cookie.js';

/** Where a person recovers their AimHarder password. AimHarder's page, not ours. */
const aimharderPasswordReset = 'https://login.aimharder.com/forgot';
type Text = ReturnType<typeof access>;
const text = (request: Request): Text => access(preferencesOf(request).locale);
const redirect = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });
/**
 * An AI app's authorization request after the sign-in just made: that sign-in
 * satisfies `prompt=login`, so the
 * request does not ask for it again (which would return to Sign in forever).
 */
export function signedInJustNow(oauthQuery: string): URLSearchParams {
  const query = new URLSearchParams(oauthQuery);
  const prompt = (query.get('prompt') ?? '').split(' ').filter(value => value && value !== 'login');
  if (prompt.length) query.set('prompt', prompt.join(' '));
  else query.delete('prompt');
  return query;
}

/**
 * Where signing in continues: an AI app's authorization request, resumed only
 * at the maintained authorize endpoint (which checks the registered client and
 * redirect, not the request's signature; the consent page is what protects the
 * person), or a portal page to go back to. Both survive a failed attempt.
 */
export type Continuation = { oauthQuery: string; next: string };
const none: Continuation = { oauthQuery: '', next: '' };
const oauthQueryOf = (query: string | null | undefined) => query && new URLSearchParams(query).has('client_id') ? query : '';
/** A portal page to return to, through the shared rule; `/` is the default and is not carried. */
function nextOf(value: string | null | undefined, origin: string): string {
  const next = safeReturnPath(value, origin);
  return next === '/' ? '' : next;
}
export function signInPath(continuation: Continuation, expired = false): string {
  if (continuation.oauthQuery) return `/sign-in?${continuation.oauthQuery}`;
  if (continuation.next) return `/sign-in?${new URLSearchParams({ next: continuation.next, ...(expired ? { expired: '1' } : {}) })}`;
  return '/sign-in';
}
/** The continuation carried in `oauth_query` and `next` fields or query parameters. */
export function continuationOf(read: (name: string) => string | null, origin: string): Continuation {
  return { oauthQuery: oauthQueryOf(read('oauth_query')), next: nextOf(read('next'), origin) };
}
export function continuationParams(continuation: Continuation): Record<string, string> {
  return { ...(continuation.oauthQuery ? { oauth_query: continuation.oauthQuery } : {}), ...(continuation.next ? { next: continuation.next } : {}) };
}
/** The line with the support address that follows a description, 12 px under it as in the frames. */
function supportLine(lead: string): string {
  return `<p class="page-description">${escape(lead)} <a href="mailto:${escape(brand.supportEmail)}">${escape(brand.supportEmail)}</a></p>`;
}

/**
 * A state page: title, its description, optionally the support line, and at
 * most one way on. Language and Theme return to `returnTo`.
 */
function statePage(request: Request, options: { title: string; description: string; support?: string; actionHtml?: string; status: number; returnTo: string }): Response {
  const head = options.support ? `<div class="stack stack--tight">${pageHead(options.title, options.description)}${supportLine(options.support)}</div>` : '';
  return page(request, {
    title: options.title, status: options.status, returnTo: options.returnTo,
    ...(options.support ? { heading: false } : { description: options.description }),
    body: `${head}${options.actionHtml ?? ''}`,
  });
}

/** A4a: an unused invitation past its seven days. */
function invitationExpiredPage(request: Request, returnTo: string): Response {
  const t = text(request);
  return statePage(request, { title: t.invitationExpired, description: t.invitationExpiredBody, support: t.writeTo, status: 410, returnTo });
}
/** A4b: accepted, withdrawn or unknown; one state, so the page says nothing more about it. */
function invitationUnusablePage(request: Request, returnTo: string): Response {
  const t = text(request);
  return statePage(request, {
    title: t.invitationUnusable, description: t.invitationUnusableBody, support: t.writeTo, status: 410, returnTo,
    actionHtml: button({ label: t.signInAction, href: '/sign-in', block: true }),
  });
}

/** What the form says when nobody was signed in; the email comes back, the password never does. */
function failureMessage(t: Text, failure: SignInFailure, firstTime: boolean): string {
  const [title, body] = {
    refused: [t.refusedTitle, firstTime ? t.refusedFirstTime : t.refusedBody],
    'too-many-attempts': [t.tooManyTitle, t.tooManyBody],
    limited: [t.limitedTitle, t.notChecked],
    'not-responding': [t.notRespondingTitle, t.notChecked],
    'no-gym': [t.noGymTitle, t.noGymBody],
    'not-completed': [t.notCompletedTitle, t.notCompletedBody],
  }[failure] as [string, string];
  return message({ tone: 'error', title, body });
}
/** 401 for our refusal, 429 for our limit; the rest is AimHarder's or this service's trouble. */
const failureStatus: Record<SignInFailure, number> = { refused: 401, 'too-many-attempts': 429, limited: 503, 'not-responding': 503, 'no-gym': 403, 'not-completed': 503 };

type FormOptions = {
  title: string; action: string; description?: string | undefined; before?: string | undefined; email?: string | undefined; status?: number | undefined;
  /** Where Language and Theme return to. */
  returnTo?: string | undefined;
  /** Hidden fields the attempt carries. */
  fields?: Record<string, string>;
  /** «Not now», under the button. */
  later?: string | undefined;
};
/** The one form that signs in. No script: a password is typed here. */
function signInForm(request: Request, options: FormOptions): Response {
  const t = text(request);
  const fields = `${hiddenFields(options.fields ?? {})}${textField({ label: t.aimharderEmail, name: 'email', type: 'email', required: true, autocomplete: 'username', maxlength: 512, value: options.email })}${textField({
    label: t.aimharderPassword, name: 'password', type: 'password', required: true, autocomplete: 'current-password', maxlength: 4096, helper: t.passwordHelper })}`;
  const actions = `${button({ label: options.action, block: true })}${options.later ? button({ label: t.notNow, tone: 'secondary', block: true, href: options.later }) : ''}`;
  return page(request, {
    title: options.title, description: options.description, status: options.status, before: options.before, returnTo: options.returnTo,
    body: `${form('/portal/sign-in', `${fields}${options.later ? `<div class="stack stack--tight">${actions}</div>` : actions}`)}${link(t.resetPassword, aimharderPasswordReset, { external: true })}`,
  });
}

/** The page an invitation link leads to now: the form, or why it cannot be used. */
async function invitationPage(request: Request, env: HostedEnvironment, token: string, attempt?: { email: string; failure: SignInFailure }): Promise<Response> {
  const t = text(request);
  const state = await invitationState(env, token);
  const returnTo = `/accept-invitation?${new URLSearchParams({ token })}`;
  if (state === 'expired') return invitationExpiredPage(request, returnTo);
  if (state === 'unusable') return invitationUnusablePage(request, returnTo);
  return signInForm(request, { title: t.acceptInvitation, description: t.acceptLine, action: t.acceptAction, returnTo, fields: { invitation: token },
    ...(attempt ? { email: attempt.email, status: failureStatus[attempt.failure], before: failureMessage(t, attempt.failure, false) } : {}) });
}

/**
 * `/` while AimHarder rejects the saved password: the same form, with the
 * saved email. Signing in with the new password replaces the saved one;
 * «Not now» leads to Settings, where Account and AI apps still work. After a
 * failed attempt its result takes the warning's place.
 */
export function savedPasswordRejectedPage(request: Request, email: string, failure?: SignInFailure): Response {
  const t = text(request);
  return signInForm(request, { title: t.signIn, action: t.signInAction, email, returnTo: '/', later: '/?later=1', fields: { rejected: '1' },
    ...(failure ? { status: failureStatus[failure], before: failureMessage(t, failure, false) } : { before: message({ tone: 'warning', title: t.savedRejectedTitle, body: t.savedRejectedBody }) }) });
}

async function clientName(env: HostedEnvironment, oauthQuery: string): Promise<string | null> {
  const clientId = new URLSearchParams(oauthQuery).get('client_id');
  if (!clientId) return null;
  const row = await env.AUTH_DB.prepare('SELECT name FROM oauthClient WHERE clientId=?').bind(clientId).first<{ name: string | null }>();
  return row?.name?.trim() || null;
}

/** The name of the page a signed-out reader goes back to (E15). */
function placeName(request: Request, next: string): string {
  const t = common(preferencesOf(request).locale);
  const path = new URL(next, 'http://portal.invalid').pathname;
  if (path === '/connections' || path === '/connect-clients') return t.aiApps;
  if (path === '/account') return t.account;
  if (path.startsWith('/admin/')) return t.administration;
  return t.settings;
}

/** Sign in, also for an AI app, after a session ended and after a failed attempt. */
async function signInPage(request: Request, env: HostedEnvironment, continuation: Continuation, options: { email?: string; failure?: SignInFailure; expired?: boolean } = {}): Promise<Response> {
  const t = text(request);
  const app = continuation.oauthQuery ? await clientName(env, continuation.oauthQuery) : null;
  return signInForm(request, { title: t.signIn, action: t.signInAction, description: app ? t.sentFromApp(app) : undefined, email: options.email, fields: continuationParams(continuation),
    ...(options.failure
      // Language and Theme reopen this form with the same continuation.
      ? { status: failureStatus[options.failure], before: failureMessage(t, options.failure, true), returnTo: signInPath(continuation) }
      : options.expired && continuation.next ? { before: message({ tone: 'info', title: t.signedOutTitle, body: t.signedOutBody(placeName(request, continuation.next)) }) } : {}) });
}

async function faqPage(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response> {
  const t = text(request);
  const url = new URL(request.url);
  const session = await auth.api.getSession({ headers: request.headers });
  const signedIn = Boolean(session && await participant(env, session.user.id));
  return page(request, {
    title: t.commonQuestions, layout: 'settings',
    back: { href: safeReturnPath(url.searchParams.get('next'), url.origin) },
    body: faq([
      { question: t.faqWhatTitle, answer: t.faqWhat },
      { question: t.faqOtherTitle, answer: t.faqOther, linkHtml: link(t.faqOtherLink, repository, { external: true }) },
      { question: t.faqInviteTitle, answer: t.faqInvite, linkHtml: link(brand.supportEmail, `mailto:${brand.supportEmail}`) },
      // AI apps is a signed-in page; signed-out readers get the answer without a dead end.
      { question: t.faqDataTitle, answer: t.faqData, linkHtml: signedIn ? link(t.faqDataLink, '/connections') : undefined },
      { question: t.faqChatsTitle, answer: t.faqChats },
    ]),
  });
}

/**
 * Consent without a session, for the page (GET) and for a decision pressed
 * after the session ended (POST): Sign in with the AI app's request, which
 * leads back to consent.
 */
export function consentSignIn(oauthQuery: string): Response {
  const response = redirect(signInPath({ oauthQuery: oauthQueryOf(oauthQuery), next: '' }));
  response.headers.set('referrer-policy', 'no-referrer');
  return response;
}

/**
 * Signed-in portal pages (and MCP consent) send a reader without a current
 * session, or without a saved AimHarder sign-in, to Sign in, and back to the
 * same page afterwards, instead of answering JSON. When the browser still
 * carried a session that ended, Sign in says the reader was signed out. API
 * routes keep their JSON answers.
 */
export async function signInFirst(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  const consent = url.pathname === '/consent';
  if (!consent && pageArea(request) !== 'settings') return null;
  const session = await auth.api.getSession({ headers: request.headers });
  // Without a session, expired or never there, `/` is the public landing.
  if (!session && url.pathname === '/') return landingPage(request, env);
  const current = session && await participant(env, session.user.id);
  if (current && await env.AUTH_DB.prepare('SELECT 1 FROM portal_aimharder_connection WHERE userId=?').bind(current.userId).first()) return null;
  if (consent) return consentSignIn(url.search.slice(1));
  return redirect(signInPath({ oauthQuery: '', next: nextOf(returnPathOf(request), url.origin) }, !current && sessionCookie.test(request.headers.get('cookie') ?? '')));
}

export async function handlePortal(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/portal/') && request.method === 'POST') {
    if (request.headers.get('origin') !== new URL(env.BASE_URL).origin)
      return somethingWentWrong(request, pageArea(request) ?? 'access', 403);
    const form = await request.formData();
    const field = (key: string) => typeof form.get(key) === 'string' ? String(form.get(key)) : '';
    const withCookies = (response: Response, answer: Response) => {
      for (const cookie of response.headers.getSetCookie()) answer.headers.append('set-cookie', cookie);
      return answer;
    };
    switch (url.pathname) {
      case '/portal/sign-in': {
        const continuation = continuationOf(field, url.origin);
        const invitation = field('invitation');
        const email = field('email').trim();
        const result = await signInWithAimHarder(request, env, auth, { email, password: field('password'), invitation });
        if ('session' in result)
          return withCookies(result.session, redirect(continuation.oauthQuery ? `/api/auth/oauth2/authorize?${signedInJustNow(continuation.oauthQuery)}` : continuation.next || (result.noGym ? '/account' : '/')));
        if (invitation) return invitationPage(request, env, invitation, { email, failure: result.failure });
        // «Not now» leads somewhere only while this browser is signed in.
        const session = field('rejected') === '1' ? await auth.api.getSession({ headers: request.headers }) : null;
        if (session && await participant(env, session.user.id)) return savedPasswordRejectedPage(request, email, result.failure);
        return signInPage(request, env, continuation, { email, failure: result.failure });
      }
      case '/portal/sign-out': {
        const response = await auth.handler(new Request(`${env.BASE_URL}/api/auth/sign-out`, { method: 'POST', body: '{}',
          headers: { 'content-type': 'application/json', origin: new URL(env.BASE_URL).origin, cookie: request.headers.get('cookie') ?? '' } }));
        if (!response.ok) return somethingWentWrong(request, 'access', response.status);
        const leave = withCookies(response, redirect('/sign-in'));
        // A celebration not seen yet is not shown to whoever signs in next on this browser.
        leave.headers.append('set-cookie', celebrationCookieHeader(request, null));
        return leave;
      }
      default:
        return null;
    }
  }
  if (request.method !== 'GET') return null;
  if (url.pathname === '/sign-in') {
    const oauthQuery = oauthQueryOf(url.search.slice(1));
    const continuation = oauthQuery ? { oauthQuery, next: '' } : { ...none, next: nextOf(url.searchParams.get('next'), url.origin) };
    return signInPage(request, env, continuation, { expired: url.searchParams.get('expired') === '1' });
  }
  if (url.pathname === '/faq') return faqPage(request, env, auth);
  if (url.pathname === '/privacy') return privacyPage(request);
  if (url.pathname === '/accept-invitation') return invitationPage(request, env, url.searchParams.get('token') ?? '');
  return null;
}

/**
 * Access area: invitation, sign in, email verification, recovery, Google
 * results, FAQ and the signed-in start page (frames A, B, C, D8 and E15).
 *
 * Every failure is chosen from the code Better Auth or `admission.ts` returns,
 * never from its message, and no code, token or provider text reaches a page.
 * A signed-out visitor is never told whether an account exists: «Verify your
 * email first» is shown only after the right password, «You already have an
 * account» only after Google proved the email, and recovery and verification
 * resend answer every address the same way.
 */
import type { HostedEnvironment } from './auth.js';
import { createAuth, googleConfigured } from './auth.js';
import { canRecover, invitationState, normalizeEmail, participant } from './admission.js';
import { common } from './messages/common.js';
import { brand } from './brand.js';
import { access } from './messages/access.js';
import { administration } from './messages/administration.js';
import { escape, hiddenFields } from './ui/html.js';
import { button, divider, faq, form, googleButton, link, listRow, message, pageHead, textField } from './ui/components.js';
import { page, somethingWentWrong } from './ui/shell.js';
import { preferencesOf, returnPathOf, safeReturnPath } from './ui/preferences.js';
import { pageArea } from './pages.js';

const repository = 'https://github.com/rudeayelo/aimharder-mcp';
type Text = ReturnType<typeof access>;
const text = (request: Request): Text => access(preferencesOf(request).locale);
const redirect = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });
/**
 * An AI app's authorization request after the sign-in just made: that sign-in
 * satisfies `prompt=login`, as the provider's own sign-in hook decides, so the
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
 * person), or a portal page to go back to. Both survive a failed attempt and Google.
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
function continuationFields(continuation: Continuation): string {
  return hiddenFields(continuationParams(continuation));
}
/** The machine-readable code of a maintained auth error answer, or an empty string. */
async function codeOf(response: Response): Promise<string> {
  try {
    const body = await response.clone().json() as { code?: unknown };
    return typeof body?.code === 'string' ? body.code : '';
  } catch { return ''; }
}

/** The line with the support address that follows a description, 12 px under it as in the frames. */
function supportLine(lead: string): string {
  return `<p class="page-description">${escape(lead)} <a href="mailto:${escape(brand.supportEmail)}">${escape(brand.supportEmail)}</a></p>`;
}

/**
 * A state page: title, its description, optionally the support line, and at
 * most one way on. Language and Theme return to `returnTo`.
 */
function statePage(request: Request, options: { title: string; description: string; support?: string; actionHtml?: string; status: number; returnTo: string; google?: boolean }): Response {
  const head = options.support ? `<div class="stack stack--tight">${pageHead(options.title, options.description)}${supportLine(options.support)}</div>` : '';
  return page(request, {
    title: options.title, status: options.status, returnTo: options.returnTo, google: options.google,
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

type AcceptOptions = { passwordError?: boolean; emailUnavailable?: boolean; googleUnavailable?: boolean; status?: number };

/** A2 Accept your invitation, with A4d, A8 and A9 as states of the same form. The email is the invited one, from the server. */
function acceptPage(request: Request, env: HostedEnvironment, token: string, email: string, options: AcceptOptions = {}): Response {
  const t = text(request);
  const google = googleConfigured(env) && !options.googleUnavailable;
  const fields = `${hiddenFields({ invitation: token })}${textField({ label: t.email, name: 'email', type: 'email', value: email, readonly: true, autocomplete: 'username' })}${textField({
    label: t.portalPassword, name: 'password', type: 'password', required: true, minlength: 8, maxlength: 128, autocomplete: 'new-password',
    ...(options.passwordError ? { error: t.passwordTooShort } : { helper: t.newPasswordHelper }),
  })}${button({ label: t.createAccount, block: true })}`;
  const googleForm = google ? `${divider(common(preferencesOf(request).locale).or)}<form method="post" action="/portal/google">${hiddenFields({ invitation: token })}${googleButton(t.continueWithGoogle)}</form>` : '';
  const before = options.emailUnavailable ? message({ tone: 'error', title: t.emailUnavailableTitle, body: t.emailUnavailableBody })
    : options.googleUnavailable ? message({ tone: 'warning', title: t.googleUnavailableTitle, body: t.googleUnavailableBody }) : undefined;
  return page(request, {
    title: t.acceptInvitation, status: options.status ?? 200, google, before,
    returnTo: `/accept-invitation?${new URLSearchParams({ token })}`,
    body: `<div class="stack">${form('/portal/sign-up', fields)}${googleForm}</div>${link(t.alreadyAccepted, '/sign-in')}`,
  });
}

/** The page an invitation link leads to now: the form, or why it cannot be used. */
export async function invitationPage(request: Request, env: HostedEnvironment, token: string, options: AcceptOptions = {}): Promise<Response> {
  const state = await invitationState(env, token);
  const returnTo = `/accept-invitation?${new URLSearchParams({ token })}`;
  if (state.state === 'expired') return invitationExpiredPage(request, returnTo);
  if (state.state === 'unusable') return invitationUnusablePage(request, returnTo);
  return acceptPage(request, env, token, state.email, options);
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
  if (path === '/aimharder') return t.aimharderConnection;
  if (path === '/connections' || path === '/connect-clients') return t.aiApps;
  if (path === '/account') return t.account;
  if (path.startsWith('/admin/')) return t.administration;
  return t.settings;
}

/** C1 Sign in; C3 after a failed attempt; D8 when an AI app sent the reader; E15 when a session ended. */
async function signInPage(request: Request, env: HostedEnvironment, continuation: Continuation, options: { email?: string; failed?: boolean; expired?: boolean } = {}): Promise<Response> {
  const t = text(request);
  const google = googleConfigured(env);
  const app = continuation.oauthQuery ? await clientName(env, continuation.oauthQuery) : null;
  const fields = `${continuationFields(continuation)}${textField({ label: t.email, name: 'email', type: 'email', required: true, autocomplete: 'username', value: options.email })}${textField({ label: t.portalPassword, name: 'password', type: 'password', required: true, autocomplete: 'current-password', helper: t.notAimHarderPassword })}${button({ label: t.signInAction, block: true })}`;
  const googleForm = google ? `${divider(common(preferencesOf(request).locale).or)}<form method="post" action="/portal/google">${continuationFields(continuation)}${googleButton(t.continueWithGoogle)}</form>` : '';
  // Signing in for an AI app or to go back to a page is about one thing; the verification link is for plain sign-in.
  const plain = !continuation.oauthQuery && !continuation.next;
  const before = options.failed ? message({ tone: 'error', title: t.incorrectTitle, body: t.incorrectBody })
    : options.expired && continuation.next ? message({ tone: 'info', title: t.signedOutTitle, body: t.signedOutBody(placeName(request, continuation.next)) }) : undefined;
  return page(request, {
    title: t.signIn, description: app ? t.sentFromApp(app) : undefined, status: options.failed ? 401 : 200, google, before,
    // After a failed attempt, Language and Theme reopen this form with the same continuation.
    returnTo: options.failed ? signInPath(continuation) : undefined,
    body: `<div class="stack">${form('/portal/sign-in', fields)}${googleForm}</div><div class="stack stack--tight">${link(t.forgotPassword, '/recover')}${plain ? link(t.noVerificationEmail, '/resend-verification') : ''}</div>`,
  });
}

/** B4 Send a new verification link, and A9 when email cannot be sent. */
function resendPage(request: Request, options: { emailUnavailable?: boolean } = {}): Response {
  const t = text(request);
  return page(request, {
    title: t.resendTitle, status: options.emailUnavailable ? 503 : 200, returnTo: '/resend-verification',
    before: options.emailUnavailable ? message({ tone: 'error', title: t.emailUnavailableTitle, body: t.emailUnavailableBody }) : undefined,
    body: form('/portal/send-verification', `${textField({ label: t.email, name: 'email', type: 'email', required: true, autocomplete: 'email', helper: t.invitedAddress })}${button({ label: t.sendLink, block: true })}`),
  });
}

/** C5 Reset your portal password, and A9 when email cannot be sent. */
function recoverPage(request: Request, options: { emailUnavailable?: boolean } = {}): Response {
  const t = text(request);
  return page(request, {
    title: t.recoverTitle, description: t.recoverLead, status: options.emailUnavailable ? 503 : 200, returnTo: '/recover',
    before: options.emailUnavailable ? message({ tone: 'error', title: t.emailUnavailableTitle, body: t.emailUnavailableBody }) : undefined,
    body: `${form('/portal/recovery', `${textField({ label: t.email, name: 'email', type: 'email', required: true, autocomplete: 'username' })}${button({ label: t.sendLink, block: true })}`)}`,
  });
}

/** C8 Set a new portal password, and C10b when it is too short. */
function resetPage(request: Request, token: string, options: { tooShort?: boolean } = {}): Response {
  const t = text(request);
  return page(request, {
    title: t.setNewPassword, status: options.tooShort ? 400 : 200, returnTo: `/reset-password?${new URLSearchParams({ token })}`,
    body: form('/portal/reset-password', `${hiddenFields({ token })}${textField({
      label: t.newPortalPassword, name: 'password', type: 'password', required: true, minlength: 8, maxlength: 128, autocomplete: 'new-password',
      ...(options.tooShort ? { error: t.passwordTooShort } : { helper: t.atLeast8 }),
    })}${button({ label: t.updatePassword, block: true })}`),
  });
}

/** C10a: a used, expired or unusable recovery link. */
function resetLinkExpiredPage(request: Request): Response {
  const t = text(request);
  return statePage(request, { title: t.linkExpired, description: t.resetLinkLifetime, status: 410, returnTo: '/recover',
    actionHtml: button({ label: t.sendNewLink, href: '/recover', block: true }) });
}

/** The Google results a page reopens with Language and Theme: A7 and A6a. */
const googleResults = ['existing-account', 'wrong-account'] as const;
/** Better Auth's code for each of them, read only on arrival. */
const resultOfBetterAuthCode: Record<string, (typeof googleResults)[number]> = { account_not_linked: 'existing-account', ADMISSION_REQUIRED: 'wrong-account' };

/** `/google-result`: where Google sends the reader back when sign-in did not complete. */
async function googleResultPage(request: Request, env: HostedEnvironment): Promise<Response> {
  const t = text(request);
  const url = new URL(request.url);
  const error = url.searchParams.get('error') ?? '';
  // Better Auth's code arrives in `error`; the page keeps only the portal's own short value.
  const result = googleResults.find(value => value === url.searchParams.get('result')) ?? resultOfBetterAuthCode[error];
  const continuation = continuationOf(name => url.searchParams.get(name), url.origin);
  const invitation = url.searchParams.get('invitation');
  // Language and Theme reopen the same answer; neither a library code nor a provider's text is carried.
  const kept = new URLSearchParams({ ...(invitation !== null ? { invitation } : {}), ...continuationParams(continuation), ...(result ? { result } : {}) });
  const returnTo = safeReturnPath(`/google-result${kept.size ? `?${kept}` : ''}`, url.origin);
  // A7: Google proved an email that a password account already uses. The page names no email.
  if (result === 'existing-account')
    return statePage(request, { title: t.existingAccountTitle, description: t.existingAccountBody, status: 409, returnTo,
      actionHtml: button({ label: t.signInAction, href: signInPath(continuation), block: true }) });
  if (invitation !== null) {
    const state = await invitationState(env, invitation);
    if (state.state === 'expired') return invitationExpiredPage(request, returnTo);
    if (state.state === 'unusable') return invitationUnusablePage(request, returnTo);
    // A6a: the invitation is still good, so admission was refused for the Google account.
    if (result === 'wrong-account')
      return statePage(request, {
        title: t.wrongGoogleTitle, description: t.wrongGoogleBody, status: 403, returnTo, google: true,
        actionHtml: `<div class="stack"><form method="post" action="/portal/google">${hiddenFields({ invitation })}${googleButton(t.continueWithGoogle)}</form>${link(t.usePasswordInstead, `/accept-invitation?${new URLSearchParams({ token: invitation })}`)}</div>`,
      });
    // The person left Google without choosing an account: back to the same form.
    if (error === 'access_denied') return acceptPage(request, env, invitation, state.email);
    // A8: Google could not finish the sign-in; the password stays available.
    return acceptPage(request, env, invitation, state.email, { googleUnavailable: true, status: 503 });
  }
  // The person left Google without choosing an account: back to the same sign-in.
  if (error === 'access_denied') return redirect(signInPath(continuation));
  // A6b: anything else, including a returning sign-in that admission refused.
  return statePage(request, { title: t.googleFailedTitle, description: t.googleFailedBody, status: 403, returnTo,
    actionHtml: button({ label: t.signInWithEmail, href: signInPath(continuation), block: true }) });
}

/** `/verification-result`: B2 verified, B3a expired link, B3b invitation ended before verifying. */
function verificationResultPage(request: Request): Response {
  const t = text(request);
  const error = new URL(request.url).searchParams.get('error');
  if (error === null)
    return statePage(request, { title: t.emailVerified, description: t.canSignInNow, status: 200, returnTo: '/sign-in',
      actionHtml: button({ label: t.signInAction, href: '/sign-in', block: true }) });
  if (error === 'TOKEN_EXPIRED' || error === 'INVALID_TOKEN')
    return statePage(request, { title: t.linkExpired, description: t.verificationLinkLifetime, status: 410, returnTo: '/resend-verification',
      actionHtml: button({ label: t.sendNewLink, href: '/resend-verification', block: true }) });
  if (error === 'ADMISSION_REQUIRED' || error === 'USER_NOT_FOUND')
    return statePage(request, { title: t.invitationUnusable, description: t.invitationEndedBody, support: t.writeTo, status: 410, returnTo: '/sign-in' });
  return somethingWentWrong(request, 'access', 400);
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

const sessionCookie = /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/;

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
 * session to Sign in, and back to the same page afterwards, instead of
 * answering JSON. When the browser still carried a session, Sign in says the
 * reader was signed out (E15). API routes keep their JSON answers.
 */
export async function signInFirst(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  const consent = url.pathname === '/consent';
  if (!consent && pageArea(request) !== 'settings') return null;
  const session = await auth.api.getSession({ headers: request.headers });
  if (session && await participant(env, session.user.id)) return null;
  if (consent) return consentSignIn(url.search.slice(1));
  return redirect(signInPath({ oauthQuery: '', next: nextOf(returnPathOf(request), url.origin) }, sessionCookie.test(request.headers.get('cookie') ?? '')));
}

export async function handlePortal(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  const t = text(request);
  if (url.pathname.startsWith('/portal/') && request.method === 'POST') {
    if (request.headers.get('origin') !== new URL(env.BASE_URL).origin)
      return somethingWentWrong(request, pageArea(request) ?? 'access', 403);
    const form = await request.formData();
    const field = (key: string) => typeof form.get(key) === 'string' ? String(form.get(key)) : '';
    const headers = new Headers({ 'content-type': 'application/json', origin: new URL(env.BASE_URL).origin });
    if (request.headers.has('cookie')) headers.set('cookie', request.headers.get('cookie')!);
    // The emails these forms send are written in the reader's portal language.
    if (request.headers.has('accept-language')) headers.set('accept-language', request.headers.get('accept-language')!);
    const call = (path: string, body: object) => auth.handler(new Request(`${env.BASE_URL}/api/auth${path}`, { method: 'POST', headers, body: JSON.stringify(body) }));
    const continuation = continuationOf(field, url.origin);
    const withCookies = (response: Response, answer: Response) => {
      for (const cookie of response.headers.getSetCookie()) answer.headers.append('set-cookie', cookie);
      return answer;
    };
    switch (url.pathname) {
      case '/portal/sign-up': {
        const token = field('invitation');
        headers.set('x-portal-invitation', token);
        // The frames ask for no name; Google accounts bring theirs.
        const response = await call('/sign-up/email', { email: field('email'), name: '', password: field('password'), callbackURL: `${env.BASE_URL}/verification-result` });
        if (response.ok) {
          // This request sent a link to a new account, or to one still waiting for
          // verification (A3). Otherwise it sent nothing, so the page says no more
          // than B5, whatever another submission did meanwhile.
          const email = normalizeEmail(field('email'));
          return statePage(request, { title: t.checkEmail, description: auth.signUpLinkSent() ? t.linkSent(email) : t.resendRequested(email), status: 200, returnTo: '/sign-in',
            actionHtml: link(t.sendNewLink, '/resend-verification') });
        }
        const code = await codeOf(response);
        if (code === 'PASSWORD_TOO_SHORT') return invitationPage(request, env, token, { passwordError: true, status: 400 });
        if (code === 'EMAIL_UNAVAILABLE') return invitationPage(request, env, token, { emailUnavailable: true, status: 503 });
        if (code === 'ADMISSION_REQUIRED') {
          // Expired or unusable invitations get their own page; a different
          // email than the invited one fails without saying more, as before.
          const state = await invitationState(env, token);
          if (state.state !== 'valid') return invitationPage(request, env, token);
          return somethingWentWrong(request, 'access', 403);
        }
        return somethingWentWrong(request, 'access', response.status >= 400 ? response.status : 400);
      }
      case '/portal/sign-in': {
        const email = field('email');
        const response = await call('/sign-in/email', { email, password: field('password') });
        if (response.ok)
          return withCookies(response, redirect(continuation.oauthQuery ? `/api/auth/oauth2/authorize?${signedInJustNow(continuation.oauthQuery)}` : continuation.next || '/'));
        const code = await codeOf(response);
        // Only the right password reaches this code (B6), so the email may be named.
        if (code === 'EMAIL_NOT_VERIFIED')
          return statePage(request, { title: t.verifyFirst, description: t.verifyFirstBody(normalizeEmail(email)), status: 403, returnTo: signInPath(continuation),
            actionHtml: `<form method="post" action="/portal/send-verification">${hiddenFields({ email })}${button({ label: t.sendNewLink, block: true })}</form>` });
        // Unknown email, wrong password, no password, a password longer than any
        // the portal accepts, malformed email and refused admission (such as
        // suspension, #150) are one answer (C3).
        if (['INVALID_EMAIL_OR_PASSWORD', 'PASSWORD_TOO_LONG', 'INVALID_EMAIL', 'ADMISSION_REQUIRED'].includes(code))
          return signInPage(request, env, continuation, { email, failed: true });
        return somethingWentWrong(request, 'access', response.status >= 400 ? response.status : 400);
      }
      case '/portal/send-verification': {
        const email = field('email');
        const response = await call('/send-verification-email', { email, callbackURL: `${env.BASE_URL}/verification-result` });
        // Missing mail configuration is the same for every address; anything else gets the generic answer (B5).
        if (await codeOf(response) === 'EMAIL_UNAVAILABLE') return resendPage(request, { emailUnavailable: true });
        return statePage(request, { title: t.checkEmail, description: t.resendRequested(email), status: 200, returnTo: '/resend-verification' });
      }
      case '/portal/recovery': {
        const email = field('email');
        const response = await call('/request-password-reset', { email, redirectTo: `${env.BASE_URL}/reset-password` });
        if (await codeOf(response) === 'EMAIL_UNAVAILABLE') return recoverPage(request, { emailUnavailable: true });
        return statePage(request, { title: t.checkEmail, description: t.recoveryRequested(email), support: t.nothingArrived, status: 200, returnTo: '/recover' });
      }
      case '/portal/reset-password': {
        const token = field('token');
        const response = await call('/reset-password', { token, newPassword: field('password') });
        if (response.ok)
          return statePage(request, { title: t.passwordUpdated, description: t.passwordUpdatedBody, status: 200, returnTo: '/sign-in',
            actionHtml: button({ label: t.signInAction, href: '/sign-in', block: true }) });
        const code = await codeOf(response);
        if (code === 'PASSWORD_TOO_SHORT') return resetPage(request, token, { tooShort: true });
        // A used, expired or unknown link, or an identity that can no longer recover (C10a).
        if (['INVALID_TOKEN', 'USER_NOT_FOUND', 'ADMISSION_REQUIRED'].includes(code)) return resetLinkExpiredPage(request);
        return somethingWentWrong(request, 'access', response.status);
      }
      case '/portal/sign-out': {
        const response = await call('/sign-out', {});
        if (!response.ok) return somethingWentWrong(request, 'access', response.status);
        return withCookies(response, redirect('/sign-in'));
      }
      default:
        return null;
    }
  }
  if (request.method !== 'GET') return null;
  // The verification link opens in a browser: its failures become pages, not JSON.
  if (url.pathname === '/api/auth/verify-email') {
    const response = await auth.handler(request);
    if (response.ok || (response.status >= 300 && response.status < 400)) return response;
    return redirect(`/verification-result?${new URLSearchParams({ error: await codeOf(response) || 'UNKNOWN' })}`);
  }
  if (url.pathname === '/sign-in') {
    const oauthQuery = oauthQueryOf(url.search.slice(1));
    const continuation = oauthQuery ? { oauthQuery, next: '' } : { ...none, next: nextOf(url.searchParams.get('next'), url.origin) };
    return signInPage(request, env, continuation, { expired: url.searchParams.get('expired') === '1' });
  }
  if (url.pathname === '/faq') return faqPage(request, env, auth);
  if (url.pathname === '/recover') return recoverPage(request);
  if (url.pathname === '/resend-verification') return resendPage(request);
  if (url.pathname === '/reset-password') {
    // The recovery email links here directly: a used, expired or unknown link says so on arrival (C10a).
    const token = url.searchParams.get('token');
    if (url.searchParams.has('error') || !token) return resetLinkExpiredPage(request);
    const reset = await (await auth.$context).internalAdapter.findVerificationValue(`reset-password:${token}`);
    // A link that reaches a deleted or no longer recoverable account, such as an email delivered late, is spent too.
    return !reset || new Date(reset.expiresAt) <= new Date() || !await canRecover(env, reset.value) ? resetLinkExpiredPage(request) : resetPage(request, token);
  }
  if (url.pathname === '/verification-result') return verificationResultPage(request);
  if (url.pathname === '/google-result') return googleResultPage(request, env);
  if (url.pathname === '/accept-invitation') return invitationPage(request, env, url.searchParams.get('token') ?? '');
  if (url.pathname === '/') {
    const session = await auth.api.getSession({ headers: request.headers });
    const actor = session && await participant(env, session.user.id);
    // There is no public home: without a session the portal starts at Sign in.
    if (!actor) return redirect('/sign-in');
    const rows = [
      [t.accountAccess, '/account'], [t.aimharderConnection, '/aimharder'], [t.connectedClients, '/connections'], [t.connectClients, '/connect-clients'],
    ].map(([title, href]) => listRow({ title: title!, href: href! })).join('');
    // The way into Administration, for administrators only (r8 H0).
    const admin = administration(preferencesOf(request).locale);
    // The administration index is a mobile page; on desktop Administration opens on Invitations.
    const wayIn = (href: string, width: string) => `<div class="group-body ${width}">${listRow({ title: admin.administration, description: admin.wayIn, href })}</div>`;
    const administrationGroup = actor.role === 'admin' ? wayIn('/admin', 'narrow-only') + wayIn('/admin/invitations', 'wide-only') : '';
    return page(request, {
      title: brand.name,
      body: `<p>${escape(t.signedIn)}</p><div class="rows">${rows}</div>${administrationGroup}<form method="post" action="/portal/sign-out">${button({ label: t.signOut, tone: 'secondary' })}</form>`,
    });
  }
  return null;
}

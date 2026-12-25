/** Access area: sign in, invitation, recovery, verification, FAQ and the signed-in start page. */
import type { HostedEnvironment } from './auth.js';
import { createAuth, googleConfigured } from './auth.js';
import { participant } from './admission.js';
import { common } from './messages/common.js';
import { brand } from './brand.js';
import { access } from './messages/access.js';
import { administration } from './messages/administration.js';
import { escape, hiddenFields } from './ui/html.js';
import { button, divider, faq, form, googleButton, link, listRow, message, textField } from './ui/components.js';
import { page, somethingWentWrong } from './ui/shell.js';
import { preferencesOf, safeReturnPath } from './ui/preferences.js';
import { pageArea } from './pages.js';


const repository = 'https://github.com/rudeayelo/aimharder-mcp';
const text = (request: Request) => access(preferencesOf(request).locale);
/**
 * An AI app's authorization request after the sign-in just made: that sign-in
 * satisfies `prompt=login`, as the provider's own sign-in hook decides, so the
 * request does not ask for it again (which would return to Sign in forever).
 */
function signedInJustNow(oauthQuery: string): URLSearchParams {
  const query = new URLSearchParams(oauthQuery);
  const prompt = (query.get('prompt') ?? '').split(' ').filter(value => value && value !== 'login');
  if (prompt.length) query.set('prompt', prompt.join(' '));
  else query.delete('prompt');
  return query;
}

/** The sign-in page, carrying an AI app's signed authorization request when there is one. */
const signInPath = (oauthQuery: string) => oauthQuery ? `/sign-in?${oauthQuery}` : '/sign-in';

/**
 * A page with a title, a few sentences and at most one way on. Language and
 * Theme return to that way on, or to `returnTo` when there is none.
 */
function notice(request: Request, title: string, paragraphs: string[], action?: { label: string; href: string }, status = 200, tone?: 'error', returnTo = action?.href): Response {
  const prose = paragraphs.map(paragraph => `<p>${escape(paragraph)}</p>`).join('');
  return page(request, {
    title, status, returnTo,
    body: `${tone ? message({ tone, bodyHtml: prose }) : `<div class="prose">${prose}</div>`}${action ? link(action.label, action.href) : ''}`,
  });
}

function signInPage(request: Request, env: HostedEnvironment, options: { oauthQuery: string; googleQuery: string; email?: string; failed?: boolean }): Response {
  const t = text(request);
  const google = googleConfigured(env);
  const fields = `${options.oauthQuery ? hiddenFields({ oauth_query: options.oauthQuery }) : ''}${textField({ label: t.email, name: 'email', type: 'email', required: true, autocomplete: 'username', value: options.email })}${textField({ label: t.portalPassword, name: 'password', type: 'password', required: true, autocomplete: 'current-password', helper: t.notAimHarderPassword })}${button({ label: t.signInAction, block: true })}`;
  const googleForm = google ? `${divider(common(preferencesOf(request).locale).or)}<form method="post" action="/portal/google">${hiddenFields({ oauth_query: options.googleQuery })}${googleButton(t.continueWithGoogle)}</form>` : '';
  return page(request, {
    title: t.signIn, status: options.failed ? 401 : 200, google,
    // After a failed attempt, Language and Theme reopen this form with the same authorization request.
    returnTo: options.failed ? signInPath(options.oauthQuery) : undefined,
    before: options.failed ? message({ tone: 'error', title: t.incorrectTitle, body: t.incorrectBody }) : undefined,
    body: `<div class="stack">${form('/portal/sign-in', fields)}${googleForm}</div><div class="stack stack--tight">${link(t.forgotPassword, '/recover')}${link(t.noVerificationEmail, '/resend-verification')}</div>`,
  });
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
    let path: string;
    let body: object;
    let success: Response;
    const oauthQuery = new URLSearchParams(field('oauth_query')).has('client_id') ? field('oauth_query') : '';
    const signIn = { label: t.signInAction, href: signInPath(oauthQuery) };
    // Where a failed form is tried again, with its own query; Sign in otherwise.
    const formPage = url.pathname === '/portal/sign-up' ? `/accept-invitation?${new URLSearchParams({ token: field('invitation') })}`
      : url.pathname === '/portal/recovery' ? '/recover' : url.pathname === '/portal/send-verification' ? '/resend-verification' : signIn.href;
    switch (url.pathname) {
      case '/portal/sign-up':
        path = '/sign-up/email';
        headers.set('x-portal-invitation', field('invitation'));
        body = { email: field('email'), name: field('name'), password: field('password'), callbackURL: `${env.BASE_URL}/verification-result` };
        success = notice(request, t.checkEmail, [t.verifyBeforeSignIn], signIn);
        break;
      case '/portal/sign-in':
        path = '/sign-in/email'; body = { email: field('email'), password: field('password') };
        success = new Response(null, { status: 303, headers: { location: new URLSearchParams(field('oauth_query')).has('client_id')
          ? `/api/auth/oauth2/authorize?${signedInJustNow(field('oauth_query'))}` : '/' } });
        break;
      case '/portal/recovery':
        path = '/request-password-reset'; body = { email: field('email'), redirectTo: `${env.BASE_URL}/reset-password` };
        success = notice(request, t.recoveryRequested, [t.recoveryRequestedBody], signIn);
        break;
      case '/portal/reset-password':
        path = '/reset-password'; body = { token: field('token'), newPassword: field('password') };
        success = notice(request, t.passwordUpdated, [t.sessionsSignedOut], { label: t.signInWithNewPassword, href: '/sign-in' });
        break;
      case '/portal/send-verification':
        path = '/send-verification-email'; body = { email: field('email'), callbackURL: `${env.BASE_URL}/verification-result` };
        success = notice(request, t.checkEmail, [t.verificationSent], signIn);
        break;
      case '/portal/sign-out':
        path = '/sign-out'; body = {}; success = new Response(null, { status: 303, headers: { location: '/sign-in' } });
        break;
      default:
        return null;
    }
    const response = await auth.handler(new Request(`${env.BASE_URL}/api/auth${path}`, { method: 'POST', headers, body: JSON.stringify(body) }));
    if (!response.ok) {
      // A wrong email or password is the one failure the sign-in form can name exactly.
      if (url.pathname === '/portal/sign-in' && response.status === 401)
        return signInPage(request, env, { oauthQuery, googleQuery: field('oauth_query'), email: field('email'), failed: true });
      return notice(request, t.unableToContinue, [response.status === 503 ? t.emailUnavailable : t.checkDetails], response.status === 503 ? undefined : signIn, response.status, 'error', formPage);
    }
    for (const cookie of response.headers.getSetCookie()) success.headers.append('set-cookie', cookie);
    return success;
  }
  if (request.method !== 'GET') return null;
  if (url.pathname === '/sign-in')
    return signInPage(request, env, { oauthQuery: url.searchParams.has('client_id') ? url.search.slice(1) : '', googleQuery: url.searchParams.toString() });
  if (url.pathname === '/faq') return faqPage(request, env, auth);
  if (url.pathname === '/recover' || url.pathname === '/resend-verification') {
    const recovering = url.pathname === '/recover';
    return page(request, {
      title: recovering ? t.recoverAccess : t.verifyEmail,
      body: `${form(`/portal/${recovering ? 'recovery' : 'send-verification'}`, `${textField({ label: t.email, name: 'email', type: 'email', required: true, autocomplete: 'email' })}${button({ label: t.sendLink, block: true })}`)}${link(t.signInAction, '/sign-in')}`,
    });
  }
  if (url.pathname === '/reset-password') return url.searchParams.has('error') || !url.searchParams.has('token')
    ? notice(request, t.resetPassword, [t.recoveryLinkInvalid], { label: t.requestNewLink, href: '/recover' })
    : page(request, {
      title: t.resetPassword,
      body: form('/portal/reset-password', `${hiddenFields({ token: url.searchParams.get('token')! })}${textField({ label: t.newPortalPassword, name: 'password', type: 'password', required: true, minlength: 8, autocomplete: 'new-password' })}${button({ label: t.updatePassword, block: true })}`),
    });
  if (url.pathname === '/verification-result') return url.searchParams.has('error')
    ? notice(request, t.emailVerification, [t.verificationInvalid], { label: t.requestNewVerification, href: '/resend-verification' })
    : notice(request, t.emailVerification, [t.emailVerified], { label: t.signInAction, href: '/sign-in' });
  if (url.pathname === '/accept-invitation') {
    const invitation = url.searchParams.get('token') ?? '';
    const google = googleConfigured(env);
    return page(request, {
      title: t.acceptInvitation, google,
      body: `${google ? `<div class="stack stack--tight"><form method="post" action="/portal/google">${hiddenFields({ invitation })}${googleButton(t.acceptWithGoogle)}</form><p class="text-small text-secondary">${escape(t.googleSameEmail)}</p></div>${divider(common(preferencesOf(request).locale).or)}` : ''}<p>${escape(t.invitedEmail)}</p>${form('/portal/sign-up', `${hiddenFields({ invitation })}${textField({ label: t.name, name: 'name', required: true, autocomplete: 'name', maxlength: 100 })}${textField({ label: t.email, name: 'email', type: 'email', required: true, autocomplete: 'email' })}${textField({ label: t.portalPassword, name: 'password', type: 'password', minlength: 8, required: true, autocomplete: 'new-password' })}${button({ label: t.createAccount, block: true })}`)}`,
    });
  }
  if (url.pathname === '/') {
    const session = await auth.api.getSession({ headers: request.headers });
    const actor = session && await participant(env, session.user.id);
    // There is no public home: without a session the portal starts at Sign in.
    if (!actor) return new Response(null, { status: 303, headers: { location: '/sign-in', 'cache-control': 'no-store' } });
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

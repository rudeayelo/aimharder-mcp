/**
 * Account (Settings › Account): profile, sign-in methods, changing or adding
 * the portal password, linking and unlinking Google, signing in again for a
 * task that needs a fresh session, and the deletion confirmation. Credentials
 * stay inside maintained auth: every change goes through a Better Auth
 * endpoint (`change-password`, `setPassword`, `link-social`, `unlink-account`).
 */
import { createAuth, googleConfigured, type HostedEnvironment } from './auth.js';
import { participant } from './admission.js';
import { account } from './messages/account.js';
import { escape, hiddenFields } from './ui/html.js';
import { actionRow, button, checkbox, detailRows, form, googleButton, layer, link, message, settingsGroup, textField } from './ui/components.js';
import { page, somethingWentWrong } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

type Text = ReturnType<typeof account>;
type Auth = ReturnType<typeof createAuth>;
type Session = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>;
type Methods = { google: { id: string } | undefined; password: boolean };

/** Linking Google, adding a password and unlinking Google need a session at most this old. */
const freshSessionMs = 5 * 60_000;
const fresh = (session: Session) => Date.now() - new Date(session.session.createdAt).getTime() <= freshSessionMs;

/**
 * Tasks that need a fresh session, and the page each one returns to after
 * signing in again. Coming back shows the task; it never runs it.
 */
const tasks = { 'link-google': '/account', 'unlink-google': '/account/unlink-google', 'add-password': '/account/add-password' } as const;
type Task = keyof typeof tasks;
const isTask = (value: unknown): value is Task => typeof value === 'string' && Object.hasOwn(tasks, value);

const redirect = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });

/** A short page: one message and at most one way on, which Language and Theme also return to. */
function notice(request: Request, title: string, body: string, status: number, action?: { label: string; href: string }, tone: 'error' | 'success' = 'error', returnTo = action?.href): Response {
  return page(request, { title, status, returnTo, body: `${message({ tone, body })}${action ? link(action.label, action.href) : ''}` });
}

async function methodsOf(env: HostedEnvironment, userId: string): Promise<Methods> {
  const rows = (await env.AUTH_DB.prepare('SELECT id,providerId,password IS NOT NULL AS hasPassword FROM account WHERE userId=?').bind(userId)
    .all<{ id: string; providerId: string; hasPassword: number }>()).results;
  const google = rows.find(row => row.providerId === 'google');
  return { google: google && { id: google.id }, password: rows.some(row => row.providerId === 'credential' && row.hasPassword) };
}

async function signedIn(request: Request, env: HostedEnvironment, auth: Auth): Promise<Session | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session && await participant(env, session.user.id) ? session : null;
}

function signInRequired(request: Request, t: Text): Response {
  return page(request, { title: t.signInRequired, status: 401, returnTo: '/sign-in', body: link(t.signIn, '/sign-in') });
}

/**
 * E3, the Account page. `banner` is a message above it (a change that just
 * succeeded or failed); `overlay` is a confirmation layer (E4, F8) that
 * covers it and carries the page's heading.
 */
function accountPage(request: Request, env: HostedEnvironment, session: Session, methods: Methods, options: { banner?: string; overlay?: { title: string; html: string; path: string }; status?: number } = {}): Response {
  const t = account(preferencesOf(request).locale);
  const google = googleConfigured(env);
  const googleRow = methods.google
    ? methods.password
      ? actionRow({ title: t.google, actionHtml: button({ label: t.unlink, tone: 'secondary', compact: true, href: '/account/unlink-google' }) })
      : actionRow({ title: t.google, value: t.onlyMethod })
    : actionRow({ title: t.google, value: t.notLinked, actionHtml: google ? `<form method="post" action="/portal/link-google">${button({ label: t.linkGoogle, tone: 'secondary', compact: true })}</form>` : undefined });
  const passwordRow = actionRow({ title: t.password, actionHtml: methods.password
    ? button({ label: t.changePassword, tone: 'secondary', compact: true, href: '/account/change-password' })
    : button({ label: t.addPortalPassword, tone: 'secondary', compact: true, href: '/account/add-password' }) });
  const body = [
    options.banner ?? '',
    // The tab bar names the page; the heading is for screen readers. A layer brings its own.
    options.overlay ? '' : `<h1 class="visually-hidden">${escape(t.account)}</h1>`,
    settingsGroup({ title: t.profile, id: 'profile', plain: true, content: detailRows([{ label: t.name, value: session.user.name }, { label: t.email, value: session.user.email }]) }),
    settingsGroup({ title: t.signInMethods, id: 'sign-in-methods', description: methods.password ? undefined : t.googleOnlyNote, content: `${googleRow}${passwordRow}` }),
    `<form class="cluster cluster--end" method="post" action="/portal/sign-out">${button({ label: t.signOut, tone: 'secondary', compact: true, leadingIcon: 'log-out' })}</form>`,
    settingsGroup({ title: t.deleteAccount, id: 'delete-account', description: t.deleteAccountBody, plain: true, content: `<div class="cluster cluster--end">${button({ label: t.deleteAccount, tone: 'destructive', compact: true, href: '/account/delete' })}</div>` }),
    options.overlay?.html ?? '',
  ].join('');
  return page(request, {
    title: options.overlay?.title ?? t.account, layout: 'settings', tab: 'account', heading: false, status: options.status, returnTo: options.overlay?.path ?? '/account',
    google: google && !methods.google, body,
  });
}

/** F8: the deletion confirmation over the Account page. Exported for a refused deletion form. */
export async function deletionConfirmation(request: Request, env: HostedEnvironment, session: Session, status = 200): Promise<Response> {
  const t = account(preferencesOf(request).locale);
  return accountPage(request, env, session, await methodsOf(env, session.user.id), { status, overlay: { title: t.deleteTitle, path: '/account/delete', html: layer({
    kind: 'destructive', title: t.deleteTitle, body: t.deleteBody,
    confirm: { label: t.deleteAccount, action: '/portal/account/delete', fieldsHtml: checkbox({ label: t.confirmDeletion, name: 'confirmed', value: 'true', required: true }) },
    cancel: { label: t.cancel, href: '/account' },
  }) } });
}

/**
 * E5: sign in again, offering only a method the person has. Adding a
 * password (Google only) continues with Google; linking or unlinking Google
 * uses the portal password, the method that remains.
 */
function signInAgain(request: Request, env: HostedEnvironment, task: Task, options: { email: string; failed?: boolean; status?: number }): Response {
  const t = account(preferencesOf(request).locale);
  const withGoogle = task === 'add-password';
  const google = googleConfigured(env);
  const body = withGoogle
    ? google
      ? `<form method="post" action="/portal/google">${hiddenFields({ task })}${googleButton(t.continueWithGoogle)}</form>`
      : message({ tone: 'error', title: t.googleUnavailable, body: t.googleUnavailableBody })
    : `<div class="stack">${form('/portal/account/sign-in-again', `${hiddenFields({ task })}${textField({ label: t.emailField, name: 'email', type: 'email', required: true, autocomplete: 'username', value: options.email })}${textField({ label: t.portalPassword, name: 'password', type: 'password', required: true, autocomplete: 'current-password', helper: t.notAimHarderPassword })}${button({ label: t.signIn, block: true })}`)}${link(t.forgotPassword, '/recover')}</div>`;
  return page(request, {
    title: t.signIn, layout: 'settings', tab: 'account', status: options.status ?? 200, returnTo: tasks[task],
    google: withGoogle && google,
    before: options.failed ? message({ tone: 'error', title: t.incorrectTitle, body: t.incorrectBody }) : message({ tone: 'info', title: t.signInAgainTitle, body: t.signInAgainBody }),
    body,
  });
}

type PasswordProblem = 'wrong' | 'short' | 'long' | 'failed';
/** Better Auth's error code for a refused password, as the form names it. */
const passwordProblem = (code: unknown): PasswordProblem =>
  code === 'INVALID_PASSWORD' ? 'wrong' : code === 'PASSWORD_TOO_SHORT' ? 'short' : code === 'PASSWORD_TOO_LONG' ? 'long' : 'failed';

function newPasswordField(t: Text, name: string, problem?: PasswordProblem) {
  const error = problem === 'short' ? t.tooShort : problem === 'long' ? t.tooLong : undefined;
  return textField({ label: t.newPassword, name, type: 'password', required: true, minlength: 8, maxlength: 128, autocomplete: 'new-password', helper: error ? undefined : t.atLeastEight, error });
}

/** E3 › Change password, with its errors. */
function changePasswordPage(request: Request, problem?: PasswordProblem, status = 200): Response {
  const t = account(preferencesOf(request).locale);
  const fields = `${textField({ label: t.currentPassword, name: 'currentPassword', type: 'password', required: true, autocomplete: 'current-password', error: problem === 'wrong' ? t.wrongCurrentPassword : undefined })}${newPasswordField(t, 'newPassword', problem)}<p class="text-small text-secondary">${escape(t.otherSessionsNote)}</p><div class="cluster cluster--end">${button({ label: t.save })}</div>`;
  return page(request, {
    title: t.changePassword, layout: 'settings', tab: 'account', status, returnTo: '/account/change-password', back: { href: '/account', place: t.account },
    body: `${problem === 'failed' ? message({ tone: 'error', title: t.passwordNotChanged, body: t.nothingChanged }) : ''}${form('/portal/account/change-password', fields)}`,
  });
}

/** E6 › Add portal password, with its errors. */
function addPasswordPage(request: Request, problem?: PasswordProblem, status = 200): Response {
  const t = account(preferencesOf(request).locale);
  return page(request, {
    title: t.addPortalPassword, layout: 'settings', tab: 'account', status, returnTo: '/account/add-password', back: { href: '/account', place: t.account },
    body: `${problem === 'failed' ? message({ tone: 'error', title: t.passwordNotAdded, body: t.nothingChanged }) : ''}<p class="text-secondary">${escape(t.addPasswordIntro)}</p>${form('/portal/add-password', `${newPasswordField(t, 'password', problem)}<div class="cluster cluster--end">${button({ label: t.save })}</div>`)}`,
  });
}

const accountForms = new Set(['/portal/google', '/portal/link-google', '/portal/add-password', '/api/portal/password', '/portal/account/change-password', '/portal/account/unlink-google', '/portal/account/sign-in-again']);
const accountPages = new Set(['/google-result', '/account', '/account/change-password', '/account/add-password', '/account/unlink-google', '/account/delete']);

/** Browser account-method management; credentials stay inside maintained auth. */
export async function handleIdentity(request: Request, env: HostedEnvironment, auth: Auth): Promise<Response | null> {
  const url = new URL(request.url);
  const t: Text = account(preferencesOf(request).locale);
  const signIn = { label: t.signIn, href: '/sign-in' };
  const api = url.pathname.startsWith('/api/');
  if (request.method === 'POST' && accountForms.has(url.pathname)) {
    if (request.headers.get('origin') !== new URL(env.BASE_URL).origin) return api ? new Response(null, { status: 403 }) : somethingWentWrong(request, 'settings', 403);
    const headers = new Headers({ origin: new URL(env.BASE_URL).origin, 'content-type': 'application/json' });
    if (request.headers.has('cookie')) headers.set('cookie', request.headers.get('cookie')!);
    const maintained = (path: string, body: object) => auth.handler(new Request(`${env.BASE_URL}/api/auth/${path}`, { method: 'POST', headers, body: JSON.stringify(body) }));
    const withCookies = (response: Response, from: Response) => { for (const cookie of from.headers.getSetCookie()) response.headers.append('set-cookie', cookie); return response; };

    if (url.pathname === '/portal/account/sign-in-again') {
      const fields = await request.formData();
      const task = isTask(fields.get('task')) ? fields.get('task') as Task : 'link-google';
      const email = String(fields.get('email') ?? '');
      const response = await maintained('sign-in/email', { email, password: String(fields.get('password') ?? '') });
      if (response.status === 401) return signInAgain(request, env, task, { email, failed: true, status: 401 });
      if (!response.ok) return somethingWentWrong(request, 'settings', response.status);
      return withCookies(redirect(tasks[task]), response);
    }

    if (url.pathname === '/portal/add-password' || url.pathname === '/api/portal/password') {
      const session = await auth.api.getSession({ headers: request.headers });
      if (!session) return api ? new Response(null, { status: 401 }) : signInRequired(request, t);
      if (!await participant(env, session.user.id)) return api ? new Response(null, { status: 403 }) : signInRequired(request, t);
      if (!fresh(session)) return api ? new Response(null, { status: 403 }) : signInAgain(request, env, 'add-password', { email: session.user.email, status: 403 });
      const methods = await methodsOf(env, session.user.id);
      if (methods.password) return api ? new Response(null, { status: 409 }) : redirect('/account');
      if (!methods.google) return api ? new Response(null, { status: 403 }) : redirect('/account');
      const body = api ? await request.json().catch(() => ({})) as { newPassword?: unknown } : { newPassword: (await request.formData()).get('password') };
      if (typeof body.newPassword !== 'string') return api ? new Response(null, { status: 400 }) : addPasswordPage(request, 'short', 400);
      try {
        // This maintained endpoint is deliberately server-only. The public adapter
        // above supplies same-origin, current admission and fresh Google proof.
        await auth.api.setPassword({ headers: request.headers, body: { newPassword: body.newPassword } });
      } catch (error) {
        if (api) return new Response(null, { status: 400 });
        // A concurrent request may have added the password first.
        if ((await methodsOf(env, session.user.id)).password) return redirect('/account');
        return addPasswordPage(request, passwordProblem((error as { body?: { code?: unknown } }).body?.code), 400);
      }
      return api ? Response.json({ status: true })
        : accountPage(request, env, session, await methodsOf(env, session.user.id), { banner: message({ tone: 'success', title: t.passwordAdded }) });
    }

    if (url.pathname === '/portal/account/change-password' || url.pathname === '/portal/account/unlink-google') {
      const session = await signedIn(request, env, auth);
      if (!session) return signInRequired(request, t);
      const methods = await methodsOf(env, session.user.id);
      if (url.pathname === '/portal/account/change-password') {
        // A Google-only account has no password to change; it adds one instead.
        if (!methods.password) return redirect('/account');
        const fields = await request.formData();
        const response = await maintained('change-password', {
          currentPassword: String(fields.get('currentPassword') ?? ''), newPassword: String(fields.get('newPassword') ?? ''),
          // Other portal sessions end; this browser gets a new session. AI app grants are separate and stay.
          revokeOtherSessions: true,
        });
        if (!response.ok) {
          const problem = passwordProblem((await response.json().catch(() => null) as { code?: unknown } | null)?.code);
          // D1 has no transactions: a storage failure after Better Auth ended the
          // sessions leaves the password as it was and this browser signed out.
          if (problem === 'failed' && !await auth.api.getSession({ headers: request.headers }))
            return page(request, { title: t.passwordNotChanged, status: response.status, returnTo: '/sign-in',
              body: `${message({ tone: 'error', title: t.passwordNotChanged, body: t.signedOutEverywhere })}${link(t.signIn, '/sign-in')}` });
          return changePasswordPage(request, problem, problem === 'failed' ? response.status : 400);
        }
        return withCookies(accountPage(request, env, session, methods, { banner: message({ tone: 'success', title: t.passwordChanged }) }), response);
      }
      if (!methods.google || !methods.password) return redirect('/account');
      if (!fresh(session)) return signInAgain(request, env, 'unlink-google', { email: session.user.email, status: 403 });
      const response = await maintained('unlink-account', { accountId: methods.google.id });
      if (!response.ok) return accountPage(request, env, session, await methodsOf(env, session.user.id), {
        status: response.status, banner: message({ tone: 'error', title: t.googleNotUnlinked, body: t.nothingChanged }),
      });
      return redirect('/account');
    }

    // Google sign-in (an invitation, Sign in, or E5 before adding a password) and linking.
    const linking = url.pathname === '/portal/link-google';
    if (linking) {
      const session = await signedIn(request, env, auth);
      if (session && !fresh(session) && googleConfigured(env)) return signInAgain(request, env, 'link-google', { email: session.user.email, status: 403 });
    }
    if (!googleConfigured(env)) {env.TELEMETRY?.httpOutcome({outcome:'denied',code:'GOOGLE_UNAVAILABLE'});return notice(request, t.googleUnavailable, t.googleUnavailableBody, 503, undefined, 'error', linking ? '/account' : '/sign-in');}
    const fields = await request.formData();
    const continuation = new URLSearchParams(String(fields.get('oauth_query') ?? ''));
    const addingPassword = !linking && fields.get('task') === 'add-password';
    // Resume only the maintained authorization endpoint; it owns signature,
    // registered-client and redirect validation. Never accept a general return URL.
    const callbackURL = addingPassword ? `${env.BASE_URL}${tasks['add-password']}`
      : !linking && continuation.has('client_id') ? `${env.BASE_URL}/api/auth/oauth2/authorize?${continuation}` : `${env.BASE_URL}/account`;
    if (!linking && typeof fields.get('invitation') === 'string') headers.set('x-portal-invitation', String(fields.get('invitation')));
    const response = await maintained(linking ? 'link-social' : 'sign-in/social', { provider: 'google', callbackURL, errorCallbackURL: `${env.BASE_URL}/google-result` });
    if (!response.ok) return notice(request, t.unableToContinue, t.linkGoogleFailed, response.status, signIn, 'error', linking ? '/account' : addingPassword ? tasks['add-password'] : continuation.has('client_id') ? `/sign-in?${continuation}` : '/sign-in');
    const result = await response.json() as { url: string };
    const location = new Response(null, { status: 303, headers: { location: result.url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
    return withCookies(location, response);
  }
  if (request.method !== 'GET' || !accountPages.has(url.pathname)) return null;
  if (url.pathname === '/google-result') return notice(request, t.googleSignInUnavailable, t.googleSignInUnavailableBody, 200, signIn);
  const session = await signedIn(request, env, auth);
  if (!session) return signInRequired(request, t);
  const methods = await methodsOf(env, session.user.id);
  switch (url.pathname) {
    case '/account/change-password':
      return methods.password ? changePasswordPage(request) : redirect('/account');
    case '/account/add-password':
      if (methods.password || !methods.google) return redirect('/account');
      return fresh(session) ? addPasswordPage(request) : signInAgain(request, env, 'add-password', { email: session.user.email });
    case '/account/unlink-google':
      if (!methods.google || !methods.password) return redirect('/account');
      if (!fresh(session)) return signInAgain(request, env, 'unlink-google', { email: session.user.email });
      return accountPage(request, env, session, methods, { overlay: { title: t.unlinkTitle, path: '/account/unlink-google', html: layer({
        kind: 'destructive', title: t.unlinkTitle, body: t.unlinkBody,
        confirm: { label: t.unlinkGoogle, action: '/portal/account/unlink-google' }, cancel: { label: t.cancel, href: '/account' },
      }) } });
    case '/account/delete':
      return deletionConfirmation(request, env, session);
    default:
      return accountPage(request, env, session, methods);
  }
}

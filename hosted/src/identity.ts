/**
 * Account (Settings › Account): profile, sign-in methods, changing or adding
 * the portal password, linking and unlinking Google, signing in again for a
 * task that needs a fresh session, and the deletion confirmation. Credentials
 * stay inside maintained auth: every change goes through a Better Auth
 * endpoint (`change-password`, `setPassword`, `link-social`, `unlink-account`).
 */
import { canUnlinkGoogle, signInMethods, type SignInMethods } from './sign-in-methods.js';
import { createAuth, googleConfigured, type HostedEnvironment } from './auth.js';
import { participant } from './admission.js';
import { account } from './messages/account.js';
import { escape, hiddenFields } from './ui/html.js';
import { actionRow, button, checkbox, detailRows, form, googleButton, link, message, settingsGroup, textField, type LayerOptions } from './ui/components.js';
import { page, readBy, somethingWentWrong } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';
import { continuationOf, continuationParams, invitationPage, signInPath, signedInJustNow } from './portal.js';

type Text = ReturnType<typeof account>;
type Auth = ReturnType<typeof createAuth>;
type Session = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>;
type Methods = SignInMethods;

/** Linking Google, adding a password and unlinking Google need a session at most this old. */
const freshSessionMs = 5 * 60_000;
const fresh = (session: Session) => Date.now() - new Date(session.session.createdAt).getTime() <= freshSessionMs;

/**
 * Tasks that need a fresh session, and the page each one returns to after
 * signing in again. Coming back shows the task; it never runs it.
 */
const tasks = { 'link-google': '/account', 'unlink-google': '/account/unlink-google', 'add-password': '/account/add-password' } as const;
type Task = keyof typeof tasks;
/** The GET page that shows each task's sign-in prompt again, for Language and Theme. */
const prompts: Record<Task, string> = { 'link-google': '/account/link-google', 'unlink-google': '/account/unlink-google', 'add-password': '/account/add-password' };
const isTask = (value: unknown): value is Task => typeof value === 'string' && Object.hasOwn(tasks, value);

const redirect = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });

/** A short page: one message and at most one way on, which Language and Theme also return to. */
function notice(request: Request, title: string, body: string, status: number, action?: { label: string; href: string }, tone: 'error' | 'success' = 'error', returnTo = action?.href): Response {
  return page(request, { title, status, returnTo, body: `${message({ tone, body })}${action ? link(action.label, action.href) : ''}` });
}

const methodsOf = (env: HostedEnvironment, userId: string): Promise<Methods> => signInMethods(env.AUTH_DB, userId);

async function signedIn(request: Request, env: HostedEnvironment, auth: Auth): Promise<Session | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  const reader = session && await participant(env, session.user.id);
  readBy(request, reader);
  return reader ? session : null;
}

function signInRequired(request: Request, t: Text): Response {
  return page(request, { title: t.signInRequired, status: 401, returnTo: '/sign-in', body: link(t.signIn, '/sign-in') });
}

/**
 * E3, the Account page. `banner` is a message above it (a change that just
 * succeeded or failed); `overlay` is a confirmation layer (E4, F8) that
 * covers it, with the GET page that shows it again.
 */
function accountPage(request: Request, env: HostedEnvironment, session: Session, methods: Methods, options: { banner?: string; overlay?: { layer: LayerOptions; path: string }; status?: number } = {}): Response {
  const t = account(preferencesOf(request).locale);
  const google = googleConfigured(env);
  const googleRow = methods.google
    ? canUnlinkGoogle(methods, methods.google.id)
      ? actionRow({ title: t.google, actionHtml: button({ label: t.unlink, tone: 'secondary', compact: true, href: '/account/unlink-google' }) })
      : actionRow({ title: t.google, value: t.onlyMethod })
    : actionRow({ title: t.google, value: t.notLinked, actionHtml: google ? `<form method="post" action="/portal/link-google">${button({ label: t.linkGoogle, tone: 'secondary', compact: true })}</form>` : undefined });
  const passwordRow = actionRow({ title: t.password, actionHtml: {
    usable: button({ label: t.changePassword, tone: 'secondary', compact: true, href: '/account/change-password' }),
    // After a restoration only email recovery can set the password again.
    recovery: button({ label: t.resetPassword, tone: 'secondary', compact: true, href: '/recover' }),
    none: button({ label: t.addPortalPassword, tone: 'secondary', compact: true, href: '/account/add-password' }),
  }[methods.password] });
  const body = [
    options.banner ?? '',
    // Password sign-ups have no name (the invitation form does not ask for one): the row is left out.
    settingsGroup({ title: t.profile, id: 'profile', plain: true, content: detailRows([
      ...(session.user.name.trim() ? [{ label: t.name, value: session.user.name }] : []), { label: t.email, value: session.user.email }]) }),
    settingsGroup({ title: t.signInMethods, id: 'sign-in-methods', description: methods.password === 'none' ? t.googleOnlyNote : undefined, content: `${googleRow}${passwordRow}` }),
    `<form class="cluster cluster--end" method="post" action="/portal/sign-out">${button({ label: t.signOut, tone: 'secondary', compact: true, leadingIcon: 'log-out' })}</form>`,
    settingsGroup({ title: t.deleteAccount, id: 'delete-account', description: t.deleteAccountBody, plain: true, content: `<div class="cluster cluster--end">${button({ label: t.deleteAccount, tone: 'destructive', compact: true, href: '/account/delete' })}</div>` }),
  ].join('');
  return page(request, {
    title: options.overlay?.layer.title ?? t.account, layout: 'settings', tab: 'account', layer: options.overlay?.layer, status: options.status, returnTo: options.overlay?.path ?? '/account',
    google: google && !methods.google, body,
  });
}

/** F8: the deletion confirmation over the Account page. A refused form (`unconfirmed`) shows the error on its checkbox. */
export async function deletionConfirmation(request: Request, env: HostedEnvironment, session: Session, options: { unconfirmed?: boolean } = {}): Promise<Response> {
  const t = account(preferencesOf(request).locale);
  return accountPage(request, env, session, await methodsOf(env, session.user.id), { status: options.unconfirmed ? 400 : 200, overlay: { path: '/account/delete', layer: {
    kind: 'destructive', title: t.deleteTitle, body: t.deleteBody,
    confirm: { label: t.deleteAccount, action: '/portal/account/delete', fieldsHtml: checkbox({ label: t.confirmDeletion, name: 'confirmed', value: 'true', required: true, error: options.unconfirmed ? t.confirmDeletionRequired : undefined }) },
    cancel: { label: t.cancel, href: '/account' },
  } } });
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
      // Only Google can prove this account: no other method to suggest.
      : message({ tone: 'error', title: t.googleUnavailable, body: t.googleUnavailableRetry })
    : `<div class="stack">${form('/portal/account/sign-in-again', `${hiddenFields({ task })}${textField({ label: t.emailField, name: 'email', type: 'email', required: true, autocomplete: 'username', value: options.email })}${textField({ label: t.portalPassword, name: 'password', type: 'password', required: true, autocomplete: 'current-password', helper: t.notAimHarderPassword })}${button({ label: t.signIn, block: true })}`)}${link(t.forgotPassword, '/recover')}</div>`;
  return page(request, {
    title: t.signIn, layout: 'settings', tab: 'account', inside: true, status: options.status ?? 200, returnTo: prompts[task],
    google: withGoogle && google,
    before: options.failed ? message({ tone: 'error', title: t.incorrectTitle, body: t.incorrectBody }) : message({ tone: 'info', title: t.signInAgainTitle, body: t.signInAgainBody }),
    body,
  });
}

type PasswordProblem = 'wrong' | 'short' | 'long' | 'failed';
/** Better Auth's error code for a refused password, as the form names it. */
const passwordProblem = (code: unknown): PasswordProblem =>
  code === 'INVALID_PASSWORD' ? 'wrong' : code === 'PASSWORD_TOO_SHORT' ? 'short' : code === 'PASSWORD_TOO_LONG' ? 'long' : 'failed';

/** Better Auth's password policy, as the forms state it. */
const maxPasswordLength = 128;

function newPasswordField(t: Text, name: string, problem?: PasswordProblem) {
  const error = problem === 'short' ? t.tooShort : problem === 'long' ? t.tooLong : undefined;
  return textField({ label: t.newPassword, name, type: 'password', required: true, minlength: 8, maxlength: maxPasswordLength, autocomplete: 'new-password', helper: error ? undefined : t.atLeastEight, error });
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
const accountPages = new Set(['/google-result', '/account', '/account/change-password', '/account/add-password', '/account/unlink-google', '/account/link-google', '/account/delete']);

/** Browser account-method management; credentials stay inside maintained auth. */
export async function handleIdentity(request: Request, env: HostedEnvironment, auth: Auth): Promise<Response | null> {
  const url = new URL(request.url);
  const t: Text = account(preferencesOf(request).locale);
  const signIn = { label: t.signIn, href: '/sign-in' };
  const api = url.pathname.startsWith('/api/');
  // A Google return whose state is lost, reused or malformed cannot reach the
  // result page it was started with: Better Auth sends it to its own error page
  // with an internal code. It shows «Google sign-in didn't work» (A6b) instead.
  // Only this callback is rewritten; an AI app's authorization errors keep
  // Better Auth's answer.
  if (request.method === 'GET' && url.pathname === '/api/auth/callback/google') {
    const response = await auth.handler(request);
    const target = response.headers.get('location');
    if (!target?.startsWith(`${env.BASE_URL}/api/auth/error`)) return response;
    const code = new URL(target).searchParams.get('error') ?? '';
    const result = new Response(null, { status: 302, headers: { 'cache-control': 'no-store',
      location: `/google-result?${new URLSearchParams({ error: /^[a-z_]{1,64}$/.test(code) ? code : 'state_not_found' })}` } });
    for (const cookie of response.headers.getSetCookie()) result.headers.append('set-cookie', cookie);
    return result;
  }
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
      if (response.status === 401) {
        const reader = await auth.api.getSession({ headers: request.headers });
        readBy(request, reader && await participant(env, reader.user.id));
        return signInAgain(request, env, task, { email, failed: true, status: 401 });
      }
      if (!response.ok) return somethingWentWrong(request, 'settings', response.status);
      // The task continues only for the account that asked for it; another valid
      // login ends in its own Account page.
      const before = await auth.api.getSession({ headers: request.headers });
      const signedInAs = (await response.clone().json().catch(() => null) as { user?: { id?: unknown } } | null)?.user?.id;
      return withCookies(redirect(before && signedInAs === before.user.id ? tasks[task] : '/account'), response);
    }

    if (url.pathname === '/portal/add-password' || url.pathname === '/api/portal/password') {
      const session = await auth.api.getSession({ headers: request.headers });
      if (!session) return api ? new Response(null, { status: 401 }) : signInRequired(request, t);
      const reader = await participant(env, session.user.id);
      if (!reader) return api ? new Response(null, { status: 403 }) : signInRequired(request, t);
      readBy(request, reader);
      if (!fresh(session)) return api ? new Response(null, { status: 403 }) : signInAgain(request, env, 'add-password', { email: session.user.email, status: 403 });
      const methods = await methodsOf(env, session.user.id);
      if (methods.password !== 'none') return api ? new Response(null, { status: 409 }) : redirect('/account');
      if (!methods.google) return api ? new Response(null, { status: 403 }) : redirect('/account');
      // Any JSON value may arrive, `null` included: read the field only from an object.
      const json: unknown = api ? await request.json().catch(() => null) : null;
      const body = api ? { newPassword: json && typeof json === 'object' ? (json as { newPassword?: unknown }).newPassword : undefined } : { newPassword: (await request.formData()).get('password') };
      if (typeof body.newPassword !== 'string') return api ? new Response(null, { status: 400 }) : addPasswordPage(request, 'short', 400);
      try {
        // This maintained endpoint is deliberately server-only. The public adapter
        // above supplies same-origin, current admission and fresh Google proof.
        await auth.api.setPassword({ headers: request.headers, body: { newPassword: body.newPassword } });
      } catch (error) {
        if (api) return new Response(null, { status: 400 });
        // A concurrent request may have added the password first.
        if ((await methodsOf(env, session.user.id)).password !== 'none') return redirect('/account');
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
        if (methods.password !== 'usable') return redirect('/account');
        const fields = await request.formData();
        const currentPassword = String(fields.get('currentPassword') ?? ''), newPassword = String(fields.get('newPassword') ?? '');
        const response = await maintained('change-password', {
          currentPassword, newPassword,
          // Other portal sessions end; this browser gets a new session. AI app grants are separate and stay.
          revokeOtherSessions: true,
        });
        if (!response.ok) {
          let problem = passwordProblem((await response.json().catch(() => null) as { code?: unknown } | null)?.code);
          // Better Auth checks the new password's length first, then the current one's:
          // no password longer than the policy was ever set, so it is not the current one.
          if (problem === 'long' && newPassword.length <= maxPasswordLength && currentPassword.length > maxPasswordLength) problem = 'wrong';
          // D1 has no transactions: Better Auth ends the sessions, writes the new
          // password, then creates this browser's session. A failure that already
          // ended this session may come before or after the write, so the page
          // says only what is known and offers both ways back in.
          if (problem === 'failed' && !await auth.api.getSession({ headers: request.headers }))
            return page(request, { title: t.changeUnconfirmedTitle, status: response.status, returnTo: '/sign-in',
              body: `${message({ tone: 'error', body: t.changeUnconfirmedBody })}<div class="stack stack--tight">${link(t.signIn, '/sign-in')}${link(t.forgotPassword, '/recover')}</div>` });
          return changePasswordPage(request, problem, problem === 'failed' ? response.status : 400);
        }
        return withCookies(accountPage(request, env, session, methods, { banner: message({ tone: 'success', title: t.passwordChanged }) }), response);
      }
      if (!methods.google || !canUnlinkGoogle(methods, methods.google.id)) return redirect('/account');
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
    const fields = await request.formData();
    const invitation = !linking && typeof fields.get('invitation') === 'string' ? String(fields.get('invitation')) : null;
    const addingPassword = !linking && fields.get('task') === 'add-password';
    if (!googleConfigured(env)) {
      env.TELEMETRY?.httpOutcome({outcome:'denied',code:'GOOGLE_UNAVAILABLE'});
      // An invitation whose Google sign-in cannot start shows its form with Google unavailable (A8).
      if (invitation !== null) return invitationPage(request, env, invitation, { googleUnavailable: true, status: 503 });
      return notice(request, t.googleUnavailable, addingPassword ? t.googleUnavailableRetry : t.googleUnavailableBody, 503, undefined, 'error', linking ? '/account' : addingPassword ? tasks['add-password'] : '/sign-in');
    }
    // Where a sign-in continues: an AI app's request or a portal page, checked by the shared rules.
    const continuation = continuationOf(name => typeof fields.get(name) === 'string' ? String(fields.get(name)) : null, url.origin);
    // Resume only the maintained authorization endpoint; it checks the registered
    // client and redirect (not the request's signature), and its consent page is
    // what protects the person. Never accept a general return
    // URL: other sign-ins land on a portal page (`/` unless one is carried).
    // The Google sign-in satisfies `prompt=login`, as a correct password does.
    // Adding a password resumes only for the account that asked: the form checks the account on return.
    const asking = addingPassword ? await auth.api.getSession({ headers: request.headers }) : null;
    const callbackURL = linking ? `${env.BASE_URL}/account`
      : addingPassword ? `${env.BASE_URL}${tasks['add-password']}${asking ? `?${new URLSearchParams({ account: asking.user.id })}` : ''}`
      : continuation.oauthQuery ? `${env.BASE_URL}/api/auth/oauth2/authorize?${signedInJustNow(continuation.oauthQuery)}` : `${env.BASE_URL}${continuation.next || '/'}`;
    // The result page needs the same continuation to offer the way back (A6a, A6b, A7);
    // linking and adding a password keep Account's own answer.
    const resultQuery = new URLSearchParams(linking || addingPassword ? { link: '1' } : invitation !== null ? { invitation } : continuationParams(continuation));
    if (invitation !== null) headers.set('x-portal-invitation', invitation);
    const response = await maintained(linking ? 'link-social' : 'sign-in/social', { provider: 'google', callbackURL,
      errorCallbackURL: `${env.BASE_URL}/google-result${resultQuery.size ? `?${resultQuery}` : ''}` });
    if (!response.ok && invitation !== null) return invitationPage(request, env, invitation, { googleUnavailable: true, status: 503 });
    if (!response.ok) return notice(request, t.unableToContinue, t.linkGoogleFailed, response.status, signIn, 'error', linking ? '/account' : addingPassword ? tasks['add-password'] : signInPath(continuation));
    const result = await response.json() as { url: string };
    const location = new Response(null, { status: 303, headers: { location: result.url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
    return withCookies(location, response);
  }
  if (request.method !== 'GET') return null;
  // A failed link or password addition from Account keeps its own answer; sign-in results are the access area's.
  if (url.pathname === '/google-result')
    return url.searchParams.get('link') === '1' ? notice(request, t.googleSignInUnavailable, t.googleSignInUnavailableBody, 200, { label: t.account, href: '/account' }, 'error') : null;
  if (!accountPages.has(url.pathname)) return null;
  const session = await signedIn(request, env, auth);
  if (!session) return signInRequired(request, t);
  const methods = await methodsOf(env, session.user.id);
  switch (url.pathname) {
    case '/account/change-password':
      return methods.password === 'usable' ? changePasswordPage(request) : redirect('/account');
    case '/account/add-password':
      // Back from Google as another account: that account's own page, never this task.
      if (url.searchParams.has('account') && url.searchParams.get('account') !== session.user.id) return redirect('/account');
      if (methods.password !== 'none' || !methods.google) return redirect('/account');
      return fresh(session) ? addPasswordPage(request) : signInAgain(request, env, 'add-password', { email: session.user.email });
    case '/account/unlink-google':
      if (!methods.google || !canUnlinkGoogle(methods, methods.google.id)) return redirect('/account');
      if (!fresh(session)) return signInAgain(request, env, 'unlink-google', { email: session.user.email });
      return accountPage(request, env, session, methods, { overlay: { path: '/account/unlink-google', layer: {
        kind: 'destructive', title: t.unlinkTitle, body: t.unlinkBody,
        confirm: { label: t.unlinkGoogle, action: '/portal/account/unlink-google' }, cancel: { label: t.cancel, href: '/account' },
      } } });
    case '/account/link-google':
      // The Link Google prompt, kept open across Language and Theme; linking itself is a POST from Account.
      if (methods.google || !googleConfigured(env) || fresh(session)) return redirect('/account');
      return signInAgain(request, env, 'link-google', { email: session.user.email });
    case '/account/delete':
      return deletionConfirmation(request, env, session);
    default:
      return accountPage(request, env, session, methods);
  }
}

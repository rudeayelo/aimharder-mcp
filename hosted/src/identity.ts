import { createAuth, googleConfigured, type HostedEnvironment } from './auth.js';
import { participant } from './admission.js';
import { account } from './messages/account.js';
import { escape } from './ui/html.js';
import { button, checkbox, form, googleButton, link, message, settingsGroup, textField } from './ui/components.js';
import { page } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

type Text = ReturnType<typeof account>;
/** A short page: one message and at most one way on, which Language and Theme also return to. */
function notice(request: Request, title: string, body: string, status: number, action?: { label: string; href: string }, tone: 'error' | 'success' = 'error', returnTo = action?.href): Response {
  return page(request, { title, status, returnTo, body: `${message({ tone, body })}${action ? link(action.label, action.href) : ''}` });
}

/** Browser account-method management; credentials stay inside maintained auth. */
export async function handleIdentity(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  const t: Text = account(preferencesOf(request).locale);
  const signIn = { label: t.signIn, href: '/sign-in' };
  const googleStart = ['/portal/google', '/portal/link-google'].includes(url.pathname);
  const addPassword = ['/portal/add-password', '/api/portal/password'].includes(url.pathname);
  if (request.method === 'POST' && (googleStart || addPassword)) {
    if (request.headers.get('origin') !== new URL(env.BASE_URL).origin) return new Response(null, { status: 403 });
    if (addPassword) {
      const session = await auth.api.getSession({ headers: request.headers });
      if (!session) return new Response(null, { status: 401 });
      if (!await participant(env, session.user.id) || Date.now() - new Date(session.session.createdAt).getTime() > 5 * 60_000)
        return notice(request, t.signInAgain, t.signInAgainBody, 403, signIn);
      const accounts = await env.AUTH_DB.prepare('SELECT providerId FROM account WHERE userId=?').bind(session.user.id).all<{ providerId: string }>();
      if (accounts.results.some(account => account.providerId === 'credential')) return new Response(null, { status: 409 });
      if (!accounts.results.some(account => account.providerId === 'google')) return new Response(null, { status: 403 });
      try {
        const body = url.pathname.startsWith('/api/') ? await request.json() as { newPassword?: unknown }
          : { newPassword: (await request.formData()).get('password') };
        if (typeof body.newPassword !== 'string') return new Response(null, { status: 400 });
        // This maintained endpoint is deliberately server-only. The public adapter
        // above supplies same-origin, current admission and fresh Google proof.
        await auth.api.setPassword({ headers: request.headers, body: { newPassword: body.newPassword } });
        return url.pathname.startsWith('/api/') ? Response.json({ status: true })
          : notice(request, t.passwordAdded, t.passwordAddedBody, 200, { label: t.accountAccess, href: '/account' }, 'success');
      } catch { return notice(request, t.unableToAddPassword, t.unableToAddPasswordBody, 400, undefined, 'error', '/account'); }
    }
    if (!googleConfigured(env)) {env.TELEMETRY?.httpOutcome({outcome:'denied',code:'GOOGLE_UNAVAILABLE'});return notice(request, t.googleUnavailable, t.googleUnavailableBody, 503, undefined, 'error', url.pathname === '/portal/link-google' ? '/account' : '/sign-in');}
    const form = await request.formData();
    const linking = url.pathname === '/portal/link-google';
    const continuation = new URLSearchParams(String(form.get('oauth_query') ?? ''));
    // Resume only the maintained authorization endpoint; it owns signature,
    // registered-client and redirect validation. Never accept a general return URL.
    const callbackURL = !linking && continuation.has('client_id')
      ? `${env.BASE_URL}/api/auth/oauth2/authorize?${continuation}` : `${env.BASE_URL}/account`;
    const headers = new Headers({ origin: new URL(env.BASE_URL).origin, 'content-type': 'application/json' });
    if (request.headers.has('cookie')) headers.set('cookie', request.headers.get('cookie')!);
    if (!linking && typeof form.get('invitation') === 'string') headers.set('x-portal-invitation', String(form.get('invitation')));
    const response = await auth.handler(new Request(`${env.BASE_URL}/api/auth/${linking ? 'link-social' : 'sign-in/social'}`, {
      method: 'POST', headers, body: JSON.stringify({ provider: 'google', callbackURL, errorCallbackURL: `${env.BASE_URL}/google-result` }),
    }));
    if (!response.ok) return notice(request, t.unableToContinue, t.linkGoogleFailed, response.status, signIn, 'error', linking ? '/account' : continuation.has('client_id') ? `/sign-in?${continuation}` : '/sign-in');
    const result = await response.json() as { url: string };
    const redirect = new Response(null, { status: 303, headers: { location: result.url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
    for (const cookie of response.headers.getSetCookie()) redirect.headers.append('set-cookie', cookie);
    return redirect;
  }
  if (request.method !== 'GET') return null;
  if (url.pathname === '/google-result') return notice(request, t.googleSignInUnavailable, t.googleSignInUnavailableBody, 200, signIn);
  if (url.pathname !== '/account') return null;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !await participant(env, session.user.id)) return page(request, { title: t.signInRequired, status: 401, body: link(t.signIn, '/sign-in') });
  const accounts = await env.AUTH_DB.prepare('SELECT providerId FROM account WHERE userId=?').bind(session.user.id).all<{ providerId: string }>();
  const google = accounts.results.some(account => account.providerId === 'google');
  const password = accounts.results.some(account => account.providerId === 'credential');
  const linkGoogle = googleConfigured(env) && !google;
  const googleMethod = google ? `<p>${escape(t.googleLinked)}</p>` : googleConfigured(env)
    ? `<p>${escape(t.linkGoogleHint)}</p><form method="post" action="/portal/link-google">${googleButton(t.linkGoogle)}</form>` : `<p>${escape(t.googleCurrentlyUnavailable)}</p>`;
  const passwordMethod = password ? `<p>${escape(t.passwordConfigured)}</p>${link(t.recoverAccess, '/recover')}`
    : `<p>${escape(t.addPasswordHint)}</p>${form('/portal/add-password', `${textField({ label: t.newPortalPassword, name: 'password', type: 'password', minlength: 8, required: true, autocomplete: 'new-password' })}${button({ label: t.addPassword, tone: 'secondary' })}`)}`;
  const deletion = settingsGroup({ title: t.deleteAccount, id: 'delete-account', content: `<div class="prose"><p>${escape(t.deleteAccountBody)}</p></div>${form('/portal/account/delete', `${checkbox({ label: t.confirmDeletion, name: 'confirmed', value: 'true', required: true })}${button({ label: t.deleteAccount, tone: 'destructive' })}`)}` });
  return page(request, {
    title: t.accountAccess, layout: 'settings', tab: 'account', google: linkGoogle,
    body: `<p>${escape(t.methodsIntro)}</p><div class="stack"><div class="stack stack--tight">${googleMethod}</div><div class="stack stack--tight">${passwordMethod}</div></div>${deletion}${link(t.returnToPortal, '/')}`,
  });
}

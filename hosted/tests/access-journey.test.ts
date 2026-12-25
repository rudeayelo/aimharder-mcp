// The access journey (#107) at the public Worker boundary: invitation, sign in,
// email verification, recovery, Google and the way back to a page, with the
// real Better Auth, D1 and workerd. Only Resend and Google's token endpoint are
// synthetic. Each failure is reached the way a person reaches it.
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Miniflare } from 'miniflare';
import { createEmailVerificationToken } from 'better-auth/api';
import { accessRuntime, authSecret, buildAccessWorker, googleProfiles, invite as issue, lastLink, mail, openBindings, origin, resetLink, seedInvitation, verificationLink } from './access-runtime.js';

const password = 'synthetic-access-password';
let worker: Miniflare;
let admin = '';

beforeAll(async () => {
  await buildAccessWorker();
  worker = await accessRuntime(openBindings);
  admin = cookies(await form('/portal/sign-in', { email: 'participant@example.invalid', password: 'synthetic-portal-password' }));
}, 60_000);
afterAll(async () => { await worker?.dispose(); });

const cookies = (response: { headers: { getSetCookie(): string[] } }) => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
const get = (path: string, cookie = '', on = worker) => on.dispatchFetch(path.startsWith('http') ? path : origin + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const form = (path: string, fields: Record<string, string>, cookie = '', on = worker) => on.dispatchFetch(origin + path, {
  method: 'POST', redirect: 'manual', headers: { origin, 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(fields).toString(),
});
const api = (path: string, body: unknown, cookie = '') => worker.dispatchFetch(origin + path, {
  method: 'POST', redirect: 'manual', headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body),
});
const heading = (html: string) => /<h1 class="page-title">([^<]*)<\/h1>/.exec(html)?.[1];
const location = (response: { headers: { get(name: string): string | null } }) => response.headers.get('location');
const invite = (email: string) => issue(worker, admin, email);
/** The inputs of a page, each as its attributes, in any order. */
function inputs(html: string): Record<string, string>[] {
  return [...html.matchAll(/<input\b([^>]*)>/g)].map(([, attributes]) => Object.fromEntries(
    [...attributes!.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name, value]) => [name!, (value ?? '').replaceAll('&amp;', '&')])));
}
/** The values of the hidden fields called `name`. */
const hidden = (html: string, name: string) => inputs(html).filter(input => input.type === 'hidden' && input.name === name).map(input => input.value);
/** An invited person who accepted with a password and verified the email. */
async function admitted(email: string) {
  const { token } = await invite(email);
  expect((await form('/portal/sign-up', { invitation: token, email, password })).status).toBe(200);
  expect((await get(lastLink(email, verificationLink))).status).toBe(302);
}
/** Google's side of a sign-in started from a portal form: Google proves `email` and returns to the callback. */
async function throughGoogle(fields: Record<string, string>, email: string) {
  const started = await form('/portal/google', fields);
  expect(started.status).toBe(303);
  const authorization = new URL(location(started)!);
  expect(authorization.origin).toBe('https://accounts.google.com');
  const code = crypto.randomUUID();
  googleProfiles.set(code, { email, sub: `google-${email}` });
  return worker.dispatchFetch(`${origin}/api/auth/callback/google?${new URLSearchParams({ code, state: authorization.searchParams.get('state')! })}`,
    { redirect: 'manual', headers: { cookie: cookies(started) } });
}
const session = async (cookie: string) => (await get('/api/auth/get-session', cookie)).json() as Promise<{ user: { id: string } } | null>;

test('an invited person accepts with a password, verifies the email and signs in; the invited email is fixed by the server', async () => {
  const email = 'lucia@example.invalid';
  const { token } = await invite(email);
  const page = await get(`/accept-invitation?token=${token}`);
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(heading(html)).toBe('Accept your invitation');
  // Password managers see the account name and a new password.
  expect(inputs(html).find(input => input.name === 'email')).toMatchObject({ type: 'email', value: email, autocomplete: 'username', readonly: '' });
  expect(html).toMatch(/name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"/);
  expect(html).toContain('At least 8 characters. Not your AimHarder password.');

  const short = await form('/portal/sign-up', { invitation: token, email, password: 'short' });
  expect(short.status).toBe(400);
  const shortHtml = await short.text();
  expect(shortHtml).toContain('Use at least 8 characters.');
  expect(shortHtml).toContain('aria-invalid="true"');
  // Another email than the invited one still fails, and creates nothing.
  const tampered = await form('/portal/sign-up', { invitation: token, email: 'someone-else@example.invalid', password });
  expect(tampered.status).toBe(403);
  expect(await tampered.text()).toContain('Something went wrong');
  expect(mail.some(item => item.to === 'someone-else@example.invalid')).toBe(false);

  const created = await form('/portal/sign-up', { invitation: token, email, password });
  expect(created.status).toBe(200);
  const createdHtml = await created.text();
  expect(heading(createdHtml)).toBe('Check your email');
  expect(createdHtml).toContain(`We sent a link to ${email}. Open it within 1 hour to verify your address.`);
  // Only the right password may say the email is not verified yet (B6).
  expect((await form('/portal/sign-in', { email, password: 'not-the-password' })).status).toBe(401);
  const early = await form('/portal/sign-in', { email, password });
  expect(early.status).toBe(403);
  const earlyHtml = await early.text();
  expect(heading(earlyHtml)).toBe('Verify your email first');
  expect(earlyHtml).toContain(`Open the link we sent to ${email}, or get a new one.`);

  const verification = await get(lastLink(email, verificationLink));
  expect(verification.status).toBe(302);
  const verified = await get(location(verification)!);
  expect(heading(await verified.text())).toBe('Email verified');
  const signedIn = await form('/portal/sign-in', { email, password });
  expect([signedIn.status, location(signedIn)]).toEqual([303, '/']);
  expect((await session(cookies(signedIn)))?.user.id).toBeTruthy();
  // The link has done its job.
  const used = await get(`/accept-invitation?token=${token}`);
  expect(used.status).toBe(410);
  expect(heading(await used.text())).toBe('This invitation can’t be used');
});

test('an invitation that cannot be used says why on arrival; used, withdrawn and unknown are one answer', async () => {
  const expired = await invite('expired@example.invalid');
  // Synthetic clock: the invitation's seven days are over.
  await (await worker.getD1Database('AUTH_DB')).prepare('UPDATE portal_invitation SET expiresAt=? WHERE id=?').bind(Date.now() - 1, expired.id).run();
  const expiredPage = await get(`/accept-invitation?token=${expired.token}`);
  expect(expiredPage.status).toBe(410);
  const expiredHtml = await expiredPage.text();
  expect(heading(expiredHtml)).toBe('This invitation has expired');
  expect(expiredHtml).toContain('Invitations work for 7 days. Ask for a new one.');
  expect(expiredHtml).toContain('href="mailto:support@askharder.com"');
  // The form fails the same way if it was opened before the invitation expired.
  expect(heading(await (await form('/portal/sign-up', { invitation: expired.token, email: 'expired@example.invalid', password })).text())).toBe('This invitation has expired');

  const withdrawn = await invite('withdrawn@example.invalid');
  expect((await api(`/api/portal/invitations/${withdrawn.id}/revoke`, {}, admin)).status).toBe(200);
  const used = await invite('used@example.invalid');
  expect(location(await throughGoogle({ invitation: used.token }, 'used@example.invalid'))).toBe(`${origin}/`);
  const unknown = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const answers = await Promise.all([withdrawn.token, used.token, unknown].map(async token => {
    const response = await get(`/accept-invitation?token=${token}`);
    return { status: response.status, html: (await response.text()).replaceAll(token, 'TOKEN') };
  }));
  expect(answers[0]!.status).toBe(410);
  expect(heading(answers[0]!.html)).toBe('This invitation can’t be used');
  expect(answers[0]!.html).toContain('It was already accepted or withdrawn. If you accepted it, sign in. If not, ask for a new invitation.');
  expect(answers[1]).toEqual(answers[0]);
  expect(answers[2]).toEqual(answers[0]);
  expect(heading(await (await form('/portal/sign-up', { invitation: withdrawn.token, email: 'withdrawn@example.invalid', password })).text())).toBe('This invitation can’t be used');
});

test('sign-in failures never tell whether an account exists: unknown, wrong password, pending, Google-only and suspended look the same', async () => {
  const pending = await invite('pending-sign-in@example.invalid');
  expect((await form('/portal/sign-up', { invitation: pending.token, email: 'pending-sign-in@example.invalid', password })).status).toBe(200);
  const googleOnly = await invite('google-only@example.invalid');
  expect(location(await throughGoogle({ invitation: googleOnly.token }, 'google-only@example.invalid'))).toBe(`${origin}/`);
  await admitted('suspended@example.invalid');
  const participants = await (await get('/api/portal/participants', admin)).json() as { participants: { userId: string; email: string }[] };
  const suspended = participants.participants.find(item => item.email === 'suspended@example.invalid')!;
  expect((await api(`/api/portal/participants/${suspended.userId}/suspend`, {}, admin)).status).toBe(204);

  const mailBefore = mail.length;
  const attempts = [
    { email: 'nobody@example.invalid', password: 'synthetic-wrong-password' },
    { email: 'participant@example.invalid', password: 'synthetic-wrong-password' },
    { email: 'pending-sign-in@example.invalid', password: 'synthetic-wrong-password' },
    { email: 'google-only@example.invalid', password },
    // The right password of a suspended participant: access stays indistinguishable (#150).
    { email: 'suspended@example.invalid', password },
  ];
  const answers = [];
  for (const attempt of attempts) {
    const response = await form('/portal/sign-in', attempt);
    const headers = Object.fromEntries([...response.headers].filter(([name]) => name !== 'date'));
    answers.push({ status: response.status, headers, html: (await response.text()).replaceAll(attempt.email, 'EMAIL') });
  }
  expect(answers[0]!.status).toBe(401);
  expect(answers[0]!.headers['set-cookie']).toBeUndefined();
  expect(answers[0]!.html).toContain('Email or password is incorrect');
  for (const answer of answers.slice(1)) expect(answer).toEqual(answers[0]);
  expect(mail.length).toBe(mailBefore);
});

test('verification links that cannot finish say why, and a new link is answered the same way for every address', async () => {
  const query = (token: string) => new URLSearchParams({ token, callbackURL: `${origin}/verification-result`, delivery: 'synthetic' });
  const expiredToken = await createEmailVerificationToken(authSecret, 'late@example.invalid', undefined, -60);
  for (const token of [expiredToken, 'not-a-verification-token']) {
    const opened = await get(`/api/auth/verify-email?${query(token)}`);
    expect(location(opened)).toMatch(/\/verification-result\?error=(TOKEN_EXPIRED|INVALID_TOKEN)$/);
    const page = await get(location(opened)!);
    expect(page.status).toBe(410);
    const html = await page.text();
    expect(heading(html)).toBe('This link has expired');
    expect(html).toContain('Verification links work for 1 hour.');
    expect(html).toContain('href="/resend-verification"');
  }
  // The invitation was withdrawn after sign-up and before the link was opened (B3b): a page, not JSON.
  const ended = await invite('ended@example.invalid');
  expect((await form('/portal/sign-up', { invitation: ended.token, email: 'ended@example.invalid', password })).status).toBe(200);
  expect((await api(`/api/portal/invitations/${ended.id}/revoke`, {}, admin)).status).toBe(200);
  const refused = await get(lastLink('ended@example.invalid', verificationLink));
  expect([refused.status, location(refused)]).toEqual([303, '/verification-result?error=ADMISSION_REQUIRED']);
  const endedHtml = await (await get(location(refused)!)).text();
  expect(heading(endedHtml)).toBe('This invitation can’t be used');
  expect(endedHtml).toContain('It was withdrawn or expired before you verified your email.');

  const waiting = await invite('waiting@example.invalid');
  expect((await form('/portal/sign-up', { invitation: waiting.token, email: 'waiting@example.invalid', password })).status).toBe(200);
  const answers = [];
  const mailBefore = mail.length;
  for (const email of ['nobody@example.invalid', 'participant@example.invalid', 'ended@example.invalid', 'waiting@example.invalid']) {
    const response = await form('/portal/send-verification', { email });
    answers.push({ status: response.status, html: (await response.text()).replaceAll(email, 'EMAIL') });
    expect((await api('/api/auth/send-verification-email', { email, callbackURL: `${origin}/verification-result` })).status).toBe(200);
  }
  expect(answers[0]!.status).toBe(200);
  expect(answers[0]!.html).toContain('If EMAIL is waiting to be verified, a new link is on its way. It works for 1 hour.');
  for (const answer of answers.slice(1)) expect(answer).toEqual(answers[0]);
  // Only the address that can still be verified got a link, one per request.
  expect(mail.slice(mailBefore).map(item => item.to)).toEqual(['waiting@example.invalid', 'waiting@example.invalid']);
});

test('recovery answers every address the same way, then sets a new password with its own failures', async () => {
  const email = 'recovering@example.invalid';
  await admitted(email);
  const pending = await invite('recovery-pending@example.invalid');
  expect((await form('/portal/sign-up', { invitation: pending.token, email: 'recovery-pending@example.invalid', password })).status).toBe(200);
  const recover = await (await get('/recover')).text();
  expect(heading(recover)).toBe('Reset your portal password');
  expect(recover).toContain('Your AimHarder password doesn’t change.');
  const answers = [];
  for (const address of [email, 'nobody@example.invalid', 'recovery-pending@example.invalid']) {
    const response = await form('/portal/recovery', { email: address });
    answers.push({ status: response.status, html: (await response.text()).replaceAll(address, 'EMAIL') });
  }
  expect(answers[0]!.html).toContain('If an account with a portal password uses EMAIL, we sent a reset link.');
  expect(answers[0]!.html).toContain('Nothing arrived? Write to <a href="mailto:support@askharder.com">');
  for (const answer of answers) expect(answer).toEqual(answers[0]);

  // The email shows the portal's own page with the token.
  const resetUrl = new URL(lastLink(email, resetLink));
  const token = resetUrl.searchParams.get('token')!;
  const resetPage = await (await get(resetUrl.pathname + resetUrl.search)).text();
  expect(heading(resetPage)).toBe('Set a new portal password');
  const short = await form('/portal/reset-password', { token, password: 'short' });
  expect(short.status).toBe(400);
  const shortHtml = await short.text();
  expect(shortHtml).toContain('Use at least 8 characters.');
  expect(shortHtml).toContain(`name="token" value="${token}"`);
  const updated = await form('/portal/reset-password', { token, password: 'synthetic-recovered-password' });
  expect(updated.status).toBe(200);
  const updatedHtml = await updated.text();
  expect(heading(updatedHtml)).toBe('Password updated');
  expect(updatedHtml).toContain('You were signed out on your other devices. Your AI apps stay connected.');
  const reused = await form('/portal/reset-password', { token, password: 'synthetic-third-password' });
  expect(reused.status).toBe(410);
  expect(heading(await reused.text())).toBe('This link has expired');
  expect(heading(await (await get('/reset-password?error=INVALID_TOKEN')).text())).toBe('This link has expired');
  // A used or unknown link says so on arrival.
  const usedLink = await get(resetUrl.pathname + resetUrl.search);
  expect(usedLink.status).toBe(410);
  expect(heading(await usedLink.text())).toBe('This link has expired');
  expect(heading(await (await get('/reset-password?token=synthetic-unknown-token')).text())).toBe('This link has expired');
  expect(location(await form('/portal/sign-in', { email, password: 'synthetic-recovered-password' }))).toBe('/');
});

test('Google lands on Home or the page it was opened for, and each refusal has its own page', async () => {
  const accepted = await invite('google-accept@example.invalid');
  const acceptPage = await (await get(`/accept-invitation?token=${accepted.token}`)).text();
  expect(acceptPage).toContain('Continue with Google');
  const welcome = await throughGoogle({ invitation: accepted.token }, 'google-accept@example.invalid');
  expect(location(welcome)).toBe(`${origin}/`);
  expect((await session(cookies(welcome)))?.user.id).toBeTruthy();
  const back = await throughGoogle({ next: '/aimharder' }, 'google-accept@example.invalid');
  expect(location(back)).toBe(`${origin}/aimharder`);

  // A6a: another Google account than the invited one. The invitation stays usable.
  const wrong = await invite('google-invited@example.invalid');
  const mismatch = await throughGoogle({ invitation: wrong.token }, 'someone-else@example.invalid');
  const mismatchPage = await get(location(mismatch)!);
  expect(mismatchPage.status).toBe(403);
  const mismatchHtml = await mismatchPage.text();
  expect(heading(mismatchHtml)).toBe('Use the Google account you were invited with');
  expect(hidden(mismatchHtml, 'invitation')).toEqual([wrong.token]);
  expect(mismatchHtml).toContain(`href="/accept-invitation?token=${wrong.token}"`);
  expect(mismatchPage.headers.get('content-security-policy')).toContain("form-action 'self' https://accounts.google.com;");
  expect(location(await throughGoogle({ invitation: wrong.token }, 'google-invited@example.invalid'))).toBe(`${origin}/`);

  // A8: Google cannot finish (its token exchange fails); the invitation's password form stays, without Google.
  const failing = await invite('google-failing@example.invalid');
  const failingStart = await form('/portal/google', { invitation: failing.token });
  const unfinished = await worker.dispatchFetch(`${origin}/api/auth/callback/google?${new URLSearchParams({ code: 'synthetic-unknown-code', state: new URL(location(failingStart)!).searchParams.get('state')! })}`,
    { redirect: 'manual', headers: { cookie: cookies(failingStart) } });
  const unavailable = await get(location(unfinished)!);
  expect(unavailable.status).toBe(503);
  const unavailableHtml = await unavailable.text();
  expect(unavailableHtml).toContain('Google sign-in is unavailable right now');
  expect(heading(unavailableHtml)).toBe('Accept your invitation');
  expect(unavailableHtml).not.toContain('action="/portal/google"');
  // Leaving Google without choosing an account goes back to the same form, with Google.
  const cancelled = await get(`/google-result?error=access_denied&invitation=${failing.token}`);
  expect(cancelled.status).toBe(200);
  expect(await cancelled.text()).toContain('action="/portal/google"');

  // The invitation ended while the person was at Google.
  const withdrawn = await invite('google-withdrawn@example.invalid');
  const started = await form('/portal/google', { invitation: withdrawn.token });
  expect((await api(`/api/portal/invitations/${withdrawn.id}/revoke`, {}, admin)).status).toBe(200);
  const code = crypto.randomUUID();
  googleProfiles.set(code, { email: 'google-withdrawn@example.invalid', sub: 'google-withdrawn' });
  const late = await worker.dispatchFetch(`${origin}/api/auth/callback/google?${new URLSearchParams({ code, state: new URL(location(started)!).searchParams.get('state')! })}`,
    { redirect: 'manual', headers: { cookie: cookies(started) } });
  expect(heading(await (await get(location(late)!)).text())).toBe('This invitation can’t be used');

  // A7: Google proved an email that a password account uses; implicit linking stays off.
  const existing = await throughGoogle({}, 'participant@example.invalid');
  expect(location(existing)).toBe(`${origin}/google-result?error=account_not_linked`);
  const existingHtml = await (await get(location(existing)!)).text();
  expect(heading(existingHtml)).toBe('You already have an account');
  expect(existingHtml).toContain('Sign in with your portal password, then link Google in Account.');
  expect(await session(cookies(existing))).toBe(null);

  // A6b: an uninvited Google account, from an AI app's sign-in: the way back keeps its request.
  const fromApp = await throughGoogle({ oauth_query: 'client_id=fixture-client&state=synthetic-state' }, 'stranger@example.invalid');
  const fromAppHtml = await (await get(location(fromApp)!)).text();
  expect(heading(fromAppHtml)).toBe('Google sign-in didn’t work');
  expect(fromAppHtml).toContain('href="/sign-in?client_id=fixture-client&amp;state=synthetic-state"');
  // No provider message or code reaches the page.
  const forged = await (await get('/google-result?error=invalid_code&error_description=synthetic-provider-text')).text();
  expect(heading(forged)).toBe('Google sign-in didn’t work');
  expect(forged).not.toMatch(/synthetic-provider-text|invalid_code/);
  // Leaving Google without choosing an account goes back to the same sign-in.
  const left = await get('/google-result?error=access_denied&oauth_query=client_id%3Dfixture-client%26state%3Dsynthetic-state');
  expect(left.status).toBe(303);
  expect(location(left)).toBe('/sign-in?client_id=fixture-client&state=synthetic-state');
});

test('signed-out pages go to Sign in and come back; only portal pages are accepted as the way back', async () => {
  for (const path of ['/aimharder', '/connections', '/connect-clients', '/account', '/admin/invitations']) {
    const signedOut = await get(path);
    expect([signedOut.status, location(signedOut)], path).toEqual([303, `/sign-in?${new URLSearchParams({ next: path })}`]);
  }
  const fresh = await (await get('/sign-in?next=%2Faimharder')).text();
  expect(fresh).not.toContain('You were signed out');
  expect(hidden(fresh, 'next')).toContain('/aimharder');
  // E15: the browser still carried a session that no longer counts.
  const ended = await get('/aimharder', 'better-auth.session_token=synthetic-ended-session; portal_lang=es');
  expect(location(ended)).toBe('/sign-in?next=%2Faimharder&expired=1');
  const banner = await (await get(location(ended)!, 'portal_lang=es')).text();
  expect(banner).toContain('Se cerró tu sesión');
  expect(banner).toContain('Inicia sesión para volver a Conexión con AimHarder.');
  expect(banner).not.toContain('/resend-verification');
  const returned = await form('/portal/sign-in', { email: 'participant@example.invalid', password: 'synthetic-portal-password', next: '/aimharder' });
  expect([returned.status, location(returned)]).toEqual([303, '/aimharder']);
  // A failed attempt keeps the way back, and so does Google.
  const failed = await (await form('/portal/sign-in', { email: 'participant@example.invalid', password: 'synthetic-wrong-password', next: '/aimharder' })).text();
  // The password form and the Google form; the footer's Theme form carries its own.
  expect(hidden(failed.split('<footer')[0]!, 'next')).toEqual(['/aimharder', '/aimharder']);

  for (const next of ['https://attacker.example/', '//attacker.example/x', '/\\attacker.example', '/%2F%2Fattacker.example', '/%2e%2e//attacker.example',
    '/sign-in/..//attacker.example', '/api/auth/sign-out', '/portal/sign-out', '/mcp', 'javascript:alert(1)']) {
    const page = await (await get(`/sign-in?${new URLSearchParams({ next })}`)).text();
    // The page keeps no way back: neither the form nor Google carries it.
    expect(page.split('<footer')[0], next).not.toContain('name="next"');
    const signedIn = await form('/portal/sign-in', { email: 'participant@example.invalid', password: 'synthetic-portal-password', next });
    expect(location(signedIn), next).toBe('/');
    const google = await form('/portal/google', { next });
    expect(JSON.stringify([...google.headers]), next).not.toContain('attacker');
  }
  // API routes keep their JSON answers.
  const apiAnswer = await get('/api/portal/connections');
  expect([apiAnswer.status, apiAnswer.headers.get('content-type')]).toEqual([401, 'application/json']);
  // MCP consent goes to Sign in with the AI app's request (D8), which names the app.
  const consent = await get('/consent?client_id=fixture-client&state=synthetic-state');
  expect(location(consent)).toBe('/sign-in?client_id=fixture-client&state=synthetic-state');
  const fromApp = await (await get(location(consent)!)).text();
  expect(fromApp).toContain('Synthetic MCP harness sent you here to connect.');
  expect(hidden(fromApp, 'oauth_query')).toContain('client_id=fixture-client&state=synthetic-state');
  expect(fromApp).not.toContain('/resend-verification');
});

test('without an email sender or Google, the invitation, resend and recovery forms say so and send nothing', async () => {
  const closed = await accessRuntime({});
  try {
    const token = 'synthetic-closed-invitation';
    await seedInvitation(closed, token, 'closed@example.invalid');
    const accept = await get(`/accept-invitation?token=${token}`, '', closed);
    expect(accept.status).toBe(200);
    expect(await accept.text()).not.toContain('/portal/google');
    const google = await form('/portal/google', { invitation: token }, '', closed);
    expect(google.status).toBe(503);
    const googleHtml = await google.text();
    expect(googleHtml).toContain('Google sign-in is unavailable right now');
    expect(googleHtml).toContain('Create your account with a password, or try Google later.');
    expect(googleHtml).not.toContain('/portal/google');
    const mailBefore = mail.length;
    for (const [path, fields, title] of [
      ['/portal/sign-up', { invitation: token, email: 'closed@example.invalid', password }, 'Accept your invitation'],
      ['/portal/send-verification', { email: 'closed@example.invalid' }, 'Send a new verification link'],
      ['/portal/recovery', { email: 'closed@example.invalid' }, 'Reset your portal password'],
    ] as const) {
      const response = await form(path, fields, '', closed);
      expect(response.status, path).toBe(503);
      const html = await response.text();
      expect(heading(html), path).toBe(title);
      expect(html, path).toContain('We can’t send email right now');
      expect(html, path).toContain('Nothing was sent. Try again in a few minutes.');
    }
    expect(mail.length).toBe(mailBefore);
  } finally { await closed.dispose(); }
}, 60_000);

// Administration through the public Worker boundary: the way in, invitations,
// participants and permissions as an administrator sees them in the browser
// (forms and pages), with real auth, D1 and the production router. Only the
// mail provider is synthetic.
import { brand } from '../src/brand.js';
import { initializeTestRecovery } from './recovery-fixture.js';
import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildWorker } from '../build.mjs';

const origin = 'http://localhost:8787';
const password = 'synthetic-password-strong';
const sent: { to: string; subject: string; text: string }[] = [];
let mailFails = false;
/** Runs while the provider handles an email; its response, if any, is the provider's answer. */
let duringMail: (() => Promise<Response | undefined>) | undefined;
/** Runs at the fixture's body barrier: after the router's role check, before it reads the form. */
let atBarrier: (() => Promise<void>) | undefined;
let worker: Miniflare;
let database: D1Database;
let owner = '';
/** A participant and a second administrator, joined through the forms before every test. */
let member = '';
let second = '';

const options = (bindings: Record<string, string>) => convertV4MiniflareOptions({
  modules: true, scriptPath: 'dist/administration-worker.js', compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
  bindings: { RECOVERY_AUTHORITY_ID: 'synthetic-authority', AUTH_SECRET: 'synthetic-administration-secret-at-least-32-characters', BASE_URL: origin, ...bindings },
  outboundService: async request => {
    if (request.url === 'https://barrier.invalid/') { await atBarrier?.(); return new Response(null, { status: 204 }); }
    if (request.url !== 'https://api.resend.com/emails') throw new Error('Unexpected external request');
    const body = await request.json() as { to: string[]; subject: string; text: string };
    const answer = await duringMail?.();
    if (answer) return answer;
    if (mailFails) return new Response('synthetic-provider-error', { status: 503 });
    sent.push({ ...body, to: body.to[0]! });
    return Response.json({ id: 'synthetic-message' });
  },
});
async function migrate(target: Miniflare) {
  const db = await target.getD1Database('AUTH_DB');
  for (const name of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await db.exec((await readFile(`migrations/${name}`, 'utf8')).replaceAll('\n', ' '));
  return db;
}
const cookiesOf = (response: { headers: { getSetCookie(): string[] } }) => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
const get = (path: string, cookie = '', extra: Record<string, string> = {}) => worker.dispatchFetch(origin + path, { redirect: 'manual', headers: { cookie, ...extra } });
/** A browser form post: urlencoded fields, possibly repeated, from this origin. `barrier` runs after the role check, before the form is read. */
function form(path: string, fields: [string, string][] | Record<string, string>, cookie = '', barrier?: () => Promise<void>) {
  atBarrier = barrier;
  return worker.dispatchFetch(origin + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams(fields).toString(),
    headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded', ...(barrier ? { 'x-test-body-barrier': '1' } : {}) } });
}
/** The page Language and Theme return to, from the footer's language link. */
const returnPath = (html: string) => decodeURIComponent(/href="\/lang\/\w+\?next=([^"]*)"/.exec(html)![1]!);
const json = (path: string, body: unknown, cookie: string) => worker.dispatchFetch(origin + path, { method: 'POST', redirect: 'manual', body: JSON.stringify(body),
  headers: { origin, cookie, 'content-type': 'application/json' } });
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

/** Invites an address through the administration form, accepts it, verifies it and signs in. */
async function join(email: string, name: string): Promise<string> {
  expect((await form('/portal/invitations', { email }, owner)).status).toBe(201);
  const token = new URL(sent.findLast(message => message.to === email)!.text.match(/http\S+/)![0]!).searchParams.get('token')!;
  const signup = await worker.dispatchFetch(origin + '/api/auth/sign-up/email', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-portal-invitation': token },
    body: JSON.stringify({ email, password, name, callbackURL: origin + '/verification-result' }) });
  expect(signup.status).toBe(200);
  expect((await worker.dispatchFetch(sent.findLast(message => message.to === email && message.subject.startsWith('Verify'))!.text.match(/http\S+/)![0]!, { redirect: 'manual' })).status).toBe(302);
  return signIn(email);
}
async function signIn(email: string) {
  const response = await json('/api/auth/sign-in/email', { email, password }, '');
  expect(response.status).toBe(200);
  return cookiesOf(response);
}
const userId = async (email: string) => (await database.prepare('SELECT id FROM user WHERE email=?').bind(email).first<{ id: string }>())!.id;
const invitationId = async (email: string) => (await database.prepare('SELECT id FROM portal_invitation WHERE email=? ORDER BY createdAt DESC').bind(email).first<{ id: string }>())!.id;
/** The rows of a group on an administration page, as text. */
function group(html: string, title: string): string[] {
  const section = new RegExp(`<h2 class="group-header"[^>]*>${title}</h2>.*?<div class="group-body">(.*?)</div></section>`).exec(html);
  return section ? [...section[1]!.matchAll(/<div class="action-row[^"]*">(.*?)<\/div>(?=<div class="action-row[^"]*">|$)/g)].map(row => text(row[1]!).trim()) : [];
}
const policy = async () => (await database.prepare('SELECT role,publication,deletion FROM portal_activity_policy ORDER BY role').all()).results;

beforeAll(async () => {
  await buildWorker('tests/portal-fixture-worker.ts', 'dist/administration-worker.js');
  worker = new Miniflare(options({ MAIL_FROM: 'noreply@example.invalid', RESEND_API_KEY: 'synthetic-resend-key' }));
  await worker.ready; await initializeTestRecovery(worker);
  database = await migrate(worker);
  await get('/__fixture');
  const signup = await worker.dispatchFetch(origin + '/api/auth/sign-up/email', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-portal-invitation': 'synthetic-owner-invitation' },
    body: JSON.stringify({ email: 'owner@example.invalid', password, name: 'Marta Ruiz', callbackURL: origin + '/verification-result' }) });
  expect(signup.status).toBe(200);
  expect((await worker.dispatchFetch(sent.findLast(message => message.to === 'owner@example.invalid')!.text.match(/http\S+/)![0]!, { redirect: 'manual' })).status).toBe(302);
  owner = await signIn('owner@example.invalid');
  member = await join('member@example.invalid', 'Lucía Moreno');
  second = await join('second-admin@example.invalid', 'Javier Ortega');
  await database.prepare("UPDATE portal_participant SET role='admin' WHERE userId=?").bind(await userId('second-admin@example.invalid')).run();
}, 60_000);
afterAll(async () => { await worker?.dispose(); });

test('only administrators see the way in, and every administration page and form checks the role again', async () => {
  // Settings index (mobile) and the Settings tab bar (desktop).
  const home = await (await get('/', owner)).text();
  expect(home).toContain('<a class="list-row" href="/admin"><span class="row-text"><span class="row-title">Administration</span><span class="row-description">Invitations, participants and permissions</span>');
  expect(await (await get('/connections', owner)).text()).toContain('<a class="tabs-area" href="/admin/invitations">Administration</a>');
  expect(await (await get('/account', owner)).text()).toContain('<a class="tabs-area" href="/admin/invitations">Administration</a>');
  expect(await (await get('/account/change-password', owner)).text()).toContain('<a class="tabs-area" href="/admin/invitations">Administration</a>');
  for (const path of ['/', '/connections', '/account']) expect(await (await get(path, member)).text(), path).not.toContain('/admin');

  const index = await (await get('/admin', owner)).text();
  expect(index).toMatch(/href="\/admin\/invitations".*href="\/admin\/participants".*href="\/admin\/permissions"/);
  const spanish = text(await (await get('/admin', owner, { cookie: `${owner}; portal_lang=es` })).text());
  expect(spanish).toContain('Administración Invitaciones Participantes Permisos');

  const target = await userId('member@example.invalid');
  const pages = ['/admin', '/admin/invitations', '/admin/participants', '/admin/permissions', `/admin/invitations?revoke=${await invitationId('member@example.invalid')}`, `/admin/participants?suspend=${target}`];
  for (const path of pages) {
    const denied = await get(path, member);
    expect(denied.status, path).toBe(403);
    expect(text(await denied.text()), path).toContain('Administration Only administrators can open this page.');
    const signedOut = await get(path);
    // A signed-out reader goes to Sign in and comes back to the same page (#107).
    expect([signedOut.status, signedOut.headers.get('location')], path).toEqual([303, `/sign-in?${new URLSearchParams({ next: path })}`]);
  }
  const forms: [string, Record<string, string>][] = [['/portal/invitations', { email: 'sneaky@example.invalid' }], [`/portal/invitations/${await invitationId('member@example.invalid')}/revoke`, {}],
    [`/portal/participants/${await userId('owner@example.invalid')}/suspend`, {}], ['/portal/permissions', { switches: 'user-publication user-deletion admin-publication admin-deletion', 'user-publication': 'on' }]];
  for (const [path, fields] of forms) expect((await form(path, fields, member)).status, path).toBe(403);
  expect(sent.some(message => message.to === 'sneaky@example.invalid')).toBe(false);
  expect((await database.prepare("SELECT status FROM portal_participant p JOIN user u ON u.id=p.userId WHERE u.email='owner@example.invalid'").first())?.status).toBe('active');
  expect((await policy()).find(row => row.role === 'user')).toMatchObject({ publication: 0 });
  // A form sent from another site is refused even with the administrator's cookie.
  for (const [path, fields] of forms) {
    const crossSite = await worker.dispatchFetch(origin + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams(fields).toString(),
      headers: { origin: 'https://attacker.example', cookie: owner, 'content-type': 'application/x-www-form-urlencoded' } });
    expect(crossSite.status, path).toBe(403);
  }
  expect(sent.some(message => message.to === 'sneaky@example.invalid')).toBe(false);
  expect((await policy()).find(row => row.role === 'user')).toMatchObject({ publication: 0 });
  // The JSON API keeps its own answers.
  expect((await json('/api/portal/invitations', { email: 'sneaky@example.invalid' }, member)).status).toBe(403);
  expect(await (await get('/api/portal/participants', member)).json()).toEqual({ message: 'Administrator access required.' });
});

test('invitations: send, the outcome of every server answer, revoke after confirming, and «can\'t be revoked» when another administrator got there first', async () => {
  const sentPage = await form('/portal/invitations', { email: 'David.Romero@example.invalid' }, owner);
  expect(sentPage.status).toBe(201);
  const sentHtml = await sentPage.text();
  expect(text(sentHtml)).toContain('Invitation sent We sent it to david.romero@example.invalid. It expires in 7 days.');
  expect(sentHtml).toContain('<input class="field-input" id="field-email" name="email" type="email"');
  expect(sentHtml).not.toContain('value="David.Romero@example.invalid"');
  const expires = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Madrid' }).format(Date.now() + 7 * 86_400_000).replace('Sept', 'Sep');
  expect(group(sentHtml, 'Pending')[0]).toBe(`david.romero@example.invalid Expires on ${expires} Revoke`);

  const invalid = await form('/portal/invitations', { email: 'david.romero.example.invalid' }, owner);
  expect(invalid.status).toBe(400);
  const invalidHtml = await invalid.text();
  expect(invalidHtml).toMatch(/<input[^>]*value="david\.romero\.example\.invalid"[^>]*aria-invalid="true"/);
  expect(text(invalidHtml)).toContain('Enter a valid email address.');

  const already = await form('/portal/invitations', { email: 'member@example.invalid' }, owner);
  expect(already.status).toBe(409);
  expect(text(await already.text())).toContain('This participant has already joined.');

  mailFails = true;
  let undelivered: Awaited<ReturnType<typeof form>>;
  try { undelivered = await form('/portal/invitations', { email: 'undelivered@example.invalid' }, owner); } finally { mailFails = false; }
  expect(undelivered.status).toBe(503);
  const undeliveredHtml = await undelivered.text();
  expect(text(undeliveredHtml)).toContain("The invitation wasn't delivered The email to undelivered@example.invalid didn't go out, so the invitation was revoked. Try again in a few minutes.");
  expect(undeliveredHtml).toContain('value="undelivered@example.invalid"');
  expect(group(undeliveredHtml, 'Past')[0]).toBe('undelivered@example.invalid Revoked');

  // Revoke asks first; the confirmation is its own page over the list.
  const id = await invitationId('david.romero@example.invalid');
  const list = await (await get('/admin/invitations', owner)).text();
  expect(list).toContain(`href="/admin/invitations?revoke=${id}"`);
  const confirm = await get(`/admin/invitations?revoke=${id}`, owner);
  expect(confirm.status).toBe(200);
  const confirmHtml = await confirm.text();
  expect(confirmHtml).toContain('role="dialog"');
  expect(text(confirmHtml)).toContain('Revoke this invitation? The link sent to david.romero@example.invalid will stop working. You can send a new invitation at any time.');
  expect(confirmHtml).toContain(`<form method="post" action="/portal/invitations/${id}/revoke" data-pending>`);
  expect(confirmHtml).toContain('href="/admin/invitations">');
  // Nothing happens until the administrator confirms.
  expect((await database.prepare('SELECT revokedAt FROM portal_invitation WHERE id=?').bind(id).first())?.revokedAt).toBeNull();

  const revoked = await form(`/portal/invitations/${id}/revoke`, {}, second);
  expect([revoked.status, revoked.headers.get('location')]).toEqual([303, '/admin/invitations']);
  // The first administrator confirms the same invitation from the page they still had open.
  const late = await form(`/portal/invitations/${id}/revoke`, {}, owner);
  expect(late.status).toBe(409);
  const lateHtml = await late.text();
  expect(text(lateHtml)).toContain("This invitation can't be revoked It was accepted or revoked in the meantime. Its current status is below.");
  expect(group(lateHtml, 'Past')).toContain('david.romero@example.invalid Revoked');
  // A stale confirmation link says the same, without a dialog.
  const stale = await (await get(`/admin/invitations?revoke=${id}`, owner)).text();
  expect(stale).not.toContain('role="dialog"');
  expect(text(stale)).toContain("This invitation can't be revoked");
  // The JSON API keeps its answer.
  expect(await (await json(`/api/portal/invitations/${id}/revoke`, {}, owner)).json()).toEqual({ message: 'This invitation cannot be revoked.' });
  // A confirmation for an invitation that expired meanwhile does not claim it was accepted or revoked.
  expect((await form('/portal/invitations', { email: 'expired@example.invalid' }, owner)).status).toBe(201);
  const expiredId = await invitationId('expired@example.invalid');
  await database.prepare('UPDATE portal_invitation SET expiresAt=? WHERE id=?').bind(Date.now() - 1000, expiredId).run();
  const expired = await get(`/admin/invitations?revoke=${expiredId}`, owner);
  expect(expired.status).toBe(200);
  const expiredHtml = await expired.text();
  expect(expiredHtml).not.toContain('role="dialog"');
  expect(text(expiredHtml)).not.toContain("can't be revoked");
  expect(group(expiredHtml, 'Past')[0]).toMatch(/^expired@example\.invalid Expired on /);
});

test('email delivery unavailable creates nothing and says so on the page', async () => {
  const noMail = new Miniflare(options({}));
  const previous = [worker, database, owner] as const;
  try {
    await noMail.ready; await initializeTestRecovery(noMail);
    // The owner from the first runtime, copied row by row: signing up needs email, which this runtime cannot send.
    const target = await migrate(noMail);
    for (const [table, where] of [['user', "email='owner@example.invalid'"], ['account', "userId=(SELECT id FROM user WHERE email='owner@example.invalid')"],
      ['portal_invitation', "id='owner-bootstrap'"], ['portal_participant', "invitationId='owner-bootstrap'"]]) {
      for (const row of (await database.prepare(`SELECT * FROM ${table} WHERE ${where}`).all<Record<string, unknown>>()).results)
        await target.prepare(`INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`).bind(...Object.values(row)).run();
    }
    worker = noMail; database = target;
    owner = await signIn('owner@example.invalid');
    const response = await form('/portal/invitations', { email: 'later@example.invalid' }, owner);
    expect(response.status).toBe(503);
    const html = await response.text();
    expect(text(html)).toContain("Email can't be sent right now No invitation was created. Try again in a few minutes.");
    expect(html).toContain('value="later@example.invalid"');
    expect(await database.prepare("SELECT 1 FROM portal_invitation WHERE email='later@example.invalid'").first()).toBeNull();
  } finally { await noMail.dispose(); [worker, database, owner] = previous; }
}, 60_000);

test('participants: own row has no action and is refused anyway; suspend and reactivate ask first; «nothing changed» when another administrator got there first', async () => {
  const target = await userId('member@example.invalid');
  await database.prepare('INSERT INTO portal_aimharder_connection (userId,revision,envelope,updatedAt) VALUES (?,?,?,?)').bind(target, 'synthetic', 'synthetic-envelope', Date.now()).run();
  const html = await (await get('/admin/participants', owner)).text();
  const active = group(html, 'Active');
  expect(active[0]).toBe('Marta Ruiz (You) owner@example.invalid Administrator · No AimHarder connection saved');
  expect(active).toContain('Lucía Moreno member@example.invalid User · AimHarder connection saved Suspend');
  expect(group(html, 'Suspended')).toEqual([]);
  expect(html).not.toContain('>Suspended</h2>');
  expect(html).not.toContain(`?suspend=${await userId('owner@example.invalid')}`);

  // Refused by the server even without a button.
  const self = await form(`/portal/participants/${await userId('owner@example.invalid')}/suspend`, {}, owner);
  expect(self.status).toBe(409);
  expect(text(await self.text())).toContain("Nothing changed You can't suspend or reactivate your own access.");

  const confirm = await (await get(`/admin/participants?suspend=${target}`, owner)).text();
  expect(text(confirm)).toContain("Suspend Lucía Moreno? They'll be signed out and their AI apps will stop working. Their settings are kept.");
  expect(confirm).toContain(`<form method="post" action="/portal/participants/${target}/suspend" data-pending>`);
  expect((await get('/connections', member)).status).toBe(200);

  const suspended = await form(`/portal/participants/${target}/suspend`, {}, owner);
  expect([suspended.status, suspended.headers.get('location')]).toEqual([303, '/admin/participants']);
  // The current effect: signed out, and the portal is closed to them.
  expect((await get('/connections', member)).status).not.toBe(200);
  const after = await (await get('/admin/participants', owner)).text();
  expect(group(after, 'Suspended')).toEqual(['Lucía Moreno member@example.invalid User · AimHarder connection saved Reactivate']);

  const late = await form(`/portal/participants/${target}/suspend`, {}, second);
  expect(late.status).toBe(409);
  const lateHtml = await late.text();
  expect(text(lateHtml)).toContain("Nothing changed This participant's status had already changed. The list shows it as it is now.");
  expect(group(lateHtml, 'Suspended')[0]).toContain('Lucía Moreno');
  const staleLink = await (await get(`/admin/participants?suspend=${target}`, second)).text();
  expect(staleLink).not.toContain('role="dialog"');
  expect(text(staleLink)).toContain('Nothing changed');

  const reactivate = await (await get(`/admin/participants?reactivate=${target}`, owner)).text();
  expect(text(reactivate)).toContain("Reactivate Lucía Moreno? They'll be able to sign in with the same settings, but will have to authorize their AI apps again.");
  expect((await form(`/portal/participants/${target}/reactivate`, {}, owner)).status).toBe(303);
  expect((await form(`/portal/participants/${target}/reactivate`, {}, second)).status).toBe(409);
  expect((await get('/connections', await signIn('member@example.invalid'))).status).toBe(200);
  // The JSON API keeps its answers.
  const api = await json(`/api/portal/participants/${target}/reactivate`, {}, owner);
  expect([api.status, await api.json()]).toEqual([409, { message: 'Participant state did not change.' }]);
});

test('an administrator suspended while a form is on its way saves nothing and sees no list', async () => {
  const third = await join('third-admin@example.invalid', 'Pablo Sanz');
  const thirdId = await userId('third-admin@example.invalid');
  await database.prepare("UPDATE portal_participant SET role='admin' WHERE userId=?").bind(thirdId).run();
  const suspendThird = async () => { expect((await form(`/portal/participants/${thirdId}/suspend`, {}, second)).status).toBe(303); };
  const all = 'user-publication user-deletion admin-publication admin-deletion';

  // The role was checked when the form arrived; the suspension commits before the write.
  const before = await policy();
  const saved = await form('/portal/permissions', [['switches', all], ['user-publication', 'on'], ['user-deletion', 'on'], ['admin-publication', 'on'], ['admin-deletion', 'on']], third, suspendThird);
  expect(saved.status).toBe(403);
  expect(text(await saved.text())).toContain('Only administrators can open this page.');
  expect(await policy()).toEqual(before);

  expect((await form(`/portal/participants/${thirdId}/reactivate`, {}, owner)).status).toBe(303);
  const thirdAgain = await signIn('third-admin@example.invalid');
  const target = await userId('member@example.invalid');
  const suspend = await form(`/portal/participants/${target}/suspend`, {}, thirdAgain, suspendThird);
  expect(suspend.status).toBe(403);
  const html = await suspend.text();
  expect(text(html)).toContain('Only administrators can open this page.');
  expect(html).not.toContain('member@example.invalid');
  expect((await database.prepare('SELECT status FROM portal_participant WHERE userId=?').bind(target).first())?.status).toBe('active');
  expect(third).not.toBe('');
});

test('a result that changed nothing gives only the reason the current state supports', async () => {
  const gone = await form('/portal/participants/synthetic-departed-participant/suspend', {}, owner);
  expect(gone.status).toBe(409);
  expect(text(await gone.text())).toContain('Nothing changed This participant is no longer in the portal.');
  const missing = await form('/portal/invitations/synthetic-deleted-invitation/revoke', {}, owner);
  expect(missing.status).toBe(409);
  expect(text(await missing.text())).toContain("This invitation can't be revoked It no longer exists.");

  // The email failed, but the invitation was accepted meanwhile: it is not claimed as revoked.
  duringMail = async () => {
    await database.prepare("UPDATE portal_invitation SET acceptedAt=? WHERE email='raced@example.invalid'").bind(Date.now()).run();
    return new Response('synthetic-provider-error', { status: 503 });
  };
  let raced: Awaited<ReturnType<typeof form>>;
  try { raced = await form('/portal/invitations', { email: 'raced@example.invalid' }, owner); } finally { duringMail = undefined; }
  expect(raced.status).toBe(503);
  const racedText = text(await raced.text());
  expect(racedText).toContain("Delivery not confirmed We couldn't confirm the email to raced@example.invalid, and the invitation was accepted or revoked in the meantime.");
  expect(racedText).not.toContain('was revoked');
  expect((await database.prepare("SELECT revokedAt FROM portal_invitation WHERE email='raced@example.invalid'").first())?.revokedAt).toBeNull();
});

test('a known result stays on the page when the list under it cannot be read, with a link that does not send the form again', async () => {
  duringMail = async () => { await database.exec('ALTER TABLE portal_invitation RENAME COLUMN createdAt TO synthetic_created'); return undefined; };
  let sentPage: Awaited<ReturnType<typeof form>>;
  try { sentPage = await form('/portal/invitations', { email: 'unlisted@example.invalid' }, owner); }
  finally { duringMail = undefined; await database.exec('ALTER TABLE portal_invitation RENAME COLUMN synthetic_created TO createdAt'); }
  expect(sentPage.status).toBe(201);
  const sentHtml = await sentPage.text();
  expect(text(sentHtml)).toContain('Invitation sent We sent it to unlisted@example.invalid.');
  expect(text(sentHtml)).toContain("The invitations didn't load Something went wrong on our side. Open the page again");
  expect(sentHtml).toContain('<a class="link" href="/admin/invitations">');

  const self = await form(`/portal/participants/${await userId('owner@example.invalid')}/suspend`, {}, owner,
    () => database.exec('ALTER TABLE portal_aimharder_connection RENAME TO synthetic_unavailable').then(() => undefined));
  try {
    expect(self.status).toBe(409);
    expect(text(await self.text())).toMatch(/Nothing changed You can't suspend or reactivate your own access\..*The participants didn't load/);
  } finally { await database.exec('ALTER TABLE synthetic_unavailable RENAME TO portal_aimharder_connection'); }

  await database.exec('ALTER TABLE portal_activity_policy RENAME TO synthetic_unavailable');
  try {
    const incomplete = await form('/portal/permissions', [['user-publication', 'on']], owner);
    expect(incomplete.status).toBe(400);
    const incompleteHtml = await incomplete.text();
    expect(text(incompleteHtml)).toMatch(/Permissions not saved The form arrived incomplete.*The current permissions didn't load/);
    expect(incompleteHtml).toContain('<a class="link" href="/admin/permissions">');
  } finally { await database.exec('ALTER TABLE synthetic_unavailable RENAME TO portal_activity_policy'); }
});

test('after a failed administration form, Language and Theme return to its own administration page', async () => {
  const crossSite = await worker.dispatchFetch(origin + '/portal/permissions', { method: 'POST', redirect: 'manual', body: 'switches=x',
    headers: { origin: 'https://attacker.example', cookie: owner, 'content-type': 'application/x-www-form-urlencoded' } });
  expect(crossSite.status).toBe(403);
  expect(returnPath(await crossSite.text())).toBe('/admin/permissions');
  // An exception in the Worker answers «Something went wrong» with the same return.
  await database.exec('ALTER TABLE portal_mcp_revocation RENAME TO synthetic_unavailable');
  try {
    const failed = await form(`/portal/participants/${await userId('member@example.invalid')}/suspend`, {}, owner);
    expect(failed.status).toBe(500);
    const failedHtml = await failed.text();
    expect(text(failedHtml)).toContain('Something went wrong');
    expect(returnPath(failedHtml)).toBe('/admin/participants');
  } finally { await database.exec('ALTER TABLE synthetic_unavailable RENAME TO portal_mcp_revocation'); }
  const revoke = await worker.dispatchFetch(origin + '/portal/invitations/x/revoke', { method: 'POST', redirect: 'manual', headers: { origin: 'https://attacker.example', cookie: owner } });
  expect(returnPath(await revoke.text())).toBe('/admin/invitations');
});

test('permissions: one save writes all four switches at once, shows what was stored, and rejects an incomplete or repeated form as a whole', async () => {
  const all = 'user-publication user-deletion admin-publication admin-deletion';
  expect((await get('/admin/activity-access', owner)).headers.get('location')).toBe('/admin/permissions');
  const page = await (await get('/admin/permissions', owner)).text();
  expect(text(page)).toContain('Changes apply right away to everyone with the role.');
  expect(page).toMatch(/name="user-publication" value="on">.*name="user-deletion" value="on">.*name="admin-publication" value="on" checked>.*name="admin-deletion" value="on" checked>/);

  const saved = await form('/portal/permissions', [['switches', all], ['user-publication', 'on'], ['admin-publication', 'on']], owner);
  expect(saved.status).toBe(200);
  const savedHtml = await saved.text();
  expect(text(savedHtml)).toContain('Permissions saved');
  expect(savedHtml).toMatch(/name="user-publication" value="on" checked>.*name="user-deletion" value="on">.*name="admin-publication" value="on" checked>.*name="admin-deletion" value="on">/);
  expect(await policy()).toEqual([{ role: 'admin', publication: 1, deletion: 0 }, { role: 'user', publication: 1, deletion: 0 }]);

  for (const fields of [
    [['user-publication', 'on']],
    [['switches', all], ['user-publication', 'on'], ['user-publication', 'on']],
    [['switches', all], ['switches', all]],
    [['switches', 'user-publication'], ['user-publication', 'on']],
    [['switches', all], ['user-publication', 'yes']],
    [['switches', all], ['role', 'user']],
  ] as [string, string][][]) {
    const rejected = await form('/portal/permissions', fields, owner);
    expect(rejected.status, JSON.stringify(fields)).toBe(400);
    expect(text(await rejected.text())).toContain('Permissions not saved');
    expect(await policy()).toEqual([{ role: 'admin', publication: 1, deletion: 0 }, { role: 'user', publication: 1, deletion: 0 }]);
  }

  // A failed write saves nothing: the users row stays as it was when the administrators row fails.
  await database.exec("CREATE TRIGGER synthetic_policy_failure BEFORE UPDATE ON portal_activity_policy WHEN NEW.role='admin' BEGIN SELECT RAISE(ABORT,'synthetic'); END;");
  try {
    const failed = await form('/portal/permissions', [['switches', all], ['user-deletion', 'on'], ['admin-deletion', 'on']], owner);
    expect(failed.status).toBe(503);
    const failedHtml = await failed.text();
    expect(text(failedHtml)).toContain('Permissions not saved Nothing was saved. Try again in a few minutes.');
    expect(failedHtml).not.toMatch(/synthetic|SQLITE|D1/);
    // The form keeps what was sent, to try again.
    expect(failedHtml).toMatch(/name="user-publication" value="on">.*name="user-deletion" value="on" checked>/);
  } finally { await database.exec('DROP TRIGGER synthetic_policy_failure;'); }
  expect(await policy()).toEqual([{ role: 'admin', publication: 1, deletion: 0 }, { role: 'user', publication: 1, deletion: 0 }]);
  await form('/portal/permissions', [['switches', all], ['admin-publication', 'on'], ['admin-deletion', 'on']], owner);
  expect(await policy()).toEqual([{ role: 'admin', publication: 1, deletion: 1 }, { role: 'user', publication: 0, deletion: 0 }]);
});

test('the 100-row limit is said on the page, and a page that cannot load says so in the administration frame', async () => {
  expect(text(await (await get('/admin/invitations', owner)).text())).not.toContain('Showing the latest 100 invitations.');
  const now = Date.now();
  await database.batch(Array.from({ length: 100 }, (_, index) => database.prepare('INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,createdAt) VALUES (?,?,?,?,?)')
    .bind(`bulk-${index}`, `bulk-${index}@example.invalid`, `bulk-digest-${index}`, now + 86_400_000, now + index)));
  const invitations = await (await get('/admin/invitations', owner)).text();
  expect(text(invitations)).toContain('Showing the latest 100 invitations.');
  expect(invitations.match(/class="action-row[ "]/g)).toHaveLength(100);

  await database.batch(Array.from({ length: 100 }, (_, index) => [
    database.prepare('INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,1,?,?)').bind(`bulk-user-${index}`, `Bulk ${index}`, `bulk-user-${index}@example.invalid`, now, now),
    database.prepare("INSERT INTO portal_participant (userId,invitationId,role,admittedAt) VALUES (?,?,'user',?)").bind(`bulk-user-${index}`, `bulk-${index}`, now + index),
  ]).flat());
  expect(text(await (await get('/admin/participants', owner)).text())).toContain('Showing the first 100 participants.');

  await database.exec('ALTER TABLE portal_invitation RENAME TO synthetic_unavailable;');
  try {
    const failed = await get('/admin/invitations', owner);
    expect(failed.status).toBe(500);
    const html = await failed.text();
    expect(text(html)).toContain("This page didn't load Something went wrong on our side. Reload the page in a few minutes.");
    expect(html).toContain('<a href="/admin/invitations" aria-current="page">Invitations</a>');
    expect(html).not.toMatch(/synthetic_unavailable|no such table|D1/);
  } finally { await database.exec('ALTER TABLE synthetic_unavailable RENAME TO portal_invitation;'); }
});

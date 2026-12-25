/**
 * Administration pages and their forms (Figma «Administration · Round 8»):
 * the index, Invitations, Participants and Permissions, with their
 * confirmations and outcome messages. Every route checks the role again; the
 * JSON APIs stay in invitations.ts and participants.ts.
 */
import type { createAuth, HostedEnvironment } from './auth.js';
import { participant } from './admission.js';
import { invitationStatus, issueInvitation, listInvitations, revokeInvitation, type InvitationRow, type IssueOutcome } from './invitations.js';
import { changeParticipantStatus, listParticipants, participantStatus, type ParticipantRow, type StatusChange } from './participants.js';
import { readActivityPolicy, saveActivityPolicy, type ActivityFeature, type ActivityPolicy, type Role } from './activity-policy.js';
import { administration } from './messages/administration.js';
import { common } from './messages/common.js';
import { escape, hiddenFields } from './ui/html.js';
import { actionRow, administrationPaths, administrationTabBar, backLink, button, form, link, listRow, message, settingsGroup, switchRow, textField, type AdministrationTab, type LayerOptions } from './ui/components.js';
import { page, somethingWentWrong } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';
import type { Locale } from './ui/i18n.js';

/** Rows a page shows; one more is read to know whether the list goes on. */
const pageLimit = 100;
type Actor = { userId: string; role: 'admin' | 'user' };
type Text = ReturnType<typeof administration>;

/** «31 Dec 2026» / «31 dic 2026», on the Madrid calendar like the rest of the portal. */
function date(value: number, t: Text): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'numeric', year: 'numeric' })
    .formatToParts(value).map(part => [part.type, part.value]));
  return `${parts.day} ${t.month(Number(parts.month) - 1)} ${parts.year}`;
}

/**
 * The frame of every administration page: Back, the title and, on wide
 * screens, the Administration tabs. Narrow screens title the page with its
 * section and go back to the index; wide screens title it Administration and
 * go back to Settings. `covered`: a confirmation layer is on top and carries
 * the page's h1. `description`: the line under the title, 8 px under it on
 * narrow screens (the page description) and under the tabs on wide ones.
 */
function frame(locale: Locale, tab: AdministrationTab, options: { covered?: boolean | undefined; description?: string | undefined } = {}): string {
  const t = administration(locale);
  const c = common(locale);
  const heading = options.covered ? 'p' : 'h1';
  const title = `<${heading} class="page-title"><span class="wide-only">${escape(t.administration)}</span><span class="narrow-only">${escape(t[tab])}</span></${heading}>`;
  // The narrow Back comes last so the title follows a Back in both sizes (the shell sets it 24 px under).
  return `${backLink('/', locale, c.settings, 'back wide-only')}${backLink('/admin', locale, t.administration, 'back back--narrow')}`
    + (options.description ? `<div class="page-head">${title}<p class="page-description narrow-only">${escape(options.description)}</p></div>` : title)
    + administrationTabBar(tab, locale)
    + (options.description ? `<p class="text-secondary wide-only">${escape(options.description)}</p>` : '');
}

/** An administration page; `layer` is a confirmation over it (H3, H5, H6), which the shell renders over the page made inert. */
function administrationPage(request: Request, options: { tab: AdministrationTab; body: string; description?: string | undefined; status?: number | undefined; layer?: LayerOptions | undefined }): Response {
  const { locale } = preferencesOf(request);
  return page(request, {
    title: options.layer?.title ?? administration(locale)[options.tab], layout: 'settings', heading: false, status: options.status, scripts: ['pending.js'],
    returnTo: request.method === 'GET' ? undefined : administrationPaths[options.tab],
    body: `${frame(locale, options.tab, { covered: Boolean(options.layer), description: options.description })}${options.body}`, layer: options.layer,
  });
}

/** H8: a signed-in participant who is not an administrator. */
function noAccess(request: Request): Response {
  const { locale } = preferencesOf(request);
  const t = administration(locale);
  return page(request, {
    title: t.administration, status: 403, layout: 'settings', back: { href: '/', place: common(locale).settings },
    returnTo: request.method === 'GET' ? undefined : '/',
    body: `<p class="text-secondary">${escape(t.onlyAdministrators)}</p>`,
  });
}

/** H9: the page's data could not be read. */
function notLoaded(request: Request, tab: AdministrationTab): Response {
  const t = administration(preferencesOf(request).locale);
  return administrationPage(request, { tab, status: 500, body: message({ tone: 'error', title: t.pageNotLoaded, body: t.pageNotLoadedBody }) });
}

/**
 * After a form whose result is known, the section under it could not be read:
 * the result stays on the page, and the link opens the section again with GET
 * (reloading would send the form again).
 */
function sectionNotLoaded(t: Text, tab: AdministrationTab): string {
  return message({ tone: 'error', title: t.sectionNotLoaded[tab], bodyHtml: `<p>${escape(t.sectionNotLoadedBody)}</p>${link(t.openPageAgain, administrationPaths[tab])}` });
}

/** Whether the actor is still an active verified administrator now. */
async function stillAdministrator(env: HostedEnvironment, actor: Actor): Promise<boolean> {
  return (await participant(env, actor.userId))?.role === 'admin';
}

/** The administrator making this request, or the answer for anybody else. Signed-out readers go to Sign in. */
async function administrator(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Actor | Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 303, headers: { location: '/sign-in', 'cache-control': 'no-store' } });
  const actor = await participant(env, session.user.id);
  return actor?.role === 'admin' ? actor : noAccess(request);
}

// Invitations (H2, H3)

type InvitationForm = { value?: string | undefined; fieldError?: string | undefined; messageHtml?: string | undefined };

async function invitationsPage(request: Request, env: HostedEnvironment, options: { status?: number; form?: InvitationForm; listMessageHtml?: string; revoke?: string | null } = {}): Promise<Response> {
  const { locale } = preferencesOf(request);
  const t = administration(locale);
  const send = form('/portal/invitations', `${options.form?.messageHtml ?? ''}${textField({ label: t.email, name: 'email', type: 'email', required: true, autocomplete: 'off', placeholder: t.emailPlaceholder, value: options.form?.value, error: options.form?.fieldError })}<div class="cluster cluster--end">${button({ label: t.sendInvitation })}</div>`, { pending: true });
  let invitations: InvitationRow[];
  try { invitations = await listInvitations(env, pageLimit + 1); }
  catch {
    if (request.method === 'GET') return notLoaded(request, 'invitations');
    return administrationPage(request, { tab: 'invitations', status: options.status ?? 500, body: `${send}${options.listMessageHtml ?? ''}${sectionNotLoaded(t, 'invitations')}` });
  }
  const more = invitations.length > pageLimit;
  invitations = invitations.slice(0, pageLimit);
  const row = (item: InvitationRow) => actionRow({
    title: item.email, address: true,
    line: item.status === 'pending' ? t.expiresOn(date(item.expiresAt, t)) : item.status === 'expired' ? t.expiredOn(date(item.expiresAt, t)) : item.status === 'accepted' ? t.accepted : t.revoked,
    actionHtml: item.status === 'pending' ? button({ label: t.revoke, href: `/admin/invitations?${new URLSearchParams({ revoke: item.id })}`, tone: 'secondary', compact: true }) : undefined,
  });
  const pending = invitations.filter(item => item.status === 'pending');
  const past = invitations.filter(item => item.status !== 'pending');
  // A confirmation for an invitation accepted or revoked meanwhile says so instead; an expired one just shows its row.
  const target = options.revoke ? invitations.find(item => item.id === options.revoke) : undefined;
  const confirming = target?.status === 'pending' ? target : undefined;
  const stale = target?.status === 'accepted' || target?.status === 'revoked';
  const listMessage = options.listMessageHtml ?? (stale ? message({ tone: 'info', title: t.cannotRevoke, body: t.cannotRevokeBody }) : '');
  const groups = invitations.length
    ? `${pending.length ? settingsGroup({ title: t.pending, content: pending.map(row).join('') }) : ''}${past.length ? settingsGroup({ title: t.past, content: past.map(row).join('') }) : ''}${more ? `<p class="text-small text-secondary">${escape(t.invitationsLimit)}</p>` : ''}`
    : `<p class="text-secondary">${escape(t.noInvitations)}</p>`;
  return administrationPage(request, {
    tab: 'invitations', status: options.status ?? (options.revoke && !target ? 404 : stale ? 409 : 200),
    body: `${send}${listMessage}${groups}`,
    layer: confirming ? {
      kind: 'confirmation', title: t.revokeTitle, body: t.revokeBody(confirming.email),
      confirm: { label: t.revoke, action: `/portal/invitations/${encodeURIComponent(confirming.id)}/revoke`, pending: true }, cancel: { label: t.cancel, href: '/admin/invitations' },
    } : undefined,
  });
}

/** The page after «Send invitation», for each answer the server knows. */
function issued(outcome: IssueOutcome, submitted: string, t: Text): { status: number; form: InvitationForm } {
  // The field keeps what was typed, so it can be corrected and sent again.
  const value = submitted.slice(0, 320);
  switch (outcome.kind) {
    case 'sent': return { status: 201, form: { messageHtml: message({ tone: 'success', title: t.invitationSent, body: t.invitationSentBody(outcome.email) }) } };
    case 'invalid': return { status: 400, form: { value, fieldError: t.invalidEmail } };
    case 'already-joined': return { status: 409, form: { value, fieldError: t.alreadyParticipant } };
    case 'unavailable': return { status: 503, form: { value, messageHtml: message({ tone: 'error', title: t.emailUnavailable, body: t.emailUnavailableBody }) } };
    // It says the invitation was revoked only when this request revoked it.
    case 'not-delivered': return { status: 503, form: { value, messageHtml: outcome.revoked
      ? message({ tone: 'error', title: t.notDelivered, body: t.notDeliveredBody(outcome.email) })
      : message({ tone: 'error', title: t.deliveryNotConfirmed, body: t.deliveryNotConfirmedBody(outcome.email) }) } };
  }
}

// Participants (H4, H5, H6)

/** The name shown for a participant; a password sign-up has none, so its email stands in. */
const shownName = (item: ParticipantRow) => item.name.trim() || item.email;

async function participantsPage(request: Request, env: HostedEnvironment, actor: Actor, options: { status?: number; listMessageHtml?: string; confirm?: { change: StatusChange; target: string } } = {}): Promise<Response> {
  const { locale } = preferencesOf(request);
  const t = administration(locale);
  let participants: ParticipantRow[];
  try { participants = await listParticipants(env, pageLimit + 1); }
  catch {
    if (request.method === 'GET') return notLoaded(request, 'participants');
    return administrationPage(request, { tab: 'participants', status: options.status ?? 500, body: `${options.listMessageHtml ?? ''}${sectionNotLoaded(t, 'participants')}` });
  }
  const more = participants.length > pageLimit;
  participants = participants.slice(0, pageLimit);
  const row = (item: ParticipantRow) => {
    const change: StatusChange = item.status === 'active' ? 'suspend' : 'reactivate';
    const named = Boolean(item.name.trim());
    // A password sign-up has no name: the email is the row's title, once, and breaks like an address.
    return actionRow({
      title: item.userId === actor.userId ? t.you(shownName(item)) : shownName(item), address: !named, line: named ? item.email : undefined,
      line2: `${t.roles[item.role]} · ${item.connectionStatus === 'configured' ? t.connectionSaved : t.noConnectionSaved}`,
      // Your own row has no action; the server refuses it anyway.
      actionHtml: item.userId === actor.userId ? undefined : button({ label: t[change], href: `/admin/participants?${new URLSearchParams({ [change]: item.userId })}`, tone: 'secondary', compact: true }),
    });
  };
  const target = options.confirm && participants.find(item => item.userId === options.confirm!.target);
  const expected = options.confirm?.change === 'suspend' ? 'active' : 'suspended';
  const confirming = target && target.userId !== actor.userId && target.status === expected ? target : undefined;
  // A confirmation that no longer applies says what is true now instead.
  const stale = Boolean(options.confirm && target && !confirming);
  const listMessage = options.listMessageHtml
    ?? (stale ? message({ tone: 'info', title: t.nothingChanged, body: target!.userId === actor.userId ? t.notYourself : t.nothingChangedBody }) : '');
  const active = participants.filter(item => item.status === 'active');
  const suspended = participants.filter(item => item.status === 'suspended');
  return administrationPage(request, {
    tab: 'participants', status: options.status ?? (options.confirm && !target ? 404 : stale ? 409 : 200),
    body: `${listMessage}${active.length ? settingsGroup({ title: t.active, content: active.map(row).join('') }) : ''}${suspended.length ? settingsGroup({ title: t.suspended, content: suspended.map(row).join('') }) : ''}${more ? `<p class="text-small text-secondary">${escape(t.participantsLimit)}</p>` : ''}`,
    layer: confirming && options.confirm ? {
      kind: 'confirmation',
      title: options.confirm.change === 'suspend' ? t.suspendTitle(shownName(confirming)) : t.reactivateTitle(shownName(confirming)),
      body: options.confirm.change === 'suspend' ? t.suspendBody : t.reactivateBody,
      confirm: { label: t[options.confirm.change], action: `/portal/participants/${encodeURIComponent(confirming.userId)}/${options.confirm.change}`, pending: true },
      cancel: { label: t.cancel, href: '/admin/participants' },
    } : undefined,
  });
}

// Permissions (H7)

const switches = [['user', 'publication'], ['user', 'deletion'], ['admin', 'publication'], ['admin', 'deletion']] as const;
const switchName = (role: Role, feature: ActivityFeature) => `${role}-${feature}`;
/** The form names every switch it carries, so an unchecked switch (which sends nothing) reads as off, never as missing. */
const declared = switches.map(([role, feature]) => switchName(role, feature)).join(' ');

/** The four switches from a submitted form, or null when anything is missing, repeated or unknown. */
function submittedPolicy(fields: URLSearchParams): ActivityPolicy | null {
  const names = [...fields.keys()];
  if (names.length !== new Set(names).size || fields.get('switches') !== declared) return null;
  if (names.some(name => name !== 'switches' && !switches.some(([role, feature]) => switchName(role, feature) === name))) return null;
  if (names.some(name => name !== 'switches' && fields.get(name) !== 'on')) return null;
  const on = (role: Role, feature: ActivityFeature) => fields.has(switchName(role, feature));
  return { user: { publication: on('user', 'publication'), deletion: on('user', 'deletion') }, admin: { publication: on('admin', 'publication'), deletion: on('admin', 'deletion') } };
}

function permissionsPage(request: Request, policy: ActivityPolicy, options: { status?: number; messageHtml?: string } = {}): Response {
  const t = administration(preferencesOf(request).locale);
  const roleGroup = (role: Role) => settingsGroup({
    title: role === 'user' ? t.users : t.administrators,
    content: switchRow({ label: t.postWorkouts, name: switchName(role, 'publication'), value: 'on', checked: policy[role].publication })
      + switchRow({ label: t.deleteWorkouts, name: switchName(role, 'deletion'), value: 'on', checked: policy[role].deletion }),
  });
  return administrationPage(request, {
    tab: 'permissions', status: options.status, description: t.permissionsLine,
    body: `${options.messageHtml ?? ''}${form('/portal/permissions', `${hiddenFields({ switches: declared })}${roleGroup('user')}${roleGroup('admin')}<div class="cluster cluster--end">${button({ label: t.savePermissions })}</div>`, { pending: true })}`,
  });
}

// Routes

const pagePaths = new Set(['/admin', '/admin/invitations', '/admin/participants', '/admin/permissions', '/admin/activity-access']);
const formPath = /^\/portal\/(?:invitations(?:\/([^/]+)\/revoke)?|participants\/([^/]+)\/(suspend|reactivate)|permissions)$/;

export async function handleAdministration(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  const getPage = request.method === 'GET' && pagePaths.has(url.pathname);
  const formMatch = request.method === 'POST' ? formPath.exec(url.pathname) : null;
  if (!getPage && !formMatch) return null;
  // The old permissions address.
  if (url.pathname === '/admin/activity-access') return new Response(null, { status: 303, headers: { location: '/admin/permissions', 'cache-control': 'no-store' } });
  if (formMatch && request.headers.get('origin') !== new URL(env.BASE_URL).origin) return somethingWentWrong(request, 'settings', 403);
  const actor = await administrator(request, env, auth);
  if (actor instanceof Response) return actor;
  const { locale } = preferencesOf(request);
  const t = administration(locale);

  if (getPage) switch (url.pathname) {
    case '/admin': return page(request, {
      title: t.administration, layout: 'settings', back: { href: '/', place: common(locale).settings },
      body: `<div class="group-body">${(['invitations', 'participants', 'permissions'] as const).map(tab => listRow({ title: t[tab], href: administrationPaths[tab] })).join('')}</div>`,
    });
    case '/admin/invitations': return invitationsPage(request, env, { revoke: url.searchParams.get('revoke') });
    case '/admin/participants': {
      const change = url.searchParams.has('suspend') ? 'suspend' : url.searchParams.has('reactivate') ? 'reactivate' : undefined;
      return participantsPage(request, env, actor, change ? { confirm: { change, target: url.searchParams.get(change)! } } : {});
    }
    default: {
      let policy: ActivityPolicy;
      try { policy = await readActivityPolicy(env); } catch { return notLoaded(request, 'permissions'); }
      return permissionsPage(request, policy);
    }
  }

  const fields = new URLSearchParams(await request.text());
  const [, invitation, target, change] = formMatch!;
  if (url.pathname === '/portal/invitations') {
    const submitted = fields.get('email') ?? '';
    const outcome = await issueInvitation(env, { email: submitted }, locale);
    return invitationsPage(request, env, issued(outcome, submitted, t));
  }
  if (invitation !== undefined) {
    if (await revokeInvitation(env, invitation)) return new Response(null, { status: 303, headers: { location: '/admin/invitations', 'cache-control': 'no-store' } });
    // Nothing changed: the list is shown only to a current administrator, with the reason the invitation's state supports.
    if (!await stillAdministrator(env, actor)) return noAccess(request);
    const now = await invitationStatus(env, invitation);
    return invitationsPage(request, env, { status: 409, listMessageHtml: message({ tone: 'info', title: t.cannotRevoke, body: now === null ? t.invitationGone : t.cannotRevokeBody }) });
  }
  if (target !== undefined) {
    const outcome = await changeParticipantStatus(env, actor.userId, target, change as StatusChange);
    if (outcome === 'changed') return new Response(null, { status: 303, headers: { location: '/admin/participants', 'cache-control': 'no-store' } });
    if (outcome === 'invalid') return somethingWentWrong(request, 'settings', 400);
    // Nothing changed: the list is shown only to a current administrator, and
    // «another administrator did it» only when the participant's state says so.
    if (!await stillAdministrator(env, actor)) return noAccess(request);
    let body = t.notYourself;
    if (outcome === 'unchanged') {
      const now = await participantStatus(env, decodeURIComponent(target));
      body = now === null ? t.participantGone : now === (change === 'suspend' ? 'suspended' : 'active') ? t.nothingChangedBody : t.changeNotMade;
    }
    return participantsPage(request, env, actor, { status: 409, listMessageHtml: message({ tone: 'info', title: t.nothingChanged, body }) });
  }
  const submitted = submittedPolicy(fields);
  if (!submitted) {
    const notSaved = message({ tone: 'error', title: t.permissionsNotSaved, body: t.permissionsIncomplete });
    let stored: ActivityPolicy;
    try { stored = await readActivityPolicy(env); }
    catch { return administrationPage(request, { tab: 'permissions', status: 400, description: t.permissionsLine, body: `${notSaved}${sectionNotLoaded(t, 'permissions')}` }); }
    return permissionsPage(request, stored, { status: 400, messageHtml: notSaved });
  }
  let committed: ActivityPolicy | null;
  try { committed = await saveActivityPolicy(env, actor.userId, submitted); }
  catch { return permissionsPage(request, submitted, { status: 503, messageHtml: message({ tone: 'error', title: t.permissionsNotSaved, body: t.permissionsNotSavedBody }) }); }
  // The write checked the role in the same transaction: an administrator suspended meanwhile saved nothing.
  if (!committed) return noAccess(request);
  // The page shows the values this write committed, not a later read another save could change.
  return permissionsPage(request, committed, { messageHtml: message({ tone: 'success', title: t.permissionsSaved }) });
}

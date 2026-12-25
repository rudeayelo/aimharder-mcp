/**
 * AimHarder connection pages and forms: the connection settings (E7, E8),
 * sign-in not accepted and not responding (E9), the reconnect dialog over
 * E9a and over the Settings index, not connected (F5), replacing the account
 * (E11), the confirmation preferences and their results (E12), disconnecting
 * (F4) and the connect form with its failures (D4a–D4d), which onboarding
 * reuses.
 *
 * Every state comes from the status the account object answers and, where two
 * states share a status, from its safe error code; messages are never parsed.
 * A result («Settings saved», «Password not updated») is the page answering
 * the form itself, so no URL can show a success that did not happen.
 */
import { brand } from './brand.js';
import { classifyAccountContext } from './telemetry.js';
import type { Gym } from '../../src/client.js';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { participant } from './admission.js';
import { accountOperation } from './account-connection.js';
import { hasAuthorizedApps } from './connections.js';
import { setupStep, stepPath } from './setup-step.js';
import { aimharderConnection } from './messages/aimharder-connection.js';
import { common } from './messages/common.js';
import { firstSetup } from './messages/first-setup.js';
import { escape, hiddenFields } from './ui/html.js';
import { button, dangerGroup, detailRow, detailRows, form, link, listRow, message, pageHead, pageTitle, select, settingsGroup, stepIndicator, switchRow, textField, type LayerOptions } from './ui/components.js';

/** A form's buttons at the end of the column (the foundation's end cluster). */
const endActions = (content: string) => `<div class="cluster cluster--end">${content}</div>`;
import { page, readBy, somethingWentWrong } from './ui/shell.js';
import { preferencesOf, safeReturnPath } from './ui/preferences.js';
import type { Locale } from './ui/i18n.js';

type Text = ReturnType<typeof aimharderConnection>;
type Policy = { bookingCreation: boolean; activityPublication: boolean };
/** What the account object answers about the connection (never a password). */
type Outcome = { status: string; gyms?: Gym[]; selectedGym?: Gym; writeConfirmationPolicy?: Policy; aimharderEmail?: string; signInRejected?: boolean; error?: { code?: string } };

/** Safe codes that mean AimHarder answered but offered no gym this service can use. */
const noGymCodes = new Set(['NO_ACCESSIBLE_GYMS', 'UNSUPPORTED_MEMBERSHIP']);

/** Why connecting (or replacing) did not happen: D4a rejected, D4b not responding, D4c no gym, D4d already connected, or not saved for any other reason. */
export type ConnectFailure = 'rejected' | 'unavailable' | 'no-gym' | 'already-connected' | 'not-saved';

export function connectFailure(outcome: Outcome): ConnectFailure {
  // Only AimHarder refusing the email and password is «not accepted». A refusal for too many
  // requests (ACCESS_RESTRICTED), another account behind the session (IDENTITY_MISMATCH) or a
  // session that expired again (SESSION_EXPIRED) is not the password's fault.
  if (outcome.status === 'authentication-required') return outcome.error?.code === 'AUTHENTICATION_FAILED' ? 'rejected' : 'not-saved';
  // Only a failed AimHarder request is «not responding»; without a code the service itself was
  // unavailable, and other codes (a gym setting, for example) are not AimHarder's doing.
  if (outcome.status === 'unavailable' && outcome.error?.code) return noGymCodes.has(outcome.error.code) ? 'no-gym' : outcome.error.code === 'REQUEST_FAILED' ? 'unavailable' : 'not-saved';
  if (outcome.status === 'already-connected') return 'already-connected';
  return 'not-saved';
}

function connectFailureMessage(t: Text, failure: ConnectFailure | undefined): string {
  switch (failure) {
    case 'unavailable': return message({ tone: 'error', title: t.unavailableTitle, body: t.nothingSaved });
    case 'no-gym': return message({ tone: 'error', title: t.noGymTitle, body: t.noGymBody });
    case 'already-connected': return message({ tone: 'error', title: t.alreadyConnectedTitle, body: t.alreadyConnectedBody });
    case 'not-saved': return message({ tone: 'error', title: t.connectionNotSaved, body: t.nothingSaved });
    default: return '';
  }
}

export type ConnectStep = { current: number; total: number };

/**
 * The connect form. In first setup (`setup` given) it carries the step
 * indicator, its own title and a full-width button, and the server decides
 * the page that follows; in Settings (F5) it is the form alone and leads back
 * to the connection tab. It carries the participant it was drawn for, so a
 * form left open while another person signed in on this browser sends nothing.
 * After a failure the AimHarder email comes back; the password never does.
 */
export function connectForm(locale: Locale, options: { participant: string; setup?: ConnectStep | undefined; email?: string | undefined; failure?: ConnectFailure | undefined }): string {
  const t = aimharderConnection(locale);
  const step = options.setup;
  const fields = `${hiddenFields({ participant: options.participant, ...(step ? { setup: 'connect' } : {}) })}${textField({ label: t.aimharderEmail, name: 'username', id: 'connect-username', type: 'email', required: true, autocomplete: 'off', maxlength: 512, value: options.email, helper: t.aimharderEmailHelper })}${textField({ label: t.aimharderPassword, name: 'password', id: 'connect-password', type: 'password', required: true, autocomplete: 'off', maxlength: 4096, error: options.failure === 'rejected' ? t.emailAndPasswordRejected : undefined })}`;
  const action = button({ label: t.connect, block: Boolean(step) });
  return `${step ? stepIndicator(step.current, step.total, locale) : ''}${connectFailureMessage(t, options.failure)}${step ? pageTitle(t.connectTitle) : ''}${form('/portal/aimharder', `${fields}${step ? action : endActions(action)}`)}`;
}


function manageSections(t: Text): string {
  return settingsGroup({ title: t.manage, content: listRow({ title: t.replace, href: '/aimharder/replace' }) })
    + dangerGroup({ title: t.disconnect, description: t.disconnectNote(brand.name), actionHtml: button({ label: t.disconnect, tone: 'destructive', compact: true, href: '/aimharder/disconnect' }) });
}

export type PasswordFailure = 'rejected' | 'unavailable' | 'not-changed';

/** Why reconnecting changed nothing, as the line under «Password not updated». */
const passwordFailureReason = (t: Text, failure: PasswordFailure) =>
  ({ rejected: t.passwordRejected, unavailable: t.notRespondingNothingChanged, 'not-changed': t.nothingChanged })[failure];

/**
 * The reconnect dialog: AimHarder rejected the stored sign-in, so it asks for
 * the AimHarder password of the same account. The Settings index and the
 * connection page draw it over themselves; `/aimharder/reconnect` is its own
 * address. «Not now» is `later`: the page beneath, without the dialog for
 * that view. A failed attempt is said inside it; the password never comes back.
 * Like the connect form, it carries the participant it was drawn for.
 */
export function reconnectLayer(locale: Locale, email: string, options: { participant: string; later: string; failure?: PasswordFailure | undefined }): LayerOptions {
  const t = aimharderConnection(locale);
  const { failure } = options;
  // A rejected password is said on its field; any other failure above the form.
  const notice = failure && failure !== 'rejected' ? message({ tone: 'error', title: t.passwordNotUpdated, body: passwordFailureReason(t, failure) }) : undefined;
  const fields = `${hiddenFields({ participant: options.participant })}${detailRows([{ label: t.aimharderEmail, value: email }])}${textField({ label: t.aimharderPassword, name: 'password', id: 'reconnect-password', type: 'password', required: true, autocomplete: 'off', maxlength: 4096, error: failure === 'rejected' ? t.passwordRejected : undefined })}`;
  return { kind: 'confirmation', title: t.signInRejectedTitle, body: t.reconnectBody, noticeHtml: notice,
    confirm: { label: t.reconnect, action: '/portal/aimharder/password', fieldsHtml: fields }, cancel: { label: t.notNow, href: options.later } };
}

/** The default gym select of the settings form (E7, E8) and of onboarding (D3): with nothing selected, a disabled first option asks for one. */
function defaultGymSelect(t: Text, gyms: Gym[], options: { selected?: string | undefined; error?: boolean | undefined; helper?: string | undefined; placeholder: string }): string {
  const { selected } = options;
  return select({ label: t.defaultGym, name: 'defaultGym', required: true, helper: options.error ? undefined : options.helper, error: options.error ? t.chooseGymToContinue : undefined,
    options: [...(selected ? [] : [{ value: '', label: options.placeholder, selected: true, disabled: true }]), ...gyms.map(gym => ({ value: gym.id, label: gym.name, selected: gym.id === selected }))] });
}

/**
 * D3: choose the default gym in onboarding. It only changes the default the
 * connection already saved (the first gym), through the settings form's path,
 * so leaving here is safe. Nothing is preselected, and Continue without a
 * choice is answered with the field's error. Without the gyms (AimHarder did
 * not answer) the page says so and goes on to D5.
 */
export function gymPage(request: Request, options: { step: ConnectStep; gyms?: Gym[] | undefined; selected?: string | undefined; error?: boolean | undefined; notice?: string | undefined; announce?: string | undefined; status?: number | undefined }): Response {
  const { locale } = preferencesOf(request);
  const t = aimharderConnection(locale);
  const s = firstSetup(locale);
  const fields = options.gyms ? form('/portal/aimharder/settings', `${hiddenFields({ setup: 'gym' })}${defaultGymSelect(t, options.gyms, { selected: options.selected, error: options.error, placeholder: t.chooseGym })}${button({ label: s.continue, block: true })}`, { pending: true, novalidate: true })
    : link(s.continue, '/setup/app');
  const notice = options.notice ?? (options.gyms ? '' : message({ tone: 'warning', title: t.unavailableTitle, body: t.notRespondingBody }));
  // Right after D1 the document title says it too, as D5's does: the first thing a screen reader reads.
  return page(request, { title: options.announce ? `${options.announce} ${s.gymTitle}` : s.gymTitle, heading: false, status: options.status, returnTo: '/setup/gym', scripts: options.gyms ? ['pending.js'] : undefined,
    body: `${options.announce ? `<p class="visually-hidden">${escape(options.announce)}</p>` : ''}${stepIndicator(options.step.current, options.step.total, locale)}${notice}${pageHead(s.gymTitle, s.gymLater)}${fields}` });
}

/**
 * The settings form (E7, E8). `submitted` keeps what the person chose when a
 * save did not go through. With one gym there is nothing to choose: no select,
 * and the form sends no default gym. E8 keeps the select even with one gym,
 * because the saved default is the one that is gone.
 */
function settingsForm(t: Text, outcome: Outcome, submitted: { defaultGym?: string | undefined; policy?: Policy | undefined } = {}, gymError = false): string {
  const gyms = outcome.gyms ?? [];
  const chosen = submitted.defaultGym ?? outcome.selectedGym?.id;
  const selected = gyms.some(gym => gym.id === chosen) ? chosen : undefined;
  const policy = submitted.policy ?? outcome.writeConfirmationPolicy ?? { bookingCreation: true, activityPublication: true };
  const soleGym = outcome.status === 'connected' && gyms.length === 1 && !gymError;
  const gymSelect = soleGym ? '' : defaultGymSelect(t, gyms, { selected, error: gymError, helper: t.defaultGymHelper, placeholder: t.chooseGym });
  const account = settingsGroup({ title: t.account, content: `${outcome.aimharderEmail ? detailRow(t.email, outcome.aimharderEmail) : ''}${gymSelect}` });
  const confirmations = settingsGroup({ title: t.confirmations, description: t.confirmationsNote,
    content: `${switchRow({ label: t.confirmBooking, name: 'requireBookingConfirmation', checked: policy.bookingCreation })}${switchRow({ label: t.confirmPublication, name: 'requirePublicationConfirmation', checked: policy.activityPublication })}` });
  return form('/portal/aimharder/settings', `${hiddenFields({ bookingConfirmationPresent: '1', publicationConfirmationPresent: '1' })}${account}${confirmations}${endActions(button({ label: t.save }))}`, { className: 'form form--sections', pending: true });
}

type ConnectionPageOptions = {
  /** A result shown first: saved, not saved, password updated, account replaced. */
  notice?: string | undefined;
  submitted?: { defaultGym?: string | undefined; policy?: Policy | undefined } | undefined;
  gymError?: boolean | undefined;
  status?: number | undefined;
  /** The connect form's failure and email, when the page answers a connect attempt (F5). */
  connect?: { failure: ConnectFailure; email?: string | undefined } | undefined;
  /** The account object's status, for «Something went wrong» when the state has no page. */
  unavailableStatus?: number | undefined;
  /** The reconnect dialog over E9a: the stored AimHarder email and the failure of the attempt it answers. */
  reconnect?: { email: string; failure?: PasswordFailure | undefined } | undefined;
  /** The page Language and Theme return to, when it is not this one. */
  returnTo?: string | undefined;
};

/** Who the tab is drawn for: the connect form carries the participant; `appsWaiting` when an AI app is authorized. */
type Viewer = { participant: string; appsWaiting: boolean };

/** The connection tab in the state the account object reported. */
function connectionPage(request: Request, viewer: Viewer, outcome: Outcome, options: ConnectionPageOptions = {}): Response {
  const { locale } = preferencesOf(request);
  const t = aimharderConnection(locale);
  const notice = options.notice ?? '';
  let description: string | undefined;
  let body: string;
  let settings = false;
  if (outcome.status === 'connected' || outcome.status === 'selection-required') {
    settings = true;
    const again = outcome.status === 'selection-required' ? message({ tone: 'warning', title: t.gymAgainTitle, body: t.gymAgainBody }) : '';
    body = `${notice}${again}${settingsForm(t, outcome, options.submitted, options.gymError)}${manageSections(t)}`;
  } else if (outcome.status === 'not-connected') {
    // F5: the note sits under the title. With an AI app authorized, the index's explanation too:
    // on wide screens this tab is where Settings opens, so it is the only place to read it.
    description = t.aiAppsStay;
    const s = firstSetup(locale);
    const waiting = viewer.appsWaiting ? message({ tone: 'warning', title: s.attentionTitle, body: s.notConnectedBody }) : '';
    body = `${waiting}${connectForm(locale, { participant: viewer.participant, email: options.connect?.email, failure: options.connect?.failure })}`;
  } else {
    // E9: only the repair actions. The settings form is not offered: nothing could be saved until AimHarder accepts the sign-in again; the stored preferences stay.
    // A safe code means the account object reached a stored connection, so the repair actions stay
    // even when no designed state applies (an unreadable answer, a refusal): the generic error then.
    // Without a code the service itself failed and cannot tell whether a connection exists.
    if (!outcome.error?.code) return somethingWentWrong(request, 'settings', options.status ?? options.unavailableStatus ?? 503);
    const failure = connectFailure(outcome);
    // E9a: its action opens the reconnect dialog, which the page draws over itself unless the person chose «Not now».
    const state = failure === 'rejected' ? message({ tone: 'warning', title: t.signInRejectedTitle, bodyHtml: link(t.reconnect, '/aimharder/reconnect') })
      : failure === 'no-gym' ? message({ tone: 'error', title: t.noGymTitle, body: t.noGymBody })
      : failure === 'unavailable' ? message({ tone: 'warning', title: t.notRespondingTitle, body: t.notRespondingBody })
      : message({ tone: 'error', title: common(locale).somethingWentWrong, body: t.notRespondingBody });
    body = `${notice}${state}${manageSections(t)}`;
  }
  const layer = options.reconnect && reconnectLayer(locale, options.reconnect.email, { participant: viewer.participant, later: '/aimharder?later=1', failure: options.reconnect.failure });
  return page(request, { title: layer ? layer.title : t.title, description, status: options.status, layout: 'settings', tab: 'aimharder', returnTo: options.returnTo ?? (request.method === 'GET' ? undefined : '/aimharder'), body, layer, scripts: settings ? ['pending.js'] : undefined });
}

/** E9a as the account object remembers it, for the reconnect dialog's own address and its answers, drawn without asking AimHarder. */
const rememberedRejection: Outcome = { status: 'authentication-required', error: { code: 'AUTHENTICATION_FAILED' } };

/** A sub-page of the connection tab: Back, its title and one line, then `content`. */
function subPage(request: Request, title: string, intro: string, content: string, status?: number): Response {
  return page(request, { title, description: intro, status, layout: 'settings', tab: 'aimharder', back: { href: '/aimharder' }, returnTo: request.method === 'GET' ? undefined : new URL(request.url).pathname.replace(/^\/portal/, ''),
    body: content });
}

/** E11: replace the connection with another AimHarder account, verified first. */
function replacePage(request: Request, email?: string, failure?: ConnectFailure, status?: number): Response {
  const t = aimharderConnection(preferencesOf(request).locale);
  const notice = failure === 'unavailable' ? message({ tone: 'error', title: t.accountNotReplaced, body: t.notRespondingNothingChanged })
    : failure === 'no-gym' ? message({ tone: 'error', title: t.noGymTitle, body: t.noGymBody })
    : failure === 'already-connected' || failure === 'not-saved' ? message({ tone: 'error', title: t.accountNotReplaced, body: t.nothingChanged }) : '';
  const fields = `${textField({ label: t.aimharderEmail, name: 'username', id: 'replace-username', type: 'email', required: true, autocomplete: 'off', maxlength: 512, value: email })}${textField({ label: t.aimharderPassword, name: 'password', id: 'replace-password', type: 'password', required: true, autocomplete: 'off', maxlength: 4096, error: failure === 'rejected' ? t.emailAndPasswordRejected : undefined })}`;
  return subPage(request, t.replace, t.replaceIntro, `${notice}${form('/portal/aimharder/replace', `${fields}${endActions(button({ label: t.replaceAction }))}`)}`, status);
}

/** F4: the disconnect confirmation, a layer over the connection tab's actions (inert beneath it; drawn without asking AimHarder). */
function disconnectPage(request: Request): Response {
  const t = aimharderConnection(preferencesOf(request).locale);
  return page(request, { title: t.disconnectQuestion, layout: 'settings', tab: 'aimharder', body: manageSections(t),
    layer: { kind: 'destructive', title: t.disconnectQuestion, body: t.disconnectBody, confirm: { label: t.disconnectConfirm, action: '/portal/aimharder/disconnect' }, cancel: { label: t.cancel, href: '/aimharder' } } });
}

/** Only the private account object's known envelope is classified. Failure to
 * observe it must never change the original API response or portal behavior. */
async function observeAccountResponse(env:HostedEnvironment,response:Response){
  if(!env.TELEMETRY || response.ok)return;
  try{
    const envelope=await response.clone().json() as Record<string,unknown>;
    env.TELEMETRY.httpOutcome(classifyAccountContext(envelope,response.status));
  }catch{env.TELEMETRY.httpOutcome({outcome:'unclassified'});}
}
async function boundedText(request: Request): Promise<string> {
  if (Number(request.headers.get('content-length') ?? 0) > 16_384 || !request.body) throw new Error('Invalid body');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16_384) { await reader.cancel(); throw new Error('Invalid body'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder().decode(bytes);
}

const seeOther = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });

const pagePaths = ['/aimharder', '/aimharder/reconnect', '/aimharder/replace', '/aimharder/disconnect'];
const routes = ['/api/portal/aimharder', '/api/portal/aimharder/settings', '/portal/aimharder', '/portal/aimharder/settings', '/api/portal/aimharder/replace', '/portal/aimharder/replace', '/api/portal/aimharder/disconnect', '/portal/aimharder/disconnect', '/api/portal/aimharder/password', '/portal/aimharder/password', ...pagePaths];

export async function handleAimHarderSettings(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!routes.includes(path)) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  const actor = session && await participant(env, session.user.id);
  if (!session || !actor) return Response.json({ status: 'unauthorized' }, { status: session ? 403 : 401 });
  readBy(request, actor);
  if (!['GET', 'POST'].includes(request.method) || request.method === 'GET' && path !== '/api/portal/aimharder' && !pagePaths.includes(path) || request.method === 'POST' && pagePaths.includes(path)) return new Response(null, { status: 405 });
  if (request.method === 'POST' && request.headers.get('origin') !== new URL(env.BASE_URL).origin) return Response.json({ status: 'forbidden' }, { status: 403 });
  const subject = session.user.id;
  const operation = async (body: object) => {
    const response = await accountOperation(env, subject, body).then(result => new Response(result.body, result));
    await observeAccountResponse(env, response);
    response.headers.set('cache-control', 'no-store');
    return response;
  };
  /** The reconnect dialog for a status that is a rejection: the stored email, read without asking AimHarder. */
  const reconnectFor = async (outcome: Outcome) => {
    if (connectFailure(outcome) !== 'rejected') return undefined;
    const stored = await (await operation({ kind: 'stored' })).json() as Outcome;
    return stored.status === 'stored' && stored.aimharderEmail ? { email: stored.aimharderEmail } : undefined;
  };
  /** The connection tab for this participant; with no connection, it says so when an AI app is waiting for one. */
  const show = async (outcome: Outcome, options: ConnectionPageOptions = {}) =>
    connectionPage(request, { participant: subject, appsWaiting: outcome.status === 'not-connected' && await hasAuthorizedApps(env, subject) }, outcome, options);
  const kind = path.endsWith('/settings') ? 'settings' : path.endsWith('/replace') ? 'replace' : path.endsWith('/disconnect') ? 'disconnect' : path.endsWith('/password') ? 'password' : 'connect';
  if (request.method === 'POST') {
    let value: unknown;
    let fields = new URLSearchParams();
    try {
      const text = await boundedText(request);
      if (path.startsWith('/portal/')) {
        fields = new URLSearchParams(text);
        value = kind === 'password' ? {password:fields.get('password')} : kind === 'disconnect' ? {} : { ...(kind === 'settings' ? {} : { username: fields.get('username'), password: fields.get('password') }), ...(fields.get('defaultGym') ? { defaultGym: fields.get('defaultGym') } : {}), ...(fields.has('bookingConfirmationPresent') ? { requireBookingConfirmation: !fields.has('requireBookingConfirmation') ? false : fields.get('requireBookingConfirmation') === 'true' ? true : null } : {}), ...(fields.has('publicationConfirmationPresent') ? { requirePublicationConfirmation: !fields.has('requirePublicationConfirmation') ? false : fields.get('requirePublicationConfirmation') === 'true' ? true : null } : {}) };
      } else value = JSON.parse(text);
    } catch { return Response.json({ status: 'invalid-settings' }, { status: 400 }); }
    // The connect form and the reconnect dialog name the participant they were drawn for: a form
    // left open while another person signed in on this browser sends nothing and starts again.
    if ((path === '/portal/aimharder' || path === '/portal/aimharder/password') && fields.get('participant') !== subject) return seeOther('/');
    // First setup's forms (D1, D3) name their step; where they lead is decided here from what is
    // stored, so a form from an old tab whose step is over saves nothing and goes to the current one.
    const setup = path.startsWith('/portal/') ? fields.get('setup') : null;
    let setupView: ConnectStep | undefined;
    if (setup === 'connect' || setup === 'gym') {
      const now = await setupStep(env, subject);
      const current = setup === 'connect' ? kind === 'connect' && now.kind === 'connect' : kind === 'settings' && now.kind === 'app' && now.severalGyms;
      if (!current) return seeOther(stepPath[now.kind]);
      setupView = setup === 'connect' ? { current: 1, total: 2 } : { current: 2, total: 3 };
    }
    if (kind === 'settings' && setupView && !fields.get('defaultGym')) {
      // D3 without a choice: nothing is sent, the field says what is missing.
      const current = await (await operation({ kind: 'status' })).json() as Outcome;
      return gymPage(request, { step: setupView, gyms: current.gyms, error: true, status: 400 });
    }
    const result = await operation({ kind, input: value });
    if (path.startsWith('/api/')) return result;
    const outcome = await result.json() as Outcome;
    const t = aimharderConnection(preferencesOf(request).locale);
    const saved = (title: string) => show(outcome, { notice: message({ tone: 'success', title }) });
    switch (kind) {
      case 'connect': {
        if (result.ok) return seeOther(setupView ? '/setup/connected' : '/aimharder');
        const failure = connectFailure(outcome);
        const email = fields.get('username') ?? undefined;
        if (!setupView) return show({ status: 'not-connected' }, { status: result.status, connect: { failure, email } });
        // First setup: D1 again, at its step.
        return page(request, { title: t.connectTitle, heading: false, status: result.status, returnTo: '/setup',
          body: connectForm(preferencesOf(request).locale, { participant: subject, email, failure, setup: setupView }) });
      }
      case 'settings': {
        if (setupView) {
          // D3 saved: on to the next step. Not saved: D3 again with the choice and the reason.
          if (result.ok && outcome.status === 'connected') return seeOther('/setup/app');
          const current = await (await operation({ kind: 'status' })).json() as Outcome;
          return gymPage(request, { step: setupView, gyms: current.gyms, selected: fields.get('defaultGym') ?? undefined, status: result.status,
            notice: message({ tone: 'error', title: t.notSavedTitle, body: t.nothingSaved }) });
        }
        if (result.ok) return saved(t.saved);
        const submitted = { defaultGym: fields.get('defaultGym') || undefined, policy: { bookingCreation: fields.get('requireBookingConfirmation') === 'true', activityPublication: fields.get('requirePublicationConfirmation') === 'true' } };
        if (outcome.status === 'default-gym-required') return show({ ...outcome, status: 'selection-required' }, { status: result.status, submitted, gymError: true });
        // Show the connection as it is now, with what the person chose and the reason nothing was saved;
        // when AimHarder has just rejected the sign-in, with the reconnect dialog over it.
        const current = await (await operation({ kind: 'status' })).json() as Outcome;
        return show(current, { status: result.status, submitted, notice: message({ tone: 'error', title: t.notSavedTitle, body: t.nothingSaved }), reconnect: await reconnectFor(current) });
      }
      case 'password': {
        if (result.ok) return saved(t.passwordUpdated);
        const stored = await (await operation({ kind: 'stored' })).json() as Outcome;
        if (stored.status !== 'stored' || !stored.aimharderEmail) return somethingWentWrong(request, 'settings', result.status);
        const reason = connectFailure(outcome);
        const failure: PasswordFailure = reason === 'rejected' || reason === 'unavailable' ? reason : 'not-changed';
        // Said inside the dialog, over the connection page, where a success lands too. The dialog
        // says AimHarder rejected the stored sign-in, so it is drawn only while that is what the
        // account remembers; otherwise the connection as it is now, with the result on top.
        if (stored.signInRejected) return show(rememberedRejection, { status: result.status, reconnect: { email: stored.aimharderEmail, failure }, returnTo: '/aimharder/reconnect' });
        const current = await (await operation({ kind: 'status' })).json() as Outcome;
        return show(current, { status: result.status, notice: message({ tone: 'error', title: t.passwordNotUpdated, body: passwordFailureReason(t, failure) }) });
      }
      case 'replace':
        if (result.ok) return saved(t.accountReplaced);
        return replacePage(request, fields.get('username') ?? undefined, connectFailure(outcome), result.status);
      default:
        if (result.ok) return seeOther('/aimharder');
        return somethingWentWrong(request, 'settings', result.status);
    }
  }
  if (path === '/api/portal/aimharder') return operation({ kind: 'status' });
  const later = url.searchParams.get('later') === '1';
  if (path === '/aimharder') {
    const result = await operation({ kind: 'status' });
    const outcome = await result.json() as Outcome;
    // Only a real rejection opens the dialog: never a timeout, a refusal or an unreadable answer.
    return show(outcome, { unavailableStatus: result.ok ? undefined : result.status, reconnect: later ? undefined : await reconnectFor(outcome) });
  }
  // Sub-pages read only the stored connection; they do not contact AimHarder.
  const result = await operation({ kind: 'stored' });
  const stored = await result.json() as Outcome;
  if (stored.status === 'not-connected') return seeOther('/aimharder');
  // Disconnect needs no stored email: a connection that cannot be read can still be removed.
  if (path === '/aimharder/disconnect') return disconnectPage(request);
  // The dialog's own address: only while AimHarder's last answer to the stored sign-in was a rejection.
  if (path === '/aimharder/reconnect') {
    if (stored.status !== 'stored' || !stored.aimharderEmail || !stored.signInRejected) return seeOther('/aimharder');
    return show(rememberedRejection, { reconnect: { email: stored.aimharderEmail } });
  }
  if (stored.status !== 'stored' || !stored.aimharderEmail) return somethingWentWrong(request, 'settings', result.ok ? 503 : result.status);
  return replacePage(request);
}

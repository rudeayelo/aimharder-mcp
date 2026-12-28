/**
 * Account (Settings › Account): the AimHarder email, the default gym and the
 * confirmation preferences, signing out and the deletion confirmation. The
 * default gym form is also first setup's gym step.
 *
 * There is nothing to connect, replace or update here: signing in with
 * AimHarder saves the connection. When it needs attention the page says why
 * and keeps signing out and deleting the account at hand.
 *
 * Every state comes from the status the account object answers and, where two
 * states share a status, from its safe error code; messages are never parsed.
 * A result («Settings saved») is the page answering the form itself, so no URL
 * can show a success that did not happen.
 */
import { classifyAccountContext } from './telemetry.js';
import type { Gym } from '../../src/client.js';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { participant } from './admission.js';
import { accountOperation } from './account-connection.js';
import { setupStep, stepPath, type Step } from './setup-step.js';
import { account } from './messages/account.js';
import { common } from './messages/common.js';
import { firstSetup } from './messages/first-setup.js';
import { escape, hiddenFields } from './ui/html.js';
import { button, checkbox, dangerGroup, detailRow, form, link, message, pageHead, select, settingsGroup, stepIndicator, switchRow } from './ui/components.js';
import { page, readBy } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

type Text = ReturnType<typeof account>;
type Policy = { bookingCreation: boolean; activityPublication: boolean };
type Outcome = { status: string; gyms?: Gym[]; selectedGym?: Gym; writeConfirmationPolicy?: Policy; aimharderEmail?: string; error?: { code?: string } };

/** A form's buttons at the end of the column (the foundation's end cluster). */
const endActions = (content: string) => `<div class="cluster cluster--end">${content}</div>`;
const seeOther = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });

/** The default gym select of Account and of first setup: with nothing selected, a disabled first option asks for one. */
function defaultGymSelect(t: Text, gyms: Gym[], options: { selected?: string | undefined; error?: boolean | undefined; helper?: string | undefined }): string {
  const { selected } = options;
  return select({ label: t.defaultGym, name: 'defaultGym', required: true, helper: options.error ? undefined : options.helper, error: options.error ? t.chooseGymToContinue : undefined,
    options: [...(selected ? [] : [{ value: '', label: t.chooseGym, selected: true, disabled: true }]), ...gyms.map(gym => ({ value: gym.id, label: gym.name, selected: gym.id === selected }))] });
}

/**
 * First setup's gym step. It only changes the default the first sign-in
 * already saved (the first gym), so leaving here is safe. Nothing is
 * preselected, and Continue without a choice is answered with the field's
 * error. Without the gyms (AimHarder did not answer) the page says so and
 * goes on to the next step.
 */
export function gymPage(request: Request, options: { step: Step; gyms?: Gym[] | undefined; selected?: string | undefined; error?: boolean | undefined; notice?: string | undefined; status?: number | undefined }): Response {
  const { locale } = preferencesOf(request);
  const t = account(locale);
  const s = firstSetup(locale);
  const fields = options.gyms ? form('/portal/aimharder/settings', `${hiddenFields({ setup: 'gym' })}${defaultGymSelect(t, options.gyms, { selected: options.selected, error: options.error })}${button({ label: s.continue, block: true })}`, { pending: true, novalidate: true })
    : link(s.continue, '/setup/app');
  const notice = options.notice ?? (options.gyms ? '' : message({ tone: 'warning', title: t.notRespondingTitle, body: t.notRespondingBody }));
  return page(request, { title: s.gymTitle, heading: false, status: options.status, returnTo: '/setup/gym', scripts: options.gyms ? ['pending.js'] : undefined,
    body: `${stepIndicator(options.step.current, options.step.total, locale)}${notice}${pageHead(s.gymTitle, s.gymLater)}${fields}` });
}

type Submitted = { defaultGym?: string | undefined; policy?: Policy | undefined };

/**
 * The settings form. `submitted` keeps what the person chose when a save did
 * not go through. With one gym there is nothing to choose: no select, and the
 * form sends no default gym. When the saved default is gone the select stays
 * even with one gym.
 */
function settingsForm(t: Text, outcome: Outcome, submitted: Submitted = {}, gymError = false): string {
  const gyms = outcome.gyms ?? [];
  const chosen = submitted.defaultGym ?? outcome.selectedGym?.id;
  const selected = gyms.some(gym => gym.id === chosen) ? chosen : undefined;
  const policy = submitted.policy ?? outcome.writeConfirmationPolicy ?? { bookingCreation: true, activityPublication: true };
  const soleGym = outcome.status === 'connected' && gyms.length === 1 && !gymError;
  const gymSelect = soleGym ? '' : defaultGymSelect(t, gyms, { selected, error: gymError, helper: t.defaultGymHelper });
  const confirmations = settingsGroup({ title: t.confirmations, description: t.confirmationsNote,
    content: `${switchRow({ label: t.confirmBooking, name: 'requireBookingConfirmation', checked: policy.bookingCreation })}${switchRow({ label: t.confirmPublication, name: 'requirePublicationConfirmation', checked: policy.activityPublication })}` });
  return form('/portal/aimharder/settings', `${hiddenFields({ bookingConfirmationPresent: '1', publicationConfirmationPresent: '1' })}${aimharderGroup(t, outcome.aimharderEmail, gymSelect)}${confirmations}${endActions(button({ label: t.save }))}`, { className: 'form form--sections', pending: true });
}
const aimharderGroup = (t: Text, email = '', gymSelect = '') =>
  email || gymSelect ? settingsGroup({ title: t.aimharder, content: `${email ? detailRow(t.email, email) : ''}${gymSelect}` }) : '';

/** Why the gym and confirmation settings are not offered: nothing could be saved until AimHarder answers for this account again. */
function attention(request: Request, code: string | undefined): string {
  const { locale } = preferencesOf(request);
  const t = account(locale);
  if (code === 'AUTHENTICATION_FAILED') return needsAttention(request);
  if (code === 'NO_ACCESSIBLE_GYMS' || code === 'UNSUPPORTED_MEMBERSHIP') return message({ tone: 'error', title: t.noGymTitle, body: t.noGymBody });
  if (code === 'REQUEST_FAILED') return message({ tone: 'warning', title: t.notRespondingTitle, body: t.notRespondingBody });
  return message({ tone: 'error', title: common(locale).somethingWentWrong, body: t.notRespondingBody });
}
/** AimHarder rejected the saved password: `/` asks for the current one. */
export function needsAttention(request: Request): string {
  const t = account(preferencesOf(request).locale);
  return message({ tone: 'warning', title: t.attentionTitle, bodyHtml: `<p>${escape(t.attentionBody)}</p>${link(t.signInAgain, '/')}` });
}

/** The Account page around what belongs to the current state. */
function accountPage(request: Request, content: string, options: { status?: number | undefined; settings?: boolean } = {}): Response {
  const t = account(preferencesOf(request).locale);
  return page(request, { title: t.account, layout: 'settings', tab: 'account', status: options.status, returnTo: '/account', scripts: options.settings ? ['pending.js'] : undefined, body: `${content}${leaving(t)}` });
}
/** Signing out and deleting the account, in every state. */
const leaving = (t: Text) =>
  `<form class="cluster cluster--end" method="post" action="/portal/sign-out">${button({ label: t.signOut, tone: 'secondary', compact: true, leadingIcon: 'log-out' })}</form>`
  + dangerGroup({ title: t.deleteAccount, id: 'delete-account', description: t.deleteAccountBody, actionHtml: button({ label: t.deleteAccount, tone: 'destructive', compact: true, href: '/account/delete' }) });

/** The deletion confirmation, a layer over the page's actions, drawn without asking AimHarder. A refused form (`unconfirmed`) shows the error on its checkbox. */
export function deletionConfirmation(request: Request, options: { unconfirmed?: boolean } = {}): Response {
  const t = account(preferencesOf(request).locale);
  return page(request, { title: t.deleteTitle, layout: 'settings', tab: 'account', status: options.unconfirmed ? 400 : 200, returnTo: '/account/delete', body: leaving(t), layer: {
    kind: 'destructive', title: t.deleteTitle, body: t.deleteAccountBody,
    confirm: { label: t.deleteAccount, action: '/portal/account/delete', fieldsHtml: checkbox({ label: t.confirmDeletion, name: 'confirmed', value: 'true', required: true, error: options.unconfirmed ? t.confirmDeletionRequired : undefined }) },
    cancel: { label: t.cancel, href: '/account' },
  } });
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

const routes: Record<string, 'GET' | 'POST'> = { '/account': 'GET', '/account/delete': 'GET', '/api/portal/aimharder': 'GET', '/api/portal/aimharder/settings': 'POST', '/portal/aimharder/settings': 'POST' };

export async function handleAccount(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const method = Object.hasOwn(routes, path) ? routes[path] : undefined;
  if (!method) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  const actor = session && await participant(env, session.user.id);
  if (!actor) return Response.json({ status: 'unauthorized' }, { status: session ? 403 : 401 });
  readBy(request, actor);
  if (request.method !== method) return new Response(null, { status: 405 });
  if (method === 'POST' && request.headers.get('origin') !== new URL(env.BASE_URL).origin) return Response.json({ status: 'forbidden' }, { status: 403 });
  const t = account(preferencesOf(request).locale);
  const operation = async (body: object) => {
    const response = await accountOperation(env, actor.userId, body).then(result => new Response(result.body, result));
    await observeAccountResponse(env, response);
    response.headers.set('cache-control', 'no-store');
    return response;
  };
  const read = async (body: object) => await (await operation(body)).json() as Outcome;
  /** Account in the state AimHarder reports now, under `notice`. */
  const show = async (options: { notice?: string; status?: number; submitted?: Submitted; outcome?: Outcome; gymError?: boolean } = {}) => {
    const outcome = options.outcome ?? await read({ kind: 'status' });
    const { notice = '', status } = options;
    if (outcome.status === 'connected' || outcome.status === 'selection-required') {
      const again = outcome.status === 'selection-required' ? message({ tone: 'warning', title: t.gymAgainTitle, body: t.gymAgainBody }) : '';
      return accountPage(request, `${notice}${again}${settingsForm(t, outcome, options.submitted, options.gymError)}`, { status, settings: true });
    }
    const stored = await read({ kind: 'stored' });
    return accountPage(request, `${notice}${attention(request, outcome.error?.code)}${aimharderGroup(t, stored.aimharderEmail)}`, { status });
  };

  if (path === '/api/portal/aimharder') return operation({ kind: 'status' });
  if (path === '/account') return show();
  if (path === '/account/delete') return deletionConfirmation(request);

  const browser = path.startsWith('/portal/');
  let value: unknown;
  let fields = new URLSearchParams();
  try {
    const text = await boundedText(request);
    if (browser) {
      fields = new URLSearchParams(text);
      // A switch that is off sends nothing: the form says it was there. Any other value is refused.
      const confirmation = (present: string, name: string) => fields.has(present) ? { [name]: !fields.has(name) ? false : fields.get(name) === 'true' ? true : null } : {};
      value = { ...(fields.get('defaultGym') ? { defaultGym: fields.get('defaultGym') } : {}), ...confirmation('bookingConfirmationPresent', 'requireBookingConfirmation'), ...confirmation('publicationConfirmationPresent', 'requirePublicationConfirmation') };
    } else value = JSON.parse(text);
  } catch { return Response.json({ status: 'invalid-settings' }, { status: 400 }); }

  const notSaved = message({ tone: 'error', title: t.notSavedTitle, body: t.nothingSaved });
  // First setup's gym form: from an old tab whose step is over it saves nothing and goes to the current one.
  if (browser && fields.get('setup') === 'gym') {
    const now = await setupStep(env, actor.userId);
    if (now.kind !== 'app' || !now.severalGyms) return seeOther(stepPath(now));
    const step: Step = { current: 1, total: 2 };
    if (!fields.get('defaultGym')) return gymPage(request, { step, gyms: (await read({ kind: 'status' })).gyms, error: true, status: 400 });
    const result = await operation({ kind: 'settings', input: value });
    if (result.ok) return seeOther('/setup/app');
    return gymPage(request, { step, gyms: (await read({ kind: 'status' })).gyms, selected: fields.get('defaultGym') ?? undefined, status: result.status, notice: notSaved });
  }
  const result = await operation({ kind: 'settings', input: value });
  if (!browser) return result;
  const outcome = await result.json() as Outcome;
  if (result.ok) return show({ outcome, notice: message({ tone: 'success', title: t.saved }) });
  const submitted = { defaultGym: fields.get('defaultGym') || undefined, policy: { bookingCreation: fields.get('requireBookingConfirmation') === 'true', activityPublication: fields.get('requirePublicationConfirmation') === 'true' } };
  if (outcome.status === 'default-gym-required') return show({ outcome: { ...outcome, status: 'selection-required' }, status: result.status, submitted, gymError: true });
  // The account as it is now, with what the person chose and the reason nothing was saved.
  return show({ status: result.status, submitted, notice: notSaved });
}

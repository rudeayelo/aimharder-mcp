import { classifyAccountContext } from './telemetry.js';
import type { Gym } from '../../src/client.js';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { participant } from './admission.js';
import { accountOperation } from './account-connection.js';
import { aimharderConnection } from './messages/aimharder-connection.js';
import { escape, hiddenFields } from './ui/html.js';
import { button, form, link, message, select, settingsGroup, switchRow, textField } from './ui/components.js';
import { page } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

type Text = ReturnType<typeof aimharderConnection>;

/** Only the private account object's known envelope is classified. Failure to
 * observe it must never change the original API response or portal behavior. */
async function observeAccountResponse(env:HostedEnvironment,response:Response){
  if(!env.TELEMETRY || response.ok)return;
  try{
    const envelope=await response.clone().json() as Record<string,unknown>;
    env.TELEMETRY.httpOutcome(classifyAccountContext(envelope,response.status));
  }catch{env.TELEMETRY.httpOutcome({outcome:'unclassified'});}
}
/** The label of a connection state; the API identifier itself is never shown. */
function stateLabel(t: Text, status: string): string {
  return Object.hasOwn(t.states, status) ? t.states[status as keyof Text['states']] : t.states.unverified;
}
function replacementForm(t: Text): string {
  return settingsGroup({ title: t.updatePassword, content: `<div class="prose"><p>${escape(t.updatePasswordBody)}</p></div>${form('/portal/aimharder/password', `${textField({ label: t.newPassword, name: 'password', id: 'update-password', type: 'password', required: true, autocomplete: 'off', maxlength: 4096 })}${button({ label: t.updatePassword, tone: 'secondary' })}`)}` })
    + settingsGroup({ title: t.replace, content: `<div class="prose"><p>${escape(t.replaceBody)}</p></div>${form('/portal/aimharder/replace', `${textField({ label: t.newEmail, name: 'username', id: 'replace-username', type: 'email', required: true, autocomplete: 'off', maxlength: 512 })}${textField({ label: t.newPassword, name: 'password', id: 'replace-password', type: 'password', required: true, autocomplete: 'off', maxlength: 4096 })}${button({ label: t.replace, tone: 'secondary' })}`)}` })
    + settingsGroup({ title: t.disconnect, content: `<div class="prose"><p>${escape(t.disconnectBody)}</p></div>${form('/portal/aimharder/disconnect', button({ label: t.disconnect, tone: 'destructive' }))}` });
}
function settingsForm(t: Text, gyms: Gym[], connected: boolean, selected?: string, replacing = false, policy = { bookingCreation: true, activityPublication: true }): string {
  const credentials = connected ? '' : `${textField({ label: t.email, name: 'username', type: 'email', required: true, autocomplete: 'off', maxlength: 512 })}${textField({ label: t.password, name: 'password', type: 'password', required: true, autocomplete: 'off', maxlength: 4096 })}`;
  const gymFields = gyms.length ? `${select({ label: t.defaultGym, name: 'defaultGym', required: true, options: [...(selected ? [] : [{ value: '', label: t.chooseGym, selected: true, disabled: true }]), ...gyms.map(gym => ({ value: gym.id, label: t.gym(gym.name, gym.id), selected: gym.id === selected }))] })}` : '';
  const confirmations = `${hiddenFields({ bookingConfirmationPresent: '1', publicationConfirmationPresent: '1' })}<div class="group-body">${switchRow({ label: t.confirmBooking, name: 'requireBookingConfirmation', checked: policy.bookingCreation })}${switchRow({ label: t.confirmPublication, name: 'requirePublicationConfirmation', checked: policy.activityPublication })}</div><p class="field-helper">${escape(t.preferencesNote)}</p>`;
  return form(`/portal/aimharder${connected ? '/settings' : replacing ? '/replace' : ''}`, `${credentials}${gymFields}${confirmations}${button({ label: connected ? t.save : replacing ? t.replace : t.connect })}`);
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
export async function handleAimHarderSettings(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (!['/api/portal/aimharder', '/api/portal/aimharder/settings', '/aimharder', '/portal/aimharder', '/portal/aimharder/settings', '/api/portal/aimharder/replace', '/portal/aimharder/replace', '/api/portal/aimharder/disconnect', '/portal/aimharder/disconnect', '/api/portal/aimharder/password', '/portal/aimharder/password'].includes(path)) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !await participant(env, session.user.id)) return Response.json({ status: 'unauthorized' }, { status: session ? 403 : 401 });
  if (!['GET', 'POST'].includes(request.method) || request.method === 'GET' && path !== '/api/portal/aimharder' && path !== '/aimharder') return new Response(null, { status: 405 });
  if (request.method === 'POST' && request.headers.get('origin') !== new URL(env.BASE_URL).origin) return Response.json({ status: 'forbidden' }, { status: 403 });
  if (request.method === 'POST') {
    let value: unknown;
    try {
      const text = await boundedText(request);
      if (path.startsWith('/portal/')) {
        const form = new URLSearchParams(text);
        value = path.endsWith('/password') ? {password:form.get('password')} : path.endsWith('/disconnect') ? {} : { ...(path.endsWith('/settings') ? {} : { username: form.get('username'), password: form.get('password') }), ...(form.get('defaultGym') ? { defaultGym: form.get('defaultGym') } : {}), ...(form.has('bookingConfirmationPresent') ? { requireBookingConfirmation: !form.has('requireBookingConfirmation') ? false : form.get('requireBookingConfirmation') === 'true' ? true : null } : {}), ...(form.has('publicationConfirmationPresent') ? { requirePublicationConfirmation: !form.has('requirePublicationConfirmation') ? false : form.get('requirePublicationConfirmation') === 'true' ? true : null } : {}) };
      } else value = JSON.parse(text);
    } catch { return Response.json({ status: 'invalid-settings' }, { status: 400 }); }
    const result = await accountOperation(env, session.user.id, { kind: path.endsWith('/settings') ? 'settings' : path.endsWith('/replace') ? 'replace' : path.endsWith('/disconnect') ? 'disconnect' : path.endsWith('/password') ? 'password' : 'connect', input: value }).then(response => new Response(response.body, response));
    await observeAccountResponse(env,result);
    result.headers.set('cache-control', 'no-store');
    if (path.startsWith('/api/')) return result;
    if (result.ok) return new Response(null, { status: 303, headers: { location: '/aimharder', 'cache-control': 'no-store' } });
    const outcome = await result.json() as { status: string; gyms?: Gym[]; writeConfirmationPolicy?: { bookingCreation: boolean; activityPublication: boolean } };
    const retainedConnection = path.endsWith('/settings');
    const t = aimharderConnection(preferencesOf(request).locale);
    return page(request, { title: t.notSaved, status: result.status, layout: 'settings', tab: 'aimharder', returnTo: '/aimharder', body: outcome.status === 'default-gym-required'
      ? `${message({ tone: 'warning', body: retainedConnection ? t.selectGymRetained : t.selectGymResubmit })}${settingsForm(t, outcome.gyms ?? [], retainedConnection, undefined, path.endsWith('/replace'), outcome.writeConfirmationPolicy ?? { bookingCreation: true, activityPublication: true })}`
      : `${message({ tone: 'error', body: t.checkCredentials })}${link(t.connectionSettings, '/aimharder')}` });
  }
  const result = await accountOperation(env, session.user.id, { kind: 'status' }).then(response => new Response(response.body, response));
  await observeAccountResponse(env,result);
  result.headers.set('cache-control', 'no-store');
  if (path === '/api/portal/aimharder') return result;
  const outcome = await result.json() as { status: string; gyms?: Gym[]; selectedGym?: Gym; writeConfirmationPolicy?: { bookingCreation: boolean; activityPublication: boolean } };
  const t = aimharderConnection(preferencesOf(request).locale);
  return page(request, { title: t.title, layout: 'settings', tab: 'aimharder', body: `<p>${escape(t.status(stateLabel(t, outcome.status)))}</p>${outcome.gyms ? `<ul class="prose">${outcome.gyms.map(gym => `<li>${escape(t.gym(gym.name, gym.id))}</li>`).join('')}</ul>` : ''}${outcome.status === 'selection-required' ? message({ tone: 'warning', body: t.membershipsChanged }) : ''}${outcome.status === 'connected' || outcome.status === 'selection-required' ? settingsForm(t, outcome.gyms ?? [], true, outcome.selectedGym?.id, false, outcome.writeConfirmationPolicy ?? { bookingCreation: true, activityPublication: true }) + replacementForm(t) : outcome.status === 'not-connected' ? `<p>${escape(t.credentialsNote)}</p>${settingsForm(t, [], false)}` : message({ tone: 'error', body: t.notVerified }) + replacementForm(t)}` });
}

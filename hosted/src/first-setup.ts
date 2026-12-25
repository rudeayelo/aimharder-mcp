/**
 * First setup and the Settings index (#112): connect AimHarder (D1) and its
 * success (D1 success), the default gym with several gyms (D3), choosing the
 * AI app and its guide (D5, D6), the Settings index with its notice, and the
 * celebration over it after the first authorized app (D15).
 *
 * `setupStep` is the one rule for where a signed-in person belongs, read from
 * what is stored and never from AimHarder: a person who ever authorized an AI
 * app is in Settings; anyone else is in onboarding, at D1 without an
 * AimHarder connection and at D5 with one. Sign-in and Google land on `/`,
 * which asks it; so do the connect form's destination and every onboarding
 * page, which send a person who is somewhere else to their step. An AI app's
 * signed request never passes through here: sign-in resumes it first.
 */
import type { Gym } from '../../src/client.js';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { participant } from './admission.js';
import { accountOperation } from './account-connection.js';
import { aiAppList, aiAppNames, chooseAppContent, guideContent, type AiApp } from './ai-apps.js';
import { connectForm, gymPage } from './aimharder-settings.js';
import { celebrating, celebrationCookieHeader, latestAuthorizedApp } from './connections.js';
import { aiApps } from './messages/ai-apps.js';
import { administration } from './messages/administration.js';
import { aimharderConnection } from './messages/aimharder-connection.js';
import { common } from './messages/common.js';
import { firstSetup } from './messages/first-setup.js';
import { escape } from './ui/html.js';
import { button, link, listRow, message, pageTitle, stepIndicator, textField } from './ui/components.js';
import { assets, page, readBy } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

/** Where a signed-in person belongs now. `severalGyms`: the step count is 3 (with D3) instead of 2. */
export type SetupStep = { kind: 'settings'; connected: boolean } | { kind: 'connect' } | { kind: 'app'; severalGyms: boolean; aimharderEmail: string };

/**
 * The next step, from what is stored. «Ever authorized» is a row in
 * `portal_mcp_grant`: revoking an app marks its row revoked and never deletes
 * it. «Several gyms» is a stored default gym: connecting saves one only when
 * AimHarder returned more than one (#113). Neither asks AimHarder.
 */
export async function setupStep(env: HostedEnvironment, userId: string): Promise<SetupStep> {
  const row = await env.AUTH_DB.prepare(`SELECT EXISTS (SELECT 1 FROM portal_mcp_grant WHERE userId=?1) AS authorized,
    EXISTS (SELECT 1 FROM portal_aimharder_connection WHERE userId=?1) AS connected`).bind(userId).first<{ authorized: number; connected: number }>();
  if (row?.authorized) return { kind: 'settings', connected: Boolean(row.connected) };
  if (!row?.connected) return { kind: 'connect' };
  const stored = await (await accountOperation(env, userId, { kind: 'stored' })).json().catch(() => null) as { status?: string; aimharderEmail?: string; defaultGymSaved?: boolean } | null;
  // A connection the account object cannot read is still a connection: the person stays at D5.
  return { kind: 'app', severalGyms: stored?.defaultGymSaved === true, aimharderEmail: stored?.status === 'stored' ? stored.aimharderEmail ?? '' : '' };
}

const pathOf: Record<SetupStep['kind'], string> = { settings: '/', connect: '/setup', app: '/setup/app' };
const guidePath = (app: AiApp) => `/setup/app/${app}`;
const guides: Record<string, AiApp> = Object.fromEntries(aiAppList.map(app => [guidePath(app), app]));
export const setupPages = ['/setup', '/setup/connected', '/setup/gym', '/setup/app', ...aiAppList.map(guidePath)];

const seeOther = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });

/** How long D1 success stays before the next step: one short sentence, read slowly, then a margin. */
const connectedSeconds = 5;

/**
 * D15: the Kettle, its poster first; celebration.js draws the animated one in
 * the same stage when it can. The stage (the Kettle module's `celebration`
 * camera, 3:4) overhangs the 200 px square the Kettle stands in, upward for
 * the spin's hop.
 */
function kettle(): string {
  return `<div class="layer-image kettle"><div class="kettle-stage" data-kettle="${escape(assets['kettle/kettle-body-32k.sog'] ?? '')}"><img src="${escape(assets['kettle/kettle-poster-celebration.png'] ?? '')}" alt="" width="240" height="320"></div></div>`;
}

/** The Settings index: the notice when AimHarder needs attention, the three entries and, for administrators, Administration (r8 H0). */
async function settingsIndex(request: Request, env: HostedEnvironment, actor: { userId: string; role: string }, connected: boolean): Promise<Response> {
  const { locale } = preferencesOf(request);
  const c = common(locale);
  const s = firstSetup(locale);
  // What is missing is known from what is stored: opening the index never waits for AimHarder.
  const notice = connected ? '' : message({ tone: 'warning', title: s.attentionTitle, bodyHtml: `<p>${escape(s.notConnectedBody)}</p>${link(aimharderConnection(locale).connect, '/aimharder')}` });
  const rows = `<div class="group-body">${listRow({ title: c.aimharderConnection, description: s.aimharderEntry, href: '/aimharder', attention: !connected })}${listRow({ title: c.aiApps, description: s.aiAppsEntry, href: '/connections' })}${listRow({ title: c.account, description: s.accountEntry, href: '/account' })}</div>`;
  const admin = administration(locale);
  // The administration index is a mobile page; on desktop Administration opens on Invitations.
  const wayIn = (href: string, width: string) => `<div class="group-body ${width}">${listRow({ title: admin.administration, description: admin.wayIn, href })}</div>`;
  const administrationGroup = actor.role === 'admin' ? wayIn('/admin', 'narrow-only') + wayIn('/admin/invitations', 'wide-only') : '';
  // D15 once, after the first authorized app, and only when AimHarder is connected: otherwise
  // the notice says what is missing instead of promising answers about the gym.
  const app = connected && celebrating(request) ? await latestAuthorizedApp(env, actor.userId) : null;
  const response = page(request, {
    title: app ? s.appConnected(app) : c.settings, heading: false, layout: 'settings',
    // On wide screens Settings is the AimHarder connection tab; the index opens it before drawing.
    // Not under the celebration, which shows over the index in every width.
    scripts: app ? ['celebration.js'] : ['settings-wide.js'],
    body: `${pageTitle(c.settings, 'visually-hidden')}${notice}${rows}${administrationGroup}`,
    layer: app ? { kind: 'celebration', title: s.appConnected(app), body: s.askAnything, confirm: { label: s.done, href: '/' }, imageHtml: kettle() } : undefined,
  });
  // Shown or not, the celebration is spent: an app authorized before AimHarder was connected is not celebrated later.
  if (celebrating(request)) response.headers.append('set-cookie', celebrationCookieHeader(request, false));
  return response;
}

export async function handleFirstSetup(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method !== 'GET' || (path !== '/' && !setupPages.includes(path))) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  const actor = session && await participant(env, session.user.id);
  // There is no public home: without a session the portal starts at Sign in.
  if (!actor) return seeOther('/sign-in');
  readBy(request, actor);
  const step = await setupStep(env, actor.userId);
  if (path === '/') return step.kind === 'settings' ? settingsIndex(request, env, actor, step.connected) : seeOther(pathOf[step.kind]);

  const { locale } = preferencesOf(request);
  const s = firstSetup(locale);
  const t = aimharderConnection(locale);
  if (path === '/setup') {
    if (step.kind !== 'connect') return seeOther(pathOf[step.kind]);
    // Step 1 of 2: the count is only known once AimHarder answers. A password page: no script.
    return page(request, { title: t.connectTitle, heading: false, body: connectForm(locale, { destination: '/setup/connected', step: { current: 1, total: 2 } }) });
  }
  if (step.kind !== 'app') return seeOther(pathOf[step.kind]);
  const total = step.severalGyms ? 3 : 2;
  const next = step.severalGyms ? '/setup/gym' : '/setup/app';
  // The step after D1 success repeats it for screen readers.
  const announce = url.searchParams.get('connected') === '1' ? s.aimharderConnected : undefined;

  if (path === '/setup/connected') {
    // D1 success, its own page after the form's redirect, so Back never posts the form again.
    // It moves on by a refresh the server sends; the link is for a browser that does not follow it.
    const onward = `${next}?connected=1`;
    const fields = `${textField({ label: t.aimharderEmail, name: 'username', id: 'connect-username', type: 'email', readonly: true, value: step.aimharderEmail, helper: t.aimharderEmailHelper })}${textField({ label: t.aimharderPassword, name: 'password', id: 'connect-password', type: 'password', readonly: true, value: '••••••••••••', autocomplete: 'off' })}`;
    const response = page(request, {
      title: t.connectTitle, heading: false,
      body: `${stepIndicator(1, total, locale)}${pageTitle(t.connectTitle)}<div class="form">${fields}${button({ label: common(locale).connected, success: true, block: true, status: true })}</div>${link(s.continue, onward)}`,
    });
    response.headers.set('refresh', `${connectedSeconds}; url=${onward}`);
    return response;
  }
  if (path === '/setup/gym') {
    if (!step.severalGyms) return seeOther('/setup/app');
    // D3 needs the gyms, which only AimHarder knows; without them the page says so and goes on (the first gym stays the default).
    const result = await accountOperation(env, actor.userId, { kind: 'status' });
    const outcome = await result.json().catch(() => null) as { gyms?: Gym[] } | null;
    return gymPage(request, { step: { current: 2, total }, destination: '/setup/app', gyms: result.ok ? outcome?.gyms : undefined, announce });
  }
  const app = guides[path];
  if (app) return page(request, {
    title: aiApps(locale).guideTitle(aiAppNames[app]), heading: false, layout: 'guide', scripts: ['copy.js'],
    body: guideContent(locale, app, { step: { current: total, total }, serverUrl: new URL('/mcp', env.BASE_URL).href, chooseHref: '/setup/app' }),
  });
  return page(request, {
    title: announce ? `${announce} ${aiApps(locale).chooseApp}` : aiApps(locale).chooseApp, heading: false,
    body: `${announce ? `<p class="visually-hidden">${escape(announce)}</p>` : ''}${chooseAppContent(locale, { step: { current: total, total }, guideHref: guidePath })}`,
  });
}

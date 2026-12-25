/**
 * First setup and the Settings index (#112): connect AimHarder (D1) and its
 * success (D1 success), the default gym with several gyms (D3), choosing the
 * AI app and its guide (D5, D6), the Settings index with its notice, the
 * reconnect dialog over it when AimHarder rejected the stored sign-in, and the
 * celebration over it after the first authorized app (D15).
 *
 * `setupStep` (setup-step.ts) is the one rule for where a signed-in person
 * belongs, read from what is stored and never from AimHarder. Sign-in and
 * Google land on `/`, which asks it; so does every onboarding page, which
 * sends a person who is somewhere else to their step, and so do the
 * onboarding forms (aimharder-settings.ts). An AI app's signed request never
 * passes through here: sign-in resumes it first.
 */
import type { Gym } from '../../src/client.js';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { participant } from './admission.js';
import { accountOperation } from './account-connection.js';
import { setupStep, stepPath } from './setup-step.js';
import { aiAppList, aiAppNames, chooseAppContent, guideContent } from './ai-apps.js';
import type { AiApp } from './ai-app-clients.js';
import { connectForm, gymPage, reconnectLayer } from './aimharder-settings.js';
import { authorizedAppName } from './connections.js';
import { celebration, celebrationCookieHeader } from './celebration-cookie.js';
import { aiApps } from './messages/ai-apps.js';
import { administration } from './messages/administration.js';
import { aimharderConnection } from './messages/aimharder-connection.js';
import { common } from './messages/common.js';
import { firstSetup } from './messages/first-setup.js';
import { escape } from './ui/html.js';
import { button, link, listRow, message, pageTitle, stepIndicator, textField } from './ui/components.js';
import { assets, page, readBy } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

const guidePath = (app: AiApp) => `/setup/app/${app}`;
const guides: Record<string, AiApp> = Object.fromEntries(aiAppList.map(app => [guidePath(app), app]));
export const setupPages = ['/setup', '/setup/connected', '/setup/gym', '/setup/app', ...aiAppList.map(guidePath)];

const seeOther = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });

/** How long D1 success stays before the next step, which says «AimHarder connected.» again for whoever missed it. */
const connectedSeconds = 2;

/**
 * D15: the Kettle, its poster first; celebration.js draws the animated one in
 * the same stage when it can. The stage (the Kettle module's `celebration`
 * camera, 3:4) overhangs the 200 px square the Kettle stands in, upward for
 * the spin's hop.
 */
function kettle(): string {
  return `<div class="layer-image kettle"><div class="kettle-stage" data-kettle="${escape(assets['kettle/kettle-body-32k.sog'] ?? '')}"><img src="${escape(assets['kettle/kettle-poster-celebration.webp'] ?? '')}" alt="" width="240" height="320"></div></div>`;
}

/** The Settings index: the notice when AimHarder needs attention, the three entries and, for administrators, Administration (r8 H0). */
async function settingsIndex(request: Request, env: HostedEnvironment, actor: { userId: string; role: string }, step: { connected: boolean; signInRejected: boolean; aimharderEmail: string }): Promise<Response> {
  const { locale } = preferencesOf(request);
  const c = common(locale);
  const s = firstSetup(locale);
  const { connected } = step;
  // What is wrong is known from what is stored (no connection, or AimHarder's last answer to the
  // stored sign-in was a rejection): opening the index never waits for AimHarder.
  const t = aimharderConnection(locale);
  const attention = !connected ? { body: s.notConnectedBody, action: t.connect, href: '/aimharder' } : step.signInRejected ? { body: s.signInRejectedBody, action: t.reconnect, href: '/' } : null;
  const notice = attention ? message({ tone: 'warning', title: s.attentionTitle, bodyHtml: `<p>${escape(attention.body)}</p>${link(attention.action, attention.href)}` }) : '';
  const rows = `<div class="group-body">${listRow({ title: c.aimharderConnection, description: s.aimharderEntry, href: '/aimharder', attention: Boolean(attention) })}${listRow({ title: c.aiApps, description: s.aiAppsEntry, href: '/connections' })}${listRow({ title: c.account, description: s.accountEntry, href: '/account' })}</div>`;
  const admin = administration(locale);
  // The administration index is a mobile page; on desktop Administration opens on Invitations.
  const wayIn = (href: string, width: string) => `<div class="group-body ${width}">${listRow({ title: admin.administration, description: admin.wayIn, href })}</div>`;
  const administrationGroup = actor.role === 'admin' ? wayIn('/admin', 'narrow-only') + wayIn('/admin/invitations', 'wide-only') : '';
  // D15 once, for the app that earned it while it is still authorized, and only when AimHarder is
  // connected: otherwise the notice says what is missing instead of promising answers about the gym.
  const earned = celebration(request);
  const app = connected && earned.clientId ? await authorizedAppName(env, actor.userId, earned.clientId) : null;
  // The reconnect dialog while AimHarder rejects the stored sign-in, unless the person chose «Not now»
  // for this view; the notice's Reconnect (`/`) draws it over the index again. The celebration, shown
  // once, goes first; its Done comes back here.
  const later = new URL(request.url).searchParams.get('later') === '1';
  const reconnect = !app && step.signInRejected && step.aimharderEmail && !later ? reconnectLayer(locale, step.aimharderEmail, { participant: actor.userId, later: '/?later=1' }) : undefined;
  const response = page(request, {
    title: app ? s.appConnected(app) : reconnect ? reconnect.title : c.settings, heading: false, layout: 'settings',
    // On wide screens Settings is the AimHarder connection tab; the index opens it before drawing.
    // Not under a layer: the celebration and the reconnect dialog show over the index in every width.
    // A password is typed in the reconnect dialog, so it loads no script.
    scripts: app ? ['celebration.js'] : reconnect ? undefined : ['settings-wide.js'],
    body: `${pageTitle(c.settings, 'visually-hidden')}${notice}${rows}${administrationGroup}`,
    layer: app ? { kind: 'celebration', title: s.appConnected(app), body: s.askAnything, confirm: { label: s.done, href: '/' }, imageHtml: kettle() } : reconnect,
  });
  // Shown or not, the celebration is spent: an app authorized before AimHarder was connected is not celebrated later.
  if (earned.present) response.headers.append('set-cookie', celebrationCookieHeader(request, null));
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
  if (path === '/') return step.kind === 'settings' ? settingsIndex(request, env, actor, step) : seeOther(stepPath[step.kind]);

  const { locale } = preferencesOf(request);
  const s = firstSetup(locale);
  const t = aimharderConnection(locale);
  if (path === '/setup') {
    if (step.kind !== 'connect') return seeOther(stepPath[step.kind]);
    // Step 1 of 2: the count is only known once AimHarder answers. A password page: no script.
    return page(request, { title: t.connectTitle, heading: false, body: connectForm(locale, { participant: actor.userId, setup: { current: 1, total: 2 } }) });
  }
  if (step.kind !== 'app') return seeOther(stepPath[step.kind]);
  const total = step.severalGyms ? 3 : 2;
  const next = step.severalGyms ? '/setup/gym' : '/setup/app';
  // The step after D1 success repeats it for screen readers.
  const announce = url.searchParams.get('connected') === '1' ? s.aimharderConnected : undefined;

  if (path === '/setup/connected') {
    // D1 success, its own page after the form's redirect, so Back never posts the form again.
    // It moves on by a refresh the server sends; the link is for a browser that does not follow it.
    const onward = `${next}?connected=1`;
    // The fields stay as the person filled them (the password as a filler, never the password) and the button turns «Connected».
    const fields = `${textField({ label: t.aimharderEmail, name: 'username', id: 'connect-username', type: 'email', readonly: true, value: step.aimharderEmail, helper: t.aimharderEmailHelper })}${textField({ label: t.aimharderPassword, name: 'password', id: 'connect-password', type: 'password', readonly: true, value: '••••••••••••', autocomplete: 'off' })}`;
    const response = page(request, {
      title: t.connectTitle, heading: false,
      body: `${stepIndicator(1, total, locale)}${pageTitle(t.connectTitle)}<div class="form form--settled">${fields}${button({ label: common(locale).connected, success: true, block: true, status: true })}</div>${link(s.continue, onward)}`,
    });
    response.headers.set('refresh', `${connectedSeconds}; url=${onward}`);
    return response;
  }
  if (path === '/setup/gym') {
    if (!step.severalGyms) return seeOther('/setup/app');
    // D3 needs the gyms, which only AimHarder knows; without them the page says so and goes on (the first gym stays the default).
    const result = await accountOperation(env, actor.userId, { kind: 'status' });
    const outcome = await result.json().catch(() => null) as { gyms?: Gym[] } | null;
    return gymPage(request, { step: { current: 2, total }, gyms: result.ok ? outcome?.gyms : undefined, announce });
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

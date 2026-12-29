/**
 * First setup and the Settings index (#112): the default gym with several
 * gyms, «Connect an app» and the app guides, the Settings index with its notice,
 * the sign-in form in its place while AimHarder rejects the saved password,
 * and the celebration over it after the first authorized app.
 *
 * `setupStep` (setup-step.ts) is the one rule for where a signed-in person
 * belongs, read from what is stored and never from AimHarder. Sign-in lands on
 * `/`, which asks it; so does every first setup page, which sends a person who
 * is somewhere else to their step, and so does the gym form (account.ts). An AI
 * app's signed request never passes through here: sign-in resumes it first.
 */
import type { Gym } from '../../src/client.js';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { participant } from './admission.js';
import { accountOperation } from './account-connection.js';
import { setupStep, stepPath, type Step } from './setup-step.js';
import { aiAppList, aiAppNames, connectContent, guideContent } from './ai-apps.js';
import type { AiApp } from './ai-app-clients.js';
import { gymPage, needsAttention } from './account.js';
import { savedPasswordRejectedPage } from './portal.js';
import { authorizedAppName } from './connections.js';
import { celebration, celebrationCookieHeader } from './celebration-cookie.js';
import { aiApps } from './messages/ai-apps.js';
import { administration } from './messages/administration.js';
import { common } from './messages/common.js';
import { firstSetup } from './messages/first-setup.js';
import { escape } from './ui/html.js';
import { listRow, pageTitle } from './ui/components.js';
import { assets, page, readBy } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';

const guidePath = (app: AiApp) => `/setup/app/${app}`;
const guides: Record<string, AiApp> = Object.fromEntries(aiAppList.map(app => [guidePath(app), app]));
export const setupPages = ['/setup/gym', '/setup/app', ...aiAppList.map(guidePath)];

const seeOther = (location: string) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });

/**
 * D15: the Kettle, its poster first; celebration.js draws the animated one in
 * the same stage when it can. The stage (the Kettle module's `celebration`
 * camera, 3:4) overhangs the 200 px square the Kettle stands in, upward for
 * the spin's hop.
 */
function kettle(): string {
  return `<div class="layer-image kettle"><div class="kettle-stage" data-kettle="${escape(assets['kettle/kettle-body-32k.sog'] ?? '')}"><img src="${escape(assets['kettle/kettle-poster-celebration.webp'] ?? '')}" alt="" width="240" height="320"></div></div>`;
}

/** The Settings index: the notice when AimHarder rejected the saved password, the two entries and, for administrators, Administration (r8 H0). */
async function settingsIndex(request: Request, env: HostedEnvironment, actor: { userId: string; role: string }, signInRejected: boolean): Promise<Response> {
  const { locale } = preferencesOf(request);
  const c = common(locale);
  const s = firstSetup(locale);
  // Known from what is stored: opening the index never waits for AimHarder.
  const notice = signInRejected ? needsAttention(request) : '';
  const rows = `<div class="group-body">${listRow({ title: c.account, description: s.accountEntry, href: '/account', attention: signInRejected })}${listRow({ title: c.aiApps, description: s.aiAppsEntry, href: '/connections' })}</div>`;
  const admin = administration(locale);
  // The administration index is a mobile page; on desktop Administration opens on Invitations.
  const wayIn = (href: string, width: string) => `<div class="group-body ${width}">${listRow({ title: admin.administration, description: admin.wayIn, href })}</div>`;
  const administrationGroup = actor.role === 'admin' ? wayIn('/admin', 'narrow-only') + wayIn('/admin/invitations', 'wide-only') : '';
  // The celebration once, for the app that earned it while it is still authorized, and only while
  // AimHarder accepts the saved password: otherwise the notice says what is wrong instead of
  // promising answers about the gym.
  const earned = celebration(request);
  const app = !signInRejected && earned.clientId ? await authorizedAppName(env, actor.userId, earned.clientId, locale) : null;
  const response = page(request, {
    // The document title is plain text: the break points of a long host are only for the page.
    title: app ? s.appConnected(app.replaceAll('\u200B', '')) : c.settings, heading: false, layout: 'settings',
    // On wide screens Settings is the Account tab; the index opens it before drawing.
    // Not under the celebration, which shows over the index in every width.
    scripts: app ? ['celebration.js'] : ['settings-wide.js'],
    body: `${pageTitle(c.settings, 'visually-hidden')}${notice}${rows}${administrationGroup}`,
    layer: app ? { kind: 'celebration', title: s.appConnected(app), body: s.askAnything, confirm: { label: s.done, href: '/' }, imageHtml: kettle() } : undefined,
  });
  // Shown or not, the celebration is spent.
  if (earned.present) response.headers.append('set-cookie', celebrationCookieHeader(request, null));
  return response;
}

export async function handleFirstSetup(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method !== 'GET' || (path !== '/' && !setupPages.includes(path))) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  const actor = session && await participant(env, session.user.id);
  // A person without access; without a session `signInFirst` has answered already.
  if (!actor) return seeOther('/sign-in');
  readBy(request, actor);
  const step = await setupStep(env, actor.userId);
  if (path === '/') {
    // AimHarder rejected the saved password: `/` asks for the current one, unless the person chose «Not now» for this view.
    const later = url.searchParams.get('later') === '1';
    if (step.signInRejected && step.aimharderEmail && !later) return savedPasswordRejectedPage(request, step.aimharderEmail);
    return step.kind === 'settings' || step.signInRejected ? settingsIndex(request, env, actor, step.signInRejected) : seeOther(stepPath(step));
  }
  if (step.kind !== 'app') return seeOther('/');
  const { locale } = preferencesOf(request);
  if (path === '/setup/gym') {
    // Without several gyms, or without AimHarder to name them, there is nothing to choose here (the first gym stays the default).
    if (!step.severalGyms || step.signInRejected) return seeOther('/setup/app');
    const result = await accountOperation(env, actor.userId, { kind: 'status' });
    const outcome = await result.json().catch(() => null) as { gyms?: Gym[] } | null;
    return gymPage(request, { step: { current: 1, total: 2 }, gyms: result.ok ? outcome?.gyms : undefined });
  }
  const setup: { step?: Step } = step.severalGyms ? { step: { current: 2, total: 2 } } : {};
  const app = guides[path];
  if (app) return page(request, {
    title: aiApps(locale).guideTitle(aiAppNames[app]), heading: false, layout: 'guide', scripts: ['copy.js'],
    body: guideContent(locale, app, { setup, serverUrl: new URL('/mcp', env.BASE_URL).href, chooseHref: '/setup/app' }),
  });
  return page(request, {
    title: aiApps(locale).connectApp, heading: false, layout: 'guide', scripts: ['copy.js'],
    body: connectContent(locale, { setup, serverUrl: new URL('/mcp', env.BASE_URL).href, guideHref: guidePath }),
  });
}

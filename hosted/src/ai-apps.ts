/**
 * AI apps: how a client is named for the callback of a request (consent,
 * Settings, the celebration), the generic guide «Connect an app» with its
 * step-by-step list (D5), and the ChatGPT and Hermes guides (D6).
 *
 * The generic guide and the app guides are content that a page places. In
 * Settings they sit under the AI apps tab and the shell shows their title; in
 * first setup (#112) the page passes `setup`, and the content carries its own
 * title, under the step indicator when there is a count.
 */
import type { Step } from './setup-step.js';
import { aiAppClients, clientScopes, knownWebApps, loopbackHosts, selfRegisteredPrefix, type AiApp, type KnownWebApp } from './ai-app-clients.js';
import { brand } from './brand.js';
import { aiApps } from './messages/ai-apps.js';
import { escape } from './ui/html.js';
import { button, copyBlock, guideStep, iconMark, link, listRow, mark, pageHead, pageTitle, settingsGroup, stepIndicator } from './ui/components.js';
import type { MarkName } from './ui/icons.js';
import type { Locale } from './ui/i18n.js';

export const aiAppList: readonly AiApp[] = ['chatgpt', 'hermes'];
/** Product names: the same in every language. */
export const aiAppNames: Record<AiApp, string> = { chatgpt: aiAppClients.chatgpt.name, hermes: aiAppClients.hermes.name };
const scopes = clientScopes.join(' ');
const chatgptPlugins = 'https://chatgpt.com/plugins';

/**
 * The app an operator-registered callback belongs to, by the shapes operator
 * registrations have used: ChatGPT's connector callbacks (the stable one
 * `scripts/prepare-mcp-client.ts` registers today, and the per-connector one
 * of earlier registrations), or a Hermes loopback `/callback` with its port.
 * Null for any other callback, which the portal never shows or follows.
 */
export function appOfCallback(uri: string): AiApp | null {
  let url: URL;
  try { url = new URL(uri); } catch { return null; }
  if (url.username || url.password || url.search || url.hash || url.href !== uri) return null;
  if (url.origin === 'https://chatgpt.com' && (/^\/connector\/oauth\/[a-zA-Z0-9_-]+$/.test(url.pathname) || url.pathname === '/connector_platform_oauth_redirect')) return 'chatgpt';
  if (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port && url.pathname === '/callback') return 'hermes';
  return null;
}

/**
 * How a client is named for the callback of one request: the callback decides,
 * never the name (docs/adr/2026-12-28-ai-apps-register-themselves.md).
 * `app`: an operator-registered client as it always was, or a self-registered
 * one returning to a known web app's exact callback, named by us. `device`: a
 * loopback address or a private scheme, named by the app, or by us when `known`. `unknown`: any other
 * HTTPS address, named by its host as the browser sends it (punycode, with its
 * port). Null: the portal never shows or follows this callback.
 */
export type Presentation =
  | { kind: 'app'; name: string; mark: MarkName | null }
  | { kind: 'device'; name: string | null; known: DeviceApp | null }
  | { kind: 'unknown'; host: string; name: string | null };

/** Muse has no mark here: the right to show it is not settled. */
const knownMarks: Record<KnownWebApp, MarkName | null> = { chatgpt: 'chatgpt', claude: 'claude', muse: null };

/**
 * Apps on the person's own device that we name ourselves, by the exact name
 * each registers (observed on 2026-12-29). Another program on that device could
 * use the same name, so their consent page keeps the device notice. A name is
 * never enough for a callback that leaves the device.
 */
type DeviceApp = { name: string; mark: MarkName };
const knownDeviceApps = new Map<string, DeviceApp>([
  ['Hermes Agent', { name: 'Hermes', mark: 'hermes' }],
  ['Raycast MCP Client', { name: 'Raycast', mark: 'raycast' }],
]);

/** Double quotation marks of any kind (straight, curly, low, angle and full-width): one in a name would close the quotes it is shown in. */
const doubleQuotes = /["“”„‟«»＂〝〞〟]/gu;
/** A name an app gave itself, as it is shown between quotes: without double quotation marks, its spaces collapsed; null when nothing is left. Apostrophes stay. */
const quotableName = (name: string | null) => name?.replace(doubleQuotes, '').replace(/\s+/gu, ' ').trim() || null;

export function presentation(client: { clientId: string; name: string | null }, callback: string): Presentation | null {
  if (!client.clientId.startsWith(selfRegisteredPrefix)) {
    const app = appOfCallback(callback);
    return app ? { kind: 'app', name: client.name?.trim() || aiAppNames[app], mark: app } : null;
  }
  const name = quotableName(client.name);
  const known = (Object.keys(knownWebApps) as KnownWebApp[]).find(app => knownWebApps[app].callback === callback);
  if (known) return { kind: 'app', name: knownWebApps[known].name, mark: knownMarks[known] };
  let url: URL;
  try { url = new URL(callback); } catch { return null; }
  if (url.protocol === 'https:') return { kind: 'unknown', host: url.host, name };
  if (url.protocol === 'http:' && !loopbackHosts.has(url.hostname)) return null;
  return { kind: 'device', name, known: knownDeviceApps.get(name ?? '') ?? null };
}

/** A host that wraps only after its dots on a narrow screen, never hidden or cut short (a zero-width space after each). */
export const breakableHost = (host: string) => host.replaceAll('.', '.\u200b');

/** The app's name as a list, a question or the celebration shows it. */
export function presentedName(locale: Locale, shown: Presentation): string {
  const t = aiApps(locale);
  if (shown.kind === 'app') return shown.name;
  if (shown.kind === 'unknown') return breakableHost(shown.host);
  return shown.known?.name ?? (shown.name ? t.quoted(shown.name) : t.unnamedApp);
}

/** The mark beside the name: the app's own, a device or a globe. */
export function presentedMark(shown: Presentation, options: { large?: boolean } = {}): string {
  if (shown.kind === 'app') return shown.mark ? mark(shown.mark, options) : '';
  if (shown.kind === 'device' && shown.known) return mark(shown.known.mark, options);
  return iconMark(shown.kind === 'device' ? 'monitor' : 'globe', options);
}

/** First setup, with its place in the count when there is one. */
type Setup = { step?: Step };
const indicator = (setup: Setup, locale: Locale) => setup.step ? stepIndicator(setup.step.current, setup.step.total, locale) : '';

/**
 * D5: «Connect an app», for any app that registers itself: the address, add
 * it, sign in. Below, the apps with a guide of their own; `guideHref` is where
 * each opens.
 */
export function connectContent(locale: Locale, options: { setup?: Setup | undefined; serverUrl: string; guideHref: (app: AiApp) => string }): string {
  const t = aiApps(locale);
  const strong: Strong = text => `<strong>${escape(text)}</strong>`;
  const steps = [
    guideStep(1, t.copyAddressTitle, copyBlock({ label: t.serverUrl, value: options.serverUrl, locale })),
    guideStep(2, t.addItTitle, `<p>${t.addItBody(strong)}</p>`),
    guideStep(3, t.signInAllowTitle, `<p>${escape(t.signInAllowBody)}</p>`),
  ].join('');
  const rows = aiAppList.map(app => listRow({ title: aiAppNames[app], href: options.guideHref(app), leadingHtml: mark(app) })).join('');
  return `${options.setup ? `${indicator(options.setup, locale)}${pageTitle(t.connectApp)}` : ''}<div class="guide">${steps}</div>${settingsGroup({ title: t.stepByStep, content: rows })}`;
}

export type GuideOptions = {
  /** First setup; Settings leaves it out. */
  setup?: Setup | undefined;
  /** This deployment's MCP endpoint. */
  serverUrl: string;
  /** Where «Use a different app» leads: the generic guide. */
  chooseHref: string;
};

/** The line under a guide's title: ChatGPT can only add the server on the web. */
export function guideDescription(locale: Locale, app: AiApp): string | undefined {
  return app === 'chatgpt' ? aiApps(locale).chatgptWebOnly : undefined;
}

type Strong = (text: string) => string;

/** The Hermes profile entry, with the values docs/hosted-mcp-authorization.md documents. */
export function hermesConfig(serverUrl: string): string {
  // The loopback host and port of the callback the shared Hermes client registers.
  const callback = new URL(aiAppClients.hermes.callback);
  return [
    'mcp_servers:',
    `  ${brand.slug}:`,
    `    url: ${JSON.stringify(serverUrl)}`,
    '    auth: oauth',
    '    oauth:',
    `      client_id: ${JSON.stringify(aiAppClients.hermes.clientId)}`,
    '      token_endpoint_auth_method: none',
    `      redirect_host: ${JSON.stringify(callback.hostname)}`,
    `      redirect_port: ${callback.port}`,
    `      scope: ${JSON.stringify(scopes)}`,
  ].join('\n');
}

/** D6: one app's guide, its steps numbered in order. */
export function guideContent(locale: Locale, app: AiApp, options: GuideOptions): string {
  const t = aiApps(locale);
  const strong: Strong = text => `<strong>${escape(text)}</strong>`;
  const paragraph = (html: string) => `<p>${html}</p>`;
  const steps: [string, string][] = app === 'chatgpt' ? [
    [t.openPluginsTitle, paragraph(t.openPluginsBody(strong))],
    [t.nameTitle, `${paragraph(t.nameBody(strong, escape(brand.name)))}${copyBlock({ label: t.serverUrl, value: options.serverUrl, locale })}`],
    // Only the client ID: the scopes ChatGPT has active by default are within what this client grants.
    [t.oauthTitle, `${paragraph(t.oauthBody(strong))}${copyBlock({ label: t.clientId, value: aiAppClients.chatgpt.clientId, locale })}`],
    [t.createTitle, paragraph(t.createBody(strong))],
  ] : [
    [t.configTitle, `${paragraph(escape(t.configBody))}${copyBlock({ label: 'config.yaml', value: hermesConfig(options.serverUrl), code: true, locale })}`],
    [t.loginTitle, `${paragraph(escape(t.loginBody))}${copyBlock({ label: t.command, value: `hermes mcp login ${brand.slug}`, locale })}`],
    [t.reloadTitle, paragraph(escape(t.reloadBody))],
  ];
  const title = t.guideTitle(aiAppNames[app]);
  const description = guideDescription(locale, app);
  const head = options.setup ? `${indicator(options.setup, locale)}${description ? pageHead(title, description) : pageTitle(title)}` : '';
  const open = app === 'chatgpt' ? button({ label: t.openChatgpt, href: chatgptPlugins, trailingIcon: 'external-link', block: true, newTab: true }) : '';
  return `${head}<div class="guide">${steps.map(([stepTitle, body], index) => guideStep(index + 1, stepTitle, body)).join('')}</div>${open}${link(t.differentApp, options.chooseHref)}`;
}

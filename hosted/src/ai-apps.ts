/**
 * The AI apps the pilot offers (ChatGPT and Hermes; others wait for #151):
 * which app a registered callback belongs to, choosing an app (D5) and each
 * app's guide (D6).
 *
 * The chooser and the guides are content that a page places. In Settings
 * they sit under the AI apps tab and the shell shows their title; in
 * onboarding (#112) the page passes its `step`, and the content carries the
 * step indicator and its own title, as `connectForm` does.
 */
import type { ConnectStep } from './aimharder-settings.js';
import { aiAppClients, clientScopes, type AiApp } from './ai-app-clients.js';
import { brand } from './brand.js';
import { aiApps } from './messages/ai-apps.js';
import { escape } from './ui/html.js';
import { button, copyBlock, guideStep, link, listRow, mark, pageHead, pageTitle, stepIndicator } from './ui/components.js';
import type { Locale } from './ui/i18n.js';

export const aiAppList: readonly AiApp[] = ['chatgpt', 'hermes'];
/** Product names: the same in every language. */
export const aiAppNames: Record<AiApp, string> = { chatgpt: aiAppClients.chatgpt.name, hermes: aiAppClients.hermes.name };
const scopes = clientScopes.join(' ');
const chatgptPlugins = 'https://chatgpt.com/plugins';

/**
 * The app a registered callback belongs to, by the shapes operator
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

/** D5: the apps to choose from. `guideHref` is where each app's guide opens. */
export function chooseAppContent(locale: Locale, options: { step?: ConnectStep | undefined; guideHref: (app: AiApp) => string }): string {
  const t = aiApps(locale);
  const rows = aiAppList.map(app => listRow({ title: aiAppNames[app], href: options.guideHref(app), leadingHtml: mark(app) })).join('');
  return `${options.step ? `${stepIndicator(options.step.current, options.step.total, locale)}${pageTitle(t.chooseApp)}` : ''}<div class="group-body">${rows}</div>`;
}

export type GuideOptions = {
  /** Onboarding's step; Settings leaves it out. */
  step?: ConnectStep | undefined;
  /** This deployment's MCP endpoint. */
  serverUrl: string;
  /** Where «Use a different app» leads: the chooser. */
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
    // In the order ChatGPT's OAuth settings ask for them: the client ID, then the scopes.
    [t.oauthTitle, `${paragraph(t.oauthBody(strong))}${copyBlock({ label: t.clientId, value: aiAppClients.chatgpt.clientId, locale })}${copyBlock({ label: t.scopes, value: scopes, locale })}`],
    [t.createTitle, paragraph(t.createBody(strong))],
  ] : [
    [t.configTitle, `${paragraph(escape(t.configBody))}${copyBlock({ label: 'config.yaml', value: hermesConfig(options.serverUrl), code: true, locale })}`],
    [t.loginTitle, `${paragraph(escape(t.loginBody))}${copyBlock({ label: t.command, value: `hermes mcp login ${brand.slug}`, locale })}`],
    [t.reloadTitle, paragraph(escape(t.reloadBody))],
  ];
  const title = t.guideTitle(aiAppNames[app]);
  const description = guideDescription(locale, app);
  const head = options.step ? `${stepIndicator(options.step.current, options.step.total, locale)}${description ? pageHead(title, description) : pageTitle(title)}` : '';
  const open = app === 'chatgpt' ? button({ label: t.openChatgpt, href: chatgptPlugins, trailingIcon: 'external-link', block: true, newTab: true }) : '';
  return `${head}<div class="guide">${steps.map(([stepTitle, body], index) => guideStep(index + 1, stepTitle, body)).join('')}</div>${open}${link(t.differentApp, options.chooseHref)}`;
}

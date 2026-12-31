/**
 * The public landing: what `/` answers without a session (portal.ts). It is
 * complete without its script, which adds the movement (browser/landing.js),
 * and it needs no request beyond its own files.
 */
import type { HostedEnvironment } from './auth.js';
import { aiAppClients } from './ai-app-clients.js';
import { brand } from './brand.js';
import { halfRowsFromMiddle, networkFans } from './landing-network.js';
import { common } from './messages/common.js';
import { landing } from './messages/landing.js';
import { button, faq, icon, mark } from './ui/components.js';
import { attributes, escape } from './ui/html.js';
import type { Locale } from './ui/i18n.js';
import type { MarkName } from './ui/icons.js';
import { preferencesOf } from './ui/preferences.js';
import { assets, contentSecurityPolicy, languageMenu, logo, openGraph, pageHeaders, themeToggle } from './ui/shell.js';

/**
 * The AI apps of the landing, in this order. The drawing shows them all, from
 * two to six. `tested`: a real connection from it to the hosted service is on
 * record (docs/hosted-test-environment.md); only those can be under «Works
 * with», which names the first three, and the FAQ says which are not.
 */
const apps: readonly { name: string; mark: MarkName; tested: boolean }[] = [
  { name: aiAppClients.chatgpt.name, mark: 'chatgpt', tested: true },
  { name: 'Claude', mark: 'claude', tested: true },
  { name: aiAppClients.hermes.name, mark: 'hermes', tested: true },
  { name: 'Muse', mark: 'muse', tested: false },
  { name: 'OpenClaw', mark: 'openclaw', tested: false },
  { name: 'Raycast', mark: 'raycast', tested: true },
];
const tested = apps.filter(app => app.tested), untested = apps.filter(app => !app.tested);
const names = (locale: Locale, list: typeof apps) => new Intl.ListFormat(locale === 'es' ? 'es-ES' : 'en-GB').format(list.map(app => app.name));

/** The open-source package, also linked from the portal's FAQ. */
export const repository = 'https://github.com/rudeayelo/aimharder-mcp';
const asset = (name: string) => assets[name] ?? '';
type Text = ReturnType<typeof landing>;

/** Escaped text in which a number stays on the line of what it counts. */
const prose = (text: string) => escape(text)
  .replace(/(\d) (kg|%|×|de \d|burpees|swings|places|plazas)/g, '$1\u00a0$2')
  .replace(/× (\d)/g, '×\u00a0$1');

const signIn = (locale: Locale, compact = false) => button({ label: common(locale).signIn, href: '/sign-in', compact });

type Picture = { file: string; width: number; height: number };
/** The drawing's Kettle has one file per layout; the browser loads only the one that shows. */
function picture(options: { from: string; wide: Picture; narrow: Picture; lazy?: boolean }): string {
  const { wide, narrow } = options;
  return `<picture><source${attributes({ media: `(min-width:${options.from})`, srcset: asset(wide.file), width: wide.width, height: wide.height })}><img${attributes({ src: asset(narrow.file), width: narrow.width, height: narrow.height, alt: '', draggable: 'false', loading: options.lazy ? 'lazy' : undefined })}></picture>`;
}

function header(locale: Locale, t: Text): string {
  return `<div class="top-sentinel" aria-hidden="true"></div><header class="top">${logo()}<nav class="top-nav" aria-label="${escape(t.pageNavigation)}"><a href="#how-it-works">${escape(t.howItWorks)}</a><a href="#faq">${escape(common(locale).faq)}</a></nav>${signIn(locale, true)}</header>`;
}

/**
 * The hero. Its conversation is written finished; the script plays it once.
 * The Kettle, who gives the answers, is a picture; the script replaces it with
 * the live one, drawn in `hero-live`, a stage larger than the body so that a hop
 * is not cut. The field is a picture of a field, where the script types the
 * person's messages; `data-longest` gives it its height from the start.
 */
function hero(locale: Locale, t: Text): string {
  const headline = [...t.headline.first.map(escape), `<em>${t.headline.then.map(escape).join('<br>')}</em>`].join('<br>');
  const { ask, offer, confirm, done } = t.conversation;
  return `<section class="hero"><div class="hero-copy"><div class="hero-message"><h1>${headline}</h1><p class="hero-lead">${escape(t.lead)}</p></div>
<div class="hero-act">${signIn(locale)}</div>
<p class="hero-works">${escape(t.worksWith)} ${tested.slice(0, 3).map(app => `<span>${mark(app.mark)}${escape(app.name)}</span>`).join(' ')} <span>${escape(t.andMore)}</span></p></div>
<div class="hero-stage"><div class="hero-kettle"${attributes({ 'data-script': asset('landing-kettle.js'), 'data-body': asset('kettle/kettle-body-32k.sog') })}><img${attributes({ src: asset('kettle/kettle-poster-hero.webp'), width: 570, height: 661, alt: '', draggable: 'false' })}><div class="hero-live"></div></div>
<div class="hero-chat"><div class="hero-surface"></div><div class="hero-talk"><p class="bubble bubble--person">${prose(ask)}</p><p class="bubble bubble--answer"><span>${prose(offer)}</span></p><p class="bubble bubble--person hero-confirm">${prose(confirm)}</p><p class="bubble bubble--answer hero-done">${icon('check')}<span>${prose(done)}</span></p></div>
<div class="hero-field" aria-hidden="true"><p class="hero-typing"${attributes({ 'data-longest': ask })}><span class="hero-placeholder">${escape(t.yourMessage)}</span></p><span class="hero-send">${icon('arrow-up', 'sm')}</span></div></div></div></section>`;
}

function questions(t: Text): string {
  const lines = t.questionLines.map(line => `<div class="ask-line"><ul>${line.map(question => `<li>${prose(question)}</li>`).join('')}</ul></div>`).join('');
  const talk = t.exchanges.map(({ question, answer, detail }) => `<li><p class="bubble bubble--person">${prose(question)}</p><p class="bubble bubble--answer"><span><b>${prose(answer)}</b> ${prose(detail)}</span></p></li>`).join('');
  return `<section class="ask" aria-labelledby="ask-title"><h2 id="ask-title">${escape(t.questionsTitle)}</h2>
<div class="ask-stage"><div class="ask-texture" aria-hidden="true">${lines}</div><ul class="ask-talk" role="list">${talk}</ul></div></section>`;
}

function network(locale: Locale, t: Text): string {
  const nodes = apps.map((app, i) => `<span class="net-app net-app--${halfRowsFromMiddle(i, apps.length)}">${mark(app.mark)}<span class="net-name">${escape(app.name)}</span></span>`).join('');
  return `<section class="net" id="how-it-works" aria-labelledby="net-title"><div class="net-flow">
<div class="net-intro"><h2 id="net-title">${escape(t.startTitle)}</h2><p>${escape(t.startText(brand.name))}</p></div>
<span class="net-from" aria-hidden="true">${(['light', 'dark'] as const).map(theme => `<img${attributes({ class: `net-from-${theme}`, src: asset(`aimharder/logo-${theme}.png`), width: 600, height: 150, alt: '', loading: 'lazy' })}>`).join('')}</span>
<span class="net-leg" aria-hidden="true"><i class="net-wire"></i><i class="net-run"><i class="net-pulse"></i><i class="net-pulse"></i></i></span>
<span class="net-kettle" aria-hidden="true">${picture({ from: '70em', wide: { file: 'kettle/kettle-network-wide.webp', width: 3136, height: 2016 }, narrow: { file: 'kettle/kettle-network-narrow.webp', width: 3136, height: 2080 }, lazy: true })}</span>
<span class="net-fans" aria-hidden="true">${networkFans(apps.length)}</span>
<span class="net-apps" aria-hidden="true">${nodes}</span></div>
<p class="visually-hidden">${escape(t.diagramApps(names(locale, apps)))}</p></section>`;
}

function frequentQuestions(locale: Locale, t: Text): string {
  const items = Object.values(t.questions).map(({ question, answer }) => ({ question, answer: answer(names(locale, tested), names(locale, untested)) }));
  return `<section class="help" id="faq" aria-labelledby="faq-title"><div><h2 id="faq-title">${escape(t.faqTitle)}</h2><p class="help-write">${escape(t.noAnswer)} <a href="mailto:${escape(brand.supportEmail)}">${escape(t.writeToUs)}</a></p></div>${faq(items)}</section>`;
}

/** The closing and the footer: the page ends in one dark container, in both themes. */
function end(request: Request, t: Text): string {
  const preferences = preferencesOf(request);
  const c = common(preferences.locale);
  return `<div class="end"><section class="end-closing" aria-labelledby="closing-title"><h2 id="closing-title">${escape(t.closing.first)} <span>${escape(t.closing.then)}</span></h2>${signIn(preferences.locale)}</section>
<footer class="end-footer"><nav class="end-links" aria-label="${escape(t.footer)}"><a href="${repository}" rel="noreferrer">GitHub</a><a href="/privacy">${escape(c.privacy)}</a><a href="mailto:${escape(brand.supportEmail)}">${escape(brand.supportEmail)}</a></nav><p class="footer-disclosure">${escape(c.disclosure)}</p><div class="footer-bottom"><p>${escape(c.copyright(brand.name, new Date().getUTCFullYear()))}</p><div class="footer-preferences">${languageMenu(preferences.locale, '/')}${themeToggle(preferences, '/')}</div></div></footer></div>`;
}

/** The card of a shared link: one picture per language (assets/README.md), whose words are the first exchange. */
function shareTags(locale: Locale, t: Text, title: string, home: string): string {
  const { question, answer } = t.exchanges[0]!;
  return `${openGraph({
    type: 'website', title, description: t.lead, url: home, locale: locale === 'es' ? 'es_ES' : 'en_GB',
    image: new URL(asset(`social/card-${locale}.png`), home).href, 'image:type': 'image/png', 'image:width': 1200, 'image:height': 630,
    'image:alt': `${brand.name}. ${question} ${answer}`,
  })}<meta name="twitter:card" content="summary_large_image">`;
}

export function landingPage(request: Request, env: HostedEnvironment): Response {
  const { locale, theme } = preferencesOf(request);
  const t = landing(locale);
  const title = [...t.headline.first, ...t.headline.then].join(' ').replace(/\.$/, '');
  const home = new URL('/', env.BASE_URL).href;
  const fonts = ['fonts/geist-latin-wght-normal.woff2', 'fonts/krona-one-latin-400-normal.woff2'];
  const head = [
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escape(title)} · ${escape(brand.name)}</title><meta${attributes({ name: 'description', content: t.lead })}><link${attributes({ rel: 'canonical', href: home })}>`,
    shareTags(locale, t, title, home),
    // The headline and the logo are drawn once, in their own type.
    ...fonts.map(font => `<link${attributes({ rel: 'preload', as: 'font', type: 'font/woff2', href: asset(font), crossorigin: true })}>`),
    ...['portal.css', 'landing.css'].map(sheet => `<link rel="stylesheet" href="${escape(asset(sheet))}">`),
    `<script src="${escape(asset('landing.js'))}" defer></script>`,
  ].join('');
  const html = `<!doctype html><html lang="${locale}"${theme === 'system' ? '' : ` data-theme="${theme}"`}><head>${head}</head><body>${header(locale, t)}<main>${hero(locale, t)}${questions(t)}${network(locale, t)}${frequentQuestions(locale, t)}</main>${end(request, t)}</body></html>`;
  return new Response(html, { headers: pageHeaders(contentSecurityPolicy({ scripts: true, kettle: true })) });
}

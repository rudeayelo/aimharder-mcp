/** Privacy: a public document with its contents, linked from every page's footer. */
import { brand } from './brand.js';
import { common } from './messages/common.js';
import { privacy, publicationDate } from './messages/privacy.js';
import { escape } from './ui/html.js';
import { portalDate, type Locale } from './ui/i18n.js';
import { preferencesOf, safeReturnPath } from './ui/preferences.js';
import { page } from './ui/shell.js';

type Section = { title: string; text?: string; items?: Record<string, { term: string; text: string }>; after?: string };

/** The addresses the text names, as links. */
const paragraph = (text: string) => `<p>${escape(text)
  .replace(escape(brand.supportEmail), address => `<a href="mailto:${address}">${address}</a>`)
  .replace('aepd.es', site => `<a href="https://www.${site}" rel="noreferrer">${site}</a>`)}</p>`;

function sectionHtml([id, { title, text, items, after }]: [string, Section]): string {
  const list = items ? `<ul>${Object.values(items).map(item => `<li><strong>${escape(item.term)}</strong> ${escape(item.text)}</li>`).join('')}</ul>` : '';
  return `<section id="${escape(id)}"><h2 class="section-title">${escape(title)}</h2>${text ? paragraph(text) : ''}${list}${after ? paragraph(after) : ''}</section>`;
}

/** The publication date in the reader's language, or the placeholder as it is. */
function published(locale: Locale): string {
  const date = new Date(publicationDate);
  return Number.isNaN(date.getTime()) ? publicationDate : portalDate(locale, date);
}

export function privacyPage(request: Request): Response {
  const { locale } = preferencesOf(request);
  const url = new URL(request.url);
  const t = privacy(locale);
  const sections = Object.entries<Section>(t.sections);
  const contents = sections.map(([id, { title }]) => `<li><a href="#${escape(id)}">${escape(title)}</a></li>`).join('');
  return page(request, {
    title: common(locale).privacy, description: t.updated(published(locale)), layout: 'document',
    back: { href: safeReturnPath(url.searchParams.get('next'), url.origin) },
    body: `<div class="document"><nav class="document-contents" aria-labelledby="contents-title"><h2 id="contents-title">${escape(t.onThisPage)}</h2><ul>${contents}</ul></nav><div class="document-text">${paragraph(t.intro)}${sections.map(sectionHtml).join('')}</div></div>`,
  });
}

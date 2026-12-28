/** Privacy: a public document with its contents, linked from every page's footer. */
import { brand } from './brand.js';
import { common } from './messages/common.js';
import { privacy, publicationDate } from './messages/privacy.js';
import { readingDocument, termList } from './ui/components.js';
import { escape } from './ui/html.js';
import { portalDate, type Locale } from './ui/i18n.js';
import { preferencesOf, safeReturnPath } from './ui/preferences.js';
import { page } from './ui/shell.js';

type Section = { title: string; text?: string; items?: Record<string, { term: string; text: string }>; after?: string };

/** The addresses the text names, as links. */
const paragraph = (text: string) => `<p>${escape(text)
  .replace(escape(brand.supportEmail), address => `<a href="mailto:${address}">${address}</a>`)
  .replace('aepd.es', site => `<a href="https://www.${site}" rel="noreferrer">${site}</a>`)}</p>`;

const sectionBody = ({ text, items, after }: Section) =>
  `${text ? paragraph(text) : ''}${items ? termList(Object.values(items)) : ''}${after ? paragraph(after) : ''}`;

/** The publication date in the reader's language, or the placeholder as it is. */
function published(locale: Locale): string {
  const date = new Date(publicationDate);
  return Number.isNaN(date.getTime()) ? publicationDate : portalDate(locale, date);
}

export function privacyPage(request: Request): Response {
  const { locale } = preferencesOf(request);
  const url = new URL(request.url);
  const t = privacy(locale);
  return page(request, {
    title: common(locale).privacy, description: t.updated(published(locale)), layout: 'document',
    back: { href: safeReturnPath(url.searchParams.get('next'), url.origin) },
    body: readingDocument({
      contentsTitle: t.onThisPage, introHtml: paragraph(t.intro),
      sections: Object.entries<Section>(t.sections).map(([id, section]) => ({ id, title: section.title, bodyHtml: sectionBody(section) })),
    }),
  });
}

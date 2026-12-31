/**
 * Languages. Every user-facing text lives in a message catalog with an
 * English and a Spanish entry; `messages()` makes a missing or extra Spanish
 * key a type error. A message is a string, or a function when it takes values
 * (an escaped name, or markup the caller built). It can also be a list, whose
 * length is not checked: a language may have more or fewer lines. Catalogs live
 * next to the code of their area (src/messages/<area>.ts), so screens of
 * different areas do not edit one file.
 */
export const locales = ['en', 'es'] as const;
export type Locale = (typeof locales)[number];
/** For a reader whose languages are none of ours. */
const unsupportedLocale: Locale = 'en';
/** For a request that names no language, as the ones that build link previews. */
const unstatedLocale: Locale = 'es';
/** Each language named in itself; never translated. */
export const localeNames: Record<Locale, string> = { en: 'English', es: 'Español' };

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

type Message = string | ((...values: never[]) => string) | readonly Message[] | { readonly [key: string]: Message };

export function messages<T extends Record<string, Message>>(catalog: { en: T; es: NoInfer<T> }): (locale: Locale) => T {
  return locale => catalog[locale];
}

/** The label of a known value (a status, a role), or the value itself when the catalog has none. */
export function labelOf(labels: Readonly<Record<string, string>>, value: string): string {
  return Object.hasOwn(labels, value) ? labels[value]! : value;
}

/**
 * The language an Accept-Language header asks for: its first supported one, by
 * quality, or English when it names only others. A missing or empty header, or
 * one that is only `*`, names none and gets Spanish.
 */
export function preferredLocale(header: string | null): Locale {
  const named = (header ?? '').split(',').slice(0, 20).map((part, order) => {
    const [range = '', ...params] = part.trim().split(';');
    const quality = Number(params.map(param => param.trim()).find(param => param.startsWith('q='))?.slice(2) ?? 1);
    return { language: range.trim().toLowerCase().split('-')[0], quality: Number.isFinite(quality) ? quality : 0, order };
  }).filter(entry => entry.language && entry.language !== '*');
  if (!named.length) return unstatedLocale;
  const ranked = named.filter(entry => entry.quality > 0).sort((a, b) => b.quality - a.quality || a.order - b.order);
  return ranked.map(entry => entry.language).find(isLocale) ?? unsupportedLocale;
}

/**
 * A calendar date in the portal language, on the gym's calendar
 * (Europe/Madrid), with no zone named: «12 Nov 2026», «12 nov 2026».
 */
export function portalDate(locale: Locale, instant: Date): string {
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Madrid' }).format(instant);
}

/**
 * The one HTML escape for server-rendered pages. Rule for every page and
 * component: text from anywhere (messages, user data, query strings) goes
 * through `escape`; parameters whose names end in `Html` (or are called
 * `body`/`content`) carry markup that the caller already built from escaped
 * parts and are inserted as is.
 */
export function escape(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

/** Escaped attributes: `true` writes the bare name, `false`/`undefined`/`null` omits it. */
export function attributes(values: Record<string, string | number | boolean | undefined | null>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== false && value !== undefined && value !== null)
    .map(([name, value]) => (value === true ? ` ${name}` : ` ${name}="${escape(String(value))}"`))
    .join('');
}

/** Hidden form fields, escaped. */
export function hiddenFields(values: Record<string, string>): string {
  return Object.entries(values).map(([name, value]) => `<input type="hidden"${attributes({ name, value })}>`).join('');
}

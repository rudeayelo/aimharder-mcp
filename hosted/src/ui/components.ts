/**
 * Portal components: plain functions that return HTML strings. Text
 * parameters are escaped here; parameters named `…Html`, `body` or `content`
 * take markup the caller built from these functions or escaped itself.
 * Class names match src/ui/portal.css.
 */
import { attributes, escape } from './html.js';
import { lucide, marks, type IconName, type MarkName } from './icons.js';
import { common } from '../messages/common.js';
import { administration } from '../messages/administration.js';
import type { Locale } from './i18n.js';

export function icon(name: IconName, size: 'sm' | 'md' | 'lg' = 'md'): string {
  return `<svg class="icon${size === 'md' ? '' : ` icon--${size}`}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${lucide[name]}</svg>`;
}

/** A client mark (ChatGPT, Hermes, Claude). Decorative: the client's name is always next to it. `large` is the consent page's mark above its title. */
export function mark(name: MarkName, options: { large?: boolean | undefined } = {}): string {
  const { viewBox, body } = marks[name];
  return `<svg class="mark${options.large ? ' mark--large' : ''}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** A Lucide icon in a mark's place: the consent page's large one, or a list row's. Decorative, like a mark. */
export function iconMark(name: IconName, options: { large?: boolean | undefined } = {}): string {
  return `<svg class="mark${options.large ? ' mark--large' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${lucide[name]}</svg>`;
}

export function spinner(): string {
  return `<svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 0 1 9 9"/></svg>`;
}

export type ButtonTone = 'primary' | 'secondary' | 'destructive';
export type ButtonOptions = {
  label: string;
  tone?: ButtonTone | undefined;
  compact?: boolean | undefined;
  block?: boolean | undefined;
  /** A link styled as a button. */
  href?: string | undefined;
  /** A link to another site that opens in a new tab (Open ChatGPT), so the guide stays open. */
  newTab?: boolean | undefined;
  type?: 'submit' | 'button' | undefined;
  name?: string | undefined;
  value?: string | undefined;
  disabled?: boolean | undefined;
  /** Loading: the label stays for screen readers, a spinner shows instead. */
  busy?: boolean | undefined;
  leadingIcon?: IconName | undefined;
  trailingIcon?: IconName | undefined;
  ariaLabel?: string | undefined;
  className?: string | undefined;
};

export function button(options: ButtonOptions): string {
  const { label, tone = 'primary', compact, block, href, newTab, type = 'submit', name, value, disabled, busy, leadingIcon, trailingIcon, ariaLabel, className } = options;
  const classes = ['button', `button--${tone}`, compact && 'button--compact', block && 'button--block', className].filter(Boolean).join(' ');
  const inner = `<span class="button-label">${leadingIcon ? icon(leadingIcon, compact ? 'sm' : 'md') : ''}${escape(label)}${trailingIcon ? icon(trailingIcon, compact ? 'sm' : 'md') : ''}</span>${busy ? spinner() : ''}`;
  if (href) return `<a${attributes({ class: classes, href, target: newTab ? '_blank' : undefined, rel: newTab ? 'noreferrer' : undefined, 'aria-label': ariaLabel })}>${inner}</a>`;
  return `<button${attributes({ class: classes, type, name, value, disabled: disabled || busy, 'aria-busy': busy ? 'true' : undefined, 'aria-label': ariaLabel })}>${inner}</button>`;
}

export function iconButton(options: { icon: IconName; label: string; type?: 'submit' | 'button' | undefined; name?: string | undefined; value?: string | undefined; attributes?: Record<string, string | boolean> }): string {
  return `<button${attributes({ class: 'icon-button', type: options.type ?? 'button', name: options.name, value: options.value, 'aria-label': options.label, ...options.attributes })}>${icon(options.icon)}</button>`;
}

/** A standalone link: label and arrow, no underline. */
export function link(label: string, href: string, options: { external?: boolean | undefined } = {}): string {
  return `<a class="link" href="${escape(href)}"${options.external ? ' rel="noreferrer"' : ''}>${escape(label)}${icon(options.external ? 'external-link' : 'arrow-right', 'sm')}</a>`;
}

/** Back: a secondary compact button that names where it goes for screen readers. */
export function backLink(href: string, locale: Locale, place?: string, className = 'back'): string {
  const t = common(locale);
  return button({ label: t.back, href, tone: 'secondary', compact: true, leadingIcon: 'chevron-left', className, ariaLabel: place ? t.backTo(place) : undefined });
}

export function pageTitle(text: string, className = 'page-title'): string {
  return `<h1 class="${className}">${escape(text)}</h1>`;
}

/** A page title with the text that sits right under it. */
export function pageHead(text: string, description: string, className?: string): string {
  return `<div class="page-head">${pageTitle(text, className)}<p class="page-description">${escape(description)}</p></div>`;
}

export type FieldOptions = {
  label: string;
  name: string;
  /** Needed when a page has two fields with the same name (in different forms). */
  id?: string | undefined;
  type?: 'text' | 'email' | 'password' | undefined;
  value?: string | undefined;
  placeholder?: string | undefined;
  autocomplete?: string | undefined;
  required?: boolean | undefined;
  maxlength?: number | undefined;
  readonly?: boolean | undefined;
  helper?: string | undefined;
  error?: string | undefined;
};

const fieldId = (name: string) => `field-${name.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

export function textField(options: FieldOptions): string {
  const id = options.id ?? fieldId(options.name);
  const describedBy = [options.error && `${id}-error`, options.helper && `${id}-helper`].filter(Boolean).join(' ') || undefined;
  const input = `<input${attributes({
    class: 'field-input', id, name: options.name, type: options.type ?? 'text', value: options.value, placeholder: options.placeholder, autocomplete: options.autocomplete,
    required: options.required, maxlength: options.maxlength, readonly: options.readonly,
    'aria-invalid': options.error ? 'true' : undefined, 'aria-describedby': describedBy,
  })}>`;
  return `<div class="field"><label class="field-label" for="${id}">${escape(options.label)}</label>${input}${options.error ? `<p class="field-error" id="${id}-error">${icon('circle-alert', 'sm')}${escape(options.error)}</p>` : ''}${options.helper ? `<p class="field-helper" id="${id}-helper">${escape(options.helper)}</p>` : ''}</div>`;
}

export type SelectOption = { value: string; label: string; selected?: boolean | undefined; disabled?: boolean | undefined };

/** A native select. `error` marks it invalid and names what to fix, as on a text field. */
export function select(options: { label: string; name: string; options: SelectOption[]; required?: boolean | undefined; helper?: string | undefined; error?: string | undefined }): string {
  const choices = options.options.map(option => `<option${attributes({ value: option.value, selected: option.selected, disabled: option.disabled })}>${escape(option.label)}</option>`).join('');
  const id = fieldId(options.name);
  const describedBy = [options.error && `${id}-error`, options.helper && `${id}-helper`].filter(Boolean).join(' ') || undefined;
  return `<label class="field"><span class="field-label">${escape(options.label)}</span><span class="select"><select${attributes({ name: options.name, required: options.required, 'aria-invalid': options.error ? 'true' : undefined, 'aria-describedby': describedBy })}>${choices}</select>${icon('chevron-down')}</span>${options.error ? `<span class="field-error" id="${id}-error">${icon('circle-alert', 'sm')}${escape(options.error)}</span>` : ''}${options.helper ? `<span class="field-helper" id="${id}-helper">${escape(options.helper)}</span>` : ''}</label>`;
}

/** An on/off setting that is saved with its form. */
export function switchRow(options: { label: string; name: string; checked: boolean; description?: string | undefined; value?: string | undefined; disabled?: boolean | undefined }): string {
  return `<label class="choice switch"><span class="choice-text"><span>${escape(options.label)}</span>${options.description ? `<span class="choice-description">${escape(options.description)}</span>` : ''}</span><input type="checkbox" role="switch" name="${escape(options.name)}" value="${escape(options.value ?? 'true')}"${options.checked ? ' checked' : ''}${options.disabled ? ' disabled' : ''}></label>`;
}

/** A checkbox. `error` marks it invalid and says what is missing, as on a text field. */
export function checkbox(options: { label: string; name: string; value?: string | undefined; checked?: boolean | undefined; required?: boolean | undefined; description?: string | undefined; error?: string | undefined }): string {
  const errorId = `${fieldId(options.name)}-error`;
  const choice = `<label class="choice"><span class="checkbox"><input${attributes({ type: 'checkbox', name: options.name, value: options.value ?? 'true', checked: options.checked, required: options.required, 'aria-invalid': options.error ? 'true' : undefined, 'aria-describedby': options.error ? errorId : undefined })}>${icon('check', 'sm')}</span><span class="choice-text"><span>${escape(options.label)}</span>${options.description ? `<span class="choice-description">${escape(options.description)}</span>` : ''}</span></label>`;
  return options.error ? `<div class="choice-field">${choice}<p class="field-error" id="${errorId}">${icon('circle-alert', 'sm')}${escape(options.error)}</p></div>` : choice;
}

export type MessageTone = 'error' | 'success' | 'warning' | 'info';
const messageIcons: Record<MessageTone, IconName> = { error: 'circle-alert', success: 'circle-check', warning: 'triangle-alert', info: 'info' };

/** An inline message. `bodyHtml` may hold a link; errors are announced as alerts. */
export function message(options: { tone: MessageTone; title?: string | undefined; body?: string | undefined; bodyHtml?: string | undefined; banner?: boolean | undefined }): string {
  const role = options.tone === 'error' ? ' role="alert"' : options.tone === 'success' ? ' role="status"' : '';
  const body = options.bodyHtml ?? (options.body ? `<p>${escape(options.body)}</p>` : '');
  return `<div class="message message--${options.tone}${options.banner ? ' message--banner' : ''}"${role}>${icon(messageIcons[options.tone])}<div class="message-text">${options.title ? `<p class="message-title">${escape(options.title)}</p>` : ''}${body}</div></div>`;
}

/** A row that opens another page. `attention` adds the warning mark of a notice about it (the notice says why). */
export function listRow(options: { title: string; description?: string | undefined; href: string; leadingHtml?: string | undefined; attention?: boolean | undefined }): string {
  return `<a class="list-row" href="${escape(options.href)}">${options.leadingHtml ?? ''}<span class="row-text"><span class="row-title">${escape(options.title)}</span>${options.description ? `<span class="row-description">${escape(options.description)}</span>` : ''}</span>${options.attention ? `<span class="row-attention">${icon('triangle-alert')}</span>` : ''}${icon('chevron-right')}</a>`;
}

/**
 * A row with an optional mark, a title, an optional line and one compact action
 * (a form or a link the caller built). The own participant row in
 * Administration has no action.
 * `address`: the title is an email address, which may break anywhere.
 */
export function actionRow(options: { title: string; address?: boolean | undefined; line?: string | undefined; leadingHtml?: string | undefined; actionHtml?: string | undefined }): string {
  const lines = options.line ? `<span class="row-description">${escape(options.line)}</span>` : '';
  // A single line (with an action) names itself in regular text; a row with a second line in the medium label.
  return `<div class="action-row${lines ? ' action-row--lines' : ''}">${options.leadingHtml ?? ''}<span class="row-text"><span class="row-title${lines ? '' : ' row-title--regular'}${options.address ? ' row-title--address' : ''}">${escape(options.title)}</span>${lines}</span>${options.actionHtml ?? ''}</div>`;
}

/**
 * A titled group of settings (the Inset group). `plain` leaves the content
 * outside the inset box.
 */
export function settingsGroup(options: { title: string; description?: string | undefined; icon?: IconName | undefined; content: string; id?: string | undefined; plain?: boolean | undefined }): string {
  return group('group', options, options.plain ? options.content : `<div class="group-body">${options.content}</div>`);
}

/** A section with its heading and line, shared by the settings group and the danger group. */
function group(className: string, options: { title: string; description?: string | undefined; icon?: IconName | undefined; id?: string | undefined }, body: string): string {
  return `<section class="${className}"${options.id ? ` aria-labelledby="${escape(options.id)}"` : ''}><div><h2 class="group-header"${options.id ? ` id="${escape(options.id)}"` : ''}>${options.icon ? icon(options.icon) : ''}${escape(options.title)}</h2>${options.description ? `<p class="group-description">${escape(options.description)}</p>` : ''}</div>${body}</section>`;
}

/**
 * An action that removes something (Delete account):
 * the section's own title, its line and the destructive button, together in
 * a reddish container, in the error text colour, with the button at the
 * start. No icon, badge or extra heading.
 */
export function dangerGroup(options: { title: string; description?: string | undefined; id?: string | undefined; actionHtml: string }): string {
  return group('group group--danger', options, `<div class="cluster">${options.actionHtml}</div>`);
}

/** Lines of text in an inset group, one per row, such as what an AI app can do on the consent page. */
export function textRows(lines: string[]): string {
  return `<ul class="group-body">${lines.map(line => `<li class="text-row">${escape(line)}</li>`).join('')}</ul>`;
}

export function detailRows(rows: { label: string; value: string }[]): string {
  return `<dl class="group-body">${rows.map(row => `<div class="detail-row"><dt>${escape(row.label)}</dt><dd>${escape(row.value)}</dd></div>`).join('')}</dl>`;
}

/** One label and value as a row of a settings group, next to the group's other rows and fields. */
export function detailRow(label: string, value: string): string {
  return `<dl class="detail-row"><dt>${escape(label)}</dt><dd>${escape(value)}</dd></dl>`;
}

export type SettingsTab = 'account' | 'ai-apps';
export type AdministrationTab = 'invitations' | 'participants' | 'permissions';
const tabPaths: Record<SettingsTab, string> = { account: '/account', 'ai-apps': '/connections' };
export const administrationPaths: Record<AdministrationTab, string> = { invitations: '/admin/invitations', participants: '/admin/participants', permissions: '/admin/permissions' };
const tabLinks = <T extends string>(paths: Record<T, string>, labels: Record<T, string>, current: T | undefined) =>
  (Object.keys(paths) as T[]).map(tab => `<a href="${paths[tab]}"${tab === current ? ' aria-current="page"' : ''}>${escape(labels[tab])}</a>`).join('');

/**
 * The settings tab bar. For administrators, `administration` adds the way into
 * Administration at the right end on wide screens: a link to another area, not
 * a tab, never current (r8 H0).
 */
export function tabBar(current: SettingsTab | undefined, locale: Locale, options: { administration?: boolean | undefined } = {}): string {
  const t = common(locale);
  const labels: Record<SettingsTab, string> = { account: t.account, 'ai-apps': t.aiApps };
  const wayIn = options.administration ? `<a class="tabs-area" href="/admin/invitations">${escape(t.administration)}</a>` : '';
  return `<nav class="tabs" aria-label="${escape(t.settingsNavigation)}">${tabLinks(tabPaths, labels, current)}${wayIn}</nav>`;
}

/** The Administration tab bar (Tab bar, Area=Administration). Wide screens only: narrow screens use the Administration index. */
export function administrationTabBar(current: AdministrationTab | undefined, locale: Locale): string {
  const t = administration(locale);
  return `<nav class="tabs tabs--wide" aria-label="${escape(t.navigation)}">${tabLinks(administrationPaths, { invitations: t.invitations, participants: t.participants, permissions: t.permissions }, current)}</nav>`;
}

export function stepIndicator(current: number, total: number, locale: Locale, labels: string[] = []): string {
  const caption = common(locale).step(current, total);
  const bars = Array.from({ length: total }, (_, index) => `<span${index < current ? ' class="is-done"' : ''}></span>`).join('');
  const list = labels.length ? `<ol class="visually-hidden">${labels.map((label, index) => `<li${index + 1 === current ? ' aria-current="step"' : ''}>${escape(label)}</li>`).join('')}</ol>` : '';
  return `<div class="steps"><div class="steps-bars" aria-hidden="true">${bars}</div><p class="steps-caption">${escape(caption)}</p>${list}</div>`;
}

export function guideStep(number: number, title: string, bodyHtml: string): string {
  return `<div class="guide-step"><span class="guide-step-number" aria-hidden="true">${number}</span><div class="stack stack--tight"><p class="row-title"><span class="visually-hidden">${number}. </span>${escape(title)}</p><div class="guide-step-body">${bodyHtml}</div></div></div>`;
}

/**
 * A value to copy. The copy button needs copy.js (pages that use it pass
 * `scripts: ['copy.js']` to the shell); without the script it stays hidden
 * and the value can still be selected.
 */
export function copyBlock(options: { label: string; value: string; code?: boolean | undefined; locale: Locale }): string {
  const t = common(options.locale);
  return `<div class="copy-block${options.code ? ' copy-block--code' : ''}"><p class="field-label">${escape(options.label)}</p><div class="copy-block-box"><code>${escape(options.value)}</code>${iconButton({ icon: 'copy', label: t.copy, attributes: { hidden: true, 'data-copy': options.value, 'data-copied': t.copied } })}</div><span class="visually-hidden" role="status"></span></div>`;
}

export type LayerKind = 'confirmation' | 'destructive' | 'celebration';

/** The layer's main action: a form that posts (a confirmation), or a link on (the celebration's Done). */
export type LayerConfirm = { label: string; action: string; fieldsHtml?: string | undefined; pending?: boolean | undefined } | { label: string; href: string };
export type LayerOptions = { kind: LayerKind; title: string; body?: string | undefined; confirm: LayerConfirm; cancel?: { label: string; href: string }; imageHtml?: string | undefined };

/**
 * A full-screen layer. Every layer is its own URL: confirm is a form POST,
 * Cancel a link back; the celebration's Done is a link. `imageHtml` is the celebration's Kettle.
 * `confirm.fieldsHtml` goes in the form above its button: a checkbox (F8).
 * A page shows one
 * by passing these options as the shell's `layer`: the shell renders the page
 * it covers as usual but inert, and this layer, which carries the page's h1,
 * after it. `modal` (set by the shell) puts the first focus inside the layer
 * without script. `confirm.pending` marks its form for pending.js, as `form`
 * does.
 */
export function layer(options: LayerOptions & { modal?: boolean | undefined }): string {
  const tone: ButtonTone = options.kind === 'destructive' ? 'destructive' : 'primary';
  const confirm = 'href' in options.confirm ? button({ label: options.confirm.label, href: options.confirm.href, tone, block: true })
    : `<form method="post" action="${escape(options.confirm.action)}"${options.confirm.pending ? ' data-pending' : ''}>${options.confirm.fieldsHtml ?? ''}${button({ label: options.confirm.label, tone, block: true })}</form>`;
  return `<div class="layer" role="dialog" aria-modal="true" aria-labelledby="layer-title"${options.modal ? ' tabindex="-1" autofocus' : ''}><div class="layer-content">${options.imageHtml ?? ''}<div class="layer-text"><h1 class="page-title" id="layer-title">${escape(options.title)}</h1>${options.body ? `<p class="text-secondary">${escape(options.body)}</p>` : ''}</div><div class="layer-actions">${confirm}${options.cancel ? button({ label: options.cancel.label, href: options.cancel.href, tone: 'secondary', block: true }) : ''}</div></div></div>`;
}

export type FaqItem = { question: string; answer: string; linkHtml?: string | undefined };

export function faq(items: FaqItem[]): string {
  return `<div class="faq">${items.map(item => `<details class="faq-item"><summary>${escape(item.question)}${icon('chevron-down', 'lg')}</summary><div class="faq-answer"><p>${escape(item.answer)}</p>${item.linkHtml ?? ''}</div></details>`).join('')}</div>`;
}

export type DocumentSection = { id: string; title: string; bodyHtml: string };

/** A document to read, with its contents: each entry leads to its section by `id`. */
export function readingDocument(options: { contentsTitle: string; introHtml: string; sections: DocumentSection[] }): string {
  const contents = options.sections.map(({ id, title }) => `<li><a href="#${escape(id)}">${escape(title)}</a></li>`).join('');
  const sections = options.sections.map(({ id, title, bodyHtml }) => `<section id="${escape(id)}"><h2 class="section-title">${escape(title)}</h2>${bodyHtml}</section>`).join('');
  return `<div class="document"><nav class="document-contents" aria-labelledby="contents-title"><h2 id="contents-title">${escape(options.contentsTitle)}</h2><ul>${contents}</ul></nav><div class="document-text">${options.introHtml}${sections}</div></div>`;
}

/** Bullets that start with the thing they explain. */
export function termList(items: { term: string; text: string }[]): string {
  return `<ul>${items.map(item => `<li><strong>${escape(item.term)}</strong> ${escape(item.text)}</li>`).join('')}</ul>`;
}

/**
 * A form; `content` is markup built from the field and button functions.
 * `pending`: while the next page loads, the pressed button shows Loading. It
 * needs pending.js (the page passes `scripts: ['pending.js']`); without the
 * script the form posts as usual. Never on a page where a password is typed.
 * `novalidate`: the server answers a missing choice with the field's own
 * error instead of the browser's bubble.
 */
export function form(action: string, content: string, options: { className?: string | undefined; pending?: boolean | undefined; novalidate?: boolean | undefined } = {}): string {
  return `<form class="${options.className ?? 'form'}" method="post" action="${escape(action)}"${options.pending ? ' data-pending' : ''}${options.novalidate ? ' novalidate' : ''}>${content}</form>`;
}

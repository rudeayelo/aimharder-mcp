/**
 * The invitation, verification and recovery emails (Figma «Emails · Round 9»):
 * subject, preheader, HTML and plain text in English or Spanish, one layout
 * for the three.
 *
 * Email clients run no script, load no web font reliably and drop most CSS, so
 * the HTML is tables with inline styles (no flexbox, no remote font, no CSS
 * variable). Colors are the Figma token values, resolved from the bundled
 * export and brand.ts once per isolate. The only `<style>` block narrows the
 * paddings below 600 px and maps the colors to the Dark tokens inside
 * `prefers-color-scheme: dark`; a client that drops it keeps the Light email.
 *
 * The header has two logo images, both with alt = brand name: the lockup on
 * its light plate by default (readable when a client forces its own inversion,
 * which never inverts images), and the transparent dark logo in our Dark. Both
 * are Static Assets under `/assets/email/`, addressed from BASE_URL.
 */
import { brand } from './brand.js';
import { common } from './messages/common.js';
import { email } from './messages/email.js';
import { attributes, escape } from './ui/html.js';
import type { Locale } from './ui/i18n.js';
import { assets } from './ui/shell.js';
import { figmaTokens, resolveToken, type Mode } from './ui/tokens.js';

export type EmailKind = 'invitation' | 'verification' | 'recovery';
export type RenderedEmail = { subject: string; html: string; text: string };

const roles = {
  page: 'surface/raised', footer: 'surface/subtle', border: 'border/subtle', text: 'text/primary',
  muted: 'text/secondary', link: 'text/link', button: 'action/primary/bg', buttonText: 'action/primary/text',
} as const;
type Role = keyof typeof roles;
let palette: Record<Mode, Record<Role, string>> | undefined;
/** Token colors per mode, resolved on first use. */
function colors(): Record<Mode, Record<Role, string>> {
  const resolve = (mode: Mode) => Object.fromEntries(Object.entries(roles)
    .map(([role, token]) => [role, String(resolveToken(figmaTokens, token, mode, brand))])) as Record<Role, string>;
  return palette ??= { Light: resolve('Light'), Dark: resolve('Dark') };
}

/** The fallback stacks from the Email/Layout description; Geist only where it is installed. */
const ui = `Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const mono = `'Geist Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono','Courier New',monospace`;
/** Logo plate size at 1x (Figma 305:2206): the lockup plus space/2 on every side. */
const logo = { width: 181, height: 48 };

function logoSources(variant: 'light' | 'dark', baseURL: string) {
  const url = (scale: number) => {
    const path = assets[`email/logo-${variant}-${scale}x.png`];
    if (!path) throw new Error('Email logo missing from the asset manifest');
    return new URL(path, baseURL).href;
  };
  return { src: url(2), srcset: `${url(2)} 2x, ${url(3)} 3x` };
}

function logoImage(variant: 'light' | 'dark', baseURL: string, light: Record<Role, string>): string {
  return `<img${attributes({ ...logoSources(variant, baseURL), alt: brand.name, width: logo.width, height: logo.height, class: `logo-${variant}`,
    style: `display:block;width:${logo.width}px;height:${logo.height}px;border:0;outline:none;text-decoration:none;font:600 20px/48px ${ui};color:${light.text}` })}>`;
}

/** The `<style>` block: narrow paddings, then our Dark tokens. Everything else is inline. */
function styles(dark: Record<Role, string>): string {
  return `@media (max-width:599px){.header{padding:16px!important}.content,.footer{padding:24px!important}}`
    + `@media (prefers-color-scheme:dark){`
    + `.page,.header,.content{background-color:${dark.page}!important}`
    + `.header{border-bottom-color:${dark.border}!important}`
    + `.footer{background-color:${dark.footer}!important;border-top-color:${dark.border}!important}`
    + `.text{color:${dark.text}!important}.muted{color:${dark.muted}!important}.link{color:${dark.link}!important}`
    + `.button{background-color:${dark.button}!important}.button-label{color:${dark.buttonText}!important}`
    + `.logo-light{display:none!important}.logo-dark-box{display:block!important;max-height:none!important;overflow:visible!important}}`;
}

/**
 * Renders one email. `url` is the button's link exactly as it is sent;
 * `shownUrl` (default `url`) is the link shown whole in the fallback and the
 * plain text, breaking anywhere so a long token wraps inside the email's width.
 */
export function renderEmail(kind: EmailKind, locale: Locale, url: string, baseURL: string, shownUrl = url): RenderedEmail {
  const t = email(locale);
  const m = t[kind];
  const { Light: light, Dark: dark } = colors();
  const subject = m.subject(brand.name);
  const font = (size: number, line: number) => `font-family:${ui};font-size:${size}px;line-height:${line}px`;
  const paragraph = (className: string, color: string, content: string, margin = '0') =>
    `<p class="${className}" style="margin:${margin};${font(14, 20)};color:${color}">${content}</p>`;
  const href = escape(url);
  const shown = escape(shownUrl);
  const html = `<!DOCTYPE html><html lang="${locale}"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">`
    + `<meta name="supported-color-schemes" content="light dark"><title>${escape(subject)}</title><style>${styles(dark)}</style></head>`
    + `<body class="page" style="margin:0;padding:0;background-color:${light.page}">`
    // The preheader, then blank characters so the inbox preview stops there.
    + `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(m.preheader)}${'&nbsp;&zwnj;'.repeat(40)}</div>`
    + `<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${light.page}"><tr><td align="center">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">`
    // Header: the logo plate starts on the content edge (32 at 600, 24 below).
    + `<tr><td class="header" style="padding:16px 24px;background-color:${light.page};border-bottom:1px solid ${light.border}">`
    + logoImage('light', baseURL, light)
    + `<div class="logo-dark-box" style="display:none;max-height:0;overflow:hidden;mso-hide:all">${logoImage('dark', baseURL, light)}</div>`
    + `</td></tr>`
    // Content: title, one paragraph, one button and the fallback link, 20 apart.
    + `<tr><td class="content" style="padding:32px;background-color:${light.page}">`
    + `<h1 class="text" style="margin:0 0 20px;font-family:${ui};font-size:24px;line-height:32px;font-weight:600;letter-spacing:-0.2px;color:${light.text}">${escape(m.title)}</h1>`
    + `<p class="text" style="margin:0 0 20px;${font(16, 24)};color:${light.text}">${escape(m.body)}</p>`
    + `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="button" style="border-radius:10px;background-color:${light.button}">`
    + `<a class="button-label" href="${href}" style="display:inline-block;padding:12px 24px;${font(16, 24)};font-weight:500;color:${light.buttonText};text-decoration:none;border-radius:10px">${escape(m.button)}</a>`
    + `</td></tr></table>`
    + paragraph('muted', light.muted, escape(t.hint), '20px 0 4px')
    + `<p style="margin:0;font-family:${mono};font-size:14px;line-height:20px;word-break:break-all;overflow-wrap:anywhere">`
    + `<a class="link" href="${shown}" style="color:${light.link};text-decoration:none;word-break:break-all;overflow-wrap:anywhere">${shown}</a></p>`
    + `</td></tr>`
    // Footer: sender, support, why this person got it, disclosure; 8 apart.
    + `<tr><td class="footer" style="padding:24px 32px;background-color:${light.footer};border-top:1px solid ${light.border}">`
    + paragraph('muted', light.muted, `<span class="text" style="font-weight:500;color:${light.text}">${escape(brand.name)}</span> · ${escape(brand.domain)}`)
    + paragraph('muted', light.muted, `${escape(t.support)} <a class="link" href="mailto:${escape(brand.supportEmail)}" style="color:${light.link};text-decoration:none">${escape(brand.supportEmail)}</a>`, '8px 0 0')
    + paragraph('muted', light.muted, escape(m.reason), '8px 0 0')
    + paragraph('muted', light.muted, escape(common(locale).disclosure), '8px 0 0')
    + `</td></tr></table></td></tr></table></body></html>`;
  const plain = [subject, m.textIntro, shownUrl, m.textLifetime, m.textReason, t.textFooter(brand)].join('\n\n');
  return { subject, html, text: `${plain}\n` };
}

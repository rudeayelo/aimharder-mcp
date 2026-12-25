// Development only: every portal component and state on one page. It is
// served by scripts/gallery-worker.ts and the browser check, never by the
// deployed Worker (src/worker.ts does not import it). Switch language and
// theme with the footer controls, as on any portal page.
import { common } from '../src/messages/common.js';
import { access } from '../src/messages/access.js';
import { aimharderConnection } from '../src/messages/aimharder-connection.js';
import { aiApps } from '../src/messages/ai-apps.js';
import { hermesConfig } from '../src/ai-apps.js';
import { account } from '../src/messages/account.js';
import { administration } from '../src/messages/administration.js';
import { escape } from '../src/ui/html.js';
import { lucide, type IconName } from '../src/ui/icons.js';
import {
  actionRow, administrationTabBar, backLink, button, checkbox, copyBlock, detailRow, detailRows, divider, faq, form, googleButton, guideStep, icon, iconButton,
  layer, link, listRow, mark, message, pageHead, pageTitle, select, settingsGroup, stepIndicator, switchRow, tabBar, textField, textRows,
} from '../src/ui/components.js';
import { assets, page } from '../src/ui/shell.js';
import { firstSetup } from '../src/messages/first-setup.js';
import { preferencesOf } from '../src/ui/preferences.js';

const section = (title: string, content: string) => `<section class="gallery-section"><h2 class="section-title">${escape(title)}</h2>${content}</section>`;
const row = (content: string) => `<div class="gallery-row">${content}</div>`;

export function galleryPage(request: Request): Response {
  const { locale } = preferencesOf(request);
  const t = common(locale);
  const a = access(locale);
  const c = aimharderConnection(locale);
  const apps = aiApps(locale);
  const acc = account(locale);
  const setup = firstSetup(locale);
  const adm = administration(locale);
  const tones = ['primary', 'secondary', 'destructive'] as const;
  const body = [
    section('Page title and back', `${backLink('/gallery', locale, t.settings)}${pageTitle(a.commonQuestions)}`),
    section('Page title with description', pageHead(acc.accountDeleted, acc.accountDeletedBody)),
    section('Buttons', tones.map(tone => row([
      button({ label: a.signInAction, tone }), button({ label: a.signInAction, tone, compact: true }),
      button({ label: a.signInAction, tone, disabled: true }), button({ label: a.signInAction, tone, busy: true }),
    ].join(''))).join('') + row(`${button({ label: t.connected, success: true })}${button({ label: a.continueWithGoogle, tone: 'secondary', trailingIcon: 'external-link' })}${button({ label: apps.openChatgpt, href: 'https://example.invalid', newTab: true, trailingIcon: 'external-link' })}`)
      + button({ label: acc.otherSessionsNote, block: true })
      + `<div class="cluster cluster--end">${button({ label: acc.signOut, tone: 'secondary', leadingIcon: 'log-out' })}${button({ label: acc.save })}</div>`),
    section('Google sign-in button', googleButton(a.continueWithGoogle)),
    section('Icon button and link', row(`${iconButton({ icon: 'copy', label: t.copy })}${iconButton({ icon: 'x', label: t.back })}${link(a.forgotPassword, '/gallery')}${link(a.faqOtherLink, 'https://example.invalid', { external: true })}`)),
    section('Text fields', form('/gallery', [
      textField({ label: a.email, name: 'email', type: 'email', autocomplete: 'off' }),
      textField({ label: adm.email, name: 'placeholder', type: 'email', autocomplete: 'off', placeholder: adm.emailPlaceholder }),
      textField({ label: a.portalPassword, name: 'password', type: 'password', helper: a.notAimHarderPassword, autocomplete: 'off' }),
      textField({ label: a.email, name: 'invalid', type: 'email', value: 'participant@example', error: a.incorrectTitle, id: 'gallery-invalid' }),
      textField({ label: apps.serverUrl, name: 'readonly', value: 'https://portal.example.invalid/mcp', readonly: true }),
    ].join(''))),
    section('Select', select({ label: c.defaultGym, name: 'gym', helper: c.chooseGym, options: [{ value: '', label: c.chooseGym, selected: true, disabled: true }, { value: 'a', label: 'Synthetic Gym' }] })
      + select({ label: c.defaultGym, name: 'gym-invalid', error: c.chooseGymToContinue, options: [{ value: 'a', label: 'Synthetic Gym', selected: true }] })),
    section('Switches and checkbox', `<div class="group-body">${switchRow({ label: c.confirmBooking, name: 'on', checked: true })}${switchRow({ label: c.confirmPublication, name: 'off', checked: false, description: c.confirmationsNote })}${switchRow({ label: c.confirmBooking, name: 'disabled', checked: false, disabled: true })}</div>${checkbox({ label: acc.confirmDeletion, name: 'confirm' })}${checkbox({ label: acc.confirmDeletion, name: 'gallery-refused', required: true, error: acc.confirmDeletionRequired })}${checkbox({ label: acc.confirmDeletion, name: 'confirmed', checked: true })}`),
    section('Inline messages', [
      message({ tone: 'error', title: a.incorrectTitle, body: a.incorrectBody }),
      message({ tone: 'error', title: t.somethingWentWrong, bodyHtml: `<p>${escape(t.notCompletedSettings)}</p>${link(t.backToSettings, '/gallery')}` }),
      message({ tone: 'success', title: acc.passwordAdded }),
      message({ tone: 'warning', title: c.gymAgainTitle, body: c.gymAgainBody }),
      message({ tone: 'success', title: c.saved }),
      message({ tone: 'info', body: c.confirmationsNote }),
      message({ tone: 'info', body: c.confirmationsNote, banner: true }),
    ].join('')),
    section('List and action rows', `<div class="rows">${listRow({ title: t.aimharderConnection, description: setup.aimharderEntry, href: '/gallery', attention: true })}${listRow({ title: t.account, description: setup.accountEntry, href: '/gallery' })}${listRow({ title: apps.chooseApp, href: '/gallery' })}</div><div class="group-body">${actionRow({ title: 'ChatGPT', line: apps.authorizedOn('12 Nov 2026'), leadingHtml: mark('chatgpt'), actionHtml: button({ label: apps.revoke, tone: 'secondary', compact: true }) })}${actionRow({ title: 'Hermes', leadingHtml: mark('hermes'), actionHtml: button({ label: t.connected, compact: true, success: true }) })}</div><div class="group-body">${actionRow({ title: acc.google, value: acc.notLinked, actionHtml: button({ label: acc.linkGoogle, tone: 'secondary', compact: true }) })}${actionRow({ title: acc.google, value: acc.onlyMethod })}${actionRow({ title: acc.password, actionHtml: button({ label: acc.changePassword, tone: 'secondary', compact: true, href: '/gallery' }) })}</div><div class="group-body">${actionRow({ title: adm.you('Marta Ruiz'), line: 'marta.ruiz@example.invalid', line2: `${adm.roles.admin} · ${adm.connectionSaved}` })}${actionRow({ title: 'María de los Ángeles Fernández-Villaverde Castellanos', line: 'mangeles.fernandezvillaverde.castellanos@example.invalid', line2: `${adm.roles.user} · ${adm.noConnectionSaved}`, actionHtml: button({ label: adm.suspend, href: '/gallery', tone: 'secondary', compact: true }) })}</div>`),
    section('Settings group and detail rows', `${settingsGroup({ title: c.title, description: c.confirmationsNote, content: `<div class="prose"><p>${escape(c.aiAppsStay)}</p></div>` })}${settingsGroup({ title: c.title, icon: 'dumbbell', content: `<div class="prose"><p>${escape(c.aiAppsStay)}</p></div>` })}${settingsGroup({ title: acc.deleteAccount, description: acc.deleteAccountBody, plain: true, content: `<div class="cluster cluster--end">${button({ label: acc.deleteAccount, tone: 'destructive' })}</div>` })}${detailRows([{ label: a.email, value: 'participant@example.invalid' }, { label: c.defaultGym, value: 'Synthetic Gym' }])}`),
    // A detail row and a field inside one group, as on the AimHarder connection page.
    section('Detail row and field in a group', settingsGroup({ title: c.account, content: `${detailRow(c.email, 'participant@example.invalid')}${select({ label: c.defaultGym, name: 'gym-in-group', helper: c.defaultGymHelper, options: [{ value: 'a', label: 'Synthetic Gym', selected: true }] })}` })),
    // A settings form: sections spaced like the page, its action at the end; while it saves, the pressed button shows Loading (pending.js).
    section('Settings form', form('/gallery', `${settingsGroup({ title: c.confirmations, description: c.confirmationsNote, content: switchRow({ label: c.confirmBooking, name: 'form-on', checked: true }) })}<div class="cluster cluster--end">${button({ label: c.save })}</div><div class="cluster cluster--end">${button({ label: c.save, busy: true })}</div>`, { className: 'form form--sections', pending: true })),
    section('Tab bar (desktop breakpoint up)', `${tabBar('aimharder', locale)}${tabBar('ai-apps', locale, { administration: true })}${administrationTabBar('participants', locale)}`),
    // A section's own page: the tab bar from the breakpoint up; below it, Back to Settings and the title (shown here as a paragraph, the page has one h1).
    section('Settings section header', `${tabBar('account', locale)}${backLink('/gallery', locale, t.settings, 'back back--narrow')}<p class="page-title page-title--section">${escape(acc.account)}</p>`),
    section('Step indicator and guide steps', `${stepIndicator(2, 4, locale, ['One', 'Two', 'Three', 'Four'])}<div class="guide">${guideStep(1, apps.askSupportTitle, `<p>${escape(apps.askSupportChatgpt)}</p>`)}${guideStep(2, apps.openPluginsTitle, `<p>${apps.openPluginsBody(text => `<strong>${escape(text)}</strong>`)}</p>`)}</div>`),
    // Lines of text in a group: what an AI app can do, on the consent page, under its large mark.
    section('Text rows and large mark', `${mark('chatgpt', { large: true })}${settingsGroup({ title: apps.appCan('ChatGPT'), content: textRows([apps.seeData, apps.actForYou]), plain: true })}`),
    section('Copy blocks', `${copyBlock({ label: apps.serverUrl, value: 'https://portal.example.invalid/mcp', locale })}${copyBlock({ label: 'config.yaml', value: hermesConfig('https://portal.example.invalid/mcp', apps.yourClientId), code: true, locale })}`),
    section('Divider with label', divider(t.or)),
    section('FAQ', faq([{ question: a.faqWhatTitle, answer: a.faqWhat }, { question: a.faqDataTitle, answer: a.faqData, linkHtml: link(a.faqDataLink, '/gallery') }]).replace('<details class="faq-item">', '<details class="faq-item" open>')),
    section('Layers', ['confirmation', 'destructive', 'celebration'].map(kind => `<div class="gallery-layer">${layer({
      kind: kind as 'confirmation' | 'destructive' | 'celebration',
      title: kind === 'destructive' ? acc.deleteTitle : kind === 'celebration' ? setup.appConnected('ChatGPT') : c.disconnect,
      body: kind === 'destructive' ? acc.deleteBody : kind === 'celebration' ? setup.askAnything : c.disconnectBody,
      confirm: kind === 'celebration' ? { label: setup.done, href: '/gallery' } : { label: kind === 'destructive' ? acc.deleteAccount : c.disconnect, action: '/gallery',
        ...(kind === 'destructive' ? { fieldsHtml: checkbox({ label: acc.confirmDeletion, name: `confirmed-${kind}`, required: true }) } : {}) },
      ...(kind === 'celebration' ? { imageHtml: `<div class="layer-image kettle"><div class="kettle-stage"><img src="${escape(assets['kettle/kettle-poster-celebration.webp'] ?? '')}" alt="" width="240" height="320"></div></div>` } : {}),
      ...(kind === 'celebration' ? {} : { cancel: { label: t.back, href: '/gallery' } }),
    }).replace('id="layer-title"', `id="layer-title-${kind}"`).replace('aria-labelledby="layer-title"', `aria-labelledby="layer-title-${kind}"`).replace('<h1 class="page-title"', '<h2 class="page-title"').replace('</h1>', '</h2>')}</div>`).join('')),
    section('Icons', row((Object.keys(lucide) as IconName[]).map(name => `<span title="${name}">${icon(name)}</span>`).join(''))),
    section('Client marks', row(`${mark('chatgpt')}${mark('hermes')}${mark('google')}`)),
  ].join('');
  return page(request, { title: 'Component gallery', layout: 'settings', body, scripts: ['copy.js', 'pending.js'] });
}

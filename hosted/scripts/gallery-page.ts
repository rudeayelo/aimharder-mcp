// Development only: every portal component and state on one page. It is
// served by scripts/gallery-worker.ts and the browser check, never by the
// deployed Worker (src/worker.ts does not import it). Switch language and
// theme with the footer controls, as on any portal page.
import { common } from '../src/messages/common.js';
import { access } from '../src/messages/access.js';
import { aiApps } from '../src/messages/ai-apps.js';
import { hermesConfig } from '../src/ai-apps.js';
import { account } from '../src/messages/account.js';
import { administration } from '../src/messages/administration.js';
import { escape } from '../src/ui/html.js';
import { lucide, type IconName } from '../src/ui/icons.js';
import {
  actionRow, administrationTabBar, backLink, button, checkbox, copyBlock, detailRow, detailRows, faq, readingDocument, termList, form, guideStep, icon, iconButton,
  layer, link, listRow, mark, message, pageHead, pageTitle, select, settingsGroup, stepIndicator, switchRow, tabBar, textField, textRows,
} from '../src/ui/components.js';
import { assets, page } from '../src/ui/shell.js';
import { firstSetup } from '../src/messages/first-setup.js';
import { privacy } from '../src/messages/privacy.js';
import { preferencesOf } from '../src/ui/preferences.js';

const section = (title: string, content: string) => `<section class="gallery-section"><h2 class="section-title">${escape(title)}</h2>${content}</section>`;
const row = (content: string) => `<div class="gallery-row">${content}</div>`;

export function galleryPage(request: Request): Response {
  const { locale } = preferencesOf(request);
  const t = common(locale);
  const a = access(locale);
  const apps = aiApps(locale);
  const acc = account(locale);
  const setup = firstSetup(locale);
  const adm = administration(locale);
  const p = privacy(locale);
  const tones = ['primary', 'secondary', 'destructive'] as const;
  const body = [
    section('Page title and back', `${backLink('/gallery', locale, t.settings)}${pageTitle(a.commonQuestions)}`),
    section('Page title with description', pageHead(acc.accountDeleted, acc.accountDeletedBody)),
    section('Buttons', tones.map(tone => row([
      button({ label: a.signInAction, tone }), button({ label: a.signInAction, tone, compact: true }),
      button({ label: a.signInAction, tone, disabled: true }), button({ label: a.signInAction, tone, busy: true }),
    ].join(''))).join('') + row(`${button({ label: a.resetPassword, tone: 'secondary', trailingIcon: 'external-link' })}${button({ label: apps.openChatgpt, href: 'https://example.invalid', newTab: true, trailingIcon: 'external-link' })}`)
      + button({ label: a.acceptAction, block: true })
      + `<div class="cluster cluster--end">${button({ label: acc.signOut, tone: 'secondary', leadingIcon: 'log-out' })}${button({ label: acc.save })}</div>`),
    section('Icon button and link', row(`${iconButton({ icon: 'copy', label: t.copy })}${iconButton({ icon: 'x', label: t.back })}${link(a.resetPassword, '/gallery')}${link(a.faqOtherLink, 'https://example.invalid', { external: true })}`)),
    section('Text fields', form('/gallery', [
      textField({ label: a.aimharderEmail, name: 'email', type: 'email', autocomplete: 'off' }),
      textField({ label: adm.email, name: 'placeholder', type: 'email', autocomplete: 'off', placeholder: adm.emailPlaceholder }),
      textField({ label: a.aimharderPassword, name: 'password', type: 'password', helper: a.passwordHelper, autocomplete: 'off' }),
      textField({ label: a.aimharderEmail, name: 'invalid', type: 'email', value: 'participant@example', error: adm.invalidEmail, id: 'gallery-invalid' }),
      textField({ label: apps.serverUrl, name: 'readonly', value: 'https://portal.example.invalid/mcp', readonly: true }),
    ].join(''))),
    section('Select', select({ label: acc.defaultGym, name: 'gym', helper: acc.chooseGym, options: [{ value: '', label: acc.chooseGym, selected: true, disabled: true }, { value: 'a', label: 'Synthetic Gym' }] })
      + select({ label: acc.defaultGym, name: 'gym-invalid', error: acc.chooseGymToContinue, options: [{ value: 'a', label: 'Synthetic Gym', selected: true }] })),
    section('Switches and checkbox', `<div class="group-body">${switchRow({ label: acc.confirmBooking, name: 'on', checked: true })}${switchRow({ label: acc.confirmPublication, name: 'off', checked: false, description: acc.confirmationsNote })}${switchRow({ label: acc.confirmBooking, name: 'disabled', checked: false, disabled: true })}</div>${checkbox({ label: acc.confirmDeletion, name: 'confirm' })}${checkbox({ label: acc.confirmDeletion, name: 'gallery-refused', required: true, error: acc.confirmDeletionRequired })}${checkbox({ label: acc.confirmDeletion, name: 'confirmed', checked: true })}`),
    section('Inline messages', [
      message({ tone: 'error', title: a.refusedTitle, body: a.refusedBody }),
      message({ tone: 'error', title: t.somethingWentWrong, bodyHtml: `<p>${escape(t.notCompletedSettings)}</p>${link(t.backToSettings, '/gallery')}` }),
      message({ tone: 'success', title: acc.saved }),
      message({ tone: 'warning', title: acc.gymAgainTitle, body: acc.gymAgainBody }),
      message({ tone: 'success', title: acc.saved }),
      message({ tone: 'info', body: acc.confirmationsNote }),
      message({ tone: 'info', body: acc.confirmationsNote, banner: true }),
    ].join('')),
    section('List and action rows', `<div class="rows">${listRow({ title: t.aiApps, description: setup.aiAppsEntry, href: '/gallery' })}${listRow({ title: t.account, description: setup.accountEntry, href: '/gallery', attention: true })}${listRow({ title: apps.connectAnotherApp, href: '/gallery' })}</div><div class="group-body">${actionRow({ title: 'ChatGPT', line: apps.authorizedOn('12 Nov 2026'), leadingHtml: mark('chatgpt'), actionHtml: button({ label: apps.revoke, tone: 'secondary', compact: true }) })}${actionRow({ title: 'Hermes', leadingHtml: mark('hermes'), actionHtml: button({ label: apps.revoke, tone: 'secondary', compact: true }) })}</div><div class="group-body">${actionRow({ title: adm.you('marta.ruiz@example.invalid'), address: true, line: adm.roles.admin })}${actionRow({ title: 'mangeles.fernandezvillaverde.castellanos@example.invalid', address: true, line: adm.roles.user, actionHtml: button({ label: adm.suspend, href: '/gallery', tone: 'secondary', compact: true }) })}</div>`),
    section('Settings group and detail rows', `${settingsGroup({ title: acc.aimharder, description: acc.confirmationsNote, content: `<div class="prose"><p>${escape(acc.attentionBody)}</p></div>` })}${settingsGroup({ title: acc.aimharder, icon: 'dumbbell', content: `<div class="prose"><p>${escape(acc.attentionBody)}</p></div>` })}${settingsGroup({ title: acc.deleteAccount, description: acc.deleteAccountBody, plain: true, content: `<div class="cluster cluster--end">${button({ label: acc.deleteAccount, tone: 'destructive' })}</div>` })}${detailRows([{ label: acc.email, value: 'participant@example.invalid' }, { label: acc.defaultGym, value: 'Synthetic Gym' }])}`),
    // A detail row and a field inside one group, as on Account.
    section('Detail row and field in a group', settingsGroup({ title: acc.aimharder, content: `${detailRow(acc.email, 'participant@example.invalid')}${select({ label: acc.defaultGym, name: 'gym-in-group', helper: acc.defaultGymHelper, options: [{ value: 'a', label: 'Synthetic Gym', selected: true }] })}` })),
    // A settings form: sections spaced like the page, its action at the end; while it saves, the pressed button shows Loading (pending.js).
    section('Settings form', form('/gallery', `${settingsGroup({ title: acc.confirmations, description: acc.confirmationsNote, content: switchRow({ label: acc.confirmBooking, name: 'form-on', checked: true }) })}<div class="cluster cluster--end">${button({ label: acc.save })}</div><div class="cluster cluster--end">${button({ label: acc.save, busy: true })}</div>`, { className: 'form form--sections', pending: true })),
    section('Tab bar (desktop breakpoint up)', `${tabBar('account', locale)}${tabBar('ai-apps', locale, { administration: true })}${administrationTabBar('participants', locale)}`),
    // A section's own page: the tab bar from the breakpoint up; below it, Back to Settings and the title (shown here as a paragraph, the page has one h1).
    section('Settings section header', `${tabBar('account', locale)}${backLink('/gallery', locale, t.settings, 'back back--narrow')}<p class="page-title page-title--section">${escape(acc.account)}</p>`),
    section('Step indicator and guide steps', `${stepIndicator(2, 4, locale, ['One', 'Two', 'Three', 'Four'])}<div class="guide">${guideStep(1, apps.openPluginsTitle, `<p>${apps.openPluginsBody(text => `<strong>${escape(text)}</strong>`)}</p>`)}${guideStep(2, apps.configTitle, `<p>${escape(apps.configBody)}</p>`)}</div>`),
    // Lines of text in a group: what an AI app can do, on the consent page, under its large mark.
    section('Text rows and large mark', `${mark('chatgpt', { large: true })}${settingsGroup({ title: apps.appCan('ChatGPT'), content: textRows([apps.seeData, apps.actForYou]), plain: true })}`),
    section('Copy blocks', `${copyBlock({ label: apps.serverUrl, value: 'https://portal.example.invalid/mcp', locale })}${copyBlock({ label: 'config.yaml', value: hermesConfig('https://portal.example.invalid/mcp'), code: true, locale })}`),
    section('FAQ', faq([{ question: a.faqWhatTitle, answer: a.faqWhat }, { question: a.faqDataTitle, answer: a.faqData, linkHtml: link(a.faqDataLink, '/gallery') }]).replace('<details class="faq-item">', '<details class="faq-item" open>')),
    section('Reading document', readingDocument({ contentsTitle: p.onThisPage, introHtml: `<p>${escape(p.intro)}</p>`, sections: [{ id: 'logs', title: p.sections.logs.title, bodyHtml: `<p>${escape(p.sections.logs.text)}</p>` }, { id: 'recipients', title: p.sections.recipients.title, bodyHtml: termList(Object.values(p.sections.recipients.items).map(item => ({ term: item.term, textHtml: escape(item.text) }))) }] })),
    section('Layers', ['confirmation', 'destructive', 'celebration'].map(kind => `<div class="gallery-layer">${layer({
      kind: kind as 'confirmation' | 'destructive' | 'celebration',
      title: kind === 'destructive' ? acc.deleteTitle : kind === 'celebration' ? setup.appConnected('ChatGPT') : adm.revoke,
      body: kind === 'destructive' ? acc.deleteAccountBody : kind === 'celebration' ? setup.askAnything : adm.revokeBody('ana.gil@example.invalid'),
      confirm: kind === 'celebration' ? { label: setup.done, href: '/gallery' } : { label: kind === 'destructive' ? acc.deleteAccount : adm.revoke, action: '/gallery',
        ...(kind === 'destructive' ? { fieldsHtml: checkbox({ label: acc.confirmDeletion, name: `confirmed-${kind}`, required: true }) } : {}) },
      ...(kind === 'celebration' ? { imageHtml: `<div class="layer-image kettle"><div class="kettle-stage"><img src="${escape(assets['kettle/kettle-poster-celebration.webp'] ?? '')}" alt="" width="240" height="320"></div></div>` } : {}),
      ...(kind === 'celebration' ? {} : { cancel: { label: t.back, href: '/gallery' } }),
    }).replace('id="layer-title"', `id="layer-title-${kind}"`).replace('aria-labelledby="layer-title"', `aria-labelledby="layer-title-${kind}"`).replace('<h1 class="page-title"', '<h2 class="page-title"').replace('</h1>', '</h2>')}</div>`).join('')),
    section('Icons', row((Object.keys(lucide) as IconName[]).map(name => `<span title="${name}">${icon(name)}</span>`).join(''))),
    section('Client marks', row(`${mark('chatgpt')}${mark('hermes')}`)),
  ].join('');
  return page(request, { title: 'Component gallery', layout: 'settings', body, scripts: ['copy.js', 'pending.js'] });
}

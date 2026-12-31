// The public landing at the Worker's HTTP boundary: who gets it at `/`, and
// that it says the same in all its places as the rest of the service.
import { afterAll, beforeAll, expect, test } from 'vitest';
import { SyntheticAimHarder, origin, startPortal, type Portal } from './aimharder-portal-fixture.js';
import { App, allowApp, chatgpt, registerApps, workerFetch } from './ai-apps-fixture.js';
import { brand } from '../src/brand.js';
import { account } from '../src/messages/account.js';

const upstream = new SyntheticAimHarder();
const email = 'lmoreno.synthetic@example.invalid';
let portal: Portal;
const home = (headers: Record<string, string> = {}) => workerFetch(portal)(`${origin}/`, { redirect: 'manual', headers });
const isLanding = (html: string) => html.includes('<section class="hero">');

beforeAll(async () => {
  portal = await startPortal(upstream, 'landing-worker');
  await registerApps(portal);
  upstream.accounts.set(email, { id: 4101, password: 'synthetic-aimharder-password-canary', gyms: [{ role: 'client', gym: 'North Training', centre_url: 'north-training.aimharder.es', boid: 301 }] });
}, 60_000);
afterAll(async () => { await portal?.dispose(); expect(upstream.unexpected).toEqual([]); });

test('`/` is the landing without a session, expired or never there, and with one it still leads where it did', async () => {
  const visitor = await home();
  expect(visitor.status).toBe(200);
  expect(visitor.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  // The same address is Settings for a signed-in person: no cache may keep the visitor's page.
  expect([visitor.headers.get('cache-control'), visitor.headers.get('vary')]).toEqual(['no-store', 'Cookie, Accept-Language']);
  const html = await visitor.text();
  expect(isLanding(html)).toBe(true);
  expect(html).toContain('href="/sign-in"');
  // The CSP blocks both, and a blocked style is a broken page without an error in this test's reach.
  expect(html).not.toMatch(/\sstyle=|<style|<script(?! src=)/);

  // Signed in, first setup not finished; then finished.
  await portal.link('portal-fixture', email);
  const cookie = await portal.signIn(email);
  const during = await home({ cookie });
  expect([during.status, during.headers.get('location')]).toEqual([303, '/setup/app']);
  await allowApp(portal, new App(chatgpt.id, chatgpt.callback), cookie);
  const complete = await home({ cookie });
  expect(complete.status).toBe(200);
  const settings = await complete.text();
  expect(isLanding(settings)).toBe(false);
  expect(settings).toContain('href="/connections"');

  const database = await portal.worker.getD1Database('AUTH_DB');
  // A person whose access was suspended still goes to Sign in.
  await database.prepare("UPDATE portal_participant SET status='suspended' WHERE userId='portal-fixture'").run();
  const suspended = await home({ cookie });
  expect([suspended.status, suspended.headers.get('location')]).toEqual([303, '/sign-in']);
  await database.prepare("UPDATE portal_participant SET status='active' WHERE userId='portal-fixture'").run();
  await database.prepare("UPDATE session SET expiresAt='2020-01-01T00:00:00.000Z' WHERE userId='portal-fixture'").run();
  const expired = await home({ cookie });
  expect(expired.status).toBe(200);
  expect(isLanding(await expired.text())).toBe(true);
});

test('«Works with» names only tested AI apps, the FAQ names all the tested ones and says which are not, and only the FAQ says it is by invitation', async () => {
  for (const [locale, invitation, and] of [['en', /invitation/i, 'and'], ['es', /invitaci[oó]n/i, 'y']] as const) {
    const html = await (await home({ cookie: `portal_lang=${locale}` })).text();
    expect(html).toContain(`<html lang="${locale}"`);
    const part = (from: string, to: string) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
    const text = (markup: string) => markup.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '\n').split('\n').map(line => line.trim()).filter(Boolean);
    // Between its first words, «Works with», and its last: a closed list would say that only those work.
    const works = text(part('<p class="hero-works">', '</p>')), hero = works.slice(1, -1);
    expect(works.at(-1), locale).toBe(locale === 'es' ? 'y más' : 'and more');
    const drawing = text(part('<span class="net-apps"', '</div>'));
    expect(hero.length, locale).toBeGreaterThan(0);
    // Update with docs/hosted-test-environment.md: a claim that an app works needs its record.
    const untested = ['Muse', 'OpenClaw'], tested = drawing.filter(app => !untested.includes(app));
    expect(drawing, locale).toEqual(expect.arrayContaining(untested));
    expect(tested, locale).toEqual(expect.arrayContaining(hero));
    const listed = (apps: string[]) => `${apps.slice(0, -1).join(', ')} ${and} ${apps.at(-1)}`;
    const faq = part('<section class="help"', '</section>');
    expect(faq, locale).toContain(`<p>${listed(tested)}. ${listed(untested)} `);
    expect(faq, locale).toMatch(/not tested|no los hemos probado/);
    expect(html, locale).toContain('<a href="/privacy">');
    expect(faq, locale).toMatch(invitation);
    // Leaving says the same about the backups here and where the account is deleted.
    const backups = account(locale).accountDeletedBody.split('. ').at(-1)!;
    expect(backups, locale).toMatch(/30.*60/);
    expect(faq, locale).toContain(backups);
    expect(html.replace(faq, ''), locale).not.toMatch(invitation);
    expect(html).toContain(`href="mailto:${brand.supportEmail}"`);
  }
});

test('a link to the site shares its name, title, description and card in the language of the page', async () => {
  for (const [locale, territory, title, description, alt] of [
    ['es', 'es_ES', 'Más entrenar, menos tocar la pantalla', 'Reserva clases, consulta tus entrenamientos y revisa tu actividad desde el chat de IA que ya usas, con tu cuenta de AimHarder.', 'AimDeeper. ¿Qué peso uso mañana? 92 kg en back squat, 5 × 5.'],
    ['en', 'en_GB', 'Focus more on training, less on tapping', 'Book classes, check your workouts and review your activity from the AI chat you already use, with your AimHarder account.', 'AimDeeper. What weight do I use tomorrow? 92 kg for back squat, 5 × 5.'],
  ] as const) {
    const html = await (await home({ 'accept-language': locale })).text();
    const tags = [...html.matchAll(/<meta (\w+="(?:og|twitter):[^"]+)" content="([^"]*)">/g)].map(([, key, content]) => [key!.replace('="', ' '), content]);
    const image = tags.find(([key]) => key === 'property og:image')?.[1] ?? '';
    expect(image, locale).toMatch(new RegExp(`^${origin}/assets/social/card-${locale}\\.[0-9a-f]{12}\\.png$`));
    expect(tags, locale).toEqual([
      ['property og:site_name', 'AimDeeper'], ['property og:type', 'website'], ['property og:title', title], ['property og:description', description], ['property og:url', `${origin}/`], ['property og:locale', territory],
      ['property og:image', image], ['property og:image:type', 'image/png'], ['property og:image:width', '1200'], ['property og:image:height', '630'], ['property og:image:alt', alt],
      ['name twitter:card', 'summary_large_image'],
    ]);
    const card = await workerFetch(portal)(image);
    expect([card.status, card.headers.get('content-type')], locale).toEqual([200, 'image/png']);
    // A PNG says its size in its first chunk.
    const bytes = Buffer.from(await card.arrayBuffer());
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], locale).toEqual([1200, 630]);
  }
});

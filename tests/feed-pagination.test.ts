import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';

// Anonymized multi-page gym feed, shaped after the 2026-12-13 read-only research in issue #166:
// page 1 is format 0, older pages are format 2 requested with loadAfter=<previous lastLoaded>.
const upstream = setupServer();
const connections: { client: Client; server: ReturnType<typeof createServer> }[] = [];
const requests: { method: string; url: URL }[] = [];
const feedUrls: URL[] = [];
let inFlight = 0;
let maxInFlight = 0;

type Page = { elements: readonly unknown[]; lastLoaded?: number | string | undefined; envelope?: Record<string, unknown> | undefined };
let pages: Page[] = [];
const entry = (id: number, when: string | undefined, wodClass: string | null = 'WOD') => ({
  id, day: 'Synthetic day', ...(when === undefined ? {} : { when }),
  ...(wodClass === null ? { desc: 'Synthetic announcement' } : { wodClass, ejerRate: [], TIPOWODs: [{ title: 'Sample WOD' }] }),
});
/** Pages 1–3 reach 14 November from 13 December; element IDs are deliberately unordered. */
function threePages(): Page[] {
  return [
    { elements: [entry(5101, '20261211210000'), entry(5102, '20261209210000', 'Open Box'), entry(5103, '20261205210000'), entry(5104, '20261203120000', null)], lastLoaded: 5104 },
    { elements: [entry(8201, '20261202210000'), entry(8202, '20261128210000', 'Metcon'), entry(8203, '20261126210000'), entry(8204, '20261125120000', null)], lastLoaded: 8204 },
    { elements: [entry(6301, '20261124210000'), entry(6302, '20261117210000'), entry(6303, undefined), entry(6304, '20261116210000', 'Metcon'), entry(6305, '20261114120000', null)], lastLoaded: 6305 },
    { elements: [entry(4401, '20261113210000')], lastLoaded: -1 },
  ];
}
function envelope(page: Page, index: number) {
  return {
    timeLineFormat: index === 0 ? '0' : '2', timeLineContent: '7', elements: page.elements,
    ...(index === 0 ? { firstLoaded: (page.elements[0] as { id: number } | undefined)?.id ?? 0 } : {}),
    ...(page.lastLoaded === undefined ? {} : { lastLoaded: page.lastLoaded }), curDate: '20261213', ...page.envelope,
  };
}

const sourceBlock = { notes: 'Complete for time', deleted: false, type: 1, timecap: 600 };
const sourceExercise = { ejerId: 101, ejerName: 'Sample lift', tipoWOD: 0, formaReg: 4, tipoud: 0, valor2: '60' };
const recordDates: Record<string, string> = { '6302': '17 de Noviembre de 2026', '6303': '10 de Noviembre de 2026' };
const detail = (seid: string) => ({ recordDate: recordDates[seid] ?? '1 de Diciembre de 2026', TIPOWODs: [sourceBlock], ejerRate: [sourceExercise] });

beforeAll(() => upstream.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
  requests.length = 0; feedUrls.length = 0; inFlight = 0; maxInFlight = 0; pages = threePages();
  upstream.use(
    http.post('https://login.aimharder.es/api/login', () => HttpResponse.json({
      data: { userData: { id: 42 }, auth: { authOK: true } },
    }, { headers: { 'Set-Cookie': 'amhrdrauth=synthetic-cookie; Domain=.aimharder.es; Path=/' } })),
    http.get('https://aimharder.es/api/whoami', () => HttpResponse.json({ data: [{ id: 42, roles: [
      { role: 'client', boid: 200, gym: 'Sample Gym', centre_url: 'sample-gym.aimharder.es' },
    ] }] })),
    http.get('https://aimharder.es/api/settings/context', () => HttpResponse.json({ data: { privacy: 1, privCast: 0, isAimfighter: false } })),
    http.get('https://sample-gym.aimharder.es/', () => HttpResponse.text('timeLineContent: 7, userID: 300')),
    http.get('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
      const url = new URL(request.url);
      feedUrls.push(url);
      inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
      // Yield so that any concurrently issued feed request would be observed in flight.
      await new Promise(resolve => setImmediate(resolve));
      inFlight--;
      const cursor = url.searchParams.get('loadAfter');
      const index = cursor === null ? 0 : pages.findIndex((_, i) => i > 0 && String(pages[i - 1]!.lastLoaded) === cursor);
      if (index < 0) return new HttpResponse(null, { status: 500 });
      return HttpResponse.json(envelope(pages[index]!, index));
    }),
    http.get('https://sample-gym.aimharder.es/api/activity/workout', ({ request }) => HttpResponse.json(detail(new URL(request.url).searchParams.get('SEID')!))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', ({ params }) => HttpResponse.json({ box: [{ boxID: 200, userId: 300,
      date: params.id === '6302' ? '2026-11-17T00:00:00' : '2026-12-01T00:00:00', rates: [sourceExercise], TIPOWODs: [sourceBlock] }] })),
  );
});
upstream.events.on('request:start', ({ request }) => requests.push({ method: request.method, url: new URL(request.url) }));
afterEach(async () => {
  for (const { client, server } of connections.splice(0)) { await client.close(); await server.close(); }
  upstream.resetHandlers(); vi.useRealTimers();
});
afterAll(() => upstream.close());

async function connect() {
  const server = createServer({ AIMHARDER_USERNAME: 'account@example.invalid', AIMHARDER_PASSWORD: 'synthetic-password',
    AIMHARDER_GYM_TIME_ZONES: '{"sample-gym":"Europe/Madrid"}' });
  const client = new Client({ name: 'feed-pagination-test', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair(); connections.push({ client, server });
  await server.connect(b); await client.connect(a); return client;
}
const workouts = async (date = '2026-11-17', className = 'WOD') =>
  (await connect()).callTool({ name: 'get_published_workouts', arguments: { date, className } });
const detailReads = () => requests.filter(r => r.url.host === 'sample-gym.aimharder.es' && r.url.pathname === '/api/activity/workout').map(r => Number(r.url.searchParams.get('SEID')));
const feedQuery = (url: URL) => Object.fromEntries(url.searchParams);
const firstPage = { timeLineFormat: '0', timeLineContent: '7', userID: '300' };
const olderPage = (loadAfter: number) => ({ timeLineFormat: '2', timeLineContent: '7', userID: '300', loadAfter: String(loadAfter) });
const pageFormat = (url: URL) => url.searchParams.get('timeLineFormat');

test('get_published_workouts finds a WOD on page 3, pages sequentially and stops at the date margin', async () => {
  const result = await workouts();
  // Page 3's oldest `when` (14 Nov) is more than two days before 17 Nov: no 4th request although a cursor exists.
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5104), olderPage(8204)]);
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toMatchObject({ status: 'available', ambiguous: false,
    workouts: [{ date: '2026-11-17', className: 'WOD', provenance: { sourceId: 6302, dateField: 'recordDate' } }],
    coverage: { status: 'incomplete', scope: 'upstream-feed-view', interpretation: 'verified',
      pagesRead: 3, searchedBackTo: '2026-11-14', endOfFeed: false, stopReason: 'date-margin' } });
  expect(maxInFlight).toBe(1);
  // Only WOD entries within ±2 days of the requested date, or without `when`, are read.
  expect(detailReads()).toEqual([6302, 6303]);
  const notices = (result.structuredContent as { notices: string[] }).notices.join('\n');
  expect(notices).toContain('Searched 3 gym feed pages back to 2026-11-14');
  expect(notices).not.toContain('Only the current gym feed page was searched');
});

test('get_published_workouts stops at the page cap when the requested date is older than the reachable feed', async () => {
  pages = Array.from({ length: 8 }, (_, page) => ({
    elements: [entry(9000 + page * 10, `202612${String(12 - page).padStart(2, '0')}210000`), entry(9001 + page * 10, undefined, null)],
    lastLoaded: page === 7 ? -1 : 9001 + page * 10,
  }));
  const result = await workouts('2026-09-01');
  expect(feedUrls).toHaveLength(6);
  expect(result.structuredContent).toMatchObject({ status: 'unavailable',
    coverage: { pagesRead: 6, searchedBackTo: '2026-12-07', endOfFeed: false, stopReason: 'page-cap' } });
  expect(feedUrls.slice(1).map(url => url.searchParams.get('loadAfter'))).toEqual(['9001', '9011', '9021', '9031', '9041']);
  expect(detailReads()).toEqual([]);
  expect((result.structuredContent as { notices: string[] }).notices.join('\n')).toContain('6-page limit');
});

test('a cap page that echoes its own cursor fails closed instead of reporting a normal cap stop', async () => {
  pages = Array.from({ length: 8 }, (_, page) => ({
    elements: [entry(9000 + page * 10, `202612${String(12 - page).padStart(2, '0')}210000`), entry(9001 + page * 10, undefined, null)],
    lastLoaded: page === 7 ? -1 : 9001 + page * 10,
  }));
  pages[5] = { ...pages[5]!, lastLoaded: 9041 };
  const result = await workouts('2026-09-01');
  expect(feedUrls).toHaveLength(6);
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).toContain('INVALID_WORKOUT_RESPONSE');
});

test('a page that echoes its request cursor fails closed before its entries are used, even when it holds the requested WOD', async () => {
  pages[2] = { ...pages[2]!, lastLoaded: 8204 };
  const result = await workouts();
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5104), olderPage(8204)]);
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).toContain('INVALID_WORKOUT_RESPONSE');
  expect(detailReads()).toEqual([]);
});

test('a page tail with an impossible clock time is unusable: the search continues past it', async () => {
  const [first, ...rest] = threePages();
  pages = [{ elements: [...first!.elements, entry(5105, '20261001246000', null)], lastLoaded: 5105 }, ...rest];
  const result = await workouts();
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5105), olderPage(8204)]);
  expect(result.structuredContent).toMatchObject({ status: 'available', workouts: [{ provenance: { sourceId: 6302 } }],
    coverage: { pagesRead: 3, searchedBackTo: '2026-11-14', stopReason: 'date-margin' } });
});

test.each([
  ['the -1 sentinel', { elements: [entry(8201, '20261202210000')], lastLoaded: -1 }, true, 'end-of-feed'],
  ['an empty page without a cursor', { elements: [] }, true, 'end-of-feed'],
  ['a non-empty page without a cursor', { elements: [entry(8201, '20261202210000')] }, false, 'no-cursor'],
] as const)('the traversal ends without error at %s', async (_name, second, endOfFeed, stopReason) => {
  pages = [threePages()[0]!, second];
  const result = await workouts();
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toMatchObject({ status: 'unavailable', coverage: { pagesRead: 2, endOfFeed, stopReason } });
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5104)]);
});

test.each([
  ['format 0 on an older page', 1, { envelope: { timeLineFormat: '0' } }],
  ['format 2 on the first page', 0, { envelope: { timeLineFormat: '2' } }],
  ['an unknown format on an older page', 1, { envelope: { timeLineFormat: '3' } }],
  ['a different timeLineContent on an older page', 1, { envelope: { timeLineContent: '2' } }],
  ['an extra envelope key on an older page', 1, { envelope: { nextPage: 3 } }],
  ['a repeated cursor', 1, { lastLoaded: 5104 }],
  ['a cursor that is not a safe integer', 1, { lastLoaded: '8204' }],
  ['an element ID repeated within one page', 1, { elements: [entry(8201, '20261202210000'), entry(8202, '20261128210000', 'Metcon'), entry(8201, '20261202210000')] }],
] as const)('an older-page traversal fails closed on %s', async (_name, index, change) => {
  pages[index] = { ...pages[index]!, ...change };
  const result = await workouts();
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).toContain('INVALID_WORKOUT_RESPONSE');
  expect(feedUrls).toHaveLength(index + 1);
});

test('an entry re-served at a page boundary is skipped: read once, and the WOD after it on the next page is still found', async () => {
  // Live 2026-12-13: page 4 repeated a page-3 entry that shared the cursor entry's `when`.
  const [first, second] = threePages();
  pages = [first!, second!,
    { elements: [entry(6301, '20261124210000'), entry(6311, '20261119210000'), entry(6312, '20261119210000')], lastLoaded: 6312 },
    { elements: [entry(6311, '20261119210000'), entry(6302, '20261117210000'), entry(6305, '20261114120000', null)], lastLoaded: 6305 },
    { elements: [entry(4401, '20261113210000')], lastLoaded: -1 }];
  const result = await workouts();
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5104), olderPage(8204), olderPage(6312)]);
  expect(result.isError).not.toBe(true);
  expect(detailReads()).toEqual([6311, 6312, 6302]);
  expect(result.structuredContent).toMatchObject({ status: 'available', ambiguous: false, workouts: [{ provenance: { sourceId: 6302 } }],
    coverage: { pagesRead: 4, searchedBackTo: '2026-11-14', endOfFeed: false, stopReason: 'date-margin' } });
});

test('a pinned entry with an old `when` at the top of page 1 neither stops the search nor sets the date reached', async () => {
  const [first, ...rest] = threePages();
  pages = [{ ...first!, elements: [{ id: 5000, day: 'Synthetic day', when: '20261001120000', highlight: 1, desc: 'Synthetic pinned announcement' }, ...first!.elements] }, ...rest];
  const result = await workouts();
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5104), olderPage(8204)]);
  expect(result.structuredContent).toMatchObject({ status: 'available', workouts: [{ provenance: { sourceId: 6302 } }],
    coverage: { pagesRead: 3, searchedBackTo: '2026-11-14', stopReason: 'date-margin' } });
});

test('detail reads stay inside the ±2-day `when` window on every page; entries without a usable `when` are still read', async () => {
  pages = [{ elements: [
    entry(5101, '20261120210000'), entry(5102, '20261119210000'), entry(5103, '20261117210000', 'Metcon'),
    entry(5104, '20261115090000'), entry(5105, '20261114210000'), entry(5106, undefined), entry(5107, 'not-a-timestamp'),
    entry(5108, '20261201999999'),
  ], lastLoaded: -1 }];
  const result = await workouts();
  expect(result.structuredContent).toMatchObject({ coverage: { pagesRead: 1, endOfFeed: true, stopReason: 'end-of-feed' } });
  // 5108's date is outside the window, but its clock time is impossible, so the timestamp is unusable and the entry is read.
  expect(detailReads()).toEqual([5102, 5104, 5106, 5107, 5108]);
});

const prepare = (client: Client, extra: Record<string, unknown> = {}) => client.callTool({ name: 'prepare_activity_publication',
  arguments: { sourceActivityId: 6302, blockResults: [], ...extra } });

test('prepare_activity_publication reaches a draft for a page-3 source and stops paging once it is found', async () => {
  const result = await prepare(await connect());
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toMatchObject({ status: 'draft', source: { sourceActivityId: 6302, className: 'WOD', intendedDate: '2026-11-17' },
    activityDate: '2026-11-17' });
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5104), olderPage(8204)]);
  expect(maxInFlight).toBe(1);
});

test('prepare_activity_publication fails closed on a page that echoes its request cursor, without reading the source on it', async () => {
  pages[2] = { ...pages[2]!, lastLoaded: 8204 };
  const result = await prepare(await connect());
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5104), olderPage(8204)]);
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).toContain('INVALID_WORKOUT_RESPONSE');
  expect(requests.filter(r => r.url.pathname === '/api/activity/workout' || r.url.pathname.startsWith('/api/activity/samewod/'))).toEqual([]);
});

test('a source outside the traversal is missing with the pages read, the date reached and why it stopped', async () => {
  pages = [threePages()[0]!, { ...threePages()[1]!, lastLoaded: -1 }];
  const result = await prepare(await connect(), { sourceActivityId: 4401 });
  expect(result.structuredContent).toMatchObject({ status: 'missing', sourceActivityId: 4401 });
  const notices = (result.structuredContent as { notices: string[] }).notices.join('\n');
  expect(notices).toContain('Searched 2 gym feed pages back to 2026-11-25');
  expect(notices).toContain('end of the feed');
  expect(notices).not.toContain('current bounded publication view');
  expect(feedUrls.map(pageFormat)).toEqual(['0', '2']);
});

test('execute_activity_publication reverifies a page-3 source and confirms provenance without a stale result', async () => {
  const client = await connect();
  const prepared = await prepare(client, { blockResults: [{ blockIndex: 0, kind: 'time-seconds', value: 275 }] });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready' });
  let posts = 0;
  upstream.use(
    http.post('https://sample-gym.aimharder.es/api/activity', () => { posts++; return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' }); }),
    http.get('https://aimharder.es/api/activityCalendar', () => HttpResponse.json({ workouts: { '2026-11-17': { rates: { ids: [9001] }, TIPOWODs: {} } } })),
    http.get('https://aimharder.es/api/activity/workout', () => HttpResponse.json({ userId: 42, boxId: 200,
      recordDate: '17 de Noviembre de 2026', TIPOWODs: [{ ...sourceBlock, time: 275 }], ejerRate: [sourceExercise] })),
  );
  feedUrls.length = 0;
  const executed = await client.callTool({ name: 'execute_activity_publication', arguments: {
    actionReference: (prepared.structuredContent as { actionReference: string }).actionReference, confirmed: true } });
  expect(executed.structuredContent).toMatchObject({ status: 'confirmed', observedEntry: 'matched', sourceProvenance: { status: 'verified' } });
  expect(posts).toBe(1);
  // Source reverification before the POST and provenance after it each page to the source on page 3.
  expect(feedUrls.map(feedQuery)).toEqual([firstPage, olderPage(5104), olderPage(8204), firstPage, olderPage(5104), olderPage(8204)]);
  expect(maxInFlight).toBe(1);
});

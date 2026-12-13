import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';

const upstream = setupServer();
const connections: { client: Client; server: ReturnType<typeof createServer> }[] = [];
const requests: Array<{ method: string; path: string }> = [];
const sourceId = 8001;
const sourceBlock = { notes: 'Complete for time', deleted: false, type: 1, timecap: 600 };
const sourceExercise = { ejerId: 101, ejerName: 'Sample lift', tipoWOD: 0, formaReg: 4, tipoud: 4, valor2: '80' };
const detail = (extra: Record<string, unknown> = {}) => ({ recordDate: '28 de Septiembre de 2026',
  TIPOWODs: [sourceBlock], ejerRate: [sourceExercise], ...extra });
const feed = (elements: unknown[] = [{ id: sourceId, wodClass: 'WOD', ejerRate: [], TIPOWODs: [{ title: 'Sample WOD' }] }]) =>
  ({ timeLineContent: '7', timeLineFormat: '0', elements, curDate: '20260928' });
const copy = (extra: Record<string, unknown> = {}) => ({ box: [{ boxID: 200, userId: 300,
  date: '2026-09-28T00:00:00', rates: [sourceExercise], TIPOWODs: [sourceBlock],
  userNom: 'Publisher Private Name', userPic: 'private-image', ...extra }] });
const settings = (privacy = 1, privCast = 0) => ({ data: { name: 'Sample Athlete', boxId: 300, privacy, privCast,
  isAimfighter: false, languageId: 1 }, info: { version: '1.0' } });
const settingsUrl = 'https://aimharder.es/api/settings/context';

beforeAll(() => upstream.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-28T12:00:00Z'));
  requests.length = 0;
  upstream.use(
    http.post('https://login.aimharder.es/api/login', () => HttpResponse.json({
      data: { userData: { id: 42 }, auth: { authOK: true } },
    }, { headers: { 'Set-Cookie': 'amhrdrauth=synthetic-cookie; Domain=.aimharder.es; Path=/' } })),
    http.get('https://aimharder.es/api/whoami', () => HttpResponse.json({ data: [{ id: 42, roles: [
      { role: 'client', boid: 200, gym: 'Sample Gym', centre_url: 'sample-gym.aimharder.es' },
    ] }] })),
    http.get(settingsUrl, () => HttpResponse.json(settings())),
    http.get('https://sample-gym.aimharder.es/', () => HttpResponse.text('timeLineContent: 7, userID: 300')),
    http.get('https://sample-gym.aimharder.es/api/activity', () => HttpResponse.json(feed())),
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail())),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy())),
  );
});
upstream.events.on('request:start', ({ request }) => requests.push({ method: request.method, path: new URL(request.url).pathname }));
afterEach(async () => {
  for (const { client, server } of connections.splice(0)) { await client.close(); await server.close(); }
  upstream.resetHandlers(); vi.useRealTimers();
});
afterAll(() => upstream.close());
async function connect(extra: Record<string, string | undefined> = {}) {
  const server = createServer({ AIMHARDER_USERNAME: 'account@example.invalid', AIMHARDER_PASSWORD: 'synthetic-password',
    AIMHARDER_GYM_TIME_ZONES: '{"sample-gym":"Europe/Madrid"}', ...extra });
  const client = new Client({ name: 'publication-test', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair(); connections.push({ client, server });
  await server.connect(b); await client.connect(a); return client;
}
const prepare = (client: Client, extra: Record<string, unknown> = {}) => client.callTool({
  name: 'prepare_activity_publication', arguments: { sourceActivityId: sourceId,
    blockResults: [{ blockIndex: 0, kind: 'time-seconds', value: 275 }], ...extra },
});
const activityWrites = () => requests.filter(r => r.method === 'POST' && r.path === '/api/activity');

function rftSource(type: number | string = 10, variants = false) {
  const rft = { deleted: false, notes: 'Synthetic cap: seven minutes', type, timecap: '4',
    time: null, res: null, reps: null, sstipo: 0 };
  const blocks = [
    { deleted: false, notes: 'Synthetic warm-up', type: 11, timecap: 0 },
    { deleted: false, notes: '', type: 6 }, { deleted: false, notes: '', type: 6 },
    variants ? { ...rft, scaledops: ['EASY', 'HARD'], scaledver: [{ ...rft }, { ...rft }] } : rft,
  ];
  const exercises = blocks.map((_, tipoWOD) => {
    const row = { ...sourceExercise, tipoWOD, tipoud: 0, valor2: '12' };
    return variants && tipoWOD === 3 ? { ...row, scaledver: [row, row] } : row;
  });
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: blocks, ejerRate: exercises }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: blocks, rates: exercises }))),
  );
  return { blocks, exercises };
}

test.each([true, false])('RFT contract: rounds without an explicit time stay draft with confirmation policy %s', async requireConfirmation => {
  rftSource('10', true);
  const result = await prepare(await connect({ AIMHARDER_REQUIRE_PUBLICATION_CONFIRMATION: String(requireConfirmation) }), {
    variantLabel: 'HARD', blockResults: [{ blockIndex: 3, kind: 'rounds', value: 2 }],
    actualLoads: [{ exerciseIndex: 3, actualKilograms: '14', confirmedActual: true }],
  });
  expect(result.structuredContent).toMatchObject({ status: 'draft',
    requiredBlockResults: [{ blockIndex: 3, kind: 'time-seconds' }] });
  expect(result.structuredContent).not.toHaveProperty('actionReference');
  expect(activityWrites()).toHaveLength(0);
});

test('RFT contract: time alone still requires explicitly entered completed rounds', async () => {
  rftSource();
  const result = await prepare(await connect(), { blockResults: [{ blockIndex: 3, kind: 'time-seconds', value: 400 }] });
  expect(result.structuredContent).toMatchObject({ status: 'draft', requiredBlockResults: [{ blockIndex: 3, kind: 'rounds' }] });
  expect(result.structuredContent).not.toHaveProperty('actionReference');
  expect(activityWrites()).toHaveLength(0);
});

test('RFT contract: copied results and a cap note never replace explicit achieved values', async () => {
  const { blocks } = rftSource();
  Object.assign(blocks[3]!, { time: '07:00', reps: '4', res: '0' });
  const result = await prepare(await connect(), { blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '14', confirmedActual: true },
  ] });
  expect(result.structuredContent).toMatchObject({ status: 'draft', requiredBlockResults: [
    { blockIndex: 3, kind: 'time-seconds' }, { blockIndex: 3, kind: 'rounds' },
  ] });
  expect(result.structuredContent).not.toHaveProperty('actionReference');
  expect(activityWrites()).toHaveLength(0);
});

test('RFT contract: requirements use the selected variant and skip deleted or non-scoring blocks', async () => {
  const { blocks } = rftSource(10, true);
  const block = blocks[3]!;
  const variants = 'scaledver' in block ? block.scaledver : [];
  Object.assign(variants[0]!, { type: 2 });
  const client = await connect();
  const query = { blockResults: [{ blockIndex: 3, kind: 'rounds', value: 2 }] };
  expect((await prepare(client, { ...query, variantLabel: 'EASY' })).structuredContent).toMatchObject({ status: 'ready' });
  expect((await prepare(client, { ...query, variantLabel: 'HARD' })).structuredContent).toMatchObject({ status: 'draft',
    requiredBlockResults: [{ blockIndex: 3, kind: 'time-seconds' }] });
  Object.assign(variants[1]!, { sstipo: 2 });
  const loadOnly = { variantLabel: 'HARD', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '14', confirmedActual: true },
  ] };
  expect((await prepare(client, loadOnly)).structuredContent).toMatchObject({ status: 'ready' });
  Object.assign(variants[1]!, { sstipo: 0, deleted: true });
  expect((await prepare(client, loadOnly)).structuredContent).toMatchObject({ status: 'ready' });
  expect(activityWrites()).toHaveLength(0);
});

test.each([10, '10'])('RFT contract: type %s sends editor field semantics and confirms only matching own results', async type => {
  const { blocks, exercises } = rftSource(type, true);
  const client = await connect();
  const query = { variantLabel: 'HARD', blockResults: [
    { blockIndex: 3, kind: 'time-seconds', value: 400 },
    { blockIndex: 3, kind: 'rounds', value: 2 },
    { blockIndex: 3, kind: 'repetitions', value: 7 },
  ] };
  let swapped = false;
  acceptedReadback();
  upstream.use(
    http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
      const form = await request.formData();
      const sent = JSON.parse(String(form.get('TIPOWODs')));
      // The official RFT editor labels twodReps as rounds and twodRes as last-round repetitions.
      expect(sent[3]).toMatchObject({ timecap: '4', time: '06:40', reps: '2', res: '7', selectedscaling: 1 });
      expect(sent[3].scaledver[1]).toMatchObject({ time: '06:40', reps: '2', res: '7' });
      expect(sent[3].scaledver[0]).toMatchObject({ time: null, reps: null, res: null });
      return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
    }),
    http.get('https://aimharder.es/api/activity/workout', () => HttpResponse.json({ userId: 42, boxId: 200,
      ...detail({ TIPOWODs: blocks.map((block, index) => index === 3
        ? { ...block, scaledops: undefined, scaledver: undefined, time: 400, reps: swapped ? 7 : 2, res: swapped ? 2 : 7 } : block),
      ejerRate: exercises.map(row => ({ ...row, scaledver: undefined })) }),
    })),
  );
  const prepared = await prepare(client, query);
  expect(prepared.structuredContent).toMatchObject({ status: 'ready' });
  expect((await execute(client, (prepared.structuredContent as { actionReference: string }).actionReference)).structuredContent)
    .toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
  expect(activityWrites()).toHaveLength(1);
  swapped = true;
  const second = await prepare(client, query);
  expect((await execute(client, (second.structuredContent as { actionReference: string }).actionReference)).structuredContent)
    .toMatchObject({ status: 'uncertain', observedEntry: 'conflicting' });
  expect(activityWrites()).toHaveLength(2);
});

test('RFT contract: completed rounds cannot exceed the prescribed target', async () => {
  rftSource();
  const result = await prepare(await connect(), { blockResults: [
    { blockIndex: 3, kind: 'time-seconds', value: 400 }, { blockIndex: 3, kind: 'rounds', value: 5 },
  ] });
  expect(result.structuredContent).toMatchObject({ status: 'unsupported' });
  expect(result.structuredContent).not.toHaveProperty('actionReference');
  expect(activityWrites()).toHaveLength(0);
});

test.each([true, false, null, '', '0x4', '4.5', 0, -1])('RFT contract: unsupported target %j cannot authorize completed rounds', async timecap => {
  const { blocks } = rftSource();
  Object.assign(blocks[3]!, { timecap });
  const result = await prepare(await connect(), { blockResults: [
    { blockIndex: 3, kind: 'time-seconds', value: 400 }, { blockIndex: 3, kind: 'rounds', value: 2 },
  ] });
  expect(result.structuredContent).toMatchObject({ status: 'unsupported' });
  expect(result.structuredContent).not.toHaveProperty('actionReference');
  expect(activityWrites()).toHaveLength(0);
});

test('ready preview uses independent account audience, exact source and structured time without writing', async () => {
  const result = await prepare(await connect());
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toMatchObject({ status: 'ready', gym: { id: 'sample-gym', timeZoneStatus: 'user-confirmed' },
    source: { sourceActivityId: sourceId, className: 'WOD', intendedDate: '2026-09-28' },
    activityDate: '2026-09-28', audience: { publication: 'followers', wodTvResults: true },
    blockResults: [{ blockIndex: 0, kind: 'time-seconds', value: 275 }], actionReference: expect.any(String) });
  expect(JSON.stringify(result)).not.toMatch(/Publisher Private Name|private-image|userId|boxID|cookie|password/);
  expect(activityWrites()).toHaveLength(0);
});

test.each([
  ['an HTML page (the old settings page)', '<!doctype html><div id="root"></div>'],
  ['truncated JSON', '{"data":'],
])('an account settings response that is %s fails closed before any workout read', async (_name, body) => {
  const client = await connect();
  upstream.use(http.get(settingsUrl, () => HttpResponse.text(body)));
  const result = await prepare(client);
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).toContain('INVALID_ACTIVITY_PREFERENCES');
  expect(requests.filter(r => r.path === '/' || r.path.startsWith('/api/activity'))).toHaveLength(0);
  expect(activityWrites()).toHaveLength(0);
});

test('missing source in bounded feed has no reference and never probes an arbitrary source ID', async () => {
  const result = await prepare(await connect(), { sourceActivityId: 9999 });
  expect(result.structuredContent).toMatchObject({ status: 'missing' });
  expect(result.structuredContent).not.toHaveProperty('actionReference');
  expect(requests.filter(r => r.path.startsWith('/api/activity/workout') || r.path.startsWith('/api/activity/samewod'))).toHaveLength(0);
  expect(activityWrites()).toHaveLength(0);
});

test('unsupported audience, source identity, date and score kind never issue a reference', async () => {
  const client = await connect();
  upstream.use(http.get(settingsUrl, () => HttpResponse.json(settings(9))));
  expect((await prepare(client)).isError).toBe(true);
  upstream.use(http.get(settingsUrl, () => HttpResponse.json(settings())));
  upstream.use(http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ boxID: 201 }))));
  expect((await prepare(client)).isError).toBe(true);
  upstream.use(http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy())));
  for (const extra of [{ activityDate: '2026-09-29' }, { blockResults: [{ blockIndex: 0, kind: 'kilograms', value: 10 }] },
    { blockResults: [{ blockIndex: 0, kind: 'time-seconds', value: 0 }] }]) {
    const result = await prepare(client, extra);
    expect(result.structuredContent).toMatchObject({ status: 'unsupported' });
    expect(result.structuredContent).not.toHaveProperty('actionReference');
  }
  expect(activityWrites()).toHaveLength(0);
});

test('comment-only remains a read-only draft; arbitrary text, inaccessible gym and assumed zone fail', async () => {
  const client = await connect();
  const draft = await prepare(client, { blockResults: [], comment: 'Only prose' });
  expect(draft.structuredContent).toMatchObject({ status: 'draft' });
  expect(draft.structuredContent).not.toHaveProperty('actionReference');
  for (const extra of [
    { blockResults: [{ blockIndex: 0, kind: 'free-text', value: 'faster' }] }, { gymId: 'other-gym' }]) {
    expect((await prepare(client, extra)).isError).toBe(true);
  }
  expect((await prepare(await connect({ AIMHARDER_GYM_TIME_ZONES: undefined }))).isError).toBe(true);
  expect(activityWrites()).toHaveLength(0);
});

test('requires one explicit level among several and verifies its Copy replacement', async () => {
  const variants = ['EASY', 'HARD'];
  const block = { ...sourceBlock, scaledops: variants, scaledver: [
    { ...sourceBlock, notes: 'Easier time target' }, { ...sourceBlock, notes: 'Harder time target' },
  ] };
  const exercise = { ...sourceExercise, scaledver: [
    { ...sourceExercise, ejerName: 'Easy lift' }, { ...sourceExercise, ejerName: 'Hard lift' },
  ] };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [block], ejerRate: [exercise] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [block], rates: [exercise] }))),
  );
  const client = await connect();
  const missing = await prepare(client);
  expect(missing.structuredContent).toMatchObject({ status: 'unsupported' });
  expect(missing.structuredContent).not.toHaveProperty('actionReference');
  const chosen = await prepare(client, { variantLabel: 'EASY' });
  expect(chosen.structuredContent).toMatchObject({ status: 'ready', variantLabel: 'EASY' });
  upstream.use(http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({
    TIPOWODs: [block], rates: [{ ...exercise, scaledver: [null, exercise.scaledver[1]] }],
  }))));
  expect((await prepare(client, { variantLabel: 'EASY' })).isError).toBe(true);
  expect(activityWrites()).toHaveLength(0);
});

test('Copy split-load normalization keeps the exact source alternatives through preview and readback', async () => {
  const block = { ...sourceBlock, scaledops: ['SCALED', 'RX'], scaledver: [sourceBlock, sourceBlock] };
  const base = { ...sourceExercise, ejerName: 'Sample dumbbell movement', tipoud: 0, valor2: '15/10' };
  const scaled = { ...base, valor2h: '15', valor2m: '10' };
  const rx = { ...base, valor2: '22.5/15', valor2h: '22.5', valor2m: '15' };
  const source = { ...base, scaledver: [scaled, rx] };
  const copied = { ...base, valor2: '15', valor2h: '15', valor2m: '10',
    scaledver: [{ ...scaled, valor2: '15' }, { ...rx, valor2: '22.5' }] };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({
      TIPOWODs: [block], ejerRate: [source],
    }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({
      TIPOWODs: [block], rates: [copied],
    }))),
  );
  const client = await connect();
  const prepared = await prepare(client, { variantLabel: 'RX' });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready', variantLabel: 'RX',
    prescription: { exercises: [{ name: 'Sample dumbbell movement', prescription: {
      valor2: '22.5/15', valor2h: '22.5', valor2m: '15', loadUnit: 'kg',
    } }] },
  });
  let form: FormData | undefined;
  acceptedReadback({ detail: { userId: 42, boxId: 200,
    ...detail({ TIPOWODs: [{ ...block, selectedscaling: 1, scaledver: [sourceBlock,
      { ...sourceBlock, time: 275 }] }], ejerRate: [copied] }),
  } });
  upstream.use(http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
    form = await request.formData();
    return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
  }));
  const reference = (prepared.structuredContent as { actionReference: string }).actionReference;
  expect((await execute(client, reference)).structuredContent).toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
  const sent = JSON.parse(String(form!.get('ejerRate')));
  expect(sent[0]).toMatchObject({ valor2: '22.5', valor2h: '22.5', valor2m: '15' });
  expect(sent[0].scaledver[1]).toMatchObject({ valor2: '22.5', valor2h: '22.5', valor2m: '15' });
  expect(activityWrites()).toHaveLength(1);
  upstream.use(http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({
    TIPOWODs: [block], rates: [{ ...copied, scaledver: [copied.scaledver[0],
      { ...copied.scaledver[1], valor2m: '16' }] }],
  }))));
  expect((await prepare(client, { variantLabel: 'RX' })).isError).toBe(true);
  expect(activityWrites()).toHaveLength(1);
});

test('Copy unsplit-load mirror prepares, records an actual load and verifies the readback', async () => {
  // Observed shape (2026-12-10): the detail shows one %RM load, Copy mirrors it into valor2h.
  const source = { ...sourceExercise, valor2: '40' };
  const copied = { ...source, valor2h: '40', valor2m: null };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ ejerRate: [source] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ rates: [copied] }))),
  );
  const client = await connect();
  const draft = await prepare(client, { blockResults: [] });
  expect(draft.structuredContent).toMatchObject({ status: 'draft',
    prescription: { exercises: [{ prescription: { valor2: '40', loadUnit: '%RM' } }] } });
  const { exerciseSuggestions } = draft.structuredContent as { exerciseSuggestions: Array<{ alternatives: unknown[] }> };
  expect(exerciseSuggestions).toHaveLength(1);
  expect(exerciseSuggestions[0]!.alternatives).toHaveLength(1);
  expect(exerciseSuggestions[0]).toMatchObject({ exerciseIndex: 0, alternatives: [{ sourceAlternative: 'single' }] });

  const prepared = await prepare(client, { actualLoads: [{ exerciseIndex: 0, actualKilograms: '32', confirmedActual: true }] });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready' });
  const reference = (prepared.structuredContent as { actionReference: string }).actionReference;
  const recorded = (row: Record<string, unknown>) => acceptedReadback({ detail: { userId: 42, boxId: 200,
    ...detail({ TIPOWODs: [{ ...sourceBlock, time: 275 }], ejerRate: [{ ...copied, valor2: '32', tipoud: 0, ...row }] }) } });
  let form: FormData | undefined;
  recorded({});
  upstream.use(http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
    form = await request.formData();
    return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
  }));
  expect((await execute(client, reference)).structuredContent).toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
  expect(JSON.parse(String(form!.get('ejerRate')))[0]).toMatchObject({ valor2: '32', tipoud: 0, valor2h: '40', valor2m: null });

  const stringUnit = await prepare(client, { actualLoads: [{ exerciseIndex: 0, actualKilograms: '32', confirmedActual: true }] });
  recorded({ tipoud: '0' });
  expect((await execute(client, (stringUnit.structuredContent as { actionReference: string }).actionReference,
    { acknowledgePossibleDuplicate: true })).structuredContent).toMatchObject({ observedEntry: 'matched' });
  for (const mismatch of [{ valor2h: '41' }, { valor2m: '40' }, { valor2h: 40 },
    { tipoud: null }, { tipoud: '' }, { tipoud: false }]) {
    const again = await prepare(client, { actualLoads: [{ exerciseIndex: 0, actualKilograms: '32', confirmedActual: true }] });
    recorded(mismatch);
    const result = await execute(client, (again.structuredContent as { actionReference: string }).actionReference,
      { acknowledgePossibleDuplicate: true });
    expect(result.structuredContent, JSON.stringify(mismatch)).toMatchObject({ observedEntry: 'conflicting' });
  }
});

test('a confirmed actual kilogram load replaces only the selected fixed-kg exercise value', async () => {
  const block = { ...sourceBlock, scaledops: ['SCALED', 'RX'], scaledver: [sourceBlock, sourceBlock] };
  const base = { ...sourceExercise, ejerName: 'Sample dumbbell movement', tipoud: 0, valor2: '15/10' };
  const scaled = { ...base, valor2: '15/10', valor2h: '15', valor2m: '10' };
  const rx = { ...base, valor2: '22.5/15', valor2h: '22.5', valor2m: '15' };
  const copied = { ...base, valor2: '15', valor2h: '15', valor2m: '10', scaledver: [
    { ...scaled, valor2: '15' }, { ...rx, valor2: '22.5' },
  ] };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({
      TIPOWODs: [block], ejerRate: [{ ...base, scaledver: [scaled, rx] }],
    }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({
      TIPOWODs: [block], rates: [copied],
    }))),
  );
  const client = await connect();
  const prepared = await prepare(client, { variantLabel: 'RX', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '15', confirmedActual: true },
  ] });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready', actualLoads: [{
    originalPrescription: { valor2: '22.5/15', valor2h: '22.5', valor2m: '15', loadUnit: 'kg' },
    actualKilograms: '15', sourceAlternative: null,
    calculatedSuggestion: { status: 'unavailable', reason: 'already-prescribed-in-kilograms' },
  }] });
  let form: FormData | undefined;
  acceptedReadback({ detail: { userId: 42, boxId: 200,
    ...detail({ TIPOWODs: [{ ...block, selectedscaling: 1 }], ejerRate: [{ ...copied, scaledver: [
      copied.scaledver[0], { ...copied.scaledver[1], valor2: '15' },
    ] }] }),
  } });
  upstream.use(http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
    form = await request.formData();
    return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
  }));
  const reference = (prepared.structuredContent as { actionReference: string }).actionReference;
  expect((await execute(client, reference)).structuredContent).toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
  const sent = JSON.parse(String(form!.get('ejerRate')));
  expect(sent[0]).toMatchObject({ valor2: '15', valor2h: '22.5', valor2m: '15' });
  expect(sent[0].scaledver[0]).toMatchObject({ valor2: '15', valor2h: '15', valor2m: '10' });
  expect(sent[0].scaledver[1]).toMatchObject({ valor2: '15', valor2h: '22.5', valor2m: '15', tipoud: 0 });
  expect(activityWrites()).toHaveLength(1);
  acceptedReadback({ detail: { userId: 42, boxId: 200,
    ...detail({ TIPOWODs: [{ ...block, selectedscaling: 1 }], ejerRate: [{ ...copied, scaledver: [
      copied.scaledver[0], { ...copied.scaledver[1], valor2: '16' },
    ] }] }),
  } });
  const second = await prepare(client, { variantLabel: 'RX', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '15', confirmedActual: true },
  ] });
  expect((await execute(client, (second.structuredContent as { actionReference: string }).actionReference)).structuredContent)
    .toMatchObject({ status: 'uncertain', observedEntry: 'conflicting' });
  expect(activityWrites()).toHaveLength(2);
});

test.each([{ valor2: null, tipoud: 0 }, { valor2: '', tipoud: '0' }, { valor2: undefined, tipoud: 0 }])(
  'an empty kilogram load field accepts an actual load and verifies its persisted value (%j)', async fields => {
    const exercise = { ...sourceExercise, ...fields };
    upstream.use(
      http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ ejerRate: [exercise] }))),
      http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ rates: [exercise] }))),
    );
    const client = await connect();
    const query = { blockResults: [], actualLoads: [{ exerciseIndex: 0, actualKilograms: '12', confirmedActual: true }] };
    const prepared = await prepare(client, query);
    expect(prepared.structuredContent).toMatchObject({ status: 'ready', actualLoads: [{
      actualKilograms: '12', originalPrescription: { formaReg: 4, tipoud: fields.tipoud },
      calculatedSuggestion: { status: 'unavailable', reason: 'no-relative-load-prescription' },
    }] });
    const preview = prepared.structuredContent as { actionReference: string; actualLoads: Array<{ originalPrescription: unknown }> };
    expect(preview.actualLoads[0]!.originalPrescription).not.toHaveProperty('loadUnit');
    expect(activityWrites()).toHaveLength(0);
    expect(requests.filter(row => row.path.startsWith('/api/exercise/'))).toHaveLength(0);
    let form: FormData | undefined;
    acceptedReadback({ detail: { userId: 42, boxId: 200, ...detail({ ejerRate: [{ ...exercise, valor2: '12', tipoud: 0 }] }) } });
    upstream.use(http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
      form = await request.formData();
      return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
    }));
    expect((await execute(client, preview.actionReference)).structuredContent)
      .toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
    expect(JSON.parse(String(form!.get('ejerRate')))).toEqual([{ ...exercise, valor2: '12', tipoud: 0 }]);
    expect(activityWrites()).toHaveLength(1);
    acceptedReadback({ detail: { userId: 42, boxId: 200, ...detail({ ejerRate: [{ ...exercise, valor2: '13', tipoud: 0 }] }) } });
    const second = await prepare(client, query);
    expect((await execute(client, (second.structuredContent as { actionReference: string }).actionReference)).structuredContent)
      .toMatchObject({ status: 'uncertain', observedEntry: 'conflicting' });
    expect(activityWrites()).toHaveLength(2);
  },
);

test.each([{ formaReg: 3, tipoud: 0 }, { formaReg: 4, tipoud: null },
  { formaReg: 4, tipoud: 99 }, { formaReg: 6, tipoud: 0 }])(
  'an empty load still rejects an unsupported kilogram destination (%j)', async fields => {
    const exercise = { ...sourceExercise, ...fields, valor2: null };
    upstream.use(
      http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ ejerRate: [exercise] }))),
      http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ rates: [exercise] }))),
    );
    const result = await prepare(await connect(), { blockResults: [], actualLoads: [
      { exerciseIndex: 0, actualKilograms: '12', confirmedActual: true },
    ] });
    expect(result.structuredContent).toMatchObject({ status: 'unsupported' });
    expect(result.structuredContent).not.toHaveProperty('actionReference');
    expect(activityWrites()).toHaveLength(0);
  },
);

test('Copy editor preserves a strength complex while recording explicit kilograms in a pounds field', async () => {
  const published = { ...sourceBlock, notes: 'Warm-up<br />\n<br />\nLift<br />' };
  const copied = { ...published, notes: 'Warm-up\n\nLift\n' };
  const row = { ...sourceExercise, tipoud: 1, valor2: null, valor1: ['12', '12', '12'], complex: 1, complexrep: '2' };
  const sibling = { ...row, ejerId: 102, ejerName: 'Second lift', complex: '1' };
  const rows = [row, sibling];
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [published], ejerRate: rows }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [copied], rates: rows }))),
  );
  const client = await connect();
  const prepared = await prepare(client, { actualLoads: [{ exerciseIndex: 0, actualKilograms: '12.5', confirmedActual: true }] });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready', actualLoads: [
    { actualKilograms: '12.5', originalPrescription: { tipoud: 1, complex: 1, complexrep: '2' } },
  ] });
  expect(activityWrites()).toHaveLength(0);

  const actual = { ...row, tipoud: 0, valor2: '12.5' };
  acceptedReadback({ detail: { userId: 42, boxId: 200, ...detail({
    TIPOWODs: [{ ...copied, time: 275 }], ejerRate: [actual, sibling],
  }) } });
  upstream.use(http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
    const form = await request.formData();
    expect(JSON.parse(String(form.get('ejerRate')))).toEqual([actual, sibling]);
    return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
  }));
  expect((await execute(client, (prepared.structuredContent as { actionReference: string }).actionReference)).structuredContent)
    .toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
  expect(activityWrites()).toHaveLength(1);
});

test('nested Copy variants and decimal-string exercise IDs permit a read-only preview', async () => {
  const labels = ['SCALED', 'INTERMEDIATE', 'RX'];
  const block = { ...sourceBlock, scaledops: labels, scaledver: [sourceBlock, sourceBlock,
    { ...sourceBlock, scaledver: [sourceBlock, { ...sourceBlock, scaledver: [sourceBlock] }] }] };
  const base = { ...sourceExercise, tipoud: 0, valor2: '15/10' };
  const alternatives = labels.map((_, index) => ({ ...base, ejerId: '101',
    valor2: index === 2 ? '22.5/15' : '15/10', valor2h: index === 2 ? '22.5' : '15',
    valor2m: index === 2 ? '15' : '10',
    ...(index === 2 ? { scaledver: [base, { ...base, tipoWOD: undefined, scaledver: [base] }] } : {}),
  }));
  const source = { ...base, scaledver: alternatives };
  const copied = { ...base, valor2: '15', valor2h: '15', valor2m: '10',
    scaledver: alternatives.map((row, index) => ({ ...row, valor2: index === 2 ? '22.5' : '15' })) };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [block], ejerRate: [source] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [block], rates: [copied] }))),
  );
  const result = await prepare(await connect(), { variantLabel: 'RX', blockResults: [
    { blockIndex: 0, kind: 'repetitions', value: 130 },
  ], actualLoads: [{ exerciseIndex: 0, actualKilograms: '15', confirmedActual: true }] });
  expect(result.structuredContent).toMatchObject({ status: 'ready', variantLabel: 'RX',
    prescription: { exercises: [{ sourceExerciseId: 101 }] },
    actualLoads: [{ exerciseIndex: 0, actualKilograms: '15' }], actionReference: expect.any(String) });
  expect(activityWrites()).toHaveLength(0);
});

async function execute(client: Client, reference: string, extra: Record<string, unknown> = {}) {
  return client.callTool({ name: 'execute_activity_publication', arguments: {
    actionReference: reference, confirmed: true, ...extra,
  } });
}
function acceptedReadback(options: { response?: unknown; calendar?: unknown; detail?: unknown } = {}) {
  upstream.use(
    http.post('https://sample-gym.aimharder.es/api/activity', () => HttpResponse.json(options.response ?? {
      errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001',
    })),
    http.get('https://aimharder.es/api/activityCalendar', () => HttpResponse.json(options.calendar ?? {
      workouts: { '2026-09-28': { rates: { ids: [9001] }, TIPOWODs: {} } },
    })),
    http.get('https://aimharder.es/api/activity/workout', () => HttpResponse.json(options.detail ?? {
      userId: 42, boxId: 200, ...detail({ TIPOWODs: [{ ...sourceBlock, time: 275 }] }),
    })),
  );
}

test.each([true, false])('confirmation policy %s preserves publication and own read-back', async requireConfirmation => {
  const client = await connect({ AIMHARDER_REQUIRE_PUBLICATION_CONFIRMATION: String(requireConfirmation) });
  const prepared = (await prepare(client)).structuredContent as { actionReference: string };
  let form: FormData | undefined;
  acceptedReadback();
  upstream.use(http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
    form = await request.formData();
    return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
  }));
  const result = await execute(client, prepared.actionReference, requireConfirmation ? {} : { confirmed: undefined });
  expect(result.structuredContent).toMatchObject({ status: 'confirmed', responseStatus: 'accepted', acceptedResponseId: 9001, observedEntry: 'matched' });
  expect(activityWrites()).toHaveLength(1);
  expect([...form!.keys()].sort()).toEqual(['conCom', 'conComInside', 'selectedDate', 'copyId', 'imagesCargadas', 'ejerRate',
    'TIPOWODs', 'homeVideoID', 'boxLocation', 'valueWithMentions', 'mentionsCollection', 'wodSchedule'].sort());
  expect(JSON.parse(String(form!.get('ejerRate')))).toEqual([sourceExercise]);
  expect(JSON.parse(String(form!.get('TIPOWODs')))).toEqual([{ ...sourceBlock, time: '04:35' }]);
  expect(String(form!.get('copyId'))).toBe(String(sourceId));
  expect(JSON.stringify(result)).not.toMatch(/Publisher Private Name|private-image|synthetic-cookie|synthetic-password/);
  expect((await execute(client, prepared.actionReference, requireConfirmation ? {} : { confirmed: undefined })).isError).toBe(true);
  expect(activityWrites()).toHaveLength(1);
});

test('rejection diagnostics retain counts and bounded field indices without private error contents or a retry', async () => {
  const client = await connect();
  const prepared = (await prepare(client)).structuredContent as { actionReference: string };
  acceptedReadback({ response: {
    errors: ['Private member name and token', { password: 'private-password' }],
    errorWODsID: [0, '0', 42, -1, 0.5, '01', 'private-block'], errorWODsType: [0, 'private-type'],
    errorEjerID: ['0', 0, 42, -1, 0.5, '00', { userId: 42 }], id: '9001',
  } });
  const result = await execute(client, prepared.actionReference);
  expect(result.structuredContent).toMatchObject({ status: 'rejected', acceptedResponseId: null,
    observedEntry: 'unidentified', rejectionDiagnostics: {
      errorCounts: { general: 2, blockReferences: 7, blockTypes: 2, exerciseReferences: 7 },
      blockIndices: [0], exerciseIndices: [0],
    },
  });
  expect(JSON.stringify(result)).not.toMatch(/Private member|token|password|private-block|private-type|userId/);
  expect(activityWrites()).toHaveLength(1);
  expect(requests.filter(row => row.path === '/api/activityCalendar')).toHaveLength(1);
  expect((await execute(client, prepared.actionReference)).isError).toBe(true);
  expect(activityWrites()).toHaveLength(1);
});

test('missing confirmation, changed preferences, expired and reused references send no write', async () => {
  const client = await connect();
  const one = (await prepare(client)).structuredContent as { actionReference: string };
  expect((await execute(client, one.actionReference, { confirmed: false })).isError).toBe(true);
  upstream.use(http.get(settingsUrl, () => HttpResponse.json(settings(4))));
  expect((await execute(client, one.actionReference)).structuredContent).toMatchObject({ status: 'stale' });
  expect((await execute(client, one.actionReference)).isError).toBe(true);
  upstream.use(http.get(settingsUrl, () => HttpResponse.json(settings())));
  const two = (await prepare(client)).structuredContent as { actionReference: string };
  vi.setSystemTime(new Date('2026-09-28T12:03:00Z'));
  expect((await execute(client, two.actionReference)).isError).toBe(true);
  expect(activityWrites()).toHaveLength(0);
});

test('accepted ID alone, conflicting owner, explicit rejection and transport uncertainty stay distinct', async () => {
  const client = await connect();
  acceptedReadback({ calendar: { workouts: [] } });
  const missing = (await prepare(client)).structuredContent as { actionReference: string };
  expect((await execute(client, missing.actionReference)).structuredContent).toMatchObject({ status: 'uncertain', responseStatus: 'accepted', observedEntry: 'missing' });
  acceptedReadback({ detail: { userId: 43, boxId: 200, ...detail({ TIPOWODs: [{ ...sourceBlock, time: 275 }] }) } });
  const otherOwner = (await prepare(client)).structuredContent as { actionReference: string };
  expect((await execute(client, otherOwner.actionReference)).structuredContent).toMatchObject({ status: 'uncertain', observedEntry: 'unreadable' });
  acceptedReadback({ response: { errors: ['denied'], errorWODsID: [], errorWODsType: [], errorEjerID: [] } });
  const rejected = (await prepare(client)).structuredContent as { actionReference: string };
  expect((await execute(client, rejected.actionReference)).structuredContent).toMatchObject({ status: 'rejected', responseStatus: 'rejected' });
  upstream.use(http.post('https://sample-gym.aimharder.es/api/activity', () => HttpResponse.error()));
  const timedOut = (await prepare(client)).structuredContent as { actionReference: string };
  expect((await execute(client, timedOut.actionReference)).structuredContent).toMatchObject({ status: 'uncertain', responseStatus: 'uncertain' });
  expect(activityWrites()).toHaveLength(4);
});

test('a response without an ID does not turn an unlinked calendar row into an absence claim', async () => {
  const client = await connect();
  acceptedReadback({ response: { errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [] } });
  const prepared = (await prepare(client)).structuredContent as { actionReference: string };
  expect((await execute(client, prepared.actionReference)).structuredContent).toMatchObject({
    status: 'uncertain', responseStatus: 'uncertain', acceptedResponseId: null, observedEntry: 'unidentified',
  });
  expect(activityWrites()).toHaveLength(1);
});

test('a requested comment must match the own detail before publication is confirmed', async () => {
  const client = await connect();
  for (const [readback, expected] of [
    [{ activityDesc: 'A steady session' }, 'confirmed'],
    [{ activityDesc: 'A different session' }, 'uncertain'],
    [{}, 'uncertain'],
  ] as const) {
    acceptedReadback({ detail: { userId: 42, boxId: 200,
      ...detail({ TIPOWODs: [{ ...sourceBlock, time: 275 }], ...readback }),
    } });
    const prepared = (await prepare(client, { comment: 'A steady session' })).structuredContent as { actionReference: string };
    const result = await execute(client, prepared.actionReference);
    expect(result.structuredContent).toMatchObject({ status: expected, observedEntry: expected === 'confirmed' ? 'matched'
      : 'activityDesc' in readback ? 'conflicting' : 'unverified-comment' });
  }
  expect(activityWrites()).toHaveLength(3);
});

test('unsupported Copy transport fields stop before the write', async () => {
  const client = await connect();
  const prepared = (await prepare(client)).structuredContent as { actionReference: string };
  upstream.use(http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({
    TIPOWODs: [{ ...sourceBlock, link: ['https://example.invalid/unsupported'] }],
  }))));
  expect((await execute(client, prepared.actionReference)).structuredContent).toMatchObject({ status: 'stale' });
  expect(activityWrites()).toHaveLength(0);
});

test('selected variant records actual kilograms in its effective row and preserves unselected prescriptions', async () => {
  const block = { ...sourceBlock, scaledops: ['EASY', 'HARD'], scaledver: [
    { ...sourceBlock, notes: 'Easy' }, { ...sourceBlock, notes: 'Hard' },
  ] };
  const easy = { ...sourceExercise, ejerName: 'Easy lift', valor2: '85', valor2h: '85', valor2m: '75' };
  const hard = { ...sourceExercise, ejerName: 'Hard lift', valor2: '90' };
  const exercise = { ...sourceExercise, scaledver: [easy, hard] };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [block], ejerRate: [exercise] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [block], rates: [exercise] }))),
  );
  const client = await connect();
  const prepared = await prepare(client, { variantLabel: 'EASY', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '72.5', sourceAlternative: 'female', confirmedActual: true },
  ] });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready', actualLoads: [{
    originalPrescription: { valor2h: '85', valor2m: '75', loadUnit: '%RM' },
    actualKilograms: '72.5', sourceAlternative: 'female',
  }] });
  let sent: FormData | undefined;
  const submitted = { ...exercise, scaledver: [{ ...easy, valor2: '72.5', tipoud: 0 }, hard] };
  upstream.use(
    http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
      sent = await request.formData();
      return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
    }),
    http.get('https://aimharder.es/api/activityCalendar', () => HttpResponse.json({ workouts: {
      '2026-09-28': { rates: { ids: [9001] }, TIPOWODs: {} },
    } })),
    http.get('https://aimharder.es/api/activity/workout', () => HttpResponse.json({ userId: 42, boxId: 200,
      ...detail({ TIPOWODs: [{ ...block, selectedscaling: 0 }], ejerRate: [submitted] }),
    })),
  );
  const result = await execute(client, String((prepared.structuredContent as { actionReference: string }).actionReference));
  expect(result.structuredContent).toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
  const sentRows = JSON.parse(String(sent!.get('ejerRate')));
  expect(sentRows[0].valor2).toBe('72.5');
  expect(sentRows[0].tipoud).toBe(0);
  expect(sentRows[0].scaledver[0]).toMatchObject({ valor2: '72.5', tipoud: 0, valor2h: '85', valor2m: '75' });
  expect(sentRows[0].scaledver[1]).toMatchObject({ valor2: '90', tipoud: 4 });
  expect(JSON.parse(String(sent!.get('TIPOWODs')))[0].selectedscaling).toBe(0);
  expect(activityWrites()).toHaveLength(1);
});

test('manual kilograms need an explicit actual confirmation and supported split selection', async () => {
  const client = await connect();
  for (const actualLoads of [
    [{ exerciseIndex: 0, actualKilograms: '80' }],
    [{ exerciseIndex: 0, actualKilograms: '80', sourceAlternative: 'male', confirmedActual: true }],
  ]) {
    const result = await prepare(client, { blockResults: [], actualLoads });
    expect(result.isError || (result.structuredContent as { status?: string })?.status === 'unsupported').toBe(true);
  }
  const split = { ...sourceExercise, valor2h: '85', valor2m: null };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ ejerRate: [split] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ rates: [split] }))),
  );
  expect((await prepare(client, { blockResults: [], actualLoads: [{
    exerciseIndex: 0, actualKilograms: '70', sourceAlternative: 'female', confirmedActual: true,
  }] })).structuredContent).toMatchObject({ status: 'unsupported' });
  expect(activityWrites()).toHaveLength(0);
});

test('manual kilograms prepare without a source exercise ID or personal RM read', async () => {
  const row = { ...sourceExercise, ejerId: undefined };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ ejerRate: [row] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ rates: [row] }))),
  );
  const result = await prepare(await connect(), { blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '80', confirmedActual: true },
  ] });
  expect(result.structuredContent).toMatchObject({ status: 'ready', actualLoads: [{ actualKilograms: '80', calculatedSuggestion: {
    status: 'unavailable', reason: 'source-exercise-id-unavailable', loadKilograms: null,
  } }] });
  expect(requests.filter(r => r.path.startsWith('/api/exercise/'))).toHaveLength(0);
  expect(activityWrites()).toHaveLength(0);
});

const rmDate = (day: number) => Date.UTC(2026, 8, day);
function ownRm(extra: Record<string, unknown> = {}) {
  return { id: '101', name: 'Sample lift', chartUserId: 42,
    chartData1RM: [
      { date: rmDate(20), lbs: '120', idAction: 10 },
      { date: rmDate(24), lbs: '200', idAction: 11 },
    ], chartData3RM: [], chartData5RM: [], chartData10RM: [], chartDataWOD: [],
    history: [
      { date: rmDate(20), idAction: 10, desc: '120 kg' },
      { date: rmDate(24), idAction: 11, desc: '200 kg' },
    ], ...extra };
}
function respondRm(body: Record<string, unknown>) {
  upstream.use(http.get('https://sample-gym.aimharder.es/api/exercise/101/42', () => HttpResponse.json(body)));
}

test('historical suggestion uses the latest eligible own kilogram RM and preserves manual override', async () => {
  respondRm(ownRm());
  const result = await prepare(await connect(), { activityDate: '2026-09-22', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '70', sourceAlternative: 'single', confirmedActual: true },
  ] });
  expect(result.structuredContent).toMatchObject({ status: 'ready', activityDate: '2026-09-22', actualLoads: [{
    originalPrescription: { valor2: '80', loadUnit: '%RM' }, actualKilograms: '70',
    calculatedSuggestion: { status: 'available', loadKilograms: '96', basis: {
      sourceExerciseId: 101, value: '120', sourceDate: '2026-09-20', unit: 'kg',
    } },
  }] });
  expect(requests.filter(r => r.path.startsWith('/api/exercise/'))).toHaveLength(1);
  expect(activityWrites()).toHaveLength(0);
});

test('same-date ambiguity, later-only record and unverified unit leave manual kilograms available', async () => {
  const client = await connect();
  const loads = [{ exerciseIndex: 0, actualKilograms: '70', confirmedActual: true }];
  respondRm(ownRm({ chartData1RM: [{ date: rmDate(24), lbs: '200', idAction: 11 }] }));
  expect((await prepare(client, { activityDate: '2026-09-22', blockResults: [], actualLoads: loads })).structuredContent)
    .toMatchObject({ status: 'ready', actualLoads: [{ calculatedSuggestion: { status: 'unavailable', reason: 'no-1rm-on-or-before-activity-date' } }] });
  respondRm(ownRm({ chartData1RM: [
    { date: rmDate(20), lbs: '120', idAction: 10 }, { date: rmDate(20), lbs: '130', idAction: 12 },
  ] }));
  expect((await prepare(client, { activityDate: '2026-09-22', blockResults: [], actualLoads: loads })).structuredContent)
    .toMatchObject({ status: 'ready', actualLoads: [{ calculatedSuggestion: { status: 'unavailable', reason: 'ambiguous-1rm-on-latest-eligible-date' } }] });
  respondRm(ownRm({ history: [] }));
  expect((await prepare(client, { activityDate: '2026-09-22', blockResults: [], actualLoads: loads })).structuredContent)
    .toMatchObject({ status: 'ready', actualLoads: [{ calculatedSuggestion: { status: 'unavailable', reason: 'physical-unit-unverified' } }] });
  expect(activityWrites()).toHaveLength(0);
});

test('split source alternatives require selection for a suggestion and never infer a profile', async () => {
  const row = { ...sourceExercise, valor2h: '85', valor2m: '75' };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ ejerRate: [row] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ rates: [row] }))),
  );
  respondRm(ownRm());
  const client = await connect();
  const input = { blockResults: [], actualLoads: [{ exerciseIndex: 0, actualKilograms: '70', confirmedActual: true }] };
  expect((await prepare(client, input)).structuredContent).toMatchObject({ status: 'ready', actualLoads: [{
    calculatedSuggestion: { status: 'unavailable', reason: 'source-alternative-not-selected' },
  }] });
  expect(requests.filter(r => r.path.startsWith('/api/exercise/'))).toHaveLength(1);
  expect((await prepare(client, { ...input, actualLoads: [{ ...input.actualLoads[0], sourceAlternative: 'female' }] })).structuredContent)
    .toMatchObject({ status: 'ready', actualLoads: [{ actualKilograms: '70', calculatedSuggestion: {
      status: 'available', loadKilograms: '150', basis: { sourceDate: '2026-09-24' },
    } }] });
  expect(requests.filter(r => r.path.startsWith('/api/exercise/'))).toHaveLength(2);
  expect(activityWrites()).toHaveLength(0);
});

test('unsupported percentage makes no personal read and leaves confirmed manual load ready', async () => {
  const row = { ...sourceExercise, valor2: '85/75' };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ ejerRate: [row] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ rates: [row] }))),
  );
  const result = await prepare(await connect(), { blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '70', confirmedActual: true },
  ] });
  expect(result.structuredContent).toMatchObject({ status: 'ready', actualLoads: [{
    calculatedSuggestion: { status: 'unavailable', reason: 'unstructured-or-unequal-percentage' },
  }] });
  expect(requests.filter(r => r.path.startsWith('/api/exercise/'))).toHaveLength(0);
  expect(activityWrites()).toHaveLength(0);
});

test('later original-source provenance appears only after a fresh gym publication read', async () => {
  const client = await connect();
  const prepared = (await prepare(client)).structuredContent as { actionReference: string };
  acceptedReadback();
  upstream.use(http.get('https://aimharder.es/api/activity/workout', ({ request }) => HttpResponse.json(
    new URL(request.url).searchParams.get('SEID') === String(sourceId) ? detail() : {
      userId: 42, boxId: 200, ...detail({ TIPOWODs: [{ ...sourceBlock, time: 275 }] }),
    },
  )));
  expect((await execute(client, prepared.actionReference)).structuredContent).toMatchObject({ status: 'confirmed',
    sourceProvenance: { status: 'verified', originalPrescription: { exercises: [{ name: 'Sample lift' }] } },
  });
  expect(activityWrites()).toHaveLength(1);
});

test('historical suggestion reads only the chosen variant exercise ID', async () => {
  const block = { ...sourceBlock, scaledops: ['EASY', 'HARD'], scaledver: [sourceBlock, sourceBlock] };
  const exercise = { ...sourceExercise, scaledver: [
    { ...sourceExercise, ejerName: 'Easy lift', ejerId: 101 },
    { ...sourceExercise, ejerName: 'Hard lift', ejerId: 102 },
  ] };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [block], ejerRate: [exercise] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [block], rates: [exercise] }))),
  );
  respondRm(ownRm());
  const result = await prepare(await connect(), { variantLabel: 'EASY', activityDate: '2026-09-22', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '95', confirmedActual: true },
  ] });
  expect(result.structuredContent).toMatchObject({ status: 'ready', actualLoads: [{ calculatedSuggestion: {
    status: 'available', loadKilograms: '96', basis: { sourceExerciseId: 101 },
  } }] });
  expect(requests.filter(r => r.path.startsWith('/api/exercise/')).map(r => r.path)).toEqual(['/api/exercise/101/42']);
  expect(activityWrites()).toHaveLength(0);
});

test('a changed eligible RM basis invalidates the prepared action before any POST', async () => {
  respondRm(ownRm());
  const client = await connect();
  const prepared = (await prepare(client, { activityDate: '2026-09-22', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '70', confirmedActual: true },
  ] })).structuredContent as { actionReference: string };
  respondRm(ownRm({ chartData1RM: [
    { date: rmDate(20), lbs: '125', idAction: 10 }, { date: rmDate(24), lbs: '200', idAction: 11 },
  ], history: [{ date: rmDate(20), idAction: 10, desc: '125 kg' }] }));
  expect((await execute(client, prepared.actionReference)).structuredContent).toMatchObject({ status: 'stale' });
  expect(activityWrites()).toHaveLength(0);
});

test('a read-only draft offers the historical suggestion before choosing an actual load', async () => {
  respondRm(ownRm());
  const client = await connect();
  const draft = await prepare(client, { activityDate: '2026-09-22', blockResults: [], actualLoads: [] });
  expect(draft.structuredContent).toMatchObject({ status: 'draft', exerciseSuggestions: [{ exerciseIndex: 0,
    alternatives: [{ sourceAlternative: 'single', suggestion: { status: 'available', loadKilograms: '96',
      basis: { sourceDate: '2026-09-20', unit: 'kg' } } }],
  }] });
  expect(draft.structuredContent).not.toHaveProperty('actionReference');
  const ready = await prepare(client, { activityDate: '2026-09-22', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '95', confirmedActual: true },
  ] });
  expect(ready.structuredContent).toMatchObject({ status: 'ready', actualLoads: [{ actualKilograms: '95',
    calculatedSuggestion: { loadKilograms: '96' },
  }] });
  expect(activityWrites()).toHaveLength(0);
});

test('rounds and leftover repetitions use distinct structured fields in one block', async () => {
  const block = { ...sourceBlock, type: 11, timecap: 2 };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [block] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [block] }))),
  );
  const client = await connect();
  const prepared = await prepare(client, { blockResults: [
    { blockIndex: 0, kind: 'rounds', value: 5 }, { blockIndex: 0, kind: 'repetitions', value: 3 },
  ] });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready' });
  let sent: FormData | undefined;
  upstream.use(
    http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
      sent = await request.formData();
      return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
    }),
    http.get('https://aimharder.es/api/activityCalendar', () => HttpResponse.json({ workouts: {
      '2026-09-28': { rates: { ids: [9001] }, TIPOWODs: {} },
    } })),
    http.get('https://aimharder.es/api/activity/workout', () => HttpResponse.json({ userId: 42, boxId: 200,
      ...detail({ TIPOWODs: [{ ...block, res: 5, reps: 3 }] }),
    })),
  );
  const result = await execute(client, String((prepared.structuredContent as { actionReference: string }).actionReference));
  expect(result.structuredContent).toMatchObject({ status: 'confirmed' });
  expect(JSON.parse(String(sent!.get('TIPOWODs')))[0]).toMatchObject({ res: '5', reps: '3' });
  expect(activityWrites()).toHaveLength(1);
});

test('same score with a different exercise cannot confirm the intended copied content', async () => {
  const client = await connect();
  const prepared = (await prepare(client)).structuredContent as { actionReference: string };
  acceptedReadback({ detail: { userId: 42, boxId: 200, ...detail({
    TIPOWODs: [{ ...sourceBlock, time: 275 }], ejerRate: [{ ...sourceExercise, ejerName: 'Different lift' }],
  }) } });
  expect((await execute(client, prepared.actionReference)).structuredContent).toMatchObject({
    status: 'uncertain', observedEntry: 'conflicting',
  });
  expect(activityWrites()).toHaveLength(1);
});

test('Copy editor plain notes match source notes with only HTML tags removed', async () => {
  const published = { ...sourceBlock, notes: '<p>Complete for time</p>' };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [published] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [sourceBlock] }))),
  );
  const client = await connect();
  const prepared = await prepare(client);
  expect(prepared.structuredContent).toMatchObject({ status: 'ready' });
  acceptedReadback();
  expect((await execute(client, String((prepared.structuredContent as { actionReference: string }).actionReference))).structuredContent)
    .toMatchObject({ status: 'confirmed' });
  expect(activityWrites()).toHaveLength(1);
});

test('each effective EMOM needs an explicit completed-round result even with loads, other scores or copied results', async () => {
  const blocks = [
    { ...sourceBlock, type: 3, timecap: 8, rondas: 3, res: '99' },
    { ...sourceBlock, type: '3', timecap: 6, rondas: 2 },
    { ...sourceBlock, type: 2, timecap: 20 },
  ];
  const row = { ...sourceExercise, tipoud: 0, valor2: null };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: blocks, ejerRate: [row] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: blocks, rates: [row] }))),
  );
  const client = await connect();
  const query = { blockResults: [{ blockIndex: 2, kind: 'repetitions', value: 50 }],
    actualLoads: [{ exerciseIndex: 0, actualKilograms: '12', confirmedActual: true }] };
  const first = await prepare(client, query);
  expect(first.structuredContent).toMatchObject({ status: 'draft', requiredBlockResults: [
    { blockIndex: 0, kind: 'rounds' }, { blockIndex: 1, kind: 'rounds' },
  ] });
  expect(first.structuredContent).not.toHaveProperty('actionReference');
  const second = await prepare(client, { ...query, blockResults: [
    ...query.blockResults, { blockIndex: 0, kind: 'rounds', value: 2 },
  ] });
  expect(second.structuredContent).toMatchObject({ status: 'draft', requiredBlockResults: [{ blockIndex: 1, kind: 'rounds' }] });
  expect(second.structuredContent).not.toHaveProperty('actionReference');
  expect(activityWrites()).toHaveLength(0);
});

test.each([0, 2])('EMOM completed rounds %s serialize as a result, preserve the prescription and require matching own readback', async value => {
  const emom = { ...sourceBlock, type: 3, timecap: 8, rondas: 3 };
  const amrap = { ...sourceBlock, type: 2, timecap: 20 };
  const blocks = [emom, amrap];
  const row = { ...sourceExercise, tipoud: 0 };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: blocks, ejerRate: [row] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: blocks, rates: [row] }))),
  );
  const client = await connect();
  const query = { blockResults: [
    { blockIndex: 0, kind: 'rounds', value }, { blockIndex: 1, kind: 'rounds', value: 1 },
    { blockIndex: 1, kind: 'repetitions', value: 50 },
  ] };
  const ownBlocks = [{ ...emom, res: value }, { ...amrap, res: 1, reps: 50 }];
  acceptedReadback({ detail: { userId: 42, boxId: 200, ...detail({ TIPOWODs: ownBlocks, ejerRate: [row] }) } });
  let sent: FormData | undefined;
  upstream.use(http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
    sent = await request.formData();
    return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
  }));
  const prepared = (await prepare(client, query)).structuredContent as { status: string; actionReference: string };
  expect(prepared.status).toBe('ready');
  expect((await execute(client, prepared.actionReference)).structuredContent).toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
  expect(JSON.parse(String(sent!.get('TIPOWODs')))).toEqual([{ ...emom, res: String(value) }, { ...amrap, res: '1', reps: '50' }]);
  expect(activityWrites()).toHaveLength(1);
  acceptedReadback({ detail: { userId: 42, boxId: 200,
    ...detail({ TIPOWODs: [{ ...emom, res: value + 1 }, ownBlocks[1]], ejerRate: [row] }),
  } });
  const again = (await prepare(client, query)).structuredContent as { actionReference: string };
  expect((await execute(client, again.actionReference)).structuredContent).toMatchObject({ status: 'uncertain', observedEntry: 'conflicting' });
  expect(activityWrites()).toHaveLength(2);
});

test.each(['time-seconds', 'repetitions', 'kilograms', 'pounds'])('EMOM does not accept %s as its completed-round result', async kind => {
  const blocks = [{ ...sourceBlock, type: 3, timecap: 8, rondas: 3 }];
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: blocks }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: blocks }))),
  );
  const result = await prepare(await connect(), { blockResults: [{ blockIndex: 0, kind, value: 2 }] });
  expect(result.structuredContent).toMatchObject({ status: 'unsupported' });
  expect(result.structuredContent).not.toHaveProperty('actionReference');
  expect(activityWrites()).toHaveLength(0);
});

test('EMOM requirements follow the selected effective variant rather than an unselected block type', async () => {
  const block = { ...sourceBlock, type: 3, scaledops: ['EASY', 'HARD'], scaledver: [
    sourceBlock, { ...sourceBlock, type: 3, timecap: 8 },
  ] };
  const row = { ...sourceExercise, tipoud: 0 };
  const exercise = { ...row, scaledver: [row, row] };
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [block], ejerRate: [exercise] }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [block], rates: [exercise] }))),
  );
  const client = await connect();
  expect((await prepare(client, { variantLabel: 'EASY' })).structuredContent).toMatchObject({ status: 'ready' });
  const missing = await prepare(client, { variantLabel: 'HARD', blockResults: [], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '20', confirmedActual: true },
  ] });
  expect(missing.structuredContent).toMatchObject({ status: 'draft', requiredBlockResults: [{ blockIndex: 0, kind: 'rounds' }] });
  expect(missing.structuredContent).not.toHaveProperty('actionReference');
  expect((await prepare(client, { variantLabel: 'HARD', blockResults: [{ blockIndex: 0, kind: 'rounds', value: 2 }] }))
    .structuredContent).toMatchObject({ status: 'ready' });
  expect(activityWrites()).toHaveLength(0);
});

test('a backend that persists active fields retains selected variant scores and loads without variant metadata', async () => {
  const emom = { ...sourceBlock, type: 3, timecap: 8, rondas: 3 };
  const scaled = { ...sourceBlock, type: 2, timecap: 10, notes: 'Scaled prescription' };
  const rx = { ...scaled, timecap: 20, notes: 'RX prescription' };
  const amrap = { ...scaled, scaledops: ['SCALED', 'RX'], scaledver: [scaled, rx] };
  const shared = { ...sourceExercise, ejerName: 'Shared kettlebell movement', tipoud: 0, valor2: null };
  const baseWall = { ...sourceExercise, ejerId: 102, ejerName: 'Scaled wall ball', tipoWOD: 1, tipoud: 0, valor2: '5' };
  const rxWall = { ...baseWall, ejerName: 'RX wall ball', valor2: '9', valor2h: '9', valor2m: '7' };
  const wall = { ...baseWall, scaledver: [baseWall, rxWall] };
  const baseThruster = { ...baseWall, ejerId: 103, ejerName: 'Scaled thruster', valor2: '10' };
  const rxThruster = { ...baseThruster, ejerName: 'RX thruster', valor2: '20', valor2h: '20', valor2m: '15' };
  const thruster = { ...baseThruster, scaledver: [baseThruster, rxThruster] };
  const blocks = [emom, amrap], rows = [shared, wall, thruster];
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: blocks, ejerRate: rows }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: blocks, rates: rows }))),
  );
  const client = await connect();
  const prepared = await prepare(client, { variantLabel: 'RX', blockResults: [
    { blockIndex: 0, kind: 'rounds', value: 2 }, { blockIndex: 1, kind: 'rounds', value: 2 },
  ], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '12', confirmedActual: true },
    { exerciseIndex: 1, actualKilograms: '7', confirmedActual: true },
    { exerciseIndex: 2, actualKilograms: '20', confirmedActual: true },
  ] });
  expect(prepared.structuredContent).toMatchObject({ status: 'ready', variantLabel: 'RX' });
  expect(activityWrites()).toHaveLength(0);
  let persistedBlocks: unknown[], persistedRows: unknown[];
  acceptedReadback();
  upstream.use(
    http.post('https://sample-gym.aimharder.es/api/activity', async ({ request }) => {
      const form = await request.formData();
      const sentBlocks = JSON.parse(String(form.get('TIPOWODs')));
      const sentRows = JSON.parse(String(form.get('ejerRate')));
      expect(sentBlocks[1]).toMatchObject({ notes: 'RX prescription', timecap: 20, res: '2', selectedscaling: 1 });
      expect(sentBlocks[1].scaledver[0]).toEqual(scaled);
      expect(sentBlocks[1].scaledver[1]).toMatchObject({ res: '2', notes: 'RX prescription' });
      expect(sentRows[0]).toMatchObject({ valor2: '12', tipoud: 0 });
      expect(sentRows[1]).toMatchObject({ ejerName: 'RX wall ball', valor2: '7', tipoud: 0 });
      expect(sentRows[1].scaledver[0]).toEqual(baseWall);
      expect(sentRows[1].scaledver[1]).toMatchObject({ valor2: '7' });
      expect(sentRows[2]).toMatchObject({ ejerName: 'RX thruster', valor2: '20', tipoud: 0 });
      expect(sentRows[2].scaledver[0]).toEqual(baseThruster);
      // This fixture models the observed backend, which returned active fields
      // and discarded variant containers and the selectedscaling marker.
      persistedBlocks = sentBlocks.map(({ scaledops: _labels, scaledver: _variants, selectedscaling: _selection, ...active }: Record<string, unknown>) =>
        ({ ...active, res: Number(active.res) }));
      persistedRows = sentRows.map(({ scaledver: _variants, ...active }: Record<string, unknown>) => active);
      return HttpResponse.json({ errors: [], errorWODsID: [], errorWODsType: [], errorEjerID: [], id: '9001' });
    }),
    http.get('https://aimharder.es/api/activity/workout', () => HttpResponse.json({ userId: 42, boxId: 200,
      ...detail({ TIPOWODs: persistedBlocks, ejerRate: persistedRows }),
    })),
  );
  const result = await execute(client, String((prepared.structuredContent as { actionReference: string }).actionReference));
  expect(result.structuredContent).toMatchObject({ status: 'confirmed', observedEntry: 'matched' });
  expect(activityWrites()).toHaveLength(1);
});

function normalizedOwnPublication(calories: string, options: { format?: number; pair?: string } = {}) {
  const block = { ...sourceBlock, type: '2', timecap: '20', notes: 'First line\nSecond line' };
  const shared = { ...sourceExercise, tipoud: 0, tipoud2: null, valor2: null, round: '1' };
  const loaded = { ...shared, ejerId: 102, ejerName: 'Sample weighted movement', tipoud2: '0',
    valor2: '9', valor2h: '9', valor2m: '7' };
  const calorieRow = { ...shared, ejerId: 103, ejerName: 'Sample calorie movement', tipoud: null,
    formaReg: options.format ?? 5, valor1: [options.pair ?? '42/31'] };
  const rows = [shared, loaded, calorieRow];
  upstream.use(
    http.get('https://sample-gym.aimharder.es/api/activity/workout', () => HttpResponse.json(detail({ TIPOWODs: [block], ejerRate: rows }))),
    http.get('https://sample-gym.aimharder.es/api/activity/samewod/:id', () => HttpResponse.json(copy({ TIPOWODs: [block], rates: rows }))),
  );
  const own: { TIPOWODs: Array<Record<string, unknown>>; ejerRate: Array<Record<string, unknown>> } = {
    TIPOWODs: [{ ...block, type: 2, timecap: 20, notes: 'First line<br />\nSecond line', res: 2 }],
    ejerRate: [
      { ...shared, ejerId: '101', round: 1, valor2: '12' },
      { ...loaded, ejerId: '102', round: 1, tipoud2: 0, valor2: '7' },
      { ...calorieRow, ejerId: '103', round: 1, valor1: [calories] },
    ],
  };
  delete own.ejerRate[1]!.valor2h;
  delete own.ejerRate[1]!.valor2m;
  const query = { blockResults: [{ blockIndex: 0, kind: 'rounds', value: 2 }], actualLoads: [
    { exerciseIndex: 0, actualKilograms: '12', confirmedActual: true },
    { exerciseIndex: 1, actualKilograms: '7', confirmedActual: true },
  ] };
  return { own, query };
}

test.each(['42', '31'])('confirmed readback tolerates observed formatting, integer transport, removed load alternatives and exact calorie alternative %s', async calories => {
  const { own, query } = normalizedOwnPublication(calories);
  acceptedReadback({ detail: { userId: 42, boxId: 200, ...detail(own) } });
  const client = await connect();
  const prepared = (await prepare(client, query)).structuredContent as { actionReference: string };
  const result = await execute(client, prepared.actionReference);
  expect(result.structuredContent).toMatchObject({ status: 'confirmed', observedEntry: 'matched',
    sourceProvenance: { status: 'verified', originalPrescription: { exercises: [
      { prescription: { valor2: null } }, { prescription: { valor2h: '9', valor2m: '7' } },
      { prescription: { valor1: ['42/31'], valueUnit: 'cal' } },
    ] } },
  });
  expect(activityWrites()).toHaveLength(1);
});

test.each([
  ['noncanonical integer', (own: ReturnType<typeof normalizedOwnPublication>['own']) => { own.TIPOWODs[0]!.timecap = '020'; }],
  ['null changed to zero', (own: ReturnType<typeof normalizedOwnPublication>['own']) => { own.ejerRate[0]!.tipoud2 = 0; }],
  ['changed note content', (own: ReturnType<typeof normalizedOwnPublication>['own']) => { own.TIPOWODs[0]!.notes = 'First line<br />\nChanged line'; }],
  ['unknown calorie alternative', (own: ReturnType<typeof normalizedOwnPublication>['own']) => { own.ejerRate[2]!.valor1 = ['40']; }],
  ['partial load alternatives', (own: ReturnType<typeof normalizedOwnPublication>['own']) => { own.ejerRate[1]!.valor2h = '9'; }],
  ['wrong actual unit', (own: ReturnType<typeof normalizedOwnPublication>['own']) => { own.ejerRate[1]!.tipoud = 1; }],
  ['wrong actual load', (own: ReturnType<typeof normalizedOwnPublication>['own']) => { own.ejerRate[1]!.valor2 = '8'; }],
  ['wrong block score', (own: ReturnType<typeof normalizedOwnPublication>['own']) => { own.TIPOWODs[0]!.res = 3; }],
] as const)('readback normalization does not confirm %s', async (_reason, mutate) => {
  const { own, query } = normalizedOwnPublication('42');
  mutate(own);
  acceptedReadback({ detail: { userId: 42, boxId: 200, ...detail(own) } });
  const client = await connect();
  const prepared = (await prepare(client, query)).structuredContent as { actionReference: string };
  expect((await execute(client, prepared.actionReference)).structuredContent).toMatchObject({ status: 'uncertain', observedEntry: 'conflicting' });
  expect(activityWrites()).toHaveLength(1);
});

test.each([
  { format: 3, pair: '42/31' },
  { format: 5, pair: '9007199254740992/31' },
])('readback cannot resolve a slash prescription with unverified format or unsafe alternatives: %j', async options => {
  const { own, query } = normalizedOwnPublication('31', options);
  acceptedReadback({ detail: { userId: 42, boxId: 200, ...detail(own) } });
  const client = await connect();
  const prepared = (await prepare(client, query)).structuredContent as { actionReference: string };
  expect((await execute(client, prepared.actionReference)).structuredContent).toMatchObject({ status: 'uncertain', observedEntry: 'conflicting' });
  expect(activityWrites()).toHaveLength(1);
});

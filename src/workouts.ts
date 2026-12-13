import { z } from 'zod';
import { dateSchema } from './classes.js';
import { gymIdSchema } from './config.js';
import { AimHarderError } from './errors.js';
import { personalLoadSchema } from './calculated-loads.js';

export const workoutQuerySchema = z.object({ date: dateSchema, className: z.string().trim().min(1).max(300), gymId: gymIdSchema.optional() }).strict();
export type WorkoutQuery = z.infer<typeof workoutQuerySchema>;
const text = z.string().max(100_000);
const scalar = z.union([text, z.number().finite(), z.boolean(), z.null()]);
const prescriptionSchema = z.record(z.string(), z.union([scalar, z.array(scalar)]));
// The gym renderer uses these labels for a load's tipoud (formaReg 4) or tipoud2 (formaReg 6).
const loadUnits = ['kg', 'lbs', 'pood', '%BW', '%RM', 'RIR', 'RPE'] as const;
const distanceUnits = ['m', 'mi', 'yd', 'ft', 'steps', 'km'] as const;
export const blockPrescriptionGuidance = 'Block fields depend on type. For type=1 (For Time), derive the sequence from valor1; timecap alone does not establish a time limit. For type=10 (Rounds For Time), timecap supplies prescribed rounds; a separate time limit may appear in notes. For type=2 (AMRAP) or 13 (AMRAP Ladder), timecap is a duration: seconds when timecaptype=1, otherwise minutes in the observed renderer. For type=3 (EMOM) with time=0, timecap is minutes per interval, not the total round count. Exercise round groups and roundrepeat supply the interval structure; published EMOM block reps=0 selects consecutive groups and reps=1 selects cycling groups using rondas. This selector is distinct from recorded activity result.reps. For type=6 with sstipo=1 the observed heading is strength. Type=4 identifies Tabata but does not establish missing work/rest timing or round counts. Preserve source encodings and unknown meanings.';
export const complexPrescriptionGuidance = 'Within each block and difficulty, consecutive exercises with the same non-null complex marker, including 0, form a complex; unmarked rows end it. complexrep, when supplied, is the inner repeat count. For block types 6, 8 and 12, the renderer separately prefixes outer sets from the opening exercise valor1.length when greater than one and its first value is nonempty. Keep outer sets and complexrep distinct; absent complexrep remains unknown, and array length is not a universal round count. Preserve row order and source encodings.';
export const exerciseSequenceGuidance = 'valor1 entries are ordered values, not a total. For type=1 (For Time), read value positions across exercise rows in source order; the observed renderer suppresses empty/zero positions and may display matching arrays as a shared repetition ladder. For type=13, negative roundrepeat marks a Buy In; subsequent round groups distinguish the initial ladder from its per-round increment. A numeric or string valor1 value of 9999 is the renderer maximum-effort sentinel for the exercise format, not 9999 seconds, repetitions or distance units. Empty values do not establish zero work or a timed rest. Preserve notes alongside configured units and report conflicts instead of correcting units from an exercise name.';
const blockSchema = z.object({ notes: text.nullable(), prescription: prescriptionSchema.describe(blockPrescriptionGuidance) });
const exerciseSchema = z.object({ name: text, sourceExerciseId: z.number().int().positive().safe().nullable().describe('Validated upstream ejerId; null means no supported source identity was supplied.'), blockIndex: z.number().int().nonnegative().nullable(), prescription: prescriptionSchema.describe('Raw exercise values: valueUnit labels valor1; loadUnit labels valor2/valor2h/valor2m when verified. s means exercise seconds and %RM is relative, not kilograms. ' + complexPrescriptionGuidance + ' ' + exerciseSequenceGuidance), personalLoad: personalLoadSchema.optional() });
export const workoutSchema = z.object({
  date: dateSchema, className: z.string(), timeZone: z.string(), sessionId: z.null(),
  titles: z.array(text).describe('Nonempty feed titles, independently filtered from detail blocks. This array is not indexed by blockIndex; do not pair titles and blocks by position.'), blocks: z.array(blockSchema), exercises: z.array(exerciseSchema),
  variants: z.array(z.object({ label: text, blocks: z.array(blockSchema), exercises: z.array(exerciseSchema) })),
  provenance: z.object({ sourceId: z.number().int().positive(), url: z.string(), dateField: z.literal('recordDate'), dateLabel: text, publicationDateLabel: text.nullable(), classField: z.literal('wodClass') }),
});
const postSchema = z.object({ id: z.number().int().positive().safe(), when: z.unknown().optional(), wodClass: text.nullish(), ejerRate: z.array(z.unknown()).optional(), TIPOWODs: z.array(z.object({ title: text.nullish() })).optional() });
export type FeedPost = z.infer<typeof postSchema>;
/** Continuation cursor: a positive element ID, or the -1 end sentinel documented for the account feed. */
const cursorSchema = z.union([z.literal(-1), z.number().int().positive().safe()]);
const pageShape = { timeLineContent: z.literal('7'), elements: z.array(postSchema).max(100), firstLoaded: z.number().int().safe().optional(), lastLoaded: cursorSchema.optional(), curDate: text };
// Only the two observed envelopes are accepted: format 0 for the first page, format 2 (`loadAfter`) for older pages.
const firstPageSchema = z.object({ timeLineFormat: z.literal('0'), ...pageShape }).strict();
const olderPageSchema = z.object({ timeLineFormat: z.literal('2'), ...pageShape }).strict();

/**
 * Feed pages read per traversal: the first page plus up to five older pages (about seven weeks observed).
 * The cap applies to each traversal, not to a whole tool call. Some operations run more than one: execution
 * reverifies the source before dispatch and reads it again for post-write provenance; restart recovery rebuilds the
 * source and then reads it for provenance; and a query restarted once after session recovery traverses again.
 */
const feedPageCap = 6;
type FeedEnd = 'end-of-feed' | 'no-cursor' | 'page-cap';
type FeedStop = 'date-margin' | 'source-found';
export interface FeedSearch<Stop extends FeedStop = FeedStop> {
  pagesRead: number;
  /** Earliest usable page-tail `when` date across the pages read (see `pageTailDate`). Feed order only, never a workout date. */
  searchedBackTo: string | null;
  endOfFeed: boolean;
  stopReason: Stop | FeedEnd;
}
export const feedSearchCoverageShape = {
  pagesRead: z.number().int().min(1).max(feedPageCap).describe(`Gym feed pages read, at most ${feedPageCap}.`),
  searchedBackTo: dateSchema.nullable().describe('Earliest usable page-tail date across the feed pages read. A page tail is the date part of the publication timestamp (`when`) of the page\'s last entry, or of its last entry with a usable timestamp; pinned entries elsewhere on a page do not affect it. It reflects feed order only and is not a workout date; null when no page had a usable timestamp.'),
  endOfFeed: z.boolean().describe('Whether the end of the gym feed was reached. False means older publications may exist.'),
  stopReason: z.enum(['date-margin', 'end-of-feed', 'no-cursor', 'page-cap']).describe('date-margin: the feed passed two days before the requested date; end-of-feed: no older entries; no-cursor: the feed supplied no cursor for older pages; page-cap: the page limit was reached.'),
};

/** Date part of a feed `when` (`YYYYMMDDhhmmss`), or null when it is missing or unusable (invalid date or clock time). */
export function feedWhenDate(when: unknown): string | null {
  const match = typeof when === 'string' ? /^(\d{4})(\d{2})(\d{2})([01]\d|2[0-3])([0-5]\d)([0-5]\d)$/.exec(when) : null;
  const date = match ? `${match[1]}-${match[2]}-${match[3]}` : null;
  return date && dateSchema.safeParse(date).success ? date : null;
}
export function shiftDate(date: string, days: number) {
  const shifted = new Date(`${date}T12:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

/**
 * The page's feed-order position: the `when` date of its last element, or of the last element with a usable `when`.
 * The page minimum would let a pinned entry with an old timestamp stop the search early.
 */
function pageTailDate(posts: FeedPost[]): string | null {
  for (let index = posts.length - 1; index >= 0; index--) {
    const date = feedWhenDate(posts[index]!.when);
    if (date) return date;
  }
  return null;
}

/**
 * Read the gym feed one page at a time, oldest last, until `visit` asks to stop, the feed ends, it supplies no
 * cursor, or the page cap is reached. Unknown envelopes, reused cursors and IDs repeated within a page fail closed.
 * An entry already seen on an earlier page is dropped before `visit`: the upstream re-serves entries that share the
 * cursor entry's `when` at a page boundary.
 */
export async function traverseFeed<Stop extends FeedStop>(readPage: (loadAfter: number | undefined) => Promise<unknown>,
  visit: (posts: FeedPost[], pageTail: string | null) => Promise<boolean>, stopReason: Stop): Promise<FeedSearch<Stop>> {
  const seen = new Set<number>();
  const usedCursors = new Set<number>();
  let loadAfter: number | undefined;
  let searchedBackTo: string | null = null;
  for (let page = 1; ; page++) {
    const parsed = (page === 1 ? firstPageSchema : olderPageSchema).safeParse(await readPage(loadAfter));
    if (!parsed.success) throw new AimHarderError('INVALID_WORKOUT_RESPONSE');
    const { elements, lastLoaded } = parsed.data;
    if (new Set(elements.map(post => post.id)).size !== elements.length) throw new AimHarderError('INVALID_WORKOUT_RESPONSE');
    // A page that hands back a cursor already sent is rejected before any of its entries are used.
    if (lastLoaded !== undefined && usedCursors.has(lastLoaded)) throw new AimHarderError('INVALID_WORKOUT_RESPONSE');
    const fresh = elements.filter(post => !seen.has(post.id));
    for (const post of fresh) seen.add(post.id);
    const pageTail = pageTailDate(elements);
    if (pageTail && (searchedBackTo === null || pageTail < searchedBackTo)) searchedBackTo = pageTail;
    const stopped = await visit(fresh, pageTail);
    const result = (reason: Stop | FeedEnd) => ({ pagesRead: page, searchedBackTo, endOfFeed: reason === 'end-of-feed', stopReason: reason });
    if (lastLoaded === -1 || (!elements.length && lastLoaded === undefined)) return result('end-of-feed');
    if (stopped) return result(stopReason);
    if (lastLoaded === undefined) return result('no-cursor');
    if (page >= feedPageCap) return result('page-cap');
    usedCursors.add(lastLoaded);
    loadAfter = lastLoaded;
  }
}
const stopDescriptions: Record<FeedStop | FeedEnd, string> = {
  'date-margin': 'it stopped once the feed passed two days before the requested date',
  'source-found': 'it stopped at the requested source',
  'end-of-feed': 'the end of the feed was reached',
  'no-cursor': 'the feed supplied no cursor for older pages',
  'page-cap': `it stopped at the ${feedPageCap}-page limit`,
};
export function describeFeedSearch(search: FeedSearch) {
  const pages = `${search.pagesRead} gym feed page${search.pagesRead === 1 ? '' : 's'}`;
  const reach = search.searchedBackTo ? ` back to ${search.searchedBackTo} in feed publication order (not a workout date)` : '';
  return `Searched ${pages}${reach}; ${stopDescriptions[search.stopReason]}.`;
}
const blockDetailSchema = z.object({
  notes: text.nullish(), deleted: z.boolean(), type: scalar.optional(), timecap: scalar.optional(), timecaptype: scalar.optional(), time: scalar.optional(), rx: scalar.optional(), rondas: scalar.optional(), sstipo: scalar.optional(), reps: z.unknown().optional(),
  scaledops: z.union([z.array(text).max(20), z.literal(-1)]).nullish(), scaledver: z.array(z.unknown()).max(20).nullish(),
}).refine(block => unitIndex(block.type) !== 3 || block.reps === undefined || scalar.safeParse(block.reps).success);
const exerciseDetailSchema = z.object({ ejerName: text, ejerId: z.unknown().optional(), tipoWOD: z.number().int().nonnegative().nullish(),
    valor1: z.array(scalar).nullish(), valor2: scalar.nullish(), valor2h: scalar.nullish(), valor2m: scalar.nullish(), formaReg: scalar.optional(), tipoud: scalar.optional(), tipoud2: scalar.optional(), round: scalar.optional(), roundrepeat: scalar.optional(), complex: scalar.optional(), complexrep: scalar.optional(),
    scaledver: z.array(z.unknown()).max(20).nullish(),
});
const detailSchema = z.object({
  recordDate: text, publishDate: text.nullish(),
  TIPOWODs: z.array(blockDetailSchema), ejerRate: z.array(exerciseDetailSchema),
});
function unitIndex(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) ? value
    : typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value) ? Number(value) : -1;
}
function projectBlock({ notes, deleted, scaledops: _scaledops, scaledver: _scaledver, reps, ...prescription }: z.infer<typeof blockDetailSchema>) {
  const emomMode = unitIndex(prescription.type) === 3 && reps !== undefined ? { reps: scalar.parse(reps) } : {};
  return { notes: deleted ? null : notes ?? null, prescription: deleted ? {} : { ...Object.fromEntries(Object.entries(prescription).filter(([, value]) => value !== undefined)), ...emomMode } };
}
function projectExercise({ ejerName, ejerId, tipoWOD, scaledver: _scaledver, ...prescription }: z.infer<typeof exerciseDetailSchema>) {
  const form = prescription.formaReg;
  const format = typeof form === 'number' && Number.isInteger(form) ? form : typeof form === 'string' && /^[1-6]$/.test(form) ? Number(form) : -1;
  const rawUnit = format === 4 ? prescription.tipoud : format === 6 ? prescription.tipoud2 : undefined;
  const hasValue = (value: unknown) => value !== undefined && value !== null && value !== '';
  const hasPrimaryValue = prescription.valor1?.some(hasValue) ?? false;
  const hasLoadValue = [prescription.valor2, prescription.valor2h, prescription.valor2m].some(hasValue);
  const loadUnit = hasLoadValue ? loadUnits[unitIndex(rawUnit)] : undefined;
  let valueUnit: string | undefined;
  if (hasPrimaryValue) {
    if (format === 1) valueUnit = 's';
    else if (format === 2 || format === 6) valueUnit = distanceUnits[unitIndex(prescription.tipoud)];
    else if (format === 3 || format === 4) valueUnit = 'reps';
    else if (format === 5) valueUnit = 'cal';
  }
  return { name: ejerName, sourceExerciseId: validatedExerciseId(ejerId), blockIndex: tipoWOD ?? null, prescription: {
    ...Object.fromEntries(Object.entries(prescription).filter(([, value]) => value !== undefined)),
    ...(valueUnit ? { valueUnit } : {}),
    ...(loadUnit ? { loadUnit } : {}),
  } };
}
export function validatedExerciseId(value: unknown): number | null {
  const id = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null;
}
const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export function parseWorkout(body: unknown, post: Pick<FeedPost, 'id' | 'wodClass' | 'TIPOWODs'>, gymId: string, timeZone: string) {
  const parsed = detailSchema.safeParse(body);
  if (!parsed.success) return null;
  const row = parsed.data;
  const match = /^(\d{1,2}) de ([A-Za-z]+) de (\d{4})$/.exec(row.recordDate);
  if (!match) return null;
  const month = months.indexOf(match[2]!);
  const date = `${match[3]}-${String(month + 1).padStart(2, '0')}-${match[1]!.padStart(2, '0')}`;
  if (month < 0 || !dateSchema.safeParse(date).success || !post.wodClass) return null;
  if (row.ejerRate.some(e => e.tipoWOD != null && !row.TIPOWODs[e.tipoWOD])) return null;
  const labels: string[] = [];
  for (const block of row.TIPOWODs) {
    if (!Array.isArray(block.scaledops)) continue;
    if (new Set(block.scaledops).size !== block.scaledops.length || block.scaledops.some(label => !label.trim())) return null;
    for (const label of block.scaledops) if (!labels.includes(label)) labels.push(label);
  }
  const variants = [];
  for (const label of labels) {
    const blocks = [];
    const deletedBlocks = [];
    for (const block of row.TIPOWODs) {
      const index = Array.isArray(block.scaledops) ? block.scaledops.indexOf(label) : -1;
      const source = index < 0 || block.scaledver?.[index] == null ? block : blockDetailSchema.safeParse(block.scaledver[index]).data;
      if (!source) return null;
      blocks.push(projectBlock(source));
      deletedBlocks.push(source.deleted);
    }
    const exercises = [];
    for (const exercise of row.ejerRate) {
      if (exercise.tipoWOD == null) continue;
      const parent = row.TIPOWODs[exercise.tipoWOD]!;
      const index = Array.isArray(parent.scaledops) ? parent.scaledops.indexOf(label) : -1;
      const source = index < 0 ? exercise : exerciseDetailSchema.safeParse(exercise.scaledver?.[index]).data;
      if (!source || source.tipoWOD !== exercise.tipoWOD) return null;
      if (deletedBlocks[exercise.tipoWOD]) continue;
      exercises.push(projectExercise(source));
    }
    variants.push({ label, blocks, exercises });
  }
  return {
    date, className: post.wodClass, timeZone, sessionId: null,
    titles: (post.TIPOWODs ?? []).flatMap(block => block.title ? [block.title] : []),
    blocks: row.TIPOWODs.map(projectBlock),
    exercises: row.ejerRate.filter(e => e.tipoWOD == null || !row.TIPOWODs[e.tipoWOD]?.deleted).map(projectExercise),
    variants,
    provenance: { sourceId: post.id, url: `https://${gymId}.aimharder.es/api/activity/workout?SEID=${post.id}`, dateField: 'recordDate' as const, dateLabel: row.recordDate, publicationDateLabel: row.publishDate ?? null, classField: 'wodClass' as const },
  };
}

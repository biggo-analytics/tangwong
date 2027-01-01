/** The news page's data: the public list in files of a few days each (docs/updates.md), and what a filter leaves of it. */
import * as v from 'valibot';
import type { Language } from './i18n';

export const KINDS = ['new', 'improved', 'fixed'] as const;
export type Kind = (typeof KINDS)[number];
type Counts = Record<Kind, number>;

const copy = v.tuple([v.string(), v.string()]);
/** Null for entries that are not out yet, which only a preview or a local build shows. */
const date = v.nullable(v.pipe(v.string(), v.isoDate()));
const count = v.pipe(v.number(), v.integer(), v.minValue(0));
const entries = v.array(
  v.object({
    id: v.string(),
    day: date,
    kind: v.picklist(KINDS),
    top: v.optional(v.boolean()),
    /** The card of the manual that explains it. */
    guide: v.optional(v.string()),
    th: copy,
    en: copy,
  }),
);
const opening = v.object({ days: v.array(v.tuple([date, count, count, count, count])), notes: entries });
export type Note = v.InferOutput<typeof entries>[number];

export interface Day {
  day: string | null;
  counts: Counts;
  /** Which of /updates/<n>.json holds the entries. 0 when nothing has to be fetched. */
  file: number;
  notes?: Note[];
}

const tally = (notes: Note[]): Counts => {
  const counts = { new: 0, improved: 0, fixed: 0 };
  for (const note of notes) counts[note.kind]++;
  return counts;
};
export const sum = (counts: Counts) => counts.new + counts.improved + counts.fixed;
export const period = (day: string | null) => day?.slice(0, 7) ?? 'preview';

function group(notes: Note[]) {
  const days = new Map<string | null, Note[]>();
  for (const note of notes) days.set(note.day, [...(days.get(note.day) ?? []), note]);
  return days;
}

/** Ask for a public file. It gives up after ten seconds, or at once when the page is left. */
async function read(path: string, page: AbortSignal): Promise<unknown> {
  const stop = new AbortController();
  const end = () => stop.abort();
  const late = setTimeout(end, 10_000);
  page.addEventListener('abort', end);
  try {
    const response = await fetch(path, {
      signal: stop.signal,
      cache: path === '/updates.json' ? 'no-store' : 'no-cache',
      credentials: 'omit',
      mode: 'same-origin',
      redirect: 'error',
    });
    if (!response.ok) throw Error(`${path}: ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(late);
    page.removeEventListener('abort', end);
  }
}

/** Every entry there is, for a search. */
export async function wholeNews(page: AbortSignal): Promise<Day[]> {
  const days = group(v.parse(entries, await read('/updates.json', page)));
  return [...days]
    .sort(([a], [b]) => (b ?? '9999-99-99').localeCompare(a ?? '9999-99-99'))
    .map(([day, notes]) => ({ day, counts: tally(notes), file: 0, notes }));
}

/** The newest days, and for every other day how many entries it has and where they are. */
export async function openNews(page: AbortSignal): Promise<Day[]> {
  try {
    const { days, notes } = v.parse(opening, await read('/updates/latest.json', page));
    const known = group(notes);
    return days.map(([day, fresh, improved, fixed, file]) => ({
      day,
      counts: { new: fresh, improved, fixed },
      file,
      notes: known.get(day),
    }));
  } catch (error) {
    if (page.aborted) throw error;
    // Only the whole list is there on the dev server, and for a moment while a release spreads.
    return wholeNews(page);
  }
}

const named = v.array(
  v.object({ id: v.string(), day: date, kind: v.picklist(KINDS), guide: v.string(), th: v.string(), en: v.string() }),
);
export type GuideNote = v.InferOutput<typeof named>[number];

/** The entries that name a card of the manual, newest first. */
export async function guideNews(page: AbortSignal): Promise<GuideNote[]> {
  try {
    return v.parse(named, await read('/updates/guide.json', page));
  } catch (error) {
    if (page.aborted) throw error;
    // The dev server has only the whole list.
    return (await wholeNews(page))
      .flatMap((day) => day.notes ?? [])
      .flatMap(({ id, day, kind, guide, th, en }) =>
        guide && kind !== 'fixed' ? [{ id, day, kind, guide, th: th[0], en: en[0] }] : [],
      );
  }
}

/** The entries of one file, by day. It fails when a day that should be in it is not. */
export async function newsFile(days: Day[], file: number, page: AbortSignal) {
  const found = group(v.parse(entries, await read(`/updates/${file}.json`, page)));
  for (const day of days) if (day.file === file && !found.has(day.day)) throw Error(`No ${day.day} in file ${file}`);
  return found;
}

export interface Chosen extends Day {
  /** What is left of the day, before its entries are here as well. */
  counts: Counts;
}

/** The days that a filter leaves. The counts answer for days that are not here yet, except when somebody searches. */
export function choose(days: Day[], kind: Kind | 'all', month: string, term: string, lang: Language): Chosen[] {
  return days.flatMap((day) => {
    if (month && period(day.day) !== month) return [];
    const notes = day.notes?.filter(
      (note) =>
        (kind === 'all' || note.kind === kind) &&
        (!term || note[lang].join(' ').normalize().toLowerCase().includes(term)),
    );
    const left = (k: Kind) => (term || (kind !== 'all' && kind !== k) ? 0 : day.counts[k]);
    const counts = notes ? tally(notes) : { new: left('new'), improved: left('improved'), fixed: left('fixed') };
    return sum(counts) ? [{ ...day, counts, notes }] : [];
  });
}

/** The entries of one kind for the daily summary: what mattered most on the day comes first. */
export const headlines = (notes: Note[], kind: Kind) => {
  const mine = notes.filter((note) => note.kind === kind);
  return [...mine.filter((note) => note.top), ...mine.filter((note) => !note.top)];
};

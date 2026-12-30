import { daysBetween } from '@tangwong/protocol/task-logic';
import * as v from 'valibot';
import { type Passage, type PlanCard, type PlanPerson, type Proposal, ProposalSchema } from './meet-plan-check';
import { called, overlap, plain } from './meet-plan-words';

/* Asking the assistant (ADR 0051): one stretch of a meeting, the people and the cards it may be about, as numbers. */

/** One row of the transcript. */
export type Clip = {
  id: number;
  uid: string;
  text: string;
  at: number;
};

const MAX_PASSAGES = 48;
const MAX_LENGTH = 8000;
/** Passages said again to the next request, so that an answer still follows its question. */
const OVERLAP = 3;
const TURN_GAP = 15_000;
const PASSAGE = 240;
export const MAX_CARDS = 60;
const MAX_PEOPLE = 40;

/** Clips as passages: a sentence that the recogniser cut in two is put together again, an echo of it is dropped. */
export function passagesOf(clips: Clip[]): Passage[] {
  const out: (Passage & { end: number })[] = [];
  const recent: { key: string; uid: string; at: number }[] = [];
  for (const c of clips) {
    const text = c.text.replace(/\s+/gu, ' ').trim();
    if (!/[\p{L}\p{N}]/u.test(text)) continue;
    const key = plain(text);
    // the same words from another microphone at the same time: two people in one real room
    if (key.length >= 6 && recent.some((r) => r.uid !== c.uid && r.key === key && Math.abs(c.at - r.at) < 6000))
      continue;
    recent.push({ key, uid: c.uid, at: c.at });
    if (recent.length > 8) recent.shift();
    const last = out.at(-1);
    if (last?.uid === c.uid && c.at - last.end <= TURN_GAP && last.text.length + text.length < PASSAGE) {
      last.text += ` ${text}`;
      last.ids.push(c.id);
      last.end = c.at;
    } else out.push({ uid: c.uid, at: c.at, end: c.at, text: text.slice(0, 500), ids: [c.id] });
  }
  return out.map(({ end: _, ...p }) => p);
}

/** The passages of request number `n`, and whether there are more after it. */
export function batchOf(all: Passage[], n: number): { clips: Passage[]; more: boolean } | null {
  let start = 0;
  for (let i = 0; ; i++) {
    let end = start;
    let length = 0;
    while (
      end < all.length &&
      end - start < MAX_PASSAGES &&
      (end === start || length + all[end]!.text.length <= MAX_LENGTH)
    )
      length += all[end++]!.text.length;
    if (end <= start) return null;
    const more = end < all.length;
    if (i === n) return { clips: all.slice(start, end), more };
    if (!more) return null;
    start = Math.max(start + 1, end - OVERLAP);
  }
}

/** The cards a stretch of speech can be about: everything open that fits, best first when it does not. */
export function pickCards(cards: (PlanCard & { active: number })[], clips: Passage[], today: number): PlanCard[] {
  const words = clips.map((c) => c.text).join('\n');
  const here = new Set(clips.map((c) => c.uid));
  const scored = cards.map((c) => {
    const said = overlap(c.title, words);
    const mine = c.who.some((u) => here.has(u));
    const old = c.stage === 'done';
    return {
      c,
      // a finished card matters only when it was talked about
      keep: !old || said.named,
      score:
        said.share * 4 +
        (mine ? 2 : 0) +
        (c.stage === 'doing' || c.stage === 'review' ? 1 : c.stage === 'todo' ? 0.5 : 0) -
        Math.min(1, Math.max(0, (today - c.active) / 86_400_000) / 60),
    };
  });
  return scored
    .filter((x) => x.keep)
    .sort((a, b) => b.score - a.score || b.c.id - a.c.id)
    .slice(0, MAX_CARDS)
    .map((x) => x.c)
    .sort((a, b) => a.id - b.id);
}

/** Everybody the stretch can be about: who speaks, who is called by name, then the rest of the board. */
export function pickPeople(people: PlanPerson[], clips: Passage[], cards: PlanCard[]): PlanPerson[] {
  const words = clips.map((c) => c.text).join('\n');
  const speaks = new Set(clips.map((c) => c.uid));
  const owns = new Set(cards.flatMap((c) => c.who));
  const rank = (p: PlanPerson) =>
    speaks.has(p.uid) ? 0 : called(p.name, words) ? 1 : owns.has(p.uid) ? 2 : p.member ? 3 : 9;
  return people
    .map((p) => ({ p, r: rank(p) }))
    .filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r)
    .slice(0, MAX_PEOPLE)
    .map((x) => x.p);
}

const units = (s: string, max: number) =>
  s
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ')
    .trim()
    .slice(0, max)
    .trim();

const Answer = v.strictObject({
  tasks: v.pipe(v.array(ProposalSchema), v.maxLength(40)),
  partial: v.boolean(),
  skipped: v.optional(v.array(v.number())),
  edits: v.optional(v.array(v.unknown())),
});

/** `busy`: someone else's turn. `down`: no answer, or one that breaks the contract. */
export type Reply = { tasks: Proposal[]; partial: boolean } | 'busy' | 'down';

export async function ask(
  service: Pick<Fetcher, 'fetch'>,
  clips: Passage[],
  people: PlanPerson[],
  cards: PlanCard[],
  today: string,
): Promise<Reply> {
  const number = new Map(people.map((p, i) => [p.uid, i + 1]));
  const request = {
    format: 'tasks',
    clips: clips.map((c, i) => ({ id: i + 1, speaker: number.get(c.uid)!, text: c.text })),
    people: people.map((p, i) => ({ id: i + 1, name: units(p.name, 40) || `คนที่ ${i + 1}` })),
    cards: cards.map((c, i) => ({
      id: i + 1,
      title: units(c.title, 100) || `การ์ด ${i + 1}`,
      who: c.who.flatMap((u) => number.get(u) ?? []).slice(0, 8),
      stage: c.stage,
      // a date long gone tells the assistant nothing
      due: c.due && Math.abs(daysBetween(today, c.due)) < 400 ? c.due : '',
    })),
  };
  try {
    const response = await service.fetch('https://speech.internal/summarize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(60_000),
      redirect: 'manual',
    });
    if (!response.ok) {
      await response.body?.cancel();
      return response.status === 429 ? 'busy' : 'down';
    }
    const parsed = v.safeParse(Answer, await response.json());
    if (!parsed.success) return 'down';
    const { tasks, partial } = parsed.output;
    // the numbers of this request, or the answer belongs to another one
    if (
      tasks.some(
        (t) => t.card > cards.length || t.who.some((n) => n > people.length) || t.clips.some((n) => n > clips.length),
      )
    )
      return 'down';
    return { tasks, partial };
  } catch {
    return 'down';
  }
}

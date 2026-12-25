import * as v from 'valibot';

/**
 * Votes of the house (tab "โหวต" in the activities): three kinds besides the older time poll in social.ts.
 *  - choice: 2-10 options, one or many picks, names of voters shown or hidden
 *  - signup: a list of names with a short note, optionally capped
 *  - ask:    anonymous questions that others rank with a like
 * Everything here is pure. The house (SpaceDO) stores the state, decides `now` and who is asking.
 */
const DAY = 86_400_000;
const count = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const id = count(1, Number.MAX_SAFE_INTEGER);
const text = (min: number, max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(min), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));

/** Same shape as FILE_ID in index.ts (not imported: index.ts re-exports this package's schemas). */
const FILE_ID = /^f[A-Za-z0-9]{15}$/;
export const VOTE_TITLE_MAX = 80;
export const VOTE_OPTION_MIN = 2;
export const VOTE_OPTION_MAX = 10;
export const VOTE_OPTION_NAME_MAX = 60;
export const VOTE_LINK_MAX = 300;
export const VOTE_NOTE_MAX = 60;
export const VOTE_QUESTION_MAX = 200;
export const VOTE_HORIZON_MS = 30 * DAY;
/** A finished item stays in the list this long, then it is dropped. */
export const VOTE_KEEP_MS = 14 * DAY;
const VOTE_HOUSE_MAX = 20;
const VOTE_PERSON_OPEN_MAX = 4;
const VOTE_PERSON_MAX = 8;
const VOTE_PEOPLE_MAX = 128;
const VOTE_QUESTIONS_MAX = 60;
const VOTE_QUESTIONS_PERSON_MAX = 5;

/** A link people can tap: https only, no spaces or control characters, a real host. */
export const VoteLinkSchema = v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(VOTE_LINK_MAX),
  v.regex(/^https:\/\/[^\s\p{Cc}]+$/u),
  v.check((s) => {
    try {
      const u = new URL(s);
      return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.');
    } catch {
      return false;
    }
  }),
);

const share = { share: v.optional(v.boolean(), false), ch: v.optional(count(0, Number.MAX_SAFE_INTEGER), 0) };
const closeAt = { closeAt: id };
const title = { title: text(1, VOTE_TITLE_MAX) };

export const VoteActionSchemas = [
  v.strictObject({
    kind: v.literal('choice.new'),
    ...title,
    ...closeAt,
    ...share,
    options: v.pipe(
      v.array(
        v.strictObject({
          name: text(1, VOTE_OPTION_NAME_MAX),
          link: v.optional(VoteLinkSchema),
          pic: v.optional(v.pipe(v.string(), v.regex(FILE_ID))),
        }),
      ),
      v.minLength(VOTE_OPTION_MIN),
      v.maxLength(VOTE_OPTION_MAX),
    ),
    multi: v.boolean(),
    named: v.boolean(),
  }),
  v.strictObject({
    kind: v.literal('signup.new'),
    ...title,
    ...closeAt,
    ...share,
    max: v.optional(count(1, VOTE_PEOPLE_MAX)),
  }),
  v.strictObject({ kind: v.literal('ask.new'), ...title, ...closeAt, ...share }),
  v.strictObject({ kind: v.literal('choice.pick'), id, opt: count(1, VOTE_OPTION_MAX), on: v.boolean() }),
  v.strictObject({ kind: v.literal('signup.join'), id, note: text(0, VOTE_NOTE_MAX) }),
  v.strictObject({ kind: v.literal('signup.leave'), id }),
  v.strictObject({ kind: v.literal('ask.post'), id, text: text(1, VOTE_QUESTION_MAX) }),
  v.strictObject({ kind: v.literal('ask.like'), id, q: id, on: v.boolean() }),
  v.strictObject({ kind: v.literal('ask.del'), id, q: id }),
  v.strictObject({ kind: v.literal('vote.close'), id }),
  v.strictObject({ kind: v.literal('vote.del'), id }),
  /** Show a choice vote as a card on everybody's map (`on`), or take it off. One at a time, see applySocial. */
  v.strictObject({ kind: v.literal('vote.map'), id, on: v.boolean() }),
] as const;
export type VoteAction = v.InferOutput<(typeof VoteActionSchemas)[number]>;

type Made = { id: number; uid: string; name: string; at: number };
type Option = { id: number; name: string; link?: string; pic?: string };
type Ballot = { uid: string; name: string; picks: number[] };
type Entry = { uid: string; name: string; note: string; at: number };
/** `uid` is kept for rate limits and so the author can delete the question. It never leaves the house. */
type Question = { id: number; uid: string; text: string; at: number; likes: string[] };
type Base = Made & { title: string; closeAt: number; closedAt?: number };
export type Vote =
  | (Base & { type: 'choice'; options: Option[]; multi: boolean; named: boolean; ballots: Ballot[] })
  | (Base & { type: 'signup'; max?: number; entries: Entry[] })
  | (Base & { type: 'ask'; questions: Question[]; next: number });

export type VoteType = Vote['type'];
type ViewBase = { id: number; title: string; by: string; at: number; closeAt: number; closedAt?: number; own: boolean };
export type VoteView = ViewBase &
  (
    | {
        type: 'choice';
        multi: boolean;
        named: boolean;
        /** People who voted (not picks). */
        voters: number;
        options: (Option & { count: number; voted: boolean; who?: string[] })[];
        /** Ids of the winning options, once it is closed (several on a tie, none if nobody voted). */
        winners?: number[];
      }
    | {
        type: 'signup';
        max?: number;
        joined: boolean;
        entries: { name: string; note: string; mine: boolean }[];
      }
    | {
        type: 'ask';
        questions: { id: number; text: string; likes: number; liked: boolean; mine: boolean }[];
      }
  );

const full = 'รายการเต็มแล้ว ลองใหม่ภายหลังหรือลบรายการเก่าก่อน';
const unavailable = 'รายการนี้ปิดไปแล้ว หรือคุณไม่มีสิทธิ์จัดการ';
const isClosed = (x: Base) => x.closedAt !== undefined;

/** Close what ran out of time (at its own closing time) and drop what has been closed for too long. */
export function tickVotes(list: Vote[], now: number): Vote[] {
  if (!list.some((x) => (isClosed(x) ? (x.closedAt as number) + VOTE_KEEP_MS <= now : x.closeAt <= now))) return list;
  return list
    .map((x) => (!isClosed(x) && x.closeAt <= now ? { ...x, closedAt: x.closeAt } : x))
    .filter((x) => !isClosed(x) || (x.closedAt as number) + VOTE_KEEP_MS > now);
}

export function nextVoteAlarm(list: Vote[]): number[] {
  return list.map((x) => (isClosed(x) ? (x.closedAt as number) + VOTE_KEEP_MS : x.closeAt));
}

/** Winning options of a choice vote: the most picks, all of them on a tie, none when nobody voted. */
export function voteWinners(options: { id: number; count: number }[]): number[] {
  const top = Math.max(0, ...options.map((o) => o.count));
  return top ? options.filter((o) => o.count === top).map((o) => o.id) : [];
}

/** One line for the bell when an item closes. */
export function voteClosedText(x: VoteView): string {
  if (x.type === 'choice') {
    const names = (x.winners ?? []).map((w) => x.options.find((o) => o.id === w)?.name).filter(Boolean);
    return `โหวต ${x.title} ปิดแล้ว · ${names.length ? names.join(', ') : 'ไม่มีคนโหวต'}`;
  }
  if (x.type === 'signup') return `ลงชื่อ ${x.title} ปิดแล้ว · ${x.entries.length} คน`;
  return `ถามแบบไม่บอกชื่อ ${x.title} ปิดแล้ว · ${x.questions.length} คำถาม`;
}

export type AnonymousTally = (choice: Extract<Vote, { type: 'choice' }>) => Uint8Array | undefined;

/** Numeric plan for a single broadcast. Neither original rows nor recipient numbers go on the wire. */
export type VoteIndex = (vote: Exclude<Vote, { type: 'choice' }>) =>
  | {
      order: number[];
      /** Per-question own/liked flags, or one byte for a one-based signup position (zero if absent). */
      flags(uid: string): Uint8Array | undefined;
    }
  | undefined;

/** Reuse choice totals only within one synchronous broadcast. Build private flags per recipient. */
export function prepareVotes(list: Vote[], tally?: AnonymousTally, index?: VoteIndex) {
  const projections = list.map((x) => {
    if (x.type !== 'choice') {
      const plan = index?.(x);
      if (plan && x.type === 'signup') {
        // Copy only the viewer's own entries. Other rows contain only public labels and notes.
        const common = x.entries.map(({ name, note }) => ({ name, note, mine: false }));
        return (uid: string): VoteView => {
          const flags = plan.flags(uid);
          if (!flags) return voteFor(x, uid);
          const position = flags[0]! - 1;
          const joined = position >= 0;
          const entries = common.slice();
          if (joined) entries[position] = { ...entries[position]!, mine: true };
          return { ...voteBase(x, uid), type: 'signup', ...(x.max ? { max: x.max } : {}), joined, entries };
        };
      }
      return (uid: string) => voteFor(x, uid, tally, plan);
    }
    const summary = viewVotes([x], x.uid, tally)[0]!;
    if (summary.type !== 'choice') throw new Error('Invalid choice projection');
    const byMember = new Map(x.ballots.map((b) => [b.uid, b.picks]));
    return (uid: string): VoteView => {
      const mine = byMember.get(uid);
      return {
        ...summary,
        own: x.uid === uid,
        options: summary.options.map((option) => ({ ...option, voted: mine?.includes(option.id) ?? false })),
      };
    };
  });
  return (uid: string) => projections.map((project) => project(uid));
}

/** What one viewer may see. No uid of anyone else; the author of a question is not in any view. */
export function viewVotes(list: Vote[], uid: string, tally?: AnonymousTally): VoteView[] {
  return list.map((x) => voteFor(x, uid, tally));
}

function voteBase(x: Vote, uid: string): ViewBase {
  return {
    id: x.id,
    title: x.title,
    by: x.name,
    at: x.at,
    closeAt: x.closeAt,
    own: x.uid === uid,
    ...(x.closedAt === undefined ? {} : { closedAt: x.closedAt }),
  };
}

function voteFor(x: Vote, uid: string, tally?: AnonymousTally, plan?: ReturnType<VoteIndex>): VoteView {
  const base = voteBase(x, uid);
  if (x.type === 'choice') {
    const counts = x.named ? undefined : tally?.(x);
    const mine = counts && x.ballots.find((b) => b.uid === uid)?.picks;
    const options = x.options.map((o, i) => {
      if (counts) return { ...o, count: counts[i]!, voted: mine?.includes(o.id) ?? false };
      const who = x.ballots.filter((b) => b.picks.includes(o.id));
      return {
        ...o,
        count: who.length,
        voted: who.some((b) => b.uid === uid),
        ...(x.named ? { who: who.map((b) => b.name) } : {}),
      };
    });
    return {
      ...base,
      type: 'choice',
      multi: x.multi,
      named: x.named,
      voters: x.ballots.length,
      options,
      ...(x.closedAt === undefined ? {} : { winners: voteWinners(options) }),
    };
  }
  if (x.type === 'signup')
    return {
      ...base,
      type: 'signup',
      ...(x.max ? { max: x.max } : {}),
      joined: x.entries.some((e) => e.uid === uid),
      entries: x.entries.map((e) => ({ name: e.name, note: e.note, mine: e.uid === uid })),
    };
  const flags = plan?.flags(uid);
  const question = (i: number) => {
    const q = x.questions[i]!;
    return {
      id: q.id,
      text: q.text,
      likes: q.likes.length,
      liked: flags ? !!(flags[i]! & 2) : q.likes.includes(uid),
      mine: flags ? !!(flags[i]! & 1) : q.uid === uid,
    };
  };
  return {
    ...base,
    type: 'ask',
    questions: plan
      ? plan.order.map(question)
      : x.questions.map((_, i) => question(i)).sort((a, b) => b.likes - a.likes || a.id - b.id),
  };
}

type Who = { uid: string; name: string; now: number; staff: boolean };

/** `serial` is the house's counter: the id of a new item. Returns the new list, or a Thai message when refused. */
export function applyVote(list: Vote[], a: VoteAction, who: Who, serial: number): Vote[] | string {
  const { uid, name, now, staff } = who;
  const by: Made = { id: serial, uid, name, at: now };
  if (a.kind === 'choice.new' || a.kind === 'signup.new' || a.kind === 'ask.new') {
    if (a.closeAt <= now || a.closeAt > now + VOTE_HORIZON_MS) return 'เลือกเวลาปิดในอนาคตภายใน 30 วัน';
    if (
      list.length >= VOTE_HOUSE_MAX ||
      list.filter((x) => x.uid === uid && !isClosed(x)).length >= VOTE_PERSON_OPEN_MAX ||
      list.filter((x) => x.uid === uid).length >= VOTE_PERSON_MAX
    )
      return full;
    const base = { ...by, title: a.title, closeAt: a.closeAt };
    if (a.kind === 'signup.new')
      return [{ ...base, type: 'signup', ...(a.max ? { max: a.max } : {}), entries: [] }, ...list];
    if (a.kind === 'ask.new') return [{ ...base, type: 'ask', questions: [], next: 1 }, ...list];
    const options = a.options.map((o, i) => ({ id: i + 1, ...o }));
    if (new Set(options.map((o) => o.name.toLowerCase())).size !== options.length) return 'ตัวเลือกต้องไม่ซ้ำกัน';
    return [{ ...base, type: 'choice', options, multi: a.multi, named: a.named, ballots: [] }, ...list];
  }
  const x = list.find((item) => item.id === a.id);
  if (!x) return unavailable;
  // taking something down works at any time; everything else only while it is open
  if (a.kind === 'vote.del') return x.uid === uid || staff ? list.filter((item) => item !== x) : unavailable;
  if (a.kind === 'ask.del' && x.type === 'ask') {
    const q = x.questions.find((e) => e.id === a.q);
    if (!q || (q.uid !== uid && x.uid !== uid && !staff)) return unavailable;
    return list.map((item) => (item === x ? { ...x, questions: x.questions.filter((e) => e !== q) } : item));
  }
  if (isClosed(x)) return unavailable;
  const put = (next: Vote) => list.map((item) => (item === x ? next : item));
  switch (a.kind) {
    case 'vote.close':
      if (x.uid !== uid && !staff) return unavailable;
      return put({ ...x, closedAt: now });
    case 'choice.pick': {
      if (x.type !== 'choice' || !x.options.some((o) => o.id === a.opt)) return unavailable;
      const mine = x.ballots.find((b) => b.uid === uid);
      const had = mine?.picks ?? [];
      const picks = a.on ? (x.multi ? [...new Set([...had, a.opt])] : [a.opt]) : had.filter((p) => p !== a.opt);
      if (!mine && a.on && x.ballots.length >= VOTE_PEOPLE_MAX) return full;
      const others = x.ballots.filter((b) => b.uid !== uid);
      return put({ ...x, ballots: picks.length ? [...others, { uid, name, picks }] : others });
    }
    case 'signup.join': {
      if (x.type !== 'signup') return unavailable;
      const mine = x.entries.find((e) => e.uid === uid);
      if (!mine && x.entries.length >= (x.max ?? VOTE_PEOPLE_MAX)) return 'ลงชื่อเต็มแล้ว';
      const entry = { uid, name, note: a.note, at: mine?.at ?? now };
      return put({ ...x, entries: mine ? x.entries.map((e) => (e === mine ? entry : e)) : [...x.entries, entry] });
    }
    case 'signup.leave':
      return x.type === 'signup' ? put({ ...x, entries: x.entries.filter((e) => e.uid !== uid) }) : unavailable;
    case 'ask.post': {
      if (x.type !== 'ask') return unavailable;
      if (
        x.questions.length >= VOTE_QUESTIONS_MAX ||
        x.questions.filter((q) => q.uid === uid).length >= VOTE_QUESTIONS_PERSON_MAX
      )
        return full;
      const q = { id: x.next, uid, text: a.text, at: now, likes: [] };
      return put({ ...x, next: x.next + 1, questions: [...x.questions, q] });
    }
    case 'ask.like': {
      const q = x.type === 'ask' ? x.questions.find((e) => e.id === a.q) : undefined;
      if (x.type !== 'ask' || !q) return unavailable;
      const likes = q.likes.filter((u) => u !== uid);
      if (a.on) likes.push(uid);
      return put({ ...x, questions: x.questions.map((e) => (e === q ? { ...e, likes } : e)) });
    }
    default:
      return unavailable;
  }
}

/** Forget a person: their items, votes, sign-ups, questions and likes. */
export function eraseVotes(list: Vote[], uid: string): Vote[] {
  return list
    .filter((x) => x.uid !== uid)
    .map((x) => {
      if (x.type === 'choice') return { ...x, ballots: x.ballots.filter((b) => b.uid !== uid) };
      if (x.type === 'signup') return { ...x, entries: x.entries.filter((e) => e.uid !== uid) };
      return {
        ...x,
        questions: x.questions
          .filter((q) => q.uid !== uid)
          .map((q) => ({ ...q, likes: q.likes.filter((u) => u !== uid) })),
      };
    });
}

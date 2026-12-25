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
/** The most options of a vote that lets others add some (the ordinary maximum stays VOTE_OPTION_MAX at creation). */
export const VOTE_OPTION_OPEN_MAX = 20;
/** The most options one member (other than the maker) adds to one vote. */
export const VOTE_OPTION_PERSON_MAX = 5;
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
      // one option is enough only when others may add more (`open`): applyVote checks that
      v.minLength(1),
      v.maxLength(VOTE_OPTION_MAX),
    ),
    multi: v.boolean(),
    named: v.boolean(),
    open: v.optional(v.boolean()),
  }),
  v.strictObject({
    kind: v.literal('signup.new'),
    ...title,
    ...closeAt,
    ...share,
    max: v.optional(count(1, VOTE_PEOPLE_MAX)),
  }),
  v.strictObject({ kind: v.literal('ask.new'), ...title, ...closeAt, ...share }),
  v.strictObject({ kind: v.literal('choice.pick'), id, opt: count(1, Number.MAX_SAFE_INTEGER), on: v.boolean() }),
  /** Add an option to a vote that was made `open`. Same name and link limits as the options made with the vote. */
  v.strictObject({
    kind: v.literal('choice.add'),
    id,
    name: text(1, VOTE_OPTION_NAME_MAX),
    link: v.optional(VoteLinkSchema),
  }),
  /** Take an option away (its ballots go with it): its adder while nobody voted for it, the maker of the vote or staff always. */
  v.strictObject({ kind: v.literal('choice.drop'), id, opt: count(1, Number.MAX_SAFE_INTEGER) }),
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
/** `by` (uid) and `byName` are set on an option someone added later; they never leave the house as they are. */
type Option = { id: number; name: string; link?: string; pic?: string; by?: string; byName?: string };
type Ballot = { uid: string; name: string; picks: number[] };
type Entry = { uid: string; name: string; note: string; at: number };
/** `uid` is kept for rate limits and so the author can delete the question. It never leaves the house. */
type Question = { id: number; uid: string; text: string; at: number; likes: string[] };
type Base = Made & { title: string; closeAt: number; closedAt?: number };
export type Vote =
  | (Base & {
      type: 'choice';
      options: Option[];
      multi: boolean;
      named: boolean;
      open?: boolean;
      next?: number;
      ballots: Ballot[];
    })
  | (Base & { type: 'signup'; max?: number; entries: Entry[] })
  | (Base & { type: 'ask'; questions: Question[]; next: number });

export type VoteType = Vote['type'];
type ViewBase = { id: number; title: string; by: string; at: number; closeAt: number; closedAt?: number; own: boolean };
/** An option as a viewer sees it: `by` is who added it (shown only when the vote shows names), `mine` is true for the viewer's own. */
export type VoteOptionView = { id: number; name: string; link?: string; pic?: string; by?: string; mine?: boolean };
export type VoteView = ViewBase &
  (
    | {
        type: 'choice';
        multi: boolean;
        named: boolean;
        /** Others may add options (and the adder or the maker may drop them). */
        open?: boolean;
        /** People who voted (not picks). */
        voters: number;
        options: (VoteOptionView & { count: number; voted: boolean; who?: string[] })[];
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
/** Two option names are the same when they differ only in case or in runs of spaces. */
export const voteOptionKey = (name: string) =>
  name
    .normalize('NFKC')
    .replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu, '')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLowerCase();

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
        options: summary.options.map(({ mine: _theirs, ...option }, i) => ({
          ...option,
          voted: mine?.includes(option.id) ?? false,
          // `mine` in the summary is the maker's: say it again for this viewer
          ...(x.options[i]!.by === uid ? { mine: true } : {}),
        })),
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
    const options = x.options.map(({ by, byName, ...o }, i) => {
      const shown = {
        ...o,
        ...(by === uid ? { mine: true } : {}),
        ...(x.named && byName ? { by: byName } : {}),
      };
      if (counts) return { ...shown, count: counts[i]!, voted: mine?.includes(o.id) ?? false };
      const who = x.ballots.filter((b) => b.picks.includes(o.id));
      return {
        ...shown,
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
      ...(x.open ? { open: true } : {}),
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
    if (a.options.length < (a.open ? 1 : VOTE_OPTION_MIN)) return 'ใส่ตัวเลือกอย่างน้อย 2 ข้อ';
    const options = a.options.map((o, i) => ({ id: i + 1, ...o }));
    if (new Set(options.map((o) => voteOptionKey(o.name))).size !== options.length) return 'ตัวเลือกต้องไม่ซ้ำกัน';
    return [
      {
        ...base,
        type: 'choice',
        options,
        multi: a.multi,
        named: a.named,
        ...(a.open ? { open: true, next: options.length + 1 } : {}),
        ballots: [],
      },
      ...list,
    ];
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
    case 'choice.add': {
      if (x.type !== 'choice' || !x.open) return unavailable;
      if (x.options.length >= VOTE_OPTION_OPEN_MAX) return 'มีตัวเลือกครบ 20 ข้อแล้ว';
      if (x.options.some((o) => voteOptionKey(o.name) === voteOptionKey(a.name))) return 'มีตัวเลือกนี้อยู่แล้ว';
      if (!voteOptionKey(a.name)) return unavailable;
      if (x.uid !== uid && x.options.filter((o) => o.by === uid).length >= VOTE_OPTION_PERSON_MAX)
        return 'คุณเพิ่มตัวเลือกครบ 5 ข้อแล้ว';
      // ids only grow, even past a dropped top one: a pick names an option by its id, so one is never given twice
      const id = Math.max(x.next ?? 0, ...x.options.map((o) => o.id + 1));
      const option: Option = { id, name: a.name, ...(a.link ? { link: a.link } : {}), by: uid, byName: name };
      return put({ ...x, next: id + 1, options: [...x.options, option] });
    }
    case 'choice.drop': {
      if (x.type !== 'choice' || !x.open) return unavailable;
      const o = x.options.find((e) => e.id === a.opt);
      if (!o) return unavailable;
      const manage = x.uid === uid || staff;
      if (!manage) {
        if (o.by !== uid) return unavailable;
        if (x.ballots.some((b) => b.picks.includes(o.id))) return 'มีคนโหวตตัวเลือกนี้แล้ว ลบไม่ได้';
      }
      if (x.options.length <= 1) return 'ต้องเหลืออย่างน้อย 1 ตัวเลือก';
      return put(withoutOption(x, [o.id]));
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

/** The vote without these options and without the ballots on them (a ballot left with no pick goes too). */
function withoutOption(x: Extract<Vote, { type: 'choice' }>, ids: number[]): Extract<Vote, { type: 'choice' }> {
  const ballots = x.ballots
    .map((b) => ({ ...b, picks: b.picks.filter((p) => !ids.includes(p)) }))
    .filter((b) => b.picks.length);
  return { ...x, options: x.options.filter((o) => !ids.includes(o.id)), ballots };
}

/** Forget a person: their items, votes, sign-ups, questions and likes. */
export function eraseVotes(list: Vote[], uid: string): Vote[] {
  return (
    list
      .filter((x) => x.uid !== uid)
      // a vote left with no option after the options this person added went away has nothing to vote on
      .filter((x) => x.type !== 'choice' || x.options.some((o) => o.by !== uid))
      .map((x) => {
        if (x.type === 'choice') {
          // options they added go too, with the picks on them
          const added = x.options.filter((o) => o.by === uid).map((o) => o.id);
          const clean = added.length ? withoutOption(x, added) : x;
          return { ...clean, ballots: clean.ballots.filter((b) => b.uid !== uid) };
        }
        if (x.type === 'signup') return { ...x, entries: x.entries.filter((e) => e.uid !== uid) };
        return {
          ...x,
          questions: x.questions
            .filter((q) => q.uid !== uid)
            .map((q) => ({ ...q, likes: q.likes.filter((u) => u !== uid) })),
        };
      })
  );
}

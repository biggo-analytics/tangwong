import type { Rng } from '@tangwong/game-sdk';
import { type Reject, reject } from '@tangwong/game-sdk';
import type { DgLevel } from './categories';
import { dgKnownCats, dgPool } from './pool';

/**
 * Draw & guess (วาดทายคำ): one player draws a secret word, the others type guesses.
 * Pure and synchronous like the card games; the house Durable Object stores the state,
 * runs the timer with an alarm and relays strokes. Scores are points only, never chips.
 */
export const DG_DRAW_MS = 80_000;
/** A lightning round (รอบสายฟ้า): half the time to draw, and once somebody has guessed it, at most this much of it is left. */
export const DG_LIGHTNING_MS = 40_000;
export const DG_LIGHTNING_LEFT_MS = 20_000;
export const DG_REVEAL_MS = 6_000;
export const DG_MAX_PLAYERS = 12;
export const DG_MIN_PLAYERS = 2;
/** Strokes kept for late joiners in one round. */
export const DG_MAX_STROKES = 1500;

export type DgPhase = 'idle' | 'draw' | 'reveal' | 'over';

export interface DgPlayer {
  uid: string;
  name: string;
  score: number;
  here: boolean;
}

export interface DrawGuessState {
  phase: DgPhase;
  players: DgPlayer[];
  host: string | null;
  /** Drawing order for this game (uids). */
  order: string[];
  turn: number;
  drawer: string | null;
  word: string;
  hint: string;
  startedAt: number;
  endsAt: number;
  hintAt: number;
  guessed: string[];
  used: number[];
  skipped: boolean;
  last: { word: string; drawer: string; guessed: number } | null;
  /** The categories the host chose for this game (ids), and how hard the words are. Missing in a game saved before the choice existed: every category, mixed. */
  cats?: string[];
  level?: DgLevel;
  /** A lightning round: see DG_LIGHTNING_MS. */
  lightning?: boolean;
}

export interface DrawGuessView {
  phase: DgPhase;
  round: number;
  rounds: number;
  host: string | null;
  drawer: { uid: string; name: string } | null;
  /** Number of letters (grapheme clusters) in the word. */
  len: number;
  /** Letters revealed so far (the first one after half the time). */
  hint: string;
  endsAt: number;
  /** Only for the drawer, players who already guessed it, and everyone once the round ends. */
  word: string | null;
  players: { uid: string; name: string; score: number; here: boolean; guessed: boolean }[];
  last: { word: string; drawer: string; guessed: number } | null;
  /** What the words of this game were chosen from (a game saved before the choice existed shows none). */
  cats?: string[];
  level?: DgLevel;
  lightning?: boolean;
}

export type DgResult = { ok: true; state: DrawGuessState } | Reject;

export const dgInitial = (): DrawGuessState => ({
  phase: 'idle',
  players: [],
  host: null,
  order: [],
  turn: 0,
  drawer: null,
  word: '',
  hint: '',
  startedAt: 0,
  endsAt: 0,
  hintAt: 0,
  guessed: [],
  used: [],
  skipped: false,
  last: null,
});

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity: 'grapheme' }) : null;
export const graphemes = (s: string): string[] =>
  segmenter ? Array.from(segmenter.segment(s), (g) => g.segment) : Array.from(s);
export const normalizeGuess = (s: string): string => s.normalize('NFC').replace(/\s+/g, '').toLowerCase();

/** How long a turn's drawing lasts in this game. */
const drawMs = (s: DrawGuessState) => (s.lightning ? DG_LIGHTNING_MS : DG_DRAW_MS);

const here = (s: DrawGuessState) => s.players.filter((p) => p.here);
const playing = (s: DrawGuessState) => s.phase === 'draw' || s.phase === 'reveal';

export function dgJoin(s: DrawGuessState, uid: string, name: string): DgResult {
  const p = s.players.find((x) => x.uid === uid);
  if (p)
    return {
      ok: true,
      state: { ...s, players: s.players.map((x) => (x.uid === uid ? { ...x, name, here: true } : x)) },
    };
  if (here(s).length >= DG_MAX_PLAYERS) return reject('full', 'วงวาดทายคำเต็มแล้ว');
  return { ok: true, state: { ...s, players: [...s.players, { uid, name, score: 0, here: true }] } };
}

export function dgLeave(s: DrawGuessState, uid: string, now: number): DrawGuessState {
  if (!s.players.some((p) => p.uid === uid && p.here)) return s;
  let next: DrawGuessState = {
    ...s,
    // Keep the score row while a game is running so the final table stays complete.
    players: playing(s)
      ? s.players.map((p) => (p.uid === uid ? { ...p, here: false } : p))
      : s.players.filter((p) => p.uid !== uid),
  };
  if (!playing(next)) return next;
  if (here(next).length < DG_MIN_PLAYERS) return finish(next);
  if (next.phase === 'draw' && (next.drawer === uid || everyoneGuessed(next))) next = reveal(next, now);
  return next;
}

/** What the host chose before the round: categories (ids; none or none known means all) and the level of the words. */
export interface DgStartOptions {
  cats?: readonly string[];
  level?: DgLevel;
  lightning?: boolean;
}

export function dgStart(
  s: DrawGuessState,
  uid: string,
  laps: number,
  now: number,
  rng: Rng,
  opts: DgStartOptions = {},
): DgResult {
  if (playing(s)) return reject('running', 'กำลังเล่นอยู่');
  if (!s.players.some((p) => p.uid === uid && p.here)) return reject('not_player', 'เข้าวงก่อนเริ่มเกม');
  const present = here(s);
  if (present.length < DG_MIN_PLAYERS) return reject('need_players', 'ต้องมีอย่างน้อย 2 คนในวง');
  // The starter draws first, then everyone in join order.
  const ids = present.map((p) => p.uid);
  const first = ids.indexOf(uid);
  const lap = [...ids.slice(first), ...ids.slice(0, first)];
  const order = Array.from({ length: laps }, () => lap).flat();
  const base: DrawGuessState = {
    ...dgInitial(),
    players: present.map((p) => ({ ...p, score: 0 })),
    host: uid,
    order,
    turn: -1,
    cats: dgKnownCats(opts.cats),
    level: opts.level ?? 'mix',
    lightning: opts.lightning === true,
  };
  return { ok: true, state: advance(base, now, rng) };
}

/** Start the next turn, skipping drawers who left; ends the game after the last turn. */
function advance(s: DrawGuessState, now: number, rng: Rng): DrawGuessState {
  let turn = s.turn + 1;
  while (turn < s.order.length && !s.players.some((p) => p.uid === s.order[turn] && p.here)) turn += 1;
  if (turn >= s.order.length) return finish({ ...s, turn });
  const { word, used } = pickWord(s, rng);
  return {
    ...s,
    phase: 'draw',
    turn,
    drawer: s.order[turn] ?? null,
    word,
    used,
    hint: '',
    startedAt: now,
    endsAt: now + drawMs(s),
    hintAt: now + drawMs(s) / 2,
    guessed: [],
    skipped: false,
  };
}

function pickWord(s: DrawGuessState, rng: Rng): { word: string; used: number[] } {
  const words = dgPool(s.cats, s.level);
  // a word is not drawn again until all of them have been (the indexes of a game saved before the choice may lie outside the pool)
  const seen = s.used.filter((i) => i < words.length);
  const pool = seen.length >= words.length ? [] : seen;
  const free = words.map((_, i) => i).filter((i) => !pool.includes(i));
  const i = free[rng.int(free.length)]!;
  return { word: words[i]!, used: [...pool, i] };
}

function reveal(s: DrawGuessState, now: number): DrawGuessState {
  return {
    ...s,
    phase: 'reveal',
    endsAt: now + DG_REVEAL_MS,
    hintAt: 0,
    last: { word: s.word, drawer: s.drawer ?? '', guessed: s.guessed.length },
  };
}

function finish(s: DrawGuessState): DrawGuessState {
  return {
    ...s,
    phase: 'over',
    drawer: null,
    word: '',
    hint: '',
    endsAt: 0,
    hintAt: 0,
    guessed: [],
    last: s.phase === 'draw' && s.word ? { word: s.word, drawer: s.drawer ?? '', guessed: s.guessed.length } : s.last,
    players: s.players.filter((p) => p.here || p.score > 0),
  };
}

function everyoneGuessed(s: DrawGuessState): boolean {
  const guessers = here(s).filter((p) => p.uid !== s.drawer);
  return guessers.length > 0 && guessers.every((p) => s.guessed.includes(p.uid));
}

/** `close` is true for a wrong guess that is one letter away from the word: only the guesser is told. */
export type GuessOutcome = { ok: true; state: DrawGuessState; correct: boolean; close?: boolean } | Reject;

/** Letters in `a` and `b` (grapheme clusters) when one letter is added, left out or changed; false when they differ in more or none. */
export function oneLetterOff(a: string, b: string): boolean {
  const x = graphemes(a);
  const y = graphemes(b);
  if (Math.abs(x.length - y.length) > 1) return false;
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  if (i === x.length && i === y.length) return false;
  const rest = (l: string[], from: number) => l.slice(from).join('');
  if (x.length === y.length) return rest(x, i + 1) === rest(y, i + 1);
  return x.length > y.length ? rest(x, i + 1) === rest(y, i) : rest(x, i) === rest(y, i + 1);
}

export function dgGuess(s: DrawGuessState, uid: string, text: string, now: number): GuessOutcome {
  if (s.phase !== 'draw') return reject('not_drawing', 'ยังไม่มีคนวาด');
  if (!s.players.some((p) => p.uid === uid && p.here)) return reject('not_player', 'เข้าวงก่อนถึงจะทายได้');
  if (uid === s.drawer) return reject('drawer', 'คนวาดทายเองไม่ได้');
  if (s.guessed.includes(uid)) return reject('already', 'ทายถูกไปแล้ว');
  const guess = normalizeGuess(text);
  const word = normalizeGuess(s.word);
  if (guess !== word)
    // a word of two letters is not "close" to half the alphabet, so only longer words count
    return { ok: true, state: s, correct: false, close: graphemes(word).length >= 3 && oneLetterOff(guess, word) };
  const total = drawMs(s);
  const left = Math.min(total, Math.max(0, s.endsAt - now));
  const gain = 10 + Math.ceil((10 * left) / total);
  let next: DrawGuessState = {
    ...s,
    guessed: [...s.guessed, uid],
    players: s.players.map((p) =>
      p.uid === uid ? { ...p, score: p.score + gain } : p.uid === s.drawer ? { ...p, score: p.score + 5 } : p,
    ),
  };
  if (everyoneGuessed(next)) next = reveal(next, now);
  // lightning: the first right guess leaves the others at most DG_LIGHTNING_LEFT_MS
  else if (s.lightning && s.guessed.length === 0)
    next = { ...next, endsAt: Math.min(next.endsAt, now + DG_LIGHTNING_LEFT_MS) };
  return { ok: true, state: next, correct: true };
}

/** The drawer may swap a hard word once per turn. */
export function dgSkip(s: DrawGuessState, uid: string, now: number, rng: Rng): DgResult {
  if (s.phase !== 'draw' || s.drawer !== uid) return reject('not_drawer', 'เฉพาะคนวาด');
  if (s.skipped) return reject('skipped', 'เปลี่ยนคำได้ครั้งเดียวต่อตา');
  if (s.guessed.length > 0) return reject('guessed', 'มีคนทายถูกแล้ว เปลี่ยนคำไม่ได้');
  const { word, used } = pickWord(s, rng);
  return {
    ok: true,
    state: {
      ...s,
      word,
      used,
      hint: '',
      skipped: true,
      startedAt: now,
      endsAt: now + drawMs(s),
      hintAt: now + drawMs(s) / 2,
    },
  };
}

export function dgStop(s: DrawGuessState, uid: string, staff: boolean): DgResult {
  if (!playing(s)) return reject('not_running', 'ยังไม่ได้เริ่มเกม');
  if (!staff && s.host !== uid) return reject('not_allowed', 'เฉพาะคนเริ่มเกมหรือผู้ดูแลบ้าน');
  return { ok: true, state: finish(s) };
}

/** Advance timers. Returns the same object when nothing changed. */
export function dgTick(s: DrawGuessState, now: number, rng: Rng): DrawGuessState {
  let next = s;
  if (next.phase === 'draw' && !next.hint && next.hintAt > 0 && now >= next.hintAt)
    next = { ...next, hint: graphemes(next.word)[0] ?? '' };
  if (next.phase === 'draw' && now >= next.endsAt) next = reveal(next, now);
  if (next.phase === 'reveal' && now >= next.endsAt) next = advance(next, now, rng);
  return next;
}

/** When the house should wake up next for this game, or null. */
export function dgDeadline(s: DrawGuessState): number | null {
  if (s.phase === 'draw') return s.hint || !s.hintAt ? s.endsAt : Math.min(s.hintAt, s.endsAt);
  if (s.phase === 'reveal') return s.endsAt;
  return null;
}

export function dgView(s: DrawGuessState, uid: string | null): DrawGuessView {
  const drawer = s.drawer ? s.players.find((p) => p.uid === s.drawer) : undefined;
  const sees = s.phase === 'reveal' || (uid !== null && (uid === s.drawer || s.guessed.includes(uid)));
  return {
    phase: s.phase,
    round: Math.min(s.turn + 1, s.order.length),
    rounds: s.order.length,
    host: s.host,
    drawer: drawer ? { uid: drawer.uid, name: drawer.name } : null,
    len: s.phase === 'draw' ? graphemes(s.word).length : 0,
    hint: s.phase === 'draw' ? s.hint : '',
    endsAt: s.endsAt,
    word: s.phase === 'draw' || s.phase === 'reveal' ? (sees ? s.word : null) : null,
    players: s.players.map((p) => ({
      uid: p.uid,
      name: p.name,
      score: p.score,
      here: p.here,
      guessed: s.guessed.includes(p.uid),
    })),
    last: s.last,
    cats: s.cats,
    level: s.level,
    lightning: s.lightning,
  };
}

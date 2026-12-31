import {
  accept,
  type BotStyle,
  type CoreAction,
  type GameCtx,
  type Result,
  type Rng,
  reject,
} from '@tangwong/game-sdk';
import { LOCATION_COUNT, LOCATIONS } from './locations';
import { type SpyRules, safeSpyRules } from './rules';

/**
 * หาสายลับ (a Spyfall-style party game). 3–8 players, one of them the spy. Everyone but the spy is told the secret
 * place and given a role there (flavour only); the spy knows only the list of places in play. People talk by voice or
 * chat, asking each other questions that the spy can answer without knowing where they are. The round ends when
 *
 *  - someone starts an accusation and a majority of the others agree (an innocent accused: the spy wins; the spy
 *    caught: nothing is revealed yet, the spy gets GUESS_SECONDS to name the place, and the group wins unless the guess
 *    is right),
 *  - the spy reveals themself and guesses the place (right: the spy wins; wrong: the group wins), or
 *  - the timer runs out and a final vote is held (the spy wins unless one player is named by more votes than any other
 *    and that player is the spy).
 *
 * Points: the spy gets 2 for a win; each of the others gets 1 when the group wins. No chips.
 * Like every module this is a pure reducer: randomness and time come only from `ctx`.
 */
export const SEATS = 8;
export const MIN_PLAYERS = 3;
/** Seconds an accusation stays open for votes (the round timer is paused meanwhile). */
export const ACCUSE_SECONDS = 30;
/** Accusations one person can make in a round. */
export const MAX_ACCUSATIONS = 5;
/** Seconds a caught spy has to guess the place before the group wins (nothing is revealed until then). */
export const GUESS_SECONDS = 45;
/** Seconds the final vote at the end of the timer stays open. */
export const FINAL_SECONDS = 45;
export const SPY_WIN_POINTS = 2;
export const CREW_WIN_POINTS = 1;
/** Roles each place has; with more non-spy players than this, roles repeat. */
export const ROLES_PER_PLACE = 6;

export type SpyPhase = 'waiting' | 'play' | 'vote' | 'over';
export type SpyOutcome = 'caught' | 'innocent' | 'guess_right' | 'guess_wrong' | 'final_caught' | 'final_missed';

export interface SpySeat {
  id: string;
  name: string;
  bot: BotStyle | null;
  score: number;
}

/** A vote in progress. `accuse`: ballots 1 = agree, 0 = disagree. `final`: a ballot is the seat the voter names. */
export interface SpyVote {
  kind: 'accuse' | 'final';
  /** Who started the accusation (null in the final vote). */
  by: number | null;
  /** The accused seat (null in the final vote). */
  target: number | null;
  ballots: (number | null)[];
}

export interface SpyResult {
  outcome: SpyOutcome;
  winner: 'spy' | 'crew';
  spy: number;
  location: string;
  /** The place the spy guessed, for the two guess outcomes. */
  guess: string | null;
  /** The accused seat (accusation), or the seat the final vote named (null: a tie or no votes). */
  accused: number | null;
  /** The final vote's ballots (null: no final vote was held). */
  ballots: (number | null)[] | null;
  /** The role index each seat had (null for the spy and for empty seats). */
  roles: (number | null)[];
  /** Points each seat got this round. */
  points: number[];
}

export interface SpyState {
  v: 1;
  rules: SpyRules;
  /** Rules set during a round; they take over when it ends. */
  next: SpyRules | null;
  phase: SpyPhase;
  /** Rounds started so far. */
  round: number;
  seats: (SpySeat | null)[];
  /** When the round timer (play) or the open vote ends. */
  deadline: number | null;
  /** Milliseconds of round time left while an accusation pauses the timer. */
  left: number | null;
  /** The places in play this round (ids, in pool order). */
  set: string[];
  /** SECRET: the place, the spy's seat and everyone's role. */
  location: string | null;
  spy: number | null;
  roles: (number | null)[];
  vote: SpyVote | null;
  /** Seats that were accused and cleared this round (kept for the record; a seat may be accused again). */
  tried: number[];
  /** The seat of the spy once an accusation caught them and the last guess is open (the round stays in `play`). */
  caught: number | null;
  result: SpyResult | null;
  /** How often each seat has accused somebody this round (older states have none). */
  accused?: number[];
}

export type SpyAction =
  | CoreAction<SpyRules>
  | { t: 'setup'; id: string; locations?: number; minutes?: number }
  | { t: 'accuse'; id: string; target: number }
  | { t: 'ballot'; id: string; yes: boolean }
  | { t: 'suspect'; id: string; target: number }
  | { t: 'guess'; id: string; location: string };

const blanks = <T>(v: T): T[] => Array.from({ length: SEATS }, () => v);

export function createSpy(rules: SpyRules): SpyState {
  return {
    v: 1,
    rules,
    next: null,
    phase: 'waiting',
    round: 0,
    seats: blanks<SpySeat | null>(null),
    deadline: null,
    left: null,
    set: [],
    location: null,
    spy: null,
    roles: blanks<number | null>(null),
    vote: null,
    tried: [],
    caught: null,
    result: null,
  };
}

/** Tables saved by an older version: nothing to fill in yet, but keep the hook for later fields. */
export const restoreSpy = (saved: SpyState): SpyState => ({
  ...saved,
  next: saved.next ?? null,
  left: saved.left ?? null,
  tried: saved.tried ?? [],
  caught: saved.caught ?? null,
  result: saved.result ?? null,
});

export const spySeat = (s: SpyState, id: string): number => s.seats.findIndex((x) => x?.id === id);
export const isLive = (s: SpyState) => s.phase === 'play' || s.phase === 'vote';
const seated = (s: SpyState): number[] => s.seats.flatMap((x, i) => (x ? [i] : []));

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** `count` places drawn at random from the whole pool, in pool order. */
export function drawPlaces(count: number, rng: Rng): string[] {
  const k = Math.max(1, Math.min(count, LOCATION_COUNT));
  const picked = shuffle(
    LOCATIONS.map((_, i) => i),
    rng,
  )
    .slice(0, k)
    .sort((a, b) => a - b);
  return picked.map((i) => LOCATIONS[i]!.id);
}

/** A role index for each non-spy seat: all different while there are at most six of them, then shared. */
export function dealRoles(players: number[], spy: number, rng: Rng): (number | null)[] {
  const out = blanks<number | null>(null);
  const order = shuffle(
    Array.from({ length: ROLES_PER_PLACE }, (_, i) => i),
    rng,
  );
  let n = 0;
  for (const seat of players) {
    if (seat === spy) continue;
    out[seat] = order[n % ROLES_PER_PLACE]!;
    n += 1;
  }
  return out;
}

function deal(s: SpyState, ctx: GameCtx): SpyState {
  const players = seated(s);
  const spy = players[ctx.rng.int(players.length)]!;
  const set = drawPlaces(s.rules.locations, ctx.rng);
  const location = set[ctx.rng.int(set.length)]!;
  return {
    ...s,
    phase: 'play',
    round: s.round + 1,
    deadline: ctx.now + s.rules.minutes * 60_000,
    left: null,
    set,
    location,
    spy,
    roles: dealRoles(players, spy, ctx.rng),
    vote: null,
    tried: [],
    accused: blanks(0),
    caught: null,
    result: null,
  };
}

/** End the round: score it, show everything, let waiting rules take over. */
function endRound(s: SpyState, r: Omit<SpyResult, 'spy' | 'location' | 'roles' | 'points'>): SpyState {
  const spy = s.spy!;
  const points = blanks(0);
  for (const i of seated(s)) {
    if (r.winner === 'spy' && i === spy) points[i] = SPY_WIN_POINTS;
    else if (r.winner === 'crew' && i !== spy) points[i] = CREW_WIN_POINTS;
  }
  const seats = s.seats.map((x, i) => (x ? { ...x, score: x.score + points[i]! } : x));
  const ended: SpyState = {
    ...s,
    seats,
    phase: 'over',
    deadline: null,
    left: null,
    vote: null,
    caught: null,
    result: { ...r, spy, location: s.location!, roles: s.roles, points },
  };
  return ended.next ? { ...ended, rules: ended.next, next: null } : ended;
}

/** Votes still open count as "no" when time runs out. */
function settleAccusation(s: SpyState, now: number, timedOut: boolean): SpyState {
  const vote = s.vote!;
  const target = vote.target!;
  const voters = seated(s).filter((i) => i !== target);
  const yes = voters.filter((i) => vote.ballots[i] === 1).length;
  const no = voters.filter((i) => vote.ballots[i] === 0).length;
  // a majority of everyone but the accused must agree
  if (yes * 2 > voters.length && target === s.spy)
    // the spy is caught, but the place stays secret: the spy gets one last guess before anything is revealed
    return {
      ...s,
      phase: 'play',
      deadline: now + GUESS_SECONDS * 1000,
      left: null,
      vote: null,
      tried: s.tried.includes(target) ? s.tried : [...s.tried, target],
      caught: target,
    };
  if (yes * 2 > voters.length)
    return endRound(s, {
      outcome: 'innocent',
      winner: 'spy',
      guess: null,
      accused: target,
      ballots: null,
    });
  if (!timedOut && no * 2 < voters.length) return s;
  // refused: back to talking, with the time the round had left
  return {
    ...s,
    phase: 'play',
    deadline: now + Math.max(1000, s.left ?? 0),
    left: null,
    vote: null,
    tried: s.tried.includes(target) ? s.tried : [...s.tried, target],
  };
}

/** The final vote: the spy is caught only when one seat has more votes than any other and it is the spy's. */
function settleFinal(s: SpyState): SpyState {
  const vote = s.vote!;
  const count = new Map<number, number>();
  for (const b of vote.ballots) if (b !== null) count.set(b, (count.get(b) ?? 0) + 1);
  const top = Math.max(0, ...count.values());
  const leaders = [...count].filter(([, n]) => n === top).map(([seat]) => seat);
  const named = top > 0 && leaders.length === 1 ? leaders[0]! : null;
  const caught = named !== null && named === s.spy;
  return endRound(s, {
    outcome: caught ? 'final_caught' : 'final_missed',
    winner: caught ? 'crew' : 'spy',
    guess: null,
    accused: named,
    ballots: vote.ballots,
  });
}

const allVoted = (s: SpyState) => {
  const vote = s.vote!;
  return seated(s).every((i) => vote.ballots[i] !== null && vote.ballots[i] !== undefined);
};

export function applySpy(s: SpyState, a: SpyAction, ctx: GameCtx): Result<SpyState> {
  switch (a.t) {
    case 'sit': {
      if (isLive(s)) return reject('in_round', 'รอจบรอบนี้ก่อนค่อยนั่ง');
      if (!Number.isInteger(a.seat) || a.seat < 0 || a.seat >= SEATS) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (spySeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      const seats = [...s.seats];
      seats[a.seat] = { id: a.id, name: a.name.slice(0, 40), bot: a.bot, score: 0 };
      return accept({ ...s, seats });
    }
    case 'leave': {
      const me = spySeat(s, a.id);
      if (me < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่');
      if (isLive(s)) return reject('in_round', 'รอจบรอบนี้ก่อนค่อยลุก');
      return accept({ ...s, seats: s.seats.map((x, i) => (i === me ? null : x)) });
    }
    case 'start': {
      if (isLive(s)) return reject('in_round', 'กำลังเล่นอยู่');
      if (spySeat(s, a.id) < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (seated(s).length < MIN_PLAYERS) return reject('need_players', `ต้องมีอย่างน้อย ${MIN_PLAYERS}  คนจึงจะเริ่มได้`);
      return accept(deal(s, ctx));
    }
    case 'rules': {
      const rules = safeSpyRules(a.rules);
      if (!rules) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      if (!isLive(s)) return accept({ ...s, rules, next: null });
      return accept({ ...s, next: JSON.stringify(rules) === JSON.stringify(s.rules) ? null : rules });
    }
    case 'setup': {
      if (spySeat(s, a.id) < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (isLive(s)) return reject('in_round', 'ตั้งค่าได้ก่อนเริ่มรอบเท่านั้น');
      const rules = safeSpyRules({
        locations: a.locations ?? s.rules.locations,
        minutes: a.minutes ?? s.rules.minutes,
      });
      if (!rules) return reject('bad_rules', 'ค่าที่ตั้งไม่ถูกต้อง');
      return accept({ ...s, rules, next: null });
    }
    case 'timeout': {
      if (!isLive(s) || s.deadline === null || ctx.now < s.deadline) return reject('not_due', 'ยังไม่หมดเวลา');
      if (s.phase === 'play' && s.caught !== null)
        // the caught spy did not guess in time
        return accept(
          endRound(s, { outcome: 'caught', winner: 'crew', guess: null, accused: s.caught, ballots: null }),
        );
      if (s.phase === 'play')
        // the round timer ran out: everyone names who they think the spy is
        return accept({
          ...s,
          phase: 'vote',
          deadline: ctx.now + FINAL_SECONDS * 1000,
          left: null,
          vote: { kind: 'final', by: null, target: null, ballots: blanks<number | null>(null) },
        });
      return accept(s.vote!.kind === 'final' ? settleFinal(s) : settleAccusation(s, ctx.now, true));
    }
    case 'accuse': {
      const me = spySeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (s.phase === 'vote') return reject('voting', 'กำลังลงคะแนนอยู่');
      if (s.phase !== 'play') return reject('not_playing', 'ยังไม่ได้เริ่มรอบ');
      if (!Number.isInteger(a.target) || !s.seats[a.target]) return reject('bad_target', 'ไม่มีคนนั่งที่นั่งนี้');
      if (a.target === me) return reject('self', 'กล่าวหาตัวเองไม่ได้');
      if (s.caught !== null) return reject('caught', 'จับสายลับได้แล้ว รอสายลับเดาสถานที่');
      // every accusation stops the clock: without a limit one person could keep a round from ever ending
      const accused = s.accused ?? blanks(0);
      if (accused[me]! >= MAX_ACCUSATIONS) return reject('accused_enough', `กล่าวหาได้คนละ ${MAX_ACCUSATIONS} ครั้งต่อรอบ`);
      const ballots = blanks<number | null>(null);
      ballots[me] = 1;
      const opened: SpyState = {
        ...s,
        phase: 'vote',
        left: Math.max(0, (s.deadline ?? ctx.now) - ctx.now),
        deadline: ctx.now + ACCUSE_SECONDS * 1000,
        vote: { kind: 'accuse', by: me, target: a.target, ballots },
        accused: accused.map((n, i) => (i === me ? n + 1 : n)),
      };
      return accept(settleAccusation(opened, ctx.now, false));
    }
    case 'ballot': {
      const me = spySeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      const vote = s.vote;
      if (s.phase !== 'vote' || vote?.kind !== 'accuse') return reject('no_vote', 'ตอนนี้ไม่มีการลงคะแนนกล่าวหา');
      if (me === vote.target) return reject('accused', 'คุณถูกกล่าวหา จึงลงคะแนนไม่ได้');
      if (vote.ballots[me] !== null && vote.ballots[me] !== undefined) return reject('voted', 'คุณลงคะแนนไปแล้ว');
      const ballots = [...vote.ballots];
      ballots[me] = a.yes ? 1 : 0;
      return accept(settleAccusation({ ...s, vote: { ...vote, ballots } }, ctx.now, false));
    }
    case 'suspect': {
      const me = spySeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      const vote = s.vote;
      if (s.phase !== 'vote' || vote?.kind !== 'final') return reject('no_vote', 'ตอนนี้ไม่มีการโหวตสุดท้าย');
      if (!Number.isInteger(a.target) || !s.seats[a.target]) return reject('bad_target', 'ไม่มีคนนั่งที่นั่งนี้');
      if (a.target === me) return reject('self', 'เลือกตัวเองไม่ได้');
      const ballots = [...vote.ballots];
      ballots[me] = a.target;
      const next: SpyState = { ...s, vote: { ...vote, ballots } };
      return accept(allVoted(next) ? settleFinal(next) : next);
    }
    case 'guess': {
      const me = spySeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!isLive(s)) return reject('not_playing', 'ยังไม่ได้เริ่มรอบ');
      if (me !== s.spy) return reject('not_spy', 'มีแต่สายลับที่เดาสถานที่ได้');
      if (!s.set.includes(a.location)) return reject('not_in_play', 'สถานที่นี้ไม่ได้อยู่ในรอบนี้');
      const right = a.location === s.location;
      return accept(
        endRound(s, {
          outcome: right ? 'guess_right' : 'guess_wrong',
          winner: right ? 'spy' : 'crew',
          guess: a.location,
          accused: null,
          ballots: null,
        }),
      );
    }
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

export interface SpyViewVote {
  kind: 'accuse' | 'final';
  by: number | null;
  target: number | null;
  /** Public in an accusation; hidden in the final vote (see `voted`). */
  ballots: (number | null)[] | null;
  /** Who has voted (the final vote's ballots stay secret until it ends). */
  voted: boolean[];
  /** Your own ballot. */
  mine: number | null;
}

export interface SpyView {
  phase: SpyPhase;
  round: number;
  rules: SpyRules;
  next: SpyRules | null;
  /** Your seat, or null for a spectator. */
  you: number | null;
  seats: ({ id: string; name: string; bot: BotStyle | null; score: number } | null)[];
  deadline: number | null;
  /** Milliseconds the round timer had left when an accusation paused it (null: the timer is running or no round). */
  left: number | null;
  /** The places in play this round (empty before the first round). */
  set: string[];
  /** Your card: the spy sees only that they are the spy; everyone else sees the place and their role. */
  card: { spy: true } | { spy: false; location: string; role: number } | null;
  vote: SpyViewVote | null;
  tried: number[];
  /** The seat of the spy while they are caught and may still guess the place (null: nobody caught). */
  caught: number | null;
  /** Only once the round is over: who the spy was, where, everyone's role, and the points. */
  result: SpyResult | null;
}

/** The secret place, the spy and the other players' roles never leave while the round is live. */
export function viewSpy(s: SpyState, viewer: string | null): SpyView {
  const idx = viewer === null ? -1 : spySeat(s, viewer);
  const you = idx >= 0 ? idx : null;
  let card: SpyView['card'] = null;
  if (you !== null && isLive(s))
    card = you === s.spy ? { spy: true } : { spy: false, location: s.location!, role: s.roles[you] ?? 0 };
  let vote: SpyViewVote | null = null;
  if (s.vote) {
    const open = s.vote.kind === 'accuse';
    vote = {
      kind: s.vote.kind,
      by: s.vote.by,
      target: s.vote.target,
      ballots: open ? s.vote.ballots : null,
      voted: s.vote.ballots.map((b) => b !== null && b !== undefined),
      mine: you === null ? null : (s.vote.ballots[you] ?? null),
    };
  }
  return {
    phase: s.phase,
    round: s.round,
    rules: s.rules,
    next: s.next,
    you,
    seats: s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, score: x.score }),
    deadline: s.deadline,
    left: s.left,
    set: s.set,
    card,
    vote,
    tried: s.tried,
    caught: s.caught,
    result: s.phase === 'over' ? s.result : null,
  };
}

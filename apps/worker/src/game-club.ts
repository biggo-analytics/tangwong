import { applyXo, createHos, createXo, cryptoRng } from '@tangwong/games';
import type { ClubAction, ClubEvent, ClubMatch, ClubView } from '@tangwong/protocol';
import * as v from 'valibot';
import { UID_RE } from './auth';
import { checkTurn, clubDeadline, retentionDeadline, roundClock, seedClub } from './game-club-rust';
import { hosWasm } from './hos';

const uid = v.pipe(v.string(), v.regex(UID_RE));
const id = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const turn = {
  id,
  round: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2)),
  revision: v.pipe(v.number(), v.integer(), v.minValue(0)),
};

export const ClubActionSchema = v.variant('t', [
  v.strictObject({
    t: v.literal('create'),
    game: v.picklist(['xo', 'hos']),
    hours: v.picklist([24, 72]),
    invite: v.pipe(v.array(uid), v.maxLength(7)),
  }),
  v.strictObject({ t: v.literal('block'), uid, on: v.boolean() }),
  v.strictObject({ t: v.literal('accept'), id }),
  v.strictObject({ t: v.literal('decline'), id }),
  v.strictObject({
    t: v.literal('play'),
    ...turn,
    path: v.pipe(
      v.array(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(63))),
      v.minLength(1),
      v.maxLength(9),
    ),
  }),
  v.strictObject({ t: v.literal('resign'), ...turn }),
]);

export const TableAccessSchema = v.strictObject({
  private: v.boolean(),
  allow: v.pipe(v.array(uid), v.maxLength(100)),
  deny: v.pipe(v.array(uid), v.maxLength(100)),
});

export function clubView(all: ClubEvent[], blocked: string[], uid: string): ClubView {
  return { events: all.filter((e) => e.invited.includes(uid)), blocked };
}

function nextBoard(e: ClubEvent, players: [string, string], now: number, prev?: ClubMatch): ClubMatch {
  const ctx = { now, rng: cryptoRng() };
  const start = { t: 'start' as const, id: players[0] };
  const seats = players.map((id) => ({ id, name: '', wins: 0, bot: null })) as [
    { id: string; name: string; wins: number; bot: null },
    { id: string; name: string; wins: number; bot: null },
  ];
  const starter = prev?.state.starter ?? 0;
  const round = prev?.state.round ?? 0;
  const result =
    e.game === 'xo'
      ? applyXo({ ...createXo({ turnSeconds: 15, target: 1 }), seats, starter, round }, start, ctx)
      : hosWasm.apply({ ...createHos({ turnSeconds: 0, target: 1 }), seats, starter, round }, start, ctx);
  if (!result.ok) throw new Error('club_start');
  return {
    state: { ...result.state, deadline: null },
    players,
    revision: (prev?.revision ?? -1) + 1,
    due: clubDeadline(now, e.hours),
  };
}

function pair(e: ClubEvent, players: string[], now: number) {
  const round: ClubMatch[] = [];
  for (let i = 0; i < players.length; i += 2) round.push(nextBoard(e, [players[i]!, players[i + 1]!], now));
  e.rounds.push(round);
}

function advance(e: ClubEvent, now: number) {
  const round = e.rounds.at(-1)!;
  const outcome = roundClock(round, now);
  if (outcome === 'pair') {
    pair(
      e,
      round.map((m) => m.winner!),
      now,
    );
  } else if (outcome === 'champion') {
    e.champion = round[0]!.winner!;
    e.finished = now;
  }
}

/** Run on wake and before every action. A sleeping house never shortens the next player's turn. */
export function expireClub(all: ClubEvent[], now: number) {
  for (let i = all.length - 1; i >= 0; i--) {
    const e = all[i]!;
    if (e.finished !== undefined || !e.rounds.length) {
      if (now >= retentionDeadline(e)) all.splice(i, 1);
    } else {
      advance(e, now);
    }
  }
}

export function nextClubWake(all: ClubEvent[]): number | null {
  let next = Infinity;
  for (const e of all) {
    const due = e.finished !== undefined || !e.rounds.length ? retentionDeadline(e) : roundClock(e.rounds.at(-1)!);
    if (typeof due === 'number') next = Math.min(next, due);
  }
  return Number.isFinite(next) ? next : null;
}

/** Operates on the house's private, freshly decoded snapshot. Persist only on success. */
export function clubAct(
  all: ClubEvent[],
  by: string,
  action: Exclude<ClubAction, { t: 'block' }>,
  now: number,
  mayPlay: (uid: string, others: string[]) => boolean,
): string | null {
  if (action.t === 'create') {
    const invited = [by, ...action.invite];
    const boards = seedClub(all, invited);
    if (boards === -1) return 'club_size';
    if (invited.some((u) => !mayPlay(u, invited))) return 'club_unavailable';
    if (boards === -2) return 'club_full';
    all.unshift({
      id: crypto.randomUUID(),
      game: action.game,
      hours: action.hours,
      invited,
      accepted: [by],
      rounds: [],
      created: now,
    });
    // Bound storage even if people resign many times in a day.
    if (all.length > 64) all.splice(all.length - 1 - [...all].reverse().findIndex((e) => e.finished !== undefined), 1);
    return null;
  }
  const e = all.find((e) => e.id === action.id && e.invited.includes(by));
  if (!e || e.finished !== undefined) return 'club_changed';
  if (action.t === 'accept' || action.t === 'decline') {
    if (e.rounds.length) return 'club_changed';
    if (action.t === 'decline') {
      all.splice(all.indexOf(e), 1);
      return null;
    }
    if (!e.accepted.includes(by)) e.accepted.push(by);
    if (e.accepted.length === e.invited.length) pair(e, e.invited, now);
    return null;
  }
  if (!('round' in action) || action.round !== e.rounds.length - 1) return 'club_changed';
  const round = e.rounds.at(-1);
  const m = round?.find((m) => m.players.includes(by));
  if (!round || !m || m.winner) return 'club_changed';
  const decision = checkTurn(m, by, action.revision, action.t === 'resign', now);
  if (decision < 0) return 'club_changed';
  if (action.t === 'resign') {
    m.winner = m.players[decision]!;
    m.reason = 'resign';
  } else {
    const ctx = { now, rng: cryptoRng() };
    if (e.game === 'xo' && action.path.length !== 1) return 'club_move';
    const result =
      'line' in m.state
        ? applyXo(m.state, { t: 'mark', id: by, cell: action.path[0]! }, ctx)
        : hosWasm.apply(m.state, { t: 'move', id: by, path: action.path }, ctx);
    if (!result.ok) return 'club_move';
    m.state = { ...result.state, deadline: null };
    if (m.state.winner !== null) {
      m.winner = m.players[m.state.winner];
      m.reason = 'win';
    } else if (m.state.turn === null) {
      round[round.indexOf(m)] = nextBoard(e, m.players, now, m);
    } else {
      m.revision++;
      m.due = clubDeadline(now, e.hours);
    }
  }
  advance(e, now);
  return null;
}

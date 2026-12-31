import type { ClubEvent, ClubMatch } from '@tangwong/protocol';
import { scratchView, wasm } from './wasm';

/** Only anonymous counts cross the Wasm boundary. */
export function seedClub(all: ClubEvent[], invited: string[]) {
  const active = all.filter((e) => e.finished === undefined);
  const peak = Math.max(...invited.map((u) => active.filter((e) => e.invited.includes(u)).length));
  return wasm.club_seed(invited.length, new Set(invited).size, active.length, peak);
}

export function clubDeadline(at: number, hours: ClubEvent['hours']) {
  return wasm.club_deadline(at, hours);
}

export function retentionDeadline(e: ClubEvent) {
  return e.finished === undefined ? wasm.club_deadline(e.created, 0) : wasm.club_deadline(e.finished, 1);
}

export function checkTurn(m: ClubMatch, by: string, revision: number, resign: boolean, now: number) {
  return wasm.club_turn(now, m.due, m.revision, revision, m.players.indexOf(by), m.state.turn ?? -1, Number(resign));
}

// Ten bytes per board. An unresolved winner uses sentinel 2. Read back all
// seats before invoking a board reducer, which may reuse the same scratch bytes.
const ROW = 10;
export function roundClock(round: ClubMatch[], now = 0): 'champion' | 'pair' | number {
  const input = scratchView();
  for (const [i, m] of round.entries()) {
    input.setFloat64(i * ROW, m.due, true);
    input.setUint8(i * ROW + 8, m.state.turn ?? 2);
    input.setUint8(i * ROW + 9, m.winner === undefined ? 2 : m.players.indexOf(m.winner));
  }
  const next = wasm.club_round(round.length, now);
  if (next === -2) throw new Error('club_round');
  if (now > 0) {
    const output = scratchView();
    for (const [i, m] of round.entries()) {
      const seat = output.getUint8(i * ROW + 9);
      if (m.winner === undefined && (seat === 0 || seat === 1)) {
        m.winner = m.players[seat];
        m.reason = 'timeout';
      }
    }
  }
  return next === -1 ? 'pair' : next === 0 ? 'champion' : next;
}

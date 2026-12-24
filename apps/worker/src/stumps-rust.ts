import {
  type StumpsChoice,
  type StumpsCounts,
  type StumpsResolution,
  type StumpsState,
  zeroCounts,
} from '@tangwong/games';
import { bytes, wasm } from './wasm';

const reasons = ['ok', 'clash', 'stored', 'empty'] as const;

// Only fully submitted choices enter the kernel. The host retains bag order,
// clocks, random draws, and private projections for the next turn.
export function resolveStumps(s: StumpsState, choices: (StumpsChoice | null)[]): StumpsResolution | null {
  // Leave restored tables outside this fixed-size layout to the shared reducer.
  if (
    s.stumps.length !== s.players.length - 1 ||
    s.players.length > 6 ||
    s.seats.length !== 6 ||
    s.baskets.length !== 6 ||
    s.burrows.length !== 6 ||
    s.players.some((p) => !Number.isInteger(p) || p < 0 || p >= 6)
  )
    return null;
  const buf = bytes();
  const read = (at: number): StumpsCounts => [buf[at]!, buf[at + 1]!, buf[at + 2]!, buf[at + 3]!];
  const write = (at: number, x: StumpsCounts) => {
    buf[at] = x[0];
    buf[at + 1] = x[1];
    buf[at + 2] = x[2];
    buf[at + 3] = x[3];
  };
  const members = (mask: number) => s.players.filter((p) => mask & (1 << p));
  let active = 0;
  const stored: number[] = [];
  buf.fill(0, 0, 127);
  try {
    for (const p of s.players) {
      active |= 1 << p;
      const c = choices[p];
      if (c?.k === 'store') stored.push(p);
      buf[p] = !c ? 0 : c.k === 'store' ? 1 : c.k === 'stump' ? 2 + c.n : 8 + c.n;
      write(6 + 4 * p, s.baskets[p]!);
      write(30 + 4 * p, s.burrows[p]!);
    }
    for (let n = 0; n < s.stumps.length; n++) write(54 + 4 * n, s.stumps[n]!);
    const winners = wasm.game_stumps_resolve(active, Number(s.lastTurn));
    if (winners < 0) return null;
    const baskets = s.baskets.map((_, p) => read(6 + 4 * p));
    const burrows = s.burrows.map((_, p) => read(30 + 4 * p));
    const stumps = s.stumps.map((_, n) => read(54 + 4 * n));
    const stumpOutcomes = s.stumps.map((items, n) => {
      const by = members(buf[74 + n]!);
      return { by, took: by.length === 1 ? items : null };
    });
    const stealOutcomes: StumpsResolution['stealOutcomes'] = [];
    for (const target of s.players) {
      const mask = buf[79 + target]!;
      if (!mask) continue;
      const why = reasons[buf[85 + target]!]!;
      for (const thief of members(mask))
        stealOutcomes.push({ thief, target, why, got: why === 'ok' ? s.baskets[target]! : zeroCounts() });
    }
    const result: StumpsResolution = { baskets, burrows, stumps, stumpOutcomes, stealOutcomes, stored };
    if (s.lastTurn) {
      const scores = s.seats.map((_, p) => {
        const base = 91 + 6 * p;
        return active & (1 << p) ? { totals: read(base), sets: buf[base + 4]!, points: buf[base + 5]! } : null;
      });
      result.final = { scores, winners: members(winners) };
    }
    return result;
  } finally {
    buf.fill(0, 0, 127);
  }
}

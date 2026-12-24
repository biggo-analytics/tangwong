import { musicNext, musicRemove, viewVotes } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { ballots, shuffled } from '../scripts/phase2-fixtures';
import { ledgerStatus } from '../src/ledger-rust';
import { remainingTracks, voteCounts } from '../src/selection-rust';
import { bytes, wasm } from '../src/wasm';

it('matches anonymous and named views with ties, multiple picks, non-voters and closed votes', () => {
  for (const n of [0, 8, 15, 16, 20, 32, 80, 128])
    for (const m of [2, 5, 10]) {
      const vote = ballots(n, m);
      for (const named of [true, false])
        for (const uid of ['u0', 'u19', 'other']) {
          vote.named = named;
          const result = viewVotes([vote], uid, voteCounts);
          expect(result).toEqual(viewVotes([vote], uid));
          if (!named) expect(JSON.stringify(result)).not.toContain('"who":');
        }
    }
  expect(voteCounts(ballots(8, 2))).toBeUndefined();
  expect(voteCounts(ballots(32, 5))).toHaveLength(5);
  expect(
    bytes()
      .subarray(0, 64)
      .every((v) => v === 0),
  ).toBe(true);
  const unusual = ballots(32);
  unusual.ballots[12]!.picks = [11];
  expect(voteCounts(unusual)).toBeUndefined();
  expect(wasm.vote_counts(129, 10)).toBe(-1);
});

it('retains queue identity, order, repeat behavior and the exact random draw at the end of a shuffle', () => {
  for (const [n, p] of [
    [1, 0],
    [31, 19],
    [32, 14],
    [32, 15],
    [63, 31],
    [64, 30],
    [64, 31],
    [100, 63],
    [100, 99],
  ] as const) {
    const state = shuffled(n, p);
    for (const repeat of [true, false])
      for (const remove of [true, false]) {
        state.repeat = repeat;
        function run(remaining?: typeof remainingTracks) {
          const draws: number[] = [];
          const ctx = {
            now: 7,
            listening: true,
            remaining,
            rng: {
              int(bound: number) {
                draws.push(bound);
                return bound - 1;
              },
            },
          };
          const next = remove ? musicRemove(state, state.cur!, ctx) : musicNext(state, ctx);
          return { next, draws };
        }
        expect(run(remainingTracks)).toEqual(run());
      }
  }
  const threshold = shuffled(64, 32);
  expect(remainingTracks(threshold.queue.slice(0, 63), threshold.done)).toBeUndefined();
  expect(remainingTracks(threshold.queue, threshold.done.slice(1))).toBeUndefined();
  expect(remainingTracks(threshold.queue, threshold.done)).toEqual(threshold.queue.slice(32));
  const s = shuffled(100, 50);
  expect(remainingTracks(s.queue, s.done)?.[0]).toBe(s.queue[50]);
  expect(wasm.music_remaining(101, 101)).toBe(-1);
});

it('checks legs before posting, rejects unsafe amounts, and carries exact totals over page boundaries', () => {
  const leg = (amount: number) => ({ amount, account: 'guest' });
  expect(ledgerStatus([])).toBe('bad_legs');
  for (const bad of [0, -0, 0.01, NaN, Infinity, 2 ** 53, '4' as unknown as number]) {
    expect(ledgerStatus([leg(bad), leg(-bad)])).toBe('bad_legs');
    expect(ledgerStatus([...Array.from({ length: 31 }, () => leg(1)), leg(bad)])).toBe('bad_legs');
  }
  expect(ledgerStatus([{ account: '', amount: 1 }])).toBe('bad_legs');
  expect(ledgerStatus([leg(1), leg(-2)])).toBe('unbalanced');
  for (const n of [31, 32, 33, 512]) {
    const credits = Array.from({ length: n - 1 }, () => leg(1));
    expect(ledgerStatus([...credits, leg(1 - n)])).toBeUndefined();
    expect(ledgerStatus([...credits, leg(-n)])).toBe('unbalanced');
    expect(ledgerStatus([...credits, { account: '', amount: 1 - n }])).toBe('bad_legs');
  }
  const many = Array.from({ length: 8192 }, () => leg(1));
  expect(ledgerStatus(many)).toBe('unbalanced');
  expect(ledgerStatus([...many, leg(-8192)])).toBeUndefined();
  expect(ledgerStatus([...many, leg(0)])).toBe('bad_legs');
  expect(ledgerStatus([leg(Number.MAX_SAFE_INTEGER), leg(-Number.MAX_SAFE_INTEGER)])).toBeUndefined();
});

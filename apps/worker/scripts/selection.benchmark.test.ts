import { musicNext, viewVotes } from '@tangwong/protocol';
import { it } from 'vitest';
import { ACCOUNT_RE, ledgerStatus } from '../src/ledger-rust';
import { remainingTracks, voteCounts } from '../src/selection-rust';
import { compare, type Probe } from './compare';
import { ballots, shuffled } from './phase2-fixtures';

for (const [n, m] of [
  [8, 2],
  [32, 5],
  [128, 10],
] as const) {
  it(`measures the anonymous vote view for ${n} ballots`, () => {
    const list = [ballots(n, m)];
    function probe(tally?: typeof voteCounts): Probe {
      return (i) => {
        const result = viewVotes(list, i % 2 ? 'u0' : 'other', tally)[0]!;
        if (result.type !== 'choice') throw Error('expected a choice');
        return result.options[i % m]!.count + result.winners!.length;
      };
    }
    compare(`anonymous ballots ${n} x ${m}`, 3000, probe(), probe(voteCounts));
  });
}
for (const [n, p] of [
  [32, 15],
  [64, 31],
  [100, 75],
] as const) {
  it(`measures the shuffle transition at ${n} tracks`, () => {
    const state = shuffled(n, p);
    function probe(remaining?: typeof remainingTracks): Probe {
      const ctx = {
        remaining,
        now: 7,
        listening: true,
        rng: {
          int(bound: number) {
            return bound - 1;
          },
        },
      };
      return () => musicNext(state, ctx).cur ?? 0;
    }
    compare(`shuffle ${n} tracks, ${p} played`, 3500, probe(), probe(remainingTracks));
  });
}

for (const n of [2, 32, 512]) {
  it(`measures validation and balancing for ${n} legs`, () => {
    const legs = Array.from({ length: n }, (_, i) => ({ account: `member${i}`, amount: i % 2 ? 1 : -1 }));
    function reference() {
      let sum = 0;
      for (const { account, amount } of legs) {
        if (!ACCOUNT_RE.test(account) || !Number.isSafeInteger(amount) || amount === 0) return 'bad_legs';
        sum += amount;
      }
      return sum === 0 ? undefined : 'unbalanced';
    }
    compare(
      `ledger ${n} legs`,
      Math.ceil(60000 / n),
      () => Number(reference() === undefined),
      () => Number(ledgerStatus(legs) === undefined),
    );
  });
}

import { expect, it } from 'vitest';
import { reportRound } from '../src/reports-rust';
import { distinctSources, remainingMids, subscriptionOrder } from '../src/sfu';
import { compare } from './compare';
import { indexedRound, previousRound, roundDay, roundEnd, roundFixture } from './round-fixtures';
import { indexedSubscription, previousSubscription, subscriptions } from './sfu-fixtures';

for (const people of [1, 10, 50]) {
  for (const perOwner of [0, 3]) {
    it(`measures round selection for ${people} owners with ${perOwner} tasks each`, () => {
      const { updates, items } = roundFixture(people, perOwner);
      const run = (plan: typeof reportRound) => plan(updates, items, roundDay, roundEnd);
      const probe = (plan: typeof reportRound) => () => {
        const report = run(plan);
        return report.notes.reduce(
          (sum, note, i) => sum + (i + 1) * (note.latest.at + Number(note.morning) + 2 * Number(note.allClosed)),
          report.count,
        );
      };
      for (const [label, plan] of [
        ['previous', previousRound],
        ['indexed TS', indexedRound],
      ] as const) {
        expect(run(reportRound)).toEqual(run(plan));
        compare(`round ${people}x${perOwner} vs ${label}`, Math.ceil(8000 / people), probe(plan), probe(reportRound));
      }
    });
  }
}

for (const [peers, count] of [
  [9, 1],
  [9, 8],
  [9, 20],
  [20, 19],
  [50, 49],
  [50, 64],
] as const) {
  it(`measures ${count} SFU sources in a ${peers}-person roster without provider latency`, () => {
    const batch = subscriptions(peers, count);
    const compiled = ({ sources, requested, actual, mids, remove }: typeof batch) => {
      if (!distinctSources(sources)) throw Error('duplicate');
      return { ordered: subscriptionOrder(requested, actual, mids), retained: remainingMids(mids, remove) };
    };
    const probe = (plan: typeof compiled) => () => {
      const { ordered, retained } = plan(batch);
      let n = 0;
      for (let i = 0; i < ordered.length; i++) n += (i + 1) * Number(ordered[i]);
      for (let i = 0; i < retained.length; i++) n += (i + 1) * Number(retained[i]);
      return n;
    };
    for (const [label, plan] of [
      ['previous', previousSubscription],
      ['indexed TS', indexedSubscription],
    ] as const) {
      expect(compiled(batch)).toEqual(plan(batch));
      compare(
        `SFU pull/trim ${peers} peers ${count} tracks vs ${label}`,
        Math.ceil(30000 / count),
        probe(plan),
        probe(compiled),
      );
    }
  });
}

import { expect, it } from 'vitest';
import { indexedSubscription, previousSubscription, subscriptions } from '../scripts/sfu-fixtures';
import { distinctSources, remainingMids, subscriptionOrder } from '../src/sfu';
import { bytes, wasm } from '../src/wasm';

it('maps reversed, rotated and in-order results and trims in original order over 1–64 sources', () => {
  for (let n = 1; n <= 64; n++) {
    const batch = subscriptions(n <= 20 ? 9 : n <= 31 ? 20 : 50, n);
    const { sources, requested, mids, remove } = batch;
    expect(distinctSources(sources)).toBe(true);
    for (const actual of [batch.actual, requested, [...requested.slice(1), requested[0]!]]) {
      const output = { ordered: subscriptionOrder(requested, actual, mids), retained: remainingMids(mids, remove) };
      bytes().fill(255);
      expect(output).toEqual(previousSubscription({ ...batch, actual }));
      expect(output).toEqual(indexedSubscription({ ...batch, actual }));
    }
    expect(remainingMids(mids, mids)).toEqual([]);
  }
});

it('rejects ambiguous, missing and unknown SFU tracks without returning a mismatched mid', () => {
  const { sources, requested, actual, mids } = subscriptions(9, 2);
  expect(distinctSources([sources[0]!, { ...sources[0]!, rev: 123 }])).toBe(false);
  expect(distinctSources([])).toBe(false);
  expect(distinctSources(subscriptions(50, 65).sources)).toBe(false);
  expect(subscriptionOrder([requested[0]!], [{}], ['1'])).toEqual(['1']);
  for (const row of [{ sessionId: 'unknown' }, { trackName: 'screen' }]) {
    expect(() => subscriptionOrder([requested[0]!], [row], ['1'])).toThrow();
  }
  for (const reply of [
    [],
    [actual[0]!],
    [actual[0]!, actual[0]!],
    [actual[0]!, {}],
    [actual[0]!, { ...actual[1]!, trackName: 'other' }],
    [actual[0]!, { ...actual[1]!, sessionId: 'unknown' }],
    [actual[0]!, { ...actual[1]!, trackName: 'screen' }],
  ])
    expect(() => subscriptionOrder(requested, reply, mids)).toThrow();
  for (const trim of [[], ['missing'], [mids[0]!, mids[0]!], [mids[1]!, 'missing']]) {
    expect(() => remainingMids(mids, trim)).toThrow();
  }
  expect(wasm.sfu_order(65)).toBe(-1);
  expect(wasm.sfu_trim(65, 1)).toBe(-1);
});

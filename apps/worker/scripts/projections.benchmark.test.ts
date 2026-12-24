import { type PollIndex, prepareSocialViews } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { ITEM_PAGE, itemPage, pollIndex, streamItems } from '../src/projections-rust';
import { compare } from './compare';
import { availability, itemSources, recipients } from './projection-fixtures';

for (const n of [1, 10, 20, 50]) {
  for (const dense of [false, true]) {
    const label = `availability ${dense ? 'full' : 'sparse'} ${n} recipients`;
    it(`measures ${label} including audience indexing and per-user projection`, () => {
      const state = dense ? availability(6, 6, 128) : availability(2, 4, 4);
      const peers = recipients(n);
      const indexed: PollIndex = (polls) => {
        const masks = new Map(peers.map(({ p }) => [p.uid, new Uint8Array(polls.length)]));
        for (const [i, poll] of polls.entries()) {
          for (const [j, slot] of poll.slots.entries()) {
            for (const uid of slot.voters) {
              const mask = masks.get(uid);
              if (mask) mask[i] = mask[i]! | (1 << j);
            }
          }
        }
        return (uid) => masks.get(uid);
      };
      const project = (index?: PollIndex) => () => {
        const view = prepareSocialViews(state, 3, undefined, index);
        let sum = 0;
        for (const { p } of peers)
          for (const poll of view(p.uid).polls) for (const slot of poll.slots) sum += slot.count + Number(slot.voted);
        return sum;
      };
      const runs = Math.ceil((dense ? 800 : 1800) / n);
      const worker = project(pollIndex(peers));
      compare(label, runs, project(), worker);
      compare(`${label} vs TS member index`, runs, project(indexed), worker);
    });
  }
}

for (const offset of [0, 128, 1024, 4096, 100000]) {
  it(`measures one attachment page after ${offset} records including the adapter`, () => {
    const sources = itemSources(offset + ITEM_PAGE + 1, true);
    const sort = () =>
      sources
        .flat()
        .sort((a, b) => b.at - a.at || b.id - a.id)
        .slice(offset, offset + ITEM_PAGE + 1);
    const stream = () => streamItems(sources, offset, true);
    const worker = () => itemPage(sources, offset, true);
    expect(worker()).toEqual(sort());
    expect(worker()).toEqual(stream());
    const probe = (read: typeof sort) => () => read().reduce((sum, x) => sum + x.source + x.i, 0);
    const n = Math.max(4, Math.ceil(32000 / (offset + 61)));
    compare(`chat items offset ${offset}`, n, probe(sort), probe(worker));
    compare(`chat items offset ${offset} vs TS stream`, n, probe(stream), probe(worker));
  });
}

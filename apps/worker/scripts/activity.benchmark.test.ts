import {
  deskSurface,
  deskTable,
  isDeskItem,
  onDeskSurface,
  prepareVotes,
  ridersOf,
  tableSize,
  viewOffice,
} from '@tangwong/protocol';
import { it } from 'vitest';
import { officeFrames, voteIndex } from '../src/activity-rust';
import { furnitureLinks, restoreSpots } from '../src/furniture-rust';
import { activities, activityVotes, furniture } from './activity-fixtures';
import { compare } from './compare';
import { recipients } from './projection-fixtures';

for (const n of [6, 20, 50]) {
  const peers = recipients(n);
  for (const vote of activityVotes()) {
    it(`compares ${vote.type} flags for ${n} peers`, () => {
      const probe = (indexed: boolean) => () => {
        const view = prepareVotes([vote], undefined, indexed ? voteIndex(peers) : undefined);
        let sum = 0;
        for (const { p } of peers) {
          const row = view(p.uid)[0]!;
          if (row.type === 'ask') for (const q of row.questions) sum += +q.mine + Number(q.liked) + q.likes;
          if (row.type === 'signup') for (const e of row.entries) sum += +e.mine + Number(row.joined);
        }
        return sum;
      };
      compare(`${vote.type} broadcast ${n} peers`, Math.ceil(2400 / n), probe(false), probe(true));
    });
  }
  it(`compares complete office broadcasts to ${n} peers`, () => {
    const state = activities();
    const zones = peers.map((_, i) => `rm${i % 6}`);
    const probe = (worker: boolean) => () => {
      const frame = worker
        ? officeFrames(state, 98, n)
        : (zone: string) => JSON.stringify({ v: 1, t: 'office.view', view: viewOffice(state, '', 98, zone) });
      let sum = 0;
      for (const zone of zones) sum += frame(zone).length;
      return sum;
    };
    compare(`office serialization ${n} peers`, Math.ceil(360 / n), probe(false), probe(true));
  });
}

it('compares all desk links in a full snapshot including host indexes', () => {
  const rows = furniture(75);
  const reference = () => {
    const desks = new Set(rows.filter((p) => isDeskItem(p.item)).map((c) => deskTable(c, rows)));
    const loose = new Set<number>();
    let linked = 0;
    for (const t of rows) {
      if (isDeskItem(t.item)) linked += rows.filter((p) => p.desk === t.id).length;
      if (!tableSize(t.item)) continue;
      linked += ridersOf(t, rows, desks.has(t)).length;
      if (!desks.has(t)) continue;
      const surface = deskSurface(t);
      for (const p of rows) if (p.desk === undefined && onDeskSurface(p, surface)) loose.add(p.id);
    }
    return linked + loose.size;
  };
  const worker = () => {
    const links = furnitureLinks(rows);
    let sum = 0;
    for (const r of rows) {
      if (r.desk === undefined && links.chairs.has(r.id)) sum++;
      sum += links.contents.get(r.id)?.length ?? 0;
    }
    return sum;
  };
  compare('desk links (300 pieces, 75 desks)', 20, reference, worker);
});

it('compares an undo pass for 200 items', () => {
  const live = furniture(25);
  const candidates = furniture(50);
  const reference = () => {
    const spots = live.filter((p) => p.desk === undefined);
    const chosen = new Set<number>();
    for (const c of candidates) {
      if (spots.some((p) => p.item === c.item && p.x === c.x && p.y === c.y)) continue;
      spots.push(c);
      chosen.add(c.id);
    }
    return chosen.size;
  };
  compare('occupied locations for 200 restores', 90, reference, () => restoreSpots(live, candidates).size);
});

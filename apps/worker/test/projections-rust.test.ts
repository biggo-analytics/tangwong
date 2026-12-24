import { env, runInDurableObject } from 'cloudflare:test';
import { prepareSocialViews, type SpaceServerMsg, viewSocial } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { availability, itemSources, recipients } from '../scripts/projection-fixtures';
import { ITEM_PAGE, itemPage, pollIndex, streamItems } from '../src/projections-rust';
import type { SpaceDO } from '../src/space-do';
import { bytes, wasm } from '../src/wasm';
import { connect, inviteAndJoin, newHouse, signup } from './helpers';

it('indexes only live slots and keeps each member’s votes, gifts and capsules private across tabs and broadcasts', () => {
  const peers = recipients(50);
  peers[49] = peers[0]!;
  peers[48] = { p: { uid: 'visitor' } };
  const state = availability(6, 6, 128);
  const owner = { id: 30, uid: 'p1', name: 'owner', to: 'p2', at: 1, note: 'private' };
  state.gifts = [{ ...owner, item: 'coffee', read: false }];
  state.capsules = [
    { ...owner, id: 31, opens: 6, opened: true },
    { ...owner, id: 32, opens: 500, opened: false },
  ];
  const index = pollIndex(peers);
  const read = index(state.polls)!;
  expect(read('p0')![0]).toBe(1);
  expect(read('visitor')).toEqual(new Uint8Array(6));
  expect(read('p111')).toBeUndefined();
  expect(
    bytes()
      .slice(0, 6 * (1 + 6 * 129))
      .every((x) => x === 0),
  ).toBe(true);
  for (const now of [101, 205, 255]) {
    const project = prepareSocialViews(state, now, undefined, index);
    // A second broadcast may reuse the same scratch space before the first projection is read.
    index(availability(6, 6, 20).polls);
    for (const {
      p: { uid },
    } of [...peers, { p: { uid: 'p111' } }]) {
      const view = project(uid);
      expect(view).toEqual(viewSocial(state, uid, now));
      if (uid !== 'p1' && uid !== 'p2') {
        expect(view.gifts).toEqual([]);
        expect(view.capsules).toEqual([]);
      }
    }
  }
  const slot = state.polls[0]!.slots[0]!;
  slot.voters = slot.voters.filter((uid) => uid !== 'p0');
  expect(prepareSocialViews(state, 101, undefined, index)('p0').polls[0]!.slots[0]).toEqual({
    time: 200,
    count: 127,
    voted: false,
  });
});

it('avoids copying short lists, respects the crossover and falls back for oversized or legacy shapes', () => {
  const index = pollIndex(recipients(8));
  expect(index([])).toBeUndefined();
  expect(pollIndex(recipients(50))(availability(2, 4, 4).polls)).toBeUndefined();
  expect(index(availability(1, 1, 63).polls)).toBeUndefined();
  for (const n of [64, 65]) expect(index(availability(1, 1, n).polls)?.('p0')?.[0]).toBe(1);
  expect(pollIndex(recipients(5))(availability(2, 6, 128).polls)).toBeUndefined();
  expect(pollIndex(recipients(51))(availability(2, 6, 128).polls)).toBeUndefined();
  for (const state of [availability(7, 6, 128), availability(1, 7, 128), availability(1, 1, 129)]) {
    expect(index(state.polls)).toBeUndefined();
    expect(prepareSocialViews(state, 2, undefined, index)('p0')).toEqual(viewSocial(state, 'p0', 2));
  }
  expect(wasm.poll_slots(51, 6, 1)).toBe(-1);
});

it('matches stable sorting for empty, partial and multi-block sources, both directions and every page boundary', () => {
  for (const newest of [false, true]) {
    const sources = itemSources(2700, newest);
    const [files, links, direct] = sources as [
      (typeof sources)[number],
      (typeof sources)[number],
      (typeof sources)[number],
    ];
    for (const runs of [[], [files], [links, direct], [files, [], direct], sources]) {
      const sorted = runs.flat().sort((a, b) => (newest ? -1 : 1) * (a.at - b.at || a.id - b.id));
      for (const offset of [
        0,
        60,
        127,
        128,
        129,
        963,
        964,
        1023,
        1024,
        1025,
        2047,
        Math.max(0, sorted.length - 61),
        Math.max(0, sorted.length - 60),
        100000,
      ]) {
        const expected = sorted.slice(offset, offset + ITEM_PAGE + 1);
        expect(itemPage(runs, offset, newest)).toEqual(expected);
        expect(streamItems(runs, offset, newest)).toEqual(expected);
      }
    }
  }
  expect(
    bytes()
      .slice(0, 6)
      .every((n) => n === 0),
  ).toBe(true);
  expect(wasm.merge_items(1025, 0, 0, 0, 61, 1)).toBe(-1);
});

it('bounds memory for deep cursors and requests only one lookahead result', () => {
  function* run(start: number) {
    for (let i = start; i < 111000; i += 2) yield { id: i, at: i };
  }
  expect(itemPage([run(0), run(1)], 100000, false).map((x) => x.id)).toEqual(
    Array.from({ length: 61 }, (_, i) => 100000 + i),
  );
});

it('applies message visibility before the offset and derives more from a single extra record', async () => {
  const a = await signup('คนแรก');
  const b = await signup('คนถัดมา');
  const h = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, h.id);
  const stub = env.SPACE.get(env.SPACE.idFromName(h.id));
  await runInDurableObject(stub, (o: SpaceDO) => {
    const sql = (o as unknown as { sql: SqlStorage }).sql;
    const file = JSON.stringify({
      id: 'f1',
      name: 'doc',
      type: 'application/pdf',
      size: 1,
      uid: 'u',
      by: 'one',
      at: 1,
    });
    sql.exec(
      `WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<188)
      INSERT INTO chat(uid,name,text,scope,at,ch,file,fid) SELECT 'u','one',CAST(i AS TEXT),'all',i,0,?,'f1' FROM seq`,
      file,
    );
    const id = sql
      .exec<{ id: number }>(
        "INSERT INTO dm(a,b,uid,text,at) VALUES (?,? ,?,'private',0) RETURNING id",
        a.uid,
        'z',
        a.uid,
      )
      .one().id;
    sql.exec(
      "INSERT INTO links(kind,id,url,domain,label,ltype,at,ch,a,b) VALUES ('d',?,'https://example.com','example.com','private','link',0,-1,?,'z')",
      id,
      a.uid,
    );
  });
  for (const [user, more] of [
    [a, true],
    [b, false],
  ] as const) {
    const c = await connect<SpaceServerMsg>(`/api/houses/${h.id}/ws`, user.cookie);
    await c.next('welcome');
    c.send({ t: 'items', req: 1, kind: 'all', sort: 'old', offset: 128 });
    const page = await c.next('items');
    expect(page.more).toBe(more);
    expect(page.items).toHaveLength(60);
    expect(page.items[0]!.msg.text).toBe(more ? '128' : '129');
    c.send({ t: 'items', req: 2, kind: 'file', sort: 'old', offset: 128 });
    const single = await c.next('items');
    expect(single.more).toBe(false);
    expect(single.items[0]!.msg.text).toBe('129');
  }
});

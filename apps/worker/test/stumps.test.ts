import { env } from 'cloudflare:test';
import type { StumpsState, StumpsView } from '@tangwong/games';
import type { TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, clearLegacy, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<StumpsView>;
const lastView = (c: Client<M>): StumpsView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: StumpsView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

it('ตอไม้กลางป่า runs on the shared table host: choices stay secret until the round opens and a burrow is only a stage to others', async () => {
  const owner = await signup('ต้น');
  const g1 = await signup('แพรว');
  const g2 = await signup('มิ้น');
  const house = await newHouse(owner.cookie);
  await clearLegacy(house);
  await inviteAndJoin(owner.cookie, g1.cookie, house.id);
  await inviteAndJoin(owner.cookie, g2.cookie, house.id);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'stumps', name: 'วงตอไม้', rules: { seconds: 0 } },
    cookie: owner.cookie,
  });
  expect(add.status).toBe(201);
  const bad = await api(`/api/houses/${house.id}/tables/stp-1`, {
    body: { rules: { seconds: 7 } },
    cookie: owner.cookie,
  });
  expect(bad.status).toBe(400);

  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:stp-1`));
  const path = `/api/houses/${house.id}/tables/stp-1/ws`;
  const people = [owner, g1, g2];
  const ws = await Promise.all(people.map((p) => connect<M>(path, p.cookie)));
  for (const [i, c] of ws.entries()) {
    await c.next('welcome');
    c.send({ t: 'sit', seat: i });
    await viewWhere(c, (v) => v.you === i);
  }
  ws[0]!.send({ t: 'pick', k: 'store' });
  expect((await ws[0]!.next('error')).code).toBe('not_playing');
  ws[1]!.send({ t: 'start' });
  const first = await Promise.all(ws.map((c) => viewWhere(c, (v) => v.phase === 'choose')));
  expect(first.every((v) => v.stumps.length === 2 && v.bagLeft === 60 - 4)).toBe(true);

  // everyone stores except the owner: the round opens when the last has chosen
  ws[1]!.send({ t: 'pick', k: 'store' });
  const mid = await viewWhere(ws[0]!, (v) => v.chosen[1] === true);
  // the others never learn what was chosen, only that someone has
  for (const c of [ws[0]!, ws[2]!]) {
    const v = lastView(c)!;
    expect(v.chosen[1]).toBe(true);
    expect(v.choice).toBeNull();
  }
  expect(mid.round).toBe(first[0]!.round);
  ws[0]!.send({ t: 'pick', k: 'stump', n: 0 });
  ws[2]!.send({ t: 'pick', k: 'stump', n: 1 });
  const opened = await Promise.all(ws.map((c) => viewWhere(c, (v) => v.turn === 2)));
  const state = (await stub().debugState()) as StumpsState;
  // what the table keeps: 60 fruit in all, and the burrow of seat 1 holds its start-of-round basket (empty at the start)
  expect(opened[0]!.last?.stored).toEqual([1]);
  expect(opened[0]!.rest).toEqual([false, true, false, false, false, false]);

  // the secrets: the bag order and every burrow's per-kind counts stay out of the other clients' messages
  const burrowRaw = JSON.stringify(state.burrows[1]);
  for (const [i, c] of ws.entries()) {
    const raw = JSON.stringify(c.msgs);
    expect(raw).not.toContain('"bag"');
    expect(raw).not.toContain('"burrows":[[');
    expect(opened[i]!.burrows).toBeNull();
    if (i !== 1) expect(opened[i]!.mine).toEqual(state.burrows[i]);
  }
  expect(opened[1]!.mine).toEqual(JSON.parse(burrowRaw));
  expect(opened[0]!.stages).toHaveLength(6);
});

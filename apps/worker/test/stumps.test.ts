import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { CLAIM_AFTER_MS, type StumpsState, type StumpsView } from '@tangwong/games';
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

async function seatedTable() {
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
  return { ws, stub, g2 };
}

it('ตอไม้กลางป่า runs on the shared table host: choices stay secret until the round opens and a burrow is only a stage to others', async () => {
  const { ws, stub } = await seatedTable();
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

it('stumps: only a verified five-minute absence can restart the clock on an untimed table', async () => {
  const { ws, stub, g2 } = await seatedTable();
  const a = ws[0]!;
  a.send({ t: 'start' });
  await viewWhere(a, (v) => v.phase === 'choose');
  a.send({ t: 'pick', k: 'stump', n: 0 });
  ws[1]!.send({ t: 'pick', k: 'stump', n: 1 });
  await viewWhere(a, (v) => !!v.chosen[0] && !!v.chosen[1]);
  a.send({ t: 'resign', id: g2.uid });
  expect((await a.next('error')).code).toBe('bad_message');
  ws[2]!.ws.close();
  await waitFor(() =>
    runInDurableObject(stub(), (_o, state) => {
      const row = state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'away'").toArray()[0];
      return row && JSON.parse(row.v)[g2.uid];
    }),
  );
  a.send({ t: 'claimWin' });
  expect((await a.next('error')).code).toBe('not_away');
  await runInDurableObject(stub(), (_o, state) => {
    state.storage.sql.exec(
      "UPDATE kv SET v = ? WHERE k = 'away'",
      JSON.stringify({ [g2.uid]: Date.now() - CLAIM_AFTER_MS - 1 }),
    );
  });
  a.send({ t: 'claimWin' });
  const timed = await viewWhere(a, (v) => v.deadline !== null);
  expect(timed).toMatchObject({ turn: 1, rules: { seconds: 15 }, next: { seconds: 0 }, choice: { k: 'stump', n: 0 } });
  expect(await runInDurableObject(stub(), (_o, state) => state.storage.getAlarm())).toBe(timed.deadline);
  a.send({ t: 'claimWin' });
  expect((await a.next('error')).code).toBe('cannot_claim');
  a.ws.close();
  ws[1]!.ws.close();
});

it('stumps: the bots all choose on one alarm, and picks made meanwhile do not push that alarm back', async () => {
  const { ws, stub } = await seatedTable();
  const a = ws[0]!;
  for (const seat of [3, 4, 5]) a.send({ t: 'addBot', seat, style: 'easy' });
  await viewWhere(a, (v) => !!v.seats[5]);
  a.send({ t: 'start' });
  await viewWhere(a, (v) => v.phase === 'choose');
  const alarm = () => runInDurableObject(stub(), (_o, state) => state.storage.getAlarm());
  const due = await alarm();
  expect(due).not.toBeNull();
  await new Promise((done) => setTimeout(done, 100));
  a.send({ t: 'pick', k: 'stump', n: 0 });
  await viewWhere(a, (v) => v.choice !== null);
  // the alarm may already have fired by itself; if it is still waiting, it waits for the same moment
  if (!lastView(a)!.chosen[3]) {
    expect(await alarm()).toBe(due);
    await runDurableObjectAlarm(stub());
  }
  const view = await viewWhere(a, (v) => v.chosen[3] === true);
  expect(view.chosen.slice(3)).toEqual([true, true, true]);
  expect(view.turn).toBe(1);
  // one update carried all three bots
  const updates = a.msgs.flatMap((m) => (m.t === 'state' && m.view.phase === 'choose' ? [m.view] : []));
  expect(updates.map((v) => v.chosen.slice(3).filter(Boolean).length).filter((n) => n > 0 && n < 3)).toEqual([]);
  for (const c of ws) c.ws.close();
});

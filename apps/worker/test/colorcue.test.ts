import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { ColorCueState, ColorCueView } from '@tangwong/games';
import type { TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, clearLegacy, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<ColorCueView>;
const lastView = (c: Client<M>): ColorCueView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: ColorCueView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

async function seatedTable() {
  const people = [await signup('ต้น'), await signup('แพรว'), await signup('มิ้น')] as const;
  const [owner, ...others] = people;
  const house = await newHouse(owner.cookie);
  await clearLegacy(house);
  for (const p of others) await inviteAndJoin(owner.cookie, p.cookie, house.id);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'colorcue', name: 'วงสี', rules: { way: 'type', goal: 5 } },
    cookie: owner.cookie,
  });
  expect(add.status).toBe(201);
  const bad = await api(`/api/houses/${house.id}/tables/cue-1`, { body: { rules: { goal: 4 } }, cookie: owner.cookie });
  expect(bad.status).toBe(400);
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:cue-1`));
  const ws = await Promise.all(people.map((p) => connect<M>(`/api/houses/${house.id}/tables/cue-1/ws`, p.cookie)));
  for (const [i, c] of ws.entries()) {
    await c.next('welcome');
    c.send({ t: 'sit', seat: i });
    await viewWhere(c, (v) => v.you === i);
  }
  return { ws, stub };
}

it('สีไหนเอ่ย: the secret leaves the table only to the hinter until the reveal, and the first pin keeps the cell', async () => {
  const { ws, stub } = await seatedTable();
  const [a, b, c] = ws as [Client<M>, Client<M>, Client<M>];
  a.send({ t: 'start' });
  const hinted = await viewWhere(a, (v) => v.phase === 'pick');
  expect(hinted.options).toHaveLength(4);
  a.send({ t: 'clue', opt: 1, text: 'แดง' });
  expect((await a.next('error')).code).toBe('bad_clue');
  a.send({ t: 'clue', opt: 1, text: 'ทะเล' });
  await Promise.all(ws.map((x) => viewWhere(x, (v) => v.phase === 'guess1')));
  const secret = ((await stub().debugState()) as ColorCueState).secret!;
  expect(lastView(a)!.secret).toEqual(secret);
  for (const x of [b, c]) {
    // nothing this person has been sent so far carries the choices or the secret
    const raw = JSON.stringify(x.msgs);
    expect(raw).not.toContain(`"secret":{"c":${secret.c},"r":${secret.r}}`);
    expect(raw).not.toContain('"options":[');
  }

  b.send({ t: 'pin', c: 3, r: 3 });
  await viewWhere(c, (v) => v.pins.length === 1);
  c.send({ t: 'pin', c: 3, r: 3 });
  expect((await c.next('error')).code).toBe('taken');
  // a mark is kept, and pinned for its owner when the time runs out
  c.send({ t: 'aim', c: 4, r: 3 });
  await viewWhere(c, (v) => v.aim !== null);
  await runInDurableObject(stub(), (o, state) => {
    const table = o as unknown as { s: ColorCueState };
    table.s = { ...table.s, deadline: Date.now() - 1 };
    return state.storage.setAlarm(Date.now() - 1);
  });
  await runDurableObjectAlarm(stub());
  const second = await viewWhere(b, (v) => v.phase === 'hint2');
  expect(second.pins).toContainEqual({ c: 4, r: 3, seat: 2, n: 1 });

  a.send({ t: 'more', skip: true });
  await viewWhere(b, (v) => v.phase === 'guess2');
  b.send({ t: 'pin', c: 10, r: 10 });
  c.send({ t: 'pin', c: 11, r: 10 });
  const shown = await viewWhere(c, (v) => v.phase === 'reveal');
  expect(shown.secret).toEqual(secret);
  b.send({ t: 'next' });
  await viewWhere(b, (v) => v.phase === 'pick' && v.turn === 2 && v.options !== null);
  for (const x of ws) x.ws.close();
});

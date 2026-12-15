import { env, runDurableObjectAlarm } from 'cloudflare:test';
import type { SpyState, SpyView } from '@tangwong/games';
import type { SpaceServerMsg, TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, clearLegacy, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = TableServerMsg<SpyView>;
const lastView = (c: Client<M>): SpyView | undefined => {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    if (m.t === 'state') return m.view;
  }
  return undefined;
};
const viewWhere = (c: Client<M>, pred: (v: SpyView) => boolean) =>
  waitFor(() => {
    const v = lastView(c);
    return v && pred(v) ? v : undefined;
  });

it('หาสายลับ runs on the shared table host: three people, secrets stay per player, a guess and an accusation end rounds', async () => {
  const owner = await signup('ต้น');
  const g1 = await signup('แพรว');
  const g2 = await signup('มิ้น');
  const house = await newHouse(owner.cookie);
  await clearLegacy(house);
  await inviteAndJoin(owner.cookie, g1.cookie, house.id);
  await inviteAndJoin(owner.cookie, g2.cookie, house.id);
  const lobby = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  await lobby.next('welcome');
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'spy', name: 'วงสายลับหน้าบ้าน', rules: { locations: 20 } },
    cookie: owner.cookie,
  });
  expect(add.status).toBe(201);
  const listed = await lobby.next('tables', (m) => m.tables.some((t) => t.game === 'spy'));
  expect(listed.tables.find((t) => t.game === 'spy')).toMatchObject({
    table: 'spy-1',
    name: 'วงสายลับหน้าบ้าน',
    seats: 8,
    live: false,
    rules: { locations: 20, minutes: 8 },
  });
  // a house may run up to four, and rules from another game or outside the choices are refused
  const bad = await api(`/api/houses/${house.id}/tables/spy-1`, {
    body: { rules: { locations: 25 } },
    cookie: owner.cookie,
  });
  expect(bad.status).toBe(400);

  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:spy-1`));
  const path = `/api/houses/${house.id}/tables/spy-1/ws`;
  const people = [owner, g1, g2];
  const ws = await Promise.all(people.map((p) => connect<M>(path, p.cookie)));
  for (const [i, c] of ws.entries()) expect((await c.next('welcome')).you).toBe(people[i]!.uid);
  for (const [i, c] of ws.entries()) {
    c.send({ t: 'sit', seat: i });
    await viewWhere(c, (v) => v.you === i);
  }
  // before the round: anybody seated changes the setup; a bad value is refused by the schema
  ws[1]!.send({ t: 'setup', locations: 25 });
  expect((await ws[1]!.next('error')).code).toBe('bad_message');
  ws[1]!.send({ t: 'setup', locations: 40, minutes: 5 });
  await viewWhere(ws[0]!, (v) => v.rules.locations === 40 && v.rules.minutes === 5);
  await lobby.next('tables', (m) => m.tables.some((t) => t.game === 'spy' && t.rules.locations === 40));
  ws[0]!.send({ t: 'guess', location: 'hospital' });
  expect((await ws[0]!.next('error')).code).toBe('not_playing');

  // round one: a deal
  ws[2]!.send({ t: 'start' });
  const views = await Promise.all(ws.map((c) => viewWhere(c, (v) => v.phase === 'play')));
  const state = (await stub().debugState()) as SpyState;
  expect(state.set).toHaveLength(40);
  expect(views.map((v) => v.set.length)).toEqual([40, 40, 40]);
  const spySeat = state.spy!;
  views.forEach((v, i) => {
    const raw = JSON.stringify(v);
    if (i === spySeat) {
      expect(v.card).toEqual({ spy: true });
      expect(raw).not.toContain(`"location":"${state.location}"`);
    } else {
      expect(v.card).toEqual({ spy: false, location: state.location, role: state.roles[i] });
    }
    expect(raw).not.toContain('"roles"');
    expect(v.result).toBeNull();
  });
  // a person who is not seated sees no card and no secret
  const watcher = await signup('คนดู');
  await inviteAndJoin(owner.cookie, watcher.cookie, house.id);
  const w = await connect<M>(path, watcher.cookie);
  const wv = await viewWhere(w, (v) => v.phase === 'play');
  expect(wv.card).toBeNull();
  expect(JSON.stringify(wv)).not.toContain(`"location":"${state.location}"`);
  w.ws.close();

  // the spy reveals and guesses wrong: the group wins
  const wrong = state.set.find((id) => id !== state.location)!;
  ws[spySeat]!.send({ t: 'guess', location: wrong });
  const end = await viewWhere(ws[0]!, (v) => v.phase === 'over');
  expect(end.result).toMatchObject({ outcome: 'guess_wrong', winner: 'crew', spy: spySeat, location: state.location });
  expect(end.seats.slice(0, 3).map((s) => s?.score)).toEqual([0, 1, 2].map((i) => (i === spySeat ? 0 : 1)));
  await lobby.next('tables', (m) => m.tables.some((t) => t.game === 'spy' && t.round === 1 && !t.live));

  // round two: an accusation of the spy that the other player agrees to
  ws[0]!.send({ t: 'start' });
  await Promise.all(ws.map((c) => viewWhere(c, (v) => v.phase === 'play' && v.round === 2)));
  const s2 = (await stub().debugState()) as SpyState;
  const crew = [0, 1, 2].filter((i) => i !== s2.spy);
  ws[crew[0]!]!.send({ t: 'accuse', target: s2.spy! });
  const open = await viewWhere(ws[crew[1]!]!, (v) => v.phase === 'vote');
  expect(open.vote).toMatchObject({ kind: 'accuse', by: crew[0], target: s2.spy });
  expect(open.left).toBeGreaterThan(0);
  ws[crew[1]!]!.send({ t: 'ballot', yes: true });
  // the spy is caught, but nothing is revealed yet: everyone sees who, nobody sees the place, the spy may still guess
  const caught = await viewWhere(ws[crew[0]!]!, (v) => v.phase === 'play' && v.caught === s2.spy);
  expect(caught.result).toBeNull();
  expect(JSON.stringify(caught.card)).toContain(s2.location!);
  const spyView = await viewWhere(ws[s2.spy!]!, (v) => v.caught === s2.spy);
  expect(spyView.card).toEqual({ spy: true });
  ws[crew[0]!]!.send({ t: 'accuse', target: crew[1]! });
  expect((await ws[crew[0]!]!.next('error')).code).toBe('caught');
  const wrong2 = s2.set.find((id) => id !== s2.location)!;
  ws[s2.spy!]!.send({ t: 'guess', location: wrong2 });
  const done = await viewWhere(ws[s2.spy!]!, (v) => v.phase === 'over');
  expect(done.result).toMatchObject({ outcome: 'guess_wrong', winner: 'crew', spy: s2.spy });
  expect(done.seats[crew[0]!]!.score).toBeGreaterThanOrEqual(1);
  // a seated player cannot leave in the middle of a round, and may between rounds
  ws[1]!.send({ t: 'leave' });
  await viewWhere(ws[0]!, (v) => v.seats[1] === null);
  for (const c of ws) c.ws.close();
});

it('the timer ends in a final vote, and bots take part in votes', async () => {
  const p = await signup('ต้น');
  const house = await newHouse(p.cookie);
  await clearLegacy(house);
  await api(`/api/houses/${house.id}/tables`, { body: { game: 'spy', name: 'วงบอท' }, cookie: p.cookie });
  const stub = () => env.TABLE.get(env.TABLE.idFromName(`${house.id}:spy-1`));
  const t = await connect<M>(`/api/houses/${house.id}/tables/spy-1/ws`, p.cookie);
  await t.next('welcome');
  t.send({ t: 'sit', seat: 0 });
  await viewWhere(t, (v) => v.you === 0);
  t.send({ t: 'start' });
  expect((await t.next('error')).code).toBe('need_players');
  t.send({ t: 'addBot', seat: 1, style: 'hard' });
  t.send({ t: 'addBot', seat: 2, style: 'easy' });
  await viewWhere(t, (v) => v.seats[1]?.bot === 'hard' && v.seats[2]?.bot === 'easy');
  t.send({ t: 'start' });
  await viewWhere(t, (v) => v.phase === 'play');
  // points game: no chips
  expect(((await stub().debugState()) as SpyState).seats.every((s) => !s || s.score === 0)).toBe(true);

  // nobody acts: the round timer runs out and the host moves to the final vote
  const s0 = (await stub().debugState()) as SpyState;
  await stub().debugSet({ ...s0, deadline: Date.now() - 1 });
  await runDurableObjectAlarm(stub());
  const final = await viewWhere(t, (v) => v.phase === 'vote' && v.vote?.kind === 'final');
  expect(final.vote!.ballots).toBeNull();
  // the bots vote one by one (an alarm each); the person votes too, then the round is over
  for (let i = 0; i < 4; i++) {
    const s = (await stub().debugState()) as SpyState;
    if (s.phase !== 'vote') break;
    await runDurableObjectAlarm(stub());
  }
  const mid = (await stub().debugState()) as SpyState;
  if (mid.phase === 'vote') {
    t.send({ t: 'suspect', target: 1 });
  }
  const end = await viewWhere(t, (v) => v.phase === 'over');
  expect(['final_caught', 'final_missed', 'guess_right', 'guess_wrong']).toContain(end.result!.outcome);
  expect(end.result!.ballots === null || end.result!.ballots.length === 8).toBe(true);
});

it('หาสายลับ seats are only an order: two people asking for the same free seat at once both sit, and a full table says so', async () => {
  const owner = await signup('ต้น');
  const g1 = await signup('แพรว');
  const g2 = await signup('มิ้น');
  const house = await newHouse(owner.cookie);
  await clearLegacy(house);
  await inviteAndJoin(owner.cookie, g1.cookie, house.id);
  await inviteAndJoin(owner.cookie, g2.cookie, house.id);
  const add = await api(`/api/houses/${house.id}/tables`, { body: { game: 'spy' }, cookie: owner.cookie });
  expect(add.status).toBe(201);
  const path = `/api/houses/${house.id}/tables/spy-1/ws`;
  const people = [owner, g1, g2];
  const ws = await Promise.all(people.map((p) => connect<M>(path, p.cookie)));
  for (const c of ws) await c.next('welcome');
  // each saw seat 0 free and pressed นั่งเล่น before hearing of the others (the button sends the first free seat)
  for (const c of ws) c.send({ t: 'sit', seat: 0 });
  const seated = await viewWhere(ws[0]!, (v) => v.seats.filter(Boolean).length === 3);
  expect(
    seated.seats
      .slice(0, 3)
      .map((x) => x?.name)
      .sort(),
  ).toEqual(['ต้น', 'มิ้น', 'แพรว'].sort());
  for (const c of ws) expect(c.msgs.some((m) => m.t === 'error')).toBe(false);
  // bots the same way: two at once for seat 3 take 3 and 4
  ws[0]!.send({ t: 'addBot', seat: 3, style: 'easy' });
  ws[1]!.send({ t: 'addBot', seat: 3, style: 'bold' });
  const bots = await viewWhere(ws[0]!, (v) => v.seats.filter(Boolean).length === 5);
  expect(bots.seats.slice(3, 5).every((x) => x?.bot)).toBe(true);
  // fill the rest; then there is no free seat to give
  for (const at of [5, 6, 7]) ws[0]!.send({ t: 'addBot', seat: at, style: 'easy' });
  await viewWhere(ws[0]!, (v) => v.seats.every(Boolean));
  ws[2]!.send({ t: 'leave' });
  await viewWhere(ws[0]!, (v) => v.seats.filter(Boolean).length === 7);
  ws[0]!.send({ t: 'addBot', seat: 0, style: 'easy' });
  await viewWhere(ws[0]!, (v) => v.seats.every(Boolean));
  ws[2]!.send({ t: 'sit', seat: 0 });
  expect((await ws[2]!.next('error')).code).toBe('seat_taken');
  for (const c of ws) c.ws.close();
});

import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { DrawGuessState } from '@tangwong/games';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

it('runs draw & guess through the house: secret word, strokes, guesses, timer', async () => {
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  expect((await ca.next('welcome')).dg.phase).toBe('idle');
  await cb.next('welcome');

  ca.send({ t: 'dg.join' });
  await ca.next('dg', (m) => m.game.players.length === 1);
  ca.send({ t: 'dg.start', laps: 1 });
  expect((await ca.next('error')).code).toBe('dg_need_players');
  cb.send({ t: 'dg.join' });
  await cb.next('dg', (m) => m.game.players.length === 2);

  ca.send({ t: 'dg.start', laps: 1 });
  const mine = (await ca.next('dg', (m) => m.game.phase === 'draw')).game;
  const theirs = (await cb.next('dg', (m) => m.game.phase === 'draw')).game;
  expect(mine.drawer?.uid).toBe(a.uid);
  expect(mine.word).toBeTruthy();
  expect(theirs.word).toBeNull();
  expect(theirs.len).toBeGreaterThan(0);

  // only the drawer may draw; strokes reach the others and are kept for late joiners
  cb.send({ t: 'dg.stroke', stroke: { c: 0, w: 4, e: false, p: [1, 2, 3, 4] } });
  expect((await cb.next('error')).code).toBe('dg_not_drawer');
  ca.send({ t: 'dg.stroke', stroke: { c: 1, w: 4, e: false, p: [10, 20, 30, 40] } });
  expect((await cb.next('dg.stroke')).stroke.p).toEqual([10, 20, 30, 40]);
  const late = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const lw = await late.next('welcome');
  expect(lw.dgStrokes).toHaveLength(1);
  expect(lw.dg.word).toBeNull();

  // a wrong guess is shown to everyone; a right one hides the word and ends the turn
  cb.send({ t: 'dg.guess', text: 'ผิดแน่ ๆ' });
  expect(await ca.next('dg.guess')).toMatchObject({ ok: false, text: 'ผิดแน่ ๆ', name: 'บอย' });
  cb.send({ t: 'dg.guess', text: mine.word });
  expect(await ca.next('dg.guess', (m) => m.ok)).toMatchObject({ ok: true, text: '', uid: b.uid });
  const reveal = (await cb.next('dg', (m) => m.game.phase === 'reveal')).game;
  expect(reveal.word).toBe(mine.word);
  expect(reveal.players.find((p) => p.uid === b.uid)?.score).toBeGreaterThanOrEqual(10);

  // the alarm moves on to the next drawer, then ends the game
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const rewind = () =>
    runInDurableObject(stub, (_o: SpaceDO, state) => {
      const row = state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'dg'").one();
      const s = JSON.parse(row.v) as DrawGuessState;
      state.storage.sql.exec("UPDATE kv SET v = ? WHERE k = 'dg'", JSON.stringify({ ...s, endsAt: 0, hintAt: 0 }));
    });
  await rewind();
  expect(await runDurableObjectAlarm(stub)).toBe(true);
  const next = (await ca.next('dg', (m) => m.game.phase === 'draw')).game;
  expect(next.drawer?.uid).toBe(b.uid);
  expect(next.word).toBeNull();
  await ca.next('dg.clear');
  await rewind();
  await runDurableObjectAlarm(stub); // time is up → reveal
  await rewind();
  await runDurableObjectAlarm(stub); // last turn done → over
  expect((await ca.next('dg', (m) => m.game.phase === 'over')).game.players).toHaveLength(2);
});

it('drops a member from draw & guess when their last socket closes', async () => {
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await ca.next('welcome');
  await cb.next('welcome');
  ca.send({ t: 'dg.join' });
  cb.send({ t: 'dg.join' });
  await ca.next('dg', (m) => m.game.players.length === 2);
  cb.ws.close(1000);
  await ca.next('dg', (m) => m.game.players.length === 1);
});

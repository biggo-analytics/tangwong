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

it('tells the tabs with the board open who else watches, never those who play, and drops them on close', async () => {
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const c = await signup('ใบเตย');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const cc = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
  await ca.next('welcome');
  await cb.next('welcome');
  await cc.next('welcome');

  // a tab that closes the board gets no list; the one that opens it gets the current one at once
  ca.send({ t: 'dg.look', on: true });
  expect((await ca.next('dg.watch')).watchers).toEqual([{ uid: a.uid, name: 'แพรว' }]);
  cb.send({ t: 'dg.look', on: true });
  const both = await ca.next('dg.watch', (m) => m.watchers.length === 2);
  expect(both.watchers.map((w) => w.uid).sort()).toEqual([a.uid, b.uid].sort());
  // someone who has not opened the board hears nothing and is not listed
  expect(cc.msgs.some((m) => m.t === 'dg.watch')).toBe(false);

  // joining the game makes them a player, not a watcher
  cb.send({ t: 'dg.join' });
  await ca.next('dg.watch', (m) => m.watchers.length === 1 && m.watchers[0]?.uid === a.uid);

  // closing the board, or the socket, takes them off the list
  cb.send({ t: 'dg.leave' });
  await ca.next('dg.watch', (m) => m.watchers.length === 2);
  cb.send({ t: 'dg.look', on: false });
  await ca.next('dg.watch', (m) => m.watchers.length === 1);
  cc.send({ t: 'dg.look', on: true });
  await ca.next('dg.watch', (m) => m.watchers.length === 2);
  cc.ws.close(1000);
  await ca.next('dg.watch', (m) => m.watchers.length === 1);
});

it('starts a game with the categories and level the host chose, and tells everyone what they were', async () => {
  const { dgPool } = await import('@tangwong/games');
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
  await cb.next('dg', (m) => m.game.players.length === 2);
  ca.send({ t: 'dg.start', laps: 1, cats: ['body', 'nonsense'], level: 'easy' });
  const mine = (await ca.next('dg', (m) => m.game.phase === 'draw')).game;
  expect(mine.cats).toEqual(['body']);
  expect(mine.level).toBe('easy');
  expect(dgPool(['body'], 'easy')).toContain(mine.word);
  const theirs = (await cb.next('dg', (m) => m.game.phase === 'draw')).game;
  expect(theirs.cats).toEqual(['body']);
  expect(theirs.word).toBeNull();
  // a level that does not exist is refused by the schema
  ca.send({ t: 'dg.stop' });
  ca.send({ t: 'dg.start', laps: 1, level: 'impossible' } as never);
  expect((await ca.next('error')).code).toBeTruthy();
});

it('tells only the guesser that a guess is one letter off, and runs a lightning round', async () => {
  const { graphemes, DG_LIGHTNING_MS } = await import('@tangwong/games');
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
  await cb.next('dg', (m) => m.game.players.length === 2);
  const before = Date.now();
  ca.send({ t: 'dg.start', laps: 1, cats: ['animals'], level: 'hard', lightning: true });
  const mine = (await ca.next('dg', (m) => m.game.phase === 'draw')).game;
  expect(mine.lightning).toBe(true);
  expect(mine.endsAt - before).toBeLessThanOrEqual(DG_LIGHTNING_MS + 5_000);
  expect(mine.endsAt - before).toBeGreaterThan(DG_LIGHTNING_MS - 5_000);
  await cb.next('dg', (m) => m.game.phase === 'draw');

  const near = graphemes(mine.word!).slice(0, -1).join('');
  cb.send({ t: 'dg.guess', text: near });
  expect((await cb.next('dg.close')).text).toBe(near);
  // the drawer's next line is the later wrong guess, not the close one
  cb.send({ t: 'dg.guess', text: 'ผิดแน่นอนเลย' });
  expect((await ca.next('dg.guess')).text).toBe('ผิดแน่นอนเลย');
});

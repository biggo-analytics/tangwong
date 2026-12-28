import { env, runInDurableObject } from 'cloudflare:test';
import { DEFAULT_LOOK, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, grant, inviteAndJoin, newHouse, signup } from './helpers';

async function pair() {
  const a = await signup('เจ้าบ้าน');
  const b = await signup('เพื่อน');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const open = (cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
  const ca = await open(a.cookie);
  const cb = await open(b.cookie);
  await ca.next('welcome');
  expect((await cb.next('welcome')).life?.weather).toBe('clear');
  return { id, a, b, ca, cb, open };
}

it('checks roles for shared weather and festival, while everyone can celebrate and garden', async () => {
  const { id, a, b, ca, cb, open } = await pair();
  const rain = { t: 'life', action: { kind: 'weather', weather: 'rain' } };
  cb.send(rain);
  expect((await cb.next('activity.error')).message).toContain('สิทธิ์แต่งบ้าน');
  cb.send({ t: 'life', action: { kind: 'festival', festival: 'newyear', staff: true } });
  expect((await cb.next('error')).code).toBe('bad_message');
  ca.send({ t: 'life', action: { kind: 'festival', festival: 'songkran' } });
  expect((await cb.next('life.view')).view.festival).toBe('songkran');
  cb.send({ t: 'life', action: { kind: 'celebrate', festival: 'songkran' } });
  expect((await ca.next('life.view', (m) => m.view.party.count === 1)).view.weather).toBe('clear');
  await grant(a.cookie, id, b.uid, ['decor']);
  cb.send(rain);
  expect((await ca.next('life.view', (m) => m.view.weather === 'rain')).view.weather).toBe('rain');
  ca.send({ t: 'life', action: { kind: 'plant', crop: 'tomato', plot: 2 } });
  await cb.next('life.view', (m) => m.view.plots[2]?.crop === 'tomato');
  cb.send({ t: 'life', action: { kind: 'water', plot: 2 } });
  await ca.next('life.view', (m) => m.view.plots[2]?.drops === 1);
  const late = await (await open(a.cookie)).next('welcome');
  expect(late.life?.plots[2]).toMatchObject({ crop: 'tomato', drops: 1 });
  expect(late.life?.weather).toBe('rain');
});

it('shares the best arcade round with everyone and a late joiner, and refuses a score out of range', async () => {
  const { a, b, ca, cb, open } = await pair();
  cb.send({ t: 'life', action: { kind: 'arcade', score: 9999 } });
  expect((await cb.next('error')).code).toBe('bad_message');
  cb.send({ t: 'life', action: { kind: 'arcade', score: 12 } });
  expect((await ca.next('life.view', (m) => m.view.arcade?.score === 12)).view.arcade?.uid).toBe(b.uid);
  // a worse round changes nothing; a better one takes the record
  ca.send({ t: 'life', action: { kind: 'arcade', score: 7 } });
  ca.send({ t: 'life', action: { kind: 'arcade', score: 30 } });
  expect((await cb.next('life.view', (m) => m.view.arcade?.score === 30)).view.arcade?.uid).toBe(a.uid);
  expect((await (await open(b.cookie)).next('welcome')).life?.arcade?.score).toBe(30);
});

it.each(['forget-me', 'leave', 'kick'])(
  'keeps outfits private and erases the walker and saved outfits on %s',
  async (action) => {
    const { id, a, b, ca, cb, open } = await pair();
    cb.send({ t: 'life', action: { kind: 'outfit', slot: 'work', look: DEFAULT_LOOK } });
    expect((await cb.next('life.view')).view.outfits.work).toEqual(DEFAULT_LOOK);
    const publicView = (await ca.next('life.view')).view;
    expect(publicView).not.toHaveProperty('closets');
    expect(publicView.outfits).toEqual({});
    cb.send({ t: 'life', action: { kind: 'follow', on: true } });
    expect((await ca.next('life.view')).view.dog.walk?.uid).toBe(b.uid);
    const late = await (await open(b.cookie)).next('welcome');
    expect(late.life?.outfits.work).toEqual(DEFAULT_LOOK);
    const path = action === 'kick' ? `members/${b.uid}/kick` : action;
    expect(
      (await api(`/api/houses/${id}/${path}`, { cookie: action === 'kick' ? a.cookie : b.cookie, body: {} })).status,
    ).toBe(200);
    expect((await ca.next('life.view')).view.dog.walk).toBeNull();
    const stub = env.SPACE.get(env.SPACE.idFromName(id));
    await runInDurableObject(stub, (_, state) => {
      const { v } = state.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k='activities:life'").one();
      expect(v).not.toContain(b.uid);
      expect(JSON.parse(v).closets).toEqual({});
    });
  },
);

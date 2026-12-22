import type { Decor, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

it('a piece can be placed or set in front of or behind its neighbours, and a piece without a layer is unchanged', async () => {
  const owner = await signup('เจ้าของ');
  const guest = await signup('แขก');
  const house = await newHouse(owner.cookie, 'บ้านลำดับซ้อน');
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  const a = await connect<M>(`/api/houses/${house.id}/ws`, owner.cookie);
  await a.next('welcome');
  const g = await connect<M>(`/api/houses/${house.id}/ws`, guest.cookie);
  await g.next('welcome');

  // placed with a layer
  a.send({ t: 'decor.add', item: 'amp', x: 200, y: 120, layer: 'front' });
  const front = (await a.next('decor', (m) => m.decor.item === 'amp')).decor;
  expect(front.layer).toBe('front');
  // placed without: no field at all (an old client's piece looks like it always did)
  a.send({ t: 'decor.add', item: 'amp', x: 232, y: 120 });
  const plain = (await a.next('decor', (m) => m.decor.x === 232)).decor;
  expect('layer' in plain).toBe(false);

  // set to behind, then back to the base-line order
  const set = async (layer: 'front' | 'back' | 'auto'): Promise<Decor> => {
    a.send({ t: 'decor.set', id: plain.id, layer });
    return (await a.next('decor', (m) => m.decor.id === plain.id)).decor;
  };
  expect((await set('back')).layer).toBe('back');
  expect((await set('front')).layer).toBe('front');
  expect('layer' in (await set('auto'))).toBe(false);

  // turning a layered piece keeps its layer
  a.send({ t: 'decor.set', id: front.id, flip: true });
  const flipped = (await a.next('decor', (m) => m.decor.id === front.id)).decor;
  expect(flipped.layer).toBe('front');
  expect(flipped.flip).toBe(true);

  // a plain member may not change the order of the room's furniture
  g.send({ t: 'decor.set', id: front.id, layer: 'back' });
  await g.next('error', (m) => m.code === 'not_allowed');
  // and the stored layer shows to a person who joins later
  const late = await connect<M>(`/api/houses/${house.id}/ws`, owner.cookie);
  const w = await late.next('welcome');
  expect(w.decor?.find((d) => d.id === front.id)?.layer).toBe('front');
});

import { env, runInDurableObject } from 'cloudflare:test';
import {
  AREA_DECOR_MAX,
  AREA_GONE_MAX,
  AREA_KEEP_MS,
  areaOfZone,
  areaZone,
  encodeMove,
  FIGHT_SHOP_DECOR,
  isDeskItem,
  type SpaceServerMsg,
  TILE,
} from '@tangwong/protocol';
import { AREA_STARTS } from '@tangwong/protocol/area-starts';
import { describe, expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { connect, inviteAndJoin, newHouse, setSchemaBefore, signup, sleep } from './helpers';

async function setup() {
  const owner = await signup('เจ้าของ');
  const friend = await signup('เพื่อน');
  const house = await newHouse(owner.cookie, 'บ้านมีสวน');
  await inviteAndJoin(owner.cookie, friend.cookie, house.id);
  const join = async (who: { cookie: string }) => {
    const c = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, who.cookie);
    return Object.assign(c, { welcome: await c.next('welcome') });
  };
  return { owner, friend, house, join };
}
const AREA = { t: 'area.add', name: 'ลานสวน', icon: 'tree', size: 's', door: 's', floor: 'grass' } as const;
/** The owner and a friend standing in the house's one area. */
async function bothThere() {
  const h = await setup();
  const owner = await h.join(h.owner);
  const friend = await h.join(h.friend);
  owner.send(AREA);
  await friend.next('areas');
  for (const c of [owner, friend]) {
    c.send({ t: 'area.go', id: 1 });
    await c.next('area.in');
  }
  const place = async (item: string, x: number, y: number) => {
    owner.send({ t: 'decor.add', item, x, y });
    return (await friend.next('decor', (m) => m.decor.item === item && m.decor.x === x)).decor;
  };
  return { ...h, owner, friend, place, stub: env.SPACE.get(env.SPACE.idFromName(h.house.id)) };
}

describe('areas (ADR 0053)', () => {
  it('lets only the owner add one area, and keeps its furniture out of the house', async () => {
    const h = await setup();
    const owner = await h.join(h.owner);
    const friend = await h.join(h.friend);
    const add = { t: 'area.add', name: 'สวนผัก', icon: 'sprout', size: 's', door: 's', floor: 'grass' };
    friend.send(add);
    expect(await friend.next('error')).toMatchObject({ code: 'not_allowed' });
    owner.send(add);
    const { areas } = await friend.next('areas');
    expect(areas).toEqual([
      { id: 1, name: 'สวนผัก', icon: 'sprout', size: 's', door: 's', floor: 'grass', kind: 'empty' },
    ]);
    owner.send({ ...add, name: 'อีกที่', door: 'w' });
    expect(await owner.next('error')).toMatchObject({ code: 'area_full' });

    owner.send({ t: 'area.go', id: 1 });
    expect(await owner.next('area.in')).toMatchObject({ id: 1, decor: [] });
    expect(areaOfZone((await friend.next('state')).zone)).toBe(1);
    owner.send({ t: 'decor.add', item: 'plant-1', x: 2 * TILE, y: 3 * TILE });
    const { decor } = await owner.next('decor');
    expect(decor.id).toBeGreaterThan(1_000_000_000);
    // off the area's land
    owner.send({ t: 'decor.add', item: 'plant-1', x: 33 * TILE, y: TILE });
    expect(await owner.next('error')).toMatchObject({ code: 'not_allowed' });

    // the one who stayed home sees none of it; going there, they do
    const later = await h.join(h.friend);
    expect(later.welcome.areas).toHaveLength(1);
    expect(later.welcome.decor?.some((d) => d.id === decor.id)).toBeFalsy();
    later.send({ t: 'area.go', id: 1 });
    const there = await later.next('area.in');
    expect(there.decor.map((d) => d.id)).toEqual([decor.id]);
    expect(there.at).toHaveLength(1);

    owner.send({ t: 'decor.move', id: decor.id, x: 4 * TILE, y: 5 * TILE });
    expect((await owner.next('decor')).decor).toMatchObject({ id: decor.id, x: 4 * TILE, y: 5 * TILE });
    owner.send({ t: 'decor.set', id: decor.id, turn: 1, flip: true, on: true, layer: 'back' });
    expect((await owner.next('decor')).decor).toMatchObject({ turn: 1, flip: true, on: true, layer: 'back' });
    // a desk piece belongs in the house
    owner.send({ t: 'decor.add', item: 'amp', x: TILE, y: TILE, desk: 5 });
    expect(await owner.next('error')).toMatchObject({ code: 'area_item' });
    owner.send({ t: 'decor.move', id: decor.id + 99, x: TILE, y: TILE });
    expect(await owner.next('error')).toMatchObject({ code: 'no_decor' });

    owner.send({ t: 'decor.del', id: decor.id });
    expect(await owner.next('decor.batch')).toMatchObject({ gone: [decor.id] });
  });

  it('refuses an area that is not there, and a zone that claims one', async () => {
    const h = await setup();
    const owner = await h.join(h.owner);
    owner.send({ t: 'area.go', id: 7 });
    expect(await owner.next('error')).toMatchObject({ code: 'no_area' });
    expect(areaOfZone(areaZone(3))).toBe(3);
    expect(areaOfZone('rm3')).toBe(0);
    // cars' zones start at 1,000,000,000 (car.ts): never an area, and an area is never a car
    expect(areaOfZone('rm1000000005')).toBe(0);
    expect(Number(areaZone(1000).slice(2))).toBeLessThan(1_000_000_000);
  });
});

describe('areas: start, rename, delete and restore', () => {
  it('starts with the kind picked, keeps a deleted area whole for seven days, and brings people home', async () => {
    const h = await setup();
    const owner = await h.join(h.owner);
    const friend = await h.join(h.friend);
    owner.send({ t: 'area.add', name: 'ลานสวน', icon: 'tree', size: 'm', door: 'w', floor: 'grass', kind: 'park' });
    await friend.next('areas');
    friend.send({ t: 'area.del', id: 1 });
    expect(await friend.next('error')).toMatchObject({ code: 'not_allowed' });
    owner.send({ t: 'area.edit', id: 1, name: 'สวนหลังบ้าน', icon: 'star' });
    expect((await friend.next('areas')).areas[0]).toMatchObject({ name: 'สวนหลังบ้าน', icon: 'star' });
    owner.send({ t: 'area.edit', id: 0, name: 'เรือนใหญ่' });
    expect((await friend.next('areas')).home).toBe('เรือนใหญ่');

    friend.send({ t: 'area.go', id: 1 });
    const before = (await friend.next('area.in')).decor;
    expect(before.length).toBe(AREA_STARTS.park.pieces.length);
    owner.send({ t: 'area.del', id: 1 });
    expect(await friend.next('area.in')).toMatchObject({ id: 0 });
    expect(await friend.next('error')).toMatchObject({ code: 'area_gone' });
    const list = await owner.next('areas', (m) => m.areas.length === 0);
    expect(list.gone).toMatchObject([{ id: 1, name: 'สวนหลังบ้าน' }]);
    friend.send({ t: 'area.go', id: 1 });
    expect(await friend.next('error')).toMatchObject({ code: 'no_area' });

    owner.send({ t: 'area.restore', id: 1 });
    await friend.next('areas', (m) => m.areas.length === 1);
    friend.send({ t: 'area.go', id: 1 });
    expect((await friend.next('area.in')).decor).toEqual(before);

    // past its days it is gone for good
    owner.send({ t: 'area.del', id: 1 });
    await owner.next('areas', (m) => m.gone.length === 1);
    await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(h.house.id)), (_o, state) => {
      state.storage.sql.exec('UPDATE areas SET gone_at = ?', Date.now() - AREA_KEEP_MS - 1000);
    });
    owner.send({ t: 'area.restore', id: 1 });
    expect(await owner.next('error')).toMatchObject({ code: 'no_area' });
  });
});

describe('areas: rules of play', () => {
  it('lets nothing thrown cross, and guards whoever just crossed', async () => {
    const h = await setup();
    const owner = await h.join(h.owner);
    const friend = await h.join(h.friend);
    owner.send({ t: 'area.add', name: 'ลานตีกัน', icon: 'sword', size: 's', door: 's', floor: 'sand' });
    await friend.next('areas');
    friend.send({ t: 'fight.set', on: true });
    await owner.next('fight.peer', (m) => m.sid === friend.welcome.sid);
    friend.send({ t: 'area.go', id: 1 });
    const there = await owner.next('fight.peer', (m) => m.sid === friend.welcome.sid);
    expect(there.fighter?.safe).toBeGreaterThan(2000);
    owner.send({ t: 'throw', to: friend.welcome.sid, item: 'egg' });
    expect(await owner.next('error')).toMatchObject({ code: 'no_target' });

    // every crossing gives it anew, and a punch gives it up
    const mine = () => owner.next('fight.peer', (m) => m.sid === friend.welcome.sid);
    friend.send({ t: 'area.go', id: 0 });
    expect((await mine()).fighter?.safe).toBeGreaterThan(2000);
    friend.send({ t: 'area.go', id: 1 });
    expect((await mine()).fighter?.safe).toBeGreaterThan(2000);
    friend.send({ t: 'fight.hit' });
    expect((await mine()).fighter?.safe ?? 0).toBe(0);
  });
});

describe('areas: limits', () => {
  it('stops adding once too many deleted areas are waiting out their days', async () => {
    const h = await setup();
    const owner = await h.join(h.owner);
    // put there directly: adding and deleting ten times over runs into the message rate limit first
    await runInDurableObject(env.SPACE.getByName(h.house.id), (_, state) => {
      for (let i = 0; i < AREA_GONE_MAX; i++)
        state.storage.sql.exec(
          "INSERT INTO areas(name, icon, size, door, floor, kind, at, gone_at) VALUES (?, 'tree', 's', 's', 'grass', 'empty', ?, ?)",
          `เก่า ${i}`,
          Date.now(),
          Date.now(),
        );
    });
    owner.send({ t: 'area.add', name: 'ใหม่', icon: 'tree', size: 's', door: 's', floor: 'grass' });
    expect(await owner.next('error')).toMatchObject({ code: 'area_gone_full' });
  });
});

describe('areas and cars', () => {
  it('leaves the car behind when going to an area, where no car is sat in', async () => {
    const h = await setup();
    const owner = await h.join(h.owner);
    const friend = await h.join(h.friend);
    owner.send({ t: 'area.add', name: 'ลานจอด', icon: 'car', size: 's', door: 's', floor: 'road' });
    await friend.next('areas');
    owner.send({ t: 'decor.add', item: 'car-1', x: 300, y: 420 });
    const car = (await friend.next('decor', (m) => m.decor.item === 'car-1')).decor;
    owner.send({ t: 'car.in', id: car.id });
    await friend.next('car.seats', (m) => m.seats[0] === owner.welcome.sid);

    owner.send({ t: 'area.go', id: 1 });
    expect((await friend.next('car.seats')).seats).toEqual([null, null]);
    owner.send({ t: 'car.in', id: car.id });
    expect(await owner.next('error')).toMatchObject({ code: 'no_decor' });
  });
});

describe('areas: furniture', () => {
  it('lets every member switch a lamp, and nothing else', async () => {
    const { friend, place } = await bothThere();
    const { id } = await place('lamp-floor', 5 * TILE, 5 * TILE);
    friend.send({ t: 'decor.set', id, on: true });
    expect((await friend.next('decor', (m) => m.decor.id === id && !!m.decor.on)).decor.on).toBe(true);
    for (const m of [{ t: 'decor.set', id, on: true, turn: 1 }, { t: 'decor.del', id }, { t: 'decor.undo' }]) {
      friend.send(m);
      expect(await friend.next('error')).toMatchObject({ code: 'not_allowed' });
      friend.msgs.length = 0;
    }
  });

  it('takes back a delete whole: the same pieces, as old as they were, apart from the house', async () => {
    const { owner, friend, place, stub } = await bothThere();
    const ids: number[] = [];
    for (const x of [3, 5, 7]) ids.push((await place('tree-crop-carrot', x * TILE, 6 * TILE)).id);
    await runInDurableObject(stub, (_o, state) => {
      state.storage.sql.exec('UPDATE area_decor SET at = 1000');
    });
    owner.send({ t: 'decor.delMany', ids: [...ids, ids[0], ids[2]! + 50] });
    expect((await friend.next('decor.batch')).gone).toEqual(ids);
    expect(await owner.next('decor.result')).toMatchObject({ op: 'delMany', done: ids, skipped: [ids[2]! + 50] });

    // one of them has its place taken since, and the screen knows of a second one
    await place('tree-crop-carrot', 3 * TILE, 6 * TILE);
    owner.send({ t: 'decor.undo', skip: [ids[1]!] });
    expect(await owner.next('decor.result', (m) => m.op === 'undo')).toMatchObject({
      done: [ids[2]],
      skipped: [ids[0], ids[1]],
    });
    const back = await friend.next('decor.batch', (m) => m.decor.length > 0);
    expect(back.decor).toMatchObject([{ id: ids[2], item: 'tree-crop-carrot', x: 7 * TILE, at: 1000 }]);
    owner.send({ t: 'decor.undo' });
    expect(await owner.next('error')).toMatchObject({ code: 'nothing_to_undo' });

    // the house keeps its own: an undo at home does not reach into the area
    owner.send({ t: 'decor.del', id: ids[2]! });
    await owner.next('decor.batch', (m) => m.gone.includes(ids[2]!));
    owner.send({ t: 'area.go', id: 0 });
    await owner.next('area.in', (m) => m.id === 0);
    owner.msgs.length = 0;
    owner.send({ t: 'decor.undo' });
    expect(await owner.next('error')).toMatchObject({ code: 'nothing_to_undo' });
  });

  it('holds no more pieces than an area may have, also when a delete is taken back', async () => {
    const { owner, place, stub } = await bothThere();
    const { id } = await place('plant-1', TILE, TILE);
    owner.send({ t: 'decor.del', id });
    await owner.next('decor.batch');
    await runInDurableObject(stub, (_o, state) => {
      for (let i = 0; i < AREA_DECOR_MAX; i++)
        state.storage.sql.exec(
          "INSERT INTO area_decor(area, item, x, y, by, at) VALUES (1, 'plant-2', ?, 90, 'x', 0)",
          i,
        );
    });
    owner.send({ t: 'decor.add', item: 'plant-1', x: 2 * TILE, y: TILE });
    expect(await owner.next('error')).toMatchObject({ code: 'too_many_decor' });
    owner.send({ t: 'decor.undo' });
    expect(await owner.next('decor.result')).toMatchObject({ op: 'undo', done: [], skipped: [id] });
  });

  it('sells at a shop piece that stands in the area, not at the spot of one in the house', async () => {
    const { owner, friend, place } = await bothThere();
    const at = { x: 6 * TILE, y: 6 * TILE };
    const buy = async (key: string) => {
      friend.msgs.length = 0;
      friend.send({ t: 'fight.buy', item: 'bat', at: 'stall', key });
      return friend.next('fight.bag');
    };
    friend.send({ t: 'fight.set', on: true });
    friend.ws.send(encodeMove({ ...at, dir: 'down' }));
    await sleep(60);
    expect(await buy('firstkey1')).toMatchObject({ error: 'far' });
    await place(FIGHT_SHOP_DECOR[0]!, at.x + 10, at.y);
    expect((await buy('secondkey2')).error).toBeUndefined();
    // the same spot in the house has no shop
    for (const c of [friend, owner]) c.send({ t: 'area.go', id: 0 });
    await friend.next('area.in', (m) => m.id === 0);
    friend.ws.send(encodeMove({ ...at, dir: 'down' }));
    await sleep(60);
    expect(await buy('thirdkey3')).toMatchObject({ error: 'far' });
  });
});

describe('areas: a look from afar', () => {
  it('shows what stands there to somebody who stays home, and nothing of an area that is gone', async () => {
    const { owner, friend, place } = await bothThere();
    const piece = await place('plant-1', 2 * TILE, 3 * TILE);
    friend.send({ t: 'area.go', id: 0 });
    await friend.next('area.in', (m) => m.id === 0);
    friend.send({ t: 'area.look', id: 1 });
    expect(await friend.next('area.look')).toMatchObject({ id: 1, decor: [piece] });
    owner.send({ t: 'area.del', id: 1 });
    await friend.next('areas', (m) => m.areas.length === 0);
    friend.msgs.length = 0;
    friend.send({ t: 'area.look', id: 1 });
    expect(await friend.next('error')).toMatchObject({ code: 'no_area' });
  });
});

describe('areas and desks', () => {
  it('frees the desk of whoever goes out, and brings them home to a desk they sit down at', async () => {
    const h = await setup();
    const owner = await h.join(h.owner);
    const friend = await h.join(h.friend);
    owner.send(AREA);
    await friend.next('areas');
    owner.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
    await friend.next('layout', (m) => m.did === 'land');
    owner.send({ t: 'room.prefab', prefab: 'office-8', x: 62, y: 2 });
    const desk = (await friend.next('decor.batch')).decor.find((d) => isDeskItem(d.item))!.id;
    const sitter = async (uid: string | undefined) => {
      const { desks } = await owner.next('desks', (m) => m.desks.find((d) => d.chair === desk)?.sit === uid);
      owner.msgs.length = 0;
      return desks;
    };
    friend.send({ t: 'desk.sit', id: desk });
    await friend.next('desk.me', (m) => m.id === desk);
    await sitter(h.friend.uid);

    friend.send({ t: 'area.go', id: 1 });
    await friend.next('area.in');
    await friend.next('desk.me', (m) => m.id === 0);
    await sitter(undefined);

    friend.msgs.length = 0;
    friend.send({ t: 'desk.sit', id: desk });
    expect(await friend.next('area.in')).toMatchObject({ id: 0 });
    await friend.next('desk.me', (m) => m.id === desk);
    await sitter(h.friend.uid);
  });
});

describe('areas: names and older houses', () => {
  it('keeps the picture of an area whose new name comes alone', async () => {
    const { owner } = await bothThere();
    owner.send({ t: 'area.edit', id: 1, name: 'สวนหลังบ้าน' });
    expect((await owner.next('areas', (m) => m.areas[0]?.name === 'สวนหลังบ้าน')).areas[0]!.icon).toBe('tree');
  });

  it('gives a house from before areas its tables, twice over without harm', async () => {
    const h = await setup();
    await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(h.house.id)), (_o, state) => {
      const { sql } = state.storage;
      sql.exec('DROP TABLE areas');
      sql.exec('DROP TABLE area_decor');
      for (let i = 0; i < 2; i++) {
        setSchemaBefore(sql, 'areas');
        migrateHouse(state.storage);
      }
    });
    const owner = await h.join(h.owner);
    expect(owner.welcome.areas).toBeUndefined();
    owner.send({ ...AREA, kind: 'veg' });
    await owner.next('areas');
    owner.send({ t: 'area.go', id: 1 });
    expect((await owner.next('area.in')).decor).toHaveLength(AREA_STARTS.veg.pieces.length);
  });
});

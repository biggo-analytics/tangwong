import { env, runInDurableObject } from 'cloudflare:test';
import {
  type Anchor,
  EMPTY_LAYOUT,
  houseRect,
  type Layout,
  MAX_LAND_PLOTS,
  PLANS,
  planById,
  type SpaceServerMsg,
  TILE,
  type TileRect,
} from '@tangwong/protocol';
import { expect, it, vi } from 'vitest';
import { reclaimPlots, reclaimPlotsTS } from '../src/layout-rust';
import type { SpaceDO } from '../src/space-do';
import { clearLegacy, connect, newHouse, signup } from './helpers';

const rect = (x: number, y: number, w: number, h: number): TileRect => ({ x, y, w, h });
const plot = (r: TileRect, i: number) => ({ ...r, id: 2 ** 40 + i * 7 });
function parity(layout: Layout, areas: TileRect[], feet: Anchor[] = []) {
  const ids = layout.land.map((p) => p.id);
  const expected = reclaimPlotsTS(layout, areas, feet);
  const actual = reclaimPlots(layout, areas, feet);
  expect(actual).toEqual(expected);
  expect(layout.land.map((p) => p.id)).toEqual(ids);
  return actual;
}

it('matches newest-first removal, including the 64th slot, bridges and the fused house footprint', () => {
  for (const home of [EMPTY_LAYOUT, { ...EMPTY_LAYOUT, map: 'v2' as const, fuse: true as const }]) {
    const root = houseRect(home);
    const x = root.x + root.w;
    for (const count of [1, 2, 8, 32, MAX_LAND_PLOTS]) {
      const land = Array.from({ length: count }, (_, i) => plot(rect(x + i * 2, root.y, 2, 8), i));
      const areas = [rect(x, root.y, count * 2, 8)];
      const layout = { ...home, land };
      expect(parity(layout, areas)).toEqual(land.map((p) => p.id).reverse());
      const outer = land[count - 1]!;
      const foot = { x: outer.x * TILE + 0.5, y: (outer.y + outer.h) * TILE };
      expect(parity(layout, areas, [foot])).toEqual([]);
      expect(parity(layout, areas, [{ ...foot, y: foot.y + 1 }])).toHaveLength(count);
      expect(parity({ ...layout, corridors: [{ ...outer, floor: 0 }] }, areas)).toEqual([]);
      // An unremovable newest plot must not be revisited after its older neighbour is removed.
      expect(parity({ ...layout, land: [...land].reverse() }, areas)).toEqual([outer.id]);
    }
  }
});

it('retains a bridge after removing its alternative, and rejects areas that cover only part of a plot', () => {
  const land = [rect(59, 0, 2, 2), rect(59, 2, 2, 2), rect(61, 0, 2, 4)].map(plot);
  expect(parity({ ...EMPTY_LAYOUT, land }, [rect(59, 0, 3, 4)])).toEqual([land[1]!.id]);
  // A one-tile shared edge supports the outer plot (a brush stroke makes such a neck), but only the first plot holds it to the house.
  land[2]!.y = 1;
  expect(parity({ ...EMPTY_LAYOUT, land }, [rect(59, 0, 2, 4)])).toEqual([land[1]!.id]);
  // no shared edge at all does not
  land[2]!.y = 4;
  expect(parity({ ...EMPTY_LAYOUT, land }, [rect(59, 0, 2, 4)])).toEqual([]);
});

it('checks room faces, corridors, negative fractional feet and every shipped plan', () => {
  const land = Array.from({ length: 5 }, (_, i) => plot(rect(i * 6, -6, 6, 6), i));
  const room = { ...rect(6, -12, 6, 6), id: 1, name: '', floor: 0, wall: 0 };
  const layout = {
    ...EMPTY_LAYOUT,
    land,
    rooms: [room, { ...room, id: 2, x: 12, y: -6 }],
    corridors: [{ ...rect(18, -3, 2, 3), id: 1, floor: 0 }],
  };
  expect(parity(layout, [rect(0, -6, 30, 6)], [{ x: 5.5, y: -0.5 }])).toEqual([land[4]!.id]);
  for (const plan of PLANS) {
    const home: Layout = {
      ...EMPTY_LAYOUT,
      map: plan.map,
      fuse: plan.fuse ? true : undefined,
      land: plan.land.map(plot),
    };
    parity(home, plan.land);
    parity(
      home,
      plan.land,
      plan.land.map((r) => ({ x: r.x * TILE, y: r.y * TILE + 1 })),
    );
  }
});

it('uses the same scalar rules for oversized or non-integral layouts without clipping their geometry', () => {
  const areas = [rect(59, 0, 200, 8)];
  const land = Array.from({ length: 65 }, (_, i) => plot(rect(59 + 2 * i, 0, 2, 8), i));
  expect(parity({ ...EMPTY_LAYOUT, land }, areas)).toHaveLength(65);
  const single = { ...EMPTY_LAYOUT, land: land.slice(0, 1) };
  expect(parity(single, [rect(59.25, 0, 3, 8)])).toEqual([]);
  expect(parity(single, areas, [{ x: (59 + 65536) * TILE, y: 5 }])).toEqual([land[0]!.id]);
  expect(parity(single, areas, Array(8192).fill({ x: 59 * TILE, y: 1 }))).toEqual([]);
  expect(parity(single, [])).toEqual([]);
  expect(parity(EMPTY_LAYOUT, areas)).toEqual([]);
});

it('reads one layout and one set of feet while reclaiming 64 SQLite plots, then permits rebuilding', async () => {
  const owner = await signup('เจ้าของ');
  const house = await newHouse(owner.cookie);
  await clearLegacy(house);
  const client = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  const plan = planById('office-wing')!;
  try {
    const { sid } = await client.next('welcome');
    client.send({ t: 'room.plan', plan: plan.id });
    await client.next('layout', (m) => m.did === 'prefab');
    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    await runInDurableObject(stub, async (o: SpaceDO, state) => {
      const sql = state.storage.sql;
      // Partition the first 21×18 plot into 59 smaller rectangles, retaining all five other plots.
      const pieces: TileRect[] = [];
      for (let x = 59; x < 80; x += 3) {
        for (let y = 8; y < 26; ) {
          const h = x === 59 && y === 8 ? 10 : 2;
          pieces.push(rect(x, y, 3, h));
          y += h;
        }
      }
      pieces.push(...plan.land.slice(1));
      expect(pieces).toHaveLength(MAX_LAND_PLOTS);
      sql.exec('DELETE FROM land');
      const ids = pieces.map(
        (p) =>
          sql
            .exec<{ id: number }>(
              'INSERT INTO land(x, y, w, h, by, at) VALUES (?, ?, ?, ?, ?, 1) RETURNING id',
              p.x,
              p.y,
              p.w,
              p.h,
              owner.uid,
            )
            .one().id,
      );
      const ws = state.getWebSockets(`sid:${sid}`)[0]!;
      const exec = vi.spyOn(sql, 'exec');
      try {
        await o.webSocketMessage(ws, JSON.stringify({ v: 1, t: 'room.unplan', plan: plan.id }));
        const calls = exec.mock.calls;
        const deletes = calls.filter(([q]) => q.startsWith('DELETE FROM land'));
        expect(deletes.map(([, id]) => id)).toEqual(ids.reverse());
        // Exclude authorization, the pre-demolition layout and the final broadcast.
        const statements = calls.map(([q]) => q);
        const start = statements.lastIndexOf('DELETE FROM corridors WHERE x = ? AND y = ? AND w = ? AND h = ?');
        expect(start).toBeGreaterThan(-1);
        const reads = statements.slice(start + 1, statements.lastIndexOf('DELETE FROM land WHERE id = ?'));
        for (const table of ['land', 'rooms', 'corridors', 'doors', 'walls', 'decor']) {
          expect(reads.filter((q) => q.startsWith('SELECT ') && q.includes(` FROM ${table} `))).toHaveLength(1);
        }
      } finally {
        exec.mockRestore();
      }
    });
    expect((await client.next('layout', (m) => m.did === 'room.del')).layout.land).toEqual([]);
    client.send({ t: 'room.plan', plan: plan.id });
    const rebuilt = await client.next('layout', (m) => m.did === 'prefab');
    expect(rebuilt.layout.land).toHaveLength(plan.land.length);
  } finally {
    client.ws.close();
  }
});

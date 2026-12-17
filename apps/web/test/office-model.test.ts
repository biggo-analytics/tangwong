import { EMPTY_LAYOUT, type Layout, legacySet, PLANS, planLand, planRoom } from '@tangwong/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';
import { DECOR_BY_ID, decorFacing, decorPic } from '../src/art/decor';
import { Geometry } from '../src/world/office-gl';
import { buildOffice } from '../src/world/office-model';
import { seatPose } from '../src/world/seat';

afterEach(() => A.useMap('v1'));

const numbered = <T>(r: T, i: number) => ({ ...r, id: i + 1 });

describe('Office geometry', () => {
  for (const plan of PLANS) {
    const map = plan.map ?? 'v1';
    it(`builds finite triangles and puts chairs under their sitters on ${map} ${plan.id}`, () => {
      A.useMap(map, plan.fuse);
      const rooms = plan.rooms.map((r) => planRoom(r)!);
      const base: Layout = { ...EMPTY_LAYOUT, map, fuse: plan.fuse ? true : undefined };
      const layout: Layout = {
        ...base,
        land: planLand(base, plan).map(numbered),
        rooms: rooms.map(({ rect, name, p }) => ({ ...rect, name, floor: p.floor, wall: p.wall })).map(numbered),
        corridors: plan.corridors.map((c) => ({ ...c, floor: plan.floor ?? 0 })).map(numbered),
        doors: rooms.flatMap((r) => r.doors).map(numbered),
        walls: rooms.flatMap((r) => r.walls).map(numbered),
      };
      const decor = [...legacySet(map).all, ...rooms.flatMap((r) => r.pieces)].map(numbered);
      const scene = new Geometry();
      const centers = new Set<string>();
      buildOffice(
        {
          box: scene.box.bind(scene),
          cylinder: scene.cylinder.bind(scene),
          shadow(x, y, z, rx, ry) {
            centers.add(`${x},${y}`);
            scene.shadow(x, y, z, rx, ry);
          },
        },
        layout,
        decor,
        !!plan.fuse,
      );
      for (const chair of decor.filter((d) => d.item.startsWith('office-chair'))) {
        const item = DECOR_BY_ID.get(chair.item)!;
        const seat = seatPose(chair, decorPic(item, chair.turn), decorFacing(item, chair.turn ?? 0, !!chair.flip));
        expect(centers.has(`${seat.x},${seat.y}`)).toBe(true);
      }

      // Inspect the real CPU batches just before upload; no GPU is required on the unit-test runner.
      let capacity = 0,
        written = 0;
      const gl = {
        bindBuffer() {},
        bufferData(_target: number, size: number) {
          capacity = size;
        },
        bufferSubData(_target: number, offset: number, data: Float32Array) {
          expect(offset).toBe(written);
          written += data.byteLength;
          expect(data.every(Number.isFinite)).toBe(true);
        },
      } as unknown as WebGLRenderingContext;
      const { solid, shadow } = scene.upload(gl, {}, gl.STATIC_DRAW);
      expect(written).toBe(capacity);
      expect(solid).toBeGreaterThan(0);
      expect(solid % 3).toBe(0);
      expect(shadow).toBeGreaterThan(0);
      expect(shadow % 6).toBe(0);
    });
  }
});

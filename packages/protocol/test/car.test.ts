import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { carOfZone, carSeats, carZone, isPrivateZone, itemSize, itemSolids, roomZone, SpaceClientSchema } from '../src';

describe('cars', () => {
  it('gives each car a private zone that no room has', () => {
    expect(isPrivateZone(carZone(7))).toBe(true);
    expect(carOfZone(carZone(7))).toBe(7);
    expect(carOfZone(roomZone(7))).toBe(0);
    expect(carOfZone('yard')).toBe(0);
  });

  it('has a size and a body to bump into for every view', () => {
    for (let n = 1; n <= 26; n++)
      for (let turn = 0; turn < 4; turn++) {
        const size = itemSize(`car-${n}`, turn);
        const [body] = itemSolids(`car-${n}`, 100, 200, turn);
        expect(body).toEqual({ x0: 100, y0: 215 - size.h, x1: 100 + size.w, y1: 200 });
        expect(carSeats(`car-${n}`)).toBe(n <= 6 ? 2 : 4);
      }
  });

  it('takes only well formed car messages', () => {
    const ok = (m: object) => v.safeParse(SpaceClientSchema, { v: 1, ...m }).success;
    expect(ok({ t: 'car.in', id: 3 })).toBe(true);
    expect(ok({ t: 'car.in', id: 3, seat: 3 })).toBe(true);
    expect(ok({ t: 'car.in', id: 3, seat: 4 })).toBe(false);
    expect(ok({ t: 'car.out' })).toBe(true);
    expect(ok({ t: 'car.drive', x: 1, y: 2, turn: 3, stop: true })).toBe(true);
    expect(ok({ t: 'car.drive', x: 1, y: 2, turn: 4 })).toBe(false);
  });
});

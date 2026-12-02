import { safeParse } from 'valibot';
import { describe, expect, it } from 'vitest';
import { boardSetGame, LEGACY_ALL, LEGACY_BY, LEGACY_V1, LEGACY_V2, MAX_DECOR, SpaceClientSchema } from '../src';

describe('the first house furniture set', () => {
  it('is small enough to leave room, and each piece could be placed by the house (valid id and place)', () => {
    expect(LEGACY_V1.length).toBeGreaterThan(0);
    expect(LEGACY_V1.length).toBeLessThan(MAX_DECOR / 4);
    for (const p of LEGACY_V1) {
      const r = safeParse(SpaceClientSchema, { v: 1, t: 'decor.add', item: p.item, x: p.x, y: p.y, turn: p.turn });
      expect(r.success, p.item).toBe(true);
    }
  });
  it('has no piece twice at the same spot, and the house marker is not a real member id', () => {
    const spots = LEGACY_V1.map((p) => `${p.item}@${p.x},${p.y}`);
    expect(new Set(spots).size).toBe(spots.length);
    expect(LEGACY_BY).toBe('house');
  });
});

describe('the first house game spots (version 2)', () => {
  it('could be placed by the house, never repeat a piece of version 1, and still leave room', () => {
    expect(LEGACY_ALL).toHaveLength(LEGACY_V1.length + LEGACY_V2.length);
    expect(LEGACY_ALL.length).toBeLessThan(MAX_DECOR / 4);
    for (const p of LEGACY_V2) {
      const r = safeParse(SpaceClientSchema, { v: 1, t: 'decor.add', item: p.item, x: p.x, y: p.y, turn: p.turn });
      expect(r.success, p.item).toBe(true);
    }
    const spots = LEGACY_ALL.map((p) => `${p.item}@${p.x},${p.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });
  it('binds three pieces to the lawn tables, each once, and the server knows the game of each', () => {
    const bound = LEGACY_V2.filter((p) => p.game);
    expect(bound.map((p) => [p.item, p.game, boardSetGame(p.item)])).toEqual([
      ['legacy-xo-set', 'xo', 'xo'],
      ['legacy-pok-set', 'pokdeng', 'pokdeng'],
      ['legacy-dummy-set', 'dummy', 'dummy'],
    ]);
    // only XO (never a starter game) opens a table for its piece
    expect(LEGACY_V2.filter((p) => p.ensure).map((p) => [p.item, p.ensure])).toEqual([['legacy-xo-set', 'xo-1']]);
    // the fans play nothing
    expect(LEGACY_V2.filter((p) => !p.game).map((p) => boardSetGame(p.item))).toEqual([undefined, undefined]);
  });
});

describe('the spy sofa set', () => {
  it('is a set of the spy game, is placed like any piece, and is not part of any house by default', () => {
    expect(boardSetGame('spy-set')).toBe('spy');
    const r = safeParse(SpaceClientSchema, { v: 1, t: 'decor.add', item: 'spy-set', x: 200, y: 200 });
    expect(r.success).toBe(true);
    expect(LEGACY_ALL.some((p) => p.item === 'spy-set')).toBe(false);
  });
});

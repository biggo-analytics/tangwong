import { DEFAULT_LOOK, type Look } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { CHARS } from '../src/art/chars';
import { lzTraits } from '../src/art/lz-traits';
import { seededLz } from '../src/lib/look-lz';
import { avatarBatch, drawAvatar, type Figure } from '../src/world/office-avatar';
import { Geometry, STRIDE } from '../src/world/office-mesh';
import { checkMesh } from './office-check';

const standing: Figure = { x: 0, y: 0, dir: 'down', walk: 0, moving: false, sit: false };

/** Every colour the figure is built from. */
function colorsOf(look: Look, uid: string) {
  const m = new Geometry();
  drawAvatar(m, standing, look, uid, false, false);
  const { bytes } = m.arrays;
  const seen = new Set<string>();
  for (let i = 0; i < bytes.length; i += STRIDE)
    seen.add(`#${[16, 17, 18].map((k) => bytes[i + k]!.toString(16).padStart(2, '0')).join('')}`);
  return seen;
}

/** The box around a figure without a hat: [least, most] for each axis. */
function sizeOf(figure: Figure) {
  const m = new Geometry();
  const lz = { ...seededLz('someone'), acc: -1 };
  drawAvatar(m, figure, { ...DEFAULT_LOOK, lz }, 'someone', false, false);
  const { floats, solid } = m.arrays;
  const box = [0, 1, 2].map(() => [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as [number, number]);
  for (const v of solid)
    box.forEach((b, k) => {
      b[0] = Math.min(b[0], floats[v * 6 + k]!);
      b[1] = Math.max(b[1], floats[v * 6 + k]!);
    });
  return box as [[number, number], [number, number], [number, number]];
}

describe('the 3D office figure follows the layered character', () => {
  it('is built from the skin, hair, shirt, trousers and shoes of the layered look', () => {
    const lz = { ...seededLz('someone'), acc: -1 };
    const t = lzTraits(lz);
    const used = colorsOf({ ...DEFAULT_LOOK, lz }, 'someone');
    for (const c of [t.skin, t.hair, t.shirt, t.pants, t.shoes]) expect(used).toContain(c);
  });
  it('uses the character the id gives to someone on the classic look, like the map', () => {
    const t = lzTraits(seededLz('old-timer'));
    const used = colorsOf(DEFAULT_LOOK, 'old-timer');
    for (const c of [t.skin, t.shirt]) expect(used).toContain(c);
  });
  it('does not read the classic palette fields any more', () => {
    const lz = seededLz('x');
    const a = colorsOf({ ...DEFAULT_LOOK, lz }, 'x');
    const b = colorsOf({ skin: 5, hair: 7, style: 'bald', shirt: 11, pattern: 'flower', lz }, 'x');
    expect([...b].sort()).toEqual([...a].sort());
  });
  it('shows hair for every shape but bald', () => {
    expect(lzTraits(seededLz('x')).style).not.toBe('bald');
  });
  it('is sound with every hat, mask and pair of glasses of the catalog, near and far', () => {
    const lz = seededLz('someone');
    const m = new Geometry();
    for (const detail of [0, 1, 2] as const) {
      m.detail = detail;
      for (let acc = -1; acc < CHARS.acc.length; acc++)
        drawAvatar(m, { ...standing, x: acc * 20 }, { ...DEFAULT_LOOK, lz: { ...lz, acc } }, 'someone', false, true);
    }
    checkMesh(m);
  });
  it('is as tall as a person beside the doors and tables, and lower on a chair', () => {
    const [x, y, z] = sizeOf(standing);
    expect(z[1]).toBeGreaterThan(26);
    expect(z[1]).toBeLessThan(33);
    expect(z[0]).toBeGreaterThan(-0.5);
    expect(x[1] - x[0]).toBeLessThan(16);
    expect(y[1] - y[0]).toBeLessThan(12);
    expect(sizeOf({ ...standing, sit: true })[2][1]).toBeLessThan(z[1] - 3);
  });
  it('faces the way it walks', () => {
    // the hands of someone at a desk reach out to the front
    for (const [dir, axis, way] of [
      ['down', 1, 1],
      ['up', 1, -1],
      ['left', 0, -1],
      ['right', 0, 1],
    ] as const) {
      const [least, most] = sizeOf({ ...standing, sit: true, dir })[axis];
      expect(Math.sign(least + most)).toBe(way);
    }
  });
});

describe('people drawn from kept shapes', () => {
  const look = { ...DEFAULT_LOOK, lz: seededLz('alternative') };
  const both = (figure: Figure, l = DEFAULT_LOOK, talking = false, draw = avatarBatch()) => {
    const kept = new Geometry(),
      fresh = new Geometry();
    for (const x of [0, 40]) {
      draw(kept, { ...figure, x: figure.x + x }, l, 'test', true, talking);
      drawAvatar(fresh, { ...figure, x: figure.x + x }, l, 'test', true, talking);
    }
    return [kept, fresh] as const;
  };
  it('look the same as people built where they stand', () => {
    const draw = avatarBatch();
    const step = (Math.PI * 2) / 32;
    for (const [figure, l, talking] of [
      [{ ...standing, x: 24, y: 80 }],
      [{ ...standing, x: 24, y: 80 }, DEFAULT_LOOK, true],
      [{ ...standing, x: 37.2, y: 100, sit: true, dir: 'up' }, DEFAULT_LOOK, true],
      [{ ...standing, x: 37.2, y: 100, sit: true, dir: 'left' }, look],
      [{ ...standing, moving: true, walk: 3 * step, dir: 'right' }, look],
      [{ ...standing, moving: true, walk: 40 * step, dir: 'left' }, look],
      [{ ...standing }, look],
    ] as [Figure, Look?, boolean?][]) {
      const [kept, fresh] = both(figure, l, talking, draw);
      expect(kept.spots).toEqual(fresh.spots);
      expect([...kept.arrays.solid]).toEqual([...fresh.arrays.solid]);
      expect(kept.count).toBe(fresh.count);
      let far = 0,
        colors = 0;
      const [a, b] = [kept.arrays, fresh.arrays];
      for (let i = 0; i < kept.count; i++) {
        for (let k = 0; k < 3; k++) far = Math.max(far, Math.abs(a.floats[i * 6 + k]! - b.floats[i * 6 + k]!));
        for (let k = 16; k < 20; k++) if (a.bytes[i * STRIDE + k] !== b.bytes[i * STRIDE + k]) colors++;
      }
      expect(far).toBeLessThan(0.01);
      expect(colors).toBe(0);
    }
  });
  it('get new shapes with a new look and with another level of detail', () => {
    const draw = avatarBatch();
    const triangles = (detail: 0 | 2, l: Look) => {
      const m = new Geometry();
      m.detail = detail;
      draw(m, standing, l, 'test', false, false);
      return [m.triangles, Buffer.from(m.arrays.bytes).toString('base64')] as const;
    };
    const [many, first] = triangles(2, DEFAULT_LOOK);
    expect(triangles(2, DEFAULT_LOOK)).toEqual([many, first]);
    expect(triangles(2, look)[1]).not.toBe(first);
    expect(triangles(0, DEFAULT_LOOK)[0]).toBeLessThan(many);
    expect(triangles(2, DEFAULT_LOOK)).toEqual([many, first]);
  });
  it('stay correct when more people come by than are kept', () => {
    const draw = avatarBatch();
    const m = new Geometry();
    for (let i = 0; i < 70; i++) draw(m, { ...standing, x: i * 20 }, DEFAULT_LOOK, `p${i}`, false, false);
    checkMesh(m);
    expect(m.spots).toHaveLength(70);
  });
});

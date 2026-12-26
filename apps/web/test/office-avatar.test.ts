import { DEFAULT_LOOK } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { lzTraits } from '../src/art/lz-traits';
import { seededLz } from '../src/lib/look-lz';
import { avatarBatch, drawAvatar } from '../src/world/office-avatar';
import { Geometry } from '../src/world/office-gl';
import type { OfficeDraw } from '../src/world/office-model';

/** Every colour the figure is built from. */
function colorsOf(look: Parameters<typeof drawAvatar>[2], uid: string) {
  const seen: string[] = [];
  const draw = {
    box: (...a: unknown[]) => seen.push(a[6] as string),
    cylinder: (...a: unknown[]) => seen.push(a[5] as string),
    shadow: () => {},
  } as unknown as OfficeDraw;
  drawAvatar(draw, { x: 0, y: 0, dir: 'down', walk: 0, moving: false, sit: false }, look, uid, false, false);
  return new Set(seen);
}

describe('the 3D office figure follows the layered character', () => {
  it('is built from the skin, hair and shirt colours of the layered look', () => {
    const lz = seededLz('someone');
    const t = lzTraits(lz);
    const used = colorsOf({ ...DEFAULT_LOOK, lz }, 'someone');
    for (const c of [t.skin, t.hair, t.shirt]) expect(used.has(c)).toBe(true);
  });
  it('uses the character the id gives to someone on the classic look, like the map', () => {
    const t = lzTraits(seededLz('old-timer'));
    const used = colorsOf(DEFAULT_LOOK, 'old-timer');
    for (const c of [t.skin, t.hair, t.shirt]) expect(used.has(c)).toBe(true);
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
});

it('reuses idle meshes and keeps the full uploaded avatar buffer identical after changes', () => {
  const cached = avatarBatch();
  const actor = { x: 24, y: 80, dir: 'down' as const, walk: 0, moving: false, sit: false };
  const actual = new Geometry(),
    expected = new Geometry();
  function bytes(geometry: Geometry) {
    const parts: Uint8Array[] = [];
    const gl = {
      bindBuffer() {},
      bufferData() {},
      bufferSubData(_target: number, _offset: number, data: Float32Array) {
        parts.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      },
    } as unknown as WebGLRenderingContext;
    geometry.upload(gl, {}, gl.DYNAMIC_DRAW);
    return parts.map((part) => Buffer.from(part).toString('base64'));
  }
  function check(talking = false, look = DEFAULT_LOOK) {
    expected.reset();
    actual.reset();
    for (let i = 0; i < 2; i++) {
      drawAvatar(expected, actor, look, 'test', true, talking);
      cached(actual, actor, look, 'test', true, talking);
    }
    expect(bytes(actual)).toEqual(bytes(expected));
  }
  check();
  check(true);
  Object.assign(actor, { x: 37.2, y: 100, sit: true, dir: 'up' });
  check(true);
  check(true, { ...DEFAULT_LOOK, lz: seededLz('alternative') });
  Object.assign(actor, { sit: false, moving: true, walk: 3 });
  check();
  actor.walk = 4;
  check();
  actor.moving = false;
  check();
});

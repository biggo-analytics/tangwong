import { HAIR_STYLES, HAIRS, LookSchema, SHIRTS, SKINS } from '@tangwong/protocol';
import { parse } from 'valibot';
import { describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';
import { classicOf, hairStyleOf, lzTraits, nearest } from '../src/art/lz-traits';
import { lzOf, randomLz, seededLz } from '../src/lib/look-lz';
import { ensurePerson, pidOf } from '../src/world/people';

const classic = { skin: 2, hair: 1, style: 'short', shirt: 0, pattern: 'none' } as const;

describe('the character a person without a layered look gets', () => {
  it('is the same every time for the same id, and valid', () => {
    for (const uid of ['a', 'u-123', 'ไทย', 'x'.repeat(60)]) {
      const lz = seededLz(uid);
      expect(seededLz(uid)).toEqual(lz);
      expect(() => parse(LookSchema, { ...classic, lz })).not.toThrow();
    }
  });
  it('differs between people and between rerolls', () => {
    const many = new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(seededLz(`user-${i}`))));
    expect(many.size).toBeGreaterThan(35);
    expect(seededLz('a', 1)).not.toEqual(seededLz('a'));
    expect(seededLz('a', 1)).toEqual(seededLz('a', 1));
  });
  it('is only used when the look has no layered part of its own', () => {
    const own = { body: 1, eyes: 1, outfit: 1, hair: 1, acc: -1 };
    expect(lzOf({ lz: own }, 'u1')).toBe(own);
    expect(lzOf(classic, 'u1')).toEqual(seededLz('u1'));
    expect(lzOf(undefined, 'u1')).toEqual(seededLz('u1'));
  });
  it('is what the map draws for a classic look', () => {
    const pid = ensurePerson('u-classic', 'ก', classic);
    expect(pid).toBe(pidOf('u-classic'));
    expect(typeof A.lzReady).toBe('function');
  });
});

describe('skin of random characters', () => {
  it('is always one of the natural tones (bodies 0 to 6), seeded, rerolled or random', () => {
    for (let i = 0; i < 400; i++) {
      expect(seededLz(`user-${i}`).body).toBeLessThan(7);
      expect(seededLz(`user-${i}`, 1 + (i % 5)).body).toBeLessThan(7);
      expect(randomLz().body).toBeLessThan(7);
    }
    const seen = new Set(Array.from({ length: 400 }, (_, i) => seededLz(`user-${i}`).body));
    expect(seen.size).toBe(7);
  });
});

describe('plain colours of a layered look', () => {
  it('finds the nearest palette colour', () => {
    expect(nearest('#F3D0AA', SKINS)).toBe(0);
    expect(nearest('#c98f67', SKINS)).toBe(5);
    expect(nearest('#fefefe', SHIRTS)).toBe(SHIRTS.indexOf('#EEF1F4'));
  });
  it('tells hair shapes apart by the rows they cover', () => {
    expect(hairStyleOf(10, 21)).toBe('short');
    expect(hairStyleOf(10, 25)).toBe('long');
    expect(hairStyleOf(10, 23)).toBe('bob');
    expect(hairStyleOf(8, 21)).toBe('spiky');
    expect(hairStyleOf(32, -1)).toBe('bald');
  });
  it('gives usable colours before any picture has loaded', () => {
    const t = lzTraits(seededLz('someone'));
    for (const c of [t.skin, t.hair, t.shirt]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(HAIR_STYLES).toContain(t.style);
  });
  it('fills the classic fields with palette indexes', async () => {
    const c = await classicOf(seededLz('someone'));
    expect(c.skin).toBeLessThan(SKINS.length);
    expect(c.hair).toBeLessThan(HAIRS.length);
    expect(c.shirt).toBeLessThan(SHIRTS.length);
    expect(() => parse(LookSchema, { ...c, lz: seededLz('someone') })).not.toThrow();
  });
});

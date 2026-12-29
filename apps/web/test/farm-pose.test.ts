import { describe, expect, it } from 'vitest';
import { CHARS } from '../src/art/chars';
import farm from '../src/art/farm.json';
import { farmLook, idsFromKey, nearest } from '../src/art/farm-pose';

describe('matching a look to the farm pieces', () => {
  it('reads the piece ids out of the look key', () => {
    const key =
      '/chars/body/Body_04.png|/chars/eyes/Eyes_01.png|/chars/outfit/Outfit_01_01.png|/chars/hair/Hairstyle_02_03.png';
    expect(idsFromKey(key)).toEqual({
      body: 'Body_04',
      eyes: 'Eyes_01',
      outfit: 'Outfit_01_01',
      hair: 'Hairstyle_02_03',
    });
    expect(idsFromKey('')).toEqual({});
  });
  it('picks the nearest colour, and the first piece without a colour', () => {
    const list = [
      { id: 'a', rgb: [0, 0, 0] as [number, number, number] },
      { id: 'b', rgb: [250, 250, 250] as [number, number, number] },
    ];
    expect(nearest([10, 10, 10], list).id).toBe('a');
    expect(nearest([240, 250, 255], list).id).toBe('b');
    expect(nearest(undefined, list).id).toBe('a');
  });
  it('gives the farm body with the same skin colour (Body_02 to Body_09 exist in both packs)', () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(farmLook({ body: `Body_0${n}` }).body).toBe(`Body_${n}`);
    }
  });
  it('always lands on farm pieces that exist, for every Interiors piece', () => {
    const ids = (l: 'body' | 'eyes' | 'outfit' | 'hair') => new Set(farm[l].map((p) => p.id));
    for (const p of CHARS.hair) {
      const l = farmLook({ hair: p.id });
      expect(ids('hair').has(l.hair)).toBe(true);
    }
    for (const p of CHARS.outfit) expect(ids('outfit').has(farmLook({ outfit: p.id }).outfit)).toBe(true);
    for (const p of CHARS.eyes) expect(ids('eyes').has(farmLook({ eyes: p.id }).eyes)).toBe(true);
  });
  it('keeps the hairstyle group: the same group always gets the same farm style', () => {
    const style = (id: string) => farm.hair.find((h) => h.id === farmLook({ hair: id }).hair)?.style;
    const g1 = CHARS.hair.filter((p) => p.g === 1);
    expect(new Set(g1.map((p) => style(p.id))).size).toBe(1);
  });
});

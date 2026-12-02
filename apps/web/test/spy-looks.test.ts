import { LOCATIONS } from '@tangwong/games';
import { describe, expect, it } from 'vitest';
import { CHARS } from '../src/art/chars';
import { avatarOf, LONG_HAIR_GROUPS, ROLE_LOOK, roleFigure, wearsDress } from '../src/art/spy-looks';
import { SCENES } from '../src/art/spy-scenes';

describe('หาสายลับ card art data', () => {
  it('has a scene and six role looks for every place of the game', () => {
    expect(Object.keys(ROLE_LOOK)).toEqual(LOCATIONS.map((l) => l.id));
    for (const l of LOCATIONS) {
      expect(SCENES[l.id], l.id).toBeDefined();
      expect(ROLE_LOOK[l.id]).toHaveLength(l.roles.length);
      for (const [outfit, acc] of ROLE_LOOK[l.id]!) {
        expect(outfit).toBeGreaterThanOrEqual(-1);
        expect(outfit).toBeLessThan(CHARS.outfit.length);
        expect(acc).toBeGreaterThanOrEqual(-1);
        expect(acc).toBeLessThan(CHARS.acc.length);
      }
    }
    // the spy's room and the groom's suit exist too
    expect(SCENES.spy).toBeDefined();
    expect(SCENES['wedding-m']).toBeDefined();
  });

  it('dresses the player in the role outfit and keeps their face, hair and body', () => {
    const look = {
      skin: 1,
      hair: 2,
      style: 'bob' as const,
      shirt: 3,
      pattern: 'stripe' as const,
      lz: { body: 4, eyes: 3, outfit: 9, hair: 20, acc: 12 },
    };
    // a nurse (hospital role 0): scrubs and a mask replace the player's own outfit and accessory
    expect(roleFigure('hospital', 0, look)).toMatchObject({
      body: 4,
      eyes: 3,
      hair: 20,
      outfit: ROLE_LOOK.hospital![0]![0],
      acc: ROLE_LOOK.hospital![0]![1],
    });
    // a patient has nothing that fits: the player's own clothes and accessory stay
    expect(roleFigure('hospital', 2, look)).toMatchObject({ outfit: 9, acc: 12 });
    // an older look without layered parts still gets a figure
    expect(avatarOf({ skin: 1, hair: 2, style: 'bob', shirt: 3, pattern: 'stripe' }).hair).toBeDefined();
  });

  it('puts the wedding dress on long hair and the suit on the rest', () => {
    const long = CHARS.hair.findIndex((h) => LONG_HAIR_GROUPS.has(h.g ?? 0));
    const short = CHARS.hair.findIndex((h) => !LONG_HAIR_GROUPS.has(h.g ?? 0));
    expect(wearsDress({ hair: long })).toBe(true);
    expect(wearsDress({ hair: short })).toBe(false);
  });
});

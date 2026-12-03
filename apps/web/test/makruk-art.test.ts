import { describe, expect, it } from 'vitest';
import { OUTLINE } from '../src/games/board/pixel';
import { MAKRUK_PALETTE, MK_SPRITE_H, type MkKind, PIECE_NAME, piecePixels } from '../src/games/makruk/art';
import { MAKRUK_WANT, makrukCell, makrukLift } from '../src/games/makruk/MakrukBoard';
import { makrukLines, makrukSummary } from '../src/games/makruk/rules';

const KINDS: MkKind[] = ['K', 'M', 'S', 'N', 'R', 'P', 'F'];
/** The silhouette of a piece: # where it has a pixel. */
const mask = (px: (string | null)[][]) => px.map((r) => r.map((c) => (c ? '#' : '.')).join('')).join('\n');

describe('the หมากรุกไทย pieces (drawn in code)', () => {
  it('are 16 px wide, outlined all round, in two colour sets', () => {
    for (const k of KINDS) {
      const [a, b] = [piecePixels(k, 0), piecePixels(k, 1)];
      expect(a[0]).toHaveLength(16);
      expect(a.every((r) => r.length === 16)).toBe(true);
      expect(b).toHaveLength(a.length);
      // the edge of every row and column is either clear or the outline
      for (const px of [a, b])
        for (const row of px) {
          const lit = row.filter(Boolean);
          expect(lit[0]).toBe(OUTLINE);
          expect(lit.at(-1)).toBe(OUTLINE);
        }
      // ivory and black: each side wears its own wood, only the gold is shared
      const colours = (px: (string | null)[][]) => new Set(px.flat());
      expect(colours(a).has(MAKRUK_PALETTE[0].b)).toBe(true);
      expect(colours(a).has(MAKRUK_PALETTE[1].b)).toBe(false);
      expect(colours(b).has(MAKRUK_PALETTE[1].b)).toBe(true);
      expect(colours(b).has(MAKRUK_PALETTE[0].b)).toBe(false);
    }
  });

  it('each kind has its own outline: ขุน tallest, เบี้ย and เบี้ยหงาย lowest and told apart by the slit', () => {
    const shapes = KINDS.map((k) => mask(piecePixels(k, 0)));
    expect(new Set(shapes).size).toBe(KINDS.length);
    const h = Object.fromEntries(KINDS.map((k) => [k, piecePixels(k, 0).length])) as Record<MkKind, number>;
    expect(Math.max(...Object.values(h))).toBe(h.K);
    expect(MK_SPRITE_H).toBe(h.K);
    expect(h.P).toBeLessThan(h.R);
    expect(h.F).toBeLessThan(h.R);
    // the เบี้ยหงาย shows the dark slit of a turned-over shell
    expect(
      piecePixels('F', 0)
        .flat()
        .filter((c) => c === OUTLINE).length,
    ).toBeGreaterThan(
      piecePixels('P', 0)
        .flat()
        .filter((c) => c === OUTLINE).length + 4,
    );
    expect(Object.keys(PIECE_NAME).sort()).toEqual([...KINDS].sort());
  });

  it('the two horses face each other; every other piece is the same shape for both sides', () => {
    const w = mask(piecePixels('N', 0));
    const b = mask(piecePixels('N', 1));
    expect(b).not.toBe(w);
    expect(
      b
        .split('\n')
        .map((r) => [...r].reverse().join(''))
        .join('\n'),
    ).toBe(w);
    for (const k of KINDS.filter((x) => x !== 'N')) expect(mask(piecePixels(k, 1))).toBe(mask(piecePixels(k, 0)));
  });
});

describe('the หมากรุกไทย board size', () => {
  it('takes 20 px squares when there is room, never less than 14, and room above for the ขุน', () => {
    expect(makrukCell(400)).toBe(20);
    expect(makrukCell(8 * 18 + 2)).toBe(18);
    expect(makrukCell(60)).toBe(14);
    expect(makrukLift(20)).toBe(MK_SPRITE_H - 20 + 1);
    expect(makrukLift(40)).toBe(0);
    expect(MAKRUK_WANT.min).toBe(162);
  });
  it('describes its rules in Thai', () => {
    const r = { target: 3, turnSeconds: 90 };
    expect(makrukSummary(r)).toBe('ชนะก่อน 3 กระดาน · ไม่ใช้ชิป');
    expect(makrukLines(r)[0]).toEqual(['ชนะแมตช์', 'ชนะก่อน 3 กระดาน']);
    expect(makrukLines(r).map(([k]) => k)).toContain('การนับ');
  });
});

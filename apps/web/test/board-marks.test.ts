import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capRing, GLYPH, glyphOutline, letter, moveDot } from '../src/games/board/marks';
import {
  blit,
  boardSquare,
  DARK_SQ,
  dashedBox,
  GOLD,
  LIGHT_SQ,
  mix,
  OUTLINE,
  PLAIN_SQ,
  paintFloor,
  piece,
  rngOf,
  setupArt,
  sprite,
  tower,
} from '../src/games/board/pixel';
import { ctxOf, dots, usePixelCanvas } from './pixel-canvas';

/*
 * The pixel marks of the board games (letters on the board edge, the move dot, the capture ring) and the board
 * squares and pieces, drawn through a pixel writer or into canvases that keep their pixels.
 */

describe('board edge letters', () => {
  it('draws each 3x5 glyph pixel for pixel, and nothing for a character it does not have', () => {
    for (const [ch, rows] of Object.entries(GLYPH)) {
      const d = dots();
      letter(d.put, ch, 10, 20, '#fff');
      expect(d.grid(10, 20, 3, 5, { '#fff': '#' }), ch).toEqual(rows);
    }
    const none = dots();
    letter(none.put, 'z', 0, 0, '#fff');
    glyphOutline(none.put, 'z', 0, 0);
    expect(none.at.size).toBe(0);
  });

  it('puts a dark outline round a glyph, so the letter reads on top of a piece', () => {
    const d = dots();
    glyphOutline(d.put, '7', 4, 4);
    letter(d.put, '7', 4, 4, '#fff');
    expect(d.grid(3, 3, 5, 7, { [OUTLINE]: 'o', '#fff': '#' })).toEqual([
      'ooooo',
      'o###o',
      'ooo#o',
      '.o#oo',
      '.o#o.',
      '.o#o.',
      '.ooo.',
    ]);
  });
});

describe('move and capture marks', () => {
  it('a quiet move is a rounded 4x4 dot with a light top-left and an outline, in the middle of the square', () => {
    const d = dots();
    moveDot(d.put, 0, 0, 16);
    expect(d.grid(4, 4, 8, 8, { [OUTLINE]: 'o', '#fff0b8': 'h', '#ffe08a': 'y' })).toEqual([
      '........',
      '...oo...',
      '..ohho..',
      '.ohyyyo.',
      '.ohyyyo.',
      '..oyyo..',
      '...oo...',
      '........',
    ]);
  });

  it('a piece that can be taken gets a red ring with rounded corners', () => {
    const d = dots();
    capRing(d.put, 0, 0, 8);
    expect(d.grid(0, 0, 8, 8, { '#ff5a4a': 'r' })).toEqual([
      '........',
      '..rrrr..',
      '.rr..rr.',
      '.r....r.',
      '.r....r.',
      '.rr..rr.',
      '..rrrr..',
      '........',
    ]);
  });

  it('a piece that would be captured gets a dashed box', () => {
    const d = dots();
    dashedBox(d.put, 0, 0, 7);
    expect(d.grid(0, 0, 7, 7, { '#ff5a4a': 'r' })).toEqual([
      '.......',
      '.r.r.r.',
      '.......',
      '.r...r.',
      '.......',
      '.r.r.r.',
      '.......',
    ]);
  });
});

describe('colours and randomness', () => {
  it('mixes two colours by a fraction', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#ff0000', '#0000ff', 0.25)).toBe('#bf0040');
  });

  it('gives the same numbers in [0, 1) for the same seed', () => {
    const a = rngOf(42);
    const b = rngOf(42);
    const xs = Array.from({ length: 50 }, () => a());
    expect(Array.from({ length: 50 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Set(xs).size).toBe(50);
    expect(rngOf(43)()).not.toBe(xs[0]);
  });
});

describe('board squares', () => {
  // every fleck lands on (1, 1) with this
  const zero = () => 0;
  const edges = (d: ReturnType<typeof dots>, s: number) => ({
    top: Array.from({ length: s }, (_, i) => d.at.get(`${i},0`)),
    inner: Array.from({ length: s - 2 }, (_, i) => d.at.get(`${i + 1},1`)),
  });

  it('has a light top-left and a dark bottom-right bevel, from the light or dark wood or a palette of its own', () => {
    for (const [dark, pal] of [
      [false, LIGHT_SQ],
      [true, DARK_SQ],
      [PLAIN_SQ, PLAIN_SQ],
    ] as const) {
      const d = dots();
      boardSquare(d.put, 0, 0, 6, dark, zero);
      const [base, hi, lo] = pal;
      expect(d.grid(0, 0, 6, 6, { [base]: 'b', [hi]: 'h', [lo]: 'l', [pal[3]]: 'f' })).toEqual([
        'hhhhhb',
        // flecks: one pixel on light wood, short streaks on the darker woods
        dark === false ? 'hfbbbl' : 'hffbbl',
        'hbbbbl',
        'hbbbbl',
        'hbbbbl',
        'blllll',
      ]);
    }
  });

  it('tints the square of the last move and frames the picked piece', () => {
    const d = dots();
    boardSquare(d.put, 0, 0, 6, false, zero, { last: true, sel: true });
    expect(d.at.get('2,2')).toBe(mix(LIGHT_SQ[0], '#ffe08a', 0.42));
    expect(edges(d, 6).inner).toEqual(Array(4).fill('#ffe08a'));
    expect(d.at.get('2,4')).toBe('#ffe08a');
    // a walked path square has the same frame
    const t = dots();
    boardSquare(t.put, 0, 0, 6, true, zero, { trail: true });
    expect(edges(t, 6).inner).toEqual(Array(4).fill('#ffe08a'));
  });

  it('marks a king in check red with a double red border', () => {
    const d = dots();
    boardSquare(d.put, 0, 0, 8, true, zero, { chk: true });
    expect(edges(d, 8).top).toEqual(Array(8).fill('#5a0c0c'));
    expect(edges(d, 8).inner).toEqual(Array(6).fill('#ff3b30'));
    expect(d.at.get('4,4')).toBe(mix(DARK_SQ[0], '#ff2a22', 0.85));
  });

  it('puts a target dot in the middle: yellow for a step, red for a landing after a capture, bigger on big squares', () => {
    const small = dots();
    boardSquare(small.put, 0, 0, 10, false, zero, { dot: 'move' });
    expect(small.grid(2, 2, 5, 5, { [OUTLINE]: 'o', '#ffe08a': 'y' })).toEqual([
      'ooooo',
      'oyyyo',
      'oyyyo',
      'oyyyo',
      'ooooo',
    ]);
    const big = dots();
    boardSquare(big.put, 0, 0, 14, false, zero, { dot: 'cap' });
    expect(big.grid(4, 4, 6, 6, { [OUTLINE]: 'o', '#ff7a6b': 'r' })).toEqual([
      'oooooo',
      'orrrro',
      'orrrro',
      'orrrro',
      'orrrro',
      'oooooo',
    ]);
  });
});

describe('pieces and floors on a canvas', () => {
  beforeEach(() => {
    usePixelCanvas();
  });
  afterEach(() => vi.restoreAllMocks());

  it('copies a sprite onto the board, with an optional flat shadow one pixel down and right', () => {
    const s = sprite(2, 2, (p) => {
      p(0, 0, '#ff0000');
      p(1, 1, '#00ff00');
    });
    const plain = dots();
    blit(plain.put, s, 10, 10);
    expect([...plain.at]).toEqual([
      ['10,10', '#ff0000'],
      ['11,11', '#00ff00'],
    ]);
    const shaded = dots();
    blit(shaded.put, s, 10, 10, '#000000');
    expect(shaded.grid(10, 10, 3, 3, { '#ff0000': 'r', '#00ff00': 'g', '#000000': 's' })).toEqual([
      'r..',
      '.g.',
      '..s',
    ]);
  });

  it('draws a king as a crowned tower with a gold band, and caches each piece', () => {
    const k = tower(12, '#c8372d');
    const ry = Math.max(2, Math.round(12 * 0.22));
    expect([k.width, k.height]).toEqual([12, 3 + 2 * ry + 5]);
    const g = ctxOf(k);
    const cols = Array.from({ length: k.height }, (_, y) => Array.from({ length: 12 }, (_, x) => g.pixel(x, y)));
    expect(cols.flat()).toContain(GOLD);
    // the crown: three points stand above the rim
    const rows = cols.map((r) => r.map((c) => (c ? '#' : '.')).join(''));
    expect(rows.some((r) => /^#+\.+#+\.+#+$/.test(r))).toBe(true);
    // the outline closes it on every side
    expect(
      cols
        .at(-1)!
        .filter(Boolean)
        .every((c) => c === OUTLINE),
    ).toBe(true);
    expect(piece(12, '#c8372d', true)).toBe(piece(12, '#c8372d', true));
    expect(piece(12, '#c8372d', true)).not.toBe(piece(12, '#c8372d', false));
    const man = piece(12, '#c8372d', false);
    expect([man.width, man.height]).toEqual([12, Math.round(12 * 0.64) + 3]);
    expect(ctxOf(man).pixel(6, 0)).toBe(OUTLINE);
  });

  it('sizes the art canvas and its on-screen size', () => {
    const cv = document.createElement('canvas');
    const p = setupArt(cv, 20, 10, 3);
    expect([cv.width, cv.height, cv.style.width, cv.style.height]).toEqual([20, 10, '60px', '30px']);
    p(1, 2, '#123456');
    expect(ctxOf(cv).pixel(1, 2)).toBe('#123456');
  });

  it('paints a wooden floor with dark seams between planks, the same each time', () => {
    const a = document.createElement('canvas');
    paintFloor(a, 81, 40, 2);
    expect([a.width, a.height, a.style.width]).toEqual([41, 20, '82px']);
    const g = ctxOf(a);
    expect(g.painted()).toBe(41 * 20);
    const light = (y: number) => {
      let sum = 0;
      for (let x = 0; x < 41; x++) {
        const c = g.pixel(x, y)!;
        sum += [1, 3, 5].reduce((n, i) => n + Number.parseInt(c.slice(i, i + 2), 16), 0);
      }
      return sum / 41;
    };
    // row 0 is a plank's lit top edge, row 12 the seam under it
    expect(light(12)).toBeLessThan(light(0) * 0.6);
    const b = document.createElement('canvas');
    paintFloor(b, 81, 40, 2);
    const all = (c: HTMLCanvasElement) =>
      Array.from({ length: 20 }, (_, y) => Array.from({ length: 41 }, (_, x) => ctxOf(c).pixel(x, y)).join()).join();
    expect(all(b)).toBe(all(a));
  });
});

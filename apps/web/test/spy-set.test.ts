import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawCard, drawDeck, REAR_ROWS, rearSofa, SPY, SPY_SEATS, spySeats, spySetCanvas } from '../src/art/spy-set';
import { ctxOf, usePixelCanvas } from './pixel-canvas';

/*
 * The หาสายลับ sofa set: its hand-drawn cards and rear sofa (checked pixel by pixel) and how the picture is put together
 * from the LimeZu pieces (the caller draws those; here a stand-in records what it was asked for).
 */

const X = '#343246';
const W = '#fff8ec';
const K = '#c8372d';

beforeEach(() => {
  usePixelCanvas();
});
afterEach(() => vi.restoreAllMocks());

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return { cv, g: cv.getContext('2d')!, px: ctxOf(cv) };
}
/** The picture as rows: X outline, w cream, k red, K dark red, . nothing, ? anything else. */
function rows(px: ReturnType<typeof ctxOf>, x0: number, y0: number, w: number, h: number) {
  const key: Record<string, string> = { [X]: 'X', [W]: 'w', [K]: 'k', '#a62c25': 'K' };
  return Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => {
      const c = px.pixel(x0 + x, y0 + y);
      return c ? (key[c] ?? '?') : '.';
    }).join(''),
  );
}

describe('the cards', () => {
  it('draws the small card back, the big one, and one lying down', () => {
    const { g, px } = canvas(40, 20);
    drawCard(g, 0, 0, false);
    drawCard(g, 10, 0, false, true);
    drawCard(g, 20, 0, true);
    expect(rows(px, 0, 0, 5, 7)).toEqual(['XXXXX', 'XwwwX', 'XwkwX', 'XwkwX', 'XwkwX', 'XwwwX', 'XXXXX']);
    expect(rows(px, 10, 0, 6, 8)).toEqual([
      'XXXXXX',
      'XwwwwX',
      'XwkKwX',
      'XwKkwX',
      'XwkKwX',
      'XwKkwX',
      'XwwwwX',
      'XXXXXX',
    ]);
    expect(rows(px, 20, 0, 7, 5)).toEqual(['XXXXXXX', 'XwwwwwX', 'XwkkkwX', 'XwwwwwX', 'XXXXXXX']);
  });

  it('skews a card by moving its lower half a pixel over, so the edges stay straight', () => {
    const { g, px } = canvas(10, 10);
    drawCard(g, 0, 0, false, false, 1);
    expect(rows(px, 0, 0, 6, 7)).toEqual(['XXXXX.', 'XwwwX.', 'XwkwX.', 'XwkwX.', '.XwkwX', '.XwwwX', '.XXXXX']);
  });

  it('draws a tidy pile with the edge of a second card under it, or a messy pile of three', () => {
    const tidy = canvas(10, 10);
    drawDeck(tidy.g, 0, 0);
    expect(rows(tidy.px, 0, 0, 7, 6)).toEqual(['XXXXXXX', 'XwwwwwX', 'XwkkkwX', 'XwwwwwX', 'XXXXXXX', '.XXXXX.']);
    const messy = canvas(12, 12);
    drawDeck(messy.g, 0, 0, true);
    // three big cards, each a pixel or two from the others: the top one is the last drawn
    expect(rows(messy.px, 0, 0, 9, 10)).toEqual([
      '.XXXXXX..',
      '.XwwwwXX.',
      'XXwkKwXX.',
      'XXwKkwXX.',
      'XXwkKwXX.',
      'XXwKkwXX.',
      'XXwwwwXX.',
      'XXXXXXXX.',
      'XwXXXXXX.',
      'XXXXXX...',
    ]);
  });
});

describe('the rear sofa', () => {
  it('is drawn by hand, row by row, 31 x 24 with see-through gaps, once', () => {
    const cv = rearSofa();
    expect([cv.width, cv.height]).toEqual([31, 24]);
    expect(REAR_ROWS).toHaveLength(24);
    const px = ctxOf(cv);
    for (const [y, row] of REAR_ROWS.entries())
      for (const [x, ch] of [...row].entries()) expect(px.pixel(x, y) === null, `${x},${y}`).toBe(ch === '.');
    expect(px.pixel(0, 0)).toBe('#565972');
    expect(px.pixel(1, 1)).toBe('#8b8bab');
    expect(rearSofa()).toBe(cv);
  });
});

describe('the picture of the set', () => {
  function recorder() {
    const asked: unknown[][] = [];
    const draw = vi.fn((_g: CanvasRenderingContext2D, ...rest: unknown[]) => {
      asked.push(rest);
    });
    return { draw, asked };
  }
  /** The table's top-left corner in the picture, and where seat 0's card lies on it. */
  const TABLE = { x: 25, y: 26 };
  const CARD0 = { x: TABLE.x + 11, y: TABLE.y + 1 };

  it('asks for the sofas and the stretched table, and puts the rear sofa over them', () => {
    const { draw, asked } = recorder();
    const c = spySetCanvas(draw, 'all', 0);
    expect([c.width, c.height]).toEqual([SPY.w, SPY.h]);
    expect(asked).toEqual([
      ['sofa-dark', 31, 24],
      ['table-wood', 25, 56, false, 44, 30],
      ['sofa-light-grey', 0, 61, true],
      ['sofa-light-grey', 72, 61],
    ]);
    // the rear sofa stands at the bottom, in the middle
    expect(ctxOf(c).pixel(31, SPY.h - 24)).toBe('#565972');
  });

  it('draws a card in front of each seat that has one', () => {
    const none = spySetCanvas(recorder().draw, 'back', 0);
    const first = spySetCanvas(recorder().draw, 'back', 1);
    expect(ctxOf(none).pixel(CARD0.x, CARD0.y)).toBeNull();
    expect(rows(ctxOf(first), CARD0.x, CARD0.y, 6, 2)).toEqual(['XXXXXX', 'XwwwwX']);
    // all eight seats: eight more cards than none
    const all = spySetCanvas(recorder().draw, 'back', 0xff);
    expect(ctxOf(all).painted() - ctxOf(none).painted()).toBe(8 * 6 * 8);
  });

  it('draws only the rear sofa for the front layer, and everything but it for the back layer', () => {
    const front = recorder();
    const f = spySetCanvas(front.draw, 'front', 0);
    expect(front.draw).not.toHaveBeenCalled();
    expect(ctxOf(f).painted()).toBe(REAR_ROWS.join('').replaceAll('.', '').length);
    const back = spySetCanvas(recorder().draw, 'back', 0);
    expect(ctxOf(back).pixel(31, SPY.h - 24)).toBeNull();
  });

  it('keeps each picture, by layer and cards (the front layer has no cards)', () => {
    const draw = recorder().draw;
    const a = spySetCanvas(draw, 'all', 5);
    expect(spySetCanvas(draw, 'all', 5)).toBe(a);
    expect(spySetCanvas(draw, 'all', 5 + 256)).toBe(a);
    expect(spySetCanvas(draw, 'all', 4)).not.toBe(a);
    expect(spySetCanvas(draw, 'front', 7)).toBe(spySetCanvas(draw, 'front', 0));
  });

  it('keeps at most 32 pictures, dropping the oldest', () => {
    const draw = recorder().draw;
    const first = spySetCanvas(draw, 'back', 100);
    for (let m = 101; m < 140; m++) spySetCanvas(draw, 'back', m);
    expect(spySetCanvas(draw, 'back', 139)).toBe(spySetCanvas(draw, 'back', 139));
    expect(spySetCanvas(draw, 'back', 100)).not.toBe(first);
  });
});

describe('the seats', () => {
  it('are eight, two per sofa, each inside the picture', () => {
    const seats = spySeats({ x: 0, y: SPY.h });
    expect(seats).toHaveLength(SPY_SEATS);
    expect(seats.map((s) => s.seat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(seats.map((s) => s.dir)).toEqual(['down', 'down', 'up', 'up', 'right', 'right', 'left', 'left']);
    for (const s of seats) {
      const [x, y, w, h] = s.box;
      expect(x >= 0 && y >= 0 && x + w <= SPY.w && y + h <= SPY.h, `seat ${s.seat}`).toBe(true);
    }
  });
});

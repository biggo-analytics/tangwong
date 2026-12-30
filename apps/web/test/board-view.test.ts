import { describe, expect, it } from 'vitest';
import { paintScene, placeOf } from '../src/art/board-view';
import { COLORS, colColor, labelStyle } from '../src/ui/tasks/data';
import { GROUNDS } from '../src/ui/tasks/tools/kit';

const same = (a: Uint32Array, b: Uint32Array) => a.length === b.length && a.every((v, i) => v === b[i]);

describe('the view of a board', () => {
  it('is the same place for the same board, and another one for another', () => {
    const [color] = GROUNDS[0];
    const mine = paintScene(140, 46, color, '12', false);
    expect(same(mine, paintScene(140, 46, color, '12', false))).toBe(true);
    expect(same(mine, paintScene(140, 46, color, '13', false))).toBe(false);
    expect(same(mine, paintScene(140, 46, color, '12', true))).toBe(false);
  });

  it('knows a place for every colour a board can have', () => {
    expect(GROUNDS.map(([color]) => placeOf(color))).toEqual([
      'rice',
      'sea',
      'temple',
      'dusk',
      'gold',
      'lake',
      'city',
      'gold',
      'sea',
      'rice',
      'bloom',
      'city',
    ]);
    // boards from Trello bring colours of their own, and an old one may have none
    for (const color of ['', '#000', '#fff', '#0079bf', '#cd5a91', 'rebeccapurple'])
      expect(placeOf(color)).toBeTruthy();
  });

  it('covers the whole picture at any size, by day and by night', () => {
    for (const [color] of GROUNDS)
      for (const night of [false, true])
        for (const [w, h] of [
          [1, 1],
          [36, 27],
          [160, 281],
        ] as const)
          expect(paintScene(w, h, color, 'x', night).every((v) => v >>> 24 === 255)).toBe(true);
  });
});

describe('the colours on a board', () => {
  const lum = (rgb: string) => {
    const [r = 0, g = 0, b = 0] = (rgb.match(/\d+/g) ?? []).map((v) => {
      const c = Number(v) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };

  it('keeps the name of a label readable on every colour, by day and by night', () => {
    for (const color of [...COLORS, '#fff', '#000000', '#ffff00', '#7f7f7f', '#00f', 'no colour']) {
      const s = labelStyle(color);
      expect(contrast(s['--lb-day']!, s['--lb-ink']!), `${color} by day`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(s['--lb-night']!, s['--lb-lit']!), `${color} by night`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('gives a column its own colour, or the one of its stage', () => {
    const col = { id: '1', name: 'x', pos: 'a', color: '', lim: 0, stage: '', kind: 'doing', watch: false } as const;
    expect(colColor({ ...col })).toBe('#e9a23b');
    expect(colColor({ ...col, color: '#123456' })).toBe('#123456');
    expect(colColor(undefined)).toBe('#5b6472');
  });
});

import { pieces, url } from 'virtual:spy-pieces';
import { expect, test } from 'vitest';
// @ts-expect-error plain ESM helper without types
import { decodePng } from '../scripts/icons.mjs';
import { DRAWN_IDS, drawnPixels } from '../src/art/spy-drawn';

test('the generated Spy sheet preserves every hand-drawn pixel, including the outline margin', () => {
  expect(url).toMatch(/^data:image\/png;base64,/);
  const { w, h, px } = decodePng(Buffer.from(url.split(',')[1]!, 'base64'));
  expect(Object.keys(pieces).sort()).toEqual([...DRAWN_IDS].sort());
  const occupied = new Uint8Array(w * h);
  for (const id of DRAWN_IDS) {
    const [x, y, width, height] = pieces[id]!;
    const source = drawnPixels(id);
    expect([width, height]).toEqual([source.width, source.height]);
    expect(x + width).toBeLessThanOrEqual(w);
    expect(y + height).toBeLessThanOrEqual(h);
    const cropped = Buffer.alloc(width * height * 4);
    for (let row = 0; row < height; row++) {
      const start = (y + row) * w + x;
      expect(occupied.subarray(start, start + width).includes(1)).toBe(false);
      occupied.fill(1, start, start + width);
      px.copy(cropped, row * width * 4, start * 4, (start + width) * 4);
    }
    expect(cropped.equals(source.data), id).toBe(true);
  }
});

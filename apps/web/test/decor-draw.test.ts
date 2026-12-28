import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SET } from '../src/art/board-set';
import {
  DECOR_BY_ID,
  type DecorItem,
  decorAs,
  decorFrame,
  decorSolid,
  decorSolids,
  decorStyle,
  drawDecor,
  drawDecorPart,
  loadDecor,
  ownImage,
  stretchCanvas,
  treeImage,
} from '../src/art/decor';
import { SPY } from '../src/art/spy-set';
import { type Call, ctxOf, usePixelCanvas } from './pixel-canvas';

/*
 * Drawing placed furniture: which picture is cut from where and put where (mirrored, turned, animated, stretched,
 * a picture file of its own, a growing tree, a whole board-game set). Images stand in as plain objects; the target
 * canvas remembers every call.
 */

/** An image as the drawing code sees it: loaded (complete, with a size) or not yet. */
class FakeImage {
  static made: FakeImage[] = [];
  src = '';
  complete = false;
  naturalWidth = 0;
  naturalHeight = 0;
  onload?: () => void;
  onerror?: () => void;
  constructor() {
    FakeImage.made.push(this);
  }
  loaded(w: number, h: number) {
    Object.assign(this, { complete: true, naturalWidth: w, naturalHeight: h });
    return this;
  }
}
const atlas = new FakeImage().loaded(1024, 2048) as unknown as HTMLImageElement;

const item = (over: Partial<DecorItem>): DecorItem => ({
  id: 'test-piece',
  th: 'ของทดสอบ',
  en: 'test piece',
  cat: 'deco',
  kind: 'stand',
  x: 100,
  y: 200,
  w: 16,
  h: 24,
  ...over,
});

let g: ReturnType<typeof ctxOf>;
const ops = (calls: Call[] = g.calls) =>
  calls.map((c) => [c.op, ...c.args.map((a) => (typeof a === 'object' ? 'img' : a))]);

beforeEach(() => {
  usePixelCanvas();
  vi.stubGlobal('Image', FakeImage);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 200;
  g = ctxOf(cv);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const draw = (d: DecorItem, ...rest: unknown[]) =>
  (drawDecor as (...a: unknown[]) => void)(g, atlas, d, 10, 50, ...rest);

describe('drawing a piece from the atlas', () => {
  it('puts its picture with the bottom-left corner on the spot', () => {
    draw(item({}));
    expect(ops()).toEqual([['drawImage', 'img', 100, 200, 16, 24, 10, 26, 16, 24]]);
  });

  it('mirrors it within the same box', () => {
    draw(item({}), 0, true);
    expect(ops()).toEqual([
      ['save'],
      ['translate', 26, 26],
      ['scale', -1, 1],
      ['drawImage', 'img', 100, 200, 16, 24, 0, 0, 16, 24],
      ['restore'],
    ]);
  });

  it('draws the picture of the turn, and the frame of an animation', () => {
    const d = item({ turns: [{ x: 300, y: 10, w: 20, h: 12 }], anim: { frames: 3, ms: 100 } });
    draw(d, 1);
    draw(d, 2, false, undefined, undefined, undefined, 2);
    expect(ops()).toEqual([
      ['drawImage', 'img', 300, 10, 20, 12, 10, 38, 20, 12],
      ['drawImage', 'img', 132, 200, 16, 24, 10, 26, 16, 24],
    ]);
    expect([0, 99, 100, 250, 300].map((t) => decorFrame(d, t))).toEqual([0, 0, 1, 2, 0]);
    expect(decorFrame(item({}), 12345)).toBe(0);
  });

  it('draws part of a picture again over a sleeper: rows from the top cut off, or the first columns', () => {
    const d = item({});
    drawDecorPart(g as never, atlas, d, 10, 50, 0, false, { rows: 10 });
    drawDecorPart(g as never, atlas, d, 10, 50, 0, false, { cols: 5 });
    drawDecorPart(g as never, atlas, d, 10, 50, 0, true, { rows: 20, cols: 6 });
    // nothing left to draw
    drawDecorPart(g as never, atlas, d, 10, 50, 0, false, { rows: 30 });
    drawDecorPart(g as never, atlas, d, 10, 50, 0, false, { cols: 0 });
    expect(ops()).toEqual([
      ['drawImage', 'img', 100, 210, 16, 14, 10, 36, 16, 14],
      ['drawImage', 'img', 100, 200, 5, 24, 10, 26, 5, 24],
      ['save'],
      ['translate', 26, 46],
      ['scale', -1, 1],
      ['drawImage', 'img', 100, 220, 6, 4, 0, 0, 6, 4],
      ['restore'],
    ]);
  });
});

describe('pieces with a picture file of their own', () => {
  it('loads the file once and draws nothing until it is there', () => {
    const fan = DECOR_BY_ID.get('legacy-fan')!;
    const im = ownImage(fan) as unknown as FakeImage;
    expect(im.src).toBe(fan.own!.src);
    expect(ownImage(fan)).toBe(im);
    expect(ownImage(item({}))).toBeNull();
    draw(fan);
    expect(g.calls).toEqual([]);
    im.loaded(32, 26);
    // the second frame of the fan sits right of the first in its file
    draw(fan, 0, false, undefined, undefined, undefined, 1);
    expect(ops()).toEqual([['drawImage', 'img', 16, 0, 16, 26, 10, 24, 16, 26]]);
    expect(g.calls[0]!.args[0]).toBe(im);
  });
});

describe('growing trees', () => {
  it('draw the picture of their stage once it has loaded, standing on the spot or mirrored', () => {
    const tree = decorAs(DECOR_BY_ID.get('tree-round')!, 0, 0);
    expect(tree.stage).toBe(1);
    const im = treeImage('oak-green', 1) as unknown as FakeImage;
    expect(treeImage('oak-green', 1)).toBe(im);
    expect(treeImage('pine-green', 1)).not.toBe(im);
    draw(tree);
    expect(g.calls).toEqual([]);
    im.loaded(62, 65);
    draw(tree);
    draw(tree, 0, true);
    expect(ops()).toEqual([
      ['drawImage', 'img', 10, -15],
      ['save'],
      ['translate', 72, -15],
      ['scale', -1, 1],
      ['drawImage', 'img', 0, 0],
      ['restore'],
    ]);
  });

  it('a tree of a chosen size shows the stage of its turn, the full tree first', () => {
    const sized = DECOR_BY_ID.get('tree-pine-sized')!;
    const full = (treeImage('pine-green', 4) as unknown as FakeImage).loaded(66, 94);
    const small = (treeImage('pine-green', 2) as unknown as FakeImage).loaded(54, 74);
    draw(sized, 0);
    draw(sized, 2);
    expect(g.calls.map((c) => c.args[0])).toEqual([full, small]);
  });

  it('blocks walking only at the trunk', () => {
    const tree = DECOR_BY_ID.get('tree-round')!;
    expect(decorSolids(tree, 100, 200)).toEqual([[100 + (tree.w >> 1) - 6, 196, 12, 4]]);
  });
});

describe('stretched tables', () => {
  const table = () => DECOR_BY_ID.get('table-wood')!;

  it('are drawn at their own size from a 9-slice picture, kept for next time', () => {
    draw(table(), 0, false, 60, 40);
    const [call] = g.calls;
    const c = call!.args[0] as HTMLCanvasElement;
    expect([c.width, c.height]).toEqual([60, 40]);
    expect(call!.args.slice(1)).toEqual([10, 10]);
    expect(stretchCanvas(atlas, table(), 60, 40)).toBe(c);
    expect(stretchCanvas(atlas, table(), 61, 40)).not.toBe(c);
  });

  it('keep the corners as drawn and cover the rest exactly once with tiles from the middle', () => {
    const d = table();
    const c = stretchCanvas(atlas, d, 70, 45);
    const parts = ctxOf(c)
      .calls.filter((x) => x.op === 'drawImage')
      .map((x) => x.args.slice(1) as number[]);
    // the four corners: 8 px wide, 8 rows on top and the 6-row front edge with the legs below
    expect(parts.slice(0, 4)).toEqual([
      [d.x, d.y, 8, 8, 0, 0, 8, 8],
      [d.x + d.w - 8, d.y, 8, 8, 62, 0, 8, 8],
      [d.x, d.y + d.h - 6, 8, 6, 0, 39, 8, 6],
      [d.x + d.w - 8, d.y + d.h - 6, 8, 6, 62, 39, 8, 6],
    ]);
    const hits = new Uint8Array(70 * 45);
    for (const [sx, sy, w, h, dx, dy, dw, dh] of parts) {
      expect([w, h]).toEqual([dw, dh]);
      // every piece is cut from inside the table's own picture
      expect(sx! >= d.x && sx! + w! <= d.x + d.w && sy! >= d.y && sy! + h! <= d.y + d.h).toBe(true);
      for (let y = dy!; y < dy! + dh!; y++) for (let x = dx!; x < dx! + dw!; x++) hits[y * 70 + x]! += 1;
    }
    expect(hits.every((n) => n === 1)).toBe(true);
  });

  it('as a non-stretch size, or without a size, draw the plain picture', () => {
    draw(table());
    expect(ops()).toEqual([['drawImage', 'img', table().x, table().y, 46, 39, 10, 11, 46, 39]]);
  });

  it('mirror the stretched picture', () => {
    draw(table(), 0, true, 60, 40);
    expect(ops().map((o) => o[0])).toEqual(['save', 'translate', 'scale', 'drawImage', 'restore']);
    expect(ops()[1]).toEqual(['translate', 70, 10]);
  });
});

describe('board-game sets', () => {
  it('draw the whole set as one picture standing on the spot', () => {
    draw(DECOR_BY_ID.get('board-chess')!);
    const [call] = g.calls;
    const c = call!.args[0] as HTMLCanvasElement;
    expect([c.width, c.height]).toEqual([SET.w, SET.h]);
    expect(call!.args.slice(1)).toEqual([10, 50 - SET.h]);
  });

  it('draw the spy set from its LimeZu pieces in the atlas', () => {
    draw(DECOR_BY_ID.get('spy-set')!, 0, false, undefined, undefined, { cards: 3, layer: 'back' });
    const [call] = g.calls;
    const c = call!.args[0] as HTMLCanvasElement;
    expect([c.width, c.height]).toEqual([SPY.w, SPY.h]);
    expect(call!.args.slice(1)).toEqual([10, 50 - SPY.h]);
    const sofa = DECOR_BY_ID.get('sofa-dark')!;
    const inner = ctxOf(c).calls.filter((x) => x.op === 'drawImage' && x.args[0] === atlas);
    expect(inner.map((x) => x.args.slice(1, 5))).toContainEqual([sofa.x, sofa.y, sofa.w, sofa.h]);
  });
});

describe('what blocks walking', () => {
  it('a piece with feet blocks each of them, and its box is round all of them', () => {
    const d = item({
      feet: [
        [3, 13, 24, 12],
        [0, 5, 2, 5],
      ],
    });
    expect(decorSolids(d, 100, 200)).toEqual([
      [103, 187, 24, 12],
      [100, 195, 2, 5],
    ]);
    expect(decorSolid(d, 100, 200)).toEqual([100, 187, 27, 13]);
    // an empty list blocks nothing
    expect(decorSolid(item({ feet: [] }), 100, 200)).toBeNull();
    expect(decorSolids(item({ kind: 'floor' }), 100, 200)).toEqual([]);
  });

  it('a stretched table blocks its own width and all but its back rows', () => {
    expect(decorSolid(DECOR_BY_ID.get('table-wood')!, 0, 100, 0, 80, 30)).toEqual([0, 76, 80, 24]);
  });
});

describe('catalog tiles', () => {
  it('show atlas pieces, own pictures and trees at a whole-pixel scale', () => {
    expect(decorStyle(item({}), 2)).toMatchObject({
      width: '32px',
      height: '48px',
      backgroundPosition: '-200px -400px',
      imageRendering: 'pixelated',
    });
    expect(decorStyle(item({}), 2).backgroundImage).toMatch(/^url\(.+\.png\)$/);
    const fan = DECOR_BY_ID.get('legacy-fan')!;
    expect(decorStyle(fan, 3)).toMatchObject({
      backgroundImage: `url(${fan.own!.src})`,
      backgroundSize: '96px 78px',
      width: '48px',
    });
    const tree = DECOR_BY_ID.get('tree-pine')!;
    expect(decorStyle(tree, 1)).toMatchObject({ width: `${tree.w}px`, backgroundSize: '100% 100%' });
  });
});

describe('the decor atlas', () => {
  it('loads once; a board-set tile has no picture until it has loaded; a failed load can be tried again', async () => {
    FakeImage.made = [];
    const chess = DECOR_BY_ID.get('board-chess')!;
    const a = loadDecor();
    expect(loadDecor()).toBe(a);
    expect(FakeImage.made).toHaveLength(1);
    FakeImage.made[0]!.onerror!();
    await expect(a).rejects.toThrow('decor atlas missing');
    expect(decorStyle(chess, 2)).toMatchObject({ width: `${SET.w * 2}px`, backgroundImage: 'none' });

    const b = loadDecor();
    expect(FakeImage.made).toHaveLength(2);
    FakeImage.made[1]!.loaded(1024, 2048).onload!();
    await expect(b).resolves.toBe(FakeImage.made[1]);
    const style = decorStyle(chess, 2);
    expect(style.backgroundImage).toMatch(/^url\(data:/);
    // made once per piece
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL');
    expect(decorStyle(chess, 3).backgroundImage).toBe(style.backgroundImage);
    expect(spy).not.toHaveBeenCalled();
    expect(decorStyle(DECOR_BY_ID.get('spy-set')!, 1).backgroundImage).toMatch(/^url\(data:/);
  });
});

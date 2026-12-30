// The pictures of a house's areas for their window (ADR 0053): the real ground, first house and furniture, painted once.
import { type AreaFloor, type Decor, derive, type Layout } from '@tangwong/protocol';
import { areaLayout } from '@tangwong/protocol/area-ground';
import * as A from '../art/art.js';
import {
  DECOR_BY_ID,
  type DecorItem,
  decorAs,
  decorLoaded,
  drawDecor,
  drawOrder,
  ensurePacks,
  loadDecor,
  ownImage,
} from '../art/decor';
import { mode } from '../lib/store';
import { DOOR_POST, type Door, drawGate, drawSign } from '../world/area-door';
import { loadRooms, paintPlots } from '../world/layout';

type Piece = Pick<Decor, 'item' | 'x' | 'y'> & Partial<Decor>;
type Put = { p: Piece; d: DecorItem };

/** What a picture shows: a map, and what stands on it. */
export interface Scene {
  layout: Layout;
  pieces: readonly Piece[];
  /** The map version of the first house, on the picture of the house itself. */
  ver?: string;
  /** The side its door is on: a gate stands in the middle of that edge, unless a piece does. */
  gate?: Door['side'];
}

export interface Picture {
  cv: HTMLCanvasElement;
  /** The map px at its top left, and how many of its own px one map px takes. */
  x: number;
  y: number;
  k: number;
  /** The colour around the land. */
  around: string;
  door: Door | null;
}

/** The most px a picture keeps: a very large house is painted smaller. */
const MOST = 6e6;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** How many of these pieces still wait for their picture. (Asking for one starts its load, so all are asked.) */
const missing = (puts: readonly Put[]) => puts.filter(({ d, p }) => !decorLoaded(d, p.turn, p.w, p.h)).length;

let line: Promise<unknown> = Promise.resolve();

/**
 * Paint a scene at map size, for `show`, until that says no. On a slow line it gets the ground with what is there first,
 * and the scene again as more of its pieces come. Several asked for at once are painted one by one, with a breath in between.
 */
export async function paintScene(s: Scene, show: (pic: Picture) => boolean): Promise<void> {
  const [rooms, atlas] = await Promise.all([
    loadRooms().catch(() => null),
    loadDecor().catch(() => null),
    ensurePacks([...s.pieces.map((p) => p.item), ...(s.gate ? [DOOR_POST] : [])]).catch(() => {}),
    A.lawnReady,
  ]);
  const puts = s.pieces.flatMap((p): Put[] => {
    const d = DECOR_BY_ID.get(p.item);
    return d ? [{ p, d: decorAs(d, p.at) }] : [];
  });
  const post = s.gate && DECOR_BY_ID.get(DOOR_POST);
  const all = post ? [...puts, { d: post, p: { item: post.id, x: 0, y: 0 } }] : puts;
  let left = missing(all);
  for (let i = 0; left && i < 4; i++) {
    await wait(100);
    left = missing(all);
  }
  for (let tries = 0; ; ) {
    const mine = line.then(() => wait(0)).then(() => paint(s, puts, rooms, atlas));
    line = mine.catch(() => {});
    if (!show(await mine) || !left) return;
    const before = left;
    while (left === before) {
      if (++tries > 150) return;
      await wait(200);
      left = missing(all);
    }
  }
}

function paint(s: Scene, puts: readonly Put[], rooms: HTMLImageElement | null, atlas: HTMLImageElement | null) {
  const geo = derive(s.layout);
  const { x0, y0, x1, y1 } = geo.bounds;
  const k = Math.min(1, Math.sqrt(MOST / ((x1 - x0) * (y1 - y0))));
  const cv = A.mk(Math.ceil((x1 - x0) * k), Math.ceil((y1 - y0) * k));
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = k < 1;
  g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  const was = { ver: A.MAP.ver, fused: A.MAP.fused };
  // the first house is drawn from the current map. Out in an area that is another one: there and back in this one step.
  if (s.ver) A.useMap(s.ver, s.layout.fuse);
  const bare = s.ver === undefined || A.MAP.fused || !A.MAP.base;
  const around =
    (bare && A.finish.fusedOutside?.[mode.value]) || (s.layout.land.length ? A.finish.outside : A.lawnColor());
  let door: Door | null = null;
  try {
    if (s.ver) g.drawImage(A.STATIC, 0, 0);
    for (const q of paintPlots(s.layout, geo, rooms)) g.drawImage(q.cv, q.x, q.y);
    const put = ({ d, p }: Put) => atlas && drawDecor(g, atlas, d, p.x, p.y, p.turn, p.flip, p.w, p.h);
    for (const q of puts) if (q.d.kind === 'floor') put(q);
    if (s.gate) {
      const x = s.gate === 'w' ? x0 + 8 : s.gate === 'e' ? x1 - 8 : (x0 + x1) / 2;
      const y = s.gate === 'n' ? y0 + 8 : s.gate === 's' ? y1 - 8 : (y0 + y1) / 2;
      const inWay = puts.some(({ d, p }) => p.x < x + 24 && p.x + d.w > x - 24 && p.y > y - 24 && p.y - d.h < y + 24);
      if (!inWay) {
        door = { x, y, side: s.gate, area: 0 };
        const post = DECOR_BY_ID.get(DOOR_POST);
        const img = post && ownImage(post);
        drawGate(g, door, img ? { img, x: post.x, y: post.y, w: post.w, h: post.h } : null, () => false);
      }
    }
    const stand: { o: number; draw: () => void }[] = puts
      .filter((q) => q.d.kind !== 'floor')
      .map((q) => ({ o: drawOrder(q.d, q.p), draw: () => put(q) }));
    if (s.ver) for (const q of A.PROPS) stand.push({ o: q.y, draw: () => q.draw(g, 0) });
    for (const q of stand.sort((a, b) => a.o - b.o)) q.draw();
  } finally {
    if (s.ver) A.useMap(was.ver, was.fused);
  }
  return { cv, x: x0, y: y0, k, around, door } satisfies Picture;
}

/** Fit a picture into its box on the page: all of it, or (`fill`) as much as covers the box. `sign` names what is behind its door. */
export function showPicture(el: HTMLCanvasElement, pic: Picture, o: { fill?: boolean; sign?: string }) {
  const r = Math.min(3, window.devicePixelRatio || 1);
  const W = Math.round(el.clientWidth * r);
  const H = Math.round(el.clientHeight * r);
  const g = W && H ? el.getContext('2d') : null;
  if (!g) return;
  el.width = W;
  el.height = H;
  let src = pic.cv;
  const sx = W / src.width;
  const sy = H / src.height;
  // (a box of nearly the same shape is covered too: no hairline of the surroundings along one edge)
  const S = o.fill || Math.abs(sx / sy - 1) < 0.02 ? Math.max(sx, sy) : Math.min(sx, sy);
  const w = src.width * S;
  const h = src.height * S;
  // half by half: made small in one step, the thin lines of a large house would break up
  while (src.width > w * 2) {
    const half = A.mk(Math.ceil(src.width / 2), Math.ceil(src.height / 2));
    half.getContext('2d')!.drawImage(src, 0, 0, half.width, half.height);
    src = half;
  }
  const x = Math.round((W - w) / 2);
  const y = Math.round((H - h) / 2);
  g.fillStyle = pic.around;
  g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, x, y, w, h);
  if (!o.sign || !pic.door) return;
  const px = S * pic.k;
  const view = { x0: pic.x, y0: pic.y, x1: pic.x + w / px, y1: pic.y + h / px };
  const sign = { icon: 'house', name: o.sign, people: 0, note: '' } as const;
  drawSign(g, pic.door, sign, { S: px, ox: pic.x * px - x, oy: pic.y * px - y, k: r, view, walled: () => false });
}

/** A strip of a floor's real tiles, for the choice of floors. */
export const floorScene = (floor: AreaFloor): Scene => ({
  layout: { ...areaLayout({ size: 's', floor, kind: 'empty' }), land: [{ id: 1, x: 0, y: 0, w: 5, h: 3 }] },
  pieces: [],
});

// Pictures of the ready-made rooms (prefab.ts): the room as it will look once placed, painted from the same atlases
// the map uses (floor, walls, door, furniture). The build panel shows them as thumbnails and the map as the ghost.
import {
  derive,
  type Layout,
  PLANS,
  type PlanRoom,
  PREFABS,
  type Prefab,
  type PrefabPiece,
  planPiecesOf,
  prefabById,
  prefabWalls,
  TILE,
  type TileRect,
} from '@tangwong/protocol';
import * as A from '../art/art.js';
import { DECOR_BY_ID, drawDecor, loadDecor, TOP_BIAS } from '../art/decor';
import { loadRooms, paintPlots } from './layout';

const cache = new Map<string, HTMLCanvasElement>();
let warm: Promise<void> | null = null;

/** The room's own size in px (the footprint). */
export const prefabSize = (p: Prefab) => ({ w: p.w * TILE, h: p.h * TILE });

function build(
  p: Prefab,
  rooms: HTMLImageElement | null,
  decor: HTMLImageElement | null,
  own: { doors: TileRect[]; pieces: PrefabPiece[] } = { doors: p.doors, pieces: p.pieces },
): HTMLCanvasElement {
  // a scratch house: one plot exactly under the room, so the plot's canvas is the room's footprint
  const [ox, oy] = [100, 100];
  const rect = { x: ox, y: oy, w: p.w, h: p.h };
  const layout: Layout = {
    ver: 1,
    land: [{ id: 1, ...rect }],
    rooms: [{ id: 1, name: p.name, ...rect, floor: p.floor, wall: p.wall }],
    corridors: [],
    walls: prefabWalls(p, ox, oy).map((w, i) => ({ id: i + 1, ...w })),
    doors: own.doors.map((d, i) => ({ id: i + 1, x: d.x + ox, y: d.y + oy, w: d.w, h: d.h })),
  };
  const [plot] = paintPlots(layout, derive(layout), rooms);
  const cv = A.mk(p.w * TILE, p.h * TILE);
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (plot) g.drawImage(plot.cv, 0, 0);
  if (decor) {
    // flat and hung pieces first, then standing pieces from back to front (a piece that stands on another comes after it)
    const order = own.pieces.map((q, i) => ({ q, i, key: q.dy + (DECOR_BY_ID.get(q.item)?.top ? TOP_BIAS : 0) }));
    const rank = (k: string) => (k === 'stand' ? 1 : 0);
    order.sort((a, b) => rank(a.q.kind) - rank(b.q.kind) || (a.q.kind === 'stand' ? a.key - b.key : 0) || a.i - b.i);
    for (const { q } of order) {
      const d = DECOR_BY_ID.get(q.item);
      if (d) drawDecor(g, decor, d, q.dx, q.dy, q.turn ?? 0, !!q.flip);
    }
  }
  return cv;
}

/** Load the atlases once and paint every template. Never rejects: without the packs the rooms are flat colours. */
const planKey = (r: PlanRoom) =>
  `${r.prefab}|${(r.doors ?? []).map((d) => `${d.x},${d.y},${d.w},${d.h}`).join(';')}|${(r.without ?? []).join(',')}`;
function buildPlanRoom(r: PlanRoom, rooms: HTMLImageElement | null, decor: HTMLImageElement | null) {
  const p = prefabById(r.prefab)!;
  const doors = r.doors ?? p.doors;
  return build(p, rooms, decor, { doors, pieces: planPiecesOf(p, doors).filter((q) => !r.without?.includes(q.item)) });
}

export function prefabArtReady(): Promise<void> {
  warm ??= Promise.allSettled([loadRooms(), loadDecor()]).then(([r, d]) => {
    const rooms = r.status === 'fulfilled' ? r.value : null;
    const decor = d.status === 'fulfilled' ? d.value : null;
    for (const p of PREFABS) cache.set(p.id, build(p, rooms, decor));
    for (const pr of PLANS.flatMap((x) => x.rooms))
      if (pr.doors || pr.without) cache.set(planKey(pr), buildPlanRoom(pr, rooms, decor));
  });
  return warm;
}

/** A template's picture, or null while the atlases are still loading (the call starts the loading). */
export function prefabArt(p: Prefab): HTMLCanvasElement | null {
  const hit = cache.get(p.id);
  if (hit) return hit;
  void prefabArtReady();
  return null;
}

/** A plan room's picture: the template's own, or (doors moved by the plan) one with the plan's doors and pieces. */
export function planRoomArt(r: PlanRoom): HTMLCanvasElement | null {
  const p = prefabById(r.prefab);
  if (!p) return null;
  if (!r.doors && !r.without) return prefabArt(p);
  const hit = cache.get(planKey(r));
  if (hit) return hit;
  void prefabArtReady();
  return null;
}

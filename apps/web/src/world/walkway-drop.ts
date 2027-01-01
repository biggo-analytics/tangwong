// The walkway check of walkway.ts on the house's own pieces, and its marks on the map. Loaded on the first drop.

import type { Derived } from '@tangwong/protocol';
import { setSeats } from '../art/board-set';
import { DECOR_BY_ID, decorAs, decorNow, decorPic, decorSolids, decorUse } from '../art/decor';
import { gameSeats } from '../art/game-set';
import { spySeats } from '../art/spy-set';
import { doorSolids, OPEN_LAST, type Rect, widthOf } from './auto-door';
import type { PlacedDecor } from './engine';
import { seatSlots } from './seat';
import { checkWalkway, nearestOpenSpot, type WalkMap, type WalkPiece, type WalkResult } from './walkway';

export interface WalkScene {
  geo: Pick<Derived, 'bounds' | 'isLand' | 'solids' | 'autoDoors'>;
  /** The first house's own walls, and the doorways between them. */
  walls: readonly Rect[];
  doorways: readonly (Rect | null | undefined)[];
  start: { x: number; y: number };
  /** Pieces that are not where the list says (a car being driven). */
  away: ReadonlySet<number>;
}

export function walkMap({ geo, walls, doorways, start }: WalkScene): WalkMap {
  const open = geo.autoDoors.map((a) => ({ ...a, f: OPEN_LAST, empty: 0 }));
  return {
    bounds: geo.bounds,
    isLand: geo.isLand,
    walls: [...walls, ...geo.solids, ...open.flatMap(doorSolids)],
    doors: [
      ...open.map((d) => ({
        id: `door:${d.px},${d.top}`,
        rect: [d.px, d.top, widthOf(d), 32] as Rect,
        axis: d.side === 'n' || d.side === 's' ? ('ns' as const) : ('we' as const),
      })),
      ...doorways.flatMap((r) =>
        r ? [{ id: `door:${r[0]},${r[1]}`, rect: r, axis: r[2] >= r[3] ? ('ns' as const) : ('we' as const) }] : [],
      ),
    ],
    start,
  };
}

export function walkPiece(p: PlacedDecor): WalkPiece {
  const base = DECOR_BY_ID.get(p.item);
  const d = base && decorAs(base, p.at ?? decorNow());
  if (!d) return { solids: [], seats: [] };
  const solids = decorSolids(d, p.x, p.y, p.turn, p.w, p.h);
  // a board-game or game set: one box for each chair
  const set = d.boardSet === 'spy' ? spySeats(p) : d.boardSet ? setSeats(p) : d.gameSet && gameSeats(d.gameSet, d.h, p);
  if (set) return { solids, seats: set.map((s) => ({ id: `${p.id}:${s.seat}`, rect: s.box })) };
  if (decorUse(d) !== 'sit') return { solids, seats: [] };
  const pic = decorPic(d, p.turn);
  // what one walks up to: the part that blocks, or the foot of the picture for a seat one walks over
  const xs = solids.length ? solids : [[p.x, p.y - 6, pic.w, 6] as Rect];
  const x = Math.min(...xs.map((r) => r[0]));
  const y = Math.min(...xs.map((r) => r[1]));
  const rect: Rect = [x, y, Math.max(...xs.map((r) => r[0] + r[2])) - x, Math.max(...xs.map((r) => r[1] + r[3])) - y];
  const n = seatSlots(p, pic, 'down', d.swing ?? 1).length;
  return { solids, seats: [{ id: `${p.id}`, rect, n }] };
}

const pieces = (scene: WalkScene, list: readonly PlacedDecor[]) =>
  list.filter((p) => !scene.away.has(p.id)).map(walkPiece);

export const checkDrop = (
  scene: WalkScene,
  before: readonly PlacedDecor[],
  after: readonly PlacedDecor[],
): WalkResult => checkWalkway(walkMap(scene), pieces(scene, before), pieces(scene, after));

/** The nearest spot for `piece` that the house allows (`may`) and that closes nothing that was open before. */
export const openSpot = (
  scene: WalkScene,
  before: readonly PlacedDecor[],
  after: readonly PlacedDecor[],
  piece: PlacedDecor,
  may: (x: number, y: number) => boolean,
) =>
  nearestOpenSpot(
    walkMap(scene),
    pieces(scene, before),
    pieces(
      scene,
      after.filter((p) => p.id !== piece.id),
    ),
    piece,
    (x, y) => (may(x, y) ? walkPiece({ ...piece, x, y }) : null),
  );

/** The floor that is gone (hatched red), the way that is gone (dashed) and a cross on every door and seat cut off. */
export function drawWalkway(g: CanvasRenderingContext2D, { floor, path, lost }: WalkResult) {
  g.save();
  if (floor.length) {
    g.save();
    g.beginPath();
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y, w, h] of floor) {
      g.rect(x, y, w, h);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + w);
      y1 = Math.max(y1, y + h);
    }
    g.clip();
    g.fillStyle = '#e5484d2e';
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.strokeStyle = '#c2343a88';
    g.lineWidth = 1.2;
    g.beginPath();
    for (let x = x0 - (y1 - y0); x < x1; x += 7) {
      g.moveTo(x, y1);
      g.lineTo(x + (y1 - y0), y0);
    }
    g.stroke();
    g.restore();
  }
  if (path.length > 1) {
    g.setLineDash([4, 3]);
    g.beginPath();
    for (const [i, [x, y]] of path.entries()) i ? g.lineTo(x, y) : g.moveTo(x, y);
    g.lineWidth = 2.2;
    g.strokeStyle = '#fff';
    g.stroke();
    g.lineWidth = 1.4;
    g.strokeStyle = '#c2343a';
    g.stroke();
    g.setLineDash([]);
  }
  for (const { x, y } of lost) {
    g.beginPath();
    g.arc(x, y, 5.5, 0, Math.PI * 2);
    g.fillStyle = '#c2343a';
    g.fill();
    g.lineWidth = 1.2;
    g.strokeStyle = '#fff';
    g.stroke();
    g.beginPath();
    g.moveTo(x - 2.2, y - 2.2);
    g.lineTo(x + 2.2, y + 2.2);
    g.moveTo(x + 2.2, y - 2.2);
    g.lineTo(x - 2.2, y + 2.2);
    g.lineWidth = 1.5;
    g.stroke();
  }
  g.restore();
}

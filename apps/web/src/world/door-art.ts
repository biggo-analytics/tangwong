// Drawing of the automatic doors: the LimeZu door sheet set into the wall face, the floor that shows through when it is
// open, the doormat in front of it, and the layer that goes back over a walker standing in the doorway.
// Rules and numbers: tall-wall-pilot.html. Frame N of the sheet is at (N * 48 + 13, 0, 22, 32).
import { TILE } from '@tangwong/protocol';
import * as A from '../art/art.js';
import { DECOR_BY_ID, decorPic } from '../art/decor';
import { DOOR_H, DOOR_W, type DoorState, doorKey, OPEN_LAST } from './auto-door';
import type { PlotArt } from './layout';

export const DOOR_SHEET = '/doors/animated_door_condominium_2.png';
const LEAF_W = 22;
/** The leaf stands in the middle of the 32 px doorway. */
const HINGE = Math.floor((DOOR_W - LEAF_W) / 2);
/** The scene of one door: 16 px above its top and 8 px each side of it, 48 × 48. */
const SX = 8;
const SY = 16;
const SW = 48;
const SH = 48;
/** The lintel: the top rows of the leaf's frame, over a walker. */
const LINTEL = 6;

export type Mats = { img: HTMLImageElement | null };

/** Everything a door needs to be drawn, kept per door (and rebuilt when the plots are painted again). */
export class DoorArt {
  sheet: HTMLImageElement | null = null;
  /** What is under the doorway when open (the floor, 32 × 32 at the door's top-left), by door. */
  private open = new Map<string, HTMLCanvasElement>();
  private scenes = new Map<string, { layer: HTMLCanvasElement; scene: HTMLCanvasElement }>();

  /** New plots were painted: every cached picture is stale. */
  reset(openings?: Map<string, HTMLCanvasElement>) {
    this.scenes.clear();
    if (openings) this.open = openings;
  }

  private frame(d: DoorState, f: number, plots: readonly PlotArt[]) {
    const key = `${doorKey(d)}#${f}`;
    let hit = this.scenes.get(key);
    if (hit) return hit;
    const layer = A.mk(SW, SH);
    const lg = layer.getContext('2d')!;
    lg.imageSmoothingEnabled = false;
    // only the opening under the lintel shows through: the thin band and the cap above it stay wall
    const op = this.open.get(doorKey(d));
    if (f > 0 && op)
      lg.drawImage(op, HINGE, LINTEL, LEAF_W, DOOR_H - LINTEL, SX + HINGE, SY + LINTEL, LEAF_W, DOOR_H - LINTEL);
    if (this.sheet) lg.drawImage(this.sheet, f * 48 + 13, 0, LEAF_W, DOOR_H, SX + HINGE, SY, LEAF_W, DOOR_H);
    const scene = A.mk(SW, SH);
    const sg = scene.getContext('2d')!;
    sg.imageSmoothingEnabled = false;
    // the painted plots under it, then the door
    const ox = d.px - SX;
    const oy = d.top - SY;
    for (const p of plots) {
      const x0 = Math.max(ox, p.x);
      const y0 = Math.max(oy, p.y);
      const x1 = Math.min(ox + SW, p.x + p.cv.width);
      const y1 = Math.min(oy + SH, p.y + p.cv.height);
      if (x1 > x0 && y1 > y0)
        sg.drawImage(p.cv, x0 - p.x, y0 - p.y, x1 - x0, y1 - y0, x0 - ox, y0 - oy, x1 - x0, y1 - y0);
    }
    sg.drawImage(layer, 0, 0);
    hit = { layer, scene };
    this.scenes.set(key, hit);
    return hit;
  }

  /** Doormats and doors, drawn before the people. */
  drawLayer(
    g: CanvasRenderingContext2D,
    doors: readonly DoorState[],
    plots: readonly PlotArt[],
    decor: HTMLImageElement | null,
  ) {
    const matItem = DECOR_BY_ID.get('doormat-beige');
    if (decor && matItem) {
      const m = decorPic(matItem, 0);
      for (const d of doors) {
        // in the corridor in front of the door: below a south door, above a north one
        const y = d.side === 's' ? d.top + DOOR_H + 1 : d.top - m.h - 1;
        g.drawImage(decor, m.x, m.y, m.w, m.h, d.px + DOOR_W / 2 - Math.floor(m.w / 2), y, m.w, m.h);
      }
    }
    for (const d of doors) {
      const f = Math.max(0, Math.min(OPEN_LAST, Math.floor(d.f)));
      g.drawImage(this.frame(d, f, plots).layer, d.px - SX, d.top - SY);
    }
  }

  /**
   * After the people: the wall above a doorway goes back over a walker standing in it (the lintel, and for a south door
   * the thin band above), and while a walker's feet are inside the door's span the two 4 px jambs overlap the sprite's
   * edges. Nothing below the lintel line is drawn except the jambs, so legs and body always show in the opening.
   */
  drawOverlay(
    g: CanvasRenderingContext2D,
    doors: readonly DoorState[],
    plots: readonly PlotArt[],
    actors: readonly { x: number; y: number }[],
  ) {
    for (const d of doors) {
      const cx = d.px + DOOR_W / 2;
      const upTo = d.side === 's' ? d.top - TILE : d.top;
      const hit = actors.filter((a) => Math.abs(a.x - cx) < 30 && a.y > upTo && a.y <= d.top + DOOR_H);
      if (!hit.length) continue;
      const f = Math.max(0, Math.min(OPEN_LAST, Math.floor(d.f)));
      const { scene } = this.frame(d, f, plots);
      const y0 = d.side === 's' ? d.top - TILE : d.top;
      const x0 = d.px + HINGE - 10;
      const lintelBottom = d.top + LINTEL;
      g.drawImage(scene, x0 - (d.px - SX), y0 - (d.top - SY), 42, lintelBottom - y0, x0, y0, 42, lintelBottom - y0);
      if (hit.some((a) => a.y > d.top)) {
        for (const jx of [d.px + HINGE, d.px + HINGE + 18])
          g.drawImage(
            scene,
            jx - (d.px - SX),
            lintelBottom - (d.top - SY),
            4,
            DOOR_H - LINTEL,
            jx,
            lintelBottom,
            4,
            DOOR_H - LINTEL,
          );
      }
    }
  }
}

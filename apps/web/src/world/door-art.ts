// Drawing of the automatic doors: the LimeZu door sheet set into the wall face, the floor that shows through when it is
// open, the doormat in front of it, and the layer that goes back over a walker standing in the doorway.
// Rules and numbers: tall-wall-pilot.html. Frame N of the sheet is at (N * 48 + 13, 0, 22, 32).
import { TILE } from '@tangwong/protocol';
import * as A from '../art/art.js';
import { DECOR_BY_ID, decorPic } from '../art/decor';
import { DOOR_H, DOOR_W, type DoorState, doorKey, OPEN_LAST, SIDE_JAMB, SIDE_W } from './auto-door';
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

// the door sheet's palette (animated_door_condominium_2.png), for the side doors
const OUT = '#3a3a50';
const FRAME = '#6b5052';
const FRAME_LIT = '#916662';
const WOOD_MID = '#9c786b';
const WOOD = '#b18a74';
const WOOD_LIT = '#c3ac90';
const KNOB = '#d4dee6';
const HINGE_C = '#7d7f99';
/** A side door's scene: 80 × 72 px, 32 px left of the door's left edge and 36 above its top (the leaf swings out into the hall). */
const SSX = 32;
const SSY = 36;
const SSW = 80;
const SSH = 72;
/** The leaf: 5 px thick, 30 long, hinged on the top jamb's outer end. */
const LEAF_T = 5;
const LEAF_L = 30;

/** How a side door sits in its wall: a thin (shared) wall, and the side its leaf swings to (into the hallway when there is one). */
export interface SideInfo {
  thin: boolean;
  east: boolean;
}

/** Everything a door needs to be drawn, kept per door (and rebuilt when the plots are painted again). */
export class DoorArt {
  sheet: HTMLImageElement | null = null;
  /** What is under the doorway when open (the floor, 32 × 32 at the door's top-left), by door. */
  private open = new Map<string, HTMLCanvasElement>();
  private scenes = new Map<string, { layer: HTMLCanvasElement; scene: HTMLCanvasElement }>();
  private sides = new Map<string, SideInfo>();

  /** New plots were painted: every cached picture is stale. */
  reset(openings?: Map<string, HTMLCanvasElement>, sides?: Map<string, SideInfo>) {
    this.scenes.clear();
    if (openings) this.open = openings;
    if (sides) this.sides = sides;
  }

  /**
   * A side door at frame f (0 shut, 7 open), seen from above: the two jambs close the wall ends above and below the
   * opening (as thick as the wall: the whole 16 px tile, or the 6 px of a thin shared wall); shut, a plank door fills
   * the opening between them; opening, the floor shows through and the leaf swings on its top hinge out into the hall
   * and back flat against the wall's outer face (the open state). Every part touches the wall.
   */
  private sideFrame(d: DoorState, f: number) {
    const key = `${doorKey(d)}#${f}`;
    let hit = this.scenes.get(key);
    if (hit) return hit;
    const info = this.sides.get(doorKey(d)) ?? { thin: false, east: d.side === 'e' };
    const layer = A.mk(SSW, SSH);
    const g = layer.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const R = (x: number, y: number, w: number, h: number, c: string) => {
      g.fillStyle = c;
      g.fillRect(SSX + x, SSY + y, w, h);
    };
    const H = DOOR_H;
    const jx = info.thin ? 5 : 0;
    const jw = info.thin ? 6 : SIDE_W;
    if (f > 0) {
      // the floor shows through the whole tile (the wall painted there is covered)
      const op = this.open.get(doorKey(d));
      if (op) g.drawImage(op, 0, 0, SIDE_W, H, SSX, SSY, SIDE_W, H);
    } else {
      // shut: a plank door between the jambs, in the sheet door's wood, with panel marks and a knob
      R(jx, SIDE_JAMB, jw, H - 2 * SIDE_JAMB, OUT);
      R(jx + 1, SIDE_JAMB, jw - 2, H - 2 * SIDE_JAMB, WOOD);
      R(jx + 1, SIDE_JAMB, 1, H - 2 * SIDE_JAMB, WOOD_LIT);
      R(jx + jw - 2, SIDE_JAMB, 1, H - 2 * SIDE_JAMB, WOOD_MID);
      for (const py of [10, 16, 22]) R(jx + 1, py, jw - 2, 1, WOOD_MID);
      R(jx + jw - 4, 15, 2, 2, KNOB);
    }
    for (const top of [true, false]) {
      const y = top ? 0 : H - SIDE_JAMB;
      R(jx, y, jw, SIDE_JAMB, OUT);
      R(jx + 1, y + 1, jw - 2, 2, FRAME);
      R(jx + 1, top ? y + 1 : y + 2, jw - 2, 1, FRAME_LIT);
    }
    if (f > 0) {
      // the leaf: hinged on the top jamb's outer end, swinging from the doorway (0) out into the hall (90 degrees) and
      // back flat against the wall (180 degrees, f 7), going north along the wall's outer face
      const sgn = info.east ? 1 : -1;
      const hx = info.east ? jx + jw : jx;
      const hy = SIDE_JAMB;
      const th = (f / OPEN_LAST) * Math.PI;
      const dx = Math.sin(th) * sgn;
      const dy = Math.cos(th);
      if (f >= OPEN_LAST - 1) {
        g.save();
        g.globalAlpha = 0.28;
        R(info.east ? hx + LEAF_T : hx - LEAF_T - 2, hy - LEAF_L + 2, 2, LEAF_L - 2, OUT);
        g.restore();
      }
      const dot = (x: number, y: number, c: string) => R(Math.round(x), Math.round(y), 1, 1, c);
      for (let u = -LEAF_T / 2; u <= LEAF_T / 2; u += 0.5) {
        const edge = Math.abs(u) > LEAF_T / 2 - 0.6;
        const c = edge ? OUT : u < -0.5 ? WOOD_LIT : u < 0.8 ? WOOD : WOOD_MID;
        for (let t = 0; t <= LEAF_L; t += 0.5) {
          const end = t < 0.6 || t > LEAF_L - 0.6;
          dot(hx + dx * t - dy * u * sgn - 0.5, hy + dy * t + dx * u * sgn - 0.5, end ? OUT : c);
        }
      }
      // the knob at the free end, the hinge pin on the jamb
      dot(hx + dx * (LEAF_L - 3) - 0.5, hy + dy * (LEAF_L - 3) - 0.5, KNOB);
      R(Math.round(hx - (info.east ? 1 : 0)), hy - 1, 1, 2, HINGE_C);
    }
    hit = { layer, scene: layer };
    this.scenes.set(key, hit);
    return hit;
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
        if (d.side === 'w' || d.side === 'e') continue;
        // in the corridor in front of the door: below a south door, above a north one
        const y = d.side === 's' ? d.top + DOOR_H + 1 : d.top - m.h - 1;
        g.drawImage(decor, m.x, m.y, m.w, m.h, d.px + DOOR_W / 2 - Math.floor(m.w / 2), y, m.w, m.h);
      }
    }
    for (const d of doors) {
      const f = Math.max(0, Math.min(OPEN_LAST, Math.floor(d.f)));
      if (d.side === 'w' || d.side === 'e') g.drawImage(this.sideFrame(d, f).layer, d.px - SSX, d.top - SSY);
      else g.drawImage(this.frame(d, f, plots).layer, d.px - SX, d.top - SY);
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
      if (d.side === 'w' || d.side === 'e') continue;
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

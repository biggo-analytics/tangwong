// Draws a person who holds a pose (the "ท่าทาง" row of the emotion menu), sits with a phone or a book, carries a piece
// over their head, or lies in a bed or on a futon. Frames and timing come from art/poses.ts, pixels from art/pose-sprite.ts.
import { DECOR_BY_ID, type DecorItem, decorPic, drawDecor, drawDecorPart } from '../art/decor';
import { boxSprite, carrySprite, seatedSprite, sleepHead, sleepHeadSide, standingSprite } from '../art/pose-sprite';
import {
  carryMode,
  type Dir,
  FLOOR_FUTON,
  POSE_DEFS,
  poseFrame,
  poseOutro,
  type SeatKind,
  seatPhase,
  sleepLayout,
} from '../art/poses';
import type { PoseNow } from './pose-track';

export interface DrawPose {
  pid: string;
  x: number;
  y: number;
  dir: Dir;
  sit: boolean;
  /** Sitting facing the camera on a seat: the whole front frame (legs and shoes) is drawn. */
  soft?: boolean;
  moving: boolean;
  walk: number;
  now: PoseNow;
  /** The piece carried over the head (a catalog id), or ''. */
  carry: string;
  /** The food or drink held in a hand (shown at the mouth while eating or drinking), or ''. */
  hold?: string;
  /** My own pick-up or put-down in decorate mode: which, and how many ms it has run. */
  anim?: { kind: 'pick' | 'put'; t: number };
  /** The bed this person lies in: its picture, place and how it is turned. */
  bed?: { d: DecorItem; x: number; y: number; turn?: number; flip?: boolean; w?: number; h?: number };
  img: HTMLImageElement | null;
  t: number;
}

function drawSprite(
  g: CanvasRenderingContext2D,
  s: { c: HTMLCanvasElement; ox: number; oy: number },
  x: number,
  y: number,
) {
  g.drawImage(s.c, x + s.ox, y + s.oy);
}

/** The carried piece over the head: the piece itself up to 24 x 32 px, otherwise the cardboard box. */
function drawCarried(g: CanvasRenderingContext2D, id: string, x: number, y: number, img: HTMLImageElement | null) {
  const d = DECOR_BY_ID.get(id);
  const base = y - 21; // the bottom edge of the piece rests on the hair
  if (!d || !img) {
    const b = boxSprite();
    g.drawImage(b, x - 6, base - b.height + 2);
    return;
  }
  const pic = decorPic(d, 0);
  if (carryMode(pic.w, pic.h) === 'box') {
    const b = boxSprite();
    g.drawImage(b, x - 6, base - b.height + 2);
  } else drawDecor(g, img, d, x - Math.floor(pic.w / 2), base);
}

/** Lying in a bed: the head on the pillow, then the bed's own blanket part again over the chin (LimeZu's guide order). */
function drawInBed(g: CanvasRenderingContext2D, o: DrawPose): boolean {
  const bed = o.bed;
  if (!bed || !o.img) return false;
  const lay = sleepLayout(bed.d.id);
  if (!lay) return false;
  const i = Math.floor(o.t / POSE_DEFS.sleep.ms) % 6;
  const pic = decorPic(bed.d, bed.turn);
  const top = bed.y - pic.h;
  const flip = !!bed.flip;
  if (lay.kind === 'side') {
    const head = sleepHeadSide(o.pid, i);
    if (!head) return false;
    const hx = flip ? bed.x + pic.w - lay.dx - 16 : bed.x + lay.dx;
    if (flip) {
      g.save();
      g.translate(hx + 16, top + lay.dy);
      g.scale(-1, 1);
      g.drawImage(head, 0, 0);
      g.restore();
    } else g.drawImage(head, hx, top + lay.dy);
    drawDecorPart(g, o.img, bed.d, bed.x, bed.y, bed.turn, flip, { cols: lay.cover });
    return true;
  }
  const head = sleepHead(o.pid, i);
  if (!head) return false;
  const dx = lay.kind === 'futon' ? lay.dx : 0;
  const dy = lay.kind === 'futon' ? lay.dy : 0;
  g.drawImage(head, bed.x + dx, top + dy);
  drawDecorPart(g, o.img, bed.d, bed.x, bed.y, bed.turn, flip, { rows: lay.cover });
  return true;
}

/** Sleeping on the floor: a futon is laid out under the sleeper (the same picture as the beds' futons). */
function drawOnFloor(g: CanvasRenderingContext2D, o: DrawPose): boolean {
  const d = DECOR_BY_ID.get(FLOOR_FUTON);
  const lay = sleepLayout(FLOOR_FUTON);
  if (!d || !o.img || !lay || lay.kind !== 'futon') return false;
  const head = sleepHead(o.pid, Math.floor(o.t / POSE_DEFS.sleep.ms) % 6);
  if (!head) return false;
  const pic = decorPic(d, 0);
  const x = o.x - Math.floor(pic.w / 2);
  const base = o.y + 8;
  drawDecor(g, o.img, d, x, base);
  g.drawImage(head, x + lay.dx, base - pic.h + lay.dy);
  drawDecorPart(g, o.img, d, x, base, 0, false, { rows: lay.cover });
  return true;
}

/**
 * Draws the posed person (the shadow, if any, is the caller's). false when something is still loading or the pose has
 * no picture here (the caller then draws the ordinary sprite).
 */
export function drawPosed(g: CanvasRenderingContext2D, o: DrawPose): boolean {
  const { pose, elapsed, outro } = o.now;
  // fishing from a chair: the ordinary sitting picture (the rod is drawn over it by the caller)
  if (pose === 'fish' && o.sit) return false;
  if (pose === 'sleep') return o.bed ? drawInBed(g, o) : drawOnFloor(g, o);
  if ((pose === 'phone' || pose === 'read') && o.sit) {
    const kind: SeatKind = pose;
    const ph =
      outro !== null
        ? kind === 'read'
          ? ({ stage: 'outro', i: 6 + Math.floor(outro / 260) } as const)
          : ({ stage: 'outro', i: Math.floor(outro / 150) } as const)
        : seatPhase(kind, elapsed);
    const s = seatedSprite(o.pid, kind, o.dir, ph, o.t, !!o.soft);
    if (!s) return false;
    drawSprite(g, s, o.x, o.y);
    return true;
  }
  if (pose === 'carry' && o.carry && !o.anim) {
    const s = carrySprite(o.pid, o.dir, o.moving ? Math.floor(o.walk * 1.5) % 6 : null);
    if (!s) return false;
    if (o.dir === 'up') drawCarried(g, o.carry, o.x, o.y, o.img);
    drawSprite(g, s, o.x, o.y);
    if (o.dir !== 'up') drawCarried(g, o.carry, o.x, o.y, o.img);
    return true;
  }
  const frame = o.anim
    ? o.anim.kind === 'pick'
      ? poseFrame('carry', o.dir, o.anim.t)
      : poseOutro('carry', o.dir, o.anim.t)
    : outro !== null
      ? poseOutro(pose, o.dir, outro)
      : poseFrame(pose, o.dir, elapsed);
  if (!frame) return false;
  const s = standingSprite(o.pid, pose === 'sip' && frame.row === 6 ? { ...frame, hold: o.hold ?? '' } : frame);
  if (!s) return false;
  // the piece rides over the head from the end of the pick-up to the start of the put-down
  const above =
    o.carry &&
    o.anim &&
    (o.anim.kind === 'pick' ? o.anim.t >= 5 * POSE_DEFS.carry.ms : o.anim.t < 2 * POSE_DEFS.carry.ms);
  if (above && o.dir === 'up') drawCarried(g, o.carry, o.x, o.y, o.img);
  drawSprite(g, s, o.x, o.y);
  if (above && o.dir !== 'up') drawCarried(g, o.carry, o.x, o.y, o.img);
  return true;
}

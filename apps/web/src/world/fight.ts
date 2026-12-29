/** Fight mode as the map shows it: how a person is drawn when hit or down, their power bar and the pillow mark. */
import {
  FIGHT_HP,
  FIGHT_ITEMS,
  type FightItemId,
  type FightState,
  facingVector,
  settleFight,
} from '@tangwong/protocol';
import { drawGripped, drawItem, fxImage, GRIP, isUpright, itemImage } from '../art/fight-items';
import { DIR_INDEX } from '../art/poses';
import { dirOfFacing, HIT_HAND, HIT_PHI, isGunItem, restHand, STAB_EFFECT, swingMove, swingMs } from './fight-pose';

/** A short push the picture makes: the one hit bounces away and flashes red, the one hitting lunges forward. */
export interface Jolt {
  at: number;
  dx: number;
  dy: number;
  /** Hit (red, bouncing away) rather than hitting. */
  hurt: boolean;
  /** Hit while guarding: bounces away but is not washed red. */
  guard?: boolean;
}

export const JOLT_MS = 260;

/** A jolt from `from` towards `to` (straight down when they stand on the same spot). */
export function joltAlong(from: { x: number; y: number }, to: { x: number; y: number }, at: number, hurt: boolean) {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  const v = d ? { x: (to.x - from.x) / d, y: (to.y - from.y) / d } : facingVector(2);
  return { at, dx: v.x, dy: v.y, hurt } satisfies Jolt;
}

/** How far off their spot the picture is drawn at `now`, in map px: out and back. */
export function joltOffset(j: Jolt | undefined, now: number): { x: number; y: number } {
  const p = j ? (now - j.at) / JOLT_MS : 1;
  if (!j || p < 0 || p >= 1) return { x: 0, y: 0 };
  const far = Math.sin(p * Math.PI) * (j.hurt ? 5 : 4);
  return { x: Math.round(j.dx * far), y: Math.round(j.dy * far) };
}

export const flashing = (j: Jolt | undefined, now: number): boolean => !!j?.hurt && !j.guard && now - j.at < JOLT_MS;

/** A copy of a sprite washed red. */
export function redden(sprite: HTMLCanvasElement, out: HTMLCanvasElement): HTMLCanvasElement {
  out.width = sprite.width;
  out.height = sprite.height;
  const g = out.getContext('2d');
  if (!g) return sprite;
  g.drawImage(sprite, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(229,72,77,.65)';
  g.fillRect(0, 0, out.width, out.height);
  return out;
}

/** A person on the ground: their picture on its side, with stars going round over the head. (x, y) is where they stood. */
export function drawDown(g: CanvasRenderingContext2D, sprite: HTMLCanvasElement, x: number, y: number, now: number) {
  g.save();
  g.translate(x, y - 6);
  g.rotate(Math.PI / 2);
  g.drawImage(sprite, -Math.round(sprite.width / 2), -Math.round(sprite.height / 2));
  g.restore();
  // the head lies to the right
  const hx = x + Math.round(sprite.height / 2) - 6;
  for (let i = 0; i < 3; i++) {
    const a = now / 260 + (i * Math.PI * 2) / 3;
    const sx = Math.round(hx + Math.cos(a) * 9);
    const sy = Math.round(y - 20 + Math.sin(a) * 3);
    g.fillStyle = '#FFD23F';
    g.fillStyle = '#39304f';
    g.fillRect(sx - 3, sy - 3, 6, 6);
    g.fillStyle = '#FFD23F';
    g.fillRect(sx - 1, sy - 3, 2, 6);
    g.fillRect(sx - 3, sy - 1, 6, 2);
  }
}

/** The power a bar shows at `now` (the power that came back is counted, the same way the house counts it). */
export const powerNow = (s: FightState, now: number): number => settleFight(s, now).hp;

export const BAR_W = 36;
export const BAR_H = 8;

/** A power bar (no number), centred on cx with its bottom at `bottom`; returns its top. `d` is screen px per CSS px. */
export function drawPower(g: CanvasRenderingContext2D, hp: number, cx: number, bottom: number, d: number): number {
  const w = BAR_W * d;
  const h = BAR_H * d;
  const x = Math.round(cx - w / 2);
  const y = Math.round(bottom - h);
  g.save();
  g.fillStyle = 'rgba(20,22,40,.85)';
  g.beginPath();
  g.roundRect(x, y, w, h, 4 * d);
  g.fill();
  const inner = (w - 3 * d) * Math.max(0, Math.min(1, hp / FIGHT_HP));
  if (inner > 0) {
    g.fillStyle = hp > 50 ? '#2f9e57' : hp > 25 ? '#c98a12' : '#d4434a';
    g.beginPath();
    g.roundRect(x + 1.5 * d, y + 1.5 * d, inner, h - 3 * d, 3 * d);
    g.fill();
  }
  g.restore();
  return y;
}

/** Width the pillow mark takes beside a name, in CSS px. */
export const PILLOW_W = 15;

/** A small pillow: this person has fight mode on. */
export function drawPillow(g: CanvasRenderingContext2D, x: number, cy: number, d: number) {
  const w = 11 * d;
  const h = 8 * d;
  const y = cy - h / 2;
  g.save();
  g.fillStyle = '#fff8ea';
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + w / 2, y + 0.9 * d, x + w, y);
  g.quadraticCurveTo(x + w - 0.8 * d, cy, x + w, y + h);
  g.quadraticCurveTo(x + w / 2, y + h - 0.9 * d, x, y + h);
  g.quadraticCurveTo(x + 0.8 * d, cy, x, y);
  g.fill();
  // two stripes, as on the pillow in the house
  g.fillStyle = '#8fb0e8';
  for (const at of [0.28, 0.6]) g.fillRect(x + w * at, y + 0.9 * d, 1.3 * d, h - 1.8 * d);
  g.restore();
}

/** The eight facings as the four ways a picture faces (clockwise from right, y down). */
export const facingOfDir = (dir: 'up' | 'down' | 'left' | 'right'): number =>
  dir === 'right' ? 0 : dir === 'down' ? 2 : dir === 'left' ? 4 : 6;

/** How long a swing or a flight is drawn, in ms. */
export const SWING_MS = 260;

export interface Swing {
  at: number;
  item: FightItemId;
  /** The count of this person's swings, so bare hands alternate a punch and a slap. */
  n: number;
  /** Set when the house said this shot hit someone: where their body is from the shooter's feet. */
  hit?: { dx: number; dy: number };
}

const OUTLINE = '#3A3A50';

/** How a held thing points when it is not being swung (facing right, degrees on the screen). */
const REST_PHI: Partial<Record<FightItemId, number>> = {
  bat: -70,
  mallet: -70,
  pan: -25,
  fish: -50,
  knife: -50,
  pillow: 0,
};

/**
 * What a person holds, drawn on the side they face: still at the hip, swung through an arc while a swing plays (near items
 * and bare fists), and a small shot flying along the way they face (far items).
 */
export function drawHeld(
  g: CanvasRenderingContext2D,
  item: FightItemId,
  facing: number,
  x: number,
  y: number,
  swing: Swing | undefined,
  now: number,
  /** The sheet's own gun stance is showing (the gun is in the picture). */
  stance = false,
  /** The person's whole sheet (the knife lies in its stab row, two sets of cells on). */
  full: HTMLCanvasElement | null = null,
) {
  const it = FIGHT_ITEMS[item];
  const v = facingVector(facing);
  const dir = dirOfFacing(facing);
  const p = swing ? (now - swing.at) / swingMs(swing.item) : 1;
  const playing = !!swing && p >= 0 && p < 1;
  // the swing's frame in the hit row, and the hand of the sheet's figure in it (rest: where the arm hangs)
  const hitting = playing && swing && swingMove(swing.item)?.move === 'hit';
  const f = hitting ? Math.min(5, Math.floor(p * 6)) : 0;
  const [cx, cy] = hitting ? HIT_HAND[dir][f]! : restHand(dir);
  const hx = Math.round(x - 8 + cx);
  const hy = Math.round(y - 31 + cy);
  // the fists, the knife of a stab, a gun in its stance and a thing that is being thrown are in the sheet's pictures
  const inSheet =
    item === 'hand' ||
    item === 'gun' ||
    (isGunItem(item) && stance) ||
    (playing && (item === 'knife' || it.kind === 'far' || it.kind === 'use'));
  if (item === 'knife' && !playing && full) {
    // the knife of the sheet's own picture, in the hand, standing, walking or turning: the first cell of the stab row's knife set
    g.drawImage(full, (STAB_EFFECT + DIR_INDEX[dir] * 6) * 16, 15 * 32, 16, 32, x - 8, y - 31, 16, 32);
  } else if (!inSheet) {
    g.save();
    g.translate(hx, hy);
    if (GRIP[item]) {
      // gripped by the handle in the hand of the frame and turned along the arm; facing left is the picture mirrored
      if (dir === 'left') g.scale(-1, 1);
      const rest = REST_PHI[item] ?? -45;
      const phi = hitting ? HIT_PHI[f]! : rest;
      g.rotate((phi * Math.PI) / 180);
      drawGripped(g, item);
    } else {
      // far things carried: held by the middle, upright ones tilted out
      const side = dir === 'left' ? -1 : 1;
      if (isUpright(item)) g.rotate(side * 0.45);
      drawItem(g, item, side < 0 && !isUpright(item));
    }
    g.restore();
  }
  if (swing && FIGHT_ITEMS[swing.item].kind === 'far' && now - swing.at < SHOT_SHOWN_MS) {
    const [mx, my] = (isGunItem(swing.item) ? MUZZLE : RELEASE)[dir];
    drawShot(g, swing.item, v, Math.round(x - 8 + mx), Math.round(y - 31 + my), x, y, swing, now);
  }
}

/**
 * Where a shot leaves, in the cell of the sheet (16 x 32, cell top-left at x - 8, y - 31): the tip of the barrel in the
 * shooting row (right (15,24) and left (0,24) from the flash pixels; down is the barrel pointing at us; up is hidden
 * behind the body, so it leaves at the chest).
 */
const MUZZLE: Record<'right' | 'up' | 'left' | 'down', [number, number]> = {
  right: [15, 24],
  up: [8, 21],
  left: [0, 24],
  down: [7, 28],
};
/** Where a thrown thing leaves: the hand of the throwing row at the moment of release. */
const RELEASE: Record<'right' | 'up' | 'left' | 'down', [number, number]> = {
  right: [14, 20],
  up: [8, 14],
  left: [1, 20],
  down: [8, 22],
};

/** Pixels per ms a far thing flies at, and how long after the swing starts it leaves the hand or the muzzle. */
const SHOT_SPEED: Partial<Record<FightItemId, number>> = {
  gun: 1.2,
  wgun: 0.7,
  popper: 0.5,
  balloon: 0.32,
  flour: 0.32,
};
/** A shot is drawn (flight and splash) for at most this long after the swing began. */
export const SHOT_SHOWN_MS = 1800;
const isThrown = (id: FightItemId) => id === 'balloon' || id === 'flour';
const shotLead = (id: FightItemId) => (isThrown(id) ? swingMs(id) * 0.4 : 90);

/** When a shot of `id` over `dist` px leaves (ms after the swing began) and how long it flies. */
export function shotPlan(id: FightItemId, dist: number): { lead: number; flight: number } {
  const speed = SHOT_SPEED[id] ?? 0.5;
  return { lead: shotLead(id), flight: Math.max(120, Math.min(900, dist / speed)) };
}

/** The middle of a body above its feet (the aim of a shot). */
export const BODY_MID = 14;

/**
 * The thing that flies off from a throw or a shot, drawn big enough to see. It leaves (ox, oy) (the muzzle or the hand)
 * and flies to the body it hits, stopping there in a splash; with no hit it flies its whole range along the way
 * facing and falls to the floor (feet at x, y). A thrown thing goes up in an arc whose top is half way and comes down
 * on the target.
 */
function drawShot(
  g: CanvasRenderingContext2D,
  id: FightItemId,
  v: { x: number; y: number },
  ox: number,
  oy: number,
  x: number,
  y: number,
  swing: Swing,
  now: number,
) {
  const thrown = isThrown(id);
  const hit = swing.hit;
  const R = FIGHT_ITEMS[id].range;
  const ex = hit ? x + hit.dx : x + v.x * R;
  const ey = hit ? y + hit.dy : y + v.y * R - (thrown ? 0 : 18);
  const dist = Math.hypot(ex - ox, ey - oy);
  const { lead, flight } = shotPlan(id, dist);
  const t = now - swing.at - lead;
  // the target is told by the house a moment after the press: wait for it a moment before the shot is shown
  if (t < 0 || (!hit && t < 60)) return;
  const since = t - flight;
  const q = Math.min(1, t / flight);
  const top = thrown ? Math.min(26, dist * 0.3) : 0;
  const px0 = ox + (ex - ox) * q;
  const py0 = oy + (ey - oy) * q - 4 * top * q * (1 - q);
  g.save();
  const dot = (c: string, dx: number, dy: number, w = 1, h = 1, cx = px0, cy = py0) => {
    g.fillStyle = c;
    g.fillRect(Math.round(cx + dx), Math.round(cy + dy), w, h);
  };
  if (since < 0) {
    const pic = id === 'balloon' ? itemImage('balloon') : null;
    if (pic) {
      g.drawImage(pic, Math.round(px0 - pic.width / 2), Math.round(py0 - pic.height / 2));
    } else if (id === 'balloon') {
      dot(OUTLINE, -3, -4, 6, 8);
      dot('#4FC3F7', -2, -3, 4, 6);
      dot('#1E88C8', -2, 1, 4, 2);
      dot('#E8F8FF', -2, -3, 1, 2);
    } else if (id === 'flour') {
      dot('#8C8A99', -4, -3, 8, 6);
      dot('#FFFFFF', -3, -4, 6, 8);
      dot('#F5F0E6', -4, -2, 8, 4);
    } else if (id === 'wgun') {
      for (let i = 0; i < 4; i++)
        dot(i % 2 ? '#B8E6FB' : '#4FC3F7', -1 - Math.round(v.x * i * 3), -1 - Math.round(v.y * i * 3), 3, 3);
    } else if (id === 'gun') {
      dot(OUTLINE, -4, -1, 9, 3);
      dot('#FFD23F', -3, 0, 7, 1);
    } else {
      for (let i = 0; i < 4; i++)
        dot(['#E5484D', '#2FB36B', '#FFD23F', '#4FC3F7'][i]!, -4 + i * 2, -1 + (i % 2) * 2, 2, 2);
    }
  } else if (since < 320) {
    // it arrived: a splash where it landed (on the body, or on the floor when it missed)
    const k = since / 320;
    g.globalAlpha = 1 - k;
    const r = 2 + Math.round(k * 6);
    const cols: Record<string, string[]> = {
      balloon: ['#4FC3F7', '#B8E6FB', '#1E88C8'],
      wgun: ['#4FC3F7', '#B8E6FB'],
      flour: ['#FFFFFF', '#F5F0E6', '#D9D2C3'],
      popper: ['#E5484D', '#2FB36B', '#FFD23F', '#4FC3F7'],
      gun: ['#FFD23F', '#FFFFFF'],
    };
    // the packs' own sparkle for a gun and confetti for a popper; water and flour are drawn here (the packs have none)
    const fx = id === 'gun' ? fxImage('glitter') : id === 'popper' ? fxImage('confetti') : null;
    if (fx && id === 'gun') {
      const f = Math.min(7, Math.floor(k * 8));
      g.globalAlpha = 1;
      g.drawImage(fx, f * 16, 0, 16, 16, Math.round(ex - 8), Math.round(ey - 8), 16, 16);
      g.restore();
      return;
    }
    if (fx) {
      const s = 0.7 + k * 0.9;
      g.drawImage(fx, Math.round(ex - 8 * s), Math.round(ey - 8 * s), Math.round(16 * s), Math.round(16 * s));
      g.restore();
      return;
    }
    const cs = cols[id] ?? ['#FFFFFF'];
    const n = id === 'gun' ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      const rr = id === 'flour' ? r * 0.8 : r;
      dot(cs[i % cs.length]!, Math.round(Math.cos(a) * rr), Math.round(Math.sin(a) * rr * 0.8), 2, 2, ex, ey);
    }
    if (id === 'flour') dot('#FFFFFF', -3, -2, 6, 4, ex, ey);
  }
  g.restore();
}

/** The helmet worn on the head (the pack's hard hat). */
export function drawHat(g: CanvasRenderingContext2D, x: number, y: number) {
  g.save();
  g.translate(Math.round(x), Math.round(y - 27));
  drawItem(g, 'helmet');
  g.restore();
}

/** The shield carried at the side, on the arm that is not holding a thing. */
export function drawShield(g: CanvasRenderingContext2D, x: number, y: number, facing: number) {
  const v = facingVector(facing);
  const side = v.x < -0.3 ? 1 : -1;
  g.save();
  g.translate(Math.round(x + side * 9), Math.round(y - 11));
  drawItem(g, 'shield', side < 0);
  g.restore();
}

/** A guard: a faint bubble round the body (everybody sees it), and two arms crossed in front. */
export function drawGuard(g: CanvasRenderingContext2D, x: number, y: number, hit: boolean) {
  g.save();
  g.beginPath();
  g.ellipse(x, y - 14, 13, 17, 0, 0, Math.PI * 2);
  g.fillStyle = hit ? 'rgba(191,233,255,.30)' : 'rgba(191,233,255,.16)';
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = hit ? '#ffffff' : 'rgba(228,246,255,.85)';
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.7)';
  g.fillRect(x - 9, y - 26, 2, 4);
  g.restore();
}

/** Three stars turning round the head of someone who was just hit. */
export function drawStars(g: CanvasRenderingContext2D, x: number, y: number, now: number) {
  g.fillStyle = '#FFD23F';
  for (let i = 0; i < 3; i++) {
    const a = now / 180 + (i * Math.PI * 2) / 3;
    const sx = Math.round(x + Math.cos(a) * 9);
    const sy = Math.round(y + Math.sin(a) * 3);
    g.fillStyle = '#39304f';
    g.fillRect(sx - 3, sy - 3, 6, 6);
    g.fillStyle = '#FFD23F';
    g.fillRect(sx - 1, sy - 3, 2, 6);
    g.fillRect(sx - 3, sy - 1, 6, 2);
  }
}

export const DIZZY_MS = 700;
/** How long a bar stays up after the last blow given or taken, while the power is full. */
export const BAR_HOT_MS = 5000;
export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

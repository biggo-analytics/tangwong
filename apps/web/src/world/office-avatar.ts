import type { Dir, Look } from '@tangwong/protocol';
import { CHARS } from '../art/chars';
import { type LzTraits, lzTraits, traitsVersion, warmLzTraits } from '../art/lz-traits';
import { lzOf } from '../lib/look-lz';
import { blend, Geometry, M, type Paint, paint, type Shape, shade } from './office-mesh';

const TAU = Math.PI * 2;
const yaw = { down: 0, left: Math.PI / 2, up: Math.PI, right: -Math.PI / 2 };
const ink = paint('#2a2430', M.gloss);
const pearl = paint('#ffffff', M.gloss);

export interface Figure {
  x: number;
  y: number;
  dir: Dir;
  walk: number;
  moving: boolean;
  sit: boolean;
}

export function drawAvatar(
  m: Geometry,
  actor: Figure,
  look: Look,
  uid: string,
  mine: boolean,
  speaking: boolean,
): void {
  m.spots.push([actor.x, actor.y]);
  m.at(actor.x, actor.y, 0, yaw[actor.dir]);
  person(m, actor, look, uid, mine, speaking);
}

/**
 * A person: the map character's skin, hair, clothes and headgear on a figure with natural proportions, about 29 px (1.75 m)
 * tall, facing +y.
 */
function person(m: Geometry, actor: Figure, look: Look, uid: string, mine: boolean, speaking: boolean) {
  const { dir, sit, moving, walk } = actor;
  // the same character as the map: the layered look (or the one their id gives), as plain colours and a hair shape
  const lz = lzOf(look, uid);
  void warmLzTraits(lz);
  const t = lzTraits(lz);
  const skin = paint(t.skin, M.skin);
  const cloth = paint(t.shirt, M.cloth);
  const trousers = paint(t.pants, M.cloth);
  const shoe = paint(t.shoes, M.skin);

  m.shadow(0, sit ? 1.5 : 0, 0.3, sit ? 9 : 7.2, sit ? 9.5 : 5.8);
  if (mine || speaking) {
    m.ring(0, 0, 0.86, sit ? 10.5 : 8.4, 0.95, paint(speaking ? '#21ed9b' : '#fff7d9', M.ring));
  }

  const walking = moving && !sit;
  const swing = walking ? Math.sin(walk) : 0;
  // the body rises when the legs pass each other
  const rise = sit ? 0 : walking ? 0.55 * (1 - Math.abs(swing)) - 0.35 : 0;
  const hip = sit ? 8.7 : 13 + rise;

  for (const side of [-1, 1]) {
    const lx = side * 1.75;
    if (sit) {
      const kx = side * 2.35;
      m.limb(lx, 0.2, hip, kx, 6.5, hip - 0.25, 1.85, 1.5, trousers, 8);
      m.limb(kx, 6.6, hip - 0.4, kx, 6.3, 2, 1.45, 1.08, trousers, 8);
      foot(kx, 7.3, 0, 0);
    } else {
      // the leg in front is straight, the one that comes from behind bends at the knee
      const s = swing * side;
      const lift = walking ? Math.max(0, Math.cos(walk) * side) : 0;
      const a = s * 0.52 + lift * 0.28;
      const kx = side * 1.85,
        ky = Math.sin(a) * 6,
        kz = hip - Math.cos(a) * 6;
      const b = a - (walking ? 0.12 + lift * 0.85 : 0.02);
      const fy = ky + Math.sin(b) * 5.4,
        fz = Math.max(1.5, kz - Math.cos(b) * 5.4);
      m.limb(lx, 0, hip, kx, ky, kz, 1.85, 1.48, trousers, 8);
      m.limb(kx, ky, kz, kx, fy, fz, 1.42, 1.05, trousers, 8);
      foot(kx, fy + 0.8, fz - 1.5, walking ? -b * 0.6 : 0);
    }
  }
  function foot(fx: number, fy: number, fz: number, tip: number) {
    m.ball(fx, fy, fz + 0.75, 1.28, 2.35, 0.95 + Math.abs(tip) * 0.3, shoe, 8, -0.75);
  }

  // hips, chest and shoulders, a little deeper than a plank and wider at the top
  const lean = sit ? -0.5 : 0;
  m.lathe(0, 0, hip - 1.6, [2.7, 0, 3.25, 1, 3.2, 2.6], trousers, 12, 0.7, true);
  m.lathe(
    0,
    lean * 0.4,
    hip + 0.4,
    [3.62, 0, 3.55, 0.5, 3.36, 1.6, 3.38, 3, 3.75, 5.6, 3.95, 7.2, 3.3, 8.6, 1.5, 9.3],
    cloth,
    14,
    0.66,
    true,
  );
  const top = hip + 7.9;
  const atDesk = sit && dir === 'up';
  for (const side of [-1, 1]) {
    const sx = side * 3.95;
    let ex = side * 4.85,
      ey = 0.1,
      ez = top - 4.6;
    let hx = side * 4.7,
      hy = 0.7,
      hz = top - 8.9;
    if (sit) {
      ex = side * 4.7;
      ey = 1;
      ez = top - 4.3;
      hx = side * (atDesk ? 2.4 : 2.1);
      hy = atDesk ? 6.4 : 5;
      hz = atDesk ? 14.2 : hip + 2.4;
    } else if (walking) {
      const a = -swing * side * 0.62;
      ey = Math.sin(a) * 4.4;
      ez = top - 0.3 - Math.cos(a) * 4.4;
      const b = a + 0.42;
      hy = ey + Math.sin(b) * 4.3;
      hz = ez - Math.cos(b) * 4.3;
    }
    m.limb(sx, lean, top - 0.2, ex, ey, ez, 1.36, t.sleeves ? 1.08 : 1.26, cloth, 8);
    m.limb(ex, ey, ez, hx, hy, hz, 1.02, 0.8, t.sleeves ? cloth : skin, 7);
    m.ball(hx, hy + (hz < ez - 2 ? 0 : 0.7), hz - (hz < ez - 2 ? 0.8 : 0), 0.95, 0.95, 1.05, skin, 7);
  }

  const neck = hip + 8.6;
  m.limb(0, lean, neck, 0, 0.1, neck + 2, 1.25, 1.25, skin, 8, false);
  m.lathe(0, lean, neck - 0.5, [2.15, 0, 1.95, 0.9, 1.5, 0.95], shade(cloth, 0.88), 12, 0.92);
  head(m, t, lz.acc, skin, neck + 4.9, speaking);
}

function head(m: Geometry, t: LzTraits, acc: number, skin: Paint, z: number, speaking: boolean) {
  const hair = paint(t.hair, M.hair);
  const lips = paint('#8a3c38', M.skin);
  m.ball(0, 0.15, z, 3.5, 3.6, 3.95, skin, 16);
  for (const side of [-1, 1]) {
    m.ball(side * 3.42, -0.1, z - 0.35, 0.55, 0.85, 1.05, skin, 6);
    m.ball(side * 1.42, 3.32, z - 0.05, 0.64, 0.42, 0.98, ink, 8);
    if (m.detail === 2) m.ball(side * 1.42 + 0.2, 3.76, z + 0.34, 0.21, 0.1, 0.25, pearl, 5);
    if (m.detail)
      m.limb(side * 0.92, 3.62, z + 1.42, side * 2.05, 3.22, z + 1.38, 0.17, 0.12, shade(hair, 0.62), 4, false);
    m.ball(side * 2.28, 2.76, z - 1.25, 0.8, 0.42, 0.45, blend(skin, paint('#e8796a'), 0.26), 6);
    if (!speaking) m.limb(0, 3.62, z - 1.98, side * 0.85, 3.42, z - 1.68, 0.13, 0.1, lips, 4, false);
  }
  m.ball(0, 3.78, z - 0.72, 0.36, 0.36, 0.42, blend(skin, paint('#c9735c'), 0.18), 6);
  if (speaking) m.ball(0, 3.4, z - 1.82, 0.72, 0.32, 0.6, lips, 8);
  // a cap that covers hair hides its top; a mask or a whole head covers more
  const worn = headgear(m, acc, z);
  if (t.style === 'bald' || worn === 'all') return;

  // hair: a cap from a hairline high on the forehead, and behind it a shell down to the neck, the jaw or the shoulders
  const drop = Math.max(0, Math.min(1, t.fall));
  const long = drop > 0.25;
  const deep = shade(hair, 0.93);
  m.ball(0, -1, z + 0.35, 3.88, 3.36, 4.3, deep, 14, -0.9, 0.96);
  if (long) {
    const down = 2.4 + drop * 5.4;
    m.lathe(0, -1.95, z - down, [2.7, 0, 3.6, 0.7, 3.95, 2.2, 3.95, down - 0.4, 3.5, down + 1.6], deep, 16, 0.63, true);
  }
  for (const side of [-1, 1])
    if (long) m.limb(side * 3.1, 0.85, z + 2.1, side * 3.6, 1.2, z - 1.2 - drop * 5, 1.4, 0.55, hair, 8);
    else m.limb(side * 3.3, 0.75, z + 2, side * 3.45, 0.95, z + 0.1, 0.8, 0.3, hair, 5);
  if (worn !== 'top') {
    m.ball(0, -0.4, z + 0.5, 4.02, 4.02, 4.24, hair, 18, 0.28, 1);
    // locks over the forehead: combed to one side, or parted in the middle when the hair is long
    for (const u of long ? [-1, -0.62, 0.62, 1] : [-1, -0.5, 0, 0.5, 1])
      m.limb(
        u * 1.75 - 0.35,
        1.9,
        z + 4,
        u * 2.75 + (long ? u * 0.35 : 0.45),
        3.66 - u * u * 0.85,
        z + 1.75 - u * u * 0.55,
        1.18,
        0.4,
        shade(hair, 1 + u * 0.04),
        6,
      );
    if (t.style === 'spiky')
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4,
          k = i / 8;
        const px = Math.cos(a) * (0.6 + k * 2.4),
          py = Math.sin(a) * (0.6 + k * 2.4) - 0.6;
        m.limb(px, py, z + 4.1 - k * 1.2, px * 1.6, py * 1.6, z + 6.9 - k * 1.7, 1.3, 0.2, hair, 6, false);
      }
  }
  if (t.style === 'bun') m.ball(0, -2.3, z + 4.2, 1.95, 1.95, 1.8, hair, 10);
}

/** Hats, glasses, beards: the character's accessory by its group in the catalog. Says how much of the hair it hides. */
function headgear(m: Geometry, acc: number, z: number): 'top' | 'all' | null {
  const part = acc >= 0 ? CHARS.acc[acc] : undefined;
  if (!part?.rgb) return null;
  const c = paint((part.rgb[0] << 16) | (part.rgb[1] << 8) | part.rgb[2], M.cloth);
  const name = part.id;
  if (/Snapback|Policeman|Postman|General/.test(name)) {
    m.ball(0, -0.2, z + 1.5, 4.15, 4.25, 3.4, c, 16, 0, 1);
    m.lathe(0, -0.2, z + 1.2, [4.15, 0, 4.2, 0.7], shade(c, 0.8), 16);
    m.box(0, 4.6, z + 1.35, 5.4, 3.4, 0.5, shade(c, 0.8), 0, 0.25);
    return 'top';
  }
  if (/Beanie|Ladybug|Bee|Soldier|Worker_Helmet/.test(name)) {
    const hard = /Helmet/.test(name);
    m.ball(0, -0.25, z + 1.2, 4.2, 4.3, 4.1, hard ? shade(c, 1.1) : c, 16, 0, 1);
    m.lathe(
      0,
      -0.25,
      z + 0.8,
      [4.25, 0, 4.5, 0.3, 4.5, hard ? 0.7 : 1.4, 4.2, hard ? 0.9 : 1.6],
      shade(c, 0.86),
      16,
      1,
      true,
    );
    if (/Bee|Ladybug/.test(name)) for (const s of [-1, 1]) m.limb(s, 0, z + 5, s * 2, 0.4, z + 7.4, 0.25, 0.55, ink, 5);
    return 'top';
  }
  if (/Detective|Cylinder|Chef|Party|Scout/.test(name)) {
    const tall = /Cylinder|Chef/.test(name) ? 5.4 : /Party/.test(name) ? 7 : 3.2;
    const brim = /Chef|Party/.test(name) ? 4.1 : 6;
    m.lathe(
      0,
      -0.2,
      z + 1.6,
      [brim, 0, brim, 0.45, 4, 0.7, /Party/.test(name) ? 0.2 : /Chef/.test(name) ? 4.7 : 3.7, tall],
      c,
      16,
    );
    if (!/Party/.test(name)) m.disc(0, -0.2, z + 1.6 + tall, /Chef/.test(name) ? 4.7 : 3.7, c, 16);
    return 'top';
  }
  if (/Bataclava/.test(name)) {
    m.ball(0, -0.05, z, 3.75, 3.85, 4.2, c, 16);
    m.box(0, 3.3, z + 0.2, 4.4, 1.1, 1.7, paint('#e9b996', M.skin), 0, 0.5);
    for (const s of [-1, 1]) m.ball(s * 1.3, 3.82, z + 0.2, 0.5, 0.2, 0.7, ink, 7);
    return 'all';
  }
  if (/Pumpkin/.test(name)) {
    m.ball(0, 0, z + 0.2, 4.7, 4.7, 4.3, c, 16, -1, 1, 0.03, 2);
    for (const s of [-1, 1]) m.ball(s * 1.7, 4.3, z + 0.8, 0.8, 0.4, 0.9, paint('#ffd257', M.glow), 6);
    return 'all';
  }
  if (/Glasses|Monocle/.test(name)) {
    const dark = part.rgb[0] + part.rgb[1] + part.rgb[2] < 330;
    for (const s of /Monocle/.test(name) ? [1] : [-1, 1]) {
      m.box(s * 1.5, 3.95, z - 0.55, 2.1, 0.3, 1.5, dark ? ink : c, 0, 0.12);
      if (!dark) m.box(s * 1.5, 4.06, z - 0.33, 1.6, 0.25, 1.05, paint('#cfe6f2', M.glass), 0, 0.1);
      m.limb(s * 2.5, 3.7, z + 0.3, s * 3.6, 0.4, z + 0.2, 0.15, 0.15, ink, 4, false);
    }
    m.box(0, 3.98, z + 0.2, 1, 0.25, 0.3, ink);
  } else if (/Mask/.test(name)) m.ball(0, 1, z - 1.5, 3.1, 3.05, 2, paint('#e8eef2', M.cloth), 12);
  else if (/Beard/.test(name)) m.ball(0, 0.9, z - 1.95, 3.15, 2.95, 2.3, c, 12, -1, 0.5);
  else if (/Mustache/.test(name)) for (const s of [-1, 1]) m.ball(s * 0.75, 3.6, z - 1.15, 0.85, 0.3, 0.36, c, 7);
  else if (/Backpack/.test(name)) {
    m.box(0, -4.3, z - 12.4, 6, 3, 8, c, 0, 1);
    for (const s of [-1, 1]) m.limb(s * 2.4, 2.2, z - 7.4, s * 2.6, 0, z - 4.2, 0.45, 0.45, shade(c, 0.8), 5);
  }
  return null;
}

/** Positions of one stride that are kept: at 60 pictures a second hardly one is shown twice. */
const STEPS = 32;
/** People whose shapes are kept. */
const PEOPLE = 60;

/**
 * Draws people from shapes that were built once: a person who stands, sits or walks is only put in another place. A pose is
 * built again when the look changes (or its pictures have been read), or when it is seen from another distance.
 */
export function avatarBatch() {
  const kept = new Map<string, { look: Look; version: number; detail: number; poses: Map<string, Shape> }>();
  const draft = new Geometry();
  return (draw: Geometry, actor: Figure, look: Look, uid: string, mine: boolean, speaking: boolean) => {
    const version = traitsVersion();
    const { detail } = draw;
    let own = kept.get(uid);
    if (!own || own.look !== look || own.version !== version || own.detail !== detail)
      own = { look, version, detail, poses: new Map() };
    // who was drawn last stays longest
    kept.delete(uid);
    kept.set(uid, own);
    if (kept.size > PEOPLE) kept.delete(kept.keys().next().value!);

    const walking = actor.moving && !actor.sit;
    const step = walking ? ((Math.round((actor.walk / TAU) * STEPS) % STEPS) + STEPS) % STEPS : 0;
    const pose = [actor.sit ? (actor.dir === 'up' ? 'desk' : 'sit') : walking ? step : 'stand', mine, speaking].join();
    let shape = own.poses.get(pose);
    if (!shape) {
      draft.reset();
      draft.detail = detail;
      person(draft, { ...actor, walk: (step / STEPS) * TAU }, look, uid, mine, speaking);
      shape = draft.shape();
      own.poses.set(pose, shape);
    }
    draw.spots.push([actor.x, actor.y]);
    draw.append(shape, actor.x, actor.y, yaw[actor.dir]);
  };
}

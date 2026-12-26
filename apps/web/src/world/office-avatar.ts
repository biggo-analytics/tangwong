import type { Dir, Look } from '@tangwong/protocol';
import { lzTraits, traitsVersion, warmLzTraits } from '../art/lz-traits';
import { lzOf } from '../lib/look-lz';
import { Geometry } from './office-gl';
import type { OfficeDraw } from './office-model';

const yaw = { down: 0, left: Math.PI / 2, up: Math.PI, right: -Math.PI / 2 };
const ink = '#242236';
const denim = '#394963';

/** A small block figure in the colours of the map character's layered look. */
export function drawAvatar(
  draw: OfficeDraw,
  actor: { x: number; y: number; dir: Dir; walk: number; moving: boolean; sit: boolean },
  look: Look,
  uid: string,
  mine: boolean,
  speaking: boolean,
): void {
  const { x, y, dir, sit, moving, walk } = actor;
  // the same character as the map: the layered look (or the one their id gives), as plain colours and a hair shape
  const lz = lzOf(look, uid);
  void warmLzTraits(lz);
  const { skin, hair, shirt, style } = lzTraits(lz);
  const angle = yaw[dir];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Build in local coordinates, with the face and toes pointing along +y.
  function part(u: number, v: number, z: number, w: number, d: number, h: number, color: string) {
    draw.box(x + u * c - v * s, y + u * s + v * c, z, w, d, h, color, angle);
  }

  draw.shadow(x, y, 0.24, 7.3, 5.5);
  if (mine || speaking) {
    const r = sit ? 9.5 : 7.8;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      draw.box(x - Math.sin(a) * r, y + Math.cos(a) * r, 0.6, r * 0.72, 1, 0.25, speaking ? '#21ed9b' : '#fff7d9', a);
    }
  }

  // The forward swing lifts one foot while the other supports the body. Hands swing opposite the feet.
  const walking = moving && !sit;
  const stride = walking ? Math.sin(walk) : 0;
  const swing = walking ? Math.cos(walk) : 0;
  const rise = sit ? -1.3 : 0.48 * stride * stride;
  for (const side of [-1, 1]) {
    const leg = side * 1.8;
    const step = stride * side;
    const foot = sit ? 6.6 : 2.5 * step;
    const lift = Math.max(0, swing * side) * 1.4;
    part(leg, foot + 0.6, lift, 3.1, 4.2, 1.8, ink);
    if (sit) {
      part(leg, foot, 1.7, 2.9, 2.8, 6.6, denim);
      part(leg, 3.25, 7.35, 3.1, 9.3, 2.3, denim);
    } else {
      part(leg, foot * 0.84, lift + 1.7, 2.9, 3, 3.6, denim);
      part(leg, foot * 0.3, lift + 4.7, 3.1, 3.4, 5.8 + rise - lift, denim);
    }
    const arm = side * 4.6;
    part(arm, sit ? 0.8 : -step, 12.3 + rise, 2.4, 3.6, 3.7, shirt);
    part(arm, sit ? 2.6 : -2.2 * step, sit ? 10.1 : 9.6 + rise, 2.1, sit ? 4.5 : 2.5, 3.1, skin);
  }
  part(0, 0, 10.2 + rise, 7.5, 5, 6.5, shirt);
  part(0, 0, 16 + rise, 3.5, 3.5, 1.6, skin);

  const head = 17 + rise;
  part(0, 0.1, head, 9.6, 8.5, 7.9, skin);
  for (const side of [-1, 1]) {
    part(side * 4.95, 0.9, head + 2.1, 1.2, 2.1, 2, skin);
    part(side * 2.15, 4.4, head + 2.7, 1.15, 0.38, 1.8, ink);
    part(side * 3.35, 4.4, head + 1.75, 1.45, 0.28, 0.8, '#e8907a');
  }
  part(0, 4.4, head + 1.35, 1.65, 0.32, speaking ? 1.25 : 0.5, '#893f37');

  const long = style === 'long' || style === 'bob';
  const base = style === 'long' ? -4 : style === 'bob' ? -0.4 : 2;
  const top = style === 'bald' ? 5.1 : 7.4;
  part(0, -3.8, head + base, 10, 2.5, top - base, hair);
  for (const side of [-1, 1]) {
    const bottom = long ? base : 3.5;
    part(side * 4.85, -0.3, head + bottom, 1.25, long ? 8.8 : 7.2, top - bottom, hair);
  }
  if (style === 'bald') return;
  part(0, -0.2, head + 6.6, 10.8, 9.8, 2.6, hair);
  part(-2.5, 4.3, head + 5.45, 4.4, 1.2, 2, hair);
  if (style === 'bun') part(0, -3.6, head + 8.4, 4.8, 4.2, 3.2, hair);
  if (style === 'spiky') {
    for (const i of [-1, 0, 1]) {
      draw.cylinder(x + i * 3 * c, y + i * 3 * s, head + 9, 1.7, i === 0 ? 2.5 : 2, hair, 0, 4);
    }
  }
}

type Figure = Parameters<typeof drawAvatar>[1];

// A speaker change or a moving camera repaints the whole batch. Keep geometry
// only as long as its stationary actor lives; walking poses are never cached.
export function avatarBatch() {
  const cache = new WeakMap<
    Figure,
    {
      geometry: Geometry;
      x: number;
      y: number;
      dir: Dir;
      sit: boolean;
      look: Look;
      uid: string;
      mine: boolean;
      speaking: boolean;
      version: number;
    }
  >();
  return (draw: Geometry, actor: Figure, look: Look, uid: string, mine: boolean, speaking: boolean) => {
    if (actor.moving) return drawAvatar(draw, actor, look, uid, mine, speaking);
    const { x, y, dir, sit } = actor;
    const version = traitsVersion();
    const hit = cache.get(actor);
    if (
      hit &&
      hit.x === x &&
      hit.y === y &&
      hit.dir === dir &&
      hit.sit === sit &&
      hit.look === look &&
      hit.uid === uid &&
      hit.mine === mine &&
      hit.speaking === speaking &&
      hit.version === version
    ) {
      draw.appendAvatar(hit.geometry);
      return;
    }
    const geometry = hit?.geometry ?? new Geometry();
    geometry.reset();
    drawAvatar(geometry, actor, look, uid, mine, speaking);
    cache.set(actor, { geometry, x, y, dir, sit, look, uid, mine, speaking, version });
    draw.appendAvatar(geometry);
  };
}

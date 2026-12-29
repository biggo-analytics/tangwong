import { expect } from 'vitest';
import { type Geometry, M, STRIDE } from '../src/world/office-mesh';

/**
 * Reads a finished mesh of the 3D office without a graphics card: every place is a number, every index has its vertex, and
 * every triangle faces the way its normals point (a triangle that faces inward is not drawn at all).
 */
export function checkMesh(m: Geometry) {
  const { floats, bytes, solid, clear } = m.arrays;
  const normals = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let lost = 0,
    outside = 0,
    short = 0,
    inward = 0,
    empty = 0;
  for (let i = 0; i < m.count; i++) {
    for (let k = 0; k < 3; k++) if (!Number.isFinite(floats[i * 6 + k])) lost++;
    // (the halo of a lamp keeps its size in the normal)
    const n = i * STRIDE + 12;
    if (bytes[n + 7] !== M.halo && Math.hypot(normals[n]!, normals[n + 1]!, normals[n + 2]!) < 40) short++;
  }
  for (const list of [solid, clear]) for (const i of list) if (i >= m.count) outside++;
  const at = (v: number, k: number) => floats[v * 6 + k]!;
  for (let i = 0; i < solid.length; i += 3) {
    const [a, b, c] = [solid[i]!, solid[i + 1]!, solid[i + 2]!];
    const [ux, uy, uz] = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2)];
    const [vx, vy, vz] = [at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)];
    const across = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (Math.hypot(...across) < 1e-5) empty++;
    // a blade is one leaf with a front and a back, lit alike
    if (bytes[a * STRIDE + 19] === M.leaf) continue;
    let along = 0;
    for (let k = 0; k < 3; k++) for (const v of [a, b, c]) along += across[k]! * normals[v * STRIDE + 12 + k]!;
    if (along < 0) inward++;
  }
  expect({ lost, outside, short, inward, empty }).toEqual({ lost: 0, outside: 0, short: 0, inward: 0, empty: 0 });
  expect(solid.length % 3).toBe(0);
  expect(clear.length % 6).toBe(0);
}

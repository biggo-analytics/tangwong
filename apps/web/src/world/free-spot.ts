// Search a whole set of positions against one synchronous snapshot. Individual footsteps use hits()
// directly. A proposed destination still has to pass the live permission and zone checks in World.
import { houseRect, type Layout, TILE } from '@tangwong/protocol';
import { worldWasm } from '../lib/browser-wasm';
import type { Rect } from './auto-door';

type Point = { x: number; y: number };
type Accept = (x: number, y: number) => boolean;
type Snapshot = () => { layout: Layout; solids: readonly Rect[] };

function floor(snapshot: Snapshot, radial: boolean) {
  const runtime = worldWasm();
  if (!runtime || TILE !== 16) return;
  const { layout, solids } = snapshot();
  const land = [houseRect(layout), ...layout.land];
  const view = runtime.scratchView();
  let offset = 0;
  if ((land.length + solids.length) * 32 + (radial ? 24 * 16 : 0) > view.byteLength) return;
  const put = (n: number) => {
    view.setFloat64(offset, n, true);
    offset += 8;
  };
  const rect = (x: number, y: number, w: number, h: number) => {
    put(x);
    put(y);
    put(x + w);
    put(y + h);
  };
  if (radial)
    for (const v of rays()) {
      put(v.x);
      put(v.y);
    }
  for (const r of land) rect(r.x, r.y, r.w, r.h);
  for (const r of solids) rect(...r);
  return { wasm: runtime.wasm, scratchView: runtime.scratchView, lands: land.length, solids: solids.length };
}

// Copy before calling a live predicate: it may reuse the world module's scratch buffer.
function options(view: DataView, n: number, limit: number) {
  const indices: number[] = [];
  if (n > 32) return indices;
  for (let i = 0; i < n; i++) {
    const index = view.getUint32(i * 4, true);
    if (index >= limit) return [];
    indices.push(index);
  }
  return indices;
}

/** Inclusive offsets from the requested destination, in row-major order. */
export function nearestGrid(
  center: Point,
  offsets: [number, number, number, number],
  step: 2 | 4,
  snapshot: Snapshot,
  accept: Accept,
): Point | null {
  const [dx, dy, endX, endY] = offsets;
  const cols = Math.floor((endX - dx) / step) + 1;
  const rows = Math.floor((endY - dy) / step) + 1;
  const f = cols * rows >= 64 && cols <= 1024 && rows <= 1024 && floor(snapshot, false);
  if (f) {
    const i = f.wasm.world_grid(f.lands, f.solids, center.x, center.y, dx, dy, cols, rows, step);
    if (i === -1) return null;
    if (i >= 0 && i < rows * cols) {
      const x = center.x + (dx + (i % cols) * step);
      const y = center.y + (dy + Math.floor(i / cols) * step);
      if (accept(x, y)) return { x, y };
      if (Number.isInteger(dx) && Number.isInteger(dy) && Math.abs(dx) <= 4096 && Math.abs(dy) <= 4096) {
        const next = floor(snapshot, false);
        if (next) {
          const n = next.wasm.world_grid_options(
            next.lands,
            next.solids,
            center.x,
            center.y,
            dx,
            dy,
            cols,
            rows,
            step,
            i,
          );
          // Compare in browser arithmetic, breaking exact ties in original row-major order.
          const points = options(next.scratchView(), n, rows * cols).map((index) => {
            const u = dx + (index % cols) * step;
            const v = dy + Math.floor(index / cols) * step;
            return { index, d: Math.hypot(u, v), px: center.x + u, py: center.y + v };
          });
          points.sort((a, b) => a.d - b.d || a.index - b.index);
          for (const { px, py } of points) if (accept(px, py)) return { x: px, y: py };
        }
      }
    }
  }
  // A rejected prediction can have a different valid neighbour, e.g. outside a locked meeting.
  let best: Point | null = null;
  let distance = Infinity;
  for (let j = dy; j <= endY; j += step)
    for (let i = dx; i <= endX; i += step) {
      const x = center.x + i;
      const y = center.y + j;
      const d = Math.hypot(i, j);
      if (d < distance && accept(x, y)) {
        distance = d;
        best = { x, y };
      }
    }
  return best;
}

let directions: Point[] | undefined;
function rays() {
  directions ??= Array.from({ length: 24 }, (_, i) => {
    const angle = (i / 24) * Math.PI * 2;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
  return directions;
}

/** The original rescue spiral uses the first free ray at each successive 2px radius. */
export function nearestRadial(center: Point, snapshot: Snapshot, accept: Accept): Point | null {
  // A shallow overlap often clears in the first few steps, before a floor copy would pay off.
  for (const v of rays()) {
    const x = center.x + v.x * 2;
    const y = center.y + v.y * 2;
    if (accept(x, y)) return { x, y };
  }
  const f = floor(snapshot, true);
  if (f) {
    const i = f.wasm.world_radial(f.lands, f.solids, center.x, center.y);
    if (i === -1) return null;
    if (i >= 0 && i < 160 * 24) {
      const v = rays()[i % 24]!;
      const r = (Math.floor(i / 24) + 1) * 2;
      const x = center.x + v.x * r;
      const y = center.y + v.y * r;
      if (accept(x, y)) return { x, y };
      const next = floor(snapshot, true);
      if (next) {
        const n = next.wasm.world_radial_options(next.lands, next.solids, center.x, center.y, i);
        for (const index of options(next.scratchView(), n, 160 * 24)) {
          const ray = rays()[index % 24]!;
          const radius = (Math.floor(index / 24) + 1) * 2;
          const px = center.x + ray.x * radius;
          const py = center.y + ray.y * radius;
          if (accept(px, py)) return { x: px, y: py };
        }
      }
    }
  }
  for (let r = 4; r <= 320; r += 2)
    for (const v of rays()) {
      const x = center.x + v.x * r;
      const y = center.y + v.y * r;
      if (accept(x, y)) return { x, y };
    }
  return null;
}

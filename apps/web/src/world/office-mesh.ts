// The triangles of the 3D office, built on the CPU. x runs to the right, y toward the viewer and z up, in map pixels.
//
// A vertex is 24 bytes: its place (3 floats), its normal and the wall it moves with (4 signed bytes), its colour and
// material (4 bytes) and two more numbers (a point on the picture sheet, or a second colour and the way of the grain).
import type { PickBox } from './office-camera';

export const STRIDE = 24;

/** What a surface is made of. The number travels in the fourth byte of the colour; office-shader.ts has a recipe for each. */
export const M = {
  matte: 0,
  wood: 1,
  metal: 2,
  gloss: 3,
  cloth: 4,
  leaf: 5,
  glow: 6,
  skin: 7,
  hair: 8,
  glass: 9,
  sheet: 10,
  screen: 11,
  stone: 12,
  soil: 13,
  plank: 14,
  tile: 15,
  slab: 16,
  brick: 17,
  herring: 18,
  check: 19,
  plate: 20,
  grass: 21,
  loose: 22,
  water: 23,
  board: 24,
  rib: 25,
  wallTile: 26,
  rug: 27,
  blob: 28,
  pane: 29,
  ring: 30,
  halo: 31,
  view: 32,
} as const;
export type Material = (typeof M)[keyof typeof M];

/** A colour and what it is made of, in one number (rgb in the low 24 bits). */
export type Paint = number;
export const paint = (color: string | number, material: Material = M.matte): Paint =>
  (typeof color === 'string' ? Number.parseInt(color.slice(1), 16) : color & 0xffffff) + material * 0x1000000;
/** The same surface, lighter (k > 1) or darker (k < 1). */
export function shade(p: Paint, k: number): Paint {
  const ch = (n: number) => Math.max(0, Math.min(255, Math.round(n * k)));
  return p - (p & 0xffffff) + ((ch((p >> 16) & 255) << 16) | (ch((p >> 8) & 255) << 8) | ch(p & 255));
}
/** Another material in the same colour. */
export const as = (p: Paint, material: Material): Paint => (p & 0xffffff) + material * 0x1000000;
/** A colour between two (t = 0 is the first), made of what the first one is made of. */
export function blend(a: Paint, b: Paint, t: number): Paint {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return a - (a & 0xffffff) + (ch(16) | ch(8) | ch(0));
}
/** A colour squeezed into 16 bits (5, 6, 5), for the second colour of a pattern. */
const pack565 = (p: Paint) => (((p >> 19) & 31) << 11) | (((p >> 10) & 63) << 5) | ((p >> 3) & 31);

/** Which wall a piece of the building belongs to: walls between the camera and their room sink into the floor. */
export const SINK = { none: 0, n: 1, s: 2, w: 3, e: 4, h: 5, v: 6 } as const;
export type Side = keyof typeof SINK;
/** Added to a wall's number for what hangs on it: it leaves completely, while the foot of the wall stays. */
export const HUNG = 6;

/** A rectangle on the picture sheet, as fractions of its width and height (0 to 1). */
export interface SheetRect {
  u: number;
  v: number;
  w: number;
  h: number;
}

type Vec = [number, number, number];
/** Triangles from `from` on (`count` indices), and the box they fill. */
export interface Part {
  from: number;
  count: number;
  min: Vec;
  max: Vec;
}
/** A finished shape: its vertices and the two lists of triangles over them. */
export interface Shape {
  count: number;
  bytes: Uint8Array;
  solid: Uint32Array;
  clear: Uint32Array;
}
/** The fewest triangles worth a part of their own. */
const PART = 700;
const TAU = Math.PI * 2;
const HALF = Math.PI / 2;

export class Geometry {
  private bytes = new ArrayBuffer(STRIDE * 4096);
  private f32 = new Float32Array(this.bytes);
  private i8 = new Int8Array(this.bytes);
  private u8 = new Uint8Array(this.bytes);
  private u16 = new Uint16Array(this.bytes);
  /** Vertices so far. */
  count = 0;
  private solid = new Uint32Array(16384);
  private solids = 0;
  /** Drawn after everything else, over it: glass you can look through and soft contact shadows. */
  private clear = new Uint32Array(1024);
  private clears = 0;

  readonly picks: PickBox[] = [];
  /** The box of the piece being built: every vertex makes it larger. */
  private pick: PickBox | null = null;
  /** Where people are: the light looks for their shadows only around these places. */
  readonly spots: [x: number, y: number][] = [];
  /** Where the triangles of a new part begin: parts out of view are not drawn. */
  private marks: number[] = [];
  /** 0: the fewest triangles (weak machines), 1: normal, 2: smooth round edges. */
  detail: 0 | 1 | 2 = 2;

  // where the next shapes go: a turn about the vertical axis, then a move
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private c = 1;
  private s = 0;
  private kept: [number, number, number, number, number] = [0, 0, 0, 1, 0];
  private wall = 0;
  private a = 0;
  private b = 0;

  /** Everything after this belongs to one placed piece, for picking with the pointer, until the next one or `pieceEnd`. */
  piece(id: number) {
    this.mark();
    this.pick = { id, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    this.picks.push(this.pick);
  }
  /** What comes next is the building again. Without this the last piece would take every click on it. */
  pieceEnd() {
    this.pick = null;
  }

  /** The shapes from here on may be drawn or left out on their own. Call it where the building goes on in another place. */
  mark() {
    if (this.solids - (this.marks[this.marks.length - 1] ?? 0) >= PART * 3) this.marks.push(this.solids);
  }

  /** The parts with the box each one fills, so that a frame can leave out what it does not show. */
  parts(): Part[] {
    const ends = [...this.marks.filter((n) => n > 0 && n < this.solids), this.solids];
    let from = 0;
    return ends.map((to) => {
      const min: Vec = [Infinity, Infinity, Infinity],
        max: Vec = [-Infinity, -Infinity, -Infinity];
      for (let i = from; i < to; i++) {
        const f = this.solid[i]! * 6;
        for (const k of [0, 1, 2] as const) {
          const n = this.f32[f + k]!;
          if (n < min[k]) min[k] = n;
          if (n > max[k]) max[k] = n;
        }
      }
      const part = { from, count: to - from, min, max };
      from = to;
      return part;
    });
  }

  /** Shapes from here on are given around this point, turned by this angle. Without arguments: the map itself. */
  at(x = 0, y = 0, z = 0, angle = 0) {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.c = Math.cos(angle);
    this.s = Math.sin(angle);
    return this;
  }

  /** Go on from the present place: a move and a turn within it. `back` returns to where it was. */
  move(x: number, y: number, z: number, angle = 0) {
    this.kept = [this.ox, this.oy, this.oz, this.c, this.s];
    const { c, s } = this;
    this.ox += x * c - y * s;
    this.oy += x * s + y * c;
    this.oz += z;
    const ca = Math.cos(angle),
      sa = Math.sin(angle);
    this.c = c * ca - s * sa;
    this.s = s * ca + c * sa;
    return this;
  }
  back() {
    [this.ox, this.oy, this.oz, this.c, this.s] = this.kept;
  }

  /** Shapes from here on are part of this wall (`hung`: only hang on it). */
  on(side: Side = 'none', hung = false) {
    this.wall = side === 'none' ? 0 : SINK[side] + (hung ? HUNG : 0);
    if (this.pick && this.wall) this.pick.wall = this.wall;
    return this;
  }

  /** The second colour of a pattern, for the shapes from here on (0: none). */
  second(color: Paint = 0) {
    this.a = pack565(color) / 65535;
    return this;
  }

  reset() {
    this.picks.length = 0;
    this.pick = null;
    this.spots.length = 0;
    this.marks.length = 0;
    this.count = 0;
    this.solids = 0;
    this.clears = 0;
    this.at().on().second();
  }

  get triangles() {
    return this.solids / 3;
  }

  private roomFor(vertices: number, solid: number, clear = 0) {
    const need = (this.count + vertices) * STRIDE;
    if (need > this.bytes.byteLength) {
      const bytes = new ArrayBuffer(Math.max(this.bytes.byteLength * 2, need));
      const all = new Uint8Array(bytes);
      all.set(this.u8);
      this.bytes = bytes;
      this.u8 = all;
      this.f32 = new Float32Array(bytes);
      this.i8 = new Int8Array(bytes);
      this.u16 = new Uint16Array(bytes);
    }
    if (this.solids + solid > this.solid.length) {
      const next = new Uint32Array(Math.max(this.solid.length * 2, this.solids + solid));
      next.set(this.solid);
      this.solid = next;
    }
    if (this.clears + clear > this.clear.length) {
      const next = new Uint32Array(Math.max(this.clear.length * 2, this.clears + clear));
      next.set(this.clear);
      this.clear = next;
    }
  }

  /** What was built so far, to be placed again and again with `append`. */
  shape(): Shape {
    return {
      count: this.count,
      bytes: this.u8.slice(0, this.count * STRIDE),
      solid: this.solid.slice(0, this.solids),
      clear: this.clear.slice(0, this.clears),
    };
  }

  /** Put a finished shape at this place, turned about its upright axis. Far cheaper than building it again. */
  append(shape: Shape, x = 0, y = 0, angle = 0) {
    const { count, bytes, solid, clear } = shape;
    this.roomFor(count, solid.length, clear.length);
    this.u8.set(bytes, this.count * STRIDE);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const { f32, i8 } = this;
    for (let i = this.count, end = i + count; i < end; i++) {
      const f = i * 6,
        n = i * STRIDE + 12;
      const px = f32[f]!,
        py = f32[f + 1]!;
      f32[f] = x + px * c - py * s;
      f32[f + 1] = y + px * s + py * c;
      const nx = i8[n]!,
        ny = i8[n + 1]!;
      i8[n] = nx * c - ny * s;
      i8[n + 1] = nx * s + ny * c;
    }
    const base = this.count;
    const link = (to: Uint32Array, at: number, from: Uint32Array) => {
      for (let i = 0; i < from.length; i++) to[at + i] = from[i]! + base;
      return at + from.length;
    };
    this.solids = link(this.solid, this.solids, solid);
    this.clears = link(this.clear, this.clears, clear);
    this.count += count;
  }

  /** One vertex in local coordinates. */
  private put(x: number, y: number, z: number, nx: number, ny: number, nz: number, p: Paint, a = this.a, b = this.b) {
    const { c, s } = this;
    const i = this.count++;
    const f = i * 6;
    const px = this.ox + x * c - y * s;
    const py = this.oy + x * s + y * c;
    const pz = this.oz + z;
    this.f32[f] = px;
    this.f32[f + 1] = py;
    this.f32[f + 2] = pz;
    const n = i * STRIDE + 12;
    this.i8[n] = (nx * c - ny * s) * 127;
    this.i8[n + 1] = (nx * s + ny * c) * 127;
    this.i8[n + 2] = nz * 127;
    this.i8[n + 3] = this.wall;
    this.u8[n + 4] = p >> 16;
    this.u8[n + 5] = p >> 8;
    this.u8[n + 6] = p;
    this.u8[n + 7] = p / 0x1000000;
    this.u16[n / 2 + 4] = a * 65535;
    this.u16[n / 2 + 5] = b * 65535;
    if (this.pick) {
      const { min, max } = this.pick;
      if (px < min[0]) min[0] = px;
      if (py < min[1]) min[1] = py;
      if (pz < min[2]) min[2] = pz;
      if (px > max[0]) max[0] = px;
      if (py > max[1]) max[1] = py;
      if (pz > max[2]) max[2] = pz;
    }
    return i;
  }

  private tri(a: number, b: number, c: number) {
    this.solid[this.solids++] = a;
    this.solid[this.solids++] = b;
    this.solid[this.solids++] = c;
  }

  /** Two triangles over the last four vertices, given around the outline. */
  private quad(i: number) {
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
  }

  /** A flat rectangle lying on the floor (or a table), seen from above. */
  flat(x: number, y: number, z: number, w: number, d: number, p: Paint, r?: SheetRect) {
    if (w <= 0 || d <= 0) return;
    this.roomFor(4, 6);
    const [u0, v0, u1, v1] = corners(r, this.a, this.b);
    const i = this.put(x - w / 2, y - d / 2, z, 0, 0, 1, p, u0, v0);
    this.put(x + w / 2, y - d / 2, z, 0, 0, 1, p, u1, v0);
    this.put(x + w / 2, y + d / 2, z, 0, 0, 1, p, u1, v1);
    this.put(x - w / 2, y + d / 2, z, 0, 0, 1, p, u0, v1);
    this.quad(i);
  }

  /** A flat ring on the floor, `wide` across. */
  ring(x: number, y: number, z: number, r: number, wide: number, p: Paint, sides = 28) {
    this.roomFor((sides + 1) * 2, sides * 6);
    const first = this.count;
    for (let j = 0; j <= sides; j++) {
      const t = (j / sides) * TAU;
      for (const k of [r - wide / 2, r + wide / 2]) this.put(x + Math.cos(t) * k, y + Math.sin(t) * k, z, 0, 0, 1, p);
    }
    for (let j = 0; j < sides; j++) {
      const a = first + j * 2;
      this.tri(a, a + 1, a + 3);
      this.tri(a, a + 3, a + 2);
    }
  }

  /** An upright rectangle that faces the front (+y, or -y when `back`), standing on z. */
  front(x: number, y: number, z: number, w: number, h: number, p: Paint, r?: SheetRect, back = false) {
    if (w <= 0 || h <= 0) return;
    this.roomFor(4, 6);
    const k = back ? -1 : 1;
    const [u0, v0, u1, v1] = corners(r, this.a, this.b);
    const i = this.put(x - (w / 2) * k, y, z, 0, k, 0, p, u0, v1);
    this.put(x - (w / 2) * k, y, z + h, 0, k, 0, p, u0, v0);
    this.put(x + (w / 2) * k, y, z + h, 0, k, 0, p, u1, v0);
    this.put(x + (w / 2) * k, y, z, 0, k, 0, p, u1, v1);
    this.quad(i);
  }

  /** One slice of a round thing that stands upright and faces the front: from its middle to two points on the rim. */
  wedge(x: number, y: number, z: number, ax: number, az: number, bx: number, bz: number, p: Paint) {
    this.roomFor(3, 3);
    const i = this.put(x, y, z, 0, 1, 0, p);
    this.put(x + ax, y, z + az, 0, 1, 0, p);
    this.put(x + bx, y, z + bz, 0, 1, 0, p);
    // seen from the front, x runs to the right: the rim is given against the clock
    this.tri(i, i + 2, i + 1);
  }

  /**
   * A picture blown up into a round figure. `rows` says for each row of the picture (from the top) where the thing begins and
   * ends; every slice is an ellipse at most `deep` thick. `k` is the height of one row, `rect` the picture itself.
   */
  relief(
    rows: readonly (readonly [number, number, Paint] | null)[],
    w: number,
    h: number,
    k: number,
    z: number,
    deep: number,
    p: Paint,
    rect?: SheetRect,
  ) {
    const step = Math.max(this.detail === 2 ? 1 : 2, Math.round(h / (this.detail === 2 ? 22 : 12)));
    const n = this.detail === 0 ? 8 : 12;
    const cuts: (readonly [number, number, number, Paint] | null)[] = [];
    for (let at = 0; at <= h; at = at < h ? Math.min(h, at + step) : h + 1) {
      const row = rows[Math.min(h - 1, at)] ?? rows[Math.max(0, at - 1)] ?? null;
      cuts.push(row && [at, row[0], row[1], row[2]]);
    }
    this.roomFor(cuts.length * (n + 1) + cuts.length * 2, cuts.length * n * 9);
    const material = Math.floor(p / 0x1000000);
    let last = -1;
    cuts.forEach((cut, i) => {
      if (!cut) {
        last = -1;
        return;
      }
      const [at, a, b, color] = cut;
      const half = Math.max(0.4, (b - a) / 2 - 0.3),
        thick = Math.min(half, deep / 2);
      const cx = (a + b) / 2 - w / 2,
        pz = z + (h - at) * k;
      const own = as(color, material as Material);
      const ring = (up: number) => {
        const first = this.count;
        for (let j = 0; j <= n; j++) {
          const t = ((j % n) / n) * TAU;
          const c = Math.cos(t),
            s = Math.sin(t);
          const len = Math.hypot(c / half, s / thick);
          const flat = up ? 0 : 1;
          this.put(
            cx + c * half,
            s * thick,
            pz,
            (c / half / len) * flat,
            (s / thick / len) * flat,
            up,
            own,
            rect ? rect.u + (rect.w * (cx + c * half + w / 2)) / w : 0,
            rect ? rect.v + (rect.h * Math.min(h - 0.5, at + 0.5)) / h : 0,
          );
        }
        return first;
      };
      const first = ring(0);
      if (last >= 0)
        for (let j = 0; j < n; j++) {
          // the ring before this one lies higher
          this.tri(first + j, first + j + 1, last + j + 1);
          this.tri(first + j, last + j + 1, last + j);
        }
      if (last < 0 || (cuts[i - 1] && cuts[i - 1]![2] - cuts[i - 1]![1] < b - a - 3)) {
        // the top of the figure, and every ledge
        const lid = ring(1);
        for (let j = 1; j < n - 1; j++) this.tri(lid, lid + j, lid + j + 1);
      }
      last = first;
    });
  }

  /** The grain of a face runs along its longer side. */
  private grain(across: number, down: number) {
    this.b = down > across * 1.05 ? 1 : 0;
  }

  /**
   * A box centred on x, y with its foot on z. `r` rounds the upright edges and the top one. The underside is left out:
   * the camera never gets below the things it shows.
   */
  box(x: number, y: number, z: number, w: number, d: number, h: number, p: Paint, angle = 0, r = 0) {
    if (w <= 0 || d <= 0 || h <= 0) return;
    const round = this.detail === 0 ? 0 : Math.min(r, w / 2.02, d / 2.02, h);
    if (round > 0.05) return this.rounded(x, y, z, w, d, h, p, angle, round);
    this.roomFor(20, 30);
    const ca = Math.cos(angle),
      sa = Math.sin(angle);
    const hw = w / 2,
      hd = d / 2;
    const top = z + h;
    const side = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
      const n1 = nx * ca - ny * sa,
        n2 = nx * sa + ny * ca;
      const x1 = x + ax * ca - ay * sa,
        y1 = y + ax * sa + ay * ca,
        x2 = x + bx * ca - by * sa,
        y2 = y + bx * sa + by * ca;
      const i = this.put(x1, y1, z, n1, n2, 0, p);
      this.put(x1, y1, top, n1, n2, 0, p);
      this.put(x2, y2, top, n1, n2, 0, p);
      this.put(x2, y2, z, n1, n2, 0, p);
      this.quad(i);
    };
    this.grain(w, h);
    side(-hw, hd, hw, hd, 0, 1);
    side(hw, -hd, -hw, -hd, 0, -1);
    this.grain(d, h);
    side(hw, hd, hw, -hd, 1, 0);
    side(-hw, -hd, -hw, hd, -1, 0);
    this.grain(w * Math.abs(ca) + d * Math.abs(sa), d * Math.abs(ca) + w * Math.abs(sa));
    const i = this.put(x - hw * ca + hd * sa, y - hw * sa - hd * ca, top, 0, 0, 1, p);
    this.put(x + hw * ca + hd * sa, y + hw * sa - hd * ca, top, 0, 0, 1, p);
    this.put(x + hw * ca - hd * sa, y + hw * sa + hd * ca, top, 0, 0, 1, p);
    this.put(x - hw * ca - hd * sa, y - hw * sa + hd * ca, top, 0, 0, 1, p);
    this.quad(i);
    this.b = 0;
  }

  /** A box whose upright and top edges are rounded with normals that turn smoothly, so an edge catches the light. */
  private rounded(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    p: Paint,
    angle: number,
    r: number,
  ) {
    const ca = Math.cos(angle),
      sa = Math.sin(angle);
    // big soft shapes (cushions) get more steps than the edge of a cupboard
    const steps = this.detail > 1 && r > 1.2 ? 3 : 1;
    const ring = 4 * (steps + 1);
    const rows = steps + 2;
    this.roomFor(ring * rows + ring, ring * 6 * (rows - 1) + ring * 3);
    const hw = w / 2 - r,
      hd = d / 2 - r;
    const first = this.count;
    this.b = h > Math.max(w, d) ? 1 : 0;
    for (let k = 0; k < rows; k++) {
      // the foot, then the arc from the side to the top
      const lift = k === 0 ? 0 : ((k - 1) / steps) * HALF;
      const out = Math.cos(lift),
        up = Math.sin(lift);
      const pz = k === 0 ? z : z + h - r + r * up;
      for (let q = 0; q < 4; q++) {
        const cx = q === 0 || q === 3 ? hw : -hw,
          cy = q < 2 ? hd : -hd;
        for (let j = 0; j <= steps; j++) {
          const t = q * HALF + (j / steps) * HALF;
          const nx = Math.cos(t),
            ny = Math.sin(t);
          const lx = cx + nx * r * out,
            ly = cy + ny * r * out;
          this.put(
            x + lx * ca - ly * sa,
            y + lx * sa + ly * ca,
            pz,
            (nx * ca - ny * sa) * out,
            (nx * sa + ny * ca) * out,
            up,
            p,
          );
        }
      }
    }
    for (let k = 0; k < rows - 1; k++)
      for (let j = 0; j < ring; j++) {
        const a = first + k * ring + j,
          b = first + k * ring + ((j + 1) % ring);
        // (at the top the points of a corner have come together in one)
        if (k < rows - 2 || j % (steps + 1) === steps) this.tri(a, b + ring, a + ring);
        this.tri(a, b, b + ring);
      }
    this.grain(w * Math.abs(ca) + d * Math.abs(sa), d * Math.abs(ca) + w * Math.abs(sa));
    const last = first + (rows - 1) * ring;
    for (const j of [steps + 1, 2 * (steps + 1)]) this.tri(last, last + j, last + j + steps + 1);
    this.b = 0;
  }

  /** How many sides a round shape gets: `want` (or by its size) up close, fewer on the lighter levels. */
  private sides(r: number, want: number) {
    const n = want || (r < 1.2 ? 6 : r < 3 ? 10 : r < 8 ? 14 : 20);
    return this.detail === 2 ? n : Math.max(5, Math.round(n * (this.detail ? 0.7 : 0.5)));
  }

  /** A shape turned around an upright line: `profile` lists radius and height, from the foot up. */
  lathe(x: number, y: number, z: number, profile: readonly number[], p: Paint, sides = 0, squash = 1, smooth = false) {
    let widest = 0;
    for (let i = 0; i < profile.length; i += 2) widest = Math.max(widest, profile[i]!);
    const n = this.sides(widest, sides);
    const rows = profile.length / 2;
    this.roomFor((n + 1) * rows * 2, n * rows * 6);
    this.b = 1;
    const slope = (i: number): [number, number] => {
      const dr = profile[i * 2 + 2]! - profile[i * 2]!,
        dz = profile[i * 2 + 3]! - profile[i * 2 + 1]!;
      const len = Math.hypot(dr, dz) || 1;
      return [dz / len, -dr / len];
    };
    for (let i = 0; i < rows - 1; i++) {
      const here = slope(i);
      let from = here,
        to = here;
      if (smooth) {
        const mix = (a: [number, number], b: [number, number]): [number, number] => {
          const len = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
          return [(a[0] + b[0]) / len, (a[1] + b[1]) / len];
        };
        if (i) from = mix(here, slope(i - 1));
        if (i < rows - 2) to = mix(here, slope(i + 1));
      }
      const first = this.count;
      for (let j = 0; j <= n; j++) {
        const t = (j / n) * TAU;
        const nx = Math.cos(t),
          ny = Math.sin(t);
        this.put(
          x + nx * profile[i * 2]!,
          y + ny * profile[i * 2]! * squash,
          z + profile[i * 2 + 1]!,
          nx * from[0],
          ny * from[0],
          from[1],
          p,
        );
        this.put(
          x + nx * profile[i * 2 + 2]!,
          y + ny * profile[i * 2 + 2]! * squash,
          z + profile[i * 2 + 3]!,
          nx * to[0],
          ny * to[0],
          to[1],
          p,
        );
      }
      for (let j = 0; j < n; j++) {
        const a = first + j * 2;
        if (profile[i * 2]! > 0) this.tri(a, a + 2, a + 3);
        if (profile[i * 2 + 2]! > 0) this.tri(a, a + 3, a + 1);
      }
    }
    this.b = 0;
  }

  /** A round disc lying flat, seen from above. */
  disc(x: number, y: number, z: number, r: number, p: Paint, sides = 0, squash = 1) {
    const n = this.sides(r, sides);
    this.roomFor(n, n * 3);
    const first = this.count;
    for (let j = 0; j < n; j++) {
      const t = (j / n) * TAU;
      this.put(x + Math.cos(t) * r, y + Math.sin(t) * r * squash, z, 0, 0, 1, p);
    }
    for (let j = 1; j < n - 1; j++) this.tri(first, first + j, first + j + 1);
  }

  /** An upright cylinder (or cone) with a flat top. */
  cylinder(x: number, y: number, z: number, r: number, h: number, p: Paint, top = r, sides = 0, squash = 1) {
    if (r <= 0 || h <= 0) return;
    this.lathe(x, y, z, [r, 0, top, h], p, sides, squash);
    if (top > 0) this.disc(x, y, z + h, top, p, sides, squash);
  }

  /**
   * A ball stretched to three radii, centred on x, y, z. `from` and `to` cut it to a part of its height (-1 to 1), and
   * `rough` pushes its surface in and out, for leaves.
   */
  ball(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    p: Paint,
    sides = 0,
    from = -1,
    to = 1,
    rough = 0,
    seed = 0,
  ) {
    const n = this.sides(Math.max(rx, ry, rz), sides);
    const rows = Math.max(2, Math.round((n / 2) * ((Math.asin(to) - Math.asin(from)) / Math.PI)));
    const a0 = Math.asin(from),
      a1 = Math.asin(to);
    this.roomFor((n + 1) * (rows + 1), n * rows * 6);
    const first = this.count;
    for (let i = 0; i <= rows; i++) {
      const lat = a0 + ((a1 - a0) * i) / rows;
      const cl = Math.cos(lat),
        sl = Math.sin(lat);
      for (let j = 0; j <= n; j++) {
        const t = ((j % n) / n) * TAU;
        const nx = Math.cos(t) * cl,
          ny = Math.sin(t) * cl;
        const k = rough
          ? 1 +
            rough *
              (Math.sin(nx * 5.1 + seed) * Math.sin(ny * 4.7 + seed * 1.7) +
                0.6 * Math.sin(sl * 6.3 + nx * 7.7 + seed * 2.3))
          : 1;
        // the normal of a stretched ball leans away from its long axis
        const mx = nx / rx,
          my = ny / ry,
          mz = sl / rz;
        const len = Math.hypot(mx, my, mz) || 1;
        this.put(x + nx * rx * k, y + ny * ry * k, z + sl * rz * k, mx / len, my / len, mz / len, p);
      }
    }
    const row = n + 1;
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < n; j++) {
        const a = first + i * row + j;
        if (i || from > -1) this.tri(a, a + 1, a + row + 1);
        if (i < rows - 1 || to < 1) this.tri(a, a + row + 1, a + row);
      }
  }

  /** A round limb between two points, thinner or thicker toward the second, with round ends. */
  limb(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    ra: number,
    rb: number,
    p: Paint,
    sides = 6,
    ends = true,
  ) {
    const n = this.detail === 2 ? sides : Math.max(4, sides - (this.detail ? 2 : 3));
    let dx = bx - ax,
      dy = by - ay,
      dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    dx /= len;
    dy /= len;
    dz /= len;
    // two directions across the limb
    let ux = -dy,
      uy = dx;
    const flat = Math.hypot(ux, uy);
    if (flat < 1e-3) {
      ux = 1;
      uy = 0;
    } else {
      ux /= flat;
      uy /= flat;
    }
    const vx = -dz * uy,
      vy = dz * ux,
      vz = dx * uy - dy * ux;
    // along: the far cap's ring, the two ends, the near cap's ring
    const rows: [number, number, number][] = ends
      ? [
          [-ra * 0.72, ra * 0.7, -0.72],
          [0, ra, 0],
          [len, rb, 0],
          [len + rb * 0.72, rb * 0.7, 0.72],
        ]
      : [
          [0, ra, 0],
          [len, rb, 0],
        ];
    this.roomFor((n + 1) * rows.length + 2, n * rows.length * 6);
    const first = this.count;
    this.b = 1;
    for (const [t, r, lean] of rows) {
      const k = Math.sqrt(1 - lean * lean);
      for (let j = 0; j <= n; j++) {
        const a = ((j % n) / n) * TAU;
        const c = Math.cos(a),
          s = Math.sin(a);
        const nx = ux * c + vx * s,
          ny = uy * c + vy * s,
          nz = vz * s;
        this.put(
          ax + dx * t + nx * r,
          ay + dy * t + ny * r,
          az + dz * t + nz * r,
          nx * k + dx * lean,
          ny * k + dy * lean,
          nz * k + dz * lean,
          p,
        );
      }
    }
    const row = n + 1;
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = first + i * row + j;
        this.tri(a, a + 1, a + row + 1);
        this.tri(a, a + row + 1, a + row);
      }
    if (ends) {
      const tail = this.put(ax - dx * ra, ay - dy * ra, az - dz * ra, -dx, -dy, -dz, p);
      const head = this.put(bx + dx * rb, by + dy * rb, bz + dz * rb, dx, dy, dz, p);
      const last = first + (rows.length - 1) * row;
      for (let j = 0; j < n; j++) {
        this.tri(tail, first + j + 1, first + j);
        this.tri(head, last + j, last + j + 1);
      }
    }
    this.b = 0;
  }

  /**
   * Leaves over a round shape: small flat diamonds that stand a little off its surface, lit as if they were part of it. They
   * break up the outline, which is what makes a crown look like one. `n` is how many.
   */
  leaves(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    size: number,
    n: number,
    p: Paint,
    seed: number,
    from = -0.5,
  ) {
    this.roomFor(n * 4, n * 6);
    for (let i = 0; i < n; i++) {
      // even over the ball: the golden angle around, equal steps of height
      const up = from + (1 - from) * ((i + 0.5) / n);
      const a = i * 2.39996 + seed;
      const flat = Math.sqrt(1 - up * up);
      const nx = Math.cos(a) * flat,
        ny = Math.sin(a) * flat;
      const wild = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
      const dice = wild - Math.floor(wild);
      const k = 0.98 + dice * 0.16;
      const long = size * (0.75 + dice * 0.6),
        wide = long * 0.42;
      // along the surface in a direction of its own, with the tip lifted off it
      const t = dice * TAU;
      const ax = -ny,
        ay = nx;
      const len = Math.hypot(ax, ay) || 1;
      const ex = ax / len,
        ey = ay / len;
      const fx = -up * ey,
        fy = up * ex,
        fz = nx * ey - ny * ex;
      const c = Math.cos(t),
        s = Math.sin(t);
      const ux = ex * c + fx * s + nx * 0.42,
        uy = ey * c + fy * s + ny * 0.42,
        uz = fz * s + up * 0.42;
      const vx = -ex * s + fx * c,
        vy = -ey * s + fy * c,
        vz = fz * c;
      const px = x + nx * rx * k,
        py = y + ny * ry * k,
        pz = z + up * rz * k;
      const own = shade(p, 0.84 + dice * 0.4);
      const first = this.put(px - ux * long * 0.5, py - uy * long * 0.5, pz - uz * long * 0.5, nx, ny, up, own);
      this.put(px - vx * wide, py - vy * wide, pz - vz * wide, nx, ny, up, own);
      this.put(px + ux * long * 0.5, py + uy * long * 0.5, pz + uz * long * 0.5, nx, ny, up, own);
      this.put(px + vx * wide, py + vy * wide, pz + vz * wide, nx, ny, up, own);
      this.quad(first);
    }
  }

  /** A leaf blade that rises from its foot and bends over: two or three bands, both sides. */
  blade(
    x: number,
    y: number,
    z: number,
    angle: number,
    long: number,
    rise: number,
    wide: number,
    p: Paint,
    droop = 0.35,
  ) {
    const steps = this.detail === 0 ? 2 : 3;
    this.roomFor((steps + 1) * 4, steps * 12);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const first = this.count;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const out = long * t;
      const up = rise * (t * (1 + droop) - droop * t * t * 1.6);
      const half = (wide / 2) * Math.sin(Math.PI * (0.16 + t * 0.8));
      // the normal points up and back along the bend
      const slope = (rise * (1 + droop - droop * 3.2 * t)) / long;
      const len = Math.hypot(slope, 1);
      const nx = (-slope * c) / len,
        ny = (-slope * s) / len,
        nz = 1 / len;
      for (const k of [1, -1]) {
        const lx = x + c * out - s * half * k,
          ly = y + s * out + c * half * k;
        this.put(lx, ly, z + up, nx, ny, nz, p);
        this.put(lx, ly, z + up, nx * 0.4, ny * 0.4, nz, p);
      }
    }
    for (let i = 0; i < steps; i++) {
      const a = first + i * 4;
      // seen from above, and from below
      this.tri(a, a + 6, a + 4);
      this.tri(a, a + 2, a + 6);
      this.tri(a + 1, a + 5, a + 7);
      this.tri(a + 1, a + 7, a + 3);
    }
  }

  /** A pane you can look through, `w` wide and `h` high, seen from both sides. */
  pane(x: number, y: number, z: number, w: number, h: number, p: Paint) {
    if (w <= 0 || h <= 0) return;
    this.roomFor(4, 0, 6);
    const i = this.put(x - w / 2, y, z, 0, 1, 0, p);
    this.put(x - w / 2, y, z + h, 0, 1, 0, p);
    this.put(x + w / 2, y, z + h, 0, 1, 0, p);
    this.put(x + w / 2, y, z, 0, 1, 0, p);
    for (const k of [0, 1, 2, 0, 2, 3]) this.clear[this.clears++] = i + k;
  }

  /** A soft dark spot on the floor, where something touches it. */
  shadow(x: number, y: number, z: number, rx: number, ry: number) {
    this.roomFor(4, 0, 6);
    const p = paint('#000000', M.blob);
    const i = this.put(x - rx, y - ry, z, 0, 0, 1, p, 0, 0);
    this.put(x + rx, y - ry, z, 0, 0, 1, p, 1, 0);
    this.put(x + rx, y + ry, z, 0, 0, 1, p, 1, 1);
    this.put(x - rx, y + ry, z, 0, 0, 1, p, 0, 1);
    for (const k of [0, 1, 2, 0, 2, 3]) this.clear[this.clears++] = i + k;
  }

  /** The bloom around a lamp that is on: a soft disc that always faces the viewer. Only the night shows it well. */
  halo(x: number, y: number, z: number, r: number, color: Paint) {
    this.roomFor(4, 0, 6);
    const p = as(color, M.halo);
    const first = this.count;
    // (the normal carries the size, so keep it out of the turn of the shape)
    const { c, s } = this;
    const px = x * c - y * s,
      py = x * s + y * c;
    this.c = 1;
    this.s = 0;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const)
      this.put(px, py, z, Math.min(1, r / 127), 0, 0, p, u, v);
    this.c = c;
    this.s = s;
    for (const k of [0, 1, 2, 0, 2, 3]) this.clear[this.clears++] = first + k;
  }

  /** Hand the triangles to the GPU. The see-through ones come last in the index buffer. */
  upload(gl: WebGLRenderingContext, vertices: WebGLBuffer, indices: WebGLBuffer, usage: number) {
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, this.u8.subarray(0, this.count * STRIDE), usage);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, (this.solids + this.clears) * 4, usage);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, this.solid.subarray(0, this.solids));
    if (this.clears) gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, this.solids * 4, this.clear.subarray(0, this.clears));
    return { vertices, indices, solid: this.solids, clear: this.clears };
  }

  /** The finished arrays, for the tests and the shadow of the numbers behind the picture. */
  get arrays() {
    return {
      floats: this.f32.subarray(0, this.count * 6),
      bytes: this.u8.subarray(0, this.count * STRIDE),
      solid: this.solid.subarray(0, this.solids),
      clear: this.clear.subarray(0, this.clears),
    };
  }
}

export type Batch = ReturnType<Geometry['upload']>;

const corners = (r: SheetRect | undefined, a: number, b: number): [number, number, number, number] =>
  r ? [r.u, r.v, r.u + r.w, r.v + r.h] : [a, b, a, b];

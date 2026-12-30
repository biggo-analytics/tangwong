/*
 * The view behind a board: a small pixel landscape in the board's own colour, drawn here and not loaded. The colour says
 * which place it is (rice fields, the sea, a city …) and the board's number where the hills and the sun stand, so every
 * board has a view of its own and keeps it. By night the same place has stars, a moon and lights.
 */

type RGB = readonly [number, number, number];
const WHITE: RGB = [255, 255, 255];
const NIGHT: RGB = [16, 18, 38];
const SUN: RGB = [255, 214, 120];
const BLUE: RGB = [92, 146, 226];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** A colour as one pixel of a picture's data (every machine a browser runs on stores it from red to alpha). */
const code = (c: RGB) => ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;

const hex = (color: string): RGB => {
  const s = color.slice(1);
  const n = Number.parseInt(s.length < 6 ? s.replace(/./g, '$&$&') : s, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
/** The first and the last colour of what these screens store: a hex colour or a gradient of some. */
const tones = (color: string): [RGB, RGB] => {
  const all = color.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) ?? ['#5d6470'];
  return [hex(all[0]!), hex(all[all.length - 1]!)];
};

export type Place = 'rice' | 'sea' | 'temple' | 'gold' | 'lake' | 'city' | 'dusk' | 'bloom';
const PLACES: [number, Place][] = [
  [18, 'temple'],
  [58, 'gold'],
  [165, 'rice'],
  [200, 'lake'],
  [240, 'sea'],
  [300, 'dusk'],
  [338, 'bloom'],
  [361, 'temple'],
];
/** Which place a colour stands for. */
export function placeOf(color: string): Place {
  const [r, g, b] = tones(color)[0];
  const top = Math.max(r, g, b);
  const span = top - Math.min(r, g, b);
  if (span < 0.24 * top || !span) return 'city';
  const hue = 60 * (top === r ? ((g - b) / span + 6) % 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4);
  return PLACES.find(([to]) => hue < to)![1];
}

/** The same row of numbers between 0 and 1 for the same words. */
const dice = (key: string) => {
  let a = 2166136261;
  for (let i = 0; i < key.length; i++) a = Math.imul(a ^ key.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16);
/** Between two steps of a colour: which pixels take the next one already. */
const grain = (x: number, y: number) => BAYER[((y & 3) << 2) | (x & 3)]!;

/** The view of a board, `W` by `H` pixels. */
export function paintScene(W: number, H: number, color: string, key: string, night: boolean): Uint32Array {
  const buf = new Uint32Array(W * H);
  const rnd = dice(key);
  /** What only the night has: with a row of its own, the hills stand where they stand by day. */
  const spark = dice(`${key}*`);
  const between = (lo: number, hi: number) => lo + rnd() * (hi - lo);
  const [a, z] = tones(color);
  const place = placeOf(color);
  /** How big things are: a tree on a board is a few times the one on its tile. */
  const u = Math.max(1, Math.sqrt(H / 44));
  /** At least one pixel. */
  const px = (n: number) => Math.max(1, n);

  // ---- colours: the board's own, paler the further away; by night the same ones in the dark
  const dark = (c: RGB, t: number) => (night ? mix(c, NIGHT, t) : c);
  const lit = night ? a : WHITE;
  const high = night ? mix(a, NIGHT, 0.82) : mix(mix(a, BLUE, place === 'city' ? 0.4 : 0), WHITE, 0.5);
  const low = night
    ? mix(z, NIGHT, 0.55)
    : mix(mix(z, SUN, place === 'sea' || place === 'lake' ? 0.12 : 0.24), WHITE, 0.74);
  /** The land at a distance: 0 at the horizon, 1 right here. */
  const land = (near: number) =>
    night ? mix(mix(low, a, 0.3), mix(a, NIGHT, 0.78), near) : mix(low, a, 0.24 + near * 0.62);
  const ink = mix(a, NIGHT, night ? 0.88 : 0.34);
  const leaf = (near: number) => mix(land(near), ink, 0.35);

  // ---- brushes
  const set = (x: number, y: number, c: number) => {
    x |= 0;
    y |= 0;
    if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = c;
  };
  /** Let what is there shine through: `t` of the colour, the rest of what was. */
  const glaze = (x: number, y: number, c: RGB, t: number) => {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const p = buf[y * W + x]!;
    buf[y * W + x] = code(mix([p & 255, (p >> 8) & 255, (p >> 16) & 255], c, t));
  };
  const box = (x: number, y: number, w: number, h: number, c: RGB, t = 1) => {
    const n = code(c);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) t < 1 ? glaze(x + i, y + j, c, t) : set(x + i, y + j, n);
  };
  /** A shape by its half width at each height, darker on its right side. */
  const rows = (x: number, y: number, h: number, wide: (t: number) => number, c: RGB, shade: RGB) => {
    const [n, s] = [code(c), code(shade)];
    for (let j = 0; j < h; j++) {
      const w = wide(j / h);
      for (let i = Math.round(-w); i <= Math.round(w); i++) set(x + i, y + j, i > w * 0.25 ? s : n);
    }
  };
  const ball = (x: number, y: number, r: number, c: RGB, shade: RGB, light = c) => {
    const [n, s, l] = [code(c), code(shade), code(light)];
    for (let j = -Math.ceil(r); j <= r; j++)
      for (let i = -Math.ceil(r); i <= r; i++) {
        if (i * i + j * j > r * r + r * 0.6) continue;
        const side = (i + j * 1.5) / r + (grain(x + i, y + j) - 0.5) * 0.5;
        set(x + i, y + j, side > 0.62 ? s : side < -1.05 ? l : n);
      }
  };
  const glow = (x: number, y: number, r: number, t: number) => {
    for (let j = -Math.ceil(r); j <= r; j++)
      for (let i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r) glaze(x + i, y + j, SUN, t);
  };
  const wave = (len: number) => {
    const at = Array.from({ length: Math.ceil(W / len) + 3 }, rnd);
    return (x: number) => {
      const i = Math.floor(x / len);
      const f = x / len - i;
      return at[i]! + (at[i + 1]! - at[i]!) * f * f * (3 - 2 * f);
    };
  };
  /** Rolling land whose top lies at `base` of the height, with a lit edge. */
  const hill = (base: number, rise: number, len: number, c: RGB, edge = 0.16) => {
    const [p, q, s] = [wave(u * len), wave((u * len) / 3), wave(px((u * len) / 10))];
    const [n, l] = [code(c), code(mix(c, lit, edge))];
    const e = px(u * 0.7);
    for (let x = 0; x < W; x++) {
      const top = Math.round(H * (base - rise * (p(x) * 0.68 + q(x) * 0.24 + s(x) * 0.08)));
      for (let y = Math.max(0, top); y < H; y++) buf[y * W + x] = y - top < e ? l : n;
    }
  };
  /** Mountains: steep tops and wide feet, one side in the sun and the other in the shade. */
  const range = (base: number, tall: number, c: RGB, snow = 0) => {
    const [n, l] = [code(c), code(mix(c, lit, 0.2))];
    const [ns, ls] = [code(mix(c, WHITE, 0.5)), code(mix(c, WHITE, 0.8))];
    const step = H * tall;
    for (let m = -step * rnd(); m < W + step; m += step * between(0.35, 1.05)) {
      const h = Math.round(step * between(0.3, 1));
      const y = Math.round(H * base) - h;
      const [left, right] = [between(0.35, 0.7), between(0.35, 0.7)];
      let [to, from, fold, turn] = [0, 0, 0, 1];
      for (let j = 0; y + j < H; j++) {
        const wide = 0.7 + (j / h) * 1.5;
        from += left * wide * between(0.2, 1.8);
        to += right * wide * between(0.2, 1.8);
        if (rnd() < 0.5 / u) turn = -turn;
        fold += turn * between(0.2, 1.1);
        const cap = j < h * snow * between(0.75, 1.1);
        for (let i = -from; i <= to; i++) set(m + i, y + j, i < fold ? (cap ? ls : l) : cap ? ns : n);
      }
    }
  };
  const mist = (at: number, thick: number) => {
    const n = Math.max(2, Math.round(H * thick));
    for (let j = -n; j <= n; j++)
      for (let x = 0; x < W; x++) if (1 - Math.abs(j) / n > grain(x, j)) glaze(x, H * at + j, low, 0.5);
  };

  // ---- what stands in it
  const tree = (x: number, y: number, r: number, c: RGB) => {
    box(x - r * 0.12, y - r, px(r * 0.26), r, ink);
    const s = mix(c, ink, night ? 0.45 : 0.3);
    const l = mix(c, night ? low : WHITE, 0.3);
    ball(x - r * 0.55, y - r * 1.35, r * 0.62, c, s, l);
    ball(x + r * 0.55, y - r * 1.3, r * 0.58, c, s);
    ball(x, y - r * 1.75, r * 0.8, c, s, l);
  };
  const pine = (x: number, y: number, h: number, c: RGB) => {
    box(x, y - h * 0.15, px(h * 0.08), h * 0.15, ink);
    rows(x, y - h, h * 0.9, (t) => ((t * 3) % 1) * h * 0.13 + t * h * 0.15, c, mix(c, ink, 0.4));
  };
  /** A sugar palm: a long bare trunk and a round head of leaves. */
  const palm = (x: number, y: number, h: number, c: RGB) => {
    const bend = between(-0.08, 0.08) * h;
    const wide = px(h * 0.05);
    for (let j = 0; j < h; j++) box(x + bend * (j / h) ** 2, y - j, wide, 1, ink);
    const r = h * 0.3;
    const under = mix(c, ink, 0.4);
    for (let i = 0; i < 15; i++) {
      const t = (i / 7.5) * Math.PI;
      for (let j = 0; j < r; j += 0.5)
        box(
          x + bend + Math.cos(t) * j,
          y - h + Math.sin(t) * j * 0.8 + (j / r) ** 2 * r * 0.28,
          wide,
          wide,
          i & 1 ? c : under,
        );
    }
  };
  /** A small Thai house on stilts; by night there is light in its window. */
  const hut = (x: number, y: number, s: number) => {
    const wall = dark([226, 178, 126], 0.55);
    const roof = dark([196, 88, 66], 0.55);
    for (const i of [-0.8, 0, 0.8]) box(x + i * s, y - s * 0.7, px(s * 0.12), s * 0.7, ink);
    box(x - s, y - s * 1.6, s * 2.1, s, wall);
    box(x - s, y - s * 0.75, s * 2.1, px(s * 0.14), mix(wall, ink, 0.5));
    box(x - s * 0.25, y - s * 1.35, s * 0.55, s * 0.6, night ? SUN : mix(wall, ink, 0.55));
    rows(x, y - s * 2.75, s * 1.2, (t) => s * (0.12 + t * 1.32), roof, mix(roof, ink, 0.3));
  };
  /** A chedi: a thin spire, the bell under it, and the steps it stands on. */
  const chedi = (x: number, y: number, h: number, c: RGB, shade: RGB) => {
    const wide = (t: number) =>
      t < 0.46
        ? 0.008 + t * 0.07
        : t < 0.8
          ? 0.06 + Math.sqrt(t - 0.46) * 0.2
          : 0.2 + Math.floor((t - 0.8) * 15) * 0.032;
    rows(x, y - h, h, (t) => h * wide(t), c, shade);
  };
  const tower = (x: number, y: number, w: number, h: number, c: RGB) => {
    box(x, y - h, w, h, c);
    box(x + w * 0.68, y - h, w * 0.32, h, mix(c, ink, 0.2));
    if (rnd() < 0.3) box(x + w * 0.4, y - h - u * 2.5, px(u * 0.5), u * 2.5, c);
    const g = Math.max(2, Math.round(u * 1.3));
    for (let j = g; j < h - g; j += g * 1.6)
      for (let i = g * 0.7; i < w - g * 0.6; i += g * 1.3)
        if (rnd() < 0.45)
          box(x + i, y - h + j, px(g * 0.55), px(g * 0.6), night ? mix(SUN, c, spark() * 0.5) : mix(c, WHITE, 0.4));
  };
  const clouds = () => {
    const c = code(night ? mix(low, high, 0.45) : mix(low, WHITE, 0.72));
    const s = code(night ? mix(low, high, 0.55) : mix(mix(low, WHITE, 0.72), a, 0.14));
    for (let n = 0; n < 3 + W / (u * 60); n++) {
      const [x, y, w] = [rnd() * W, H * between(0.1, 0.4), u * between(11, 24)];
      for (let i = 0; i < 5; i++) {
        const r = w * (0.12 + 0.12 * Math.sin(((i + 0.7) / 5) * Math.PI)) * between(0.8, 1.2);
        for (let j = -Math.ceil(r); j <= 0; j++)
          for (let k = -Math.ceil(r); k <= r; k++)
            if (k * k + j * j <= r * r) set(x + w * (i / 4 - 0.5) * 0.8 + k, y + j, j > -r * 0.28 ? s : c);
      }
    }
  };
  const birds = () => {
    for (let i = 0; i < 5; i++) {
      const [x, y] = [between(0.1, 0.9) * W, between(0.12, 0.42) * H];
      for (let j = 0; j <= Math.round(u); j++)
        for (const k of j ? [-j, j] : [0]) glaze(x + k, y - Math.max(0, j - 1) + (j ? 0 : 1), ink, 0.75);
    }
  };
  const water = (from: number, light: number) => {
    const y0 = Math.round(H * from);
    const [far, near] = night ? [mix(low, a, 0.35), mix(a, NIGHT, 0.68)] : [mix(low, a, 0.24), mix(a, WHITE, 0.3)];
    const deep = [0, 1, 2, 3, 4, 5].map((i) => code(mix(far, near, i / 5)));
    for (let y = y0; y < H; y++) {
      const t = (y - y0) / (H - y0);
      for (let x = 0; x < W; x++) buf[y * W + x] = deep[Math.min(5, Math.floor(t * 5 + grain(x, y)))]!;
      // light lies on it in short strokes, close together under the sun
      for (let i = 0; i < W / (u * 16); i++) {
        const here = rnd() < 0.45;
        const x = here ? light + (rnd() + rnd() - 1) * H * (0.05 + t * 0.2) : rnd() * W;
        const c = here ? (night ? SUN : WHITE) : mix(far, WHITE, night ? 0.12 : 0.5);
        box(x, y, u * between(1, 3 + t * 4), 1, c, 0.62);
      }
    }
  };
  /** Limestone islands: walls that stand upright, with trees on their round tops. */
  const island = (x: number, foot: number, h: number) => {
    const c = land(0.16 + h / H);
    const [n, wall, side, top] = [c, mix(c, lit, night ? 0.1 : 0.28), mix(c, ink, 0.22), leaf(0.42 + h / H)].map(code);
    const streak = wave(px(u * 1.3));
    const size = h * between(0.2, 0.3);
    let [l, r] = [0, 0];
    for (let j = 0; j < h; j++) {
      const w = size * (0.3 + 0.7 * Math.min(1, j / (h * 0.45))) * (1 + (j / h) ** 6 * 0.25);
      if (rnd() < 0.5) l += between(-0.8, 0.8);
      if (rnd() < 0.5) r += between(-0.8, 0.8);
      for (let k = -w + l; k <= w + r; k++) {
        const s = streak(Math.abs(x + k));
        set(x + k, foot - h + j, (j < h * (0.12 + s * 0.3) ? top : k > w * 0.35 ? side : s > 0.6 ? wall : n)!);
      }
    }
    for (let j = 1; j < h * 0.3; j += 2) box(x - size, foot + j, size * 2, 1, mix(c, ink, 0.15), 0.3);
  };
  const tufts = (from: number, c: RGB) => {
    for (let i = 0; i < W / u; i++) {
      const [x, y] = [rnd() * W, H * between(from, 1)];
      box(x, y - u * 0.8, px(u * 0.35), u * 0.9, c);
      box(x + u * 0.7, y - u * 0.4, px(u * 0.35), u * 0.5, c);
    }
  };
  /** A row of things from one side to the other, `lo` to `hi` steps apart. */
  const along = (lo: number, hi: number, put: (x: number) => void) => {
    for (let x = u * rnd() * lo; x < W; x += u * between(lo, hi)) put(x);
  };

  // ---- the sky
  const sky = Array.from({ length: 8 }, (_, i) => code(mix(high, low, i / 7)));
  for (let y = 0; y < H; y++) {
    const t = (y / (H * 0.66)) * 7;
    for (let x = 0; x < W; x++) buf[y * W + x] = sky[Math.min(7, Math.floor(t + grain(x, y)))]!;
  }
  const sun = Math.round(W * between(0.16, 0.84));
  if (night) {
    for (let i = 0; i < (W * H) / 260; i++) glaze(spark() * W, spark() ** 1.4 * H * 0.6, WHITE, 0.25 + spark() * 0.65);
    clouds();
    glow(sun, H * 0.2, u * 6.4, 0.08);
    ball(sun, H * 0.2, u * 3.4, [255, 240, 205], [232, 208, 168]);
  } else {
    const [y, r] = place === 'temple' || place === 'gold' ? [H * 0.46, u * 6.5] : [H * 0.2, u * 3.6];
    glow(sun, y, r * 1.7, 0.16);
    glow(sun, y, r * 1.32, 0.24);
    ball(sun, y, r, mix(SUN, WHITE, 0.62), mix(SUN, WHITE, 0.5));
    clouds();
  }

  // ---- the land
  switch (place) {
    case 'sea':
      range(0.62, 0.12, land(0.02));
      water(0.62, sun);
      along(20, 90, (x) => {
        const h = H * between(0.12, 0.27);
        const foot = Math.round(H * 0.64 + h * 0.1);
        if (rnd() < 0.6) island(x - h * 0.3, foot, h * between(0.45, 0.8));
        island(x, foot, h);
        if (rnd() < 0.6) island(x + h * 0.36, foot, h * between(0.35, 0.7));
      });
      {
        // a long-tail boat
        const [x, y] = [W * between(0.3, 0.7), H * 0.8];
        const wood = dark([170, 94, 62], 0.5);
        rows(x, y, u * 2, (t) => u * (7 - t * 2.4), wood, mix(wood, ink, 0.4));
        box(x + u * 7, y - u * 2, u, u * 3, wood);
        for (const i of [-2.6, 2.2]) box(x + i * u, y - u * 3, px(u * 0.4), u * 3, ink);
        box(x - u * 3, y - u * 3, u * 6, u, dark([255, 248, 230], 0.45));
      }
      break;
    case 'lake':
      range(0.6, 0.34, land(0.06), 0.2);
      range(0.62, 0.2, land(0.22));
      mist(0.6, 0.04);
      water(0.64, sun);
      along(1.4, 3.6, (x) => pine(x, H * between(0.64, 0.67), u * between(4, 9), leaf(0.3)));
      hill(0.95, 0.1, 34, land(0.75));
      along(3, 17, (x) => pine(x, H * between(0.93, 1.03), u * between(11, 19), leaf(0.85)));
      break;
    case 'city':
      for (const [near, y, lo, hi] of [
        [0.04, 0.72, 10, 24],
        [0.3, 0.8, 8, 19],
        [0.62, 0.9, 5, 14],
      ] as const)
        for (let x = -u * 3; x < W; ) {
          const w = u * between(4, 9);
          tower(x, H * y, w, u * between(lo, hi) + H * 0.05, land(near));
          x += w + u * between(-0.6, 2.4);
        }
      hill(0.9, 0.03, 30, land(0.86));
      along(4, 11, (x) => tree(x, H * 0.92, u * between(1.6, 3), leaf(0.7)));
      break;
    case 'dusk':
      range(0.7, 0.3, land(0.1));
      range(0.78, 0.2, land(0.34));
      mist(0.74, 0.05);
      hill(0.86, 0.12, 40, land(0.62));
      hill(0.98, 0.12, 26, land(0.9));
      along(5, 16, (x) => tree(x, H * between(0.93, 1), u * between(2, 3.6), leaf(0.9)));
      // paper lanterns that rise
      along(6, 26, (x) => {
        const y = H * between(0.12, 0.72);
        const s = u * between(0.7, 1.5) * (0.7 + y / H);
        glow(x, y, s * 2.6, night ? 0.16 : 0.3);
        rows(x, y - s, s * 2.4, (t) => s * (0.95 - t * 0.35), [255, 196, 108], [247, 150, 78]);
        box(x - s * 0.5, y + s * 1.2, s, px(s * 0.3), [255, 240, 190]);
      });
      break;
    case 'temple': {
      range(0.7, 0.26, land(0.04));
      hill(0.74, 0.12, 34, land(0.26));
      const x = Math.round(W * between(0.3, 0.7));
      const gold = dark(mix([255, 226, 160], a, 0.22), 0.3);
      for (const [dx, h] of [
        [-17, 13],
        [17, 14],
        [-9.5, 17],
        [9.5, 16],
        [0, 26],
      ] as const)
        chedi(Math.round(x + dx * u), Math.round(H * 0.79), u * h, gold, mix(gold, a, 0.42));
      hill(0.86, 0.1, 30, land(0.5));
      along(5, 13, (i) => tree(i, H * between(0.86, 0.9), u * between(2.2, 4), leaf(0.6)));
      hill(0.98, 0.09, 30, land(0.86));
      tufts(0.93, leaf(0.95));
      birds();
      break;
    }
    case 'gold':
      range(0.68, 0.14, land(0.06));
      hill(0.74, 0.09, 40, land(0.2));
      along(3, 12, (x) => palm(x, H * between(0.7, 0.76), u * between(5, 10), leaf(0.4)));
      hill(0.84, 0.08, 44, land(0.42), 0.3);
      hill(0.93, 0.08, 36, land(0.62), 0.3);
      along(18, 52, (x) => palm(x, H * between(0.86, 0.95), u * between(17, 26), leaf(0.9)));
      hill(1.02, 0.08, 28, land(0.86), 0.3);
      tufts(0.86, mix(land(0.7), lit, 0.25));
      birds();
      break;
    case 'bloom': {
      range(0.68, 0.2, land(0.04));
      hill(0.76, 0.14, 46, land(0.18));
      hill(0.87, 0.14, 40, land(0.4));
      const petal = night ? mix(a, NIGHT, 0.32) : mix(a, WHITE, 0.34);
      along(5, 14, (x) => tree(x, H * between(0.78, 0.86), u * between(2.4, 4), mix(petal, low, 0.35)));
      hill(0.98, 0.1, 34, land(0.7));
      along(12, 34, (x) => tree(x, H * between(0.92, 0.99), u * between(5, 8), petal));
      for (let i = 0; i < (W * H) / (u * (night ? 300 : 130)); i++)
        box(rnd() * W, rnd() * H, px(u * 0.5), px(u * 0.4), mix(petal, WHITE, rnd() * 0.5), 0.85);
      break;
    }
    default: {
      range(0.66, 0.24, land(0.04));
      hill(0.7, 0.14, 46, land(0.14));
      // rice terraces: each step has a bright edge of water
      for (let i = 0; i < 5; i++) hill(0.74 + i * 0.055, 0.07, 30 + i * 6, land(0.24 + i * 0.1), 0.34);
      const x = W * between(0.25, 0.75);
      hut(x, H * 0.86, u * 4);
      for (const i of [-1, 1]) palm(x + i * u * between(8, 13), H * 0.86, u * between(13, 19), leaf(0.7));
      along(7, 26, (i) => {
        if (Math.abs(i - x) > u * 14) tree(i, H * between(0.8, 0.9), u * between(2.2, 4), leaf(0.55));
      });
      hill(0.99, 0.08, 30, land(0.84), 0.3);
      tufts(0.94, mix(land(0.8), lit, 0.3));
      birds();
    }
  }
  return buf;
}

/**
 * Pixel art for the board-game tables (OX, ฮอส). Everything is drawn at "art" resolution on a canvas
 * (one art pixel = one canvas pixel) and scaled up with `image-rendering: pixelated`, so no edge is ever smooth.
 * Colours follow the app palette: #343246 outline, cool purple shadows, warm highlights.
 */
export const OUTLINE = '#343246';
export type Put = (x: number, y: number, color: string) => void;

const hex = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
export function mix(a: string, b: string, t: number): string {
  const [ar = 0, ag = 0, ab = 0] = hex(a);
  const [br = 0, bg = 0, bb = 0] = hex(b);
  const c = (x: number, y: number) =>
    Math.round(x + (y - x) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${c(ar, br)}${c(ag, bg)}${c(ab, bb)}`;
}

/** A small seeded random, so every redraw gives the same speckles. */
export function rngOf(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The pixel writer for a canvas. */
export function putter(g: CanvasRenderingContext2D): Put {
  return (x, y, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, 1, 1);
  };
}

/** Size a canvas to `w`×`h` art pixels shown at `scale` screen pixels each, and return its writer. */
export function setupArt(cv: HTMLCanvasElement, w: number, h: number, scale: number): Put {
  cv.width = w;
  cv.height = h;
  cv.style.width = `${w * scale}px`;
  cv.style.height = `${h * scale}px`;
  const g = cv.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  return putter(g);
}

/** A sprite: an off-screen canvas drawn by `fn`. */
export function sprite(w: number, h: number, fn: (p: Put) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(putter(c.getContext('2d')!));
  return c;
}

/** Draw a sprite into a board canvas, with an optional flat shadow one pixel down and right. */
export function blit(p: Put, s: HTMLCanvasElement, ox: number, oy: number, shadow?: string) {
  const d = s.getContext('2d')!.getImageData(0, 0, s.width, s.height).data;
  const at = (x: number, y: number) => (y * s.width + x) * 4;
  if (shadow)
    for (let y = 0; y < s.height; y++)
      for (let x = 0; x < s.width; x++) if (d[at(x, y) + 3]) p(ox + x + 1, oy + y + 1, shadow);
  for (let y = 0; y < s.height; y++)
    for (let x = 0; x < s.width; x++) {
      const i = at(x, y);
      if (d[i + 3])
        p(ox + x, oy + y, `#${[d[i]!, d[i + 1]!, d[i + 2]!].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
    }
}

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * The floor around a board table: wide planks with dark seams, grain, joints, and light that is dithered
 * (warm in the middle, cool purple at the corners), so it stays pixel art. `scale` is screen px per art px.
 */
export function paintFloor(cv: HTMLCanvasElement, width: number, height: number, scale: number) {
  const W = Math.ceil(width / scale);
  const H = Math.ceil(height / scale);
  const p = setupArt(cv, W, H, scale);
  const g = cv.getContext('2d')!;
  const rnd = rngOf(7);
  const base = ['#dcab6e', '#d3a066'];
  const hi = '#f2c98c';
  const mid = '#bf8656';
  const seam = '#5b3d4c';
  const cool = '#7b5463';
  const PH = 13;
  for (let r = 0, y0 = 0; y0 < H; r++, y0 += PH) {
    for (let y = 0; y < PH && y0 + y < H; y++)
      for (let x = 0; x < W; x++)
        p(
          x,
          y0 + y,
          y === 0 ? hi : y === PH - 2 ? ((x + y0) % 2 ? mid : base[r % 2]!) : y === PH - 1 ? seam : base[r % 2]!,
        );
    for (let k = 0; k < W / 5; k++) {
      const x = Math.floor(rnd() * W);
      const y = y0 + 2 + Math.floor(rnd() * (PH - 5));
      const l = 3 + Math.floor(rnd() * 8);
      for (let i = 0; i < l; i++) p(x + i, y, mid);
    }
    for (let x = Math.floor(rnd() * 70) + 20 + r * 17; x < W; x += 90 + Math.floor(rnd() * 40))
      for (let y = 0; y < PH - 1 && y0 + y < H; y++) {
        p(x, y0 + y, seam);
        if (y > 0) p(x + 1, y0 + y, cool);
      }
  }
  const img = g.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = Math.hypot((x / W - 0.5) * 1.35, (y / H - 0.46) * 1.2);
      const t = BAYER[y % 4]![x % 4]!;
      let tint: [string, number] | null = null;
      if (d < 0.5 && t < (0.5 - d) * 22) tint = ['#ffe9ad', 0.33];
      else if (d > 0.5 && t < Math.min(1, (d - 0.5) * 2.4) * 16) tint = ['#3d2a52', 0.5];
      if (!tint) continue;
      const m = hex(tint[0]);
      const i = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k]! + (m[k]! - img.data[i + k]!) * tint[1]);
    }
  g.putImageData(img, 0, 0);
}

/* ---------- OX ---------- */
export const X_COLOR = '#e5484d';
export const O_COLOR = '#4f8cff';

/** X or O on a `g`×`g` grid (plus a 1 px outline), drawn with 2 px strokes. */
export function glyph(kind: 'X' | 'O', col: string, g: number): HTMLCanvasElement {
  return sprite(g + 2, g + 2, (p) => {
    const hi = mix(col, '#ffffff', 0.42);
    const lo = mix(col, '#1b1535', 0.25);
    if (kind === 'X') {
      const on = (x: number, y: number) => {
        if (x < 0 || y < 0 || x >= g || y >= g) return false;
        return Math.abs(x - y) <= 1 || Math.abs(x + y - (g - 1)) <= 1;
      };
      for (let y = -1; y <= g; y++)
        for (let x = -1; x <= g; x++)
          if (
            !on(x, y) &&
            [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ].some(([dx, dy]) => on(x + dx!, y + dy!))
          )
            p(x + 1, y + 1, OUTLINE);
      for (let y = 0; y < g; y++)
        for (let x = 0; x < g; x++)
          if (on(x, y))
            p(
              x + 1,
              y + 1,
              x - y === -1 || x + y - (g - 1) === -1 ? hi : x - y === 1 || x + y - (g - 1) === 1 ? lo : col,
            );
    } else {
      const c = (g - 1) / 2;
      const R = g / 2;
      for (let y = 0; y < g; y++)
        for (let x = 0; x < g; x++) {
          const d = Math.hypot(x - c, y - c);
          if (d > R - 1 && d <= R) p(x + 1, y + 1, OUTLINE);
          else if (d > R - 3.4 && d <= R - 1)
            p(x + 1, y + 1, x - c + (y - c) < -R * 0.4 ? hi : x - c + (y - c) > R * 0.5 ? lo : col);
          else if (d > R - 4.4 && d <= R - 3.4) p(x + 1, y + 1, OUTLINE);
        }
    }
  });
}

/** One OX cell: 1 px outline with blocky corners, light bevel top and left, dark bevel bottom and right, wood flecks. */
export function woodCell(p: Put, x0: number, y0: number, s: number, rnd: () => number, win = false) {
  const base = win ? '#ffe08a' : '#f1dcb4';
  const hi = win ? '#fff6c8' : '#fff3d6';
  const lo = win ? '#d9a935' : '#cfb184';
  const flecks = win ? ['#f0c960', '#fff6c8', '#e6b84a'] : ['#e0c490', '#fff9e8', '#d3b57f'];
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const e = Math.min(x, y, s - 1 - x, s - 1 - y);
      if ((x === 0 || x === s - 1) && (y === 0 || y === s - 1)) continue;
      let c = base;
      if (e === 0) c = OUTLINE;
      else if (e <= 2) c = (y <= 2 && y <= x) || (x <= 2 && x < y) ? hi : lo;
      p(x0 + x, y0 + y, c);
    }
  const n = Math.round(s / 3) + 3;
  for (let k = 0; k < n; k++) {
    const len = 3 + Math.floor(rnd() * 5);
    const x = 3 + Math.floor(rnd() * (s - 6 - len));
    const y = 3 + Math.floor(rnd() * (s - 6));
    const col = flecks[Math.floor(rnd() * flecks.length)]!;
    for (let i = 0; i < len; i++) p(x0 + x + i, y0 + y, col);
  }
}

/* ---------- ฮอส ---------- */
export const CREAM = '#f4e6c8';
export const RED = '#c8372d';
export const GOLD = '#ffd447';

export const LIGHT_SQ = ['#f1dcb4', '#fff3d6', '#cfb184', '#e3c996', '#fff9e8'] as const;
export const DARK_SQ = ['#a5683c', '#bf8250', '#744638', '#8c5632', '#c99062'] as const;
/** Base, light edge, dark edge and two fleck colours of a square. */
export type SquarePalette = readonly [string, string, string, string, string];
/** One mid-tone wood for a board without a checker pattern (หมากรุกไทย): ivory and black pieces both read on it. */
export const PLAIN_SQ: SquarePalette = ['#d29a5e', '#e6b77c', '#a86f42', '#c08850', '#deaa70'];

export interface SquareMark {
  /** A yellow frame: the piece you picked. */
  sel?: boolean;
  /** Tint for the last move. */
  last?: boolean;
  /** A target square: yellow for a step, red for a landing after a capture. */
  dot?: 'move' | 'cap';
  /** A path square already walked in a chain. */
  trail?: boolean;
  /** The square of a king in check (chess): red tint and a double red pixel border. */
  chk?: boolean;
}

/**
 * A board square: 1 px bevel (light top/left, dark bottom/right), a few flecks that differ per square. `dark` picks the
 * light or dark wood of a checkered board, or is a palette of its own (a plain board).
 */
export function boardSquare(
  p: Put,
  x0: number,
  y0: number,
  s: number,
  dark: boolean | SquarePalette,
  rnd: () => number,
  m: SquareMark = {},
) {
  const [base0, hi, lo, sp1, sp2] = dark === true ? DARK_SQ : dark === false ? LIGHT_SQ : dark;
  const base = m.chk ? mix(base0, '#ff2a22', 0.85) : m.last ? mix(base0, '#ffe08a', 0.42) : base0;
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      let c: string = base;
      if (y === 0 || x === 0) c = hi;
      if (y === s - 1 || x === s - 1) c = lo;
      if ((x === 0 && y === s - 1) || (x === s - 1 && y === 0)) c = base;
      p(x0 + x, y0 + y, c);
    }
  const flecks = 4 + Math.floor(rnd() * 3);
  for (let k = 0; k < flecks; k++) {
    const x = 1 + Math.floor(rnd() * (s - 3));
    const y = 1 + Math.floor(rnd() * (s - 3));
    const len = dark !== false ? 2 + Math.floor(rnd() * 2) : 1;
    const col = rnd() < 0.6 ? sp1 : sp2;
    for (let i = 0; i < len && x + i < s - 1; i++) p(x0 + x + i, y0 + y, col);
  }
  if (m.chk)
    for (let i = 0; i < s; i++)
      for (const [x, y] of [
        [i, 0],
        [i, s - 1],
        [0, i],
        [s - 1, i],
        [i, 1],
        [i, s - 2],
        [1, i],
        [s - 2, i],
      ] as const)
        p(x0 + x, y0 + y, y === 0 || y === s - 1 || x === 0 || x === s - 1 ? '#5a0c0c' : '#ff3b30');
  if (m.sel || m.trail)
    for (let i = 1; i < s - 1; i++)
      for (const [x, y] of [
        [i, 1],
        [i, s - 2],
        [1, i],
        [s - 2, i],
      ] as const)
        p(x0 + x, y0 + y, '#ffe08a');
  if (m.dot) {
    const r = s >= 14 ? 4 : 3;
    const c = m.dot === 'cap' ? '#ff7a6b' : '#ffe08a';
    const ox = x0 + Math.floor((s - r) / 2);
    const oy = y0 + Math.floor((s - r) / 2);
    for (let y = -1; y <= r; y++)
      for (let x = -1; x <= r; x++) p(ox + x, oy + y, x < 0 || y < 0 || x === r || y === r ? OUTLINE : c);
  }
}

/** The dashed red box around a piece that would be captured. */
export function dashedBox(p: Put, x0: number, y0: number, s: number) {
  for (let k = 1; k < s - 1; k++)
    for (const [x, y] of [
      [k, 1],
      [k, s - 2],
      [1, k],
      [s - 2, k],
    ] as const)
      if (k % 2) p(x0 + x, y0 + y, '#ff5a4a');
}

const ell = (c: number, R: number, cy: number, ry: number) => (x: number, y: number) =>
  ((x - c) / R) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const edge = (inside: (x: number, y: number) => boolean, x: number, y: number) =>
  !(
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const
  ).every(([dx, dy]) => inside(x + dx, y + dy));

/** A man: a flat disc seen at 3/4: elliptical top, darker side 3 px thick, light rim on the top edge, an engraved ring. */
export function man(n: number, body: string): HTMLCanvasElement {
  const eh = Math.round(n * 0.64);
  const t = n >= 10 ? 3 : 2;
  const H = eh + t;
  const c = (n - 1) / 2;
  const R = n / 2;
  const ry = eh / 2;
  const ey = (eh - 1) / 2;
  const top = ell(c, R, ey, ry);
  const bot = ell(c, R, ey + t, ry);
  const inside = (x: number, y: number) =>
    x >= 0 &&
    x < n &&
    y >= 0 &&
    y < H &&
    (top(x, y) || bot(x, y) || (y >= ey && y <= ey + t && Math.abs(x - c) <= R - 0.2));
  const lo = mix(body, '#241a3c', 0.38);
  const lo2 = mix(body, '#241a3c', 0.22);
  const hi = mix(body, '#fff6d6', 0.6);
  const face = mix(body, '#ffffff', 0.1);
  const ring = ell(c, R * 0.62, ey, ry * 0.5);
  const hub = ell(c, R * 0.38, ey, ry * 0.28);
  return sprite(n, H, (p) => {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < n; x++) {
        if (!inside(x, y)) continue;
        if (edge(inside, x, y)) p(x, y, OUTLINE);
        else if (!top(x, y)) p(x, y, x - c > R * 0.2 ? lo : lo2);
        else if (!inside(x, y - 1) || !top(x, y - 1) || y <= 1) p(x, y, hi);
        else if (n >= 10 && ring(x, y) && !hub(x, y)) p(x, y, mix(body, '#241a3c', 0.1));
        else p(x, y, face);
      }
  });
}

/** A king (ฮอส): a crown-shaped tower. A cylinder at 3/4 with top face and side, three crown points on the rim, a 2 px gold band. */
export function tower(n: number, body: string): HTMLCanvasElement {
  const ry = Math.max(2, Math.round(n * 0.22));
  const side = 5;
  const pts = 3;
  const c = (n - 1) / 2;
  const R = n / 2;
  const ey = pts + ry - 0.5;
  const by = ey + side;
  const H = pts + 2 * ry + side;
  const top = ell(c, R, ey, ry);
  const bot = ell(c, R, by, ry);
  const merlons: [number, number][] = [
    [0, 1],
    [Math.ceil(c - 1), Math.floor(c + 1)],
    [n - 2, n - 1],
  ];
  const rimY = (x: number) => Math.round(ey - ry * Math.sqrt(Math.max(0, 1 - ((x - c) / R) ** 2)));
  const spike = (x: number, y: number) =>
    merlons.some(([a, b]) => x >= a && x <= b && y < rimY(x) + 1 && y >= rimY(x) + 1 - pts);
  const inside = (x: number, y: number) =>
    x >= 0 &&
    x < n &&
    y >= 0 &&
    y < H &&
    (top(x, y) || bot(x, y) || (y >= ey && y <= by && Math.abs(x - c) <= R - 0.2) || spike(x, y));
  const lo = mix(body, '#241a3c', 0.36);
  const hi = mix(body, '#fff6d6', 0.5);
  const hollow = mix(body, '#241a3c', 0.2);
  const inner = ell(c, R * 0.62, ey + 0.5, ry * 0.45);
  const band = Math.round(ey + ry) + 2;
  return sprite(n, H, (p) => {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < n; x++) {
        if (!inside(x, y)) continue;
        if (edge(inside, x, y)) {
          p(x, y, OUTLINE);
          continue;
        }
        const onTop = top(x, y) && y <= ey + ry * 0.4;
        let col = onTop ? (inner(x, y) ? hollow : hi) : x - c > R * 0.25 ? lo : body;
        if (spike(x, y) && !top(x, y)) col = x - c > R * 0.35 ? lo : hi;
        if (!onTop && !spike(x, y) && (y === band || y === band + 1))
          col = y === band ? GOLD : mix(GOLD, '#8a4a10', 0.3);
        p(x, y, col);
      }
  });
}

const cache = new Map<string, HTMLCanvasElement>();
/** Pieces are drawn once per size and colour. */
export function piece(n: number, body: string, king: boolean): HTMLCanvasElement {
  const key = `${n}|${body}|${king}`;
  let s = cache.get(key);
  if (!s) {
    s = king ? tower(n, body) : man(n, body);
    cache.set(key, s);
  }
  return s;
}

const chips = new Map<string, HTMLCanvasElement>();
/** Side colour in the corner of a player's portrait. */
export function chipOf(color: string): HTMLCanvasElement {
  let chip = chips.get(color);
  if (!chip) {
    chip = sprite(7, 7, (put) => {
      for (let y = 0; y < 7; y++)
        for (let x = 0; x < 7; x++) {
          if ((x === 0 || x === 6) && (y === 0 || y === 6)) continue;
          put(x, y, Math.min(x, y, 6 - x, 6 - y) === 0 ? OUTLINE : color);
        }
    });
    chips.set(color, chip);
  }
  return chip;
}

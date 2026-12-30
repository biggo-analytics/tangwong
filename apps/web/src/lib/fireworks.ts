/**
 * Pixel fireworks. A show is a list of shells worked out from a seed, and a shell is a function of time, so every
 * screen draws the same show, somebody who comes in late sees the right moment, and a slow phone only skips frames.
 */
export const SHELL_KINDS = [
  'peony',
  'ring',
  'willow',
  'palm',
  'crackle',
  'heart',
  'star',
  'smile',
  'rain',
  'text',
] as const;
export type ShellKind = (typeof SHELL_KINDS)[number];

export interface Shell {
  /** When it bursts, in ms of the show. */
  at: number;
  /** Where it bursts: parts of the width and the height. */
  x: number;
  y: number;
  /** Where it rises from, and for how long. 0: it bursts without a rocket. */
  from: number;
  rise: number;
  /** Where the rocket starts, a part of the height. The bottom unless somebody lit it. */
  ground?: number;
  kind: ShellKind;
  /** Radius, as a part of the smaller side of the screen. */
  size: number;
  colors: readonly [string, string];
  seed: number;
  text?: string;
}

/** A small seeded generator (mulberry32). */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** 5 × 7 figures, one string of rows each. */
const GLYPHS: Record<string, string> = {
  0: '01110 10001 10011 10101 11001 10001 01110',
  1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00110 01000 10000 11111',
  3: '11110 00001 00001 01110 00001 00001 11110',
  4: '00010 00110 01010 10010 11111 00010 00010',
  5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110',
  7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00010 01100',
};

/** The filled cells of a number: column, row. */
export function figure(text: string): { cells: [number, number][]; w: number; h: number } {
  const cells: [number, number][] = [];
  [...text].forEach((char, n) => {
    (GLYPHS[char] ?? '').split(' ').forEach((row, y) => {
      [...row].forEach((on, x) => {
        if (on === '1') cells.push([n * 6 + x, y]);
      });
    });
  });
  return { cells, w: Math.max(1, text.length * 6 - 1), h: 7 };
}

/** One spark: its direction, its share of the shell's life and which of the two colours it has. */
interface Spark {
  x: number;
  y: number;
  life: number;
  tone: 0 | 1;
}

const TAU = Math.PI * 2;

/** How each kind of shell flies: sparks, seconds of life, pull of the ground and length of the tail. */
const FLIGHT: Record<ShellKind, { life: number; fall: number; tail: number; drag: number }> = {
  peony: { life: 2.1, fall: 0.16, tail: 5, drag: 2.7 },
  ring: { life: 1.9, fall: 0.14, tail: 3, drag: 2.7 },
  willow: { life: 3.6, fall: 0.2, tail: 11, drag: 2 },
  palm: { life: 2.6, fall: 0.26, tail: 13, drag: 2.2 },
  crackle: { life: 2.5, fall: 0.12, tail: 2, drag: 3 },
  heart: { life: 2.6, fall: 0.09, tail: 3, drag: 3.2 },
  star: { life: 2.4, fall: 0.1, tail: 3, drag: 3 },
  smile: { life: 2.8, fall: 0.08, tail: 2, drag: 3.2 },
  rain: { life: 4.2, fall: 0.3, tail: 14, drag: 1.7 },
  text: { life: 4.2, fall: 0.05, tail: 1, drag: 4 },
};
export const lifeOf = (kind: ShellKind) => FLIGHT[kind].life * 1000;

function makeSparks(shell: Shell): Spark[] {
  const roll = dice(shell.seed);
  const out: Spark[] = [];
  // a small shell on the little board needs far fewer sparks than one that fills the screen
  const full = Math.max(0.55, Math.min(1.5, shell.size / 0.24));
  const add = (x: number, y: number, tone: 0 | 1, life = 0.72 + roll() * 0.28) => out.push({ x, y, life, tone });
  /** Sparks spread over a ball, seen from the front: many at the edge, some in the middle. */
  const ball = (n: number, r: number, tone: 0 | 1, rough = 0.05) => {
    for (let i = 0; i < n * full; i++) {
      const a = roll() * TAU;
      const z = roll() * 2 - 1;
      const v = Math.sqrt(1 - z * z) * r * (1 + (roll() - 0.5) * 2 * rough);
      add(Math.cos(a) * v, Math.sin(a) * v, tone);
    }
  };
  /** Evenly spaced sparks along a closed line. */
  const line = (n: number, at: (part: number) => readonly [number, number], tone: (i: number) => 0 | 1) => {
    const count = Math.round(n * full);
    for (let i = 0; i < count; i++) {
      const [x, y] = at(i / count);
      add(x, y, tone(i), 0.86 + roll() * 0.14);
      // a second, fainter line inside gives the figure some body
      if (i % 2) add(x * 0.9, y * 0.9, 1, 0.5 + roll() * 0.2);
    }
  };
  switch (shell.kind) {
    case 'ring': {
      const tilt = 0.3 + roll() * 0.45;
      const turn = roll() * Math.PI;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      line(
        60,
        (part) => {
          const x = Math.cos(part * TAU);
          const y = Math.sin(part * TAU) * tilt;
          return [x * cos - y * sin, x * sin + y * cos];
        },
        () => 0,
      );
      ball(46, 0.46, 1);
      break;
    }
    case 'willow':
      ball(70, 1, 0, 0.16);
      ball(24, 0.5, 1, 0.2);
      break;
    case 'rain':
      for (let i = 0; i < 52 * full; i++) add((i / (52 * full)) * 2 - 1, -0.06 - roll() * 0.3, i % 3 ? 0 : 1);
      break;
    case 'palm':
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * TAU + roll() * 0.3;
        for (let k = 0; k < 4; k++)
          add(
            Math.cos(a + (roll() - 0.5) * 0.09) * (1 - k * 0.07),
            Math.sin(a + (roll() - 0.5) * 0.09) * (1 - k * 0.07),
            0,
          );
      }
      ball(30, 0.34, 1);
      break;
    case 'crackle':
      ball(80, 1, 0, 0.3);
      ball(50, 0.62, 1, 0.4);
      break;
    case 'heart':
      line(
        72,
        (part) => {
          const a = part * TAU;
          const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
          return [Math.sin(a) ** 3, -y / 16];
        },
        (i) => (i % 4 ? 0 : 1),
      );
      break;
    case 'star':
      line(
        80,
        (part) => {
          const corner = (n: number) => {
            const a = (n / 10) * TAU - Math.PI / 2;
            const r = n % 2 ? 0.42 : 1;
            return [Math.cos(a) * r, Math.sin(a) * r] as const;
          };
          const side = Math.floor(part * 10);
          const rest = part * 10 - side;
          const [ax, ay] = corner(side);
          const [bx, by] = corner(side + 1);
          return [ax + (bx - ax) * rest, ay + (by - ay) * rest];
        },
        () => 0,
      );
      break;
    case 'smile':
      for (let i = 0; i < 54; i++) add(Math.cos((i / 54) * TAU), Math.sin((i / 54) * TAU), 0, 1);
      for (let i = 0; i < 22; i++) {
        const a = 0.25 + (i / 21) * (Math.PI - 0.5);
        add(Math.cos(a) * 0.58, Math.sin(a) * 0.5 + 0.06, 1, 1);
      }
      for (const x of [-0.38, -0.32, 0.32, 0.38]) for (const y of [-0.42, -0.34, -0.26, -0.18]) add(x, y, 1, 1);
      break;
    case 'text': {
      const { cells, w } = figure(shell.text ?? '');
      for (const [x, y] of cells)
        for (const [dx, dy] of [
          [0, 0],
          [0.5, 0],
          [0, 0.5],
          [0.5, 0.5],
        ] as const)
          add(((x + dx) * 2) / w - 1, ((y + dy) * 2 - 7) / w, y % 2 ? 1 : 0, 0.82 + roll() * 0.18);
      break;
    }
    default:
      ball(84, 1, 0);
      ball(46, 0.58, 1);
  }
  return out;
}

const made = new WeakMap<Shell, Spark[]>();
const sparksOf = (shell: Shell) => {
  let sparks = made.get(shell);
  if (!sparks) {
    sparks = makeSparks(shell);
    made.set(shell, sparks);
  }
  return sparks;
};

/** How far a spark has come after `s` seconds, 0 to 1. */
const reach = (drag: number, s: number) => 1 - Math.exp(-drag * s);

/** Draw every shell that is in the air at `t` (ms of the show). Returns whether anything is still flying or rising. */
export function drawShells(c: CanvasRenderingContext2D, shells: readonly Shell[], t: number, w: number, h: number) {
  let busy = false;
  const side = Math.min(w, h * 1.25);
  c.globalCompositeOperation = 'lighter';
  for (const shell of shells) {
    const flight = FLIGHT[shell.kind];
    const start = shell.at - shell.rise;
    if (t < start || t > shell.at + flight.life * 1000) continue;
    busy = true;
    const cx = shell.x * w;
    const cy = shell.y * h;
    if (t < shell.at) {
      // the rocket: a bright head that slows down on its way up, with a wavering tail of gold
      const ground = (shell.ground ?? 1) * h;
      for (let i = 0; i < 14; i++) {
        const p = (t - start) / shell.rise - i * 0.022;
        if (p < 0) break;
        const up = 1 - (1 - p) ** 2.2;
        const x = (shell.from + (shell.x - shell.from) * up) * w + Math.sin(p * 26 + shell.seed) * (i ? 0.9 : 0.4);
        c.globalAlpha = 1 - i / 15;
        c.fillStyle = i ? (i < 5 ? '#ffb84d' : '#a35a26') : '#fff6d8';
        c.fillRect(Math.round(x), Math.round(ground + (cy - ground) * up), i ? 1 : 2, i ? 1 : 2);
      }
      c.globalAlpha = 1;
      continue;
    }
    const age = (t - shell.at) / 1000;
    const r = shell.size * side;
    // the burst lights the sky: hard and white at first, then a haze in its colour
    if (age < 0.16) glow(c, cx, cy, r * (0.5 + age * 3), '#ffffff', 1 - age / 0.16);
    if (age < 1.1) glow(c, cx, cy, r * (0.7 + age * 0.5), shell.colors[0], 0.55 * (1 - age / 1.1) ** 1.5);
    const still = shell.kind === 'text' || shell.kind === 'smile';
    const thick = r > 26 ? 2 : 1;
    sparksOf(shell).forEach((spark, n) => {
      const life = flight.life * spark.life;
      if (age > life) return;
      const part = age / life;
      // near the end the sparks go out one after the other, and some of them glitter
      const ends = part > 0.62 && (n * 7 + Math.floor(t / 70)) % 5 < (part - 0.62) * 12;
      if (ends && !(shell.kind === 'crackle' && (n + Math.floor(t / 45)) % 3 === 0)) return;
      for (let k = Math.min(flight.tail, Math.floor(age * 30)); k >= 0; k--) {
        const s = age - k * 0.032;
        const go = reach(flight.drag, s) * r;
        const drop = still ? Math.max(0, s - life * 0.55) : s;
        const fade = k ? 0.5 * (1 - k / (flight.tail + 1)) : 1;
        c.globalAlpha = fade * (part > 0.75 ? 1 - (part - 0.75) * 2 : 1);
        c.fillStyle = age < 0.1 ? '#ffffff' : ends ? '#fffbe0' : shell.colors[k ? 0 : spark.tone];
        const size = k || part > 0.6 ? 1 : thick;
        c.fillRect(
          Math.round(cx + spark.x * go),
          Math.round(cy + spark.y * go + flight.fall * r * drop * drop * (still ? 2.4 : 1)),
          size,
          size,
        );
      }
    });
    c.globalAlpha = 1;
  }
  c.globalCompositeOperation = 'source-over';
  return busy;
}

/** The light of a burst on the sky. */
export function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, power: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, Math.max(1, r));
  g.addColorStop(0, color);
  g.addColorStop(1, `${color}00`);
  c.globalAlpha = 0.5 * power;
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.globalAlpha = 1;
}

const PAIRS = {
  gold: ['#ffd05c', '#fff3c4'],
  sky: ['#6fd6ff', '#e6fbff'],
  pink: ['#ff7fae', '#ffe0ec'],
  mint: ['#7df0b4', '#f1ffd8'],
  violet: ['#b893ff', '#ffd6fb'],
} as const;

/** The colours the house chose for its sky (three bits: gold, blue, pink). All three together bring two more. */
export function skyColors(mask: number): (readonly [string, string])[] {
  const chosen = [PAIRS.gold, PAIRS.sky, PAIRS.pink].filter((_, i) => mask & (1 << i));
  return chosen.length === 3 || !chosen.length ? [...chosen, ...Object.values(PAIRS)] : chosen;
}

/** The show of a year: a big opening, the year written in the sky, waves that grow, and a finale of gold. */
export function planShow(year: number, mask: number, length: number): Shell[] {
  const roll = dice(year * 7919 + length);
  const colors = skyColors(mask);
  const shells: Shell[] = [];
  const pick = () => colors[Math.floor(roll() * colors.length)]!;
  const add = (at: number, x: number, y: number, kind: ShellKind, size: number, more: Partial<Shell> = {}) =>
    shells.push({
      at,
      x,
      y,
      from: 0.5 + (x - 0.5) * 0.7,
      rise: 950 + roll() * 350,
      kind,
      size,
      colors: pick(),
      seed: Math.floor(roll() * 1e9),
      ...more,
    });
  // the last figure bursts into these
  add(0, 0.5, 0.42, 'peony', 0.6, { rise: 0, colors: PAIRS.gold });
  add(180, 0.2, 0.34, 'peony', 0.34, { rise: 0 });
  add(260, 0.8, 0.34, 'peony', 0.34, { rise: 0 });
  add(700, 0.5, 0.36, 'willow', 0.5, { rise: 0, colors: PAIRS.gold });
  // a fan of palms from the middle
  for (let i = 0; i < 7; i++) {
    const off = Math.abs(i - 3);
    add(2200 + off * 130, 0.14 + i * 0.12, 0.2 + off * 0.05, 'palm', 0.24, { from: 0.5 });
  }
  // the year, in the Buddhist era as everybody here writes it
  add(4900, 0.5, 0.25, 'text', 0.34, { text: String(year + 543), colors: PAIRS.gold, rise: 1300 });
  const last = length - 10_000;
  const kinds: ShellKind[] = ['peony', 'heart', 'ring', 'willow', 'star', 'crackle', 'palm', 'smile'];
  let turn = 0;
  for (let at = 7800; at < last; ) {
    const grow = Math.min(1, at / length);
    const kind = kinds[turn++ % kinds.length]!;
    const x = 0.12 + roll() * 0.34;
    const y = 0.16 + roll() * 0.26;
    const left = turn % 2 === 0;
    add(at, left ? x : 1 - x, y, kind, 0.22 + roll() * 0.1 + grow * 0.05);
    // the other side answers
    if (turn % 4) add(at + 280, left ? 1 - x : x, y + 0.04, kinds[(turn + 2) % kinds.length]!, 0.18 + roll() * 0.1);
    at += 1050 - grow * 420 + roll() * 320;
  }
  // the finale: everything at once, then gold that falls to the roofs
  for (let i = 0; i < 24; i++)
    add(last + i * 200, 0.08 + ((i * 0.382) % 1) * 0.84, 0.12 + roll() * 0.28, kinds[i % 6]!, 0.22 + roll() * 0.12);
  add(last + 5100, 0.5, 0.3, 'peony', 0.62, { colors: PAIRS.gold });
  for (let i = 0; i < 5; i++)
    add(last + 5300 + i * 60, 0.1 + i * 0.2, 0.18, 'rain', 0.3, { colors: PAIRS.gold, rise: 0 });
  return shells.sort((a, b) => a.at - b.at);
}

const BY_EMOTE: Record<string, ShellKind> = {
  wave: 'ring',
  laugh: 'smile',
  clap: 'peony',
  heart: 'heart',
  fire: 'crackle',
  cry: 'rain',
  wow: 'star',
  pray: 'willow',
};

/** Around New Year a reaction also sends up a firework over the person who sent it. `place`: their spot on the screen. */
export function emoteShell(e: string, sid: number, now: number, mask: number, place: { x: number; y: number } | null) {
  const roll = dice(sid * 7717 + Math.floor(now));
  const colors = skyColors(mask);
  const x = place ? Math.max(0.06, Math.min(0.94, place.x)) : 0.15 + roll() * 0.7;
  const ground = place ? Math.max(0.3, Math.min(0.96, place.y)) : 1;
  const shell: Shell = {
    at: now + 780,
    x: Math.max(0.05, Math.min(0.95, x + (roll() - 0.5) * 0.06)),
    y: Math.max(0.14, ground - 0.3 - roll() * 0.08),
    from: x,
    ground,
    rise: 780,
    kind: BY_EMOTE[e] ?? 'peony',
    size: 0.17 + roll() * 0.04,
    colors: colors[Math.floor(roll() * colors.length)]!,
    seed: Math.floor(roll() * 1e9),
  };
  return shell;
}

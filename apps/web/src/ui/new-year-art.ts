import { dice, drawShells, figure, glow, type Shell, type ShellKind, skyColors } from '../lib/fireworks';

/** Everything here is drawn by code on small canvases that CSS enlarges, so the dots stay square. */
type Ctx = CanvasRenderingContext2D;

export function sheet(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  return [cv, cv.getContext('2d')!];
}
const dot = (c: Ctx, color: string, x: number, y: number, w = 1, h = 1) => {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), w, h);
};

const DUSK = [
  '#0b0a28',
  '#100d33',
  '#171140',
  '#21164e',
  '#2f1c5c',
  '#432469',
  '#5e2e74',
  '#803d7a',
  '#a9527a',
  '#d17672',
];
const WINDOWS = ['#ffd98a', '#ffd98a', '#ffc066', '#ffeebc', '#9fe3ff'];
const RIVER = 13;

/** The parts of the little city that never move, drawn once for a board of this size. */
interface City {
  sky: HTMLCanvasElement;
  town: HTMLCanvasElement;
  /** x, y, colour and how late in the count the light goes on (0 to 1). */
  windows: [number, number, string, number][];
  stars: [number, number, number][];
  ground: number;
  wheel: [number, number];
  /** The town with its lamps, drawn again only when one of them changes, and the frame with its three rows of bulbs. */
  lit: HTMLCanvasElement;
  litAt: string;
  frames: HTMLCanvasElement[];
  /** What the river mirrors. */
  river: HTMLCanvasElement;
}

/** A row-by-row shape around a middle line: the width of every row, lit from the left. */
function turned(c: Ctx, x: number, bottom: number, rows: string, [lit, body, shade]: [string, string, string]) {
  const widths = [...rows].map((n) => Number.parseInt(n, 36));
  widths.forEach((w, i) => {
    const y = bottom - widths.length + i;
    const left = x - Math.floor(w / 2);
    dot(c, body, left, y, w);
    if (w > 2) dot(c, lit, left, y, Math.max(1, Math.floor(w / 4)));
    if (w > 1) dot(c, shade, left + w - Math.max(1, Math.floor(w / 3)), y, Math.max(1, Math.floor(w / 3)));
    if (w > 4 && i % 4 === 3) dot(c, shade, left + 1, y, w - 2);
  });
}

const GOLD: [string, string, string] = ['#ffeeb8', '#eab35e', '#a9693f'];

function buildCity(w: number, h: number): City {
  const roll = dice(2570);
  const ground = h - RIVER;
  const [sky, s] = sheet(w, ground);
  const step = ground / DUSK.length;
  DUSK.forEach((color, i) => {
    const y = Math.round(i * step);
    dot(s, color, 0, y, w, Math.ceil(step) + 1);
    // two rows of dots melt one band into the next
    if (i) {
      for (let x = i % 2; x < w; x += 2) dot(s, color, x, y - 1);
      for (let x = i % 4; x < w; x += 4) dot(s, color, x, y - 2);
    }
  });
  const stars: City['stars'] = [];
  for (let i = 0; i < w / 4; i++) stars.push([Math.floor(roll() * w), Math.floor(roll() * ground * 0.62), roll()]);

  const [town, c] = sheet(w, ground);
  const windows: City['windows'] = [];
  const light = (x: number, y: number) =>
    windows.push([x, y, WINDOWS[Math.floor(roll() * WINDOWS.length)]!, 0.08 + roll() * 0.9]);
  const house = (x: number, wide: number, tall: number, color: string, edge: string, gapX = 3, gapY = 3) => {
    dot(c, color, x, ground - tall, wide, tall);
    dot(c, edge, x, ground - tall, 1, tall);
    dot(c, edge, x, ground - tall, wide);
    for (let y = ground - tall + 3; y < ground - 4; y += gapY)
      for (let k = x + 2; k < x + wide - 1; k += gapX) if (roll() > 0.22) light(k, y);
  };
  // far away: a low line of roofs without windows
  for (let x = -4; x < w; ) {
    const wide = 6 + Math.floor(roll() * 9);
    dot(c, '#3a2467', x, ground - 9 - Math.floor(roll() * 12), wide, 24);
    x += wide;
  }
  for (let x = -2; x < w; ) {
    const wide = 7 + Math.floor(roll() * 6);
    house(x, wide, 9 + Math.floor(roll() * 11), '#241850', '#35246b');
    x += wide + Math.floor(roll() * 4);
  }
  // the tall tower with a crown and an aerial
  const crown = Math.round(w * 0.06);
  house(crown - 5, 11, 40, '#1d1547', '#4b3a8c', 2, 2);
  dot(c, '#ffcf6a', crown - 4, ground - 42, 9, 2);
  dot(c, '#e09a48', crown - 3, ground - 44, 7, 2);
  dot(c, '#ffe7a3', crown - 1, ground - 46, 3, 2);
  dot(c, '#8f7ac9', crown, ground - 54, 1, 8);
  // the tower with a band of missing blocks winding around it
  const bites = Math.round(w * 0.925);
  house(bites - 6, 13, 47, '#1b1750', '#5a55b0', 2, 2);
  for (let i = 0; i < 15; i++) {
    const at = i % 10;
    c.clearRect(bites - 6 + (at < 5 ? at * 2 : 11 - (at - 5) * 2), ground - 44 + i * 3, 3 + (i % 3), 3);
  }
  // the golden mount and the temple of dawn with its small towers
  turned(c, Math.round(w * 0.76), ground, '1111113133355577799bbddffhhjjll', GOLD);
  const dawn = Math.round(w * 0.31);
  turned(c, dawn - 13, ground, '1111333355577799', GOLD);
  turned(c, dawn + 13, ground, '1111333355577799', GOLD);
  turned(c, dawn, ground, '11111131333335535557757779979bb9bbddffhhjjll', GOLD);
  // the giant swing: two tall red posts that lean together under a carved top
  const swing = Math.round(w * 0.655);
  for (let y = 0; y < 30; y++) {
    const lean = Math.round(5 - y * 0.075);
    for (const side of [-1, 1]) {
      dot(c, side < 0 ? '#ff6a55' : '#d6424a', swing + side * lean, ground - y, 1);
      dot(c, '#8f2844', swing + side * lean + 1, ground - y, 1);
    }
  }
  [11, 9, 5, 7, 3, 1, 1].forEach((wide, i) => {
    dot(c, i % 2 ? '#ffb25c' : '#ff6a55', swing - (wide - 1) / 2, ground - 30 - i, wide);
  });
  dot(c, '#ff8a6b', swing - 6, ground - 32, 1, 2);
  dot(c, '#ff8a6b', swing + 6, ground - 32, 1, 2);
  dot(c, '#c93d4a', swing - 4, ground - 24, 9);
  // the cable bridge: one mast, a fan of golden cables, and the deck that carries the train
  const mast = Math.round(w * 0.5);
  for (let i = 0; i < 9; i++) {
    for (const [side, reach] of [
      [-1, 7 + i * 4.2],
      [1, 5 + i * 2.6],
    ] as const) {
      const top = ground - 33 + i * 1.6;
      for (let k = 0; k <= 1; k += 0.02)
        dot(c, i % 2 ? '#c98f4a' : '#ffd77a', mast + side * reach * k, top + (ground - 6 - top) * k);
    }
  }
  dot(c, '#ffe9b0', mast, ground - 38, 1, 36);
  dot(c, '#d8a25c', mast + 1, ground - 35, 1, 33);
  dot(c, '#fff8dc', mast, ground - 40, 1, 2);
  dot(c, '#6a57a8', 0, ground - 5, w, 1);
  dot(c, '#41327a', 0, ground - 4, w, 2);
  dot(c, '#150f38', 0, ground - 2, w, 2);
  for (let x = 6; x < w; x += 17) dot(c, '#33276a', x, ground - 2, 4, 2);
  for (let x = 2; x < w; x += 8) dot(c, '#ffe1a0', x, ground - 6);
  const wheel: City['wheel'] = [Math.round(w * 0.165), ground - 15];
  const frames = [0, 1, 2].map((step) => frame(w, h, step));
  const [lit] = sheet(w, ground);
  const [river] = sheet(w, RIVER * 3);
  return { sky, town, windows, stars, ground, wheel, lit, litAt: '', frames, river };
}

const cities = new Map<string, City>();
const cityOf = (w: number, h: number) => {
  const key = `${w}x${h}`;
  let city = cities.get(key);
  if (!city) {
    city = buildCity(w, h);
    cities.clear();
    cities.set(key, city);
  }
  return city;
};

const nightShells = new Map<number, Shell>();
/** The small fireworks behind the roofs: one every few seconds, more of them as midnight comes. */
function smallShells(t: number, mask: number, busy: number): Shell[] {
  const every = 5200 - busy * 3700;
  const colors = skyColors(mask);
  const now = Math.floor(t / every);
  const out: Shell[] = [];
  for (let slot = now - 3; slot <= now; slot++) {
    const key = slot * 8 + Math.round(busy * 7);
    let shell = nightShells.get(key);
    if (!shell) {
      const roll = dice(slot * 31 + 7);
      const kinds: ShellKind[] = ['peony', 'ring', 'heart', 'willow', 'star', 'crackle', 'palm'];
      shell = {
        at: slot * every + 900,
        x: 0.08 + roll() * 0.84,
        y: 0.16 + roll() * 0.24,
        from: 0.2 + roll() * 0.6,
        rise: 850,
        kind: kinds[Math.floor(roll() * kinds.length)]!,
        size: 0.16 + roll() * 0.12,
        colors: colors[Math.floor(roll() * colors.length)]!,
        seed: slot,
      };
      if (nightShells.size > 40) nightShells.clear();
      nightShells.set(key, shell);
    }
    out.push(shell);
  }
  return out;
}

export interface BoardLook {
  /** ms on the house's clock: it moves everything. */
  t: number;
  /** 0 to 1: how near midnight is. */
  near: number;
  /** The colours the house chose (three bits). */
  mask: number;
  /** The year has begun: more fireworks. */
  begun: boolean;
}

/** The board: a frame of bulbs around a night over the river. */
export function paintBoard(c: Ctx, w: number, h: number, { t, near, mask, begun }: BoardLook) {
  const city = cityOf(w, h);
  const { ground } = city;
  c.globalAlpha = 1;
  c.drawImage(city.sky, 0, 0);
  for (const [x, y, phase] of city.stars) {
    const shine = 0.5 + 0.5 * Math.sin(t / 700 + phase * 40);
    c.globalAlpha = 0.25 + shine * 0.75;
    dot(c, phase > 0.8 ? '#ffe3b8' : '#ffffff', x, y);
    if (phase > 0.9 && shine > 0.86) {
      c.globalAlpha = 0.4;
      dot(c, '#ffffff', x - 1, y, 3);
      dot(c, '#ffffff', x, y - 1, 1, 3);
    }
  }
  c.globalAlpha = 1;
  // a falling star now and then
  const fall = (t % 23_000) / 900;
  if (fall < 1) {
    for (let i = 0; i < 9; i++) {
      c.globalAlpha = (1 - i / 9) * (1 - fall);
      dot(c, '#ffffff', w * 0.62 - (fall * 60 - i * 1.6), 8 + (fall * 60 - i * 1.6) * 0.42);
    }
    c.globalAlpha = 1;
  }
  // the moon climbs as the last days go by
  const mx = Math.round(w * 0.105);
  const my = Math.round(27 - near * 12);
  glow(c, mx, my, 15, '#ffe9bd', 0.55);
  for (let y = -5; y <= 5; y++) {
    const half = Math.round(Math.sqrt(30 - y * y));
    dot(c, '#fff1c9', mx - half, my + y, half * 2 + 1);
    dot(c, '#e9cf98', mx + half - 1, my + y, 2);
  }
  dot(c, '#e9cf98', mx - 2, my - 2, 2, 2);
  dot(c, '#e9cf98', mx + 1, my + 1, 2, 1);
  dot(c, '#dfc088', mx - 3, my + 2, 1, 1);

  drawShells(c, smallShells(t, mask, begun ? 1 : near * 0.6), t, w, ground);

  // paper lanterns rise behind the roofs
  for (let i = 0; i < 5 + Math.round(near * 6); i++) {
    const up = ((t / 1000) * (1.5 + (i % 4) * 0.45) + i * 23) % (ground + 14);
    const x = ((i * 0.618) % 1) * w + Math.sin(t / 2600 + i * 2) * 3;
    const y = ground - up;
    c.globalAlpha = Math.min(1, y / 16) * 0.95;
    if (c.globalAlpha <= 0) continue;
    dot(c, '#ff9d4a', x, y, 2, 3);
    dot(c, '#ffe2a0', x, y + 2, 2, 1);
  }
  c.globalAlpha = 1;

  const beat = Math.floor(t / 1300);
  const litAt = `${beat}/${near.toFixed(2)}`;
  if (city.litAt !== litAt) {
    city.litAt = litAt;
    const lamps = city.lit.getContext('2d')!;
    lamps.clearRect(0, 0, w, ground);
    lamps.drawImage(city.town, 0, 0);
    city.windows.forEach(([x, y, color, late], i) => {
      const on = late < 0.42 + near * 0.58;
      if (on !== ((i * 37 + beat) % 211 === 0)) dot(lamps, color, x, y);
    });
  }
  c.drawImage(city.lit, 0, 0);
  // the red light on the aerial, and the big wheel with its lamps
  if (t % 1800 < 900) dot(c, '#ff5a5a', w * 0.06, ground - 55);
  const [wx, wy] = city.wheel;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI + t / 9000;
    for (let r = -8; r <= 8; r++) dot(c, '#6b5aa8', wx + Math.cos(a) * r, wy + Math.sin(a) * r);
  }
  dot(c, '#4b3d85', wx - 4, wy + 3, 1, 7);
  dot(c, '#4b3d85', wx + 4, wy + 3, 1, 7);
  const lamps = ['#ff7fae', '#ffd05c', '#7df0b4', '#6fd6ff'];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + t / 9000;
    dot(c, lamps[(i + Math.floor(t / 520)) % 4]!, wx + Math.cos(a) * 9.6, wy + Math.sin(a) * 9.6);
  }
  dot(c, '#fff3c4', wx, wy);
  // the train over the bridge
  const ride = (t % 19_000) / 7000;
  if (ride < 1) {
    const head = Math.round(ride * (w + 62)) - 6;
    for (let car = 0; car < 4; car++) {
      const x = head - car * 13 - 12;
      dot(c, '#eef0ff', x, ground - 9, 12, 4);
      dot(c, '#4a6bd8', x, ground - 6, 12, 1);
      for (let k = 1; k < 11; k += 3) dot(c, '#ffd98a', x + k, ground - 8, 2, 1);
    }
    dot(c, '#fff8c9', head, ground - 7, 2, 1);
  }

  // the river: the picture above it upside down, darker, every row pushed by the waves. It is copied once, because
  // a canvas that draws from itself is slow in Safari
  const deep = RIVER * 3;
  city.river.getContext('2d')!.drawImage(c.canvas, 0, deep - ground);
  for (let i = 0; i < RIVER; i++) {
    const push = Math.round(Math.sin(t / 480 + i * 1.1) * (0.6 + i * 0.12));
    c.drawImage(city.river, 0, deep - 1 - i * 3, w, 1, push, ground + i, w, 1);
  }
  c.globalAlpha = 0.52;
  dot(c, '#0f0c38', 0, ground, w, RIVER);
  c.globalAlpha = 0.5;
  for (let i = 0; i < 16; i++) {
    const x = (i * 47 + Math.floor(t / 210) * (i % 2 ? 1 : -1) + 9999) % w;
    dot(c, i % 3 ? '#8f86d8' : '#ffd98a', x, ground + 1 + ((i * 5) % (RIVER - 2)), 3 + (i % 3));
  }
  c.globalAlpha = 1;
  // a boat with a string of lamps
  const bx = Math.round(w + 16 - ((t / 170) % (w + 44)));
  dot(c, '#2a1740', bx, ground + 5, 18, 2);
  dot(c, '#6e3f34', bx + 1, ground + 4, 16, 1);
  dot(c, '#a4543a', bx - 1, ground + 3, 3, 1);
  dot(c, '#3b2350', bx + 5, ground + 1, 9, 1);
  for (let k = 0; k < 5; k++) dot(c, (k + Math.floor(t / 400)) % 2 ? '#ffd05c' : '#ff8a6b', bx + 5 + k * 2, ground + 2);

  // the bulbs run around the frame, faster as midnight comes
  c.drawImage(city.frames[Math.floor(t / (520 - near * 260)) % 3]!, 0, 0);
  for (const x of [0, w - 1]) for (const y of [0, h - 1]) c.clearRect(x, y, 1, 1);
}

/** A gold frame with bulbs: every third one is dark, another one at each of the three steps. */
function frame(w: number, h: number, step: number): HTMLCanvasElement {
  const [cv, c] = sheet(w, h);
  const ring = (inset: number, color: string) => {
    dot(c, color, inset, inset, w - inset * 2);
    dot(c, color, inset, h - 1 - inset, w - inset * 2);
    dot(c, color, inset, inset, 1, h - inset * 2);
    dot(c, color, w - 1 - inset, inset, 1, h - inset * 2);
  };
  ring(0, '#7a4524');
  ring(1, '#f2b92e');
  ring(2, '#ffd976');
  ring(3, '#c07f22');
  ring(4, '#2a1444');
  const bulbs: [number, number][] = [];
  const across = Math.round((w - 6) / 9);
  const down = Math.round((h - 6) / 9);
  for (let i = 0; i < across; i++) bulbs.push([2 + (i * (w - 6)) / across, 1]);
  for (let i = 0; i < down; i++) bulbs.push([w - 4, 2 + (i * (h - 6)) / down]);
  for (let i = across; i > 0; i--) bulbs.push([2 + (i * (w - 6)) / across, h - 4]);
  for (let i = down; i > 0; i--) bulbs.push([1, 2 + (i * (h - 6)) / down]);
  bulbs.forEach(([x, y], i) => {
    const on = (i + step) % 3 !== 0;
    if (on) {
      c.globalAlpha = 0.35;
      dot(c, '#fff3b0', x - 1, y - 1, 5, 5);
      c.globalAlpha = 1;
    }
    dot(c, on ? '#fffbe0' : '#9a5a22', x, y, 3, 3);
    dot(c, on ? '#ffd45e' : '#6e3c1c', x + 1, y + 2, 2, 1);
  });
  return cv;
}

/** Cool blue at "10", hot gold at "1". */
const HEAT = [
  '#fff0ae',
  '#ffe07a',
  '#ffb63d',
  '#ff9559',
  '#ff7d92',
  '#ff6fc4',
  '#e070f0',
  '#bd79ff',
  '#9b86ff',
  '#7f9bff',
  '#6fb7ff',
];

const ease = (p: number) => {
  // out, a little too far, and back
  const q = Math.min(1, Math.max(0, p)) - 1;
  return 1 + 2.4 * q ** 3 + 1.4 * q ** 2;
};

const PARTS = 220;
const spots = new Map<string, [number, number][]>();
/** Where every spark of a number belongs, for a figure `size` dots high around the middle. */
function places(text: string, size: number): [number, number][] {
  const key = `${text}/${size}`;
  let out = spots.get(key);
  if (!out) {
    const { cells, w, h } = figure(text);
    const quarters = cells.flatMap(([x, y]) =>
      [0, 0.5].flatMap((dx) => [0, 0.5].map((dy) => [x + dx - w / 2, y + dy - h / 2] as [number, number])),
    );
    const roll = dice(text.length * 97 + Number(text));
    const order = quarters.map((q) => ({ q, r: roll() })).sort((a, b) => a.r - b.r);
    out = Array.from({ length: PARTS }, (_, i) => {
      const [x, y] = order[i % order.length]!.q;
      return [x * size, y * size];
    });
    if (spots.size > 24) spots.clear();
    spots.set(key, out);
  }
  return out;
}

function shock(c: Ctx, x: number, y: number, r: number, color: string, power: number) {
  c.globalAlpha = Math.max(0, power);
  const n = Math.max(24, Math.round(r * 2.2));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    dot(c, color, x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 2);
  }
  c.globalAlpha = 1;
}

/** The last minute: a clock of lamps, then ten figures made of sparks. `t` is negative: the ms to midnight. */
export function paintCount(c: Ctx, w: number, h: number, t: number) {
  const n = Math.ceil(-t / 1000);
  const p = 1 + t / 1000 - (1 - n);
  const cx = Math.round(w / 2);
  if (n > 10) {
    paintClock(c, cx, Math.round(h * 0.36), Math.min(w * 0.3, h * 0.23), n, p, t);
    return;
  }
  const cy = Math.round(h * 0.42);
  const color = HEAT[n]!;
  const side = Math.min(w, h * 1.3);
  const hot = 1 - n / 10;
  // light behind the figure, and rays that turn faster and faster
  glow(c, cx, cy, side * (0.42 + hot * 0.16), color, (1 - p * 0.55) * (0.75 + hot * 0.5));
  const rays = 14;
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + (t / 1000) * (0.25 + hot * 0.8);
    c.globalAlpha = (0.03 + hot * 0.07) * (1 - p * 0.4);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(a) * w, cy + Math.sin(a) * w);
    c.lineTo(cx + Math.cos(a + 0.13) * w, cy + Math.sin(a + 0.13) * w);
    c.fill();
  }
  c.globalAlpha = 1;
  // two rings run out with every beat
  shock(c, cx, cy, side * (0.12 + ease(p) * 0.42 + p * 0.1), color, (1 - p) ** 1.6);
  shock(c, cx, cy, side * (0.06 + p * 0.5), '#ffffff', 0.7 * (1 - p) ** 2.4);
  // sparks thrown off by the beat
  const roll = dice(n * 1013);
  for (let i = 0; i < 60 + hot * 60; i++) {
    const a = roll() * Math.PI * 2;
    const far = side * (0.16 + roll() * 0.46) * (1 - Math.exp(-3.2 * p));
    const end = 0.45 + roll() * 0.55;
    if (p > end) continue;
    c.globalAlpha = 1 - p / end;
    dot(
      c,
      i % 3 ? color : '#ffffff',
      cx + Math.cos(a) * far,
      cy + Math.sin(a) * far + 26 * p * p,
      i % 4 ? 1 : 2,
      i % 4 ? 1 : 2,
    );
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  // the figure: every spark flies in a curve from its place in the last number
  const tall = Math.max(4, 2 * Math.floor(Math.min((h * 0.5) / 7, (w * 0.8) / 11) / 2));
  const now = places(String(n), tall);
  const was = places(String(n + 1), tall);
  const beat =
    1 + 0.12 * Math.exp(-9 * Math.max(0, p - 0.16)) * Math.sin(Math.min(1, Math.max(0, p - 0.16) * 6) * Math.PI);
  const shake = (n <= 3 ? 1.6 : 0) * p * p;
  const cell = tall / 2;
  if (p > 0.24) {
    // the finished number shines on the dark around it
    const { cells, w: fw, h: fh } = figure(String(n));
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = color;
    c.globalAlpha = 0.035 + 0.075 * (1 - p);
    for (const [x, y] of cells)
      for (const grow of [cell * 0.5, cell, cell * 2])
        c.fillRect(cx + (x - fw / 2) * tall - grow, cy + (y - fh / 2) * tall - grow, tall + grow * 2, tall + grow * 2);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
  for (let i = 0; i < PARTS; i++) {
    const q = (p - (i % 9) * 0.008) / 0.25;
    const go = ease(q);
    const from = n === 10 ? [Math.cos(i) * side * 0.7, Math.sin(i) * side * 0.7] : was[i]!;
    const swing = q > 0 && q < 1 ? Math.sin(q * Math.PI) * side * 0.09 * (i % 2 ? 1 : -1) : 0;
    const x = from[0]! + (now[i]![0] - from[0]!) * go + swing;
    const y = from[1]! + (now[i]![1] - from[1]!) * go - Math.abs(swing) * 0.6;
    const px = Math.round(cx + x * beat + Math.sin(t / 23 + i) * shake);
    const py = Math.round(cy + y * beat + Math.cos(t / 19 + i) * shake);
    const flying = q < 1;
    dot(c, '#1a1030', px, py + 1, cell, cell);
    dot(c, flying && i % 3 === 0 ? '#ffffff' : color, px, py, cell - 1, cell - 1);
    dot(c, '#fffdf0', px, py, Math.max(1, Math.floor(cell / 3)), Math.max(1, Math.floor(cell / 3)));
  }
}

/** Sixty lamps in a circle: one more goes on with each second. */
function paintClock(c: Ctx, cx: number, cy: number, r: number, n: number, p: number, t: number) {
  const done = 60 - n;
  glow(c, cx, cy, r * 1.7, '#7a5cff', 0.5 + 0.3 * (1 - p));
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const on = i <= done;
    const latest = i === done;
    const far = r + (latest ? 3 * (1 - p) : 0);
    const x = cx + Math.cos(a) * far;
    const y = cy + Math.sin(a) * far;
    const color = on ? (i % 5 ? '#ffd05c' : '#ff7fae') : '#4a3f86';
    if (latest) glow(c, x, y, 9, '#fff3c4', 1 - p);
    dot(c, latest && t % 240 < 120 ? '#ffffff' : color, x - 1, y - 1, i % 5 ? 2 : 3, i % 5 ? 2 : 3);
  }
  const size = Math.max(2, Math.floor((r * 1.25) / 11));
  const { cells, w, h } = figure(String(n));
  const jump = p < 0.18 ? -Math.round(Math.sin((p / 0.18) * Math.PI) * 2) : 0;
  for (const [x, y] of cells) {
    const px = Math.round(cx + (x - w / 2) * size);
    const py = Math.round(cy + (y - h / 2) * size) + jump;
    dot(c, '#1a1030', px, py + 1, size, size);
    dot(c, y < 3 ? '#fff8dc' : y < 5 ? '#ffe28f' : '#ffc64d', px, py, size - 1, size - 1);
  }
}

const PAPER = ['#ffd05c', '#ff7fae', '#6fd6ff', '#7df0b4', '#b893ff', '#ffffff'];
/** Midnight and after: the flash, the shells and slips of paper that tumble down. */
export function paintShow(c: Ctx, w: number, h: number, t: number, shells: readonly Shell[]) {
  drawShells(c, shells, t, w, h);
  if (t < 17_000) {
    const roll = dice(77);
    for (let i = 0; i < 110; i++) {
      const start = roll() * 4200;
      const x0 = roll() * w;
      const speed = 0.016 + roll() * 0.02;
      const wide = 1 + Math.floor(roll() * 2);
      const y = (t - start) * speed - 6;
      if (t < start || y > h) continue;
      const turn = Math.sin(t / (150 + (i % 7) * 25) + i);
      c.globalAlpha = Math.min(1, (17_000 - t) / 2500);
      dot(c, PAPER[i % PAPER.length]!, x0 + Math.sin(t / 900 + i) * 9, y, Math.abs(turn) > 0.4 ? wide + 1 : 1, wide);
    }
    c.globalAlpha = 1;
  }
  if (t < 420) {
    c.globalAlpha = 1 - t / 420;
    dot(c, '#fffdf2', 0, 0, w, h);
    c.globalAlpha = 1;
  }
}

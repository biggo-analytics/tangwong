// What the 3D office takes from the map's own pictures, at run time only: the colours of a piece of furniture, its outline,
// and one sheet with the paintings, boards, rugs and fronts this house shows. Nothing here is saved or sent anywhere.
import { type DecorItem, decorLoaded, decorPic, decorSize, drawDecor } from '../art/decor';
import type { Paint, SheetRect } from './office-mesh';

/** What a picture says about the thing it shows. */
export interface Tones {
  /** The most common colour of its front, of its top, and the strongest colour that differs from the front. */
  front: Paint;
  top: Paint;
  accent: Paint;
  /** The strip along the top of the picture that shows the thing from above (px). */
  lid: number;
  /** How much of the picture's rectangle is filled (0 to 1). */
  full: number;
  /** For each row from the top: where the thing begins and ends, and its mean colour; null for an empty row. */
  rows: ([number, number, Paint] | null)[];
}

const dist = (a: Paint, b: Paint) =>
  Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) +
  Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) +
  Math.abs((a & 255) - (b & 255));
/** The pack draws every outline in one of these two. */
const outline = (c: Paint) => dist(c, 0x3a3a50) < 34 || dist(c, 0x46465e) < 34;

/** Read the colours and the outline from a picture's pixels (w x h, four bytes each). */
export function tonesOf(px: Uint8ClampedArray, w: number, h: number): Tones | null {
  const at = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return px[i + 3]! < 200 ? -1 : (px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!;
  };
  const rows: Tones['rows'] = [];
  let filled = 0;
  let lid = 0;
  for (let y = 0; y < h; y++) {
    let a = -1,
      b = -1,
      n = 0,
      dark = 0,
      r = 0,
      g = 0,
      l = 0,
      inked = 0;
    for (let x = 0; x < w; x++) {
      const c = at(x, y);
      if (c < 0) continue;
      if (a < 0) a = x;
      b = x;
      n++;
      if (outline(c)) dark++;
      else {
        r += c >> 16;
        g += (c >> 8) & 255;
        l += c & 255;
        inked++;
      }
    }
    filled += n;
    if (a < 0) rows.push(null);
    else {
      const k = inked || 1;
      rows.push([
        a,
        b + 1,
        inked ? (Math.round(r / k) << 16) | (Math.round(g / k) << 8) | Math.round(l / k) : 0x44445a,
      ]);
      // the first dark line right across, some way down: where the top ends and the front begins
      if (!lid && y > 3 && y < h * 0.5 && n > w * 0.6 && dark > n * 0.72) lid = y;
    }
  }
  if (!filled) return null;
  const common = (from: number, to: number, skip?: Paint) => {
    const bins = new Map<number, [number, number, number, number]>();
    for (let y = from; y < to; y++)
      for (let x = 0; x < w; x++) {
        const c = at(x, y);
        if (c < 0 || outline(c)) continue;
        const key = ((c >> 20) << 8) | (((c >> 12) & 15) << 4) | ((c >> 4) & 15);
        const bin = bins.get(key) ?? bins.set(key, [0, 0, 0, 0]).get(key)!;
        bin[0] += c >> 16;
        bin[1] += (c >> 8) & 255;
        bin[2] += c & 255;
        bin[3]++;
      }
    let best = -1,
      score = 0;
    for (const [r, g, b, n] of bins.values()) {
      const c = (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
      if (skip === undefined) {
        if (n > score) [best, score] = [c, n];
      } else {
        const strong = Math.max(r, g, b) / n - Math.min(r, g, b) / n;
        const s = n * (dist(c, skip) > 70 ? 1 : 0) * (0.3 + strong / 80);
        if (s > score) [best, score] = [c, s];
      }
    }
    return best;
  };
  const cut = lid || Math.round(h * 0.3);
  const first = common(cut, h);
  const front = first >= 0 ? first : 0x55576a;
  const top = common(0, cut);
  const accent = common(0, h, front);
  return {
    front,
    top: top >= 0 ? top : front,
    accent: accent >= 0 ? accent : front,
    lid,
    full: filled / (w * h),
    rows,
  };
}

/** Twice the size with smooth diagonals (the scale2x rule), so a small picture stays clean when seen from near. */
export function twice(px: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const from = new Uint32Array(px.buffer, px.byteOffset, w * h);
  const out = new Uint32Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = from[y * w + x]!;
      const up = y ? from[(y - 1) * w + x]! : p,
        down = y < h - 1 ? from[(y + 1) * w + x]! : p,
        left = x ? from[y * w + x - 1]! : p,
        right = x < w - 1 ? from[y * w + x + 1]! : p;
      const i = (y * 2 * w + x) * 2;
      const ok = up !== down && left !== right;
      out[i] = ok && left === up ? left : p;
      out[i + 1] = ok && up === right ? right : p;
      out[i + w * 2] = ok && left === down ? left : p;
      out[i + w * 2 + 1] = ok && down === right ? right : p;
    }
  return new Uint8ClampedArray(out.buffer);
}

const SIDE = 1024;
const GAP = 3;
const known = new Map<string, Tones | null>();

const plain = (w: number, h: number) => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  return g && { cv, g };
};

/** The pictures of one house. Asking for one paints it on the sheet. */
export class Pictures {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private x = GAP;
  private y = GAP;
  private row = 0;
  private placed = new Map<string, SheetRect | null>();
  /** Pictures that had not loaded yet. */
  private late: (() => boolean)[] = [];
  /** Until when to wait for all of them before the house is built again with those that came. */
  private until = 0;

  private constructor(
    private atlas: HTMLImageElement,
    made: NonNullable<ReturnType<typeof plain>>,
  ) {
    this.canvas = made.cv;
    this.g = made.g;
  }
  /** Null where a page cannot paint (tests) or before the furniture pictures have loaded. */
  static from(atlas: HTMLImageElement | null): Pictures | null {
    if (!atlas || typeof document === 'undefined') return null;
    const made = plain(SIDE, SIDE);
    return made && new Pictures(atlas, made);
  }

  private pixels(d: DecorItem, turn: number, flip: boolean, w: number, h: number): ImageData | null {
    if (!decorLoaded(d, turn, w, h)) {
      this.late.push(() => decorLoaded(d, turn, w, h));
      return null;
    }
    const made = plain(w, h);
    if (!made) return null;
    made.g.imageSmoothingEnabled = false;
    drawDecor(made.g, this.atlas, d, 0, h, turn, flip, d.stretch ? w : undefined, d.stretch ? h : undefined);
    return made.g.getImageData(0, 0, w, h);
  }

  /** Has a picture come that was missing when the house was built? Then it is worth building again. */
  arrived(now: number): boolean {
    if (!this.late.length) return false;
    this.until ||= now + 1500;
    return now < this.until ? this.late.every((ok) => ok()) : this.late.some((ok) => ok());
  }

  tones(d: DecorItem, turn = 0): Tones | null {
    const key = `${d.id}|${turn}|${d.stage ?? ''}`;
    const hit = known.get(key);
    if (hit !== undefined) return hit;
    const { w, h } = decorPic(d, turn);
    const px = this.pixels(d, turn, false, w, h);
    if (!px) return null;
    const tones = tonesOf(px.data, w, h);
    known.set(key, tones);
    return tones;
  }

  private place(key: string, w: number, h: number, draw: (x: number, y: number) => void): SheetRect | null {
    if (this.x + w + GAP > SIDE) {
      this.x = GAP;
      this.y += this.row + GAP;
      this.row = 0;
    }
    if (this.y + h + GAP > SIDE) {
      this.placed.set(key, null);
      return null;
    }
    draw(this.x, this.y);
    const r = { u: (this.x + 0.5) / SIDE, v: (this.y + 0.5) / SIDE, w: (w - 1) / SIDE, h: (h - 1) / SIDE };
    this.x += w + GAP;
    this.row = Math.max(this.row, h);
    this.placed.set(key, r);
    return r;
  }

  /**
   * A piece's picture on the sheet, cut to a part of it: [left, top, width, height] in its own px (default: all of it).
   * Null when the sheet is full or the picture has not loaded.
   */
  sprite(d: DecorItem, turn = 0, flip = false, w?: number, h?: number, cut?: readonly number[]): SheetRect | null {
    const size = decorSize(d, turn, w, h);
    const [cx, cy, cw, ch] = (cut ?? [0, 0, size.w, size.h]).map(Math.round) as [number, number, number, number];
    const key = [d.id, d.stage, turn, flip, size.w, size.h, cx, cy, cw, ch].join('|');
    const hit = this.placed.get(key);
    if (hit !== undefined) return hit;
    if (cw < 1 || ch < 1) return null;
    const px = this.pixels(d, turn, flip, size.w, size.h);
    if (!px) return null;
    const part = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) {
      const from = ((cy + y) * size.w + cx) * 4;
      part.set(px.data.subarray(from, from + cw * 4), y * cw * 4);
    }
    return this.place(key, cw * 2, ch * 2, (x, y) =>
      this.g.putImageData(new ImageData(twice(part, cw, ch), cw * 2, ch * 2), x, y),
    );
  }

  /** A computer or television screen that is on: a few made-up pictures, none of them real windows. */
  screen(i: number): SheetRect | undefined {
    const n = ((i % SCREENS.length) + SCREENS.length) % SCREENS.length;
    const key = `screen${n}`;
    const hit = this.placed.get(key);
    if (hit !== undefined) return hit ?? undefined;
    return (
      this.place(key, 96, 60, (x, y) => {
        const { g } = this;
        g.save();
        g.beginPath();
        g.rect(x, y, 96, 60);
        g.clip();
        g.translate(x, y);
        SCREENS[n]!(g);
        g.restore();
      }) ?? undefined
    );
  }
}

const bars = (g: CanvasRenderingContext2D, colors: string[], x: number, y: number, step: number, seed: number) => {
  colors.forEach((c, i) => {
    g.fillStyle = c;
    const indent = ((i * 7 + seed) % 4) * 5;
    g.fillRect(x + indent, y + i * step, 14 + ((i * 23 + seed * 11) % 30), step * 0.42);
  });
};
const SCREENS: ((g: CanvasRenderingContext2D) => void)[] = [
  // an editor with lines of code
  (g) => {
    g.fillStyle = '#1d2433';
    g.fillRect(0, 0, 96, 60);
    g.fillStyle = '#161b27';
    g.fillRect(0, 0, 20, 60);
    g.fillStyle = '#2b3650';
    g.fillRect(20, 0, 76, 5);
    bars(
      g,
      ['#7fd1ff', '#ffb86c', '#c3e88d', '#c792ea', '#7fd1ff', '#f78c6c', '#c3e88d', '#7fd1ff', '#ffcb6b'],
      25,
      9,
      5.4,
      3,
    );
    bars(g, ['#46536e', '#46536e', '#5d6f94', '#46536e', '#46536e'], 3, 9, 6, 0);
  },
  // a landscape, like a film
  (g) => {
    const sky = g.createLinearGradient(0, 0, 0, 42);
    sky.addColorStop(0, '#3f78c4');
    sky.addColorStop(1, '#ffd9a0');
    g.fillStyle = sky;
    g.fillRect(0, 0, 96, 60);
    g.fillStyle = '#fff3c4';
    g.beginPath();
    g.arc(70, 26, 6, 0, 7);
    g.fill();
    for (const [c, base, high] of [
      ['#5d7fa6', 40, 16],
      ['#3d6a5d', 46, 11],
      ['#27493f', 52, 7],
    ] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, 60);
      for (let x = 0; x <= 96; x += 6) g.lineTo(x, base - high * (0.5 + 0.5 * Math.sin(x * 0.09 + base)));
      g.lineTo(96, 60);
      g.fill();
    }
  },
  // a dashboard
  (g) => {
    g.fillStyle = '#f2f5fa';
    g.fillRect(0, 0, 96, 60);
    g.fillStyle = '#4a63d8';
    g.fillRect(0, 0, 96, 7);
    [14, 22, 17, 28, 24, 33].forEach((h, i) => {
      g.fillStyle = i % 2 ? '#7fb8f0' : '#4a8fe0';
      g.fillRect(7 + i * 8, 52 - h, 5.5, h);
    });
    g.fillStyle = '#ffb24d';
    g.beginPath();
    g.arc(75, 25, 11, 0, 7);
    g.fill();
    g.fillStyle = '#4fc28f';
    g.beginPath();
    g.moveTo(75, 25);
    g.arc(75, 25, 11, -1.2, 1.4);
    g.fill();
    bars(g, ['#c4cddd', '#c4cddd', '#c4cddd'], 60, 42, 5, 1);
  },
  // a document
  (g) => {
    g.fillStyle = '#c9d3e2';
    g.fillRect(0, 0, 96, 60);
    g.fillStyle = '#ffffff';
    g.fillRect(16, 5, 64, 60);
    g.fillStyle = '#2e4a86';
    g.fillRect(22, 11, 34, 4);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = '#a5aebd';
      g.fillRect(22, 20 + i * 4.6, 52 - ((i * 13) % 17), 1.7);
    }
  },
  // a call with four faces
  (g) => {
    g.fillStyle = '#20242e';
    g.fillRect(0, 0, 96, 60);
    ['#8fb7d9', '#e6b98d', '#a9d3a4', '#d8a5bf'].forEach((c, i) => {
      const x = 4 + (i % 2) * 45,
        y = 3 + (i >> 1) * 26;
      g.fillStyle = c;
      g.fillRect(x, y, 43, 24);
      g.fillStyle = '#4d3b35';
      g.beginPath();
      g.arc(x + 21, y + 10, 6.2, 0, 7);
      g.fill();
      g.fillStyle = '#f2c9a5';
      g.beginPath();
      g.arc(x + 21, y + 12, 5, 0, 7);
      g.fill();
      g.fillStyle = ['#4a63d8', '#d8574a', '#33836d', '#7a57b5'][i]!;
      g.fillRect(x + 12, y + 18, 18, 6);
    });
    g.fillStyle = '#e5534b';
    g.fillRect(43, 55, 10, 4);
  },
  // a drawing board with shapes
  (g) => {
    g.fillStyle = '#e9ebf1';
    g.fillRect(0, 0, 96, 60);
    g.fillStyle = '#ffffff';
    g.fillRect(13, 6, 66, 54);
    g.fillStyle = '#ff8f6b';
    g.fillRect(19, 13, 24, 17);
    g.fillStyle = '#5b7cf0';
    g.beginPath();
    g.arc(61, 22, 9, 0, 7);
    g.fill();
    g.fillStyle = '#ffd45e';
    g.fillRect(19, 36, 38, 13);
    g.fillStyle = '#3b4358';
    g.fillRect(0, 0, 9, 60);
    g.fillRect(84, 0, 12, 60);
  },
];

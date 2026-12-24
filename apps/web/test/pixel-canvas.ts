import { vi } from 'vitest';

/**
 * happy-dom has no canvas, and test/setup.ts gives every canvas a 2D context that draws nothing. This one keeps real
 * pixels instead, so drawing code can be checked: fillRect / clearRect / getImageData / putImageData work on an RGBA
 * buffer the size of the canvas, drawImage copies the pixels of another such canvas, and translate / scale move what is
 * drawn. Every call is also remembered, with the transform at that moment (images have no pixels here: their drawImage
 * calls are only remembered). Colours are written as they are given (no blending).
 */
export interface Call {
  op: string;
  args: unknown[];
  fill: string;
  /** translate x, translate y, scale x, scale y */
  at: [number, number, number, number];
}

const contexts = new WeakMap<HTMLCanvasElement, PixelContext>();

function rgba(c: string): [number, number, number, number] {
  let m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) {
    const [r, g, b] = [...m[1]!].map((h) => Number.parseInt(h + h, 16));
    return [r!, g!, b!, 255];
  }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
  if (m) {
    const n = Number.parseInt(m[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, m[2] ? Number.parseInt(m[2], 16) : 255];
  }
  const f = /^rgba?\(([^)]*)\)$/.exec(c);
  if (f) {
    const [r = 0, g = 0, b = 0, a = 1] = f[1]!.split(',').map((x) => Number.parseFloat(x));
    return [r, g, b, Math.round(a * 255)];
  }
  return [0, 0, 0, 255];
}

export class PixelContext {
  calls: Call[] = [];
  fillStyle = '#000000';
  strokeStyle = '#000000';
  imageSmoothingEnabled = true;
  globalCompositeOperation = 'source-over';
  globalAlpha = 1;
  private t: [number, number, number, number] = [0, 0, 1, 1];
  private saved: [number, number, number, number][] = [];
  private buf = new Uint8ClampedArray(0);
  private w = -1;
  private h = -1;
  constructor(readonly canvas: HTMLCanvasElement) {}

  /** The pixels, made again (empty) when the canvas size changed, like a real canvas. */
  private data() {
    if (this.w !== this.canvas.width || this.h !== this.canvas.height) {
      this.w = this.canvas.width;
      this.h = this.canvas.height;
      this.buf = new Uint8ClampedArray(this.w * this.h * 4);
    }
    return this.buf;
  }
  private log(op: string, args: unknown[]) {
    this.calls.push({ op, args, fill: this.fillStyle, at: [...this.t] });
  }
  private box(x: number, y: number, w: number, h: number) {
    const [tx, ty, sx, sy] = this.t;
    const xs = [tx + x * sx, tx + (x + w) * sx].sort((a, b) => a - b);
    const ys = [ty + y * sy, ty + (y + h) * sy].sort((a, b) => a - b);
    return {
      x0: Math.max(0, Math.round(xs[0]!)),
      x1: Math.min(this.canvas.width, Math.round(xs[1]!)),
      y0: Math.max(0, Math.round(ys[0]!)),
      y1: Math.min(this.canvas.height, Math.round(ys[1]!)),
    };
  }
  private paint(x: number, y: number, w: number, h: number, c: [number, number, number, number]) {
    const d = this.data();
    const b = this.box(x, y, w, h);
    for (let py = b.y0; py < b.y1; py++) for (let px = b.x0; px < b.x1; px++) d.set(c, (py * this.w + px) * 4);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.log('fillRect', [x, y, w, h]);
    this.paint(x, y, w, h, rgba(this.fillStyle));
  }
  clearRect(x: number, y: number, w: number, h: number) {
    this.log('clearRect', [x, y, w, h]);
    this.paint(x, y, w, h, [0, 0, 0, 0]);
  }
  getImageData(x: number, y: number, w: number, h: number) {
    const d = this.data();
    const out = new Uint8ClampedArray(w * h * 4);
    for (let py = 0; py < h; py++)
      for (let px = 0; px < w; px++) {
        const sx = x + px;
        const sy = y + py;
        if (sx < 0 || sy < 0 || sx >= this.w || sy >= this.h) continue;
        out.set(d.subarray((sy * this.w + sx) * 4, (sy * this.w + sx) * 4 + 4), (py * w + px) * 4);
      }
    return { data: out, width: w, height: h };
  }
  putImageData(img: { data: Uint8ClampedArray; width: number; height: number }, x: number, y: number) {
    this.log('putImageData', [x, y]);
    const d = this.data();
    for (let py = 0; py < img.height; py++)
      for (let px = 0; px < img.width; px++) {
        const dx = x + px;
        const dy = y + py;
        if (dx < 0 || dy < 0 || dx >= this.w || dy >= this.h) continue;
        d.set(img.data.subarray((py * img.width + px) * 4, (py * img.width + px) * 4 + 4), (dy * this.w + dx) * 4);
      }
  }
  drawImage(src: CanvasImageSource, ...n: number[]) {
    this.log('drawImage', [src, ...n]);
    const from = src instanceof HTMLCanvasElement ? contexts.get(src) : undefined;
    if (!from) return;
    const sw = (src as HTMLCanvasElement).width;
    const sh = (src as HTMLCanvasElement).height;
    // (dx, dy), (dx, dy, dw, dh) or (sx, sy, sw, sh, dx, dy, dw, dh); copied 1:1 (pixel art is never scaled here)
    const [sx, sy, w, h, dx, dy] = n.length === 8 ? n : [0, 0, sw, sh, n[0]!, n[1]!];
    const img = from.getImageData(sx!, sy!, w!, h!);
    const [tx, ty, kx, ky] = this.t;
    const d = this.data();
    for (let py = 0; py < h!; py++)
      for (let px = 0; px < w!; px++) {
        const i = (py * w! + px) * 4;
        if (!img.data[i + 3]) continue;
        // the pixel's own box under the transform (a mirrored pixel lands one to the left of its edge)
        const x = tx + (dx! + px + (kx < 0 ? 1 : 0)) * kx;
        const y = ty + (dy! + py + (ky < 0 ? 1 : 0)) * ky;
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
        d.set(img.data.subarray(i, i + 4), (Math.round(y) * this.w + Math.round(x)) * 4);
      }
  }
  translate(x: number, y: number) {
    this.log('translate', [x, y]);
    this.t = [this.t[0] + x * this.t[2], this.t[1] + y * this.t[3], this.t[2], this.t[3]];
  }
  scale(x: number, y: number) {
    this.log('scale', [x, y]);
    this.t = [this.t[0], this.t[1], this.t[2] * x, this.t[3] * y];
  }
  save() {
    this.log('save', []);
    this.saved.push([...this.t]);
  }
  restore() {
    this.log('restore', []);
    this.t = this.saved.pop() ?? [0, 0, 1, 1];
  }
  setTransform() {
    this.t = [0, 0, 1, 1];
  }
  /** Path drawing is only remembered. */
  beginPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  arc() {}
  rect() {}
  clip() {}
  fill() {}
  stroke() {}
  measureText() {
    return { width: 0 };
  }
  fillText(...a: unknown[]) {
    this.log('fillText', a);
  }
  createImageData(w: number, h: number) {
    return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
  }
  /** The colour at (x, y) as #rrggbb, or null where nothing was drawn. */
  pixel(x: number, y: number): string | null {
    const d = this.data();
    const i = (y * this.w + x) * 4;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !d[i + 3]) return null;
    return `#${[d[i]!, d[i + 1]!, d[i + 2]!].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  /** How many pixels hold something. */
  painted(): number {
    const d = this.data();
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  }
}

/** The pixel context of a canvas (made on first use). */
export const ctxOf = (cv: HTMLCanvasElement): PixelContext => {
  let c = contexts.get(cv);
  if (!c) {
    c = new PixelContext(cv);
    contexts.set(cv, c);
  }
  return c;
};

/** Give canvases pixel contexts until `vi.restoreAllMocks()`. */
export function usePixelCanvas() {
  return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return ctxOf(this) as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
}

/** A pixel writer that keeps what was drawn as "x,y" → colour (for code that draws through a `Put`). */
export function dots() {
  const at = new Map<string, string>();
  const put = (x: number, y: number, c: string) => {
    at.set(`${x},${y}`, c);
  };
  /** The drawing as rows of characters: `key` names each colour, '.' is empty. */
  const grid = (x0: number, y0: number, w: number, h: number, key: Record<string, string>) =>
    Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => {
        const c = at.get(`${x0 + x},${y0 + y}`);
        return c === undefined ? '.' : (key[c] ?? '?');
      }).join(''),
    );
  return { at, put, grid };
}

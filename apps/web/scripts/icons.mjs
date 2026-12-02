// Pixel-art app icons rendered to PNG with no dependencies (zlib + a tiny PNG encoder).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

/** Decode an 8-bit RGBA or 8-bit palette, non-interlaced PNG (all the pack's images are one of these). */
export function decodePng(buf) {
  let p = 8;
  let w = 0;
  let h = 0;
  let bpp = 4;
  let plte = null;
  let trns = null;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8 || (data[9] !== 6 && data[9] !== 3) || data[12] !== 0)
        throw new Error('expected 8-bit RGBA or palette, not interlaced');
      bpp = data[9] === 6 ? 4 : 1;
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      let v = row[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 255;
    }
  }
  if (bpp === 4) return { w, h, px: out };
  const px = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const k = out[i];
    px[i * 4] = plte[k * 3];
    px[i * 4 + 1] = plte[k * 3 + 1];
    px[i * 4 + 2] = plte[k * 3 + 2];
    px[i * 4 + 3] = trns && k < trns.length ? trns[k] : 255;
  }
  return { w, h, px };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
export function encodePng(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- The app icon: a LimeZu "Modern Interiors" vignette, a wooden door with a name plate (concept ค of icon-pilot.html).
// Composed from the repo's own atlases (public/decor, public/rooms), so the PNGs it writes carry LimeZu pixels: see docs/ASSET_LICENSES.md.
const here = path.dirname(fileURLToPath(import.meta.url));
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(here, f), 'utf8'));
const ITEMS = new Map(readJson('../src/art/decor.json').items.map((i) => [i.id, i]));
const ROOMS = readJson('../src/art/rooms.json');
const atlas = (f) => decodePng(fs.readFileSync(path.join(here, f)));
const OL = [0x3a, 0x3a, 0x50, 255];
const CREAM = [0xf3, 0xef, 0xe3, 255];

/** RGBA raster at native pixel size; (ox, oy) shifts the scene inside a larger canvas (maskable padding) */
class Raster {
  constructor(n, ox = 0, oy = 0) {
    this.n = n;
    this.ox = ox;
    this.oy = oy;
    this.px = Buffer.alloc(n * n * 4);
  }
  set(x, y, c) {
    if (x >= 0 && y >= 0 && x < this.n && y < this.n) this.px.set(c, (y * this.n + x) * 4);
  }
  /** rect in scene coordinates */
  R(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(this.ox + x + i, this.oy + y + j, c);
  }
  fill(c) {
    for (let i = 0; i < this.n * this.n; i++) this.px.set(c, i * 4);
  }
  /** copy src rect to absolute (dx, dy), alpha-over; the source pixel row can be repeated vertically with `rep` */
  blit(img, sx, sy, sw, sh, dx, dy, rep = 1) {
    for (let j = 0; j < sh * rep; j++)
      for (let i = 0; i < sw; i++) {
        const k = ((sy + Math.floor(j / rep)) * img.w + sx + i) * 4;
        if (img.px[k + 3] > 0) this.set(dx + i, dy + j, img.px.subarray(k, k + 4));
      }
  }
  floor(A, id) {
    const f = ROOMS.floors.find((r) => r.id === id);
    for (let y = 0; y < this.n; y += 32)
      for (let x = 0; x < this.n; x += 48)
        this.blit(A.rooms, f.x, f.y, Math.min(48, this.n - x), Math.min(32, this.n - y), x, y);
  }
  /** wall strip from the canvas top down to oy + h: cap, repeated body row, baseboard */
  wall(A, h, id = 'cream') {
    const w = ROOMS.walls.find((r) => r.id === id);
    const bottom = this.oy + h;
    for (let x = 0; x < this.n; x += 46) {
      const tw = Math.min(46, this.n - x);
      this.blit(A.rooms, w.x + 1, w.y, tw, 6, x, 0);
      for (let y = 6; y < bottom - 6; y++) this.blit(A.rooms, w.x + 1, w.y + 8, tw, 1, x, y);
      this.blit(A.rooms, w.x + 1, w.y + 26, tw, 6, x, bottom - 6);
    }
  }
  sp(A, id, x, y) {
    const it = ITEMS.get(id);
    this.blit(A.decor, it.x, it.y, it.w, it.h, this.ox + x, this.oy + y);
  }
  plate(x, y, w) {
    this.R(x, y, w, 6, OL);
    this.R(x + 1, y + 1, w - 2, 4, CREAM);
    this.R(x + 2, y + 2, w - 4, 1, hex('#8B6B4A'));
    this.R(x + 3, y + 4, Math.max(2, w - 7), 1, hex('#B59A78'));
    this.R(x + 2, y - 2, 1, 2, OL);
    this.R(x + w - 3, y - 2, 1, 2, OL);
  }
  /** stepped corner cut: row r loses cuts[r] pixels each side */
  round(cuts) {
    cuts.forEach((w, r) => {
      for (const y of [r, this.n - 1 - r])
        for (let i = 0; i < w; i++) {
          this.px.fill(0, (y * this.n + i) * 4, (y * this.n + i) * 4 + 4);
          this.px.fill(0, (y * this.n + this.n - 1 - i) * 4, (y * this.n + this.n - 1 - i) * 4 + 4);
        }
    });
    return this;
  }
}
function hex(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
}

/** door scene on the 48 grid (also drawn into the 64 grid for maskable, shifted by 8) */
function door48(A, r) {
  r.floor(A, 'wood-gold');
  r.wall(A, 38);
  r.sp(A, 'plant-office-small', 0, 14);
  r.sp(A, 'door-wood', 13, 5);
  r.plate(18, 12, 12);
  r.sp(A, 'doormat-brown', 17, 38);
  r.sp(A, 'flower-pot', 36, 28);
}
/** hand-composed 32 and 16 versions for the small favicons */
function door32(A, r) {
  r.floor(A, 'wood-gold');
  r.wall(A, 26);
  r.sp(A, 'door-wood', 4, 0);
  r.plate(8, 7, 10);
  r.sp(A, 'flower-pot', 19, 17);
}
function door16(r) {
  r.fill(hex('#AF8E49'));
  r.R(0, 0, 16, 14, CREAM);
  r.R(0, 0, 16, 1, hex('#F8F8F8'));
  r.R(0, 13, 16, 1, hex('#C4BEB6'));
  r.R(0, 14, 16, 2, OL);
  r.R(3, 0, 10, 14, OL);
  r.R(4, 1, 8, 13, hex('#A9743F'));
  r.R(10, 1, 2, 13, hex('#7E5230'));
  r.R(5, 3, 5, 3, OL);
  r.R(6, 4, 3, 1, CREAM);
  r.R(9, 9, 1, 1, hex('#F0D890'));
  r.R(4, 14, 8, 2, hex('#8B5A33'));
}

/** nearest-neighbour integer upscale, optionally centred on a transparent square of `into` px */
function up(r, k, into = r.n * k) {
  const out = Buffer.alloc(into * into * 4);
  const off = (into - r.n * k) / 2;
  for (let y = 0; y < r.n * k; y++)
    for (let x = 0; x < r.n * k; x++)
      r.px.copy(
        out,
        ((y + off) * into + x + off) * 4,
        (Math.floor(y / k) * r.n + Math.floor(x / k)) * 4,
        (Math.floor(y / k) * r.n + Math.floor(x / k)) * 4 + 4,
      );
  return encodePng(into, into, out);
}

export function makeIcons(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const A = { decor: atlas('../public/decor/limezu-16.png'), rooms: atlas('../public/rooms/limezu-rooms-16.png') };
  const scene = (n, off, f) => {
    const r = new Raster(n, off, off);
    f(A, r);
    return r;
  };
  const r16 = new Raster(16);
  door16(r16);
  const files = {
    'favicon-16.png': up(r16.round([1]), 1),
    'favicon-32.png': up(scene(32, 0, door32).round([2, 1]), 1),
    'favicon-48.png': up(scene(48, 0, door48).round([3, 1, 1]), 1),
    'icon-192.png': up(scene(48, 0, door48).round([3, 1, 1]), 4),
    'icon-512.png': up(scene(48, 0, door48).round([3, 1, 1]), 10, 512),
    'maskable-512.png': up(scene(64, 8, door48), 8),
    'apple-touch-icon.png': up(scene(60, 6, door48), 3),
  };
  for (const [name, buf] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), buf);
  return Object.keys(files);
}

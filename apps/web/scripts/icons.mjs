// Pixel-art app icons rendered to PNG with no dependencies (zlib + a tiny PNG encoder).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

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

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const G = 32;

/** The icon on a 32×32 pixel grid: two fanned cards (9♥, K♠) and a chip on the indigo house colour. */
function art() {
  const px = Array.from({ length: G * G }, (_, i) => {
    const y = Math.floor(i / G);
    const t = y / (G - 1);
    return [
      Math.round(0x5b + (0x3a - 0x5b) * t),
      Math.round(0x60 + (0x3f - 0x60) * t),
      Math.round(0xf0 + (0xc8 - 0xf0) * t),
      255,
    ];
  });
  const R = (x, y, w, h, c) => {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < G && j < G) px[j * G + i] = hex(c);
  };
  const bmp = (x, y, rows, c) => {
    rows.forEach((r, j) => {
      [...r].forEach((ch, i) => {
        if (ch === 'X') R(x + i, y + j, 1, 1, c);
      });
    });
  };
  const card = (x, y) => {
    R(x, y, 12, 17, '#1B1E2E');
    R(x + 1, y + 1, 10, 15, '#FFFFFF');
    R(x + 1, y + 15, 10, 1, '#E3E1F0');
  };
  R(9, 9, 12, 17, '#2B2F7A'); // shadow
  card(7, 7);
  bmp(9, 9, ['XXX', 'X.X', 'XXX', '..X', 'XXX'], '#D42A2A');
  bmp(10, 15, ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], '#D42A2A');
  R(15, 10, 12, 17, '#2B2F7A');
  card(13, 9);
  bmp(15, 11, ['X.X', 'XX.', 'X..', 'XX.', 'X.X'], '#1B1E2E');
  bmp(16, 16, ['...X...', '..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', '...X...', '..XXX..'], '#1B1E2E');
  bmp(
    20,
    20,
    ['..XXXX..', '.XyyyyX.', 'XyhyyyyX', 'XyyXXyyX', 'XyyXXyyX', 'XyyyyyyX', '.XyyyyX.', '..XXXX..'].map((r) =>
      r.replace(/[yh]/g, 'X'),
    ),
    '#5A3A12',
  );
  bmp(
    20,
    20,
    ['........', '..yyyy..', '.yhyyyy.', '.yy..yy.', '.yy..yy.', '.yyyyyy.', '..yyyy..', '........'].map((r) =>
      r.replace(/[yh]/g, 'X'),
    ),
    '#F2B92E',
  );
  R(22, 22, 1, 1, '#FFE08A');
  return px;
}

/** Nearest-neighbour scale of the 32×32 art; `round` cuts transparent corners for "any" icons. */
function render(size, round) {
  const px = art();
  const out = Buffer.alloc(size * size * 4);
  const r = size * 0.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = px[Math.floor((y / size) * G) * G + Math.floor((x / size) * G)];
      let a = p[3];
      if (round) {
        const cx = Math.min(Math.max(x, r), size - 1 - r);
        const cy = Math.min(Math.max(y, r), size - 1 - r);
        if (Math.hypot(x - cx, y - cy) > r) a = 0;
      }
      out.set([p[0], p[1], p[2], a], (y * size + x) * 4);
    }
  }
  return encodePng(size, size, out);
}

export function makeIcons(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const files = {
    'icon-192.png': render(192, true),
    'icon-512.png': render(512, true),
    'maskable-512.png': render(512, false),
    'apple-touch-icon.png': render(180, false),
    'favicon-48.png': render(48, true),
  };
  for (const [name, buf] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), buf);
  return Object.keys(files);
}

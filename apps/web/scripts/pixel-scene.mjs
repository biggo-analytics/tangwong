// Tiny build-time canvases for the welcome page. Keep the original pixel grid and reuse the PWA icon codec.
import fs from 'node:fs';
import { decodePng, encodePng } from './icons.mjs';

const chars = JSON.parse(fs.readFileSync(new URL('../src/art/chars.json', import.meta.url)));
const images = new Map();
function image(file) {
  if (!images.has(file)) images.set(file, decodePng(fs.readFileSync(new URL(file, import.meta.url))));
  return images.get(file);
}

export function scene(width, height) {
  const pixels = Buffer.alloc(width * height * 4);
  function rect(x, y, w, h, color) {
    const rgba = typeof color === 'string' ? Buffer.from(color.slice(1).padEnd(8, 'ff'), 'hex') : color;
    const left = Math.max(0, x);
    const right = Math.min(width, x + w);
    if (left >= right) return;
    for (let j = Math.max(0, y); j < Math.min(height, y + h); j++) {
      pixels.fill(rgba, 4 * (j * width + left), 4 * (j * width + right));
    }
  }
  function oval(cx, cy, rx, ry, color) {
    for (let y = -ry; y <= ry; y++) {
      const dx = Math.round(rx * Math.sqrt(1 - (y / (ry + 0.3)) ** 2));
      rect(cx - dx, cy + y, dx * 2 + 1, 1, color);
    }
  }
  function blit(img, sx, sy, sw, sh, x, y, scale = 1) {
    for (let row = 0; row < sh; row++) {
      for (let col = 0; col < sw; col++) {
        const i = ((sy + row) * img.w + sx + col) * 4;
        if (img.px[i + 3]) rect(x + col * scale, y + row * scale, scale, scale, img.px.subarray(i, i + 4));
      }
    }
  }
  function sprite(file, x, y, scale = 1) {
    const img = image(`../src/art/${file}`);
    blit(img, 0, 0, img.w, img.h, x, y, scale);
  }
  function person([body, eyes, outfit, hair, acc = -1], col, x, y, scale = 1) {
    const look = { body, eyes, outfit, hair, acc };
    for (const [part, n] of Object.entries(look)) {
      if (n < 0) continue;
      const img = image(`../public/chars/${part}/${chars[part][n].id}.png`);
      blit(img, col * 16, 0, 16, 32, x, y, scale);
    }
  }
  function twilight() {
    for (let i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) continue;
      pixels[i] *= 0.46;
      pixels[i + 1] *= 0.64;
      pixels[i + 2] = pixels[i + 2] * 0.65 + 62;
    }
  }
  return { rect, oval, blit, sprite, person, twilight, png: () => encodePng(width, height, pixels) };
}

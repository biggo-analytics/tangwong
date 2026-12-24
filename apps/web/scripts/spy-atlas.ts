import type { Plugin } from 'vite';
import { DRAWN_IDS, drawnPixels } from '../src/art/spy-drawn.ts';
// @ts-expect-error plain ESM helper without types
import { encodePng } from './icons.mjs';

/** Pack hand-drawn props in rows, tallest first. Characters and outfits are still composed at runtime. */
export function buildSpyAtlas() {
  const width = 256;
  const props = DRAWN_IDS.map((id) => ({ id, ...drawnPixels(id) })).sort((a, b) => b.height - a.height);
  const pieces: Record<string, [number, number, number, number]> = {};
  let x = 0;
  let y = 0;
  let height = 0;
  for (const { id, width: w, height: h } of props) {
    if (w > width) throw new Error(`Oversized Spy piece: ${id}`);
    if (x + w > width) {
      x = 0;
      y = height;
    }
    pieces[id] = [x, y, w, h];
    height = Math.max(height, y + h);
    x += w;
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (const { id, data } of props) {
    const [left, top, w, h] = pieces[id]!;
    for (let row = 0; row < h; row++) {
      rgba.set(data.subarray(row * w * 4, (row + 1) * w * 4), ((top + row) * width + left) * 4);
    }
  }
  return { pieces, png: encodePng(width, height, rgba) as Buffer };
}

export function spyAtlas(): Plugin {
  const name = 'virtual:spy-pieces';
  const resolved = `\0${name}`;
  let build = false;
  return {
    name: 'tangwong-spy-atlas',
    configResolved(config) {
      build = config.command === 'build';
    },
    resolveId(source) {
      if (source === name) return resolved;
    },
    load(id) {
      if (id !== resolved) return;
      const { pieces, png } = buildSpyAtlas();
      const url = build
        ? `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: 'asset', name: 'spy-pieces.png', source: png })}`
        : JSON.stringify(`data:image/png;base64,${png.toString('base64')}`);
      return `export const pieces = ${JSON.stringify(pieces)}; export const url = ${url};`;
    },
  };
}

/// <reference types="vitest/config" />
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error plain ESM helper without types
import { makeIcons } from './scripts/icons.mjs';

/** PWA: pixel icons, a versioned service worker that precaches the built shell. */
function pwa(): Plugin {
  let outDir = 'dist';
  return {
    name: 'tangwong-pwa',
    apply: 'build',
    configResolved(c) {
      outDir = path.resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      makeIcons(path.join(outDir, 'icons'));
      const assets = fs
        .readdirSync(path.join(outDir, 'assets'))
        .filter((f) => /\.(js|css)$/.test(f))
        .map((f) => `/assets/${f}`);
      const shell = [
        '/',
        '/manifest.webmanifest',
        '/offline.html',
        '/icons/icon-192.png',
        '/icons/icon-512.png',
        ...assets,
      ];
      const version = `${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
      const sw = fs
        .readFileSync(path.resolve(outDir, '../public/sw.js'), 'utf8')
        .replace('__BUILD_VERSION__', version)
        .replace("'__SHELL__'", JSON.stringify(shell).slice(1, -1));
      fs.writeFileSync(path.join(outDir, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'es2022', sourcemap: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 400 },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
  },
  plugins: [pwa()],
  test: { environment: 'happy-dom', include: ['test/**/*.test.{ts,tsx}'], setupFiles: ['test/setup.ts'] },
});

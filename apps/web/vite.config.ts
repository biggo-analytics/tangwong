/// <reference types="vitest/config" />
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error plain ESM helper without types
import { makeIcons } from './scripts/icons.mjs';

/** The dev server has no build output: draw the same pixel icons into a temp folder and serve /icons from it. */
function devIcons(): Plugin {
  return {
    name: 'tangwong-dev-icons',
    apply: 'serve',
    configureServer(server) {
      const dir = path.join(os.tmpdir(), 'tangwong-dev-icons');
      makeIcons(dir);
      server.middlewares.use('/icons', (req, res, next) => {
        const name = path.basename((req.url ?? '').split('?')[0] ?? '');
        const file = path.join(dir, name);
        if (!name || !fs.existsSync(file)) return next();
        res.setHeader('Content-Type', 'image/png');
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

/**
 * Images that only the design pilot pages use (`*-pilot.html`; some are LimeZu sheets as bought, which may not be
 * handed out): the dev server serves them at /_pilot, and they never go into the build that is deployed.
 */
function devPilotFiles(): Plugin {
  return {
    name: 'tangwong-dev-pilot-files',
    apply: 'serve',
    configureServer(server) {
      const dir = path.join(server.config.root, 'pilot-assets');
      server.middlewares.use('/_pilot', (req, res, next) => {
        const file = path.join(dir, decodeURIComponent((req.url ?? '').split('?')[0] ?? ''));
        if (!file.startsWith(dir + path.sep) || !file.endsWith('.png') || !fs.existsSync(file)) return next();
        res.setHeader('Content-Type', 'image/png');
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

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
  plugins: [pwa(), devIcons(), devPilotFiles()],
  test: { environment: 'happy-dom', include: ['test/**/*.test.{ts,tsx}'], setupFiles: ['test/setup.ts'] },
});

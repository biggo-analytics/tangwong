/// <reference types="vitest/config" />
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error plain ESM helper without types
import { compactCatalogs } from './scripts/catalogs.mjs';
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

/**
 * The art from tangwong-art also puts copies of the pilot images in public/_pilot, and Vite copies all of public/ into
 * the build: that would deploy LimeZu sheets as bought, which may not be handed out (docs/ASSET_LICENSES.md). The dev
 * server serves them from pilot-assets/ instead (devPilotFiles), so the build drops the folder.
 * public/.assetsignore keeps it out of a deploy too, and scripts/pwa.test.mjs and scripts/smoke.mjs check both.
 */
function noPilotFilesInBuild(): Plugin {
  let outDir = 'dist';
  return {
    name: 'tangwong-no-pilot-files',
    apply: 'build',
    configResolved(c) {
      outDir = path.resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      fs.rmSync(path.join(outDir, '_pilot'), { recursive: true, force: true });
    },
  };
}

/** PWA: pixel icons, a versioned service worker that precaches the built shell. */
function pwa(): Plugin {
  let swPath: string;
  return {
    name: 'tangwong-pwa',
    apply: 'build',
    configResolved(c) {
      swPath = path.join(c.publicDir, 'sw.js');
    },
    // Only a successful build has an index. Running on close would hide the original error on a failed build.
    writeBundle({ dir: outDir }) {
      if (!outDir) return;
      makeIcons(path.join(outDir, 'icons'));
      // Precache only the entry and its static dependencies. The service worker caches lazy chunks on first use.
      const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
      const assets = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/g), (m) => m[1]!);
      const shell = [
        '/',
        '/manifest.webmanifest',
        '/offline.html',
        '/icons/icon-192.png',
        '/icons/icon-512.png',
        ...new Set(assets),
      ];
      const version = `${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
      const sw = fs
        .readFileSync(swPath, 'utf8')
        .replace('__BUILD_VERSION__', version)
        .replace("'__SHELL__'", JSON.stringify(shell).slice(1, -1));
      fs.writeFileSync(path.join(outDir, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0, chunkSizeWarningLimit: 400 },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
  },
  plugins: [compactCatalogs(), noPilotFilesInBuild(), pwa(), devIcons(), devPilotFiles()],
  test: {
    environment: 'happy-dom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      // The design pilot pages are dev tools that never ship; .d.ts files hold no code.
      exclude: ['**/*pilot*', '**/*.d.ts'],
      // Include all shipped UI and rendering code. Playwright results are reported separately.
      thresholds: {
        lines: 45,
        statements: 45,
        branches: 34,
        functions: 38,
        'src/lib/**': { lines: 96 },
        'src/modules/**': { lines: 80 },
      },
    },
  },
});

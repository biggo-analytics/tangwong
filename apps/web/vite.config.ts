/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, normalizePath, type Plugin } from 'vite';
// @ts-expect-error plain ESM helper without types
import { compactCatalogs } from './scripts/catalogs.mjs';
// @ts-expect-error plain ESM helper without types
import { guideData } from './scripts/guide.mjs';
// @ts-expect-error plain ESM helper without types
import { makeIcons } from './scripts/icons.mjs';
import { spyAtlas } from './scripts/spy-atlas.ts';
// @ts-expect-error plain ESM helper without types
import { writePages } from './scripts/updates-pages.mjs';
// @ts-expect-error plain ESM helper without types
import { makeWelcomeArt } from './scripts/welcome-art.mjs';

function drawArt(dir: string) {
  makeIcons(dir);
  makeWelcomeArt(dir);
}

/** The dev server has no build output: draw the same pixel icons into a temp folder and serve /icons from it. */
function devIcons(): Plugin {
  return {
    name: 'tangwong-dev-icons',
    apply: 'serve',
    configureServer(server) {
      const dir = path.join(os.tmpdir(), 'tangwong-dev-icons');
      drawArt(dir);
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
 * Vite copies all of public/ into the build. Two folders there hold LimeZu sheets as bought, which may not be handed out
 * (docs/ASSET_LICENSES.md), so the build drops them: _pilot, the copies of the pilot images that come with the art (the
 * dev server serves them from pilot-assets/ instead, devPilotFiles), and chars/farm, farmer sheets that no page ever
 * loaded. The art has left those out since 2026-12-31, but `pnpm art` deletes nothing, so an older checkout still has them.
 * public/.assetsignore keeps both out of a deploy too, and scripts/pwa.test.mjs and scripts/smoke.mjs check it.
 */
function noSheetsInBuild(): Plugin {
  let outDir = 'dist';
  return {
    name: 'tangwong-no-sheets',
    apply: 'build',
    configResolved(c) {
      outDir = path.resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      for (const dir of ['_pilot', 'chars/farm']) fs.rmSync(path.join(outDir, dir), { recursive: true, force: true });
    },
  };
}

/** The news in files of a few days each (docs/updates.md). A release writes them again once its entries have a date. */
function newsPages(): Plugin {
  return {
    name: 'tangwong-news-pages',
    apply: 'build',
    writeBundle({ dir }) {
      if (dir) writePages(dir, JSON.parse(fs.readFileSync(path.join(dir, 'updates.json'), 'utf8')));
    },
  };
}

/** Keep the entire Thai notice offline. Windows-874 uses one byte per Thai letter, and JSON escapes
 * preserve every other non-ASCII character, including future additions. Dev keeps the UTF-8 source. */
function privacyRows(): Plugin {
  return {
    name: 'tangwong-privacy-rows',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('/privacy-rows.json?url')) return;
      const file = id.split('?')[0]!;
      this.addWatchFile(file);
      const compact = JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8'))).replace(/[^\x20-\x7e]/g, (c) =>
        /[ก-ฺ฿-๛]/.test(c)
          ? String.fromCharCode(c.charCodeAt(0) - 0x0e00 + 0xa0)
          : `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
      );
      const ref = this.emitFile({ type: 'asset', name: 'privacy-rows.txt', source: Buffer.from(compact, 'latin1') });
      return `export default import.meta.ROLLUP_FILE_URL_${ref}`;
    },
  };
}

/** PWA: pixel icons, a versioned service worker that precaches the built shell. */
function pwa(): Plugin {
  let swPath: string;
  let decorAtlas: string;
  const version = Date.now();
  return {
    name: 'tangwong-pwa',
    apply: 'build',
    config: () => ({ define: { 'import.meta.env.TW_BUILD': String(version) } }),
    configResolved(c) {
      swPath = path.join(c.publicDir, 'sw.js');
      decorAtlas = JSON.parse(fs.readFileSync(path.join(c.root, 'src/art/decor.json'), 'utf8')).atlas;
    },
    // Only a successful build has an index. Running on close would hide the original error on a failed build.
    writeBundle({ dir: outDir }) {
      if (!outDir) return;
      drawArt(path.join(outDir, 'icons'));
      // Precache only the entry and its static dependencies. The service worker caches lazy chunks on first use.
      const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
      const assets = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/g), (m) => m[1]!);
      const shell = [
        '/',
        '/startup.js',
        '/manifest.webmanifest',
        '/offline',
        '/icons/icon-192.png',
        '/icons/icon-512.png',
        ...new Set(assets),
        // The public notice must still be readable offline, without parsing the table on every visit.
        ...fs
          .readdirSync(path.join(outDir, 'assets'))
          .filter((name) => /^privacy-rows-[\w-]+\.txt$/.test(name))
          .map((name) => `/assets/${name}`),
      ];
      // What opening a house fetches after the page, for startup.js to ask for early.
      const built = fs.readdirSync(path.join(outDir, 'assets'));
      const one = (name: RegExp) => {
        const [file, ...more] = built.filter((f) => name.test(f));
        if (!file || more.length) this.error(`Expected one file like ${name} in the build`);
        return `/assets/${file}`;
      };
      const house = one(/^House-[\w-]+\.js$/);
      const imports = Array.from(
        fs.readFileSync(path.join(outDir, house), 'utf8').matchAll(/(?:from|import)\s*"\.\/([\w-]+\.js)"/g),
        (m) => `/assets/${m[1]!}`,
      ).filter((f) => !assets.includes(f));
      const startup = path.join(outDir, 'startup.js');
      const files = [
        assets.find((f) => f.endsWith('.js')),
        [
          [one(/^decor-[\w-]+\.json$/), 'fetch'],
          [one(/^House-[\w-]+\.css$/), 'style'],
          ...[...new Set(imports)].map((f) => [f, 'script']),
          [house, 'script'],
        ],
        decorAtlas,
      ];
      fs.writeFileSync(startup, fs.readFileSync(startup, 'utf8').replace("['__HOUSE_FILES__']", JSON.stringify(files)));
      // One release ID for the page, its uncached update check and the service worker.
      fs.writeFileSync(path.join(outDir, 'build.json'), JSON.stringify({ build: version }));
      const sw = fs
        .readFileSync(swPath, 'utf8')
        .replace('__BUILD_VERSION__', String(version))
        .replace("'__SHELL__'", JSON.stringify(shell).slice(1, -1));
      fs.writeFileSync(path.join(outDir, 'sw.js'), sw);
    },
  };
}

// Keep the package's module worker URL intact in dev. Only the worklet needs the internal
// resampler export. Pin the package and check the actual processor in the browser tests.
const speechDist = path.dirname(createRequire(import.meta.url).resolve('@paxalabs/poopeyasr'));
// PoopeyASR 0.2.0 embeds its CPU backend as base64. Keep the exact binary but only
// download it when the worker chooses the CPU, including fallback after WebGPU loss.
const kernelHash = '1e7053f7df4b14525842c7f148ecb4b6d30aadc15141297e6f655e54240b027f';
const kernelFile = `assets/speech-${kernelHash.slice(0, 16)}.wasm`;
function speechKernel(): Plugin {
  const cpu = normalizePath(path.join(speechDist, 'cpu.js'));
  return {
    name: 'tangwong-speech-kernel',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (id !== cpu) return;
      const file = path.join(speechDist, 'kernels.js');
      this.addWatchFile(file);
      const blob = /export const KERNELS = "([A-Za-z0-9+/=]+)";/.exec(fs.readFileSync(file, 'utf8'))?.[1];
      const source = Buffer.from(blob ?? '', 'base64');
      const load = 'import { KERNELS } from "./kernels.js";';
      const decode = 'const bytes = Uint8Array.from(atob(KERNELS), (c) => c.charCodeAt(0));';
      if (
        JSON.parse(fs.readFileSync(path.join(speechDist, '..', 'package.json'), 'utf8')).version !== '0.2.0' ||
        createHash('sha256').update(source).digest('hex') !== kernelHash ||
        !code.includes(load) ||
        !code.includes(decode)
      )
        this.error('Review the PoopeyASR CPU loader and kernel before updating the pinned SDK.');
      this.emitFile({ type: 'asset', fileName: kernelFile, source });
      return code.replace(load, '').replace(
        decode,
        `
        const response = await fetch("/${kernelFile}");
        if (!response.ok) throw new Error("Could not load speech kernels");
        const bytes = await response.arrayBuffer();`,
      );
    },
  };
}

function speechNotices(): Plugin {
  return {
    name: 'tangwong-speech-notices',
    apply: 'build',
    generateBundle() {
      const dist = path.dirname(createRequire(import.meta.url).resolve('@sapphi-red/web-noise-suppressor'));
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/rnnoise/MIT.txt',
        source: fs.readFileSync(path.join(dist, '..', 'LICENSE')),
      });
      for (const file of ['LICENSE', 'NOTICE']) {
        this.emitFile({
          type: 'asset',
          fileName: `licenses/poopeyasr/${file}.txt`,
          source:
            fs.readFileSync(path.join(speechDist, '..', file), 'utf8') +
            (file === 'NOTICE'
              ? '\nTangWong modified the CPU loader to fetch the unmodified WebAssembly kernels as a separate asset.\nTangWong adapted the microphone resampler to Rust for 44.1 and 48 kHz input, with fixed buffers and a specialized 48 kHz filter.\n'
              : ''),
        });
      }
    },
    writeBundle(_, bundle) {
      if (!bundle[kernelFile]) this.error('Missing standalone PoopeyASR kernel.');
    },
  };
}

export default defineConfig({
  worker: { plugins: () => [speechKernel()] },
  optimizeDeps: { exclude: ['@paxalabs/poopeyasr'] },
  resolve: { dedupe: ['preact'], alias: { 'poopeyasr-resampler': path.join(speechDist, 'microphone.js') } },
  // Preact's h() takes children directly, saving a children property on each JSX element.
  // Distinct local names leave existing Fragment imports and h variables untouched.
  oxc: {
    jsx: { runtime: 'classic', pragma: 'twH', pragmaFrag: 'twFragment' },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 400,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Keep the shell and each lazy screen's existing dependencies together before grouping games.
            { name: 'main', tags: ['$initial'] },
            { name: 'House', test: /\/src\/ui\/House\.tsx$/ },
            // A single lazy request per related set of tools. Keep the common UI and protocol
            // dependencies in their existing chunks so opening the house never pulls these in.
            { name: 'Furnish', test: /\/src\/ui\/(Decorate|BuildRooms)\.tsx$/, includeDependenciesRecursively: false },
            {
              name: 'Activities',
              test: /\/src\/ui\/(SocialActivities|LifeActivities|Votes|Activities)\.tsx$/,
              includeDependenciesRecursively: false,
            },
            // Co-locate the card screens with their JS helpers and the hint URL. Only a seated player fetches the Wasm.
            {
              name: 'Table-Cards',
              test: /\/src\/(?:games\/(pokdeng|dummy)\/|lib\/generated\/hint\.wasm|art\/chips\.js)/,
              includeDependenciesRecursively: false,
            },
            // Stumps and the four board games share the seats and claim button.
            {
              name: 'Table-Kit',
              test: /\/src\/games\/board\/(?:ClaimWin|Seat)\.tsx?$/,
              includeDependenciesRecursively: false,
            },
            { name: 'TeamHub', test: /\/src\/ui\/team\/TeamHub\.tsx$/ },
            // The four boards at the checkers spot compress better together. Leave shared helpers
            // outside this lazy chunk so other games can use them without fetching these boards.
            {
              name: 'Table',
              test: /\/src\/games\/(?:(?:chess|makruk|hos|xo)\/(?:Table|[A-Za-z]+Board)\.tsx|board\/(?:Sil|marks|pixel)\.tsx?)$/,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
  },
  plugins: [
    // Keep UI imports out of the real-time AudioWorklet that also consumes plain TypeScript.
    {
      name: 'tangwong-jsx',
      enforce: 'pre',
      transform(code, id) {
        if (/\.[jt]sx$/.test(id)) return `import { h as twH, Fragment as twFragment } from "preact";\n${code}`;
      },
    },
    guideData(),
    privacyRows(),
    speechNotices(),
    compactCatalogs(),
    noSheetsInBuild(),
    newsPages(),
    pwa(),
    spyAtlas(),
    devIcons(),
    devPilotFiles(),
  ],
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
        lines: 63,
        statements: 62,
        branches: 52,
        functions: 53,
        'src/lib/**': { lines: 96 },
        'src/modules/**': { lines: 80 },
      },
    },
  },
});

# @tangwong/web: the web client

`@tangwong/web` is the browser app of TangWong. It is a Vite + Preact single-page app and an installable PWA. It
draws the pixel world on a Canvas 2D, talks to the Worker over HTTP and WebSockets, and connects people to each other
with WebRTC.

The Worker in [`apps/worker`](../worker/README.md) serves the built files from `apps/web/dist` and answers `/api/*`.
How the parts fit together is described in [`docs/design/architecture.en.md`](../../docs/design/architecture.en.md).

The Worker bundles its own [Rust/Wasm module](../../docs/rust-wasm.en.md). The PWA uses the TypeScript protocol, game catalog and per-player views. It never downloads or caches the Worker module. The web build also needs rustup to compile two [on-demand modules](../../docs/adr/0039-browser-wasm.en.md) for the world and speech capture. Keep their generated files out of Git.

## The art requirement

Most of the pixel art (floors, walls, furniture, characters, doors and the meeting room) comes from licensed LimeZu
packs. Their licence forbids redistribution, so the images are not in this public repository. They live in the
private repository `biggo-analytics/tangwong-art`.

- Run `pnpm art` at the repository root to copy the images into the working tree. It needs read access to
  `tangwong-art` and uses the commit pinned in [`art.lock`](../../art.lock).
- For development and browser tests without private art, run `pnpm art --placeholders`. Visual review and release builds require the licensed assets. GitHub Actions uses placeholders on fork pull requests.
- Never commit an image. `.gitignore` ignores image files, and CI fails on any tracked image that is not listed in
  `.github/allowed-images.txt`.

The details, and what you can do without the art, are in [`docs/art.en.md`](../../docs/art.en.md). Every asset and its
licence is listed in [`docs/ASSET_LICENSES.md`](../../docs/ASSET_LICENSES.md).

## Folder layout

| Path           | What it holds                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`   | The only page that is built and deployed                                                                                                                                                                                                                                                                                                                                                                   |
| `src/main.tsx` | Entry point: renders `App` and registers the service worker in production builds                                                                                                                                                                                                                                                                                                                           |
| `src/ui/`      | Screens and panels (`.tsx`): home, profile, house, members and roles, chat, call, meeting room, tables, board, events, league, loans, files, music, decorating, room builder, privacy                                                                                                                                                                                                                      |
| `src/lib/`     | Logic without UI: the HTTP client (`api.ts`), app state as signals (`store.ts`), the shared connection lifecycle (`live-socket.ts`), the house WebSocket (`house.ts`), table WebSockets (`table.ts`, `tables.ts`), WebRTC mesh and SFU (`rtc.ts`, `sfu.ts`), camera and microphone (`media.ts`), voice changer (`voicefx.ts`), Web Push (`push.ts`), music (`music.ts`), loans, markdown and links in chat |
| `src/world/`   | The map engine: drawing and walking (`engine.ts`), hearing range (`hearing.ts`), seats, poses, automatic doors, room layout, decorating tools                                                                                                                                                                                                                                                              |
| `src/art/`     | Art catalogs (`decor.json`, `rooms.json`, `chars.json`), modules that load the LimeZu atlases, parts drawn in code (`art.js`, `cards.js`, `chips.js`, `spy-drawn.ts`) and the scripts of the design pilot pages                                                                                                                                                                                            |
| `src/games/`   | One folder per game screen (`pokdeng`, `dummy`, `xo`, `hos`, `chess`, `makruk`, `spy`), the board-game parts (`board/`), the shared kit (`kit/`) and the registry of game screens (`index.ts`). See [`docs/games/ui-kit.en.md`](../../docs/games/ui-kit.en.md)                                                                                                                                             |
| `src/styles/`  | CSS files                                                                                                                                                                                                                                                                                                                                                                                                  |
| `public/`      | Files copied as they are: `_headers` (security headers and Content Security Policy), `manifest.webmanifest`, `offline.html`, `sw.js` (service worker template) and `.assetsignore`                                                                                                                                                                                                                         |
| `scripts/`     | Build helpers and art tools (see below)                                                                                                                                                                                                                                                                                                                                                                    |
| `test/`        | Unit tests (Vitest)                                                                                                                                                                                                                                                                                                                                                                                        |
| `e2e/`         | End-to-end tests (Playwright)                                                                                                                                                                                                                                                                                                                                                                              |

`vite.config.ts` also creates files at build time. It draws the app icons with `scripts/icons.mjs` and fills the build
version and the app shell file list into `dist/sw.js`.

### `scripts/`

| Script                                                    | Purpose                                                                                                                                                        |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `icons.mjs`                                               | Draws the PWA icons from the decor and rooms atlases. `vite.config.ts` runs it on every build and when the dev server starts                                   |
| `pwa.test.mjs`                                            | Checks the built `dist/` with `node:test`: the manifest, the service worker, and that no pilot image is in the build                                           |
| `decor.mjs`, `rooms.mjs`, `chars.mjs`, `house.mjs`        | Build the atlases and pieces from the LimeZu packs as bought (`LIMEZU_DIR=...`). Only people who hold the packs can run them; the results go to `tangwong-art` |
| `decor-catalog.mjs`, `rooms-catalog.mjs`, `decor/`        | The lists of furniture, floors and walls that the atlas scripts read                                                                                           |
| `cut-audit.py`                                            | Checks that furniture sprites are not cut off at the edge of their crop                                                                                        |
| `rooms-pilot.mjs`, `rooms-pilot-v1.mjs`, `thai-props.mjs` | Make images for the design pilot pages only. The game does not use them                                                                                        |

## Design pilot pages

The `*-pilot.html` files in this folder, `icon-pilot-v1.html` and `taste-quiz.html` are design pilot pages. They are
mockups for trying out art and layouts before they go into the game.

- Open one on the dev server, for example `http://localhost:5173/office-pilot.html`.
- Their scripts are in `src/art/*-pilot.ts`, `src/art/pilot.js`, `src/ui/chat-pilot.tsx` and
  `src/styles/chat-pilot.css`.
- They are never built or deployed. Vite builds only `index.html`.
- Their images (some are LimeZu sheets as bought) come with the art. The dev server serves them at `/_pilot` from
  `pilot-assets/`.
- `_pilot` assets are not deployed. The build deletes `dist/_pilot`, `public/.assetsignore` tells Wrangler never to
  upload `_pilot`, `scripts/pwa.test.mjs` checks the build, and the smoke test checks that production does not serve
  them.
- Coverage excludes every file whose name contains `pilot`.

## Scripts

Run these from the repository root with `pnpm --filter @tangwong/web <script>`, or from this folder with
`pnpm <script>`.

| Script           | Command                                            | What it does                                                                                        |
| ---------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `dev`            | `vite`                                             | Dev server on port 5173. It proxies `/api` (including WebSockets) to the Worker on `127.0.0.1:8787` |
| `build`          | `vite build`                                       | Builds `dist/`                                                                                      |
| `preview`        | `vite preview`                                     | Serves `dist/` without the Worker                                                                   |
| `build:verified` | `vite build && node --test scripts/pwa.test.mjs`   | Build and check the generated client, bundle sizes and public files                                 |
| `test`           | `vitest run --coverage && pnpm run build:verified` | Unit tests with coverage and build checks                                                           |
| `typecheck`      | `tsc --noEmit -p .`                                | Type check                                                                                          |
| `e2e`            | `playwright test`                                  | End-to-end tests                                                                                    |

Run `pnpm dev` at the repository root to start Vite and the Worker together. Install [rustup](https://rustup.rs/) and prepare `apps/worker/.dev.vars` first. The Worker builds Wasm in `predev`. See the [Worker setup](../worker/README.md#local-development).

## Network behavior

API requests time out after 20 seconds, or 180 seconds for uploads. A failed initial session check leaves the
current URL intact and offers a retry. Only an explicit guest response opens sign-up. Both house and table
sockets wait up to 25 seconds for a welcome, back off with jitter after disconnects and pause while offline.
No client action is replayed during reconnect. While visible and online, the house polls only the balance
every 30 seconds. Opening the wallet loads the full history view.

The [house socket](src/lib/house.ts) requests `bin=1&batch=1` and accepts individual movement updates as well as ordered batches. The [table socket](src/lib/table.ts) requests `bin=1`, waits for `welcome.bin` and sends JSON when the server omits it. Reconnecting resets this negotiation. See the [v1 protocol](../../packages/protocol/README.md).

## Tests

### Unit tests (`test/`)

- Vitest with happy-dom. Files are `test/**/*.test.ts` and `test/**/*.test.tsx`.
- `test/setup.ts` gives every canvas a 2D context that draws nothing, because happy-dom has no canvas.
- Helpers: `test/fake-ws.ts` (a fake WebSocket), `test/pixel-canvas.ts` (a canvas that keeps real pixels) and
  `test/fixtures/`.
- Coverage uses `@vitest/coverage-v8`. The minimums are in the `test.coverage.thresholds` of
  [`vite.config.ts`](vite.config.ts). They are low on purpose: unit tests cover the logic in `src/lib/` and
  `src/world/`, and the e2e tests cover the screens and the canvas engine. Raise the thresholds when coverage goes up.

### End-to-end tests (`e2e/`)

- Playwright, configured in [`playwright.config.ts`](playwright.config.ts). The specs use real browser contexts, often
  two or more people at once, against the real Worker and Durable Objects in `wrangler dev`.
- Two projects: `chrome` (installed Google Chrome with a fake camera and microphone) and `webkit` (the engine of
  Safari).
- Playwright first builds the web client, then starts `wrangler dev` on port 8788 with test-only settings. Set
  `E2E_PORT` to use another port, for example to run two worktrees side by side.
- Install WebKit once:

  ```bash
  pnpm --filter @tangwong/web exec playwright install webkit
  ```

- From the repository root, `pnpm e2e` builds the Worker and browser Wasm modules before launching Playwright. Direct invocation from `apps/web` skips that step, so first run `pnpm run wasm:build` at the root after Rust changes.

  ```bash
  pnpm e2e
  pnpm e2e --project=chrome
  ```

- [GitHub Actions](../../.github/workflows/ci.yml) runs 16 browser shards alongside `check` and `kernels`. Shards 1–6 run Chrome and 7–16 run WebKit. Shard 7 also tests the v2 office in both browsers. Additional Chrome scenarios cover the SFU transition from nine peers to eight, a ten-person mesh and missing audio. Before CI uploads traces from failed tests, `scripts/strip-traces.mjs` removes
  licensed images from the public artifacts.

How to choose and write tests is described in [`docs/testing.en.md`](../../docs/testing.en.md).

## More documentation

- [`README.md`](../../README.md): the project, features and getting started
- [`CONTRIBUTING.en.md`](../../CONTRIBUTING.en.md): how to contribute
- [`docs/design/architecture.en.md`](../../docs/design/architecture.en.md): how the system is built
- [`docs/design/tech-stack.en.md`](../../docs/design/tech-stack.en.md): libraries and versions
- [`docs/art.en.md`](../../docs/art.en.md): the art, `pnpm art` and the safeguards
- [`docs/configuration.en.md`](../../docs/configuration.en.md): settings and secrets
- [`docs/games/README.en.md`](../../docs/games/README.en.md): the games and how to add one

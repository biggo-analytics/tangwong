> [ภาษาไทย](tech-stack.md) · English

# TangWong tech stack

> Updated 2026-12-24 · Versions from package manifests, `pnpm-lock.yaml` and `rust-toolchain.toml`

TangWong chooses its tools by 4 principles.

1. It budgets separately for core Cloudflare services, optional media and transcription.
2. It uses as few dependencies as possible.
3. It uses web standards where they exist, such as WebCrypto, WebRTC and Web Push.
4. Every layer can be tested automatically.

The main Worker uses `hono` and `valibot`. The web app uses `preact`, `@preact/signals`, `valibot` and `@paxalabs/poopeyasr` for on-device speech.
The [Rust crate](../../apps/worker/rust/Cargo.toml) has no third-party dependencies. The private speech service packages its model separately in a [container image](../../apps/speech/Dockerfile).
How the parts connect is described in [`architecture.en.md`](architecture.en.md).

## Overview

| Layer                           | Technology                                                                                                                                                                                   | Version                                                                    | Why                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Language                        | TypeScript (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, from `tsconfig.base.json`)                                                                                         | 7.0.2                                                                      | The Worker and web client share types, validation and game rules                                                        |
| Worker computations             | Rust → WebAssembly (`wasm32-unknown-unknown`)                                                                                                                                                | [Rust 1.99.0](../../apps/worker/rust/rust-toolchain.toml)                  | Geometry, binary frames, game search, SFU, speech limits, team calculations, quotas and metrics                         |
| Monorepo                        | pnpm workspaces + Turborepo                                                                                                                                                                  | pnpm 10.17.1 (`packageManager`) · turbo 2.11.14                            | The server and the client share the game rules and the protocol                                                         |
| Lint and format                 | Biome for TypeScript and Markdown, rustfmt and Clippy for Rust                                                                                                                               | Biome 2.6.10                                                               | Rust checks use the pinned toolchain                                                                                    |
| Runtime                         | Cloudflare Workers (`compatibility_date` 2026-08-01, flag `nodejs_compat`)                                                                                                                   | —                                                                          | Runs at the edge close to users in Thailand, with a free tier                                                           |
| Deploy and local run            | Wrangler                                                                                                                                                                                     | 4.171.0                                                                    | `wrangler dev`, `wrangler deploy`, `wrangler preview` and `wrangler types`                                              |
| HTTP API                        | Hono (uses `bodyLimit`, `getCookie`, `HTTPException`)                                                                                                                                        | 4.13.23                                                                    | Small, fast and fully typed                                                                                             |
| State and realtime              | Durable Objects (SQLite) + WebSocket Hibernation + alarms                                                                                                                                    | —                                                                          | Authoritative state, one object per house, per table and per bank; objects sleep when idle, which keeps cost low        |
| Rate limiting                   | Workers Rate Limiting binding (`LIMITER`)                                                                                                                                                    | —                                                                          | 30 requests per 60 seconds, per endpoint group and per user (or per IP before a session exists); no counters to write   |
| Validation                      | Valibot                                                                                                                                                                                      | 1.6.0                                                                      | Small, tree-shakeable schemas; the same schemas on the server and the client                                            |
| Auth                            | Session cookie signed with HMAC-SHA256 (WebCrypto) + signed invite links that expire + optional sign-in with LINE, Google, Facebook, Discord, Microsoft or GitHub (OIDC or OAuth 2.0)        | —                                                                          | No passwords and no user database; the same account works on several devices once it is linked to a sign-in provider    |
| Shared files                    | Durable Object SQLite (1 MB per row, at most 10 MB per file)                                                                                                                                 | —                                                                          | No R2 needed                                                                                                            |
| LINE group notices              | LINE Messaging API (webhook + reply + push)                                                                                                                                                  | —                                                                          | On when the bot token is set                                                                                            |
| Device notifications            | Web Push (RFC 8030, 8291, 8292), written with WebCrypto                                                                                                                                      | —                                                                          | No library and no outside notification service; on when `VAPID_PRIVATE_KEY` is set                                      |
| Voice, video, screen share      | WebRTC mesh, signalling through `SpaceDO`, Cloudflare STUN, optional Realtime TURN and SFU                                                                                                   | —                                                                          | SFU for eligible house calls or room-wide meetings from nine participants                                               |
| Meeting transcription           | Paxa PoopeyASR on the device or in a private Cloudflare Container                                                                                                                            | 0.2.0                                                                      | [Speech processing and retention](office-brief.en.md)                                                                   |
| Music in the house              | YouTube IFrame Player API (client), YouTube oEmbed and YouTube Data API v3 (Worker)                                                                                                          | —                                                                          | Pasting a link needs no key; search by words works when `YOUTUBE_API_KEY` is set                                        |
| Frontend                        | Vite + Preact + `@preact/signals`                                                                                                                                                            | vite 8.4.1 · preact 11.3.0 · signals 2.11.4                                | Small bundle, React-style components and signal state                                                                   |
| Pixel world                     | Canvas 2D: tiles, furniture and characters from the licensed LimeZu art packs (kept in a private repository); some parts drawn in code                                                       | —                                                                          | Consistent, good-looking art; see [`docs/art.en.md`](../art.en.md) and [`docs/ASSET_LICENSES.md`](../ASSET_LICENSES.md) |
| Fonts                           | Google Fonts (Anuphan, Kanit, Pixelify Sans)                                                                                                                                                 | —                                                                          | Thai text reads well and matches the pixel art                                                                          |
| Sound effects and voice changer | Web Audio, synthesised in code                                                                                                                                                               | —                                                                          | No audio files                                                                                                          |
| PWA                             | Web App Manifest + Service Worker (caches the app shell, never caches `/api/*`, receives push)                                                                                               | —                                                                          | Installable, opens fast, and has an offline page                                                                        |
| Unit and integration tests      | Vitest + fast-check (property tests) + `@cloudflare/vitest-plugin` (runs in workerd) + happy-dom                                                                                             | vitest 5.1.2 · fast-check 4.11.0 · vitest-plugin 1.10.3 · happy-dom 21.0.4 | Tests Durable Objects, WebSockets and the ledger in the same runtime as production                                      |
| Coverage                        | `@vitest/coverage-v8` (packages and web) · `@vitest/coverage-istanbul` (Worker)                                                                                                              | 5.1.2                                                                      | Measures coverage and enforces minimums; the Worker uses istanbul because V8 coverage cannot be collected in workerd    |
| E2E                             | Playwright on Google Chrome (fake camera and microphone) and WebKit                                                                                                                          | 1.65.2                                                                     | Tests real use by several people at once, including WebRTC and Safari (WebKit)                                          |
| CI/CD                           | GitHub Actions: lint, `wrangler types` check, typecheck, tests, bundle size budget, 16 e2e shards, deploy of `main` (`wrangler deploy --tag <commit>`), smoke test, preview per pull request | —                                                                          | A merge deploys automatically; see [ADR 0017](../adr/0017-contribution-flow-and-continuous-deployment.md)               |
| Supply chain                    | Dependabot, dependency-review, OpenSSF Scorecard, build provenance attestation                                                                                                               | —                                                                          | Checks new dependencies and proves where the deployed web app came from                                                 |
| Observability                   | Workers Logs (`observability.enabled`), JSON logs, uploaded source maps, `version_metadata`                                                                                                  | —                                                                          | Errors show in the dashboard, and `/api/health` reports which version is answering                                      |

The Worker calls Rust functions synchronously through Wasm. TypeScript handles permissions, WebSockets and
Durable Object storage. See [ADR 0034](../adr/0034-rust-wasm.en.md) and the [testing guide](../testing.en.md).

`pnpm-workspace.yaml` forces `ws` 8.23.0 or later (an override) because miniflare pins an older version with a known vulnerability. Only development tools use `ws`; the deployed Worker does not.

## Worker build and checks

Install rustup alongside Node and pnpm. The [build script](../../apps/worker/scripts/build-wasm.mjs) runs Cargo with the lockfile in offline release mode, rejects host imports and generates the Wasm binary and TypeScript declarations together. Run `pnpm run wasm:build` before direct Worker Vitest or Wrangler commands. The root E2E, load and release scripts already build the module.

The [private speech build](../../apps/speech/build-pcm.mjs) uses the same pinned Rust compiler to create a separate Wasm module with SIMD128 for Node 22. Run `node apps/speech/build-pcm.mjs` from the repository root before building the container. The [speech checks](../testing.en.md#private-speech-container) compare PCM conversion and offline model results with the original JavaScript decoder.

[GitHub Actions](../../.github/workflows/ci.yml) runs `check` and `kernels` alongside the 16 E2E shards. `check` includes a Worker bundle dry run and an offline smoke test of the Paxa container. `kernels` runs native tests, rustfmt, Clippy, parity in workerd, Node timings and [WebSocket delivery checks](../load-test.en.md). Timings are diagnostic. The coverage thresholds below apply to TypeScript.

## Code layout

```text
apps/web               web client: Vite + Preact (see apps/web/README.md)
  src/lib              api, store (signals), house (house WebSocket), table (table WebSocket), rtc, media, push, music, loans
  src/world            map engine: walking, collisions, camera, hearing range, seats, poses, automatic doors, room layout
  src/art              LimeZu art catalogs, parts drawn in code, sound effects
  src/ui               screens: profile, home, house, chat, call, meeting room, tables, board, events, league, loans, files, music, decorating, room builder
  src/games            each game's screen, and the shared kit
  test/                unit tests (Vitest)
  e2e/                 Playwright
apps/speech            private transcription Worker and Paxa Container
  pcm.rs               Rust PCM16LE to Float32 converter for the container
  build-pcm.mjs        builds dist/pcm.wasm, ignored by Git
apps/worker            main Cloudflare Worker (see apps/worker/README.md)
  rust/src/            Rust functions compiled to Wasm
  src/wasm.ts          module loading and scratch memory
  src/generated/       kernels.wasm and kernels.d.ts generated together, ignored by Git
  scripts/build-wasm.mjs  locked release build and export checks
  src/meeting-speech.ts   clip validation and transcription requests
  src/sfu.ts           Realtime session management
  src/index.ts         Hono routes, security middleware, operator tools
  src/auth.ts          session cookie, invite links, HMAC
  src/oauth.ts         sign-in with six providers (OIDC or OAuth 2.0)
  src/space-do.ts      the house
  src/table-do.ts      host for every game table
  src/dummy-do.ts      the old namespace of Dummy tables
  src/bank-do.ts       chips, ledger, league and loans
  src/file-do.ts       shared files
  src/account-do.ts    linked accounts and LINE group link codes
  src/directory-do.ts  list of houses and the music search quota
  src/push.ts          Web Push
  src/line.ts          LINE Messaging API
  src/ice.ts           STUN and TURN
  src/youtube.ts       song titles and song search
  scripts/admin.mjs    operator CLI (pnpm admin)
packages/protocol      message schemas (Valibot), binary movement, shared rules
packages/game-sdk      game module contract, shared table messages, cards, RNG, SHA-256, commit–reveal, contract test kit
packages/game-*        one package per game: pokdeng, dummy, xo, hos, chess, makruk, spy, stumps (see docs/games)
packages/games         game registry, and draw-and-guess
packages/meeting       meeting room (pure)
scripts/               art.mjs, smoke.mjs, vapid.mjs, strip-traces.mjs, github-setup.sh
```

## Numbers enforced in CI

These numbers can change. The files named below are the source of truth.

- **Web app size**. The [PWA tests](../../apps/web/scripts/pwa.test.mjs) cap gzip JS and CSS at 180 KiB for the entry page and 720 KiB for player code. They also check the team workspace (48 KiB), management tools (18 KiB), owner tools (5 KiB), festivals (22 KiB), the 3D office (52 KiB), subscriptions (16 KiB) and monitor (32 KiB). The server Wasm ships in the Worker bundle.
- **Minimum coverage**: set in each package's `vitest.config.ts` (`apps/web/vite.config.ts` for the web client).
  - Game packages, `packages/games`, `packages/meeting` and `packages/protocol`: lines 90, functions 90, statements 90, branches 85.
  - `apps/worker`: lines 96, functions 95, statements 92, branches 85.
  - `apps/web` has 45% lines, 45% statements, 34% branches and 38% functions, with line thresholds of 96% in `src/lib` and 80% in `src/modules`.

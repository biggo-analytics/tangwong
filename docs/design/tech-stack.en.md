> [ภาษาไทย](tech-stack.md) · English

# TangWong tech stack

> Updated 2026-12-10 · Versions checked against every `package.json` and `pnpm-lock.yaml`

TangWong chooses its tools by 4 principles.

1. It runs on the Cloudflare free tier.
2. It uses as few dependencies as possible.
3. It uses web standards where they exist, such as WebCrypto, WebRTC and Web Push.
4. Every layer can be tested automatically.

There are only 4 runtime dependencies (packages that ship and run in production): `hono` and `valibot` in the Worker, and `preact`, `@preact/signals` and `valibot` in the web client.
Every other package is a development or test tool (devDependencies).
How the parts connect is described in [`architecture.en.md`](architecture.en.md).

## Overview

| Layer                           | Technology                                                                                                                                                                                   | Version                                                                    | Why                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Language                        | TypeScript (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, from `tsconfig.base.json`)                                                                                         | 7.0.2                                                                      | The Worker and web client share types, validation and game rules                                                        |
| Worker computations             | Rust → WebAssembly (`wasm32-unknown-unknown`)                                                                                                                                                | [Pinned toolchain](../../apps/worker/rust/rust-toolchain.toml)             | House proximity, binary frames and bot decisions                                                                        |
| Monorepo                        | pnpm workspaces + Turborepo                                                                                                                                                                  | pnpm 10.17.1 (`packageManager`) · turbo 2.11.14                            | The server and the client share the game rules and the protocol                                                         |
| Lint and format                 | Biome                                                                                                                                                                                        | 2.6.10                                                                     | One tool for lint and format; uses the recommended rule set and forbids `any`                                           |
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
| Voice, video, screen share      | WebRTC P2P mesh, signalling through `SpaceDO`, Cloudflare STUN, Cloudflare Realtime TURN (when its key is set)                                                                               | —                                                                          | No media server needed for a small group                                                                                |
| Music in the house              | YouTube IFrame Player API (client), YouTube oEmbed and YouTube Data API v3 (Worker)                                                                                                          | —                                                                          | Pasting a link needs no key; search by words works when `YOUTUBE_API_KEY` is set                                        |
| Frontend                        | Vite + Preact + `@preact/signals`                                                                                                                                                            | vite 8.4.1 · preact 11.3.0 · signals 2.11.4                                | Small bundle, React-style components and signal state                                                                   |
| Pixel world                     | Canvas 2D: tiles, furniture and characters from the licensed LimeZu art packs (kept in a private repository); some parts drawn in code                                                       | —                                                                          | Consistent, good-looking art; see [`docs/art.en.md`](../art.en.md) and [`docs/ASSET_LICENSES.md`](../ASSET_LICENSES.md) |
| Fonts                           | Google Fonts (Anuphan, Kanit, Pixelify Sans)                                                                                                                                                 | —                                                                          | Thai text reads well and matches the pixel art                                                                          |
| Sound effects and voice changer | Web Audio, synthesised in code                                                                                                                                                               | —                                                                          | No audio files                                                                                                          |
| PWA                             | Web App Manifest + Service Worker (caches the app shell, never caches `/api/*`, receives push)                                                                                               | —                                                                          | Installable, opens fast, and has an offline page                                                                        |
| Unit and integration tests      | Vitest + fast-check (property tests) + `@cloudflare/vitest-plugin` (runs in workerd) + happy-dom                                                                                             | vitest 5.1.2 · fast-check 4.11.0 · vitest-plugin 1.10.3 · happy-dom 21.0.4 | Tests Durable Objects, WebSockets and the ledger in the same runtime as production                                      |
| Coverage                        | `@vitest/coverage-v8` (packages and web) · `@vitest/coverage-istanbul` (Worker)                                                                                                              | 5.1.2                                                                      | Measures coverage and enforces minimums; the Worker uses istanbul because V8 coverage cannot be collected in workerd    |
| E2E                             | Playwright on Google Chrome (fake camera and microphone) and WebKit                                                                                                                          | 1.65.2                                                                     | Tests real use by several people at once, including WebRTC and Safari (WebKit)                                          |
| CI/CD                           | GitHub Actions: lint, `wrangler types` check, typecheck, test, bundle size budget, e2e (8 shards), deploy of `main` (`wrangler deploy --tag <commit>`), smoke test, preview per pull request | —                                                                          | A merge deploys automatically; see [ADR 0017](../adr/0017-contribution-flow-and-continuous-deployment.md)               |
| Supply chain                    | Dependabot, dependency-review, OpenSSF Scorecard, build provenance attestation                                                                                                               | —                                                                          | Checks new dependencies and proves where the deployed web app came from                                                 |
| Observability                   | Workers Logs (`observability.enabled`), JSON logs, uploaded source maps, `version_metadata`                                                                                                  | —                                                                          | Errors show in the dashboard, and `/api/health` reports which version is answering                                      |

The Worker calls Rust functions synchronously through Wasm. TypeScript handles permissions, WebSockets and
Durable Object storage. See [ADR 0034](../adr/0034-rust-wasm.md) and the [testing guide](../testing.en.md).

`pnpm-workspace.yaml` forces `ws` 8.23.0 or later (an override) because miniflare pins an older version with a known vulnerability. Only development tools use `ws`; the deployed Worker does not.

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
apps/worker            Cloudflare Worker (see apps/worker/README.md)
  rust/src/            Rust functions compiled to Wasm
  src/wasm.ts          module loading and scratch memory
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
packages/game-*        one package per game: pokdeng, dummy, xo, hos, chess, makruk, spy (see docs/games)
packages/games         game registry, and draw-and-guess
packages/meeting       meeting room (pure)
scripts/               art.mjs, smoke.mjs, vapid.mjs, strip-traces.mjs, github-setup.sh
```

## Numbers enforced in CI

These numbers can change. The files named below are the source of truth.

- **Web app size**. The [PWA tests](../../apps/web/scripts/pwa.test.mjs) enforce gzip limits on JS and CSS. The first page fits in 180 KiB and all player chunks together in 550 KiB. Additional limits are 48 KiB for the team workspace and 32 KiB for the operator monitor. Neither is precached. The base team workspace also counts toward the player budget. Only the four management chunks loaded on demand have an additional allowance of 18 KiB combined.
- **Minimum coverage**: set in each package's `vitest.config.ts` (`apps/web/vite.config.ts` for the web client).
  - Game packages, `packages/games`, `packages/meeting` and `packages/protocol`: lines 90, functions 90, statements 90, branches 85.
  - `apps/worker`: lines 96, functions 95, statements 92, branches 85.
  - `apps/web`: lines 23, statements 24, branches 16, functions 18 (the screens and the canvas engine are tested by e2e instead).

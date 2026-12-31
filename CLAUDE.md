# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

TangWong (ตั้งวง) is a pixel-art virtual house and office for a team or a group of friends: proximity voice and video over
WebRTC, chat, a room builder, meeting rooms with Thai transcripts, task boards, leave requests, and Thai card and board
games played with chips that have no money value. It is a pnpm + Turborepo monorepo that runs on Cloudflare: one Worker
with Durable Objects (`apps/worker`), a Preact PWA (`apps/web`) and shared TypeScript packages (`packages/*`). Optional
parts live beside it: a private transcription Worker (`apps/speech`), speech and summary services for a GPU host
(`apps/asr`), and thin native apps around the web app (`apps/apple`, `apps/windows`, `apps/android`).

What every feature does for a user, with the Thai labels, is in the guides under `docs/guide`.

## Commands

Run everything from the repository root with Node 22+, pnpm through `corepack enable` and rustup.
`apps/worker/rust/rust-toolchain.toml` pins Rust and the Wasm target. The Worker’s dev, test and typecheck
scripts and root e2e, load and release commands build Wasm automatically. Rebuild after editing Rust
during development and before invoking Worker Vitest or Wrangler directly. See [ADR 0034](docs/adr/0034-rust-wasm.md).

```bash
pnpm install
pnpm art                     # copy the pixel art from the private repo tangwong-art, at the commit in art.lock
pnpm art --placeholders      # without access to tangwong-art: grey stand-ins, so builds and tests still run
cp apps/worker/.dev.vars.example apps/worker/.dev.vars   # then set SESSION_SECRET to 32+ random characters

pnpm dev                     # Vite on :5173 (hot reload, proxies /api) + wrangler dev on :8787
pnpm start                   # build the web client and serve it from the local Worker on :8787

pnpm format                  # Biome, writes
pnpm lint                    # Biome lint + format check (Markdown too)
pnpm run wasm:test           # Rust formatting, native tests and Clippy
pnpm typecheck
pnpm test                    # every package through turbo, with coverage thresholds (--force skips the turbo cache)
pnpm e2e --project=chrome    # Playwright; plain `pnpm e2e` also runs WebKit
```

One package, one file or one test:

```bash
pnpm --filter @tangwong/protocol test                               # a whole package, with coverage
pnpm --filter @tangwong/game-xo exec vitest run test/xo.test.ts     # one file (no coverage, so no threshold failure)
pnpm --filter @tangwong/game-xo exec vitest run -t "<test name>"
pnpm run wasm:build          # generate the Worker module and its TypeScript declarations
mkdir -p apps/web/dist && pnpm --filter @tangwong/worker exec vitest run test/auth.test.ts   # worker: dist must exist
pnpm e2e e2e/xo.spec.ts --project=chrome                            # one spec
pnpm e2e -g "<test name>"
E2E_PORT=8790 pnpm e2e                                              # another port (default 8788)
```

Easy to get wrong:

- `pnpm dev`, `pnpm start`, `pnpm e2e` and the `apps/web` tests (they run `vite build`) need the art. Lint, typecheck,
  the `packages/*` tests and the worker tests do not.
- Run e2e on its own locally. WebKit may time out alongside unit tests. Playwright builds the client and
  starts its own `wrangler dev`; it never reuses a running server, so the port must be free.
- Two users on one machine: `pnpm start`, then open `http://127.0.0.1:8787` and `http://localhost:8787` (separate
  cookies).
- Biome formats Markdown as well (tables must be aligned). After editing a `.md` file run
  `pnpm exec biome format --write <file>`.
- Coverage minimums are in each package's `vitest.config.ts` (`apps/web/vite.config.ts` for the web app). Falling below
  them fails `pnpm test`.
- Size is a budget: 180 KiB gzip for the first page and 724 KiB for a house, with a limit for most windows
  (`apps/web/scripts/pwa.test.mjs`). The house budget is nearly used up, so load a new screen on demand. Measure with
  Node 22, as CI does: another Node version compresses differently.
- After changing `apps/worker/wrangler.jsonc`, run `pnpm --filter @tangwong/worker types` and commit
  `worker-configuration.d.ts`. CI checks it with the key names of `.dev.vars.example`, so generate it while `.dev.vars`
  has the same keys.
- A manual deploy is `pnpm run deploy` (`pnpm deploy` is a pnpm builtin). CI normally deploys; see below.

## How changes ship

- `main` only changes through pull requests. Never push directly. Normally a Code Owner approves and the merge queue
  squash-merges. Write the PR title in English in the imperative mood, e.g. "Add a lock to the meeting room".
  Branches are `feat/…`, `fix/…`, `docs/…` or `chore/…`. Labels and release notes come from the prefix.
- When `chaiyaphum` explicitly requests a merge of their own PR in `github.com/biggo-analytics/tangwong`, use
  `node scripts/merge-own-pr.mjs <PR> <full-tested-head-SHA> --merge` from a trusted checkout. It bypasses review and
  the queue only after all required checks pass. Omit `--merge` for read-only verification. Never self-approve.
  For other authors, review, approve when appropriate and use the normal queue. See
  [maintainer instructions](docs/MAINTAINING.en.md#merging-a-pr-with-bypass).
- **Every merge to `main` deploys to production by itself** (https://tangwong.biggo-analytics.dev): check + kernels + 16 shards → e2e →
  `wrangler deploy` → `scripts/smoke.mjs`. Treat a merge as a production deploy.
- Because a merge is a deploy:
  - Data already stored in a Durable Object must stay readable. `MIGRATIONS` in `space-schema.ts` is append-only.
  - Old clients left open (it is a PWA) must keep working. Add new message types and optional fields; never change or
    remove a field, and never bump `PROTOCOL_VERSION`. The rules are in `packages/protocol/README.md`.
  - A new Durable Object class or `migrations` entry in `wrangler.jsonc` needs an ADR: a rollback cannot cross a
    migration.
  - A new secret or binding must be set on Cloudflare before the merge.
- **Never commit an image file.** The repository is public and the LimeZu art may not be redistributed. `.gitignore`
  ignores every image extension, and CI fails on a tracked image that is not in `.github/allowed-images.txt`. To add or
  change art, commit it to `tangwong-art` under `app/<same path>`, run `pnpm art --update`, and commit `art.lock` and
  `art.manifest`.
- No secrets, e-mail addresses or personal data in code, tests, logs or commits.
- Storing more personal data means updating `apps/web/src/ui/Privacy.tsx`, the forget-me erasure flow and `SECURITY.md`.
- Product rules checked in review: no real money (no top-up, no cash-out), no gambling games, and no casino or betting
  vocabulary in the UI.

## Architecture

### Worker and Durable Objects (`apps/worker/src`)

`index.ts` is the Hono app. It runs first for `/api/*` and for the read-only MCP server (`/mcp`, `/oauth/*`,
`/.well-known/*`, ADR 0036); every other path is a static asset from `apps/web/dist` with an SPA fallback. All state lives
in SQLite-backed Durable Objects:

| Class                      | One per                        | Holds                                                                                                                                                                                                                        |
| -------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SpaceDO`                  | house                          | members and roles, presence and movement relay, chat, board, schedule, room layout, decor and areas, meeting rooms and transcripts, task boards, leave, team projects, music, draw & guess, WebRTC signalling, notifications |
| `TableDO` / `DummyDO`      | table (`<house>:<prefix>-<n>`) | the one host for every game. `DummyDO` is the same host, kept as the old namespace of `dum-*` tables; `tableStub()` in `house-wipe.ts` picks the namespace                                                                   |
| `BankDO`                   | house                          | double-entry chip ledger with idempotency keys, table escrow, daily allowance, league, loans                                                                                                                                 |
| `FileDO`                   | house                          | shared files and files on task cards in 1 MB SQLite rows                                                                                                                                                                     |
| `AccountDO`, `DirectoryDO` | whole site                     | linked sign-in identities (stored as HMACs), a person's houses, grants of AI assistants · the list of houses, user reports and monitor counts for operators                                                                  |

`space-do.ts` is by far the largest file (over 12,000 lines) and holds the sockets and the alarm; the tables of a house
and its `MIGRATIONS` are in `space-schema.ts`. Newer house features keep their logic in files of their own that
`space-do.ts` calls: `tasks.ts` and `task-*.ts` (boards, ADR 0038 and 0050), `meet-plan*.ts` (from a meeting to cards, ADR
0051), `leave.ts` (ADR 0043), `team-*.ts` (ADR 0031), `areas.ts` (ADR 0053). Do the same for a new one.

Hot calculations run in Rust compiled to Wasm (`rust/src`, called through the `*-rust.ts` files). The tests
`apps/worker/test/*-rust.test.ts` compare them with a TypeScript reference, so a new rule goes into both
(`docs/rust-wasm.en.md`).

Rules that hold across all of them:

- **Identity comes only from the Worker.** It verifies the signed `tw_session` cookie, strips any `x-tw-*` header the
  browser sent, sets its own, and forwards the WebSocket to the Durable Object. Durable Objects and game modules never
  trust an id inside a message.
- **Permissions are checked twice.** For HTTP the Worker makes the coarse check (`member()`, with `{ permission }` on the
  table routes, and `ownerOnly()`, all in `access.ts`); the Durable Object makes the fine one (`can(uid, perm)`), and it is
  the only one for messages on the socket. House roles are made by the owner from 13 permissions
  (`packages/protocol/src/roles.ts`, ADR 0023).
- **Durable Objects are event-driven only**: WebSocket Hibernation and alarms, never `setInterval` or a tick loop.
- **Every inbound message passes a Valibot schema, a size limit and a rate limit.** JSON messages carry `v: 1` and a
  `t`. Hot paths (movement, pen, throw and emote, table messages) also have binary frames in
  `packages/protocol/src/{move,pen,wire}.ts`, accepted exactly when their JSON twin would be.
- Server-to-client messages are TypeScript types only; clients ignore a `t` they do not know.

### Shared packages (`packages/*`)

No build step: each package exports its TypeScript source, and Vite and Wrangler compile it with the app.

- `protocol`: the house message schemas (`SpaceClientSchema`), server message types, HTTP API shapes, shared limits,
  and pure rule functions that both sides run (room builder in `layout.ts` and `prefab.ts`, areas in `area.ts`, task
  boards in `tasks.ts`, leave, the music queue, loans).
  The server uses them for the real check and the client for its preview, so the two always agree.
- `game-sdk`: the `GameModule` contract (`defineGame`), the core table messages, cards, RNG, commit–reveal, and the
  conformance kit `checkGameModule` (`@tangwong/game-sdk/testing`).
- `game-<id>`: one pure package per game. `games`: the registry, plus draw & guess, which is a house game inside
  `SpaceDO` and not a table game.
- `meeting`: the meeting room as a pure reducer. `SpaceDO` stores and broadcasts it (`mt.*` messages); it has no
  Durable Object of its own.

### Games are modules (ADR 0015)

A game has two halves: the rules in `packages/game-<id>` (`rules.ts`, `game.ts`, `bot.ts`, `module.ts`) and the screen
in `apps/web/src/games/<id>` (`Table.tsx`, `rules.tsx`, `index.tsx`). Register them in
`packages/games/src/registry.ts` (`GAMES`) and `apps/web/src/games/index.ts` (`SCREENS`). `TableDO` does everything
with side effects for every game: identity, schema checks, alarms for timers and bots, chip escrow through `BankDO`,
the replay log and reporting to the house.

Module rules (full list in `docs/games/module-contract.en.md`): `apply(state, action, { rng, now })` returns
`accept(state)` or `reject(code, message)` with a Thai message and never throws; no `Date.now()` or `Math.random()`;
state is plain JSON and `restore()` must load states saved by older versions; only `view(state, viewer)` leaves the
server, with no other player's cards, deck order or salt; a shipped `id` or `prefix` never changes. `game-xo` is the
reference game to copy.

### Web client (`apps/web/src`)

- `lib/` is logic without UI: `api.ts` (HTTP), `store.ts` (app state as signals), `house.ts` and `table.ts` (the two
  WebSockets), `rtc.ts` (WebRTC mesh). It is unit-tested against a fake WebSocket (`test/fake-ws.ts`).
- `world/` is the Canvas 2D map engine and the 3D office (WebGL). `ui/` holds the Preact screens, which Playwright covers
  more than unit tests do. `games/` holds the game screens and their shared kit; `modules/` small panels made with
  `pnpm run module <name>`; `art/` the art catalogs and the parts drawn in code. `pnpm architecture` checks which folder may
  import which.
- Voice, video and screen sharing are a peer-to-peer WebRTC mesh. From nine people on, a call can use the optional
  Cloudflare Realtime SFU (ADR 0024). Signalling travels as `rtc` messages on the house WebSocket. Who hears whom is decided
  in `world/hearing.ts`; the server's rule for near chat is `canHear` in `space-do.ts`.
- The page runs under a strict CSP (`script-src 'self'`, in `apps/web/public/_headers`): no inline scripts, and never
  `innerHTML` with user data.
- The `*-pilot.html` pages are design mockups. They are never built or deployed.

### Where a change goes

| Changing                     | Code                                                                                           | Tests                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| A new game                   | `packages/game-<id>` + its screen (`docs/games`)                                               | the package (`checkGameModule`) + worker + e2e    |
| A house feature or a message | schema in `packages/protocol`, logic in `apps/worker/src/space-do.ts`, UI in `apps/web/src/ui` | `packages/protocol/test`, `apps/worker/test`, e2e |
| Task boards                  | `packages/protocol/src/tasks.ts`, `apps/worker/src/task*.ts`, `apps/web/src/ui/tasks`          | the same three                                    |
| Transcripts and summaries    | `meeting-speech.ts`, `standup-*.ts`, `meet-plan*.ts`; the model behind them in `apps/asr`      | worker tests, `apps/asr/test_*.py`                |
| The meeting room             | `packages/meeting` (pure), `SpaceDO`, `Meeting.tsx`                                            | `packages/meeting/test`, worker, e2e              |
| An HTTP endpoint             | `apps/worker/src/index.ts`                                                                     | `apps/worker/test`                                |
| Only the UI                  | `apps/web/src/ui`, `apps/web/src/styles`                                                       | `apps/web/test`, e2e                              |

## Testing notes

- Worker tests run inside real `workerd` (`@cloudflare/vitest-plugin`) with real Durable Objects, SQLite and alarms.
  Shared helpers are in `apps/worker/test/helpers.ts`.
- e2e drives two or more browser contexts (two people) against a real `wrangler dev`. Helpers are in
  `apps/web/e2e/helpers.ts` (`twoInHouse`, and `closePeople` in every file's `test.afterEach`).
- WebKit on CI is very slow and paints only some frames. Use assertions that wait by themselves instead of fixed
  waits, call `settledView()` before clicking map coordinates, and use `lineUp()` to stand in a doorway or at a chair
  rather than walking for a fixed time.
- CI retries a failed e2e test once. A test that passes only on the retry is flaky and needs fixing.
- A test must pass at any time of the day and on any date. Days in the app are Bangkok days, and CI runs around midnight and
  over the New Year too: set the clock in the test, or take dates from the same helper as the code.

## Documentation and language

- Code, file names and commit messages are in English. The UI is in Thai.
- Add a Thai and English entry in `apps/web/public/updates.json` for every feature and fix. Use a new ID and
  `day: null`, preserve older IDs and dates, and run `node scripts/updates.mjs check` (see `docs/updates.en.md`).
- `README.md` is English with the Thai twin `README.th.md`. Other bilingual documents are `name.md` (Thai) with
  `name.en.md`; change both together.
- A design decision is a new ADR in `docs/adr` with the next number (index and template in `docs/adr/README.md`).
- A change to what people see also changes its guide in `docs/guide`, in Thai and in English.
- `docs/README.md` indexes every document. The most useful: `docs/design/architecture.en.md`, `docs/testing.en.md`,
  `docs/configuration.en.md`, `docs/games/README.en.md`, `docs/workflow.en.md`, `docs/MAINTAINING.en.md` and
  `packages/protocol/README.md`. `DEVLOG.md` is the maintainers' working log (Thai), and `CHANGELOG.md` lists notable
  changes by date.

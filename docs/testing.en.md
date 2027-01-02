# Testing

> [ภาษาไทย](testing.md) · English

This document explains every kind of test in TangWong: how to run them all or one file at a time, the coverage
thresholds, what CI runs, how to debug a failing end-to-end test, and which tests need the pixel art. How to write the
tests of a game module is in [`games/testing.en.md`](games/testing.en.md).

## Commands at a glance

Run every command at the repository root.

| Kind                       | Command             | What it does                                                                                                                          | Needs the art              |
| -------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Lint and code style        | `pnpm lint`         | `biome check --error-on-warnings .` checks lint rules and formatting across the repository. A warning fails too                       | No                         |
| Format the code            | `pnpm format`       | `biome format --write .`                                                                                                              | No                         |
| Import boundaries          | `pnpm architecture` | Checks which folder may import which, and finds source files that nothing uses                                                        | No                         |
| Type check                 | `pnpm typecheck`    | `tsc --noEmit` in every package, through turbo                                                                                        | No                         |
| Unit and integration tests | `pnpm test`         | The tests of the repository's own scripts, then the `test` script of every package through turbo, including coverage and the PWA test | Yes (for `apps/web` only)¹ |
| End-to-end                 | `pnpm e2e`          | Playwright in Chrome and WebKit against a real Worker                                                                                 | Yes¹                       |
| Smoke test                 | `pnpm smoke <url>`  | Read-only checks of a deployed site                                                                                                   | No                         |
| Project checks             | `pnpm check`        | Architecture, lint, types, tests, recovery drill and e2e                                                                              | Yes¹                       |

¹ Placeholder images are enough: `pnpm art --placeholders` ([Which tests need the art](#which-tests-need-the-art)).

Turbo may replay a cached result when no file changed. To run everything again, add `--force`, for example
`pnpm test --force`.

Rust, the private speech container, the load tests and the native apps have commands of their own in the sections below.

## Rust and WebAssembly tests

Install [rustup](https://rustup.rs/). The [Worker toolchain file](../apps/worker/rust/rust-toolchain.toml) selects Rust,
`rustfmt`, Clippy and the `wasm32-unknown-unknown` target. The first run may need to download these tools.

- `pnpm run wasm:test` checks formatting, runs native Rust tests and runs Clippy separately from `pnpm test`.
- `pnpm run wasm:build` generates the Wasm modules and TypeScript declarations for `workerd` in `apps/worker/src/generated/`
  and for the browser in `apps/web/src/lib/generated/`. Git ignores both folders.
- The Worker’s `dev`, `test` and `typecheck` scripts build Wasm automatically. So do `pnpm e2e`, `pnpm load`,
  `pnpm run recovery:drill` and `pnpm run build:release` at the repository root.
- The web client’s `dev`, `build`, `test` and `typecheck` scripts build the modules of the browser only.

When calling Vitest directly, build first to pick up the latest Rust changes. This comparison against the TypeScript
reference needs no art. See the [backend guide](rust-wasm.en.md) and [ADR 0034](adr/0034-rust-wasm.en.md).
Worker coverage measures TypeScript. Native Rust results for the public Worker appear in `Rust, Wasm and real-time parity`. Private speech checks run in `check`.

```bash
pnpm run wasm:build
pnpm run wasm:test
(
  cd apps/worker
  mkdir -p ../web/dist
  pnpm exec vitest run test/*-rust.test.ts test/spatial.test.ts test/hos.test.ts test/binary.test.ts
  pnpm exec vitest run --config scripts/benchmark.config.ts
)
```

The [`kernels` job](../.github/workflows/ci.yml) runs the two Vitest commands in separate steps after a successful Wasm build, even if native checks fail, unless the run is cancelled. The `workerd` tests compare behavior. For example, [audience tests](../apps/worker/test/audience-rust.test.ts) check recipient order, private conversations, near-chat echo, exclusion of the person drawing, and transitions into and out of SFU mode as room membership changes.

[`rust-platforms.yml`](../.github/workflows/rust-platforms.yml) runs the native tests and compiles the modules on Windows, Ubuntu on Arm and macOS. It starts when a pull request or `main` changes the Rust code or its build script, every Sunday at 04:17 Bangkok time, and by hand. It is not required before a merge.

### Reading the Node benchmarks

[The Node configuration](../apps/worker/scripts/benchmark.config.ts) runs `scripts/benchmark.test.ts`, `scripts/*.benchmark.test.ts` and `scripts/*.benchmark.test.mjs` one file at a time. The timings include the Worker adapters and data copies for the release Wasm module. The cases cover the checkers bot, movement codecs, game rules and views, layout checks, report calculations, vote counts, music queue shuffling and ledger validation.

[Meetings](../apps/worker/scripts/meeting.benchmark.test.ts) compare the same room sessions, updates, bookings and per-member ballot views. [Task order](../apps/worker/scripts/task-order.benchmark.test.mjs) and [dashboard counters](../apps/worker/scripts/analytics.benchmark.test.mjs) include in-memory SQLite queries on Node. The baseline runs the previous SQL. Results include changes to query and batching strategies. Use workerd for Durable Object compatibility and Node for timings.

[Audience benchmarks](../apps/worker/scripts/audience.benchmark.test.ts) use synthetic groups of 10, 20, 30 and 50 people for near chat, pen strokes and SFU routing. Here the `TS` baseline is the TypeScript loop calling Wasm for each peer. The second path batches decisions. Both exclude socket I/O and media. The [separate load scenarios](load-test.en.md) send movement and whole-house chat over WebSockets.

[The timing helper](../apps/worker/scripts/compare.ts) alternates execution order and checks the sum of the values returned by each pair of runs. It discards two warm-up pairs and reports the median time per operation across seven measured pairs. A `TS/Worker` ratio above 1 means the second path took less time for that input on that runner. CI has no speed threshold for these comparisons. Cloudflare CPU use and call quality require separate measurements.

### Private speech container

Run the [`check` job’s speech steps](../.github/workflows/ci.yml) from the repository root with Docker running. The image build downloads the pinned Paxa SDK and verifies the model weights. The two container runs use one CPU, 2 GiB of memory and no external network. Use synthetic data only.

```bash
node apps/speech/build-pcm.mjs --check
node --test apps/speech/*.test.mjs
docker build --target benchmark -t tangwong-speech-ci apps/speech
docker run --rm --network none --memory 2g --cpus 1 tangwong-speech-ci node main.mjs --smoke
docker run --rm --network none --memory 2g --cpus 1 tangwong-speech-ci node benchmark.mjs
pnpm --filter @tangwong/worker exec wrangler deploy --config ../speech/wrangler.jsonc --dry-run --containers-rollout none
```

[The build script](../apps/speech/build-pcm.mjs) uses the pinned Rust toolchain to produce `apps/speech/dist/pcm.wasm` independently of the public Worker. It rejects host imports. With `--check` it also checks formatting, runs Clippy and executes native Rust tests. [Node tests](../apps/speech/pcm.test.mjs) compare all 65,536 PCM16 values with the original JavaScript decoder, check size limits and verify clip isolation.

The smoke test exercises the HTTP server and the real offline model. [The benchmark](../apps/speech/benchmark.mjs) alternates the two decoders on synthetic 100 ms, 1 s and 10 s clips and discards two warm-up pairs per case. It reports median milliseconds per operation for seven conversion pairs including copies and buffer clearing, then three pairs of loopback HTTP requests including inference. Each request pair must return identical text. The default production image excludes the benchmark and reference decoder.

Timings exclude model startup. There is no speed threshold. Synthetic inputs can yield empty text, so these comparisons establish output parity only for the fixtures. Thai recognition accuracy and live meeting latency need separate evaluation.

### Bridge on the GPU host

The same job runs the contract tests of the [authenticated gateway](../apps/asr/README.md) with stand-ins for its two backends, so they need no model, network or credentials. What the model proposes for a task board is measured apart from CI, on [made-up meetings](../apps/asr/benchmarks/README.md). The answers recorded there go through the Worker's rules in `apps/worker/test/meet-plan-check.test.ts`, which fails when a wrong change counts as certain.

### Phase 4 regression checks

Use the same GitHub Actions jobs above. Compare binary and mixed-client strokes, SFU scope membership, standup capture boundaries, inactive tabs, duplicate sessions and Thai midnight. Compare multi-room layouts and multi-house reports with their reference results. Check game actions, visible state for each seat, rejected actions and bot scheduling. Exercise multiple provider rules on one refresh. Compare release timings with packing and output copying included. Check the result before interpreting any timing.

Phase 5 adds parity cases for reordered and stale SFU tracks, speech attribution after a room change, standup cutoffs,
midnight rounding, lock recovery, 64-plot removal, private poll selections and stable chat pages. Test real SQLite room and DM visibility, search literals, sort ties and the binding limit on both sides of the deep-page cutoff.
In GitHub Actions, the shared benchmark helper reports the median across seven rounds and the p95 of block means in
milliseconds per operation. These are local CPU timings on the runner. Keep SQL and network latency separate.

## Lint and type checks

- `pnpm lint` runs Biome with the settings in [`biome.json`](../biome.json). Apply the automatic fixes with
  `pnpm exec biome check --write .`.
- `pnpm typecheck` runs `tsc --noEmit -p .` in every package. To check one package, run for example
  `pnpm --filter @tangwong/worker typecheck`.
- `pnpm architecture` reads every import. A package never imports an app, the web client and the Worker never import each
  other, `apps/web/src/lib` imports no screen, and other code reaches a module in `apps/web/src/modules` only through its
  `index.tsx`. A source file that no entry point reaches is an error as well ([`modules.md`](modules.md), Thai).
- The types of the Worker's bindings are in `apps/worker/worker-configuration.d.ts`, which `wrangler types` generates
  from `wrangler.jsonc`. After you change `wrangler.jsonc`, run `pnpm --filter @tangwong/worker types` and commit that
  file. CI checks it with `wrangler types --check` (see [`configuration.en.md`](configuration.en.md) about the key names
  in `.dev.vars`).

## Unit and integration tests

Every package uses [Vitest](https://vitest.dev). The `test` script of every package also measures coverage
(`vitest run --coverage`).

| Package                                                 | Test files                | Environment                                                                                      | Coverage provider                                             |
| ------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `packages/game-*`, `packages/games`, `packages/meeting` | `test/**/*.test.ts`       | Node.js                                                                                          | v8                                                            |
| `packages/protocol`                                     | `test/**/*.test.ts`       | Node.js                                                                                          | v8                                                            |
| `apps/worker`                                           | `test/**/*.test.ts`       | Real `workerd` through `@cloudflare/vitest-plugin`, with real Durable Objects, SQLite and alarms | istanbul, because v8 cannot collect coverage inside `workerd` |
| `apps/web`                                              | `test/**/*.test.{ts,tsx}` | happy-dom ([`test/setup.ts`](../apps/web/test/setup.ts) provides a stub canvas)                  | v8                                                            |

Notes per package:

- **Worker:** [`apps/worker/vitest.config.ts`](../apps/worker/vitest.config.ts) reads `wrangler.jsonc` and sets the
  secrets to test values. Miniflare uses `apps/worker/test/assets` as its SPA root so it can run while Vite rebuilds
  `apps/web/dist`. Playwright and smoke tests exercise the real build. Speech recognition is a stand-in inside `workerd`.
- **Web:** the `test` script of `apps/web` builds the browser’s Wasm modules, then runs three steps in order:
  `vitest run --coverage`, `vite build`, and `node --test` on `scripts/pwa.test.mjs` and `scripts/audio-worklet.test.mjs`.
  The last one compares the microphone processor in the build with the reference filter.
- **Time limits:** one test may take 5 seconds in `apps/web` (the Vitest default), 20 seconds in `apps/worker` and
  30 seconds in `packages/*`. A busy CI runner is many times slower than a laptop, so give a component test little to draw.

The root command first runs `node --test scripts/*.test.mjs`, the tests of the repository's own scripts (art, app news,
shards, merges, backups and others). The art tests use disposable Git repositories.
The Worker capacity test uses five members with ten tabs each in local workerd. It verifies a full house, the
response to one more connection, and recovery after a peer leaves. This measures correctness at the configured
limit. Use a staging environment and representative traffic for throughput and latency measurements.

### Coverage thresholds

The minimums are in each package's config file. If coverage falls below them, `test` fails. The values below are those
of 2026-12-31; the config files are the source of truth.

| Package                        | File                                                                       | lines | functions | statements | branches |
| ------------------------------ | -------------------------------------------------------------------------- | ----- | --------- | ---------- | -------- |
| `packages/*` (all 12 packages) | `packages/<name>/vitest.config.ts`                                         | 90    | 90        | 90         | 85       |
| `apps/worker`                  | [`apps/worker/vitest.config.ts`](../apps/worker/vitest.config.ts)          | 96    | 95        | 92         | 85       |
| `apps/web`                     | [`apps/web/vite.config.ts`](../apps/web/vite.config.ts) (the `test` block) | 63    | 53        | 62         | 52       |

- The Worker and web thresholds sit close to today's numbers so that coverage can only go up. Raise them when coverage
  rises.
- Web coverage includes component and canvas tests. Line coverage must also reach 96% in `src/lib` and 80% in `src/modules`. Playwright runs separately.
- The reports are written to `coverage/` in each package (open `coverage/index.html` in a browser). That folder is in
  `.gitignore`.

### One package or one file

```bash
pnpm --filter @tangwong/protocol test                                  # a whole package, with coverage
pnpm --filter @tangwong/game-xo exec vitest run test/xo.test.ts        # one file, without coverage
pnpm --filter @tangwong/game-xo exec vitest run -t "<test name>"       # only tests whose name matches
pnpm --filter @tangwong/protocol exec vitest                           # watch mode: rerun when files change
mkdir -p apps/web/dist && pnpm --filter @tangwong/worker exec vitest run test/auth.test.ts   # one file of the Worker
```

- Running through `exec vitest` does not turn on coverage, so it never fails on the thresholds.
- The Worker's settings name `apps/web/dist`, so make sure that the folder exists. It may be empty.

### PWA test

[`apps/web/scripts/pwa.test.mjs`](../apps/web/scripts/pwa.test.mjs) uses `node:test` to check the build output in
`apps/web/dist` after `vite build`:

- The manifest meets Chrome's installability requirements, and the icon sizes match what it declares.
- `index.html` links the manifest, loads the bundle that registers the service worker, and has no inline script.
- The service worker is versioned, caches the app shell, and never caches `/api/`. Its version is the number in
  `build.json`, which the running app compares to notice a newer build.
- `_headers` has the expected Content Security Policy and forbids framing the page (`frame-ancestors 'none'`).
- Every part stays within its [size budget](#size-budgets), and parts that load on demand appear neither in `index.html`
  nor in the service worker's list.
- Opening a house link asks for the files of the house early, each of them once.
- The packed catalogues of characters and furniture restore every original value.
- The build has no source maps and neither of the folders `_pilot` and `chars/farm`, and `.assetsignore` lists both
  ([`art.en.md`](art.en.md)).

To rerun it after a build: `node --test apps/web/scripts/pwa.test.mjs`.

## End-to-end tests (Playwright)

The end-to-end (e2e) tests drive two real browser contexts, that is two people, against the real Worker and Durable
Objects in `wrangler dev`. The settings are in [`apps/web/playwright.config.ts`](../apps/web/playwright.config.ts), and
the specs are `apps/web/e2e/*.spec.ts`.

### Installing the browsers (once)

```bash
pnpm --filter @tangwong/web exec playwright install --with-deps chrome webkit
```

If Google Chrome is already installed, you can install WebKit only:
`pnpm --filter @tangwong/web exec playwright install webkit`.

### Projects and the test server

| Project  | Browser                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------- |
| `chrome` | The installed Google Chrome, with a fake camera and microphone, so WebRTC runs without permission prompts |
| `webkit` | Playwright's WebKit (Safari's engine) at 1x scale. Phone tests switch to an iPhone profile                |

- Locally, Playwright builds the web client, then starts `wrangler dev` on `127.0.0.1` port 8788
  (change it with `E2E_PORT`). It keeps its data in `.wrangler/e2e`, or in `.wrangler/e2e-<port>` on another port.
- Test variables put fixed answers in place of YouTube (`E2E_FAKE_YOUTUBE`), the push service (`E2E_FAKE_PUSH`), GitHub and
  Trello (`E2E_FAKE_TEAM`) and the sending of mail (`E2E_FAKE_MAIL`: `/api/e2e/mail?to=<address>` shows what would have been
  sent), and allow houses with the first map (`E2E_OLD_MAP`). The keys for Web Push and the GitHub App are made for each run
  ([`configuration.en.md`](configuration.en.md)).
- Playwright never reuses a server that is already running, so the port must be free.
- Both projects use a window of 1360×820 and the Thai locale. Chrome plays no sound. `PW_CHANNEL` picks another installed
  Chrome, for example `PW_CHANNEL=chrome-beta`.
- Tests run one at a time (a single worker). Each test may take 90 seconds, and each `expect` waits up to 10 seconds.
- In CI, a failed test is retried once. Playwright reports a test that passed only on retry as flaky; fix such tests
  rather than relying on the retry.

### Commands

```bash
pnpm e2e                                         # every spec, both projects
pnpm e2e --project=chrome                        # one project
pnpm e2e e2e/xo.spec.ts --project=chrome         # one spec
pnpm e2e -g "<test name>"                        # only tests whose name matches
pnpm e2e --shard=2/8                             # Playwright's local split, independent of CI
E2E_PORT=8790 pnpm e2e                           # another port, for example for a second worktree
E2E_MAP=v2 pnpm e2e                              # every house in this run uses the newest map
```

Run e2e on its own. Beside the unit tests WebKit becomes slow enough to run out of time.

### Helpers

The helpers are in [`apps/web/e2e/helpers.ts`](../apps/web/e2e/helpers.ts), and those for the task boards in
[`task-helpers.ts`](../apps/web/e2e/task-helpers.ts).

| Helper                                                                                        | Use                                                                                                                                           |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `twoInHouse(browser, errors, houseName)`                                                      | Two people in one new house: the first owns it, the second came through an invite link. Both are connected when it returns                    |
| `person(ctx, errors, map)`                                                                    | A page for one more person. It marks the welcome tour as seen, switches the New Year countdown off and collects the page's errors in `errors` |
| `onboard`, `onboardAtHome`                                                                    | Type a name and enter as a guest. They wait for a free place under the Worker's limit of new guests per minute                                |
| `closePeople`                                                                                 | Closes the browsers of a test. Every file that uses `person` or `twoInHouse` needs `test.afterEach(closePeople)`                              |
| `settledView(cv)`                                                                             | Waits until the camera of the map stands still. Call it before you click map coordinates                                                      |
| `lineUp(page, cv, lo, hi, axis)`                                                              | Stands within a few pixels, in front of a doorway or a chair                                                                                  |
| `walk`, `standUp`, `upThroughEntrance`                                                        | Walk towards a place, leave a seat, come up from the rooms under the house                                                                    |
| `openSection`, `pickSection`, `openActivity`, `gamesTab`, `houseTool`, `openAreas`, `addArea` | Open a part of the house from its menus                                                                                                       |
| `openRoomMenu`, `pickRoomItem`, `joinMeeting`                                                 | The ⋯ menu of a room, and the way into the meeting                                                                                            |
| `placeDecorOnce`                                                                              | Places one piece of furniture and waits for the server                                                                                        |
| `openTasks`, `newBoard`, `addCards`, `column`, `titles`, `carry`                              | Task boards. `carry` drags with the mouse                                                                                                     |
| `skipScreenShareOnLinuxWebkit`                                                                | Skips a test that shares a screen where WebKit cannot capture one (Linux)                                                                     |

A house made in a test has the **first map (v1)**, which older houses keep. A real new house has v2: ask for it with
`person(ctx, errors, 'v2')` or `twoInHouse(…, 'v2')`, or for a whole run with `E2E_MAP=v2`. `twoInHouse` takes the ready-made
office wing of a v2 house away first, unless the test asks to keep it.

### Tests that pass every time

Each of these rules comes from something that went wrong once and was hard to find.

- **Wait for what the person sees.** Use assertions that wait by themselves, such as `toBeVisible`, `toContainText` and
  `expect.poll`, and no fixed pauses. WebKit on CI paints only some frames.
- **Do not depend on the day or the hour.** Midnight in Thailand is 17:00 UTC, so a runner's day and the house's day differ
  for seven hours. Take the date from the moment that the test itself made, for example from the message it sent, and not
  from a second look at the clock.
- **Stay within one window of the clock.** Rate limits and counters use windows of one or five minutes. A test that starts at
  the end of a window finishes in the next one. Wait for the next window first when little time is left, as
  [`monitor.test.ts`](../apps/worker/test/monitor.test.ts) does.
- **Set the page's clock only after the house has answered.** Wait for **เชื่อมต่อแล้ว** (Connected), then change the clock. When
  the house answers, the page notes how far its own clock is from the house's, so an earlier change has no effect
  ([`new-year.spec.ts`](../apps/web/e2e/new-year.spec.ts)).
- **Look at a window after a reload.** Each screen fetches its own stylesheet. A rule that several windows need belongs in
  [`apps/web/src/styles/app.css`](../apps/web/src/styles/app.css). Otherwise the window looks right only for somebody who opened
  the other screen earlier in the same visit.
- **A pretend service answers first and tidies up afterwards.** Closing connections can hold a busy runner for seconds, and
  the Worker stops waiting for the media service after 8 seconds ([`fake-sfu.ts`](../apps/web/e2e/fake-sfu.ts)).
- **Give a component test few frames.** A minute and a half of drawn animation takes longer than the 5 seconds one test has.

### Small screens, rotation and on-screen keyboards

This subset checks the main controls from 320×568 to 1360×820 and rotates the viewport during chat, meetings and games.
It simulates keyboard and safe-area insets. Check on physical phones when changing how the app handles browser bars or the on-screen keyboard.

```bash
pnpm e2e '(mobile|responsive)\.spec\.ts$'
E2E_MAP=v2 pnpm e2e '(mobile|responsive)\.spec\.ts$'
```

### Debugging a failing e2e test

1. **Locally:** Playwright keeps the trace of a failed test in `apps/web/test-results/<test>/trace.zip`. Open it with:

   ```bash
   pnpm --filter @tangwong/web exec playwright show-trace test-results/<test>/trace.zip
   ```

   The trace shows every action, the console, the network list and screenshots over time. A test that passes leaves none.
2. **Watch the browser:** add `--headed` to show the browser window, `--debug` to step through, or `--ui` for
   Playwright's UI mode, for example `pnpm e2e e2e/xo.spec.ts --project=chrome --headed`.
3. **In CI:** the failed assertion appears as a note on the pull request and in the log of the shard. The log also says
   whether the second try passed (`flaky`) or failed as well (`failed`).
4. **The trace from CI:** when a shard fails, CI uploads an artifact named `playwright-traces-<shard>`, kept for 7 days.
   Download it from the run's summary page and open it with `show-trace` in the same way.
   - The trace is of the **second** try. CI records nothing during the first one, because recording every frame of the map
     slows WebKit down. When a test passes on the second try and the rest of the shard passes too, there is no artifact.
   - Before the upload, [`scripts/strip-traces.mjs`](../scripts/strip-traces.mjs) removes the image files from the
     traces, and the pictures that a test saved beside them, because LimeZu art may not be redistributed (see
     [`art.en.md`](art.en.md)). The screencast frames stay, so the screenshots over time are still there, but images are
     missing from the DOM snapshots.
   - If removing the images fails, CI uploads no artifact at all. In that case, run the same test locally.
5. The nine-browser and ten-person voice tests record no trace. The nine-browser one prints the step it stopped at
   (`sfu-local step …`), the last commands of each browser and the counters of its pretend service.
6. If a test fails only on WebKit in CI, the cause is often timing. See [Tests that pass every time](#tests-that-pass-every-time)
   and [`games/testing.en.md`](games/testing.en.md).
7. If the same commit fails in a shard that has nothing to do with the change, compare the test with
   [Tests that pass every time](#tests-that-pass-every-time) before you run it again. A second run hides the cause.

## Large calls, house themes, load and phones

Run these checks from the root with the browsers and art installed. Run each browser command separately.

```bash
pnpm e2e e2e/house-theme.spec.ts e2e/mobile-network.spec.ts
pnpm e2e e2e/sfu.spec.ts --project=chrome
TW_LARGE_VOICE=1 pnpm e2e e2e/voice-large.spec.ts --project=chrome
pnpm e2e:sfu
TW_LOCAL_MONITOR=1 E2E_PORT=8796 pnpm e2e e2e/monitor.spec.ts e2e/voice-boundaries.spec.ts --project=chrome
E2E_MAP=v2 pnpm e2e e2e/plan.spec.ts --grep 'office wing'
pnpm load:test
```

The suites behind `TW_LARGE_VOICE`, `TW_LOCAL_SFU` (set by `pnpm e2e:sfu`) and `TW_LOCAL_MONITOR` do not run without their
switch. CI runs each of them on a port of its own ([What CI runs](#what-ci-runs)).

- The ten-person mesh test checks both distant speakers and all eight listeners in a shared room and a meeting. With four microphones it checks 36 paths, then 32 after a listener leaves, then 16 after two speakers mute. The SFU test also requires all 81 audio tracks to stay allocated and bytes and energy to rise on all 72 incoming paths after each camera or screen toggle.
- The theme tests cover owner permissions, immediate updates for other members, reloads and phone layout.
- The local monitor suite starts the Worker with a stand-in for Cloudflare Access. It checks what the `/admin` page shows, the
  switches of an operator, and that a voice link which never connects is reported as missing sound.
- The `office wing` tests with map v2 check the ready-made office of a new house and the place where people arrive.
- `node apps/web/scripts/audio-benchmark.mjs --mobile` compares the browser's microphone processing with the reference
  filter in a slowed-down Chrome. Run `pnpm run wasm:build` first. It uses made-up samples and no microphone, and says
  nothing about the battery or the sound of a real phone.
- The single-browser SFU test exchanges real WebRTC media with two loopback peers and replaces the signalling service.
  `pnpm e2e:sfu` exercises the full Worker and nine independent Chrome profiles with fake microphones. It reserves
  ports 8792 and 8793 (`pnpm e2e:sfu` sets `E2E_PORT=8792`). A test-only entry point redirects the provider
  requests to a local Chrome peer. The test checks eight incoming voices per browser, one outgoing microphone,
  camera and screen sharing changes, direct audio at eight users, and the return to SFU at nine. No Realtime account is needed.
  The fixture re-encodes video for each viewer, so its outgoing test copies are downscaled to limit local CPU use.
  This checks that recipients decode video and receive audio on all 72 paths. It does not measure picture quality
  or the throughput of the Cloudflare service.
- [Load tests](load-test.en.md) measure end-to-end delivery of chat and position updates on local WebSockets.
  [Phone tests](mobile-qa.en.md) distinguish browser emulation from physical devices and independent networks.

### Local verification on 2026-12-13

The development checkout based on `2623f4a` was tested on macOS. All 13 packages passed without the Turbo cache (1,616 Vitest cases and 4 PWA checks). The separate load harness passed 7 checks. The [200-user run](load-test.en.md) covered chat and movement in four houses. The earlier concurrent attempts and the passing separate run are listed there.

The first full Playwright run passed 270 of 286 cases, with 4 failures and 12 skips. The two interrupted Chrome pose cases, a WebKit shared-tab resize and the mobile person card passed on targeted runs. The two WebKit interactions also passed three further runs each. Enabling map v2 exercised ten conditional cases. The locked side-door case passed on both engines after the test aligned the avatar with the doorway. Across these runs 284 distinct project cases passed. Two WebKit entries use Chrome-specific tooling for Push and SFU loopback and were skipped. Only the affected scenarios were rerun after fixes.

The separate `pnpm e2e:sfu --repeat-each=2` run passed twice with nine Chrome profiles, including camera, shared screen, direct audio after one departure and zero media tracks left on the test service after teardown. This local fixture does not test the Cloudflare service, real devices, independent internet connections or mobile network switching.

### Acceptance with a live SFU

Use a disposable house and an isolated test app as described in [deployment](DEPLOY.en.md). With nine distinct
participants in the house call, open `?voicecheck=1` and check for eight rows with `SFU connected` and increasing
audio bytes for active speakers. Repeat inside a room-wide meeting. Check mute, camera, screen sharing, pinning,
private talks, denied room entry, removal and rejoining. A person outside the call must receive no SFU tracks.
Drop to eight and confirm two-way mesh audio resumes. Test a connection loss and recovery on two separate networks.
Record the build, anonymized counts, durations, device types and pass/fail results. Never save credentials, SDP,
network addresses or call recordings. Local runs cannot establish service latency or actual mobile audio quality.

## Listening levels and table invitations

- Check the listener's level at 0%, 50% and 100% in both the mesh and SFU. During a handoff a muted
  participant must stay muted. Switch accounts in the same browser and verify that levels are independent.
  Check erasure with `person-volume.test.ts`, `person-volume-ui.test.tsx` and `privacy-controls.test.tsx` in `apps/web/test`.
- Run `game-invite-many.test.tsx` for the selection, cooldown and capacity rules. The two-browser flow in
  `apps/web/e2e/game-invite.spec.ts` also exercises an actual invitation at the XO table.

## Smoke test

[`scripts/smoke.mjs`](../scripts/smoke.mjs) checks a deployed site, production or a preview. It sends GET requests
only, keeps no cookies and creates nothing, so it is safe to run against production at any time.

```bash
pnpm smoke https://tangwong.biggo-analytics.dev
node scripts/smoke.mjs <url> --expect-tag <commit> --dist apps/web/dist --wait 120
```

| Option                  | Meaning                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `--expect-tag <commit>` | Wait until `/api/health` reports this commit as the version tag                                                                   |
| `--expect-id <id>`      | Wait until `/api/health` reports this Worker version                                                                              |
| `--dist <folder>`       | The page must reference the same assets as this local build (it waits while an older build still answers)                         |
| `--wait <seconds>`      | The longest wait. The default is 120                                                                                              |
| `--edge <url>`          | The public address must answer too: the site itself, or a Cloudflare bot challenge in front of it                                 |
| `--report <file>`       | Write the version, the number of failed checks and the faults of the page itself to a JSON file. CI decides on a rollback with it |

What it checks:

1. `/api/health` answers `ok: true` (and the tag matches, with `--expect-tag`).
2. `/` answers 200, with a Content Security Policy that contains `script-src 'self'` and `frame-ancestors 'none'`, with
   `X-Content-Type-Options: nosniff`, and every `/assets/*.js` and `*.css` file the page references answers 200.
3. With `--dist`, the page references this build’s entry files. The smoke test also fetches every lazy JS and CSS chunk
   and checks its content type so the SPA fallback cannot mask missing assets. Right after a deploy a new file can
   still get the SPA fallback or a 404 at some locations, so such files are asked again until `--wait` runs out (at
   most 60 seconds); with `--wait 0` each file is asked once.
4. `/privacy` (SPA fallback), `/manifest.webmanifest`, `/sw.js`, `/api/me` without a cookie gives `me: null`,
   `/api/auth/providers`, `/api/about`, `/api/health/files` gives a level as a whole number (any level), and an unknown
   API path answers 404. An address that answers 5xx is asked again until the time of point 3 runs out: a Durable Object
   restarts with every new build, and a request that arrives just then fails once.
5. `/_pilot/premade-01.png` is not served as an image. With `--dist`, neither is `/chars/farm/body/Body_2.png`.
6. With `--edge`, the public address answers `/api/health`, or Cloudflare answers with a bot challenge
   (`cf-mitigated: challenge`).

CI and the production monitor run in GitHub's datacenter, which Bot Fight Mode on the `biggo-analytics.dev` zone
challenges with HTTP 403. They therefore check the same Worker at its workers.dev address and pass the public address
as `--edge`, which still proves that DNS, TLS and the edge answer:

```bash
node scripts/smoke.mjs https://tangwong.biggo-analytics-tech.workers.dev --edge https://tangwong.biggo-analytics.dev
```

Exit code 0 means every check passed, 1 means at least one failed, and 2 means the command was used incorrectly.

## What CI runs

The main workflow is [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). It runs for pull requests, for pull
requests in the merge queue, for pushes to `main`, and by hand (Run workflow). The checks required before a merge are
`check`, `e2e` and `dependency-review`. A new push to a pull request cancels its older run. Runs on `main` wait for each
other.

| Job                         | When                                                                      | Steps                                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kernels`                   | Always                                                                    | Build Wasm, run native checks and `workerd` parity tests, time Node benchmarks, then run `load:test` and the [five load scenarios](load-test.en.md) |
| `check`                     | Always                                                                    | The [steps below](#the-check-job), up to 20 minutes                                                                                                 |
| `dependency-review`         | Pull requests only (while the repository is public)                       | Rejects new dependencies with a known vulnerability of moderate severity or higher, or a GPL-2.0, GPL-3.0 or AGPL-3.0 licence                       |
| `e2e shard 1/16` to `16/16` | Alongside `check`, `kernels` and any `dependency-review`                  | The browser files assigned to the shard, after the [extra suites](#the-browser-shards) of some shards. Up to 45 minutes                             |
| `e2e`                       | After the checks and all 16 shards finish                                 | Requires success from `check`, `kernels` and every shard. `dependency-review` must pass for public pull requests and be skipped otherwise           |
| `staging`                   | On `main` after `e2e`, only with the repository variable `ENABLE_STAGING` | Deploys a separate Worker with data of its own and runs the smoke test on it ([`delivery.md`](delivery.md), Thai)                                   |
| `deploy`                    | Push or manual run on `main` after checks and optional staging            | Build → attest provenance → `wrangler deploy` → smoke test against production → check the published app news ([`DEPLOY.en.md`](DEPLOY.en.md))       |

### The check job

1. Look for credentials and unapproved images among the tracked files, then fetch the art. Forks use placeholders.
2. `node scripts/updates.mjs check`: the news file is valid, and a `feat/` or `fix/` branch adds an entry
   ([`updates.en.md`](updates.en.md)).
3. `pnpm audit --prod --audit-level=high`, `node scripts/architecture.mjs` and `pnpm lint`.
4. `pnpm run wasm:build`, then the tests of the [private speech container](#private-speech-container) and of the
   [bridge on the GPU host](#bridge-on-the-gpu-host).
5. `wrangler types --check` with the key names of `.dev.vars.example`, then `pnpm typecheck`.
6. `pnpm test`, which includes the coverage thresholds and the [size budgets](#size-budgets).
7. A dry run of `wrangler deploy` with the web client that step 6 built.
8. `pnpm run recovery:drill`: back up and restore made-up data ([`recovery.md`](recovery.md), Thai).

### The browser shards

Each browser runner checks tracked files for credentials and unapproved images before fetching art. Forks use placeholders.
Playwright reserves up to 26 guest signups per rolling minute from the same loopback address, even across worker replacements. Only timestamps are stored in the run output directory. The Worker limit and HTTP assertions stay in place.
The runner builds Wasm and the web client once. Playwright honors `TW_E2E_PREBUILT=1` only on GitHub Actions.
Extra runs reuse that build with separate Worker ports and storage. Browser jobs never share private art or builds.

| Shard | Extra suite before the assigned files                                               | Port          |
| ----- | ----------------------------------------------------------------------------------- | ------------- |
| 1     | Nine-way SFU, down to a mesh at eight and back (`sfu-local.spec.ts`)                | 8792 and 8793 |
| 2     | Ten-person mesh (`voice-large.spec.ts`)                                             | 8794          |
| 3     | Local Access and missing audio (`monitor.spec.ts`, `voice-boundaries.spec.ts`)      | 8796          |
| 4     | Microphone processing against the reference filter (`audio-benchmark.mjs --mobile`) | None          |
| 7     | The office of a new house on map v2, in both browsers (`plan.spec.ts`)              | 8798          |

`node scripts/e2e-shards.mjs <index>` runs one standard shard (1–16). The [scheduler](../scripts/e2e-shards.mjs)
assigns each file once per browser using [past durations](../scripts/e2e-durations.json) and reserves time for the extra
checks. It uses the browser median for new and renamed files. Shards 1–6 run Chrome only. Shards 7–16 install and run WebKit. On hosted runners with the Azure mirror list, APT tries the Ubuntu archive first and keeps the original mirrors as fallbacks.
WebKit's page process can crash while a page that has just redrawn a picture closes. The WebKit shards therefore save no core dumps: writing one kept the disk busy for half a minute, and the tests after it ran out of time.
Local `pnpm e2e` still builds and runs both browsers by default.

The [timing sample](https://github.com/biggo-analytics/tangwong/actions/runs/53255267334) covers 200 specs in six successful runs. To refresh it after the suite grows, sum the passed Playwright test times in milliseconds per file and browser after the standard shard starts. Take the median across runs. Keep a zero for conditional files and measure the five extra steps separately. Compare job execution times separately from time waiting for a runner.

Running all 16 shards at once requires 16 available runners in addition to the other CI jobs. Each shard repeats setup
and build work, which can increase total runner minutes. If capacity is limited, some shards wait in the queue.

### Size budgets

The [PWA test](../apps/web/scripts/pwa.test.mjs) adds up the JS and CSS of each part after gzip and fails when a part is over
its limit. Measure with **Node 22**, as CI does: the test uses the zlib built into Node, and another version can give another
size for the same files. These are the limits of 2027-01-02. The test is the source of truth.

| Part of the web client                                    | Limit (KiB, gzip) |
| --------------------------------------------------------- | ----------------- |
| First page                                                | 182               |
| Everything a player may download, without the parts below | 743               |
| Lists of the furniture packs                              | 120               |
| 3D office                                                 | 52                |
| Team workspace                                            | 48                |
| Management tools of the team workspace, together          | 18                |
| Task boards: board                                        | 36                |
| Task boards: open card                                    | 24                |
| Task boards: other views                                  | 30                |
| Task boards: windows that are seldom opened               | 30                |
| Task boards: drawing behind a board                       | 5                 |
| From a meeting to a board: lines in the meeting panel     | 5                 |
| From a meeting to a board: window to check the plan       | 10                |
| Sending items to a board, with the pick lists it shares   | 8                 |
| Uploading a file to a card or a leave request             | 1                 |
| Meeting summary                                           | 5                 |
| Transcript export                                         | 2                 |
| Calendar: page                                            | 20                |
| Calendar: forms                                           | 9                 |
| House settings                                            | 8                 |
| Signs of holidays and leave                               | 2                 |
| Moving things by hand, for board views and the calendar   | 3                 |
| Leave requests                                            | 24                |
| House festivals                                           | 22                |
| New Year countdown                                        | 14                |
| Areas beside the house                                    | 14                |
| Welcome tour and the card after being away                | 12                |
| GitHub settings of the chat                               | 8                 |
| Owner tools (roles, co-owner)                             | 5                 |
| Account window                                            | 4                 |
| Settings of notices by e-mail                             | 4                 |
| Plans to meet (นัดวง)                                      | 4                 |
| List of deleted rooms                                     | 2                 |
| Things people use with E, food and drink in the hand      | 4                 |
| Notifications of the Android app                          | 2                 |
| Prices and subscription                                   | 16                |
| Operator monitor (`/admin`)                               | 32                |

Some files have a limit of their own:

| File                        | Limit                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| Table of furniture          | 40 KiB, gzip                                                                               |
| Table of the privacy page   | 12 KiB, gzip                                                                               |
| Catalogue of reactions      | 6 KiB, gzip                                                                                |
| Sheet of the spy game       | 16 KiB                                                                                     |
| Wasm modules of the browser | 48 KiB for the world, 40 KiB for audio, 48 KiB for the dummy hint, 28 KiB for the calendar |
| Microphone processor        | Under 4,096 bytes                                                                          |

- The team workspace itself also counts towards the 743 KiB. Only its four management parts have the extra 18 KiB.
- Every part except the first page and the player's total must stay out of the first HTML and of the list that the service
  worker loads in advance.
- When a limit has to go up, change it in the same pull request and write the reason and the day beside the number
  ([`MAINTAINING.en.md`](MAINTAINING.en.md#size-budgets)).

The `check` job reuses this build for `wrangler deploy --dry-run --outdir dist`. The side door and furniture migration specs
explicitly create v2 houses so the default browser suite covers them too.

### Other workflows

[`.github/workflows/preview.yml`](../.github/workflows/preview.yml) creates a preview for each pull request from a
branch of this repository, then runs the smoke test against it with `--dist apps/web/dist` and checks that the preview takes
anonymous problem reports and refuses faulty ones. The list of all workflows is in [`workflow.en.md`](workflow.en.md#all-workflows).

## Native apps

The tests of a native app run only when that app, its workflow or one of the web files it relies on changes. They are not
required before a merge, so look at the result yourself. The steps and the commands for a computer of your own are in the README of each app (Thai).

| App                                                | Workflow                                          | What it checks                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Mac and iPhone ([README](../apps/apple/README.md)) | [`apple.yml`](../.github/workflows/apple.yml)     | XCTest, the installer, a rehearsal of the updater, an unsigned iPhone archive, and public pages in the Mac app and the iPhone Simulator |
| Android ([README](../apps/android/README.md))      | [`android.yml`](../.github/workflows/android.yml) | JVM tests, the APK, an emulator and Android lint                                                                                        |
| Windows ([README](../apps/windows/README.md))      | [`windows.yml`](../.github/workflows/windows.yml) | Builds the installer, installs the app, checks its rules for links and the public pages in it, and removes it                           |

## Which tests need the art

| Needs the art                                                    | Does not need the art                    |
| ---------------------------------------------------------------- | ---------------------------------------- |
| The `apps/web` tests (unit tests, `vite build` and the PWA test) | `pnpm lint`                              |
| `pnpm e2e`                                                       | `pnpm typecheck`                         |
| `pnpm dev`, `pnpm start`                                         | The tests of the packages in `packages/` |
|                                                                  | The `apps/worker` tests                  |
|                                                                  | `pnpm run wasm:test`, `pnpm load:test`   |
|                                                                  | The native apps                          |
|                                                                  | `pnpm smoke` against a deployed site     |

Without access to the art repository, draw placeholder images first. Every test then runs, including `pnpm e2e`:

```bash
pnpm art --placeholders
pnpm test
```

The tests check behaviour, not looks, so they pass with placeholders. CI does the same for pull requests from forks.
To run only the suites that need no images at all:

```bash
pnpm exec turbo run test --filter='!@tangwong/web'
```

Details are in [`art.en.md`](art.en.md#without-access-to-the-art).

## Testing game modules

Each game is tested in four layers: the rules (unit tests), the module contract (`checkGameModule`), the server (the
Worker), and e2e. The guidance and examples are in [`games/testing.en.md`](games/testing.en.md).

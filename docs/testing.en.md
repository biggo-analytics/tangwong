# Testing

> [ภาษาไทย](testing.md) · English

This document explains every kind of test in TangWong: how to run them all or one file at a time, the coverage
thresholds, what CI runs, how to debug a failing end-to-end test, and which tests need the pixel art. How to write the
tests of a game module is in [`games/testing.en.md`](games/testing.en.md).

## Commands at a glance

Run every command at the repository root.

| Kind                       | Command            | What it does                                                                           | Needs the art              |
| -------------------------- | ------------------ | -------------------------------------------------------------------------------------- | -------------------------- |
| Lint and code style        | `pnpm lint`        | `biome check .` checks lint rules and formatting across the repository                 | No                         |
| Format the code            | `pnpm format`      | `biome format --write .`                                                               | No                         |
| Type check                 | `pnpm typecheck`   | `tsc --noEmit` in every package, through turbo                                         | No                         |
| Unit and integration tests | `pnpm test`        | The `test` script of every package, through turbo, including coverage and the PWA test | Yes (for `apps/web` only)¹ |
| End-to-end                 | `pnpm e2e`         | Playwright in Chrome and WebKit against a real Worker                                  | Yes¹                       |
| Smoke test                 | `pnpm smoke <url>` | Read-only checks of a deployed site                                                    | No                         |
| Project checks             | `pnpm check`       | Architecture, lint, types, tests, recovery drill and e2e                               | Yes¹                       |

¹ Placeholder images are enough: `pnpm art --placeholders` ([Which tests need the art](#which-tests-need-the-art)).

Turbo may replay a cached result when no file changed. To run everything again, add `--force`, for example
`pnpm test --force`.

## Rust and WebAssembly tests

Install [rustup](https://rustup.rs/). The [Worker toolchain file](../apps/worker/rust/rust-toolchain.toml) selects Rust,
`rustfmt`, Clippy and the `wasm32-unknown-unknown` target. The first run may need to download these tools.

- `pnpm run wasm:test` checks formatting, runs native Rust tests and runs Clippy separately from `pnpm test`.
- `pnpm run wasm:build` generates the Wasm module and TypeScript declarations in `apps/worker/src/generated/` for `workerd`.
- The Worker’s `dev`, `test` and `typecheck` scripts build Wasm automatically. So do `pnpm e2e`, `pnpm load`,
  `pnpm run recovery:drill` and `pnpm run build:release` at the repository root.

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
  `apps/web/dist`. Playwright and smoke tests exercise the real build.
- **Web:** the `test` script of `apps/web` runs three steps in order: `vitest run --coverage`, `vite build`, and
  `node --test scripts/pwa.test.mjs`.

The root command also runs `node --test scripts/*.test.mjs`. The art tests use disposable Git repositories.
The Worker capacity test uses five members with ten tabs each in local workerd. It verifies a full house, the
response to one more connection, and recovery after a peer leaves. This measures correctness at the configured
limit. Use a staging environment and representative traffic for throughput and latency measurements.

### Coverage thresholds

The minimums are in each package's config file. If coverage falls below them, `test` fails. The values below are those
of 2026-12-24; the config files are the source of truth.

| Package                        | File                                                                       | lines | functions | statements | branches |
| ------------------------------ | -------------------------------------------------------------------------- | ----- | --------- | ---------- | -------- |
| `packages/*` (all 12 packages) | `packages/<name>/vitest.config.ts`                                         | 90    | 90        | 90         | 85       |
| `apps/worker`                  | [`apps/worker/vitest.config.ts`](../apps/worker/vitest.config.ts)          | 96    | 95        | 92         | 85       |
| `apps/web`                     | [`apps/web/vite.config.ts`](../apps/web/vite.config.ts) (the `test` block) | 45    | 38        | 45         | 34       |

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
```

- Running through `exec vitest` does not turn on coverage, so it never fails on the thresholds.

### PWA test

[`apps/web/scripts/pwa.test.mjs`](../apps/web/scripts/pwa.test.mjs) uses `node:test` to check the build output in
`apps/web/dist` after `vite build`:

- The manifest meets Chrome's installability requirements, and the icon sizes match what it declares.
- `index.html` links the manifest, loads the bundle that registers the service worker, and has no inline script.
- The service worker is versioned, caches the app shell, and never caches `/api/`.
- `_headers` has the expected Content Security Policy and forbids framing the page (`frame-ancestors 'none'`).
- The build has no `_pilot` folder, and `.assetsignore` lists `_pilot` ([`art.en.md`](art.en.md)).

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
  (change it with `E2E_PORT`) with the test variables (`E2E_FAKE_YOUTUBE`, `E2E_FAKE_PUSH`, `E2E_OLD_MAP`), keeping its
  data in `.wrangler/e2e` ([`configuration.en.md`](configuration.en.md)).
- Playwright never reuses a server that is already running, so the port must be free.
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
E2E_PORT=8790 pnpm e2e                           # another port, for example to run two suites at once
E2E_MAP=v2 pnpm e2e                              # every house in this run uses the newest map
```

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

   The trace shows every action, the console, the network list and screenshots over time.
2. **Watch the browser:** add `--headed` to show the browser window, `--debug` to step through, or `--ui` for
   Playwright's UI mode, for example `pnpm e2e e2e/xo.spec.ts --project=chrome --headed`.
3. **In CI:** when a shard fails, CI uploads an artifact named `playwright-traces-<shard>`, kept for 7 days. Download it
   from the run's summary page and open it with `show-trace` in the same way.
   - Before the upload, [`scripts/strip-traces.mjs`](../scripts/strip-traces.mjs) removes the image files from the
     traces, because LimeZu art may not be redistributed (see [`art.en.md`](art.en.md)). The screencast frames stay, so
     the screenshots over time are still there, but images are missing from the DOM snapshots.
   - If removing the images fails, CI uploads no artifact at all. In that case, run the same test locally.
4. If a test fails only on WebKit in CI, the cause is often timing. Use assertions that wait by themselves, such as
   `toContainText`, instead of fixed waits (see [`games/testing.en.md`](games/testing.en.md)).

## Large calls, house themes, load and phones

Run these checks from the root with the browsers and art installed. Run each browser command separately.

```bash
pnpm e2e e2e/house-theme.spec.ts e2e/mobile-network.spec.ts
pnpm e2e e2e/sfu.spec.ts --project=chrome
TW_LARGE_VOICE=1 pnpm e2e e2e/voice-large.spec.ts --project=chrome
pnpm e2e:sfu
pnpm load:test
```

- The ten-person mesh test checks both distant speakers and all eight listeners in a shared room and a meeting. With four microphones it checks 36 paths, then 32 after a listener leaves, then 16 after two speakers mute. The SFU test also requires all 81 audio tracks to stay allocated and bytes and energy to rise on all 72 incoming paths after each camera or screen toggle.
- The theme tests cover owner permissions, immediate updates for other members, reloads and phone layout.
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

| Option                  | Meaning                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `--expect-tag <commit>` | Wait until `/api/health` reports this commit as the version tag                                           |
| `--dist <folder>`       | The page must reference the same assets as this local build (it waits while an older build still answers) |
| `--wait <seconds>`      | The longest wait. The default is 120                                                                      |
| `--edge <url>`          | The public address must answer too: the site itself, or a Cloudflare bot challenge in front of it         |

What it checks:

1. `/api/health` answers `ok: true` (and the tag matches, with `--expect-tag`).
2. `/` answers 200, with a Content Security Policy that contains `script-src 'self'` and `frame-ancestors 'none'`, with
   `X-Content-Type-Options: nosniff`, and every `/assets/*.js` and `*.css` file the page references answers 200.
3. With `--dist`, the page references this build’s entry files. The smoke test also fetches every lazy JS and CSS chunk
   and checks its content type so the SPA fallback cannot mask missing assets. Right after a deploy a new file can
   still get the SPA fallback or a 404 at some locations, so such files are asked again until `--wait` runs out (at
   most 60 seconds); with `--wait 0` each file is asked once.
4. `/privacy` (SPA fallback), `/manifest.webmanifest`, `/sw.js`, `/api/me` without a cookie gives `me: null`,
   `/api/auth/providers`, `/api/about`, and an unknown API path answers 404.
5. `/_pilot/premade-01.png` is not served as an image.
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
`check`, `e2e` and `dependency-review`.

| Job                         | When                                                           | Steps                                                                                                                                                                       |
| --------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kernels`                   | Always                                                         | Build Wasm, run native checks and `workerd` parity tests, time Node benchmarks, then run `load:test` and the [five load scenarios](load-test.en.md)                         |
| `check`                     | Always                                                         | Check tracked files and code → `pnpm run wasm:build` → test speech → check Worker bindings and package types → `pnpm test` → verify bundles and budgets → rehearse recovery |
| `dependency-review`         | Pull requests only (while the repository is public)            | Rejects new dependencies with a known vulnerability of moderate severity or higher, or a GPL or AGPL licence                                                                |
| `e2e shard 1/16` to `16/16` | Alongside `check`, `kernels` and any `dependency-review`       | Shards 1–3 also test nine-way SFU to mesh, a ten-person mesh, and local Access with missing audio respectively. Shard 7 tests v2 office arrivals in both browsers.          |
| `e2e`                       | After the checks and all 16 shards finish                      | Requires success from `check`, `kernels` and every shard. `dependency-review` must pass for public pull requests and be skipped otherwise.                                  |
| `deploy`                    | Push or manual run on `main` after checks and optional staging | Build → attest provenance → `wrangler deploy` → smoke test against production ([`DEPLOY.en.md`](DEPLOY.en.md))                                                              |

Each browser runner checks tracked files for credentials and unapproved images before fetching art. Forks use placeholders.
Playwright reserves up to 26 guest signups per rolling minute from the same loopback address, even across worker replacements. Only timestamps are stored in the run output directory. The Worker limit and HTTP assertions stay in place.
The runner builds Wasm and the web client once. Playwright honors `TW_E2E_PREBUILT=1` only on GitHub Actions.
Extra runs reuse that build with separate Worker ports and storage. Browser jobs never share private art or builds.

`node scripts/e2e-shards.mjs <index>` runs one standard shard (1–16). The [scheduler](../scripts/e2e-shards.mjs)
assigns each file once per browser using [past durations](../scripts/e2e-durations.json) and reserves time for the extra
checks. It uses the browser median for new files. Shards 1–6 run Chrome only. Shards 7–16 install and run WebKit. On hosted runners with the Azure mirror list, APT tries the Ubuntu archive first and keeps the original mirrors as fallbacks.
Local `pnpm e2e` still builds and runs both browsers by default.

Running all 16 shards at once requires 16 available runners in addition to the other CI jobs. Each shard repeats setup
and build work, which can increase total runner minutes. If capacity is limited, some shards wait in the queue.

The [PWA test](../apps/web/scripts/pwa.test.mjs) enforces gzip budgets for JS and CSS of 180 KiB for the initial page, 720 KiB for all player chunks combined, 48 KiB for the optional team workspace loaded on demand, and 32 KiB for the `/admin` monitor (the `Monitor-*` files, which players never load). The `check` job reuses this build for `wrangler deploy --dry-run --outdir dist`. The side door and furniture migration specs explicitly create v2 houses so the default browser suite covers them too. The base team workspace also counts toward the player budget. Only the four management chunks loaded on demand have an additional allowance of 18 KiB combined. Owner tools have a 5 KiB limit, house festivals have 22 KiB and the 3D office has 52 KiB (the `OfficeView-*` files, loaded when someone picks that view). Pricing, subscription and their shared catalogue have a separate 16 KiB combined limit. They must stay out of the initial HTML and the service worker precache.

[`.github/workflows/preview.yml`](../.github/workflows/preview.yml) creates a preview for each pull request from a
branch of this repository, then runs the smoke test against it with `--dist apps/web/dist`.

## Which tests need the art

| Needs the art                                                    | Does not need the art                    |
| ---------------------------------------------------------------- | ---------------------------------------- |
| The `apps/web` tests (unit tests, `vite build` and the PWA test) | `pnpm lint`                              |
| `pnpm e2e`                                                       | `pnpm typecheck`                         |
| `pnpm dev`, `pnpm start`                                         | The tests of the packages in `packages/` |
|                                                                  | The `apps/worker` tests                  |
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

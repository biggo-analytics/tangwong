# TypeScript and Rust in the browser and the Cloudflare Worker

[ภาษาไทย](rust-wasm.md) · [Decision](adr/0034-rust-wasm.en.md) · [Worker routes](../apps/worker/README.md) · [Tests](testing.en.md)

A house still uses the same URL, signed session and v1 messages. The browser and the private speech service do not download the Worker’s Rust module. Wrangler includes the compiled module in the Worker bundle. Each isolate creates its own instance. There is no extra HTTP call or external compute service.

## Follow a request

1. [Hono](../apps/worker/src/index.ts) authenticates the request, checks membership and forwards the server identity to the responsible Durable Object.
2. For a movement, [SpaceDO](../apps/worker/src/space-do.ts) decodes the frame and checks the socket’s movement window. The Rust code computes the recipients and whether a position refresh is needed. At 12 or more peers the Worker sends one list of positions to Rust. A client receives batched frames only if it requested them.
3. For a table, [TableDO](../apps/worker/src/table-do.ts) loads the game through the [server adapter](../apps/worker/src/games-rust.ts). An alarm asks the bot for a decision. The reducer validates it before any state change. The host keeps the random source, ledger, timers and each player’s private view.
4. For speech, the Worker checks the room, active connection, microphone and available quota. Rust checks numeric limits and timestamps. The private service transcribes the audio. The Worker checks access again before saving a result.

## Where changes belong

| Change                                                                                      | Rust source                                                                                                                                                                                         | TypeScript integration and checks                                                                                                            |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Movement, shared screens and room geometry                                                  | [spatial.rs](../apps/worker/rust/src/spatial.rs)                                                                                                                                                    | [Spatial adapter](../apps/worker/src/spatial.ts), [recipient tests](../apps/worker/test/spatial.test.ts)                                     |
| Movement, drawing, throwing, emotes and table frames                                        | [wire.rs](../apps/worker/rust/src/wire.rs)                                                                                                                                                          | [Codec](../apps/worker/src/wire.ts), [protocol comparisons](../apps/worker/test/wire-rust.test.ts)                                           |
| Game decisions and legal moves                                                              | [Games](../apps/worker/rust/src/games.rs), [board search](../apps/worker/rust/src/games/board.rs), [Dummy](../apps/worker/rust/src/games/dummy.rs), [Thai checkers](../apps/worker/rust/src/hos.rs) | [Games](../apps/worker/test/games-rust.test.ts), [checkers](../apps/worker/test/hos.test.ts), [module contract](games/module-contract.en.md) |
| Meeting audio and expiration                                                                | [speech.rs](../apps/worker/rust/src/speech.rs)                                                                                                                                                      | [Speech adapter](../apps/worker/src/meeting-speech.ts), [boundary cases](../apps/worker/test/speech-rust.test.ts)                            |
| Calendars, tasks and automation                                                             | [team.rs](../apps/worker/rust/src/team.rs)                                                                                                                                                          | [Availability](../apps/worker/src/team-availability.ts), [team tests](../apps/worker/test/team-rust.test.ts)                                 |
| SFU capacity, Bangkok time, rate limits, usage, monitor, quotas, chips and image signatures | [numeric.rs](../apps/worker/rust/src/numeric.rs)                                                                                                                                                    | [Bangkok calendar](../apps/worker/src/bangkok.ts), [numeric tests](../apps/worker/test/numeric-rust.test.ts)                                 |

The [TypeScript packages](../packages) remain the source of shared contracts, browser previews, validation schemas and state transitions. Keep Web Crypto, service bindings, socket lifetimes, permissions and SQLite transactions on the Worker side. A new pure rule needs a bounded input and an equivalence test before it replaces a shared implementation.

## Phase 2 boundaries

- [Audience](../apps/worker/rust/src/audience.rs) groups near-chat recipients, pen strokes, clearing a shared screen and SFU routing decisions. TypeScript checks the source, permissions and the active socket, translates room IDs to local numbers and sends the messages. Annotations exclude the drawer. Nearby chat includes the sender. Media stays on the existing WebRTC path.
- [Layout](../apps/worker/rust/src/layout.rs) checks land connectivity, uncovered tiles, wall changes and which office chairs face a desk. The catalog, error messages, plan validation order and browser preview stay in the shared package. Each batch uses one layout snapshot.
- [Boards](../apps/worker/rust/src/games/board.rs) share legal moves, check and material information for a position. Makruk also uses the count facts. [Dummy](../apps/worker/rust/src/games/dummy.rs) checks penalty and layoff rules for a discard. The reducer keeps the original state format, random draws, scoring and viewer permissions.
- [Reports](../apps/worker/rust/src/reports.rs) select up to three standup excerpts per person using topic ranks and capped lengths. TypeScript handles Thai text, duplicate detection and timestamps. Monitor calculations use five-minute counters and the previous hour. Missing windows have no samples.
- [Selection](../apps/worker/rust/src/selection.rs) counts anonymous choices from option masks and filters long shuffled queues using track IDs. Named ballots and small lists use the shared implementation. TypeScript owns the random draw, repeat behavior and visibility of each voter. BankDO keeps account checks and SQLite transactions on the host.

The Worker keeps the short path in TypeScript when copying data costs more than calculating the result. It batches anonymous polls from 160 ballot–option pairs, shuffled queues from 64 tracks and 32 played IDs including the current track, and ledger entries from 32 legs. The monitor checks isolated slow windows directly and batches the history once the number of candidates exceeds one per 16 windows. These thresholds affect execution only.

## Phase 3 boundaries

- **Voice.** [PCM conversion](adr/0035-private-pcm.en.md) is a second Rust module inside the private transcription container. It converts signed, little-endian 16 kHz samples to Float32, then clears both scratch regions. Paxa receives an independent array. The microphone, WebRTC transport and model are unchanged. Build the private module separately with `node apps/speech/build-pcm.mjs` before building the container.
- **Meetings and summaries.** [Meeting calculations](../apps/worker/rust/src/meeting.rs) select one tab per member in session order, apply the original shuffle draws and preferences, round turn times, choose the latest update per member and order blockers by capture time. [Task order](../apps/worker/rust/src/task_order.rs) sorts by owner rank, most recent edit and original SQL id order. Names, IDs and text stay on the host. Lists above 4,096 updates or tasks use the shared reducer or original SQL. The standup preview remains private.
- **Rooms, furniture, walls and doors.** [Geometry checks](../apps/worker/rust/src/layout/checks.rs) cover plot coverage, room overlap, moves, resizing, corridors, occupied tiles and wall placement. The [adapter](../apps/worker/src/layout-rust.ts) uses the cut result to validate wall removal, matches desk furniture in batches and checks [doorways and orphaned doors](../apps/worker/rust/src/layout/doors.rs). The shared package retains the final check for a small item on a desk and a single plot join.
- **Games.** [Chess and Makruk](../apps/worker/rust/src/games/board.rs) calculate the next position, replies and position facts together. Only position facts and moves are reused for other viewers. [Dummy](../apps/worker/rust/src/games/dummy.rs) validates melds and layoffs and calculates scores. [Pok Deng](../apps/worker/rust/src/games/pok.rs) evaluates hands, compares results and calculates points. The host preserves turn validation, Thai messages, hidden hands and escrow.
- **Votes, office and analytics.** [Social views](../packages/protocol/src/social.ts) share choice totals across recipients within one broadcast. Personal selections and restricted data are projected per member. [Bookings](../apps/worker/rust/src/office.rs) check overlap before capacity and insert in stable start-time order. Adjacent times are allowed. [Analytics](../apps/worker/src/metrics.ts) derive totals from the chart cursor, falling back to the original SQL on overflow or unsafe integer sums.

Use [CI comparisons](testing.en.md) to distinguish algorithm changes, fewer queries and fewer cross-language calls from the time spent in Rust. Worker and private speech releases have separate rollback targets.

## Phase 4 boundaries

- **Shared screens and calls.** [Binary pen relays](../apps/worker/src/wire.ts) preserve coordinate bytes and insert the sender’s server-issued ID. Only legacy recipients need JSON. [SFU announcements](../apps/worker/src/sfu.ts) group ready and joining connections across changed rooms in the current synchronous snapshot. Rust always decides SFU eligibility. The host builds messages directly for up to five changed scopes or fewer than 18 sockets. Larger changes use a second Rust pass to group the recipients, including transitions where old rooms disappear. The host checks the sender and scope before publishing.
- **Meetings and presence.** [Report calculations](../apps/worker/src/reports-rust.ts) select speech by capture time, group highlight choices by speaker and check task closures. Text and Slack review remain private. [Presence](../apps/worker/rust/src/presence.rs) counts active media and rooms and finds stale tabs from elapsed times and temporary member numbers. A newer tab shortens the timeout only for a strictly older one. Tabs that never ping survive. Usage spans split at Thai midnight and round each day separately.
- **Layouts and reporting.** [Furniture grouping](../apps/worker/rust/src/layout/groups.rs) reuses a single live snapshot for a pass over multiple rooms. Rebuild after a write or asynchronous table close. [People](../apps/worker/src/people.ts) combines active days across houses and [monitoring](../apps/worker/src/monitor-operations.ts) checks incident windows. Short or sparse reports call the Rust predicates directly. For reports with at least 1,024 bins, the ninth latency candidate triggers batching if at least 512 rows remain. Batches overlap by 12 bins. Keep names, Thai ordering, incident acknowledgements and database writes in TypeScript.
- **Games.** Thai checkers combines the selected path, the next board and replies. Dummy checks grouped melds and layoffs. Pok Deng computes hand facts for the current broadcast. Stumps resolves simultaneous choices. The host still controls randomness, chip transfers, visible cards and messages. Reuse public replies only for the identical board and turn.
- **Team automation.** [Provider comparisons](../apps/worker/src/team-automation.ts) pack one byte per item and reuse the result only during the refresh. A failed check can trigger again on a different head. Incomplete pages cannot establish additions. Access, destination checks, cooldowns and delivery stay with the host.

## Phase 5 boundaries

- **Group calls.** [SFU calculations](../apps/worker/rust/src/sfu.rs) work on temporary numbers for track identity, provider reply order and removals. [The host](../apps/worker/src/sfu.ts) keeps session IDs, SDP, negotiation and stale-source checks. For transcription, SpaceDO looks up one tagged socket and reads its live attachment both before and after inference. It still supports untagged connections.
- **Meeting reports.** [Round selection](../apps/worker/src/reports-rust.ts) retains first appearance, the latest eligible update at the end of the meeting, Bangkok morning status and the owner's completed tasks. Larger inputs retain the ordered host fallback. The Worker keeps names, report text and review decisions.
- **Locks and media.** [Presence](../apps/worker/rust/src/presence.rs) checks locked rooms against one pre-join snapshot. Empty rooms open in their original order. With more than five locks the Worker uses a set of occupied zones from the same snapshot. Media totals use whole intervals while per-day rows round each half at Thai midnight. Long restored sessions use the existing day splitter. SQLite, passes and notifications stay in the Worker.
- **Land.** [Reclamation](../apps/worker/rust/src/layout/reclaim.rs) uses the post-demolition layout, checks obstacles and tests reachability after each candidate removal, newest first. The host applies IDs in order within the transaction and uses shared rules for unsupported inputs. A single plot stays in TypeScript.
- **Scheduling and chat.** [Projections](../apps/worker/src/projections-rust.ts) index availability for a single broadcast. Offline votes still count and each recipient sees only their own choices. The host restricts the SQL sources before paging. Single-source pages use SQL offsets. Multi-source pages use stable order by time, ID and source, with a lookahead row. From offset 128, [SQLite](../apps/worker/src/attachment-page.ts) merges numeric keys with `UNION ALL` before loading payloads. If the combined statement exceeds the binding budget, Rust merges bounded cursor batches. Sparse polls with fewer than 64 votes stay in TypeScript. Only displayed rows become messages.

## Phase 6 — Browser world and room builder

The [browser loader](../apps/web/src/lib/browser-wasm.ts) requests independent world, audio and Dummy hint assets on first use, as described in [ADR 0039](adr/0039-browser-wasm.en.md). Keep generated binaries and declarations under `apps/web/src/lib/generated` out of Git. Rebuild with `pnpm run wasm:build` after changing Rust.

- [Room previews](../apps/web/src/world/builder-rules.ts) use the [same geometry adapter](../packages/protocol/src/layout-wasm.ts) as the Worker. Entering build mode starts the download. The shared TypeScript rules remain available while loading or offline.
- [Free positions](../apps/web/src/world/free-spot.ts) use a floor snapshot for grids of at least 64 points or after the first 24 rescue probes. The page verifies access, collisions and the intended zone. If the live checks reject the first result, Rust supplies up to 32 more candidates. The page rechecks each point, preserves the original tie order and falls back to a full search. Ordinary footsteps stay local.
- [Voice](../apps/web/src/world/hearing.ts) batches repeated partner searches from 12 nearby two-person circles. Audible microphones keep priority. Only extra connections compete for the remaining slots. The page still applies private room, meeting and call rules.

## Phase 7 — Furniture and office activities

- [Furniture](../apps/worker/src/furniture-rust.ts) matches chairs, tables and objects for up to 300 live pieces. Bulk deletion reads one snapshot per synchronous pass and refreshes after closing a game table. Undo reads live furniture after reopening tables, restores floor items before desk items and updates occupancy in order. SQLite writes and permissions remain in SpaceDO.
- [Activities](../apps/worker/src/activity-rust.ts) rank questions and compute personal flags once per broadcast. Offline likes count. Use temporary numbers and preserve the reference path for small or unsupported inputs. Existing booking checks still allow adjacent times. For two or more connections and at least 16 entries, Rust filters expired bookings, help requests and stages. Only recipients in a stage's zone see its questions. Discard serialized frames after each broadcast.

## Phase 8 — Microphone processing

[AudioWorklet](../apps/web/src/lib/speech-mic.mjs) uses Rust to convert 44.1 or 48 kHz input to 16 kHz. The 44.1 kHz path reuses the fractional interpolation weight on each side of the filter. Other rates and sessions that start before Wasm is ready keep the pinned reference filter throughout capture. The page can use Rust to measure the RMS level of each 100 ms packet and convert PCM16 at any input rate. A slow download cannot delay capture. Live WebRTC audio follows its own path.

The [capture code](../apps/web/src/lib/meeting-capture.ts) checks mute and cancellation. The [speech detector](../apps/web/src/lib/capture-audio.ts) adjusts to each microphone’s background level between turns and ignores zeros from a muted input when learning that level. It keeps up to 200 ms before speech. It usually waits for 600 ms of silence before ending a clip. After 6 seconds a 200 ms pause is enough. After 7 seconds the next quiet packet or marked drop in level can end the clip. The limit remains 8 seconds.

- **Cloud** uploads signed little-endian PCM16 without overlapping clips. Each sample counts toward at most one clip.
- **On device** a forced cut during continuous speech carries 200 ms of context into the next clip on the same microphone. The page removes a repeated boundary word only when the exact text and word times place it inside both copies of the overlap. A pause or mute clears pending context.
- **Private feedback** appears in the [capture badge](../apps/web/src/ui/MeetingCapture.tsx) after 8 seconds of digital silence, about 3 seconds of a voice too soft to be sent, or 300 ms of repeated clipping. Digital silence can also mean the user is listening. Listening in a quiet room does not count as a soft voice. These hints stay on the device. The optional voice diagnostics log status changes without samples or transcript text.

Enable local diagnostics with `?voicecheck=1`, then disable them with `?voicecheck=0`. The worklet reports the rate and selected filter. When a monotonic clock is available, each 512-block window reports p95, p99 and the count over the input duration. First playback measures a browser playback event. It cannot establish when sound reaches the listener. Voice coverage tracks expected and missing peers and the duration of gaps. The private [speech benchmark](../apps/speech/benchmark.mjs) reports separate aggregate timings for waiting after validation, PCM decoding and inference, including bursts of four concurrent clients. It records no audio or transcript in the report.

### Other client computations

- The [Dummy hint](../apps/web/src/games/dummy/hint.ts) loads only for a seated player. The solver sees the player's hand and the public pile and melds, checks up to eight pickup positions and keeps the 30,000-node limit. A missing module or rejected frame uses the reference solver. The Worker validates every action independently.
- [House changes](../packages/protocol/src/under-house.ts) update a local collision index after each move. The 2D world reuses light gradients at matching coordinates. The 3D office skips offscreen avatars and reuses stationary geometry.
- Team search reuses tokens only within the current permitted source snapshot. Ranking and expansion still use just the filtered documents. Task boards share counts across a broadcast while selecting roles, subscriptions and visibility for each recipient.

```sh
pnpm run wasm:build
pnpm --filter @tangwong/worker exec vitest run --config scripts/benchmark.config.ts scripts/activity.benchmark.test.ts
node apps/web/scripts/audio-benchmark.mjs --mobile
TW_LARGE_VOICE=1 pnpm e2e e2e/voice-large.spec.ts --project=chrome
pnpm e2e:sfu
```

The activity comparisons include adapter and serialization costs where applicable, excluding SQLite and network latency. The audio benchmark compares identical synthetic samples in Node and Chrome with a Pixel 7 profile and 4× CPU throttling. The browser call tests use simulated microphones and a local SFU fixture.

For [physical device testing](mobile-qa.en.md), use one already authorized Android device on battery with wireless adb. During a steady call with transcription active, run `node scripts/mobile-audio-metrics.mjs 120`. Repeat on the reference and candidate builds with matched speakers, duration, screen brightness and network. Compare multiple alternating runs. The script samples every five seconds. CPU busy percentage, charge (µAh) and energy (µWh) cover the whole device, including screen and background activity. Treat `null` as unavailable. Emulation cannot establish battery savings.

### Android battery measurements with GitHub Actions

Run [Android audio measurement kit](../.github/workflows/android-audio.yml) on `main`. The hosted job checks the
counter math, compares encoded bytes and exercises both audio paths at 44.1 and 48 kHz in desktop Chrome.
Download the `android-battery-lab` artifact from that run within 14 days. It contains a manual workflow pinned
to the verified commit. Run the hosted job again for a newer commit.

1. Install the generated `android-battery-lab.yml` under `.github/workflows/` on the default branch of a private
   lab repository. Restrict the `android-lab` environment and the `tangwong-android-lab` runner group to the trusted
   lab workflow. Keep the device runner inaccessible to public pull requests, following
   [GitHub's runner isolation guidance](https://docs.github.com/en/actions/reference/security/secure-use).
2. Use an isolated Linux runner with the `android-battery` label, rustup, wireless adb and one dedicated,
   authorized Android phone. Set `ANDROID_SERIAL` in the runner service environment. Open Chrome on a blank tab,
   disconnect the charger, keep the display awake and fix brightness, network and background load.
3. Run **Measure Android audio battery use**. Start with 48 kHz, 240 seconds and two pairs (16 minutes).
   Repeat separately at 44.1 kHz. Each pair compares the reference JavaScript pipeline with the shipped filter,
   segmentation and PCM16 choices. The order alternates AB, BA. Inputs are synthetic 100 ms packets in a
   foreground tab. The workload excludes the microphone, audio worklet scheduling, network, calls and inference.
4. Read the private job summary. Each delta is candidate minus reference. The report gives median paired changes in
   µAh/hour, µWh/hour and CPU percentage points across the whole device. A missing metric stays `null`. A stalled
   tab, charging, unequal work or no usable battery delta fails the measurement. Try 480 seconds if the gauge is
   too coarse. Keep results separate from live call observations.

### Local measurements on 25 December 2026

In three Node runs, the median ratios of reference time to optimized time were 7.88× for desk links across 300 pieces and 2.04× for occupancy checks on 200 restores. With 50 peers the ratios were 3.27× for Q&A, 1.46× for signups and 9.98× for preparing office messages. Reusing results contributes to the savings. A deletion of 200 ordinary pieces now uses three batched updates instead of 200 individual updates.

In throttled Chrome, processing a synthetic eight-second clip took 221.29 ms of renderer thread CPU time with the reference functions and 94.75 ms with Wasm at 48 kHz. At 44.1 kHz the times were 203.28 and 179.86 ms. Each number is the median of five paired trials after warmup. This measures the filter, segmentation and PCM16 conversion. It excludes real audio thread scheduling, WebRTC and inference. Physical phone energy use remains unmeasured.

The [first CI comparison](https://github.com/biggo-analytics/tangwong/actions/runs/51797592686/job/160133098954) found different results on the hosted runner. At 48 kHz CPU time fell from 303.59 to 94.95 ms, while at 44.1 kHz it rose from 279 to 326.13 ms. Those results apply to the earlier experimental filter. The benchmark still compares both candidates individually, then measures the selected combination for an eight-second clip.

### Browser comparison on 26 December 2026

The [hosted comparison](https://github.com/biggo-analytics/tangwong/actions/runs/51821631677/job/160209689301) checked identical results before timing. With 300 pieces in Node, checking 300 restore positions took 3.512 ms with repeated scans, 0.157 ms with a cached row index and 0.045 ms with a packed Wasm batch. Building the snapshot raised the latter two to 0.173 and 0.111 ms. The same TypeScript index handles walking, copying and restore previews. Rebuilding it follows the existing decor list and plant growth schedule. The Worker still decides whether a restore succeeds.

In Chrome with 4× CPU throttling, checking 40 doors and 50 people took 34.6 µs per update initially, 15.6 µs with fewer repeated lock checks and 13.1 µs with Wasm. TypeScript won in the smaller scenes. The browser keeps one loop and checks the rights of each person separately.

For an eight-second synthetic clip, writing frames directly to the cloud PCM16 upload reduced median time with the Rust encoder from 2.705 to 1.890 ms and avoided a 500 KiB float buffer. The local model still receives full-precision samples. These timings exclude the network, recognition and real-device energy use.

## Build and maintain

Use Node 22+, the repository’s pnpm and [rustup](https://rustup.rs/). The [toolchain file](../apps/worker/rust/rust-toolchain.toml) selects Rust 1.99.0 and `wasm32-unknown-unknown`. The first setup may download the toolchain. The [build](../apps/worker/scripts/build-wasm.mjs) uses Cargo with the lockfile and offline dependency resolution.

```sh
pnpm install --frozen-lockfile
pnpm run wasm:build
```

- Rebuild after changing Rust during a running development session. The generated `apps/worker/src/generated/kernels.wasm` and `kernels.d.ts` stay out of Git. If an export is missing, check the source, rebuild and inspect the generated declaration.
- The [adapter](../apps/worker/src/wasm.ts) exposes a 64 KiB scratch area. Check lengths before copying, write every input and copy outputs before another call or an `await`. Reacquire views after possible memory growth. Use `DataView` with explicit endianness for multi-byte values, even when the base address is unaligned. Clear temporary private payloads.
- Keep the existing protocol and saved states readable. Compare accepted and rejected inputs, the order of random draws, and visible state against the reference. Include boundaries immediately before, at and after each limit.

## How to read the results

[GitHub Actions](../.github/workflows/ci.yml) runs native Rust tests, Clippy and compiled Wasm comparisons in workerd. The Worker coverage percentage measures instrumented TypeScript. Rust has separate tests. The [Node benchmarks](../apps/worker/scripts/benchmark.config.ts) measure complete adapters against a reference. They discard two warmups, alternate order, verify checksums and report the median of seven runs. The [load harness](load-test.en.md) reports delivery and latency at 10, 20, 30 and 50 peers plus 20 legacy peers. CPU and peak RSS include the runner processes and setup.

The module adds a build step, code to maintain in two languages and data copies at the interface. A faster calculation alone cannot predict end-to-end latency, audio quality or Cloudflare costs. Browser tests use simulated media. See [physical device checks](mobile-qa.en.md) for live audio.

[Release](DEPLOY.en.md) uses the existing Worker. No new binding, secret, Durable Object or database migration is required. For a backend regression follow [manual Worker recovery](adr/0034-rust-wasm.en.md#manual-worker-rollback), verify the restored version and reconnect to an existing house.

## Phase 3 measurements on 24 December 2026

Median reference time divided by the new time, including adapters. Both runs use the same backend. The commits differ only in a camera test. Ratios above 1 mean less time spent on that calculation. These are synthetic workloads. Gains include fewer queries and less repeated work. They do not predict live call quality, request time or Cloudflare cost.

| Workload                                               | [d5ed837](https://github.com/biggo-analytics/tangwong/actions/runs/51543053692) | [45c972b](https://github.com/biggo-analytics/tangwong/actions/runs/51547367924) |
| ------------------------------------------------------ | ------------------------------------------------------------------------------: | ------------------------------------------------------------------------------: |
| PCM conversion at 0.1, 1 and 10 seconds                |                                                             1.50×, 2.34×, 2.38× |                                                             1.69×, 2.18×, 1.47× |
| Loopback HTTP and Paxa at 0.1, 1 and 10 seconds        |                                                             1.25×, 0.91×, 1.08× |                                                             1.33×, 0.97×, 1.07× |
| Roster and speaker order, 8 and 50 people              |                                                                      1.33–1.69× |                                                                      1.45–1.77× |
| Latest updates, 8 and 50 people                        |                                                                    1.00×, 1.08× |                                                                    1.09×, 1.08× |
| Closing summary, 8 and 50 people                       |                                                                    1.40×, 1.28× |                                                                    1.19×, 1.31× |
| Task order including SQLite, 20 and 150 tasks          |                                                                    1.20×, 1.19× |                                                                    1.18×, 1.18× |
| Add, move and resize a room                            |                                                            14.38×, 9.05×, 7.01× |                                                           17.35×, 10.95×, 8.78× |
| Find a loose item and check its placement              |                                                                           2.09× |                                                                           2.13× |
| Corridor, wall addition, wall removal and door toggle  |                                                   2.67×, 25.55×, 2.16×, 101.54× |                                                   2.73×, 24.65×, 2.21×, 102.32× |
| Chess and Makruk special move, replies and three views |                                                                    3.00×, 1.54× |                                                                    4.02×, 2.74× |
| Dummy meld, layoff and knock                           |                                                             1.30×, 1.14×, 1.50× |                                                             1.39×, 1.22×, 1.63× |
| Pok Deng with seven private or revealed views          |                                                                    1.38×, 1.14× |                                                                    1.50×, 1.20× |
| Vote broadcast to 10–50 recipients                     |                                                                      2.77–5.69× |                                                                      2.38–4.69× |
| Insert into 4, 32 or 59 bookings                       |                                                             1.05×, 0.99×, 1.00× |                                                             1.33×, 1.04×, 1.07× |
| Dashboard including SQLite, 1, 24 and 168 hours        |                                                             1.34×, 1.55×, 1.63× |                                                             0.89×, 1.54×, 1.62× |

Booking insertion was close to even on the larger lists. The one-hour dashboard varied and rose from 0.246 to 0.275 ms in the second run. The door toggle on a floor with 40 walls and 20 doors fell from 0.961 to 0.009 ms. Loopback HTTP and Paxa inference varied across three measured pairs per input. In the second run the 1-second clip increased from 100.7 to 104.0 ms while the 10-second clip decreased from 791.2 to 736.8 ms. Synthetic clip equality checks cannot establish real-world transcription accuracy.

## Measured on 30 December 2026 and left in TypeScript

This pass looked for hot TypeScript that would still gain from Rust. It profiled the Worker in local workerd with eight people in a house, a chess and a Makruk table with hard bots, and the map in headless Chromium. Nothing was moved: what is left either waits for SQLite, JSON and sockets, or is too small to pay for the crossing into Wasm.

| Candidate                                      | Measured              | Why it stays                                                                                           |
| ---------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------ |
| A step that seven others see                   | 0.077 ms              | Sending to the sockets takes 40%. Limits, recipients and frames are already in Rust                    |
| A tab that comes back to the house             | 4.5 ms                | SQLite takes about 30%, then the session check, the furniture list and JSON                            |
| A chat line to the whole house                 | 0.46 ms               | SQLite takes 28% and sending 22%. Schema validation takes 9%                                           |
| Applying a chess or Makruk move                | about 0.06 ms a state | 3.9% and 2.7% of the time of the tables. Telling the house takes 33%, and the bots are already in Rust |
| Moving everybody on the map                    | 1.9–5.5 ms per second | The browser spends 53–92 ms per second on compositing and drawing                                      |
| The shape of a walking person in the 3D office | 16.1 µs               | Eight walking people take 0.13 ms of a frame                                                           |

The Worker figures come from 75 to 490 profiler samples a scene, so read them as rough shares. Thai checkers and Dummy tables, WebKit and Firefox were not profiled. The savings of this pass came from doing less work: see the [performance notes](performance.md) (Thai).

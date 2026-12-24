# TypeScript and Rust in the Cloudflare Worker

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

- **Shared screens and calls.** [Binary pen relays](../apps/worker/src/wire.ts) preserve coordinate bytes and insert the sender’s server-issued ID. Only legacy recipients need JSON. [SFU announcements](../apps/worker/src/sfu.ts) group ready and joining connections across changed rooms in the current synchronous snapshot. Single groups and small calls use the direct path. The host checks the sender and scope before publishing.
- **Meetings and presence.** [Report calculations](../apps/worker/src/reports-rust.ts) select speech by capture time, group highlight choices by speaker and check task closures. Text and Slack review remain private. [Presence](../apps/worker/rust/src/presence.rs) counts active media and rooms and finds stale tabs from elapsed times and temporary member numbers. A newer tab shortens the timeout only for a strictly older one. Tabs that never ping survive. Usage spans split at Thai midnight and round each day separately.
- **Layouts and reporting.** [Furniture grouping](../apps/worker/rust/src/layout/groups.rs) reuses a single live snapshot for a pass over multiple rooms. Rebuild after a write or asynchronous table close. [People](../apps/worker/src/people.ts) combines active days across houses and [monitoring](../apps/worker/src/monitor-operations.ts) checks incident windows. Keep names, Thai ordering, incident acknowledgements and database writes in TypeScript.
- **Games.** Thai checkers combines the selected path, the next board and replies. Dummy checks grouped melds and layoffs. Pok Deng computes hand facts for the current broadcast. Stumps resolves simultaneous choices. The host still controls randomness, chip transfers, visible cards and messages. Reuse public replies only for the identical board and turn.
- **Team automation.** [Provider comparisons](../apps/worker/src/team-automation.ts) pack one byte per item and reuse the result only during the refresh. A failed check can trigger again on a different head. Incomplete pages cannot establish additions. Access, destination checks, cooldowns and delivery stay with the host.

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

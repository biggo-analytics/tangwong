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

[GitHub Actions](../.github/workflows/ci.yml) runs native Rust tests, Clippy and compiled Wasm comparisons in workerd. The Worker coverage percentage measures instrumented TypeScript. Rust has separate tests. The [timing comparison](../apps/worker/scripts/benchmark.test.ts) measures a fixed checkers opening and the movement codec including adapter costs. It alternates execution order, discards warmup and reports medians. The [load harness](load-test.en.md) checks actual delivery and p95 latency independently.

The module adds a build step, code to maintain in two languages and data copies at the interface. A faster calculation alone cannot predict end-to-end latency, audio quality or Cloudflare costs. Browser tests use simulated media. See [physical device checks](mobile-qa.en.md) for live audio.

[Release](DEPLOY.en.md) uses the existing Worker. No new binding, secret, Durable Object or database migration is required. For a backend regression follow [manual Worker recovery](adr/0034-rust-wasm.en.md#manual-worker-rollback), verify the restored version and reconnect to an existing house.

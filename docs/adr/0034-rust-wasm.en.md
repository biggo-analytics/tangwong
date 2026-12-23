# ADR 0034 Run Rust WebAssembly in the Worker

[ภาษาไทย](0034-rust-wasm.md)

Proposed · 2026-12-23

## Context

Bot search evaluates many boards. Movement in a busy house requires deciding which peers receive an update. Both computations accept bounded inputs and support repeatable comparisons. Old browser tabs must continue playing, and existing houses must keep their access, data and saved games.

## Decision

The [Worker](../../apps/worker/src/index.ts) calls [Rust](../../apps/worker/rust/src/lib.rs) compiled to WebAssembly within the same isolate. No network request connects the two languages.

| Area                    | Rust                                                                                                           | TypeScript                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| House                   | Distance, room geometry, share visibility, movement windows and recipient selection                            | Protocol zone classification, socket ownership, queue order and delivery                     |
| Binary frames           | Decode movement, pen, emote, throw and table frames and write outgoing relays                                  | Bound inputs before copying, validate schemas and permissions, negotiate client capabilities |
| Games                   | Bot strategy for all eight games, legal moves for Thai checkers, Makruk and chess, and Dummy timeout decisions | Game state, per-viewer redaction, injected RNG and alarms                                    |
| Meetings and team tools | SFU routing decisions and track capacity, free slots, task timers and automation predicates                    | Permission checks around external calls, WebRTC sessions, TURN and speech orchestration      |
| Data                    | Quotas, calendar periods, ledger totals, rate limits, monitoring thresholds and image signatures               | Identity, grandfathered entitlements, transactions and idempotency                           |

Shared TypeScript reducers and contracts keep the browser and Worker in agreement. A full rewrite would duplicate rules and require changing RPC and SQLite transactions. Speech inference stays in its existing container.

## Memory and interface

- The [build script](../../apps/worker/scripts/build-wasm.mjs) uses the pinned toolchain and lockfile. It generates the module and numeric call signatures from the actual binary, and rejects host imports. Build outputs stay out of Git.
- The [adapter](../../apps/worker/src/wasm.ts) provides 64 KiB of shared scratch memory per isolate. Initialize each input, validate lengths and copy outputs before the next call or any await. Use DataView for multi-byte values because the base address can be unaligned.
- Scratch values are little-endian. The v1 network frames remain big-endian. Times use f64 and game adapters preserve the order of RNG draws. Clear the used region after table message conversion, even on malformed frames.
- A missing or incompatible module fails the build. Production does not silently substitute another implementation.

## Verification and recovery

GitHub Actions runs native Rust tests, compares compiled Wasm with TypeScript in workerd and exercises both batched and legacy delivery. A separate nine-browser fixture checks the SFU transition back to eight peers. See [testing](../testing.en.md).

The Node timing comparison includes the Wasm adapter and reports medians after warmup. Timings depend on the runner and cannot establish real audio quality or Cloudflare billing.

Restore the preceding Worker through the [delivery procedure](../delivery.md). No new Durable Object, data migration, protocol version or secret is required.

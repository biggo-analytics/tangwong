# ADR 0034 Run Rust WebAssembly in the Worker

[ภาษาไทย](0034-rust-wasm.md)

- Status: Accepted · 2026-12-24 · Extended by [ADR 0039](0039-browser-wasm.en.md)

## Context

Bot search evaluates many boards. Movement in a busy house requires deciding which peers receive an update. Both computations accept bounded inputs and support repeatable comparisons. Old browser tabs must continue playing, and existing houses must keep their access, data and saved games.

## Decision

The [Worker](../../apps/worker/src/index.ts) calls [Rust](../../apps/worker/rust/src/lib.rs) compiled to WebAssembly within the same isolate. No network request connects the two languages.

| Area                    | Rust                                                                                                                    | TypeScript                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| House                   | Distance, room geometry, share visibility, movement windows and recipient selection                                     | Protocol zone classification, socket ownership, queue order and delivery                     |
| Binary frames           | Decode movement, pen, emote, throw and table frames and write outgoing relays                                           | Bound inputs before copying, validate schemas and permissions, negotiate client capabilities |
| Games                   | Bot strategy for all eight games, legal moves for Thai checkers, Makruk and chess, and Dummy timeout decisions          | Game state, per-viewer redaction, injected RNG and alarms                                    |
| Meetings and team tools | SFU routing and capacity, speech limits, clip timing, retention, standups, free slots, task timers and automation rules | Permission checks around external calls, WebRTC sessions, TURN and speech orchestration      |
| Data                    | Quotas, calendar periods, ledger totals, rate limits, monitoring thresholds and image signatures                        | Identity, grandfathered entitlements, transactions and idempotency                           |

Shared TypeScript reducers and contracts keep the browser and Worker in agreement. A full rewrite would duplicate rules and require changing RPC and SQLite transactions. Speech inference stays in its existing container. The [backend guide](../rust-wasm.en.md) tracks the current implementation.

## Memory and interface

- The [build script](../../apps/worker/scripts/build-wasm.mjs) uses the pinned toolchain and lockfile. It generates the module and numeric call signatures from the actual binary, and rejects host imports. Build outputs stay out of Git.
- The [adapter](../../apps/worker/src/wasm.ts) provides 64 KiB of shared scratch memory per isolate. Initialize each input, validate lengths and copy outputs before the next call or any await. Use DataView for multi-byte values because the base address can be unaligned.
- Numeric arrays exchanged with Rust use little-endian values. Preserve the v1 wire format when copying frame bytes, including big-endian fixed-width fields. Times use f64 and game adapters preserve the order of RNG draws. Clear the used region after table message conversion, even on malformed frames.
- A missing or incompatible module fails the build. Production does not silently substitute another implementation.

## Verification and recovery

GitHub Actions runs native Rust tests, compares compiled Wasm with TypeScript in workerd and exercises both batched and legacy delivery. A separate nine-browser fixture checks the SFU transition back to eight peers. See [testing](../testing.en.md).

The [Node benchmark](../../apps/worker/scripts/benchmark.test.ts) times a seeded hard checkers turn and movement decoding plus relay encoding. It includes the TypeScript adapter and byte copies, alternates execution order, discards two warmup rounds and reports the median of seven rounds per operation. The synchronous clock in `workerd` cannot measure these loops. The benchmark excludes network, storage and alarm delays. It cannot establish audio quality or Cloudflare billing.

### Manual Worker rollback

This change keeps existing Durable Objects, data formats, protocol and secrets. [Automatic rollback covers web-only changes](../delivery.md). A maintainer handles this Worker release.

1. Compare `/api/health` with the `tangwong` deployment history and the last successful smoke report. Check for an intervening deployment or split traffic. Set `PREVIOUS_ID` and `PREVIOUS_SHA` to the previous healthy **Worker version ID** and its commit tag. Fix forward if migrations or secrets are incompatible.
2. Run from the repository root. Verify the account and Worker name before confirming, then check the restored ID and tag.

   ```sh
   pnpm --filter @tangwong/worker exec wrangler deployments list
   pnpm --filter @tangwong/worker exec wrangler rollback "${PREVIOUS_ID:?}" --message "Restore previous healthy Worker"
   node scripts/smoke.mjs https://tangwong.biggo-analytics-tech.workers.dev \
     --edge https://tangwong.biggo-analytics.dev --expect-id "${PREVIOUS_ID:?}" --expect-tag "${PREVIOUS_SHA:?}"
   ```

3. Rolling back code preserves current Durable Object data. Verify house reconnection, meeting audio and a bot turn with test accounts. Fix or revert through a PR before releasing again.

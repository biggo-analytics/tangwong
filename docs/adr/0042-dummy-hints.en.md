# ADR 0042 — Load a separate Dummy hint solver for seated players

[ภาษาไทย](0042-dummy-hints.md)

- Status: Accepted · 2026-12-26

## Context

A turn can require checking the top eight discards and exploring many overlapping melds. The reference solver handles common hands quickly. The costly cases run on the same thread as the table display. The Worker already has a bounded search, but its bots consider fewer discards.

## Decision

Extend [ADR 0039](0039-browser-wasm.en.md) with a fourth build of the Rust crate. Publish a third browser asset with only the scratch pointer and the hint function. Start its download when the player takes a seat. Keep it out of the startup bundle and service worker precache. Use the reference solver immediately while loading, offline or on failure.

The adapter passes one hand and the public pile and melds synchronously. It clears the exchange buffer before returning. Rust checks the card codes, rejects repeated cards and uses the same eight positions, stable ordering and 30,000-node budget as the reference. A completed search with no plan is a valid result. The Worker independently checks actions using the existing rules.

## Consequences

Players who sit down can download up to 48 KiB more. Compare complete plans on seeded games and stress cases in [the parity suite](../../apps/web/test/dummy-hint.test.ts). The release build checks the size and exports. No change to stored data, network messages, bot strategy or permissions. Rolling back the web build restores the previous hint path.

# ADR 0039 — Load world geometry and microphone filters on demand

[ภาษาไทย](0039-browser-wasm.md)

- Status: Accepted · 2026-12-25 · Extended by [ADR 0042](0042-dummy-hints.en.md) and [ADR 0057](0057-house-calendar.en.md)

## Context

Room previews and the Worker must agree as a pointer moves. A large floor search or a crowded voice circle can repeat the same checks many times. Microphone processing has a separate deadline on the audio thread. A download on either path must never delay movement or the first syllable.

## Decision

Build the existing Rust crate three times with separate Cargo features. Keep the [Worker module](0034-rust-wasm.en.md) on the server. Publish two content-addressed assets on the same origin. Exclude both from the initial page and the service worker precache.

- The world module shares the layout checks and adapter with the Worker. It can also search for a free position and rank proximity links. The page checks the live room and access rules on the result. The Worker remains authoritative.
- Speech capture starts compilation alongside worklet registration. If the module is ready, the processor and page instantiate independent memories for the microphone filter and speech packets. Otherwise capture starts with the existing filter. Keep one filter for the whole turn. Calls keep using the existing WebRTC tracks.

## Consequences

No change to stored data, permissions, the v1 protocol or the endpoints receiving speech. Older tabs can still preview layouts and capture speech if an asset disappears. Test both paths against the same inputs and keep the [size and device checks](../rust-wasm.en.md) separate. Rolling back the web build restores its matching assets without a database migration.

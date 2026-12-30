# ADR 0035: Convert PCM inside the private speech container

[ภาษาไทย](0035-private-pcm.md)

- Status: Accepted · 2026-12-24

## Context

The [private speech service](0030-meeting-speech.md) receives PCM16LE clips. Paxa expects Float32 samples and reads them during asynchronous inference. The [public Worker’s Wasm module](0034-rust-wasm.en.md) checks numeric limits and timing. Sending audio into that module would add a copy and expose clip data to shared Worker memory.

## Decision

Run a [separate Rust/Wasm converter](../../apps/speech/pcm.rs) with no host imports inside the existing container. The [Node adapter](../../apps/speech/pcm.mjs) copies each result into a fresh array and clears the used input and output regions in `finally` before inference. This keeps the model’s array independent of later clips. Room access checks, retention and WebRTC routing stay unchanged.

## Consequences

[Build the private module](../DEPLOY.en.md) before the Docker image. The speech service has its own release history. The production image excludes the reference decoder. [CI](../testing.en.md#private-speech-container) checks sample and transcript parity on synthetic inputs and times conversion including copies and clearing separately from loopback requests with the real model. These measurements cannot establish live call quality.

# Private speech Worker

[ภาษาไทย](README.th.md)

`tangwong-speech` turns short clips of Thai speech into text, and passes requests for summaries on to the optional [GPU service](../asr/README.md). It has no public address: only the app's Worker reaches it, through the service binding `SPEECH`. It runs one container with the Paxa PoopeyASR model, which works on an ordinary CPU and needs no network.

The app decides who may speak, read and summarize before it calls this Worker ([`meeting-speech.ts`](../worker/src/meeting-speech.ts), [ADR 0030](../../docs/adr/0030-meeting-speech.md)). This Worker gets no account, no house and no cookie. A clip stays in memory until its answer is sent. Workers Logs are off for the Worker and for the container.

## What happens to a request

```mermaid
flowchart LR
  app["App Worker"] -- "binding SPEECH" --> gw["gateway.mjs"]
  gw -- "clip, or summary" --> gpu["GPU service<br/>(optional)"]
  gw -- "clip, when the GPU service<br/>is not set, busy or silent" --> own["Durable Object Speech<br/>(backend.mjs)"]
  own --> box["Container with<br/>the Paxa model"]
```

| Request            | Body                                                                                                      | Answer                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `GET /health`      | None                                                                                                      | `{"ok":true}` when the container is ready. This request starts the container if it is not running      |
| `POST /transcribe` | `application/octet-stream`: mono 16 kHz PCM16LE, 0.1 to 10 s (3,200 to 320,000 bytes)                     | `{"text":"…"}`                                                                                         |
| `POST /summarize`  | `application/json`, up to 65,536 bytes: numbered passages, and for a task board also its people and cards | Points for a report or proposals for a task board, in the [forms of the GPU service](../asr/README.md) |

Every other path, and every path with a query string, gets 404. A failed request gets `{"ok":false}` with one of these codes:

| Code       | Meaning                                                                    |
| ---------- | -------------------------------------------------------------------------- |
| 400        | The body is not in the right form                                          |
| 413 or 415 | A clip is too long, or has the wrong content type                          |
| 429        | Too many requests at once                                                  |
| 503        | Nothing could answer: the container did not start, or the GPU host is away |

- **A clip goes to the GPU service first** when both secrets below are valid and the request carries `X-Speech-Engine: gpu-v1`. The app sends this header only for pages that name the GPU service to their user. If the service does not answer within 6.5 seconds, or its answer is not in the right form, the same clip goes to the container. An answer from the GPU service carries the same header, so that the release check can tell the two apart.
- **There is one container for the whole site**, with one virtual CPU, 2 GiB of memory and no internet access. It takes eight clips at once and transcribes them one after another. It starts with the first request, which takes up to 8 seconds, and stops after two minutes without one.
- **A summary has no second service.** Without the GPU service the answer is 503, and the app says that the assistant is not ready.
- **Every summary is checked twice.** `gateway.mjs` checks the request before it leaves and the answer before the app sees it. The app then compares each point or proposal with the words it cites.

How many requests each step takes at once, and for how long, is in [Limits and fallback](../asr/README.md#limits-and-fallback).

## Files

| File                                  | Job                                                                                                                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `worker.mjs`                          | Entry point of the Worker, and the Durable Object class `Speech` that owns the container                                                                                                                        |
| `gateway.mjs`                         | Chooses between the GPU service and the container, and checks summaries                                                                                                                                         |
| `backend.mjs`                         | Starts the container, waits until it is ready and passes clips to it                                                                                                                                            |
| `http.mjs`                            | The rules for a clip, shared by the Worker and the container                                                                                                                                                    |
| `main.mjs`, `server.mjs`, `model.mjs` | The Node server in the container. It opens port 8080 when the model is loaded                                                                                                                                   |
| `pcm.rs`, `pcm.mjs`, `build-pcm.mjs`  | The Rust module that converts the samples for the model and clears its buffers after each clip ([ADR 0035](../../docs/adr/0035-private-pcm.en.md)). `build-pcm.mjs` writes `dist/pcm.wasm`, which is not in Git |
| `reference.mjs`, `benchmark.mjs`      | The earlier conversion in JavaScript and the comparison with it. Only the `benchmark` image contains them                                                                                                       |
| `Dockerfile`                          | Downloads the Paxa SDK and the unchanged model weights while the image is built, checks the SHA-256 of the weights and runs the server once with synthetic tones                                                |
| `wrangler.jsonc`                      | Settings of the Worker, the Durable Object and the container                                                                                                                                                    |

The model is by [Paxa Labs](https://huggingface.co/paxalabs/paxa-poopeyasr-50m), under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [`NOTICE.md`](../../NOTICE.md).

## Settings

The Worker runs without any secret. `ASR_GATEWAY_URL` and `ASR_GATEWAY_TOKEN` together turn the GPU service on. What they hold is in the [configuration guide](../../docs/configuration.en.md#the-private-speech-worker), and how to set them is in the [deploy guide](../../docs/DEPLOY.en.md#thai-speech-on-a-gpu-and-pathumma-summaries).

The app uses this Worker only when the binding `SPEECH` exists and the running release has a tag, so there is no transcription under `pnpm dev`, in previews or on staging.

## Tests

From the root of the repository, with the Rust version in [`rust-toolchain.toml`](../worker/rust/rust-toolchain.toml):

```bash
node apps/speech/build-pcm.mjs --check
node --test apps/speech/*.test.mjs
```

The tests replace the container and the GPU service with stand-ins, so they need no model and no network. The tests of the real model in Docker, which CI also runs, are in the [testing guide](../../docs/testing.en.md#private-speech-container). Use synthetic audio only.

## Release

The `deploy` job in [`ci.yml`](../../.github/workflows/ci.yml) releases this Worker before the app, on every merge to `main`. It builds the Rust module, deploys, and sends a synthetic tone of one second through the real binding with [`probe-speech.mjs`](../worker/probe-speech.mjs). If no try succeeds, the release stops and the app stays on its previous version.

To release it by hand, with Docker running and a Cloudflare account that has Containers:

```bash
node apps/speech/build-pcm.mjs
pnpm --filter @tangwong/worker exec wrangler deploy --config ../speech/wrangler.jsonc
pnpm --filter @tangwong/worker exec node probe-speech.mjs
```

Add `SPEECH_PROBE_GPU=1` before the last command to test the GPU service and the Thai summary as well.

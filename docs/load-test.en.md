# Local house load test

[ภาษาไทย](load-test.md)

Run from the repository root with Node 22.12 or later, rustup and the installed workspace dependencies. The root scripts build the Worker’s Wasm module automatically. The harness uses Wrangler's test server, an ephemeral loopback port, temporary SQLite storage and a random session key. It reads the Worker entry point, runtime settings, Durable Objects, migrations and rate limits from `apps/worker/wrangler.jsonc`. It takes no target URL. No artwork, account, deployment or running development server is required.

The first post of the day also updates the sender’s private journal. The harness verifies the recipient and daily counter separately from chat and movement delivery.

```sh
pnpm load:test
pnpm load --houses 2 --peers 10 --seconds 5 --hz 2
pnpm load --houses 4 --peers 25 --hz 2 --spread
pnpm load --houses 2 --peers 50 --hz 2 --spread
pnpm load --spread
pnpm load --legacy
pnpm load
```

- `load:test` checks the CLI, latency units, threshold logic and both movement patterns with real Worker runs.
- `load` defaults to **two houses with 50 guests each for 20 seconds**, plus about three minutes of setup. The Worker limits one IP to 30 new guests per minute. The harness waits 61 seconds between batches. A run with 30 or fewer total guests skips those waits.
- Set `--houses` to 1–4, `--peers` to 2–50 per house (the house limit), `--seconds` to 2–60 and `--hz` to 1–4 movements per second. Run separately from builds, unit tests and browser tests when comparing timings.
- The default stress test sends all movements in a burst every 250 ms. Add `--spread` to stagger movement across up to 20 groups per interval. Comparing four houses of 25 guests with two houses of 50 at the same frequency shows the extra work of sending each position to more people.
- By default clients advertise support for movement batches. Use `--legacy` to compare clients that only understand single movements at the same load.

## What CI checks

The [`kernels` job](../.github/workflows/ci.yml) runs `pnpm run load:test` and then five isolated scenarios in sequence. Each runs one house for five seconds at four moves per guest per second. The targets count deliveries to individual recipients. A single frame can contain several moves.

| Mode       | Guests | Movement deliveries | Whole-house chat deliveries |
| ---------- | ------ | ------------------: | --------------------------: |
| `--spread` | 10     |               1,800 |                          50 |
| `--spread` | 20     |               7,600 |                         100 |
| `--spread` | 30     |              17,400 |                         150 |
| `--spread` | 50     |              49,000 |                         250 |
| `--legacy` | 20     |               7,600 |                         100 |

To reproduce the CI measurements on Linux with GNU time, run the following from the repository root. `load:test` builds Wasm before the direct Node commands.

```sh
pnpm run load:test
for peers in 10 20 30 50; do
  /usr/bin/time -f "spread $peers peers user=%U s system=%S s peakRSS=%M KiB" \
    node apps/worker/scripts/load.mjs --houses 1 --peers "$peers" --seconds 5 --hz 4 --spread
done
/usr/bin/time -f 'legacy 20 peers user=%U s system=%S s peakRSS=%M KiB' \
  node apps/worker/scripts/load.mjs --houses 1 --peers 20 --seconds 5 --hz 4 --legacy
```

GNU time reports user and system CPU seconds and peak RSS in KiB for the harness and its child processes, including setup. The 50-guest case waits 61 seconds during setup before the five-second workload. These process measurements cannot isolate Worker CPU or predict Cloudflare charges.

The spread runs request `bin=1&batch=1`. Ten guests are below the 12-connection threshold for movement batching. The legacy run requests only `bin=1` and sends in bursts. Both use the Rust codecs. To isolate batching at 20 guests, compare `--spread` with `--spread --legacy`. The [12-guest test](../apps/worker/scripts/load.test.mjs) checks that only clients that opted in receive batches.

The load scenarios exercise movement and whole-house chat. The [Node benchmarks](testing.en.md#rust-and-webassembly-tests) measure near-chat and pen recipient selection and SFU routing decisions separately, without WebSocket or media traffic.

## Workload

Every guest creates a profile through the HTTP API. One guest creates each house and its invite. The others join with that invite. The harness opens WebSockets in groups of ten, checking each welcome before starting the timed phase.

By default each guest moves four times a second in the same area as everyone in their house. Once a second one guest per house sends a chat message to the whole house. The sender rotates. Movement goes to every other guest in the house. Chat also goes back to its sender. The harness checks the house, sender and sequence at each recipient so duplicates cannot compensate for missing deliveries. With the defaults it expects **392,000 movement deliveries and 2,000 chat deliveries**.

## Interpreting a run

The JSON report shows counts, p50, p95 and p99 in milliseconds. Join covers the HTTP request through the complete response. Welcome includes the WebSocket upgrade. Chat and movement measure elapsed time from send to each receipt on the same local clock. Delivery rate counts individual copies received per second. The harness allows up to three seconds for outstanding deliveries after the scheduled workload. Late deliveries extend the measured duration up to the last actual receipt.

The `host` field reports available CPUs and the range of one-minute system load averages sampled during the run. `dispatchOverrunMs` records how long the generator ran past the scheduled end. The throughput denominator includes that overrun even when the last deliveries were missing. The deadline stays three seconds after the scheduled end.

`overLimit` counts individual measurements above the relevant threshold directly from the elapsed time. The percentiles use a bounded histogram and can differ slightly at a bucket boundary. `dispatchLagMs` measures lateness at the load generator before it sends a group, with a separate count of delays over 100 ms. This helps diagnose host contention and does not affect the acceptance checks.

`receivedFrames.movement` counts received WebSocket movement frames. `movementBatches` counts the subset containing multiple movements. The harness validates every movement within the batch and measures its latency from its own send time. Compare `receivedFrames.movement` with `latencyMs.move.count` to see how many frames batching saved. `receivedFrames.chat` excludes setup and presence updates. `receivedFrames.journal` counts private journal updates separately. Those updates do not contribute to the reported delivery rate.

| Local acceptance check                     | Threshold |
| ------------------------------------------ | --------- |
| Join and welcome p95, each                 | ≤ 2 s     |
| Chat and movement p95, each                | ≤ 500 ms  |
| Joins, welcomes and chat deliveries        | 100%      |
| Movement deliveries                        | ≥ 99%     |
| Delivery rate relative to target           | ≥ 90%     |
| Unexpected messages, disconnects or errors | 0         |

A setup error, timeout or failed check exits nonzero. Inspect `failures`, counts and tail latency first. To locate saturation, keep the duration fixed and vary guests per house, then vary houses at a fixed size. Watch CPU and memory on the host because the load generator shares it with the Worker.

These thresholds are local regression checks. Capacity on Cloudflare, latency between networks, real-device performance and audio/video through WebRTC or the SFU need separate measurements.

> The measurements below predate [the Rust migration](adr/0034-rust-wasm.en.md). They document batching and host contention. To measure the current Worker, record the commit, host, settings and a fresh JSON report for each run.

## Local results on 2026-12-12

An Apple M1 Pro (8 CPU cores, 32 GiB) ran Node 22.14.0, Wrangler 4.171.0, the load generator and other development jobs including browser tests. This compares the same workload before and after enabling movement batches on the Worker. All three runs used the in-memory position cache, two houses with 50 guests each, 4 Hz and 20 seconds. Every run connected all 100 guests and delivered all 2,000 chat copies.

| Movement mode         | Moves received of 392,000 | Movement frames | Total deliveries/s | Move p95 (ms) | Chat p95 (ms) | Result         |
| --------------------- | ------------------------: | --------------: | -----------------: | ------------: | ------------: | -------------- |
| Single, simultaneous  |                   391,902 |         391,902 |          19,130.36 |      4,276.22 |      4,431.87 | Failed latency |
| Batched, simultaneous |                   392,000 |           8,000 |          19,700.00 |         32.74 |         47.62 | Passed         |
| Batched, staggered    |                   392,000 |          61,400 |          19,690.65 |         35.07 |         15.28 | Passed         |

At full delivery, batching saved 97.96% of the movement frames for simultaneous sends and 84.34% for staggered sends. Before batching, staggered sends at 2 Hz passed the same thresholds for both four houses of 25 and two houses of 50, with movement p95 of 9.95 and 14.85 ms respectively.

Two larger runs used `pnpm load --houses 4 --peers 50 --spread --hz 4 --seconds 60`. All 200 guests connected, and all 12,000 copies of chat messages arrived each time. **Both runs fell below 99% movement delivery**. Only the repeat passed both latency checks.

| Run    | 1-minute host load average sampled during the run | Moves received of 2,352,000 | Movement frames | Total deliveries/s | Move p95 (ms) | Chat p95 (ms) |
| ------ | ------------------------------------------------: | --------------------------: | --------------: | -----------------: | ------------: | ------------: |
| First  |                                            150.02 |          2,143,995 (91.16%) |         191,700 |          35,922.60 |      1,212.42 |      1,088.51 |
| Repeat |                                       72.63–83.88 |          2,237,242 (95.12%) |         164,750 |          37,465.62 |        284.67 |        292.61 |

The generator itself started 195 of 4,800 send groups over 100 ms late on the first run and 177 on the repeat. Neither run isolated the Worker from host contention.

Host contention varied across runs. These are individual local measurements of house movement and chat. They cannot establish a production capacity limit and include no microphone, camera or screen sharing traffic.

## Movement rate limit retest on 2026-12-13

The Worker now accepts up to 10 moves per rolling second and up to three per rolling 200 ms. The previous version required a 100 ms gap between consecutive moves. The load generator retained its 150 ms recovery spacing, the same acceptance thresholds and the same command for 200 guests across four houses.

**This run failed both delivery checks, both latency checks and the throughput check.** All 200 guests connected. Within the measurement window, 1,328,047 of 2,352,000 movement copies arrived (56.46%, 28,699 movement frames) and 7,400 of 12,000 chat copies arrived (61.67%). Movement p95 was 15,933.44 ms and chat p95 was 16,343.04 ms. The report counted 22,257.45 deliveries per scheduled second against the target of 39,400.

Sampled one-minute host load averages reached 191.68–275.64. The generator started 2,776 of 4,800 send groups over 100 ms late, with p95 dispatch lag of 9,125.89 ms. The 60-second schedule and three-second drain allowance could expire before backlogged messages arrived. These counts measure receipts by the end of the run. They cannot distinguish dropped packets from late arrivals or isolate the effect of the rate-limit change.

### Separate run after stopping browser and unit tests

**Passed all checks.** The same 200 guests across four houses sent staggered movement at 4 Hz for 60 seconds with the rolling rate limits. The command and acceptance thresholds stayed the same. The harness now also reports host load and includes any dispatch overrun in its throughput denominator. This run finished dispatch on schedule (0 ms overrun).

| Measurement         |   Received / expected | p50 (ms) | p95 (ms) | p99 (ms) |
| ------------------- | --------------------: | -------: | -------: | -------: |
| Join by invite      |             196 / 196 |    40.58 |    55.58 |    57.50 |
| WebSocket welcome   |             200 / 200 |    62.27 |    75.01 |    76.35 |
| Chat deliveries     |       12,000 / 12,000 |    10.08 |    17.50 |    22.03 |
| Movement deliveries | 2,352,000 / 2,352,000 |    23.95 |    40.64 |    46.62 |

The harness received 39,396.58 copies/s against a target of 39,400 over 60.01 seconds, with 346,000 movement frames, zero errors and no latency samples above threshold. The one-minute load average ranged from 45.42 to 50.90 on eight available CPUs. All 4,800 send groups started within 100 ms of schedule (p95 of 2.04 ms). Retain the earlier failed runs as evidence of sensitivity to host contention. No media streams were part of this workload.

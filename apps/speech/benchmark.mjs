// CI only. One offline CPU model, two isolated loopback endpoints, paired requests and a burst.
// Exclude cold start and data generation. Never print PCM, model output or timings per request.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { TYPE } from './http.mjs';
import { load } from './model.mjs';
import { samples } from './pcm.mjs';
import { reference } from './reference.mjs';
import { server } from './server.mjs';

const clips = [100, 1000, 10000].map((ms) => {
  const bytes = Buffer.alloc(ms * 32);
  for (let i = 0; i < bytes.length / 2; i++) bytes.writeUInt16LE((i * 7919) & 0xffff, 2 * i);
  assert.ok(samples(bytes).every((x, i) => x === bytes.readInt16LE(2 * i) / 32768));
  return { ms, bytes };
});

async function compare(label, pairs, probe, afterWarmup) {
  const js = [];
  const rust = [];
  for (let i = -2; i < pairs; i++) {
    if (i === 0) afterWarmup?.();
    const reverse = i % 2 !== 0;
    const a = await probe(reverse);
    const b = await probe(!reverse);
    assert.ok(a.value === b.value, 'Speech parity mismatch');
    if (i < 0) continue;
    js.push(reverse ? b.ms : a.ms);
    rust.push(reverse ? a.ms : b.ms);
  }
  const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const baseline = median(js);
  const wasm = median(rust);
  console.log(
    `${label} median ms/op, pairs=${pairs}, JS=${baseline.toFixed(6)}, Wasm=${wasm.toFixed(6)}, JS/Wasm=${(baseline / wasm).toFixed(2)}`,
  );
}

for (const { ms, bytes } of clips) {
  const n = Math.floor(8_000_000 / bytes.length);
  await compare(`PCM ${ms} ms incl. copies and cleanup, n=${n}`, 7, (rust) => {
    const decode = rust ? samples : reference;
    let value = 0;
    const start = performance.now();
    for (let i = 0; i < n; i++) {
      const audio = decode(bytes);
      value += audio[i % audio.length];
    }
    return { ms: (performance.now() - start) / n, value };
  });
}

// Only keep running sums. The stage means exclude HTTP reads, response writes
// and time spent waiting for the event loop before the request body is ready.
function stages() {
  let count = 0;
  let queue = 0;
  let decode = 0;
  let inference = 0;
  return {
    now: () => performance.now(),
    record(wait, convert, model) {
      count++;
      queue += wait;
      decode += convert;
      inference += model;
    },
    reset() {
      count = queue = decode = inference = 0;
    },
    report(label, expected) {
      assert.equal(count, expected);
      const mean = (sum) => (sum / count).toFixed(6);
      console.log(
        `${label} stage means ms/op, n=${count}, queue=${mean(queue)}, decode=${mean(decode)}, inference=${mean(inference)}`,
      );
    },
  };
}

const engine = await load();
const timing = [stages(), stages()];
const endpoints = [server(engine, reference, timing[0]), server(engine, samples, timing[1])];
async function transcribe(rust, bytes) {
  const url = `http://127.0.0.1:${endpoints[Number(rust)].address().port}/transcribe`;
  const start = performance.now();
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': TYPE }, body: bytes });
  assert.equal(res.status, 200);
  const { text } = await res.json();
  const elapsed = performance.now() - start;
  assert.equal(typeof text, 'string');
  return { ms: elapsed, value: text };
}

try {
  for (const endpoint of endpoints) {
    endpoint.listen(0, '127.0.0.1');
    await once(endpoint, 'listening');
  }
  for (const { ms, bytes } of clips) {
    const pairs = 3;
    await compare(
      `Loopback HTTP + Paxa CPU ${ms} ms`,
      pairs,
      (rust) => transcribe(rust, bytes),
      () => {
        for (const counter of timing) counter.reset();
      },
    );
    timing[0].report(`JS ${ms} ms`, pairs);
    timing[1].report(`Wasm ${ms} ms`, pairs);
  }

  // Exercise the serialized queue with simultaneous clients on one warm endpoint.
  // End-to-end latency includes time the single-threaded backend cannot accept work.
  const burst = 4;
  const rounds = 3;
  const clip = clips.find(({ ms }) => ms === 1000);
  timing[1].reset();
  let total = 0;
  for (let i = 0; i < rounds; i++) {
    const results = await Promise.all(Array.from({ length: burst }, () => transcribe(true, clip.bytes)));
    assert.ok(
      results.every((result) => result.value === results[0].value),
      'Burst parity mismatch',
    );
    for (const result of results) total += result.ms;
  }
  timing[1].report(`Wasm ${clip.ms} ms, ${burst} concurrent clients`, burst * rounds);
  console.log(`Burst loopback HTTP + Paxa CPU mean ms/op=${(total / (burst * rounds)).toFixed(6)}`);
} finally {
  for (const endpoint of endpoints) endpoint.close();
  engine.dispose();
}

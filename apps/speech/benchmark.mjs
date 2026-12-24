// CI only. One offline CPU model, two isolated loopback endpoints, sequential requests.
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

async function compare(label, pairs, probe) {
  const js = [];
  const rust = [];
  for (let i = -2; i < pairs; i++) {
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

const engine = await load();
const endpoints = [server(engine, reference), server(engine)];
try {
  for (const endpoint of endpoints) {
    endpoint.listen(0, '127.0.0.1');
    await once(endpoint, 'listening');
  }
  for (const { ms, bytes } of clips) {
    await compare(`Loopback HTTP + Paxa CPU ${ms} ms`, 3, async (rust) => {
      const url = `http://127.0.0.1:${endpoints[Number(rust)].address().port}/transcribe`;
      const start = performance.now();
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': TYPE }, body: bytes });
      assert.equal(res.status, 200);
      const { text } = await res.json();
      const elapsed = performance.now() - start;
      assert.equal(typeof text, 'string');
      return { ms: elapsed, value: text };
    });
  }
} finally {
  for (const endpoint of endpoints) endpoint.close();
  engine.dispose();
}

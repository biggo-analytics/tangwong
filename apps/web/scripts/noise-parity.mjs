import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

// Run both processors in an AudioWorklet-like global without browser permissions, Node or network access.
function processor(code, id, processorOptions) {
  let Processor;
  class AudioWorkletProcessor {
    port = {
      postMessage(data) {
        this.sent = data;
      },
      addEventListener(type, handler) {
        if (type === 'message') this.onmessage = handler;
      },
      start() {},
    };
  }
  runInNewContext(code, {
    sampleRate: 48000,
    AudioWorkletProcessor,
    registerProcessor(name, type) {
      assert.equal(name, id);
      Processor = type;
    },
    URL,
    TextDecoder,
    TextEncoder,
    setTimeout,
    setInterval,
    clearInterval,
  });
  return new Processor({ processorOptions });
}

function run(node, input, quanta) {
  const result = new Float32Array(input.length);
  let pos = 0;
  let quantum = 0;
  while (pos < input.length) {
    const end = pos + quanta[quantum++ % quanta.length];
    assert.equal(node.process([[input.subarray(pos, end)]], [[result.subarray(pos, end)]]), true);
    pos = end;
  }
  node.port.onmessage({ data: 'destroy' });
  assert.equal(node.process([], []), false);
  return result;
}

export async function verifyNoise(source, wasmBinary) {
  const sdk = createRequire(import.meta.url).resolve('@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js');
  // vm.Script has no import.meta. Supply the SDK's actual file URL for its unused fetch fallback.
  const original = fs.readFileSync(sdk, 'utf8').replaceAll('import.meta.url', JSON.stringify(pathToFileURL(sdk).href));
  const reference = processor(original, '@sapphi-red/web-noise-suppressor/rnnoise', { wasmBinary, maxChannels: 1 });
  const timeout = AbortSignal.timeout(5000);
  while (!reference.processor) await wait(2, undefined, { signal: timeout });

  // Reproducible signed numeric data across many complete frames and a silent tail. No device or output file.
  const data = new Float32Array(128 * 100);
  let seed = 7;
  for (let i = 0; i < data.length - 2048; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    data[i] = seed / 2147483648;
  }
  const expected = run(reference, data, [128]);
  assert.ok(expected.slice(0, 512).every((value) => value === 0));
  assert.ok(expected.every(Number.isFinite) && expected.some((value) => value !== 0));
  const module = await WebAssembly.compile(wasmBinary);
  for (const sizes of [[128], [1, 32, 64, 127, 256, 480, 1024]]) {
    const node = processor(source, 'tw-rnnoise', { module });
    assert.equal(node.port.sent, 'ready');
    assert.equal(node.process([[]], [[]]), true);
    // Sample-for-sample comparison also catches added/dropped frames and any latency change.
    assert.deepEqual(run(node, data, sizes), expected);
  }
}

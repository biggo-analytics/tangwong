import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

const dist = new URL('../dist/assets/', import.meta.url);
function asset(pattern) {
  const files = readdirSync(dist).filter((file) => pattern.test(file));
  assert.equal(files.length, 1);
  return readFileSync(new URL(files[0], dist));
}
const source = asset(/^speech-mic-[\w-]+\.js$/).toString();
const module = new WebAssembly.Module(asset(/^audio-[\w-]+\.wasm$/));
const entry = createRequire(import.meta.url).resolve('@paxalabs/poopeyasr');
const { resampler } = await import(new URL('microphone.js', pathToFileURL(entry)));

// Run the emitted worklet with transferable buffers. Count calls to the actual compiled
// filter so that silently falling back to the reference cannot satisfy the parity check.
function render(rate, provideModule, input, diagnose = false, performance) {
  let Processor;
  let calls = 0;
  const packets = [];
  runInNewContext(source, {
    sampleRate: rate,
    performance,
    registerProcessor(name, type) {
      assert.equal(name, 'standup-mic');
      Processor = type;
    },
    AudioWorkletProcessor: class {
      port = {
        postMessage(data, transfer = []) {
          packets.push(structuredClone(data, { transfer }));
        },
      };
    },
    WebAssembly: {
      Instance: class {
        constructor(binary) {
          const { exports } = new WebAssembly.Instance(binary);
          this.exports = {
            ...exports,
            audio_resample(n) {
              calls++;
              return exports.audio_resample(n);
            },
          };
        }
      },
    },
  });
  const node = new Processor({ processorOptions: { module: provideModule ? module : undefined, diagnose } });
  for (let i = 0; i < input.length; i += 128) {
    assert.equal(node.process([[input.subarray(i, i + 128)]]), true);
  }
  node.port.onmessage({ data: 'finish' });
  assert.equal(node.process([]), false);
  assert.equal(packets.pop(), null);
  assert.equal(calls, provideModule && (rate === 44100 || rate === 48000) ? Math.ceil(input.length / 128) : 0);
  return packets;
}

for (const rate of [44100, 48000, 32000]) {
  test(`built speech processor matches the pinned filter and partial flush at ${rate} Hz`, () => {
    const input = Float32Array.from({ length: Math.round(rate * 0.23) }, (_, i) => Math.sin(i * 0.7) + Math.sin(i * 2));
    const expected = [];
    resampler(rate, (v) => expected.push(v))(input);
    const chunks = [];
    for (let i = 0; i < expected.length; i += 1600) {
      chunks.push(Float32Array.from(expected.slice(i, i + 1600)));
    }
    assert.equal(chunks.length, 3);
    assert.deepEqual(render(rate, true, input), chunks);
    assert.deepEqual(render(rate, false, input), chunks);
  });
}

test('worklet timing is opt-in and keeps diagnostics separate from speech packets', () => {
  const input = new Float32Array(512 * 128);
  let ticks = 0;
  const clock = { now: () => ticks++ * 3 };
  const packets = render(44100, true, input, false, clock);
  assert.equal(ticks, 0);
  const measured = render(44100, true, input, true, clock);
  assert.deepEqual(measured.shift(), { filterName: 'rust', rate: 44100, timed: true });
  const { times, overBudget } = measured.splice(-2, 1)[0];
  assert.equal(overBudget, 512);
  assert.deepEqual(times, new Float32Array(512).fill(3));
  assert.deepEqual(measured, packets);
  const untimed = render(44100, false, input, true);
  assert.deepEqual(untimed.shift(), { filterName: 'js', rate: 44100, timed: false });
  assert.deepEqual(untimed, packets);
});

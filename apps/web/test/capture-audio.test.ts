import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-expect-error The pinned package exposes this untyped function through the same alias as the worklet.
import { resampler } from 'poopeyasr-resampler';
import { afterEach, expect, it, vi } from 'vitest';
import {
  captureAudio,
  FLUSH,
  HARD_CUT,
  micResampler,
  PRE_ROLL,
  referenceAudio,
  SpeechGate,
} from '../src/lib/capture-audio';

const module = new WebAssembly.Module(readFileSync(join(__dirname, '../src/lib/generated/audio.wasm')));
afterEach(() => vi.unstubAllGlobals());

function signal(length: number) {
  return Float32Array.from({ length }, (_, i) => Math.sin(i * 0.09) + Math.sin(i * 2.4) * 0.1);
}

it.each([44100, 48000])('outputs the exact pinned filter samples across arbitrary quanta at %i Hz', (rate) => {
  const data = signal(rate * 2 + 33);
  const expected: number[] = [];
  const actual: number[] = [];
  const js = resampler(rate, (v: number) => expected.push(Math.fround(v)));
  const wasm = micResampler(module, rate, (v: number) => actual.push(v))!;
  const sizes = [0, 128, 17, 1, 4096, 9999, 256];
  for (let i = 0, step = 0; i < data.length; step++) {
    const part = data.subarray(i, i + sizes[step % sizes.length]!);
    js(part);
    wasm.push(part);
    expect(actual.length).toEqual(expected.length);
    i += part.length;
  }
  wasm.clear();
  expect(actual.length).toBeGreaterThan(31000);
  expect(actual.every((x, i) => Object.is(x, expected[i]))).toBe(true);
});

it('matches every 44.1 kHz sample across 120 seconds of uneven input without resetting the clock', {
  timeout: 30000,
}, () => {
  // Compare one packet at a time, including blocks larger than the fixed-size worklet buffer.
  const expected = new Float32Array(4096);
  const actual = new Float32Array(4096);
  let want = 0;
  let got = 0;
  const js = resampler(44100, (v: number) => {
    expected[want++] = v;
  });
  const rust = micResampler(module, 44100, (v) => {
    actual[got++] = v;
  })!;
  const sizes = [1, 128, 127, 9097, 43, 4096, 179];
  const input = signal(9097);
  let total = 0;
  for (let remaining = 44100 * 120, i = 0; remaining > 0; i++) {
    const packet = input.subarray(0, Math.min(remaining, sizes[i % sizes.length]!));
    got = want = 0;
    js(packet);
    rust.push(packet);
    if (want !== got || got > actual.length) throw Error('Different sample count');
    for (let j = 0; j < got; j++) {
      if (!Object.is(expected[j], actual[j])) throw Error(`Different sample at ${total + j}`);
    }
    total += got;
    remaining -= packet.length;
  }
  rust.clear();
  expect(total).toBe(1919967);
});

it('isolates simultaneous taps and sends other sample rates to the reference resampler', () => {
  expect(micResampler(module, 32000, vi.fn())).toBeUndefined();
  const a: number[] = [];
  const b: number[] = [];
  const first = micResampler(module, 48000, (v: number) => a.push(v))!;
  const second = micResampler(module, 48000, (v: number) => b.push(v))!;
  first.push(signal(128));
  second.push(new Float32Array(128));
  first.clear();
  second.push(new Float32Array(128));
  expect(a.some((v) => !!v)).toBe(true);
  expect(b.length).toBeGreaterThan(a.length);
  expect(b.every((v) => v === 0)).toBe(true);
});

it('matches the reference on silence, soft packets, speech resuming and the 8s cap', () => {
  const kernel = captureAudio(module);
  for (const amplitude of [0, 0.00399999, 0.004, 0.00400001, 0.00799999, 0.008, 0.00800001, 0.9]) {
    for (const n of [0, 1, 97, 1600]) {
      const samples = new Float32Array(n).fill(amplitude);
      for (const active of [false, true]) {
        for (const quiet of [0, 4, 5]) {
          for (const frames of active ? [2, 79, 80] : [1, 3]) {
            expect(kernel.segment(samples, active, quiet, frames)).toBe(
              referenceAudio.segment(samples, active, quiet, frames),
            );
          }
        }
      }
    }
  }
});

it('rounds every PCM half-step exactly as JS, including negative ties, tails and saturation', () => {
  const kernel = captureAudio(module);
  const samples = new Float32Array(128000);
  samples.set([NaN, Infinity, -Infinity, -1, 1, 1.2, -1.2]);
  for (let i = 0; i < 65536; i++) samples[i + 7] = (i - 32768 + 0.5) / 32768;
  const frames = Array.from({ length: 80 }, (_, i) => samples.subarray(i * 1600, (i + 1) * 1600));
  const out = kernel.pcm16(frames, samples.length);
  const second = kernel.pcm16([new Float32Array(1600)], 1600);
  const expected = referenceAudio.pcm16(frames, samples.length);
  expect(Buffer.compare(Buffer.from(out), Buffer.from(expected))).toBe(0);
  expect(new Uint8Array(second).every((v) => !v)).toBe(true);
});

it('writes just the short final packet and leaves any padding silent even after a full packet', () => {
  const full = new Float32Array(1600).fill(0.5);
  const tail = Float32Array.of(-0.5, 1, -1);
  for (const audio of [referenceAudio, captureAudio(module)]) {
    const clip = new DataView(audio.pcm16([full, tail], 1603));
    const padded = new DataView(audio.pcm16([tail], 1600));
    expect(clip.byteLength).toBe(3206);
    expect(clip.getInt16(3198, true)).toBe(16384);
    expect(clip.getInt16(3200, true)).toBe(-16384);
    expect(clip.getInt16(3202, true)).toBe(32767);
    expect(clip.getInt16(3204, true)).toBe(-32768);
    expect(padded.getInt16(0, true)).toBe(-16384);
    expect(new Uint8Array(padded.buffer, 6).every((byte) => !byte)).toBe(true);
  }
});

it('flushes a partial worklet packet once, suppresses discarded audio and falls back for unsupported taps', async () => {
  const messages: (Float32Array | null)[] = [];
  type Processor = {
    port: { onmessage(event: { data: string }): void };
    process(input: Float32Array[][]): boolean;
  };
  let ProcessorClass!: new (options: { processorOptions: { module?: WebAssembly.Module } }) => Processor;
  vi.stubGlobal('registerProcessor', (_name: string, processor: typeof ProcessorClass) => {
    ProcessorClass = processor;
  });
  vi.stubGlobal(
    'AudioWorkletProcessor',
    class {
      port = { postMessage: (message: Float32Array | null) => messages.push(message) };
    },
  );
  // @ts-expect-error Worklet entry point has no TS exports.
  await import('../src/lib/speech-mic.mjs');
  for (const [rate, compiled] of [
    [44100, module],
    [48000, module],
    [32000, module],
    [48000, undefined],
  ] as const) {
    vi.stubGlobal('sampleRate', rate);
    for (const finish of [false, true]) {
      messages.length = 0;
      const processor = new ProcessorClass({ processorOptions: { module: compiled } });
      const samples = signal(Math.floor(rate * 0.15));
      const expected: number[] = [];
      resampler(rate, (v: number) => expected.push(Math.fround(v)))(samples);
      for (let i = 0; i < samples.length; i += 128) {
        expect(processor.process([[samples.subarray(i, i + 128)]])).toBe(true);
      }
      processor.port.onmessage({ data: finish ? 'finish' : 'discard' });
      processor.port.onmessage({ data: 'finish' });
      expect(processor.process([[samples]])).toBe(false);
      expect(messages).toHaveLength(finish ? 3 : 1);
      expect(messages[0]).toEqual(Float32Array.from(expected.slice(0, 1600)));
      if (finish) {
        expect(messages[1]).toEqual(Float32Array.from(expected.slice(1600)));
        expect(messages[2]).toBeNull();
      }
    }
  }
});

it('detects a soft onset within the first packet and isolates simultaneous microphone levels', () => {
  const tone = (amplitude: number) =>
    Float32Array.from({ length: 1600 }, (_, i) => amplitude * Math.sin((i * 2 * Math.PI * 200) / 16000));
  const onset = tone(0.009);
  onset.fill(0, 0, 320);
  for (const audio of [referenceAudio, captureAudio(module)]) {
    const noisy = new SpeechGate();
    const quiet = new SpeechGate();
    expect(audio.segment(tone(0.018), false, 0, 1, noisy)).toBe(PRE_ROLL);
    expect(audio.segment(onset, false, 0, 1, quiet)).toBe(0);
    expect(audio.segment(tone(0.008), true, 3, 10, quiet)).toBe(0);
    expect(audio.segment(tone(0.02), false, 0, 2, noisy)).toBe(PRE_ROLL);
    expect(audio.segment(tone(0.075), false, 0, 3, noisy)).toBe(0);
    expect(audio.segment(tone(0.018), true, 5, 12, noisy)).toBe(FLUSH);
    expect(audio.segment(tone(0.009), true, 0, 80, quiet)).toBe(HARD_CUT);
  }
});

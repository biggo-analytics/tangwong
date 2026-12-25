// From the repo root after wasm:build, run node apps/web/scripts/audio-benchmark.mjs [--mobile].
// Real adapters and pinned reference with synthetic samples. No microphone, network or inference.
// Mobile emulation measures JS/Wasm on a throttled desktop CPU, not device power or audio quality.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { transformWithOxc } from 'vite';

const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const source = readFileSync(new URL('../src/lib/capture-audio.ts', import.meta.url), 'utf8');
const dist = dirname(createRequire(import.meta.url).resolve('@paxalabs/poopeyasr'));
const fixtures = {
  adapter: dataUrl((await transformWithOxc(source, 'capture-audio.ts')).code),
  reference: dataUrl(readFileSync(join(dist, 'microphone.js'))),
  binary: readFileSync(new URL('../src/lib/generated/audio.wasm', import.meta.url)).toString('base64'),
};

async function measure({ adapter, reference, binary }) {
  const { micResampler, captureAudio, referenceAudio, useRustFilter } = await import(adapter);
  const { resampler } = await import(reference);
  const module = await WebAssembly.compile(Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)));
  const kernel = captureAudio(module);
  const results = [];
  const cases = [];
  const median = (a) => a.sort((x, y) => x - y)[3];
  const pair = (name, first, second, repeats) => {
    const times = [[], []];
    for (let round = 0; round < 9; round++) {
      const output = [];
      for (const i of round % 2 ? [1, 0] : [0, 1]) {
        const fn = i ? second : first;
        const start = performance.now();
        for (let n = 0; n < repeats; n++) output[i] = fn();
        if (round >= 2) times[i].push((performance.now() - start) / repeats);
      }
      const [a, b] = output;
      if (!a.length || a.length !== b.length || !a.every((x, i) => Object.is(x, b[i]))) {
        throw Error(`Different outputs for ${name}`);
      }
    }
    return times.map(median);
  };
  const run = (name, referenceFn, wasmFn, repeats) => {
    cases.push([referenceFn, wasmFn]);
    const [js, wasm] = pair(name, referenceFn, wasmFn, repeats);
    results.push({ name, jsMs: +js.toFixed(4), wasmMs: +wasm.toFixed(4), ratio: +(js / wasm).toFixed(2) });
  };
  const samples = (n) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * 0.1) * 0.4 + Math.sin(i * 2.4) * 0.05);
  for (const rate of [44100, 48000]) {
    const buffer = samples(rate);
    const blocks = [];
    for (let i = 0; i < rate; i += 128) blocks.push(buffer.subarray(i, i + 128));
    const filter = (wasm) => {
      const values = new Float32Array(16000);
      let count = 0;
      const emit = (v) => {
        values[count++] = v;
      };
      const push = wasm ? micResampler(module, rate, emit).push : resampler(rate, emit);
      return () => {
        count = 0;
        for (const block of blocks) push(block);
        return values.subarray(0, count);
      };
    };
    run(`1 s of ${rate} Hz input, steady state`, filter(false), filter(true), 2);
  }
  const clip = samples(128000);
  const frames = Array.from({ length: 80 }, (_, i) => clip.slice(i * 1600, (i + 1) * 1600));
  const segment = (audio) => () => frames.map((frame, i) => audio.segment(frame, i !== 0, 0, i + 1));
  const encode = (audio) => () => new Uint8Array(audio.pcm16(frames, clip.length));
  run('80 segmentation decisions', segment(referenceAudio), segment(kernel), 30);
  run('8 s cloud PCM16', encode(referenceAudio), encode(kernel), 10);

  // Previous cloud flush, including the Float32 join, block copies and scratch wipe.
  // Use a separate Wasm instance so both paths start with independent scratch space.
  const { exports: api } = new WebAssembly.Instance(module);
  const input = new Float32Array(api.memory.buffer, api.audio_input(), 4096);
  const pcm = new Uint8Array(api.memory.buffer, api.audio_pcm(), 8192);
  const joined = (wasm) => () => {
    const samples = new Float32Array(clip.length);
    let offset = 0;
    for (const frame of frames) {
      samples.set(frame, offset);
      offset += frame.length;
    }
    if (!wasm) {
      const bytes = new DataView(new ArrayBuffer(samples.length * 2));
      for (let i = 0; i < samples.length; i++) {
        bytes.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), true);
      }
      return new Uint8Array(bytes.buffer);
    }
    const result = new Uint8Array(samples.length * 2);
    try {
      for (let i = 0; i < samples.length; i += 4096) {
        const block = samples.subarray(i, i + 4096);
        input.set(block);
        const bytes = api.audio_encode(block.length);
        result.set(pcm.subarray(0, bytes), i * 2);
      }
      return result;
    } finally {
      input.fill(0);
      pcm.fill(0);
    }
  };
  const cloud = [];
  for (const [name, audio] of [
    ['TS', referenceAudio],
    ['Rust', kernel],
  ]) {
    const [before, after] = pair(name, joined(audio === kernel), encode(audio), 20);
    cloud.push({
      name,
      joinedMs: +before.toFixed(4),
      directMs: +after.toFixed(4),
      ratio: +(before / after).toFixed(3),
      avoidedBytes: clip.byteLength,
    });
  }
  // Match eight seconds of input, 80 speech decisions and one PCM16 conversion per run.
  // Keep the closures in the renderer so module compilation and fixture transfers stay outside the sample.
  function capture(rateIndex, implementation) {
    let total = 0;
    // Time the deployed filter choice here. The individual probes above measure both Rust candidates.
    const filter = useRustFilter(rateIndex === 0 ? 44100 : 48000) ? implementation : 0;
    for (let i = 0; i < 8; i++) total += cases[rateIndex][filter]().length;
    return total + cases[2][implementation]().length + cases[3][implementation]().length;
  }
  return { results, cloud, capture };
}

async function threadTimes(client, suite) {
  await client.send('Performance.enable', { timeDomain: 'threadTicks' });
  const read = async () => {
    const { metrics } = await client.send('Performance.getMetrics');
    return metrics.find((m) => m.name === 'ThreadTime')?.value;
  };
  if ((await read()) === undefined) return console.log('Renderer thread CPU clock unavailable');
  const table = [];
  for (const [rate, hz] of [44100, 48000].entries()) {
    const times = [[], []];
    for (let round = 0; round < 6; round++) {
      const output = [];
      for (const impl of round % 2 ? [1, 0] : [0, 1]) {
        const start = await read();
        output[impl] = await suite.evaluate((s, arg) => s.capture(...arg), [rate, impl]);
        const ms = 1000 * ((await read()) - start);
        if (round) times[impl].push(ms);
      }
      if (!output[0] || output[0] !== output[1]) throw Error('Different capture lengths');
    }
    const [js, selected] = times.map((values) => values.sort((a, b) => a - b)[2]);
    table.push({
      hz,
      jsCpuMs: +js.toFixed(2),
      selectedCpuMs: +selected.toFixed(2),
      ratio: +(js / selected).toFixed(2),
    });
  }
  console.log('Renderer thread CPU ms per synthetic 8 s clip, median of 5 pairs. Excludes actual worklet scheduling.');
  console.table(table);
}

function report({ results, cloud }) {
  console.table(results);
  console.log('8 s cloud PCM16, joined / direct. Byte parity, median of 7 after 2 warmups, ratio > 1 is faster.');
  console.table(cloud);
}

console.log('Node, median of 7 paired runs after 2 warmups, JS / Wasm');
report(await measure(fixtures));
if (process.argv.includes('--mobile')) {
  const { chromium, devices } = await import('@playwright/test');
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
  try {
    const page = await browser.newPage(devices['Pixel 7']);
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    console.log('Chromium Pixel 7 emulation, CPU throttled 4x, same inputs and checks');
    const suite = await page.evaluateHandle(measure, fixtures);
    report(await suite.evaluate(({ results, cloud }) => ({ results, cloud })));
    await threadTimes(client, suite);
  } finally {
    await browser.close();
  }
}

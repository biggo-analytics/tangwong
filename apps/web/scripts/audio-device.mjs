// Run in Actions. --verify uses desktop Chrome and never opens adb or records battery values.
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { compare, plan } from '../../../scripts/mobile-audio-comparison.mjs';
import { parseSample, sample, summarize } from '../../../scripts/mobile-audio-metrics.mjs';
import { fixtures } from './audio-fixtures.mjs';

// Serialized into an empty tab. No real microphone, house, provider account, recording or network request.
async function prepare({ adapter, reference, binary, rate, device }) {
  if (device && !navigator.userAgent.includes('Android')) throw Error('Expected Android Chrome');
  const { micResampler, captureAudio, referenceAudio, useRustFilter, SpeechGate, HARD_CUT } = await import(adapter);
  const { resampler } = await import(reference);
  const module = await WebAssembly.compile(Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)));
  const input = Float32Array.from({ length: rate / 10 }, (_, i) => 0.4 * Math.sin(i * 0.1) + 0.05 * Math.sin(i * 2.4));
  const blocks = [];
  for (let i = 0; i < input.length; i += 128) blocks.push(input.subarray(i, i + 128));

  function pipeline(variant) {
    const selected = variant === 'candidate';
    const audio = selected ? captureAudio(module) : referenceAudio;
    const gate = new SpeechGate();
    const frames = [];
    let frame = new Float32Array(1600);
    let used = 0;
    let bytes;
    const emit = (value) => {
      frame[used++] = value;
      if (used !== frame.length) return;
      frames.push(frame);
      const decision = audio.segment(frame, frames.length > 1, 0, frames.length, gate);
      if (decision !== (frames.length === 80 ? HARD_CUT : 0)) throw Error('Unexpected speech decision');
      if (frames.length === 80) {
        bytes = new Uint8Array(audio.pcm16(frames, 128000));
        frames.length = 0;
      }
      frame = new Float32Array(1600);
      used = 0;
    };
    const push = selected && useRustFilter(rate) ? micResampler(module, rate, emit).push : resampler(rate, emit);
    return () => {
      bytes = undefined;
      for (const block of blocks) push(block);
      return bytes;
    };
  }

  // Warm both paths and compare a complete encoded clip before reading any counters.
  const a = pipeline('reference');
  const b = pipeline('candidate');
  let checked = false;
  for (let i = 0; i < 81; i++) {
    const x = a();
    const y = b();
    if (!!x !== !!y || (x && (x.length !== 256000 || y.length !== x.length || x.some((v, j) => v !== y[j])))) {
      throw Error('PCM mismatch');
    }
    if (x) checked = true;
  }
  if (!checked) throw Error('No clip');
  return async ({ variant, seconds }) => {
    const tick = pipeline(variant);
    const start = performance.now();
    let hidden = document.hidden;
    let clips = 0;
    const changed = () => {
      hidden ||= document.hidden;
    };
    document.addEventListener('visibilitychange', changed);
    try {
      for (let i = 0; i < seconds * 10; i++) {
        const due = start + i * 100;
        if (hidden || performance.now() - due > 500) throw Error('Backgrounded or stalled tab');
        if (tick()) clips++;
        await new Promise((resolve) => setTimeout(resolve, due + 100 - performance.now()));
      }
      if (hidden || performance.now() - start > seconds * 1000 + 500) throw Error('Incomplete workload');
      return clips;
    } finally {
      document.removeEventListener('visibilitychange', changed);
    }
  };
}

function adb(...args) {
  return execFileSync('adb', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 5000 }).trim();
}

function checkDevice() {
  if (process.env.GITHUB_ACTIONS !== 'true' || !process.env.ANDROID_SERIAL) throw Error('Missing lab device');
  if (adb('get-state') !== 'device') throw Error('Device unavailable');
  const hardware = adb('shell', 'getprop ro.kernel.qemu; getprop ro.boot.qemu; getprop ro.hardware');
  if (!hardware || /(^|\s)1(\s|$)|goldfish|ranchu|cuttlefish/i.test(hardware)) throw Error('Emulator');
  const probe = sample();
  if (!probe.discharging || !(probe.charge || probe.chargeCounter || probe.chargeNow || probe.energy)) {
    throw Error('No usable battery gauge');
  }
}

async function trial(suite, variant, seconds, read = sample) {
  const samples = [read()];
  const start = performance.now();
  const workload = suite.evaluate((run, args) => run(args), { variant, seconds });
  // Attach a handler immediately so a hidden tab cannot leave an unhandled rejection during sampling.
  let failed = false;
  workload.catch(() => {
    failed = true;
  });
  for (let i = 5; i < seconds; i += 5) {
    await wait(start + i * 1000 - performance.now());
    if (failed) throw Error('Interrupted workload');
    samples.push(read());
    if (!samples.at(-1).discharging) throw Error('Charging during trial');
  }
  const timeout = new AbortController();
  try {
    const clips = await Promise.race([workload, wait(10000, null, { signal: timeout.signal })]);
    if (!Number.isInteger(clips) || clips < seconds / 8 - 1 || clips > seconds / 8) throw Error('Missing clips');
    const remaining = start + seconds * 1000 - performance.now();
    if (remaining > 0) await wait(Math.ceil(remaining));
    samples.push(read());
    return { variant, clips, elapsedSeconds: (performance.now() - start) / 1000, ...summarize(samples) };
  } finally {
    timeout.abort();
  }
}

async function run() {
  const [mode, hz = '48000', duration = '240', count = '2'] = process.argv.slice(2);
  const device = mode === '--device';
  if (!device && mode !== '--verify') throw Error('Select --device or --verify');
  const seconds = Number(duration);
  const order = plan(Number(count));
  if (!['44100', '48000'].includes(hz) || ![120, 240, 480].includes(seconds)) throw Error('Invalid trial');
  let port;
  let browser;
  let page;
  try {
    if (device) {
      checkDevice();
      port = adb('forward', 'tcp:0', 'localabstract:chrome_devtools_remote');
      if (!/^\d+$/.test(port)) throw Error('Cannot forward Chrome');
      // Focus emulation would hide tab switches from the visibility guard during a battery trial.
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 15000, noDefaults: true });
      page = await browser.contexts()[0].newPage();
    } else {
      browser = await chromium.launch({ channel: 'chrome' });
      page = await browser.newPage();
    }
    await page.bringToFront();
    for (const rate of device ? [Number(hz)] : [44100, 48000]) {
      const suite = await page.evaluateHandle(prepare, { ...fixtures, device, rate });
      if (!device) {
        for (const variant of ['reference', 'candidate']) {
          // Exercise the timer and the counter loop with unavailable gauges. This path must never call adb.
          const result = await trial(suite, variant, 9, () => parseSample('status=Discharging'));
          if (result.clips !== 1 || result.samples !== 3 || result.chargeUsedUAh || result.energyUsedUWh) {
            throw Error('Incomplete verification');
          }
        }
        console.log(`Verified ${rate} Hz PCM parity and timing in desktop Chrome. No battery measurement.`);
        continue;
      }
      const runs = [];
      for (const variant of order) runs.push(await trial(suite, variant, seconds));
      if (!runs.every((r) => r.clips === runs[0].clips)) throw Error('Unequal work');
      const comparison = compare(runs, seconds);
      console.log(JSON.stringify({ workload: 'Synthetic foreground audio processing', rate, runs, comparison }));
      if (!comparison.chargeUAhPerHour && !comparison.energyUWhPerHour) throw Error('No complete battery data');
    }
  } finally {
    await page?.close().catch(() => {});
    await browser?.close().catch(() => {});
    if (port && /^\d+$/.test(port)) adb('forward', '--remove', `tcp:${port}`);
  }
}

run().catch((error) => {
  // Browser and adb errors can contain device identifiers. Only desktop verification may print diagnostics.
  if (process.argv[2] === '--verify') console.error(error);
  else console.error('Measurement failed. Check the dedicated phone, wireless adb, Chrome, foreground and battery.');
  process.exitCode = 1;
});

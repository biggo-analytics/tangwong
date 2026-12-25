// Run during a manually started call on one already-connected Android device.
// Whole-device counters include the display, background apps and adb polling.
// Sampling can miss changes between reads. Compare equal runs under matched conditions.
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

// Filter on-device. Never list devices, print adb output or change battery state.
const query = `
head -n 1 /proc/stat 2>/dev/null
dumpsys battery 2>/dev/null | grep -Ei '^[[:space:]]*(status|charge counter):|updates stopped'
for key in status charge_counter charge_now energy_now; do
  value=$(cat /sys/class/power_supply/battery/$key 2>/dev/null)
  echo "$key=$value"
done`;

export function parseSample(text) {
  const ticks = /^cpu[ \t]+([0-9 \t]+)/m.exec(text)?.[1].trim().split(/\s+/).slice(0, 8).map(Number);
  const status = /^status=(\w+)/m.exec(text)?.[1];
  const service = /^[ \t]*status:[ \t]*(\d+)/im.exec(text)?.[1];
  const discharging =
    !!(status || service) &&
    (!status || status === 'Discharging') &&
    (!service || service === '3') &&
    !/updates stopped/i.test(text);
  const counter = (pattern) => {
    const n = Number(pattern.exec(text)?.[1]);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  };
  return {
    cpu: ticks?.length === 8 && ticks.every(Number.isSafeInteger) ? ticks : null,
    discharging,
    charge: counter(/^[ \t]*charge counter:[ \t]*(\d+)[ \t]*$/im),
    chargeCounter: counter(/^charge_counter=(\d+)$/m),
    chargeNow: counter(/^charge_now=(\d+)$/m),
    energy: counter(/^energy_now=(\d+)$/m),
  };
}

export function summarize(samples) {
  const first = samples[0];
  const last = samples.at(-1);
  // Exclude guest ticks (already counted). Treat idle and I/O wait as non-busy.
  const valid =
    samples.length > 1 && samples.every((s, i) => s.cpu && (!i || s.cpu.every((v, j) => v >= samples[i - 1].cpu[j])));
  const ticks = valid ? last.cpu.map((v, i) => v - first.cpu[i]) : [];
  const total = ticks.reduce((a, b) => a + b, 0);
  const discharging = samples.length > 1 && samples.every((s) => s.discharging);
  function delta(key) {
    if (!discharging || !samples.every((s, i) => s[key] !== null && (!i || s[key] <= samples[i - 1][key]))) return null;
    // A stationary gauge cannot distinguish a short run from a coarse or stale counter.
    return first[key] - last[key] || null;
  }
  return {
    scope: 'whole Android device',
    samples: samples.length,
    cpuBusyPercent: total ? +((100 * (total - ticks[3] - ticks[4])) / total).toFixed(2) : null,
    dischargingAtEverySample: discharging,
    chargeUsedUAh: delta('charge') ?? delta('chargeCounter') ?? delta('chargeNow'),
    energyUsedUWh: delta('energy'),
    note: 'Null means unavailable. Includes the screen, background apps and adb sampling. No per-app or microphone data.',
  };
}

async function run() {
  const seconds = Number(process.argv[2] ?? 120);
  if (!Number.isInteger(seconds) || seconds < 10 || seconds > 3600 || process.argv.length > 3) {
    console.error('Run node scripts/mobile-audio-metrics.mjs [seconds from 10 to 3600]');
    process.exitCode = 1;
    return;
  }
  const sample = () =>
    parseSample(
      execFileSync('adb', ['shell', query], {
        encoding: 'utf8',
        timeout: 5000,
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
  try {
    const samples = [sample()];
    const start = performance.now();
    const end = start + seconds * 1000;
    for (let next = start + 5000; performance.now() < end; next += 5000) {
      await wait(Math.min(next, end) - performance.now());
      samples.push(sample());
    }
    console.log(
      JSON.stringify(
        { elapsedSeconds: +((performance.now() - start) / 1000).toFixed(2), ...summarize(samples) },
        null,
        2,
      ),
    );
  } catch {
    console.error('Measurement unavailable. Requires adb and one connected, authorized Android device.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();

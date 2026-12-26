/** Return the run order for 2–6 adjacent pairs, alternating which variant goes first. */
export function plan(pairs) {
  if (!Number.isInteger(pairs) || pairs < 2 || pairs > 6) throw new RangeError('Expected 2 to 6 pairs');
  const order = [];
  for (let i = 0; i < pairs; i++) {
    if (i % 2) order.push('candidate', 'reference');
    else order.push('reference', 'candidate');
  }
  return order;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const round = (value) => Number(value.toFixed(3));

function metric(runs, key) {
  if (runs.some((r) => r[key] === null)) return null;
  // The validated order gives exactly one of each variant per pair, even on reversed trials.
  const values = (variant) =>
    runs
      .filter((r) => r.variant === variant)
      .map((r) => (key === 'cpuBusyPercent' ? r[key] : (3600 * r[key]) / r.elapsedSeconds));
  const reference = values('reference');
  const candidate = values('candidate');
  const deltas = candidate.map((value, i) => value - reference[i]);
  return {
    referenceMedian: round(median(reference)),
    candidateMedian: round(median(candidate)),
    pairDeltas: deltas.map(round),
    medianDelta: round(median(deltas)),
  };
}

/**
 * Compare whole-device summaries from mobile-audio-metrics.mjs, each tagged with its planned variant.
 * Invalid inputs throw. An unavailable counter disables only that metric across the entire comparison.
 * A charging or unknown battery state invalidates both battery metrics, even if a counter was supplied.
 */
export function compare(runs, seconds) {
  if (!Number.isInteger(seconds) || seconds < 120 || seconds > 900) {
    throw new RangeError('Expected 120 to 900 seconds');
  }
  if (!Array.isArray(runs)) throw new TypeError('Expected an array of runs');
  const order = plan(runs.length / 2);
  const intervals = Math.ceil(seconds / 5);
  for (const [i, variant] of order.entries()) {
    const run = runs[i];
    if (run?.variant !== variant) throw new Error('Run order does not match the paired schedule');
    const { samples, elapsedSeconds, cpuBusyPercent, dischargingAtEverySample } = run;
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < seconds || elapsedSeconds > seconds + 10) {
      throw new RangeError('Unexpected run duration');
    }
    // Allow small timing variations around the initial read and the final five-second interval.
    if (!Number.isInteger(samples) || samples < intervals - 1 || samples > intervals + 2) {
      throw new RangeError('Unexpected sample count');
    }
    if (typeof dischargingAtEverySample !== 'boolean') throw new TypeError('Invalid battery status');
    for (const value of [run.chargeUsedUAh, run.energyUsedUWh]) {
      if (value !== null && (!Number.isSafeInteger(value) || value <= 0)) {
        throw new RangeError('Invalid battery delta');
      }
    }
    if (cpuBusyPercent !== null && (!Number.isFinite(cpuBusyPercent) || cpuBusyPercent < 0 || cpuBusyPercent > 100)) {
      throw new RangeError('Invalid CPU usage');
    }
  }
  const dischargingAtEverySample = runs.every((r) => r.dischargingAtEverySample);
  return {
    scope: 'whole Android device',
    pairs: runs.length / 2,
    seconds,
    dischargingAtEverySample,
    chargeUAhPerHour: dischargingAtEverySample ? metric(runs, 'chargeUsedUAh') : null,
    energyUWhPerHour: dischargingAtEverySample ? metric(runs, 'energyUsedUWh') : null,
    cpuBusyPercent: metric(runs, 'cpuBusyPercent'),
    note: 'Deltas are candidate minus reference. CPU deltas use percentage points. Null means unavailable.',
  };
}

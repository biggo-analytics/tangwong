import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, plan } from './mobile-audio-comparison.mjs';

function fixture(pairs = 2, seconds = 120) {
  return plan(pairs).map((variant) => ({
    variant,
    elapsedSeconds: seconds,
    samples: Math.ceil(seconds / 5) + 1,
    dischargingAtEverySample: true,
    chargeUsedUAh: 120,
    energyUsedUWh: 480,
    cpuBusyPercent: 20,
  }));
}

test('alternates reference-first and candidate-first pairs within the permitted bounds', () => {
  assert.deepEqual(plan(3), ['reference', 'candidate', 'candidate', 'reference', 'reference', 'candidate']);
  assert.equal(compare(fixture(6, 900), 900).pairs, 6);
  for (const count of [1, 7, 2.5, NaN, '2']) assert.throws(() => plan(count), RangeError);
});

test('normalizes by actual time before pairing, with CPU changes in percentage points', () => {
  const runs = fixture();
  Object.assign(runs[1], {
    elapsedSeconds: 125,
    samples: 26,
    chargeUsedUAh: 125,
    energyUsedUWh: 500,
    cpuBusyPercent: 0,
  });
  Object.assign(runs[2], { elapsedSeconds: 130, chargeUsedUAh: 65, energyUsedUWh: 260, cpuBusyPercent: 30 });
  const report = compare(runs, 120);
  assert.equal(report.scope, 'whole Android device');
  assert.equal(report.dischargingAtEverySample, true);
  assert.deepEqual(report.chargeUAhPerHour, {
    referenceMedian: 3600,
    candidateMedian: 2700,
    pairDeltas: [0, -1800],
    medianDelta: -900,
  });
  assert.deepEqual(report.energyUWhPerHour.pairDeltas, [0, -7200]);
  assert.deepEqual(report.cpuBusyPercent.pairDeltas, [-20, 10]);
  assert.equal(report.cpuBusyPercent.medianDelta, -5);
});

test('takes the median of paired changes even when the two separate medians are equal', () => {
  const runs = fixture(3);
  for (const [i, value] of [10, 9, 199, 100, 101, 100].entries()) runs[i].chargeUsedUAh = value;
  const charge = compare(runs, 120).chargeUAhPerHour;
  assert.equal(charge.referenceMedian, charge.candidateMedian);
  assert.deepEqual(charge.pairDeltas, [-30, 2970, -30]);
  assert.equal(charge.medianDelta, -30);
});

test('never drops an incomplete pair or infers energy from charge', () => {
  const runs = fixture();
  runs[2].energyUsedUWh = null;
  const partial = compare(runs, 120);
  assert.equal(partial.energyUWhPerHour, null);
  assert.equal(partial.chargeUAhPerHour.medianDelta, 0);
  runs[1].chargeUsedUAh = null;
  runs[0].cpuBusyPercent = null;
  const missing = compare(runs, 120);
  assert.equal(missing.chargeUAhPerHour, null);
  assert.equal(missing.energyUWhPerHour, null);
  assert.equal(missing.cpuBusyPercent, null);
});

test('an interrupted discharge voids both battery metrics but preserves CPU evidence', () => {
  const runs = fixture();
  runs[3].dischargingAtEverySample = false;
  const report = compare(runs, 120);
  assert.equal(report.dischargingAtEverySample, false);
  assert.equal(report.chargeUAhPerHour, null);
  assert.equal(report.energyUWhPerHour, null);
  assert.equal(report.cpuBusyPercent.referenceMedian, 20);
});

test('rejects malformed, short, sparse and misordered trials', () => {
  for (const seconds of [119, 901, 120.5, '120']) assert.throws(() => compare(fixture(), seconds), RangeError);
  for (const runs of [null, [], fixture().slice(1), Array(4), fixture().slice(0, 2)]) {
    assert.throws(() => compare(runs, 120));
  }
  const repeated = fixture().slice(0, 2);
  assert.throws(() => compare([...repeated, ...repeated], 120), /order/);
  for (const bad of [
    { variant: 'reference' },
    { samples: 22 },
    { samples: 27 },
    { samples: 24.5 },
    { elapsedSeconds: 119.9 },
    { elapsedSeconds: 130.1 },
    { elapsedSeconds: NaN },
    { dischargingAtEverySample: 'true' },
    { chargeUsedUAh: 0 },
    { chargeUsedUAh: -1 },
    { energyUsedUWh: Infinity },
    { energyUsedUWh: undefined },
    { cpuBusyPercent: NaN },
    { cpuBusyPercent: -1 },
    { cpuBusyPercent: 101 },
  ]) {
    const runs = fixture();
    Object.assign(runs[2], bad);
    assert.throws(() => compare(runs, 120));
  }
});

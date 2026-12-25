import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSample, summarize } from './mobile-audio-metrics.mjs';

const base = parseSample('cpu 10 0 5 20 2 1 1 1 5 2\n  status: 3\n  Charge counter: 21000\nenergy_now=50000');
const end = parseSample('cpu 13 0 6 24 3 2 1 1 8 3\n  status: 3\n  Charge counter: 20977\nenergy_now=49920');

test('reports whole-device deltas and excludes guest, idle and I/O wait ticks from busy time', () => {
  const result = summarize([base, end]);
  assert.equal(result.cpuBusyPercent, 50);
  assert.equal(result.chargeUsedUAh, 23);
  assert.equal(result.energyUsedUWh, 80);
  assert.equal(result.dischargingAtEverySample, true);
});

test('rejects charging, ambiguous status and simulated readings even midway through a run', () => {
  for (const state of ['status: 2', 'status=Charging\nstatus: 3', 'UPDATES STOPPED\nstatus: 3', '']) {
    const middle = parseSample(`${state}\nCharge counter: 20980\nenergy_now=49999`);
    const result = summarize([base, middle, end]);
    assert.equal(result.dischargingAtEverySample, false);
    assert.equal(result.chargeUsedUAh, null);
    assert.equal(result.energyUsedUWh, null);
  }
});

test('returns unavailable for blocked, flat, missing or reset counters and never converts charge to energy', () => {
  const a = parseSample('status=Discharging\ncharge_counter=101');
  const b = parseSample('status=Discharging\ncharge_counter=96');
  const result = summarize([a, b]);
  assert.equal(result.cpuBusyPercent, null);
  assert.equal(result.chargeUsedUAh, 5);
  assert.equal(result.energyUsedUWh, null);
  for (const samples of [
    [end, base],
    [base, base],
    [base, parseSample('permission denied'), end],
  ]) {
    const metrics = summarize(samples);
    assert.equal(metrics.cpuBusyPercent, null);
    assert.equal(metrics.chargeUsedUAh, null);
    assert.equal(metrics.energyUsedUWh, null);
  }
  assert.equal(summarize([base, b]).chargeUsedUAh, null);
});

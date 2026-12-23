import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gates, metric, options, relayCount, run } from './load.mjs';

test('bounded local scenarios only, no remote target or excessive house sizes', () => {
  assert.deepEqual(options([]), { houses: 2, peers: 50, seconds: 20, hz: 4, spread: false, legacy: false });
  assert.deepEqual(options(['--houses', '1', '--peers', '2', '--seconds', '60', '--hz', '2', '--spread', '--legacy']), {
    houses: 1,
    peers: 2,
    seconds: 60,
    hz: 2,
    spread: true,
    legacy: true,
  });
  for (const args of [
    ['--houses', '5'],
    ['--houses', '0'],
    ['--peers', '51'],
    ['--peers', '1'],
    ['--seconds', '-1'],
    ['--seconds', '60.5'],
    ['--seconds', '61'],
    ['--hz', '5'],
    ['--hz', '0'],
    ['--hz', '2.5'],
    ['--url', 'https://example.invalid'],
    ['https://example.invalid'],
  ])
    assert.throws(() => options(args));
});

test('a batch must contain 2–49 complete movement relays and only be sent to clients that opted in', () => {
  const frame = Buffer.from([1, 0, 2, 1, 0, 0, 1, 3]);
  const batch = (n) => Buffer.concat([Buffer.from([10]), ...Array(n).fill(frame)]);
  assert.equal(relayCount(frame), 1);
  assert.equal(relayCount(frame, true), 1);
  assert.equal(relayCount(batch(2)), 2);
  assert.equal(relayCount(batch(49)), 49);
  for (const size of [0, 1, 50]) assert.equal(relayCount(batch(size)), 0);
  assert.equal(relayCount(batch(4), true), 0);
  assert.equal(relayCount(batch(4).subarray(0, 30)), 0);
  const wrong = batch(4);
  wrong[9] = 10;
  assert.equal(relayCount(wrong), 0);
});

test('histogram converts microseconds back to milliseconds and counts raw delays independently', () => {
  const m = metric(500);
  for (let i = 0; i < 94; i++) m.add(1000, 1001);
  m.add(1000, 1500.01);
  for (let i = 0; i < 5; i++) m.add(1000, 5000);
  const summary = m.summary();
  assert.equal(summary.count, 100);
  assert.equal(summary.overLimit, 6);
  assert.equal(summary.p50, 1);
  assert.ok(summary.p95 >= 500 && summary.p95 < 501);
  assert.ok(summary.p99 >= 4000 && summary.p99 < 4005);
});

test('latency, throughput, completeness and error gates are independent', () => {
  const report = {
    houses: 2,
    users: 100,
    expected: { chat: 100, move: 1000 },
    latencyMs: {
      join: { p95: 2000, count: 98 },
      welcome: { p95: 2000, count: 100 },
      chat: { p95: 500, count: 100 },
      move: { p95: 500, count: 990 },
    },
    errors: 0,
    targetPerSecond: 1000,
    deliveredPerSecond: 900,
  };
  assert.deepEqual(gates(report), []);
  for (const metric of Object.values(report.latencyMs)) {
    metric.p95++;
    assert.equal(gates(report).length, 1);
    metric.p95--;
  }
  for (const key of ['join', 'welcome', 'chat', 'move']) {
    report.latencyMs[key].count--;
    assert.equal(gates(report).length, 1);
    report.latencyMs[key].count++;
  }
  assert.equal(gates({ ...report, errors: 1 }).length, 1);
  assert.equal(gates({ ...report, deliveredPerSecond: 899 }).length, 1);
});

test('two isolated houses deliver every expected chat and every move only to other peers', {
  timeout: 60_000,
}, async () => {
  const report = await run({ houses: 2, peers: 4, seconds: 2 });
  assert.deepEqual(report.failures, []);
  assert.equal(report.errors, 0);
  assert.equal(report.users, 8);
  assert.ok(report.host.cpus >= 1);
  assert.ok(report.host.maxLoad1m >= report.host.minLoad1m);
  assert.ok(report.dispatchOverrunMs >= 0);
  assert.ok(report.elapsedSeconds >= report.seconds + report.dispatchOverrunMs / 1000 - 0.01);
  assert.equal(report.latencyMs.join.count, 6);
  assert.equal(report.latencyMs.welcome.count, 8);
  assert.equal(report.latencyMs.chat.count, 16);
  assert.equal(report.latencyMs.move.count, 192);
  assert.equal(report.targetPerSecond, 104);
  assert.equal(report.dispatchLagMs.count, 8);
  assert.deepEqual(report.receivedFrames, { chat: 16, journal: 4, movement: 192, movementBatches: 0 });
});

test('large houses reduce movement frames only when clients opt in', { timeout: 90_000 }, async () => {
  for (const legacy of [false, true]) {
    const report = await run({ houses: 1, peers: 12, seconds: 2, legacy });
    assert.deepEqual(report.failures, []);
    assert.equal(report.latencyMs.move.count, 1056);
    assert.equal(report.receivedFrames.journal, 2);
    assert.equal(report.receivedFrames.movementBatches > 0, !legacy);
    assert.equal(report.receivedFrames.movement < 1056, !legacy);
  }
});

test('spreading movement changes timing and retains every expected delivery', { timeout: 60_000 }, async () => {
  const report = await run({ houses: 1, peers: 5, seconds: 2, hz: 2, spread: true });
  assert.deepEqual(report.failures, []);
  assert.equal(report.latencyMs.chat.count, 10);
  assert.equal(report.latencyMs.move.count, 80);
  assert.equal(report.dispatchLagMs.count, 20);
  assert.equal(report.targetPerSecond, 45);
});

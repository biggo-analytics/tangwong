import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latency, options, pool, reads } from './capacity.mjs';

test('only bounded load presets and the fixed local origin are accepted', () => {
  assert.deepEqual(options([]), { clients: [100], liveTabs: 100, concurrency: 32, maxP95: undefined });
  assert.deepEqual(options(['--clients=100,1000,10000', '--live-tabs=1000', '--concurrency=64', '--max-p95-ms=400']), {
    clients: [100, 1000, 10000],
    liveTabs: 1000,
    concurrency: 64,
    maxP95: 400,
  });
  for (const arg of [
    '--clients=10001',
    '--clients=1,1',
    '--clients=2,1',
    '--clients=1,2,3,4',
    '--clients=1.5',
    '--clients=',
    '--live-tabs=10000',
    '--live-tabs=10',
    '--concurrency=0',
    '--concurrency=65',
    '--concurrency=-1',
    '--max-p95-ms=',
    '--max-p95-ms=10001',
    '--url=https://example.invalid',
  ]) {
    assert.throws(() => options([arg]), undefined, arg);
  }
});

test('nearest-rank latency summaries are independent of input order', () => {
  const input = Array.from({ length: 100 }, (_, i) => 100 - i);
  assert.deepEqual(latency(input), { count: 100, p50: 50, p95: 95, p99: 99, max: 100 });
  assert.equal(input[0], 100);
  assert.deepEqual(latency([]), { count: 0, p50: null, p95: null, p99: null, max: null });
});

test('pool stops scheduling on failure but joins already started jobs', async () => {
  const jobs = [];
  await assert.rejects(
    pool(100, 2, async (i) => {
      if (i === 0) throw new Error('failed');
      await new Promise((resolve) => setImmediate(resolve));
      jobs.push(i);
    }),
    /failed/,
  );
  assert.deepEqual(jobs, [1]);
});

test('read phases cover every queued client once at bounded concurrency and a fixed mix', async () => {
  for (const clients of [100, 1000, 10000]) {
    const seen = new Set();
    const phase = await reads(clients, 32, async (i) => {
      seen.add(i);
      return true;
    });
    assert.equal(seen.size, clients);
    assert.equal(phase.peak, 32);
    assert.equal(phase.latencyMs.profile.count, clients / 5);
    assert.equal(phase.latencyMs.house.count, clients / 5);
    assert.equal(phase.latencyMs.balance.count, (3 * clients) / 5);
    assert.equal(phase.failed + phase.skipped, 0);
  }
});

test('failure budget stops new traffic and preserves HTTP, timeout and malformed response counts', async () => {
  const phase = await reads(100, 1, async (i) => {
    if (i === 0) return true;
    if (i === 1) return false;
    if (i === 2) throw new DOMException('deadline', 'TimeoutError');
    throw Object.assign(new Error('unavailable'), { status: i % 2 ? 429 : 503 });
  });
  assert.deepEqual(phase.failures, { 'invalid-or-network': 1, timeout: 1, 429: 4, 503: 4 });
  assert.equal(phase.latencyMs.all.count, 1);
  assert.equal(phase.failed, 10);
  assert.equal(phase.skipped, 89);
});

test('offline movement relays once to every other nearby peer', { skip: !process.features.typescript }, async () => {
  const { movement } = await import('./capacity-model.mjs');
  for (const clients of [100, 1000, 10000]) {
    const inbound = (clients * 8) / 10;
    assert.deepEqual(movement(clients), {
      clients,
      houses: clients / 50,
      inbound,
      outbound: inbound * 49,
      inboundBytes: inbound * 6,
      outboundBytes: inbound * 49 * 8,
      maxPerClient: 40,
    });
  }
});

test('shutdown stops the read queue when a parallel WebSocket check fails', async () => {
  const shutdown = new AbortController();
  const phase = await reads(
    1000,
    2,
    async () => {
      shutdown.abort();
      return true;
    },
    shutdown.signal,
  );
  assert.equal(phase.latencyMs.all.count, 1);
  assert.equal(phase.skipped, 999);
});

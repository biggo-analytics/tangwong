import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import test from 'node:test';
import { backend, IDLE_MS } from './backend.mjs';
import { TYPE } from './http.mjs';
import { recognizer, server } from './server.mjs';

const request = (body = new Uint8Array(3200), headers = {}) =>
  new Request('https://speech/transcribe', { method: 'POST', headers: { 'content-type': TYPE, ...headers }, body });

test('private service, no previews, public routes or logging', () => {
  const config = JSON.parse(readFileSync(new URL('./wrangler.jsonc', import.meta.url)));
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.deepEqual(config.routes, []);
  assert.equal(config.observability.enabled, false);
  assert.equal(config.containers[0].observability.enabled, false);
});

test('invalid clips never start a container, even without a content length', async () => {
  let starts = 0;
  const handle = backend({ running: false, images: { base: 'test' }, start: () => starts++ });
  for (const [req, status] of [
    [new Request('https://speech/transcribe'), 404],
    [new Request('https://speech/health?other'), 404],
    [request(undefined, { 'content-type': 'audio/wav' }), 415],
    [request(undefined, { 'content-encoding': 'gzip' }), 415],
    [request(null), 400],
    [request(new Uint8Array(3198)), 400],
    [request(new Uint8Array(3201)), 400],
    [request(new Uint8Array(320002)), 413],
    [request(undefined, { 'content-length': '320002' }), 413],
    [request(undefined, { 'content-length': '3250' }), 400],
  ]) {
    assert.equal((await handle(req)).status, status);
  }
  assert.equal(starts, 0);
});

test('Node HTTP adapter reads split PCM16LE packets and returns only the text', async () => {
  const bytes = Buffer.alloc(320000);
  bytes.writeInt16LE(-32768, 0);
  bytes.writeInt16LE(32767, 2);
  const req = Object.assign(Readable.from([bytes.subarray(0, 1), bytes.subarray(1)]), {
    method: 'POST',
    url: '/transcribe',
    headers: { 'content-type': TYPE },
  });
  const http = server({
    async transcribe(audio) {
      assert.equal(audio.length, 160000);
      assert.deepEqual([...audio.slice(0, 2)], [-1, 32767 / 32768]);
      return { text: 'ทดสอบ', words: [] };
    },
  });
  const res = {
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
    },
    end(body) {
      this.body = JSON.parse(body);
    },
  };
  await http.listeners('request')[0](req, res);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { text: 'ทดสอบ' });
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('bounded load, serialized inference, per-clip isolation and recovery', async () => {
  const blocked = Promise.withResolvers();
  let active = 0;
  let peak = 0;
  const handle = recognizer({
    async transcribe(audio) {
      peak = Math.max(peak, ++active);
      await blocked.promise;
      active--;
      const id = audio[0] * 32768;
      if (id === 3) throw new Error('internal error');
      return { text: id ? String(id) : '' };
    },
  });
  const pending = Array.from({ length: 8 }, (_, i) => {
    const pcm = new Uint8Array(3200);
    pcm[0] = i;
    return handle(request(pcm));
  });
  assert.equal((await handle(request())).status, 429);
  blocked.resolve();
  for (const [i, response] of (await Promise.all(pending)).entries()) {
    assert.equal(response.status, i === 3 ? 503 : 200);
    assert.deepEqual(await response.json(), i === 3 ? { ok: false } : { text: i ? String(i) : '' });
  }
  assert.equal(peak, 1);
  assert.deepEqual(await (await handle(request())).json(), { text: '' });
});

test('one cold start, readiness retry, no forwarding of identity headers and no audio retries', async () => {
  let starts = 0;
  let probes = 0;
  let clips = 0;
  const container = {
    images: { base: 'test' },
    running: false,
    start(options) {
      assert.equal(options.image, 'test');
      assert.equal(options.enableInternet, false);
      assert.deepEqual(options.instance, { vcpu: 1, memoryMib: 2048, diskMb: 4000 });
      starts++;
      this.running = true;
    },
    async setInactivityTimeout(ms) {
      assert.equal(ms, IDLE_MS);
    },
    getTcpPort(port) {
      assert.equal(port, 8080);
      return {
        async fetch(url, options) {
          if (url === 'http://container/health') {
            if (++probes === 1) throw new Error('booting');
            return Response.json({ ok: true });
          }
          assert.equal(url, 'http://container/transcribe');
          assert.deepEqual(options.headers, { 'content-type': TYPE });
          assert.equal(options.body.length, 3200);
          clips++;
          return clips === 1 ? Response.json({ text: '', extra: true }) : new Response(null, { status: 429 });
        },
      };
    },
  };
  const handle = backend(container, async () => {});
  const health = () => handle(new Request('https://speech/health'));
  const ready = await Promise.all([health(), health()]);
  assert.ok(ready.every((r) => r.ok));
  assert.equal(starts, 1);
  assert.equal(probes, 2);
  const result = await handle(request(undefined, { 'x-tw-session': 'test' }));
  assert.deepEqual(await result.json(), { text: '' });
  assert.equal((await handle(request())).status, 429);
  assert.equal(clips, 2);
  container.running = false;
  assert.equal((await health()).status, 200);
  assert.equal(starts, 2);
});

test('the optional benchmark clock separates queue, decode and inference without exposing content', async () => {
  let now = 0;
  const started = Promise.withResolvers();
  const queued = Promise.withResolvers();
  const release = Promise.withResolvers();
  const observations = [];
  let reads = 0;
  const timing = {
    now() {
      // The first clip is in inference after three reads. The next read queues the second clip.
      if (++reads === 4) queued.resolve();
      return now;
    },
    record(...durations) {
      observations.push(durations);
    },
  };
  let jobs = 0;
  const handle = recognizer(
    {
      async transcribe() {
        if (++jobs === 1) {
          started.resolve();
          await release.promise;
        }
        now += jobs === 1 ? 7 : 11;
        return { text: 'ทดสอบ', words: [] };
      },
    },
    () => {
      now += 3;
      return new Float32Array(1600);
    },
    timing,
  );
  assert.equal((await handle(new Request('https://speech/health'))).status, 200);
  assert.equal((await handle(request(new Uint8Array(100)))).status, 400);
  assert.equal(reads, 0);
  const first = handle(request());
  await started.promise;
  const second = handle(request());
  await queued.promise;
  release.resolve();
  for (const response of await Promise.all([first, second])) {
    assert.deepEqual(await response.json(), { text: 'ทดสอบ' });
    assert.equal(response.headers.has('server-timing'), false);
  }
  assert.deepEqual(observations, [
    [0, 3, 7],
    [7, 3, 11],
  ]);
});

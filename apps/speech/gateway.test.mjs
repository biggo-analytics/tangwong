import assert from 'node:assert/strict';
import test from 'node:test';
import { gateway } from './gateway.mjs';
import { MAX, MIN, reply, TYPE } from './http.mjs';

// Synthetic binding, no network or real credentials required.
const base = 'https://speech.invalid/internal/tangwong/v1';
const token = 'a'.repeat(64);
const headers = { 'Content-Type': TYPE, 'X-Speech-Engine': 'gpu-v1' };
const pcm = new Uint8Array(MIN).fill(19);
const clip = { id: 1, speaker: 1, text: 'แก้งานเสร็จแล้ว' };
const point = { clip: 1, kind: 'done', text: clip.text };
const json = { 'Content-Type': 'application/json' };
function request(path, body, headers) {
  return new Request(`https://speech.internal${path}`, { method: 'POST', body, headers, duplex: 'half' });
}
const audio = (body = pcm, extra) => request('/transcribe', body, { ...headers, ...extra });
const summary = (clips = [clip]) => request('/summarize', JSON.stringify({ clips }), json);

function environment(overrides) {
  const cpu = [];
  return {
    cpu,
    env: {
      ASR_GATEWAY_URL: base,
      ASR_GATEWAY_TOKEN: token,
      SPEECH: {
        getByName(name) {
          assert.equal(name, 'shared');
          return {
            fetch(req) {
              cpu.push(req);
              return reply({ text: 'fallback' });
            },
          };
        },
      },
      ...overrides,
    },
  };
}

function chunks(...parts) {
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    },
  });
}

test('opt-in GPU receives raw PCM and service credentials only, including at the chunked limit', async () => {
  const { cpu, env } = environment();
  const calls = [];
  const route = gateway((url, opts) => {
    calls.push({ url, ...opts });
    return Response.json(
      { text: calls.length === 1 ? 'ทดสอบ' : '', words: ['internal'] },
      { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  });
  const bytes = new Uint8Array(MAX).fill(31);
  const response = await route(
    audio(chunks(bytes.slice(0, 1), bytes.slice(1)), {
      Cookie: 'private',
      Authorization: 'caller',
      'X-Meeting-Room': 'meet',
    }),
    env,
  );
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-speech-engine'), 'gpu-v1');
  assert.deepEqual(await response.json(), { text: 'ทดสอบ' });
  const [call] = calls;
  assert.equal(call.url, `${base}/transcribe`);
  assert.equal(call.method, 'POST');
  assert.equal(call.redirect, 'manual');
  assert.ok(call.signal instanceof AbortSignal);
  assert.deepEqual(call.headers, {
    'Content-Type': TYPE,
    'User-Agent': 'TangWong-Speech/1.0',
    Authorization: `Bearer ${token}`,
  });
  assert.deepEqual(call.body, bytes);
  // Silence is a successful recognition, not a failed GPU request.
  const silence = await route(audio(), env);
  assert.equal(silence.headers.get('x-speech-engine'), 'gpu-v1');
  assert.deepEqual(await silence.json(), { text: '' });
  assert.equal(cpu.length, 0);
});

test('staggered deployment, disabled gateway, unsafe destinations and health stay on private Paxa', async () => {
  let calls = 0;
  const route = gateway(() => {
    calls++;
  });
  for (const overrides of [
    { ASR_GATEWAY_URL: undefined },
    { ASR_GATEWAY_TOKEN: undefined },
    { ASR_GATEWAY_TOKEN: token.slice(1) },
    { ASR_GATEWAY_TOKEN: `${token}\n` },
    { ASR_GATEWAY_URL: base.replace('https:', 'http:') },
    { ASR_GATEWAY_URL: `${base}?key=x` },
    { ASR_GATEWAY_URL: base.replace('speech.', 'userinfo@speech.') },
    { ASR_GATEWAY_URL: `${base}/other` },
  ]) {
    const { cpu, env } = environment(overrides);
    const req = audio();
    const fallback = await route(req, env);
    assert.equal(fallback.status, 200);
    assert.equal(fallback.headers.get('x-speech-engine'), null);
    assert.equal((await route(summary(), env)).status, 503);
    assert.deepEqual(cpu, [req]);
    assert.equal(req.bodyUsed, false);
  }
  const { cpu, env } = environment();
  const old = request('/transcribe', pcm, { 'Content-Type': TYPE });
  const health = new Request('https://speech.internal/health');
  for (const req of [old, health]) await route(req, env);
  assert.deepEqual(cpu, [old, health]);
  assert.equal(calls, 0);
});

test('invalid or oversized clips and unrecognized paths never reach either provider', async () => {
  let calls = 0;
  const route = gateway(() => {
    calls++;
  });
  const { cpu, env } = environment();
  for (const [req, status] of [
    [request('/transcribe?other', pcm, headers), 404],
    [request('/summarize/', pcm, headers), 404],
    [request('/stream', pcm, headers), 404],
    [audio(pcm, { 'Content-Encoding': 'gzip' }), 415],
    [audio(pcm, { 'Content-Type': 'audio/wav' }), 415],
    [audio(pcm, { 'Content-Length': String(MAX + 1) }), 413],
    [audio(chunks(new Uint8Array(MAX), new Uint8Array(1))), 413],
    [audio(pcm, { 'Content-Length': String(MIN + 2) }), 400],
    [audio(null), 400],
    [audio(new Uint8Array(MIN - 2)), 400],
    [audio(new Uint8Array(MIN + 1)), 400],
  ])
    assert.equal((await route(req, env)).status, status);
  assert.equal(calls, 0);
  assert.equal(cpu.length, 0);
});

test('failed, redirected or malformed GPU response replays exactly the same PCM once without metadata', async () => {
  for (const result of [
    () => {
      throw new DOMException('timeout', 'TimeoutError');
    },
    () => new Response('busy', { status: 429 }),
    () => new Response('unavailable', { status: 503 }),
    () => Response.redirect('https://elsewhere.invalid'),
    () => new Response('{"text":"wrong type"}'),
    () => new Response('invalid', { headers: json }),
    () => Response.json({ text: 1 }),
    () => Response.json({ text: 'x'.repeat(501) }),
    () => Response.json({ text: 'short' }, { headers: { 'Content-Length': '66000' } }),
    () => new Response(chunks(new Uint8Array(65536), new Uint8Array(1)), { headers: json }),
  ]) {
    const { cpu, env } = environment();
    let attempts = 0;
    const route = gateway(() => {
      attempts++;
      return result();
    });
    const res = await route(audio(pcm, { Cookie: 'private', 'X-Meeting-Clip': 'private' }), env);
    assert.equal(res.headers.get('x-speech-engine'), null);
    assert.deepEqual(await res.json(), { text: 'fallback' });
    assert.equal(attempts, 1);
    assert.equal(cpu.length, 1);
    const [fallback] = cpu;
    assert.equal(fallback.url, 'https://speech.internal/transcribe');
    assert.deepEqual([...fallback.headers], [['content-type', TYPE]]);
    assert.deepEqual(new Uint8Array(await fallback.arrayBuffer()), pcm);
  }
});

test('summary forwards only ordinal clips, strips extra fields, and returns only original excerpts', async () => {
  const { cpu, env } = environment();
  let call;
  const route = gateway((url, opts) => {
    call = { url, ...opts };
    return reply({ points: [{ ...point, extra: 'private' }], prompt: 'private' });
  });
  const bytes = new TextEncoder().encode(
    JSON.stringify({ room: 'meet', clips: [{ ...clip, name: 'private', uid: 'private' }] }),
  );
  const response = await route(
    request('/summarize', chunks(bytes.slice(0, -4), bytes.slice(-4)), { ...json, Cookie: 'private' }),
    env,
  );
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { points: [point] });
  assert.equal(call.url, `${base}/summarize`);
  assert.equal(call.redirect, 'manual');
  assert.deepEqual(call.headers, { ...json, 'User-Agent': 'TangWong-Speech/1.0', Authorization: `Bearer ${token}` });
  assert.deepEqual(JSON.parse(call.body), { clips: [clip] });
  assert.equal(cpu.length, 0);
});

test('summary validates ordinal fields, UTF-8, actual and declared size before model calls', async () => {
  let calls = 0;
  const route = gateway(() => {
    calls++;
    return reply({ points: [] });
  });
  const { cpu, env } = environment();
  const body = JSON.stringify({ clips: [clip] });
  const bytes = new TextEncoder().encode(body);
  const full = Array.from({ length: 24 }, (_, i) => ({ ...clip, id: i + 1, text: 'ก'.repeat(500) }));
  const many = Array.from({ length: 96 }, (_, i) => ({ ...clip, id: i + 1, speaker: i + 1 }));
  for (const req of [
    new Request('https://speech.internal/summarize'),
    request('/summarize', body, headers),
    request('/summarize', body, { ...json, 'Content-Encoding': 'gzip' }),
    request('/summarize', body, { ...json, 'Content-Length': String(bytes.length + 1) }),
    request('/summarize', body, { ...json, 'Content-Length': '65537' }),
    request('/summarize', chunks(bytes, new Uint8Array(65536 - bytes.length + 1).fill(32)), json),
    request('/summarize', new Uint8Array(bytes).fill(255, bytes.length - 5, bytes.length - 4), json),
    request('/summarize', '{}', json),
    summary([]),
    summary([clip, clip]),
    summary([{ ...clip, speaker: 0 }]),
    summary([{ ...clip, speaker: 97 }]),
    summary([{ ...clip, text: '  ' }]),
    summary([{ ...clip, text: 'ก'.repeat(501) }]),
    summary([...full, { ...clip, id: 25 }]),
    summary([...many, { ...clip, id: 97 }]),
  ])
    assert.equal((await route(req, env)).status, 400);
  assert.equal(calls, 0);
  assert.equal(cpu.length, 0);
  for (const clips of [many, full]) assert.equal((await route(summary(clips), env)).status, 200);
  assert.equal(calls, 2);
});

test('summary errors stay private and cannot be processed as audio or arbitrary generated content', async () => {
  const { cpu, env } = environment();
  for (const result of [
    new Response('private', { status: 429 }),
    new Response('private', { headers: json }),
    reply({ points: Array(49).fill(point) }),
    ...[
      null,
      { ...point, clip: 2 },
      { ...point, kind: 'unknown' },
      { ...point, text: 'other' },
      { ...point, text: {} },
    ].map((row) => reply({ points: [row] })),
  ]) {
    const response = await gateway(() => result)(summary(), env);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false });
  }
  assert.equal(cpu.length, 0);
});

test('independent admission limits before reading, Paxa overflow and slot recovery after errors', async () => {
  const { cpu, env } = environment();
  const blocked = Promise.withResolvers();
  let busy = true;
  let calls = 0;
  const route = gateway(async (url) => {
    calls++;
    if (busy) {
      await blocked.promise;
      throw Error('busy');
    }
    return reply(url.endsWith('/transcribe') ? { text: 'ok' } : { points: [] });
  });
  const pending = Array.from({ length: 32 }, () => route(audio(), env));
  const excess = audio();
  const overflow = await route(excess, env);
  assert.equal(overflow.headers.get('x-speech-engine'), null);
  assert.deepEqual(await overflow.json(), { text: 'fallback' });
  assert.equal(excess.bodyUsed, false);
  assert.equal(cpu.length, 1);
  const previews = [route(summary(), env), route(summary(), env)];
  const rejected = summary();
  assert.equal((await route(rejected, env)).status, 429);
  assert.equal(rejected.bodyUsed, false);
  blocked.resolve();
  for (const response of await Promise.all(previews)) assert.equal(response.status, 503);
  for (const response of await Promise.all(pending)) assert.deepEqual(await response.json(), { text: 'fallback' });
  assert.equal(calls, 34);
  assert.equal(cpu.length, 33);
  busy = false;
  assert.deepEqual(await (await route(audio(), env)).json(), { text: 'ok' });
  assert.deepEqual(await (await route(summary(), env)).json(), { points: [] });
});

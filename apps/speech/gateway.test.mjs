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
const recap = (clips = [clip], extra) =>
  request('/summarize', JSON.stringify({ format: 'recap', clips, ...extra }), json);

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

test('recap forwards only ordinal clips and returns bounded paraphrases with same-speaker references', async () => {
  const { cpu, env } = environment();
  const clips = [clip, { ...clip, id: 2, speaker: 2 }, { ...clip, id: 3, text: 'เหลือทดสอบระบบครับ' }];
  const item = { clips: [1, 3], kind: 'important', text: 'แก้งานแล้ว เหลือทดสอบระบบ' };
  let sent;
  const route = gateway((_url, opts) => {
    sent = JSON.parse(opts.body);
    return reply({ recap: [{ ...item, speaker: 2, name: 'private' }], partial: true, prompt: 'private' });
  });
  const response = await route(
    recap(
      clips.map((c) => ({ ...c, uid: 'private' })),
      { room: 'private' },
    ),
    env,
  );
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(sent, { clips, format: 'recap' });
  assert.deepEqual(await response.json(), { recap: [item], partial: true });
  assert.equal((await route(summary(clips), env)).status, 503);
  const full = Array.from({ length: 6 }, (_, i) => ({ ...clip, id: i + 1 }));
  const max = { clips: full.map((c) => c.id), kind: 'work', text: `${'ก'.repeat(178)}🦊` };
  for (const rows of [[], Array(48).fill(max)]) {
    const result = { recap: rows, partial: false };
    const res = await gateway(() => reply(result))(recap(full), env);
    assert.deepEqual(await res.json(), result);
  }
  assert.equal(cpu.length, 0);
});

test('recap rejects legacy responses, bad references, controls and malformed or oversized points', async () => {
  const { cpu, env } = environment();
  const clips = Array.from({ length: 8 }, (_, i) => ({ ...clip, id: i + 1, speaker: i === 7 ? 2 : 1 }));
  const good = { clips: [1], kind: 'next', text: 'ทดสอบระบบ' };
  for (const result of [
    { points: [point] },
    { recap: [good] },
    { recap: [], partial: 'true' },
    { recap: {}, partial: false },
    { recap: Array(49).fill(good), partial: false },
    ...[
      null,
      { ...good, kind: 'unknown' },
      ...[null, [], [1, 1], [0], [-1], [9], [2.5], ['1'], [1, 8], [1, 2, 3, 4, 5, 6, 7]].map((refs) => ({
        ...good,
        clips: refs,
      })),
      ...[{}, '', '   ', `${'ก'.repeat(179)}🦊`, 'งาน\nชื่อ', 'งาน\t', 'งาน\u2028', 'งาน\u202e', 'งาน\ud800'].map(
        (text) => ({ ...good, text }),
      ),
    ].map((item) => ({ recap: [good, item], partial: false })),
  ]) {
    const response = await gateway(() => reply(result))(recap(clips), env);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false });
  }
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
    recap([clip], { format: 'unknown' }),
    recap([clip, clip]),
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

test('recap spelling notes reference literal source words and drop untrusted metadata', async () => {
  const { env } = environment();
  const edit = { clip: 1, alias: 'เอพีไอ', term: 'API' };
  const clips = [{ ...clip, text: 'เรียกเอพีไอไม่ได้' }];
  const call = (edits) => gateway(() => reply({ recap: [], partial: false, edits }))(recap(clips), env);
  const valid = await call([{ ...edit, uid: 'private' }]);
  assert.deepEqual(await valid.json(), { recap: [], partial: false, edits: [edit] });
  for (const edits of [
    null,
    {},
    [null],
    Array(97).fill(edit),
    [{ ...edit, clip: 2 }],
    [{ ...edit, alias: 'อื่น' }],
    [{ ...edit, term: 'x\ny' }],
  ]) {
    assert.equal((await call(edits)).status, 503);
  }
});

test('recap never cites a passage excluded by the VM', async () => {
  const { env } = environment();
  const call = (skipped, items = []) =>
    gateway(() => reply({ recap: items, partial: true, skipped }))(recap([clip]), env);
  assert.deepEqual(await (await call([1])).json(), { partial: true, skipped: [1], recap: [] });
  for (const skipped of [0, [0], [2], [1, 1], ['1']]) assert.equal((await call(skipped)).status, 503);
  assert.equal((await call([1], [{ clips: [1], kind: 'work', text: 'ตรวจระบบ' }])).status, 503);
});

test('a skipped clip cannot be hidden in a longer citation or a spelling note', async () => {
  const { env } = environment();
  const clips = [clip, { ...clip, id: 2 }];
  const item = { clips: [1], kind: 'done', text: clip.text };
  const valid = { recap: [item], skipped: [2], partial: true };
  const call = (result) => gateway(() => reply(result))(recap(clips), env);
  assert.deepEqual(await (await call(valid)).json(), valid);
  for (const result of [
    { ...valid, partial: false },
    { ...valid, recap: [{ ...item, clips: [1, 2] }] },
    { ...valid, edits: [{ clip: 2, alias: clip.text, term: 'แก้ไขแล้ว' }] },
  ]) {
    const response = await call(result);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false });
  }
});

const people = [
  { id: 1, name: 'ต้น' },
  { id: 2, name: 'ฟ้า' },
];
const cards = [{ id: 1, title: 'แก้หน้าเข้าสู่ระบบ', who: [1], stage: 'doing', due: '2026-12-31' }];
const change = {
  clips: [1],
  op: 'done',
  card: 1,
  name: '',
  who: [],
  title: '',
  text: 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว',
  due: '',
  stage: 'done',
  verdict: 'ok',
};
const board = (extra) =>
  request('/summarize', JSON.stringify({ format: 'tasks', clips: [clip], people, cards, ...extra }), json);

test('board changes forward names, card titles and passages as numbers and nothing else', async () => {
  const { cpu, env } = environment();
  let sent;
  const route = gateway((_url, opts) => {
    sent = JSON.parse(opts.body);
    return reply({ tasks: [{ ...change, uid: 'private' }], partial: false, prompt: 'private' });
  });
  const response = await route(
    board({
      room: 'private',
      people: people.map((p) => ({ ...p, uid: 'private' })),
      cards: cards.map((c) => ({ ...c, desc: 'private' })),
    }),
    env,
  );
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(sent, { clips: [clip], format: 'tasks', people, cards });
  assert.deepEqual(await response.json(), { tasks: [change], partial: false });
  // An empty board and the longest allowed answer.
  const fresh = {
    ...change,
    op: 'new',
    card: 0,
    name: 'ก'.repeat(40),
    who: [2, 1],
    title: 'ก'.repeat(120),
    text: 'ก'.repeat(240),
    due: 'ก'.repeat(60),
    stage: 'todo',
    verdict: 'maybe',
  };
  const full = { tasks: Array(40).fill(fresh), partial: true };
  assert.deepEqual(await (await gateway(() => reply(full))(board({ cards: [] }), env)).json(), full);
  assert.equal(cpu.length, 0);
});

test('board changes check people and cards before any model call', async () => {
  const { cpu, env } = environment();
  let calls = 0;
  const route = gateway(() => {
    calls++;
    return reply({ tasks: [], partial: false });
  });
  const [person] = people;
  const [card] = cards;
  for (const extra of [
    { people: undefined },
    { people: [] },
    { people: [{ ...person, id: 2 }] },
    { people: [person, person] },
    { people: [{ ...person, name: ' ' }] },
    { people: [{ ...person, name: 'ก'.repeat(41) }] },
    { people: [{ ...person, name: 'ต้น\nระบบ' }] },
    { people: Array.from({ length: 65 }, (_, i) => ({ ...person, id: i + 1 })) },
    { clips: [{ ...clip, speaker: 3 }] },
    { cards: undefined },
    { cards: [null] },
    { cards: Array.from({ length: 61 }, (_, i) => ({ ...card, id: i + 1 })) },
    ...[
      { id: 2 },
      { title: '' },
      { title: 'ก'.repeat(101) },
      { who: 1 },
      { who: [3] },
      { who: [1, 1] },
      { stage: 'later' },
      { due: '31/12/2026' },
      { due: undefined },
    ].map((bad) => ({ cards: [{ ...card, ...bad }] })),
  ])
    assert.equal((await route(board(extra), env)).status, 400, JSON.stringify(extra).slice(0, 90));
  assert.equal(calls, 0);
  const many = {
    people: Array.from({ length: 64 }, (_, i) => ({ id: i + 1, name: `คนที่ ${i + 1}` })),
    cards: Array.from({ length: 60 }, (_, i) => ({ ...card, id: i + 1, who: [64], due: '' })),
  };
  assert.equal((await route(board(many), env)).status, 200);
  assert.equal(calls, 1);
  assert.equal(cpu.length, 0);
});

test('board changes with a wrong number, word or shape are refused as a whole', async () => {
  const { env } = environment();
  const answer = (result) => gateway(() => reply(result))(board(), env);
  for (const result of [
    { recap: [], partial: false },
    { tasks: [change] },
    { tasks: Array(41).fill(change), partial: false },
    { tasks: [change], partial: true, skipped: [1] },
    { tasks: [], partial: false, skipped: [1] },
    ...[
      null,
      { ...change, clips: [] },
      { ...change, clips: [2] },
      { ...change, clips: [1, 1] },
      { ...change, op: 'delete' },
      { ...change, card: 0 },
      { ...change, card: 2 },
      { ...change, card: 1.5 },
      { ...change, op: 'new' },
      { ...change, op: 'new', card: 0 },
      { ...change, who: [3] },
      { ...change, who: [1, 1] },
      { ...change, name: 'ก'.repeat(41) },
      { ...change, title: 'ก'.repeat(121) },
      { ...change, text: '' },
      { ...change, text: 'เสร็จ\u202eแล้ว' },
      { ...change, text: 'ก'.repeat(241) },
      { ...change, due: 'ก'.repeat(61) },
      { ...change, stage: 'later' },
      { ...change, verdict: 'yes' },
    ].map((row) => ({ tasks: [change, row], partial: false })),
  ]) {
    const response = await answer(result);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false });
  }
  assert.deepEqual(await (await answer({ tasks: [], partial: true, skipped: [1] })).json(), {
    tasks: [],
    partial: true,
    skipped: [1],
  });
});

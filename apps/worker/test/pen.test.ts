import {
  decodePenRelay,
  encodePen,
  OP_PEN,
  PEN_MAX_COORDS,
  PEN_STAY_POINTS,
  type SpaceServerMsg,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

const state = (o: Record<string, unknown>) => ({
  t: 'state',
  zone: 'yard',
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: false,
  lock: false,
  call: false,
  ...o,
});

/** A, B, C in one house (everyone spawns together, so they hear each other). */
async function three(bin: boolean[] = []) {
  const users = [await signup('ต้น'), await signup('แพรว'), await signup('มด')];
  const house = await newHouse(users[0]!.cookie, 'บ้านปากกา');
  const people = [];
  for (const [i, u] of users.entries()) {
    if (i > 0) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    const c = await connect<M>(`/api/houses/${house.id}/ws${bin[i] ? '?bin=1' : ''}`, u.cookie);
    people.push({ sid: (await c.next('welcome')).sid, c });
  }
  return people as [(typeof people)[0], (typeof people)[0], (typeof people)[0]];
}

const stroke = (at: number, extra: Record<string, unknown> = {}) => ({
  t: 'pen',
  at,
  id: 1,
  c: [100, 200, 300, 400],
  ...extra,
});

it('relays pen strokes to the share audience only, from the sharer and from viewers', async () => {
  const [a, b, c] = await three();
  a.c.send(state({ share: true }));
  await b.c.next('state', (m) => m.sid === a.sid && m.share);
  // C stands in a private zone: cannot hear A, so is not in the audience
  c.c.send(state({ zone: 'whisper' }));
  await a.c.next('state', (m) => m.sid === c.sid && m.zone === 'whisper');

  b.c.send(stroke(a.sid, { end: true }));
  expect(await a.c.next('pen')).toEqual({
    v: 1,
    t: 'pen',
    sid: b.sid,
    at: a.sid,
    id: 1,
    c: [100, 200, 300, 400],
    end: true,
  });
  a.c.send(stroke(a.sid));
  expect(await b.c.next('pen')).toMatchObject({ sid: a.sid, at: a.sid });
  b.c.send({ t: 'pen.clear', at: a.sid });
  expect(await a.c.next('pen.clear')).toEqual({ v: 1, t: 'pen.clear', sid: b.sid, at: a.sid });
  await sleep(100);
  expect(c.c.msgs.some((m) => m.t === 'pen' || m.t === 'pen.clear')).toBe(false);
  // C cannot draw on a share it cannot see either
  c.c.send(stroke(a.sid));
  await sleep(100);
  expect(a.c.msgs.some((m) => m.t === 'pen')).toBe(false);
});

it('ignores strokes over someone who is not sharing', async () => {
  const [a, b] = await three();
  b.c.send(stroke(a.sid));
  await sleep(100);
  expect(a.c.msgs.some((m) => m.t === 'pen')).toBe(false);
});

it('rejects bad pen payloads', async () => {
  const [a, b] = await three();
  a.c.send(state({ share: true }));
  await b.c.next('state', (m) => m.sid === a.sid && m.share);
  const bad = [
    stroke(a.sid, { c: [] }),
    stroke(a.sid, { c: [1, 2, 3] }),
    stroke(a.sid, { c: [10_001, 5] }),
    stroke(a.sid, { c: [-1, 5] }),
    stroke(a.sid, { c: [1.5, 5] }),
    stroke(a.sid, { c: Array.from({ length: 82 }, () => 1) }),
    stroke(a.sid, { id: 70_000 }),
    stroke(0),
  ];
  for (const m of bad) {
    b.c.send(m);
    expect((await b.c.next('error')).code).toBe('bad_message');
  }
  expect(a.c.msgs.some((m) => m.t === 'pen')).toBe(false);
  b.c.send(stroke(a.sid, { c: Array.from({ length: 80 }, (_, i) => i) }));
  expect(await a.c.next('pen')).toMatchObject({ sid: b.sid });
});

it('drops viewers strokes while the sharer has drawing turned off, and starts open again on a new share', async () => {
  const [a, b] = await three();
  a.c.send(state({ share: true }));
  await b.c.next('state', (m) => m.sid === a.sid && m.share);
  a.c.send({ t: 'pen.cfg', open: false });
  expect(await b.c.next('pen.cfg')).toEqual({ v: 1, t: 'pen.cfg', sid: a.sid, open: false });
  b.c.send(stroke(a.sid));
  // taking back what they drew is still theirs to do
  b.c.send({ t: 'pen.clear', at: a.sid });
  expect(await a.c.next('pen.clear')).toMatchObject({ sid: b.sid });
  expect(a.c.msgs.some((m) => m.t === 'pen')).toBe(false);
  // the sharer still draws
  a.c.send(stroke(a.sid));
  expect(await b.c.next('pen')).toMatchObject({ sid: a.sid });
  // a new share is open again
  a.c.send(state({ share: false }));
  a.c.send(state({ share: true }));
  expect(await b.c.next('pen.cfg')).toMatchObject({ sid: a.sid, open: true });
  b.c.send(stroke(a.sid));
  expect(await a.c.next('pen')).toMatchObject({ sid: b.sid });
});

it('lets a drawer send pen batches at ~30 a second without tripping the chat/state limit', async () => {
  const [a, b] = await three();
  a.c.send(state({ share: true }));
  await b.c.next('state', (m) => m.sid === a.sid && m.share);
  for (let i = 0; i < 40; i++) b.c.send(stroke(a.sid, { id: 2, c: [i, i] }));
  // the pen has a bucket of its own: an ordinary message right after is still answered, and no pen point is dropped
  b.c.send(state({ status: 'busy' }));
  await a.c.next('state', (m) => m.sid === b.sid && m.status === 'busy');
  await sleep(100);
  expect(a.c.msgs.filter((m) => m.t === 'pen')).toHaveLength(40);
  expect(b.c.msgs.some((m) => m.t === 'error')).toBe(false);
});

it('refuses a message that only looks like pen to the rate limiter (a repeated "t" key)', async () => {
  const [a, b] = await three();
  // JSON.parse keeps the last "t", so this would be a chat message counted in the pen/signalling bucket
  b.c.ws.send('{"v":1,"t":"pen","t":"chat","text":"สวัสดี","scope":"all"}');
  expect(await b.c.next('error')).toMatchObject({ code: 'bad_message' });
  await sleep(100);
  expect(a.c.msgs.some((m) => m.t === 'chat')).toBe(false);
});

const binFrame = (at: number, extra: Record<string, unknown> = {}) =>
  encodePen({ at, id: 3, c: [100, 200, 300, 400], ...extra });

it('binary pen: relayed as binary to clients that asked for it and as JSON to the others, from either form', async () => {
  // a: sharer and binary, b: binary viewer, c: old client (JSON only)
  const [a, b, c] = await three([true, true, false]);
  a.c.send(state({ share: true }));
  await b.c.next('state', (m) => m.sid === a.sid && m.share);
  await c.c.next('state', (m) => m.sid === a.sid && m.share);

  // a binary stroke from b reaches a as binary, c as JSON
  b.c.ws.send(binFrame(a.sid, { keep: true, end: true, col: 2 }));
  await c.c.next('pen').then((m) =>
    expect(m).toEqual({
      v: 1,
      t: 'pen',
      sid: b.sid,
      at: a.sid,
      id: 3,
      c: [100, 200, 300, 400],
      end: true,
      keep: true,
      col: 2,
    }),
  );
  await sleep(100);
  const got = a.c.bins.map((x) => decodePenRelay(x)).filter(Boolean);
  expect(got).toEqual([{ sid: b.sid, at: a.sid, id: 3, c: [100, 200, 300, 400], keep: true, end: true, col: 2 }]);
  expect(a.c.msgs.some((m) => m.t === 'pen')).toBe(false);

  // a JSON stroke from the old client c reaches the binary clients as binary
  c.c.send(stroke(a.sid, { id: 4 }));
  await sleep(100);
  expect(b.c.bins.map((x) => decodePenRelay(x)).filter((p) => p?.id === 4)).toHaveLength(1);
  expect(b.c.msgs.some((m) => m.t === 'pen')).toBe(false);
});

it('binary pen is validated like the JSON form: audience, sharer switch, malformed frames, rate bucket', async () => {
  const [a, b, c] = await three([true, true, true]);
  a.c.send(state({ share: true }));
  await b.c.next('state', (m) => m.sid === a.sid && m.share);
  // c cannot see the share (private zone): its frame is dropped, as the JSON stroke is
  c.c.send(state({ zone: 'whisper' }));
  await a.c.next('state', (m) => m.sid === c.sid && m.zone === 'whisper');
  c.c.ws.send(binFrame(a.sid));
  // the sharer turns drawing off: b's frame is dropped
  a.c.send({ t: 'pen.cfg', open: false });
  await b.c.next('pen.cfg', (m) => m.sid === a.sid && !m.open);
  b.c.ws.send(binFrame(a.sid));
  await sleep(150);
  expect(a.c.bins).toHaveLength(0);

  // a frame the schema would refuse (coordinate over PEN_MAX) is bad_message
  a.c.send({ t: 'pen.cfg', open: true });
  await b.c.next('pen.cfg', (m) => m.sid === a.sid && m.open);
  const bad = binFrame(a.sid);
  bad.set([0x27, 0x11], 7);
  b.c.ws.send(bad);
  expect((await b.c.next('error')).code).toBe('bad_message');
  // a truncated one too
  b.c.ws.send(new Uint8Array([OP_PEN, 0, 1]));
  expect((await b.c.next('error')).code).toBe('bad_message');

  // 100 frames in a burst: the pen bucket (80/s) answers rate_limited, and the general bucket is untouched
  for (let i = 0; i < 100; i++) b.c.ws.send(binFrame(a.sid));
  expect((await b.c.next('error')).code).toBe('rate_limited');
  // Ordinary state must still get through immediately, while the signalling bucket is exhausted.
  b.c.send(state({ status: 'busy' }));
  await a.c.next('state', (m) => m.sid === b.sid && m.status === 'busy');
});

it('sends a line that stays as JSON to every viewer, binary ones too', async () => {
  const [a, b, c] = await three([false, true, false]);
  a.c.send(state({ share: true }));
  await c.c.next('state', (m) => m.sid === a.sid && m.share);
  a.c.send(stroke(a.sid, { keep: true, stay: true, end: true }));
  for (const viewer of [b, c])
    expect(await viewer.c.next('pen')).toMatchObject({ sid: a.sid, keep: true, stay: true, end: true });
});

it('lets only the sharer erase all ink, and holds each drawer to their own allowance of lines that stay', async () => {
  const [a, b, x] = await three();
  a.c.send(state({ share: true }));
  await b.c.next('state', (m) => m.sid === a.sid && m.share);
  b.c.send({ t: 'pen.clear', at: a.sid, all: true });
  await sleep(150);
  expect(x.c.msgs.some((m) => m.t === 'pen.clear')).toBe(false);
  a.c.send({ t: 'pen.clear', at: a.sid, all: true });
  expect(await x.c.next('pen.clear')).toEqual({ v: 1, t: 'pen.clear', sid: a.sid, at: a.sid, all: true });
  // eraser paths come from the pen's own quota, so a drag is not held to the chat's, and carry the sender's sid
  const rub = { t: 'pen.erase', at: a.sid, c: [1, 2, 3, 4], rx: 30, ry: 20 };
  for (let i = 0; i < 30; i++) b.c.send(rub);
  expect(await x.c.next('pen.erase')).toEqual({ v: 1, ...rub, sid: b.sid });
  await sleep(150);
  expect(b.c.msgs.some((m) => m.t === 'error')).toBe(false);

  // an eraser smaller than a real one is refused
  b.c.send({ ...rub, rx: 1 });
  expect((await b.c.next('error')).code).toBe('bad_message');

  const c = Array.from({ length: PEN_MAX_COORDS }, () => 100);
  // 300 full batches are 12,000 points, under the message rate limit but over the allowance
  for (let i = 0; i < 300; i++) {
    a.c.send(stroke(a.sid, { c, keep: true, stay: true }));
    if (i % 60 === 59) await sleep(1050);
  }
  expect((await a.c.next('error')).code).toBe('rate_limited');
  const relayed = b.c.msgs.filter((m) => m.t === 'pen').length;
  expect(relayed).toBeGreaterThanOrEqual(PEN_STAY_POINTS / 40);
  expect(relayed).toBeLessThan(300);
  // the fading pen is not counted, and another drawer has an allowance of their own
  a.c.send(stroke(a.sid, { id: 2, keep: true }));
  await b.c.next('pen', (m) => m.id === 2);
  b.c.send(stroke(a.sid, { id: 3, keep: true, stay: true }));
  await a.c.next('pen', (m) => m.id === 3);
}, 20_000);

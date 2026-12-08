import type { SpaceServerMsg } from '@tangwong/protocol';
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
async function three() {
  const users = [await signup('ต้น'), await signup('แพรว'), await signup('มด')];
  const house = await newHouse(users[0]!.cookie, 'บ้านปากกา');
  const people = [];
  for (const [i, u] of users.entries()) {
    if (i > 0) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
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
  b.c.send({ t: 'pen.clear', at: a.sid });
  await sleep(100);
  expect(a.c.msgs.some((m) => m.t === 'pen' || m.t === 'pen.clear')).toBe(false);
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

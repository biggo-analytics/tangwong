import { decodeMoveBatch, decodeRelay, encodeMove, OP_MOVE_BATCH, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { admitMove, INTEREST_RADIUS } from '../src/space-do';
import { type Client, connect, newHouse, signup, waitFor } from './helpers';

it('updates the movement cache when people join late, walk out of range, and disconnect', async () => {
  const owner = await signup('ต้น');
  const { id } = await newHouse(owner.cookie);
  const join = () => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, owner.cookie);
  const a = await join();
  await a.next('welcome');
  const b = await join();
  await b.next('welcome');
  a.ws.send(encodeMove({ x: 300, y: 380, dir: 'left' }));
  await waitFor(() => b.bins.length === 1);
  const c = await join();
  await c.next('welcome');
  b.ws.send(encodeMove({ x: 3000, y: 3000, dir: 'left' }));
  b.send({ t: 'say', text: 'ไกล' });
  await a.next('say');
  c.ws.send(encodeMove({ x: 940, y: 380, dir: 'right' }));
  c.send({ t: 'say', text: 'ใกล้' });
  await b.next('say', (m) => m.text === 'ใกล้');
  expect(b.bins).toHaveLength(1);
  await waitFor(() => a.bins.length === 1);
  expect(decodeRelay(a.bins[0]!)).toMatchObject({ x: 940 });
  c.ws.close();
  await a.next('leave');
  const d = await join();
  await d.next('welcome');
  d.ws.send(encodeMove({ x: 301, y: 380, dir: 'up' }));
  await waitFor(() => a.bins.length === 2);
  for (const client of [a, b, d]) client.ws.close();
});

it.each([2, 12])('refreshes a stationary peer once on entry at the radius, in order with %i clients', async (n) => {
  const { cookie } = await signup('ต้น');
  const { id } = await newHouse(cookie);
  const clients: (Client<SpaceServerMsg> & { sid: number })[] = [];
  try {
    for (let i = 0; i < n; i++) {
      const client = await connect<SpaceServerMsg>(
        `/api/houses/${id}/ws${i === 0 && n === 12 ? '?batch=1' : ''}`,
        cookie,
      );
      const { sid } = await client.next('welcome');
      clients.push({ ...client, sid });
    }
    const a = clients[0]!;
    const b = clients[1]!;
    const frames = () =>
      a.bins.flatMap((bin) =>
        bin[0] === OP_MOVE_BATCH ? (decodeMoveBatch(Uint8Array.from(bin).buffer) ?? []) : [decodeRelay(bin)!],
      );
    const first = { x: 350, y: 380, dir: 'left' } as const;
    const far = { x: 2800, y: 2800, dir: 'up' } as const;
    b.ws.send(encodeMove(first));
    b.ws.send(encodeMove(far));
    b.send({ t: 'say', text: 'หยุด' });
    await a.next('say');
    if (n === 2) expect(frames()).toEqual([{ sid: b.sid, ...first }]);

    // B's last movement was outside A's interest. A approaches alone and crosses the inclusive boundary.
    const edge = far.x - INTEREST_RADIUS;
    for (const x of [edge - 1, edge]) a.ws.send(encodeMove({ x, y: far.y, dir: 'right' }));
    await waitFor(() => frames().some((frame) => frame.x === far.x));

    // A stays in range. B's next move follows the snapshot without another copy of it.
    a.ws.send(encodeMove({ x: edge + 1, y: far.y, dir: 'right' }));
    a.send({ t: 'say', text: 'ถึงแล้ว' });
    await b.next('say', (m) => m.text === 'ถึงแล้ว');
    expect(b.bins.map((bin) => decodeRelay(bin)?.x)).toEqual([edge, edge + 1]);
    const next = { ...far, x: far.x - 1 };
    b.ws.send(encodeMove(next));
    await waitFor(() => frames().some((frame) => frame.x === next.x));
    expect(frames()).toEqual([
      { sid: b.sid, ...first },
      { sid: b.sid, ...far },
      { sid: b.sid, ...next },
    ]);
  } finally {
    for (const c of clients) c.ws.close();
  }
});

it('delivers each nearby movement once to both batch-capable and old browsers in a busy house', async () => {
  const { cookie } = await signup('กิ่ง');
  const { id } = await newHouse(cookie);
  const clients = [];
  for (let i = 0; i < 12; i++) {
    const c = await connect<SpaceServerMsg>(`/api/houses/${id}/ws${i === 0 ? '?batch=1' : ''}`, cookie);
    const { sid } = await c.next('welcome');
    clients.push({ ...c, sid });
  }
  const fresh = clients[0]!;
  const old = clients[1]!;
  const senders = clients.slice(2);
  for (const c of senders) c.ws.send(encodeMove({ x: 300 + c.sid, y: 350, dir: 'right' }));
  await waitFor(() => old.bins.length === senders.length);
  const frames = () =>
    fresh.bins.flatMap((b) =>
      b[0] === OP_MOVE_BATCH ? (decodeMoveBatch(Uint8Array.from(b).buffer) ?? []) : [decodeRelay(b)!],
    );
  await waitFor(() => frames().length === senders.length);
  expect(old.bins.every((b) => b.length === 8)).toBe(true);
  expect(frames()).toEqual(old.bins.map(decodeRelay));
  for (const c of clients) c.ws.close();
});

it('absorbs short bursts while enforcing both sliding windows across an attachment round trip', () => {
  let p: { lastMove: number; moveTimes?: number[] } = { lastMove: 900 };
  expect(admitMove(p, 1000)).toBe(true);
  expect(admitMove(p, 1001)).toBe(true);
  expect(admitMove(p, 1002)).toBe(false);
  p = structuredClone(p);
  expect(admitMove(p, 1100)).toBe(true);
  for (const t of [1200, 1201, 1300, 1400, 1401, 1500]) expect(admitMove(p, t)).toBe(true);
  expect(p.moveTimes).toHaveLength(10);
  expect(admitMove(p, 1899)).toBe(false);
  expect(admitMove(p, 1900)).toBe(true);
  expect(p.moveTimes).toHaveLength(10);
  const accepted: number[] = [];
  p = { lastMove: 0 };
  for (let t = 0; t < 3000; t++) if (admitMove(p, t)) accepted.push(t);
  expect(accepted).toHaveLength(30);
  for (let i = 0; i < accepted.length; i++) {
    if (i >= 10) expect(accepted[i]! - accepted[i - 10]!).toBeGreaterThanOrEqual(1000);
    if (i >= 3) expect(accepted[i]! - accepted[i - 3]!).toBeGreaterThanOrEqual(200);
  }
});

it('forwards three bunched movements in order and keeps the private rate history out of presence', async () => {
  const { cookie } = await signup('ดาว');
  const { id } = await newHouse(cookie);
  const join = () => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
  const a = await join();
  await a.next('welcome');
  const b = await join();
  await b.next('welcome');
  for (const x of [310, 311, 312]) a.ws.send(encodeMove({ x, y: 380, dir: 'right' }));
  await waitFor(() => b.bins.length === 3);
  expect(b.bins.map((frame) => decodeRelay(frame)?.x)).toEqual([310, 311, 312]);
  const c = await join();
  expect(JSON.stringify((await c.next('welcome')).peers)).not.toContain('moveTimes');
  for (const client of [a, b, c]) client.ws.close();
});

import { SELF } from 'cloudflare:test';
import { decodeRelay, encodeMove, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, ORIGIN, signup, waitFor } from './helpers';

type M = SpaceServerMsg;

it('refuses non-members, foreign origins and unauthenticated sockets', async () => {
  const owner = await signup('เจ้าของ');
  const other = await signup('คนนอก');
  const house = await newHouse(owner.cookie);
  await expect(connect(`/api/houses/${house.id}/ws`, other.cookie)).rejects.toThrow('403');
  await expect(connect(`/api/houses/${house.id}/ws`, '')).rejects.toThrow('401');
  const evil = await SELF.fetch(`${ORIGIN}/api/houses/${house.id}/ws`, {
    headers: { Upgrade: 'websocket', Cookie: owner.cookie, Origin: 'https://evil.example' },
  });
  expect(evil.status).toBe(403);
});

it('relays presence, movement, chat, signalling, board, schedule and whiteboard between members', async () => {
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const house = await newHouse(a.cookie, 'บ้านทดสอบเรียลไทม์');
  await inviteAndJoin(a.cookie, b.cookie, house.id);

  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const wa = await ca.next('welcome');
  expect(wa.house.name).toBe('บ้านทดสอบเรียลไทม์');
  expect(wa.role).toBe('owner');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const wb = await cb.next('welcome');
  expect(wb.peers.map((p) => p.name)).toEqual(['แพรว']);
  expect((await ca.next('join')).peer).toMatchObject({ uid: b.uid, name: 'บอย', role: 'member' });

  // movement is binary and relayed with the sender's session id
  ca.ws.send(encodeMove({ x: 300, y: 380, dir: 'left' }));
  const relay = await waitFor(() => cb.bins.map((x) => decodeRelay(x)).find((r) => r?.sid === wa.sid));
  expect(relay).toMatchObject({ x: 300, y: 380, dir: 'left' });

  // chat to everyone is stored; near chat only reaches people in earshot
  ca.send({ t: 'chat', text: 'ตั้งวงกัน', scope: 'all' });
  expect((await cb.next('chat')).msg).toMatchObject({ uid: a.uid, name: 'แพรว', text: 'ตั้งวงกัน' });
  ca.send({
    t: 'state',
    zone: 'whisper',
    status: 'busy',
    mic: true,
    cam: false,
    share: false,
    sit: false,
    lock: true,
    call: false,
  });
  expect(await cb.next('state')).toMatchObject({ sid: wa.sid, zone: 'whisper', lock: true, mic: true });
  ca.send({ t: 'chat', text: 'กระซิบ', scope: 'near' });
  expect((await ca.next('chat', (m) => m.msg.scope === 'near')).msg.text).toBe('กระซิบ');

  // WebRTC signalling is delivered only to the addressed peer, tagged with the sender
  cb.send({ t: 'rtc', to: wa.sid, data: { kind: 'sdp', type: 'offer', sdp: 'v=0' } });
  expect(await ca.next('rtc')).toMatchObject({ from: wb.sid, data: { kind: 'sdp', type: 'offer' } });
  cb.send({ t: 'rtc', to: 999, data: { kind: 'bye' } });
  expect((await cb.next('error')).code).toBe('no_target');

  // bulletin board: author or staff may delete
  cb.send({ t: 'note.add', text: 'ใครยืมพัดลมไป', color: 2 });
  const note = (await ca.next('note')).note;
  expect(note).toMatchObject({ uid: b.uid, text: 'ใครยืมพัดลมไป' });
  ca.send({ t: 'note.del', id: note.id });
  expect((await cb.next('note.del')).id).toBe(note.id);

  // schedule with RSVPs
  const at = Date.now() + 86_400_000;
  ca.send({ t: 'event.add', game: 'pokdeng', at, note: 'คืนวันศุกร์' });
  const ev = (await cb.next('event')).event;
  expect(ev.rsvp).toEqual({ [a.uid]: 'yes' });
  cb.send({ t: 'event.rsvp', id: ev.id, rsvp: 'maybe' });
  expect((await ca.next('event', (m) => m.event.rsvp[b.uid] === 'maybe')).event.id).toBe(ev.id);
  cb.send({ t: 'event.del', id: ev.id });
  expect((await cb.next('error')).code).toBe('not_allowed');
  ca.send({ t: 'event.add', game: 'pokdeng', at: Date.now() - 86_400_000, note: '' });
  expect((await ca.next('error')).code).toBe('bad_time');

  // whiteboard strokes persist for late joiners
  ca.send({ t: 'wb.stroke', stroke: { c: 1, w: 4, e: false, p: [10, 10, 500, 500] } });
  expect((await cb.next('wb.stroke')).stroke.p).toEqual([10, 10, 500, 500]);
  const late = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const wl = await late.next('welcome');
  expect(wl.strokes).toHaveLength(1);
  expect(wl.chat.map((c) => c.text)).toEqual(['ตั้งวงกัน']);
  expect(wl.notes).toHaveLength(0);

  // the whisper never reached the member outside the private zone
  expect(cb.msgs.some((m) => m.t === 'chat' && m.msg.text === 'กระซิบ')).toBe(false);

  // validation and leave
  ca.ws.send('{"v":1,"t":"chat","text":"","scope":"all"}');
  expect((await ca.next('error')).code).toBe('bad_message');
  cb.ws.close(1000);
  expect((await ca.next('leave', (m) => m.sid === wb.sid)).sid).toBe(wb.sid);
});

it('disconnects a kicked member immediately', async () => {
  const a = await signup('เจ้าของ');
  const b = await signup('ป่วน');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  const { api } = await import('./helpers');
  await api(`/api/houses/${house.id}/members/${b.uid}/kick`, { body: {}, cookie: a.cookie });
  await cb.next('kicked');
});

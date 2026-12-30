import { SELF } from 'cloudflare:test';
import { decodeRelay, encodeMove, LEGACY_BY, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, grant, inviteAndJoin, newHouse, ORIGIN, signup, waitFor } from './helpers';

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

it('relays a move exactly at the interest radius, excluding the sender and farther peers', async () => {
  const owner = await signup('ต้น');
  const house = await newHouse(owner.cookie);
  const path = `/api/houses/${house.id}/ws`;
  const [a, b, c] = await Promise.all([
    connect<M>(path, owner.cookie),
    connect<M>(path, owner.cookie),
    connect<M>(path, owner.cookie),
  ]);
  try {
    const { sid } = await a.next('welcome');
    // Each socket's following chat confirms its move was processed, without a timer.
    for (const [client, x] of [
      [b, 640],
      [c, 641],
      [a, 0],
    ] as const) {
      client.ws.send(encodeMove({ x, y: 0, dir: 'down' }));
      client.send({ t: 'chat', scope: 'all', text: String(x) });
      await Promise.all([a, b, c].map((peer) => peer.next('chat', (m) => m.msg.text === String(x))));
    }
    const fromA = (bins: Uint8Array[]) => bins.map(decodeRelay).filter((m) => m?.sid === sid);
    expect(fromA(b.bins)).toHaveLength(1);
    expect(fromA(a.bins)).toHaveLength(0);
    expect(fromA(c.bins)).toHaveLength(0);
  } finally {
    for (const peer of [a, b, c]) peer.ws.close();
  }
});

it('tells the others what a person shows and nothing else a socket holds', async () => {
  const a = await signup('แพรว');
  const b = await signup('บอย');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(`${path}?tab=private-tab-01&dev=private-dev-01`, a.cookie);
  await ca.next('welcome');
  // asking somebody for a private talk is between the two of them
  ca.send({ t: 'call', uid: b.uid, op: 'ask' });
  await ca.next('call.state');
  const cb = await connect<M>(`${path}?tab=private-tab-02&dev=private-dev-02`, b.cookie);
  const shown = [
    ...['call', 'cam', 'carry', 'dir', 'grabbing', 'hold', 'label', 'lock', 'look', 'mic', 'name', 'pair', 'pose'],
    ...['ring', 'role', 'share', 'sid', 'sipping', 'sit', 'status', 'uid', 'x', 'y', 'zone'],
  ];
  const [there] = (await cb.next('welcome')).peers;
  expect(Object.keys(there!).sort()).toEqual(shown);
  expect(Object.keys((await ca.next('join')).peer).sort()).toEqual(shown);
  for (const c of [ca, cb]) c.ws.close();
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

  // a note may have line breaks and up to 500 characters; it is stored and broadcast as written (\r\n becomes \n)
  const long = `${'ก'.repeat(300)}\r\nบรรทัดสอง https://example.com/x\n\nบรรทัดสี่`;
  cb.send({ t: 'note.add', text: `${long}\n  `, color: 0 });
  const multi = (await ca.next('note', (m) => m.note.text.includes('บรรทัดสอง'))).note;
  expect(multi.text).toBe(long.replace('\r\n', '\n'));
  expect(multi.text.length).toBeLessThanOrEqual(500);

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
  // Only the multiline note remains. The first note was deleted before this socket joined.
  expect(wl.notes).toEqual([multi]);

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

it('passes one-to-one talk messages to the person asked only, and shares who talks with whom', async () => {
  const a = await signup('ฝน');
  const b = await signup('ต่อ');
  const house = await newHouse(a.cookie, 'บ้านคุยส่วนตัว');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const wa = await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const wb = await cb.next('welcome');
  await ca.next('join');

  ca.send({ t: 'talk', to: wb.sid, op: 'ask' });
  expect(await cb.next('talk')).toMatchObject({ from: wa.sid, op: 'ask' });
  cb.send({ t: 'talk', to: wa.sid, op: 'yes' });
  expect(await ca.next('talk')).toMatchObject({ from: wb.sid, op: 'yes' });

  // the pair travels with the rest of the state; older clients that leave it out mean "nobody"
  ca.send({
    t: 'state',
    zone: 'yard',
    status: 'free',
    mic: true,
    cam: false,
    share: false,
    sit: false,
    lock: false,
    call: false,
    pair: wb.sid,
  });
  expect(await cb.next('state', (m) => m.sid === wa.sid)).toMatchObject({ pair: wb.sid, ring: 112, label: '' });

  // nobody to talk to: refused
  ca.send({ t: 'talk', to: 9999, op: 'ask' });
  expect((await ca.next('error')).code).toBe('no_target');
});

it('shows the pose and carried piece to everyone, and to a person who joins later', async () => {
  const a = await signup('ท่าทาง');
  const b = await signup('คนดู');
  const c = await signup('มาทีหลัง');
  const house = await newHouse(a.cookie, 'บ้านท่าทาง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const wa = await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  await ca.next('join');
  const base = {
    t: 'state',
    zone: 'yard',
    status: 'free',
    mic: false,
    cam: false,
    share: false,
    sit: false,
    lock: false,
    call: false,
  };

  ca.send({ ...base, pose: 'phone', carry: 'plant-small' });
  expect(await cb.next('state', (m) => m.sid === wa.sid)).toMatchObject({ pose: 'phone', carry: 'plant-small' });
  // Reaching and drinking must keep the legacy pose key empty, including on the join snapshot.
  cb.send({ ...base, pose: '', grabbing: true });
  expect(await ca.next('state', (m) => m.grabbing === true)).toMatchObject({ pose: '', hold: '', sipping: false });
  cb.send({ ...base, pose: '', hold: 'coffee', sipping: true });
  const drinking = await ca.next('state', (m) => m.sipping === true);
  expect(drinking).toMatchObject({ pose: '', hold: 'coffee', sipping: true, grabbing: false });
  // the welcome of someone who comes later lists everyone with their pose
  const cc = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
  const hello = await cc.next('welcome');
  expect(hello.peers.find((p: { sid: number }) => p.sid === wa.sid)).toMatchObject({
    pose: 'phone',
    carry: 'plant-small',
  });
  expect(hello.peers.find((p: { sid: number }) => p.sid === drinking.sid)).toMatchObject({
    pose: '',
    hold: 'coffee',
    sipping: true,
    grabbing: false,
  });
  cb.send(base);
  expect(await ca.next('state', (m) => m.sid === drinking.sid)).toMatchObject({ pose: '', hold: '', sipping: false });
  // an unknown pose is refused; a client that sends none means "no pose"
  ca.send({ ...base, pose: 'punch' });
  expect((await ca.next('error')).code).toBeDefined();
  ca.send(base);
  expect(await cb.next('state', (m) => m.sid === wa.sid && m.pose === '')).toMatchObject({ pose: '', carry: '' });
});

it('shows the voice effect to everyone, and to a person who joins later; unknown effects are refused', async () => {
  const a = await signup('เสียงแปลก');
  const b = await signup('คนฟัง');
  const c = await signup('มาทีหลังอีก');
  const house = await newHouse(a.cookie, 'บ้านเปลี่ยนเสียง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const wa = await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  await ca.next('join');
  const base = {
    t: 'state',
    zone: 'yard',
    status: 'free',
    mic: false,
    cam: false,
    share: false,
    sit: false,
    lock: false,
    call: false,
  };

  ca.send({ ...base, fx: 'robot' });
  expect(await cb.next('state', (m) => m.sid === wa.sid)).toMatchObject({ fx: 'robot' });
  const cc = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
  const hello = await cc.next('welcome');
  expect(hello.peers.find((p: { sid: number }) => p.sid === wa.sid)).toMatchObject({ fx: 'robot' });
  ca.send({ ...base, fx: 'chipmunk' });
  expect((await ca.next('error')).code).toBeDefined();
  // a client that sends none (an older one) means the plain voice
  ca.send(base);
  expect(await cb.next('state', (m) => m.sid === wa.sid && m.fx === '')).toMatchObject({ fx: '' });
});

it('keeps chat rooms to the people picked: staff make, change and delete them', async () => {
  const a = await signup('เจ้าบ้าน');
  const b = await signup('ในห้อง');
  const c = await signup('นอกห้อง');
  const house = await newHouse(a.cookie, 'บ้านมีห้อง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  const cc = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
  await cc.next('welcome');

  // members cannot make rooms
  cb.send({ t: 'ch.add', name: 'ห้องลับ', members: [b.uid] });
  expect((await cb.next('error')).code).toBe('not_allowed');

  // the owner makes a room for b; b and the owner hear of it, c does not
  ca.send({ t: 'ch.add', name: 'ทีมงาน', members: [b.uid, 'nobody'] });
  const room = (await cb.next('ch')).channel;
  expect(room).toMatchObject({ name: 'ทีมงาน', members: [b.uid] });
  expect((await ca.next('ch')).channel.id).toBe(room.id);

  // a message in the room reaches the room only, and c cannot read or write it
  cb.send({ t: 'chat', text: 'เฉพาะในห้อง', scope: 'all', ch: room.id });
  expect((await ca.next('chat')).msg).toMatchObject({ text: 'เฉพาะในห้อง', ch: room.id });
  cc.send({ t: 'chat', text: 'แอบส่ง', scope: 'all', ch: room.id });
  expect((await cc.next('error')).code).toBe('not_allowed');
  cc.send({ t: 'ch.sync', id: room.id });
  expect((await cc.next('error')).code).toBe('not_allowed');
  cb.send({ t: 'ch.sync', id: room.id });
  expect((await cb.next('ch.chats')).msgs.map((m) => m.text)).toEqual(['เฉพาะในห้อง']);

  // room messages stay out of the whole-house history, and a late joiner sees only their rooms
  const late = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
  const wl = await late.next('welcome');
  expect(wl.channels).toEqual([]);
  expect(wl.chat.some((m) => m.text === 'เฉพาะในห้อง')).toBe(false);

  // moving the room to c: b loses it, c gains it
  ca.send({ t: 'ch.edit', id: room.id, name: 'ทีมใหม่', members: [c.uid] });
  expect((await cb.next('ch.gone')).id).toBe(room.id);
  expect((await cc.next('ch')).channel).toMatchObject({ name: 'ทีมใหม่', members: [c.uid] });

  // deleting tells whoever could see it
  ca.send({ t: 'ch.del', id: room.id });
  expect((await cc.next('ch.gone')).id).toBe(room.id);
  expect(cc.msgs.some((m) => m.t === 'chat' && m.msg.text === 'เฉพาะในห้อง')).toBe(false);
});

it('lets staff place, move and delete furniture while everyone in the house sees it', async () => {
  const a = await signup('เจ้าบ้าน');
  const b = await signup('สมาชิก');
  const house = await newHouse(a.cookie, 'บ้านแต่ง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');

  // members cannot decorate
  cb.send({ t: 'decor.add', item: 'lamp-1', x: 100, y: 100 });
  expect((await cb.next('error')).code).toBe('not_allowed');
  cb.send({ t: 'decor.del', id: 1 });
  expect((await cb.next('error')).code).toBe('not_allowed');

  // the owner places a piece: both hear of it
  ca.send({ t: 'decor.add', item: 'lamp-1', x: 100, y: 120 });
  const placed = (await cb.next('decor')).decor;
  expect(placed).toMatchObject({ item: 'lamp-1', x: 100, y: 120 });
  expect((await ca.next('decor')).decor.id).toBe(placed.id);

  // moving it
  ca.send({ t: 'decor.move', id: placed.id, x: 200, y: 140 });
  expect((await cb.next('decor', (m) => m.decor.x === 200)).decor).toMatchObject({ id: placed.id, x: 200, y: 140 });

  // a new connection gets it in the welcome
  const late = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  expect((await late.next('welcome')).decor?.filter((d) => d.by !== LEGACY_BY)).toMatchObject([
    { id: placed.id, item: 'lamp-1', x: 200, y: 140 },
  ]);

  // unknown ids are refused
  ca.send({ t: 'decor.move', id: 9999, x: 1, y: 1 });
  expect((await ca.next('error')).code).toBe('no_decor');

  // a bad item id never reaches the handler
  ca.send({ t: 'decor.add', item: 'Bad Item!', x: 1, y: 1 } as never);
  expect((await ca.next('error', (m) => m.code === 'bad_message')).code).toBe('bad_message');

  // turning and mirroring: decorators only; lighting: any member
  cb.send({ t: 'decor.set', id: placed.id, flip: true });
  expect((await cb.next('error')).code).toBe('not_allowed');
  ca.send({ t: 'decor.set', id: placed.id, turn: 1, flip: true });
  expect((await cb.next('decor', (m) => m.decor.flip === true)).decor).toMatchObject({ turn: 1, flip: true });
  cb.send({ t: 'decor.set', id: placed.id, on: true });
  expect((await ca.next('decor', (m) => m.decor.on === true)).decor).toMatchObject({ turn: 1, flip: true, on: true });

  // stretchable tables: the size is stored and broadcast; out-of-range sizes never reach the handler
  ca.send({ t: 'decor.add', item: 'table-wood', x: 60, y: 100, w: 92, h: 39 });
  const table = (await cb.next('decor', (m) => m.decor.item === 'table-wood')).decor;
  expect(table).toMatchObject({ w: 92, h: 39 });
  ca.send({ t: 'decor.set', id: table.id, w: 120, h: 40 });
  expect((await cb.next('decor', (m) => m.decor.w === 120)).decor).toMatchObject({ id: table.id, w: 120, h: 40 });
  ca.send({ t: 'decor.move', id: table.id, x: 70, y: 110 });
  expect((await cb.next('decor', (m) => m.decor.x === 70)).decor).toMatchObject({ w: 120, h: 40 });
  ca.send({ t: 'decor.set', id: table.id, w: 500 } as never);
  expect((await ca.next('error', (m) => m.code === 'bad_message')).code).toBe('bad_message');
  ca.send({ t: 'decor.set', id: table.id, h: 5 } as never);
  expect((await ca.next('error', (m) => m.code === 'bad_message')).code).toBe('bad_message');
  ca.send({ t: 'decor.add', item: 'table-wood', x: 60, y: 100, w: 90.5 } as never);
  expect((await ca.next('error', (m) => m.code === 'bad_message')).code).toBe('bad_message');
  // resizing needs decorate rights
  cb.send({ t: 'decor.set', id: table.id, w: 100, h: 40 });
  expect((await cb.next('error')).code).toBe('not_allowed');
  expect((await (await connect<M>(`/api/houses/${house.id}/ws`, b.cookie)).next('welcome')).decor).toContainEqual(
    expect.objectContaining({ id: table.id, w: 120, h: 40 }),
  );
  ca.send({ t: 'decor.del', id: table.id });
  await cb.next('decor.gone');

  // the owner lets the member decorate, then takes it back
  const decorRole = await grant(a.cookie, house.id, b.uid, ['decor']);
  expect(await cb.next('mroles')).toMatchObject({ uid: b.uid, roles: [decorRole] });
  cb.send({ t: 'decor.add', item: 'lamp-2', x: 10, y: 20, turn: 2 });
  const byB = (await ca.next('decor', (m) => m.decor.item === 'lamp-2')).decor;
  expect(byB).toMatchObject({ by: b.uid, turn: 2 });
  const fresh = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  expect((await fresh.next('welcome')).memberRoles).toEqual({ [b.uid]: [decorRole] });
  await api(`/api/houses/${house.id}/members/${b.uid}/roles`, {
    body: { role: decorRole, on: false },
    cookie: a.cookie,
  });
  expect(await cb.next('mroles', (m) => m.roles.length === 0)).toMatchObject({ uid: b.uid });
  cb.send({ t: 'decor.del', id: byB.id });
  expect((await cb.next('error')).code).toBe('not_allowed');
  expect(
    (
      await api(`/api/houses/${house.id}/members/nobody/roles`, {
        body: { role: decorRole, on: true },
        cookie: a.cookie,
      })
    ).status,
  ).toBe(404);

  // deleting
  ca.send({ t: 'decor.del', id: placed.id });
  expect((await cb.next('decor.gone')).id).toBe(placed.id);
});

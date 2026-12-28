import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { roomZone, type SpaceServerMsg, UNDO_MS } from '@tangwong/protocol';
import { afterEach, expect, it } from 'vitest';
import { expireSpeech, SPEECH_TTL, speechAvailable, transcribeClip } from '../src/meeting-speech';
import { SpaceDO } from '../src/space-do';
import { api, type Client, connect, inviteAndJoin, newHouse, ORIGIN, signup } from './helpers';

const DAY = 86_400_000;
const clients: Client<SpaceServerMsg>[] = [];
afterEach(() => {
  for (const c of clients.splice(0)) c.ws.close();
});

function fakeService(fetch: Fetcher['fetch']): Fetcher {
  return {
    fetch,
    connect() {
      throw new Error('unexpected socket');
    },
  };
}

async function tab(path: string, user: Awaited<ReturnType<typeof signup>>) {
  const c = await connect<SpaceServerMsg>(`${path}/ws`, user.cookie);
  clients.push(c);
  const { sid, speech } = await c.next('welcome');
  expect(speech).toBe(true);
  const state = async (changes: Record<string, unknown> = {}) => {
    c.send({
      t: 'state',
      zone: 'meet',
      status: 'free',
      mic: true,
      cam: false,
      share: false,
      sit: true,
      lock: false,
      call: false,
      pair: 0,
      ...changes,
    });
    await c.next('state', (m) => m.sid === sid);
  };
  const page = (before?: number) => {
    c.send({ t: 'mt.transcript.sync', before });
    return c.next('mt.transcript');
  };
  const headers = () => ({
    'X-Meeting-Session': String(sid),
    'X-Meeting-Room': 'meet',
    'X-Meeting-Clip': crypto.randomUUID(),
    'X-Meeting-Age': '0',
  });
  const speechPath = `${path}/meeting-speech`;
  const pcm = async (size = 3200, extra: Record<string, string> = {}, marker = 0) => {
    const body = new Uint8Array(size);
    body[0] = marker;
    return (
      await SELF.fetch(ORIGIN + speechPath, {
        method: 'POST',
        headers: {
          Cookie: user.cookie,
          Origin: ORIGIN,
          'Content-Type': 'application/octet-stream',
          ...headers(),
          ...extra,
        },
        body,
      })
    ).status;
  };
  const text = async (body: unknown, extra: Record<string, string> = {}) =>
    (await api(speechPath, { cookie: user.cookie, headers: { ...headers(), ...extra }, body })).status;
  return { ...user, sid, c, state, page, pcm, text };
}

async function setup() {
  const owner = await signup('ต้น');
  const { id } = await newHouse(owner.cookie);
  const path = `/api/houses/${id}`;
  const a = await tab(path, owner);
  const join = async (name: string) => {
    const user = await signup(name);
    await inviteAndJoin(owner.cookie, user.cookie, id);
    return tab(path, user);
  };
  return { path, a, join, stub: env.SPACE.get(env.SPACE.idFromName(id)) };
}

it('authenticates uploads, checks membership and bounds PCM, text and clip metadata', async () => {
  const { a } = await setup();
  await a.state();
  expect(await a.pcm(3200, { Cookie: '' })).toBe(401);
  expect(await a.pcm(3200, { Origin: 'https://other.test' })).toBe(403);
  expect(await a.pcm(3200, { Cookie: (await signup('นอกบ้าน')).cookie })).toBe(403);
  expect(await a.pcm(3200, { 'Content-Type': 'audio/wav' })).toBe(400);
  expect(await a.pcm(3198)).toBe(400);
  expect(await a.pcm(3201)).toBe(400);
  expect(await a.pcm(320002)).toBe(413);
  for (const [key, value] of Object.entries({ Session: '0', Room: 'under', Clip: 'abc', Age: '90001' }))
    expect(await a.pcm(3200, { [`X-Meeting-${key}`]: value })).toBe(400);
  expect(await a.text({ text: ' ' })).toBe(400);
  expect(await a.text({ text: 'ก'.repeat(501) })).toBe(400);
  expect(await a.text({ text: 'a'.repeat(9000) })).toBe(413);
  expect((await a.page()).msgs).toEqual([]);
});

it('keeps legacy tabs on Paxa and enables the private GPU route only for a recognized per-clip capability', async () => {
  const { a } = await setup();
  await a.state();
  const engine = async (headers: Record<string, string>) => {
    expect(await a.pcm(3200, headers, 4)).toBe(200);
    return (await a.c.next('mt.speech')).msg.text;
  };
  expect(await engine({})).toBe('Paxa');
  expect(await engine({ 'X-Speech-Engine': 'gpu-v1' })).toBe('Paxa');
  expect(await engine({ 'X-Meeting-ASR': 'gpu-v2' })).toBe('Paxa');
  expect(await engine({ 'X-Meeting-ASR': 'gpu-v1' })).toBe('gpu-v1');
  expect(await engine({})).toBe('Paxa');
  expect(await a.text({ text: 'ในเครื่อง' }, { 'X-Meeting-ASR': 'gpu-v1' })).toBe(200);
  expect((await a.c.next('mt.speech')).msg.text).toBe('ในเครื่อง');
});

it('requires the exact live tab, meeting zone and open mic, excluding private calls, pairs and groups', async () => {
  const { a, join } = await setup();
  const b = await join('แพรว');
  await b.state();
  expect(await a.pcm(3200, { 'X-Meeting-Session': String(b.sid) })).toBe(403);
  await a.state({ zone: 'under' });
  expect(await a.pcm()).toBe(403);
  await a.state({ mic: false });
  expect(await a.pcm()).toBe(403);
  expect(await a.text({ text: 'ทดสอบ' })).toBe(403);
  await a.state({ call: true });
  expect(await a.pcm()).toBe(403);
  await a.state({ pair: b.sid });
  expect(await a.pcm()).toBe(403);
  await a.state();
  expect(await a.pcm(3200, { 'X-Meeting-Room': 'rm1' })).toBe(403);
  a.c.send({ t: 'grp.invite', uids: [b.uid] });
  const { id } = await b.c.next('grp.invite');
  b.c.send({ t: 'grp.accept', id });
  await a.c.next('grp');
  expect(await a.pcm()).toBe(403);
  expect((await b.page()).msgs).toEqual([]);
});

it('allows a final utterance on mute only within the short flush window', async () => {
  const { a, stub } = await setup();
  await a.state();
  await a.state({ mic: false });
  expect(await a.pcm(3200, { 'X-Meeting-Age': '2000' })).toBe(200);
  await runInDurableObject(stub, (_o, state) => {
    const ws = state.getWebSockets(`sid:${a.sid}`)[0]!;
    ws.serializeAttachment({ ...ws.deserializeAttachment(), speechMutedAt: Date.now() - 11000 });
  });
  expect(await a.pcm(3200, { 'X-Meeting-Age': '12000' })).toBe(403);
  expect((await a.page()).msgs).toHaveLength(1);
});

it('timestamps and attributes clips on the server, deduplicates per speaker and erases only their lines', async () => {
  const { a, join, path, stub } = await setup();
  const b = await join('แพรว');
  const outside = await join('บอย');
  await a.state();
  await b.state();
  const clip = { 'X-Meeting-Clip': crypto.randomUUID() };
  const start = Date.now();
  expect(await a.pcm(3200, { ...clip, 'X-Meeting-Age': '2000', 'X-Tw-Uid': b.uid })).toBe(200);
  const { msg } = await b.c.next('mt.speech');
  expect(msg).toMatchObject({ uid: a.uid, name: 'ต้น', text: 'ทดสอบ 3200' });
  expect(msg.at).toBeGreaterThanOrEqual(start - 2000);
  expect(msg.at).toBeLessThanOrEqual(Date.now() - 2000);
  expect((await a.c.next('mt.speech')).msg).toEqual(msg);
  // A retry must skip inference, even when the synthetic service would return 503.
  expect(await a.pcm(3200, clip, 1)).toBe(200);
  expect(await b.text({ text: '  ข้อความ  ', uid: a.uid, name: 'ปลอม', at: 1 }, clip)).toBe(200);
  const reply = (await a.c.next('mt.speech')).msg;
  expect(reply).toMatchObject({ uid: b.uid, name: 'แพรว', text: 'ข้อความ' });
  expect(reply.at).toBeGreaterThanOrEqual(start);
  expect((await a.page()).msgs).toEqual([msg, reply]);
  outside.c.send({ t: 'mt.transcript.sync' });
  expect((await outside.c.next('error')).code).toBe('mt_not_in_room');
  expect(outside.c.msgs.some((m) => m.t === 'mt.speech' || m.t === 'mt.transcript')).toBe(false);
  // Forget-me also removes a speaker's older lines that are outside the most recent page.
  await runInDurableObject(stub, (_o, state) => {
    state.storage.sql.exec(
      `INSERT INTO meeting_speech(room,uid,name,text,at,clip)
       SELECT 'rm1',uid,name,text,?,? FROM meeting_speech WHERE uid=?`,
      Date.now() - 89 * DAY,
      crypto.randomUUID(),
      b.uid,
    );
  });
  expect((await api(`${path}/forget-me`, { cookie: b.cookie, body: {} })).status).toBe(200);
  expect((await a.c.next('purge')).uid).toBe(b.uid);
  expect((await a.page()).msgs).toEqual([msg]);
  await runInDurableObject(stub, (_o, state) => {
    expect(state.storage.sql.exec('SELECT uid FROM meeting_speech').toArray()).toEqual([{ uid: a.uid }]);
  });
});

it('persists only transcript fields, keeps text beyond 24 hours and expires it exactly at 90 days', async () => {
  const { a, stub } = await setup();
  await a.state();
  expect(SPEECH_TTL).toBe(90 * DAY);
  const clip = crypto.randomUUID();
  expect(await a.pcm(320000, { 'X-Meeting-Clip': clip }, 42)).toBe(200);
  const { msg } = await a.c.next('mt.speech');
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    expect(sql.exec('SELECT * FROM meeting_speech').one()).toEqual({
      id: msg.id,
      uid: a.uid,
      name: 'ต้น',
      room: 'meet',
      at: msg.at,
      text: 'ทดสอบ 320000',
      clip,
    });
    expect((await state.storage.list()).size).toBe(0);
    expect(await state.storage.getAlarm()).toBe(msg.at + 90 * DAY);
    // A pending alarm created by the old 24-hour policy must reschedule instead of erasing text.
    const at = Date.now() - DAY - 1;
    sql.exec('UPDATE meeting_speech SET at=?', at);
    await o.alarm();
    expect(await state.storage.getAlarm()).toBe(at + 90 * DAY);
    expireSpeech(sql, at + 90 * DAY - 1);
    expect(sql.exec('SELECT text FROM meeting_speech').one().text).toBe(msg.text);
    expireSpeech(sql, at + 90 * DAY);
    expect(sql.exec('SELECT * FROM meeting_speech').toArray()).toEqual([]);
    await o.alarm();
    expect(await state.storage.getAlarm()).toBeNull();
  });
});

it('pages only current room lines and hides expired text even before the alarm deletes it', async () => {
  const { a, stub } = await setup();
  await a.state();
  await runInDurableObject(stub, (_o, state) => {
    const add = (room: string, text: string, at = Date.now()) =>
      state.storage.sql.exec(
        'INSERT INTO meeting_speech(room,uid,name,text,at,clip) VALUES(?,?,?,?,?,?)',
        room,
        a.uid,
        'ต้น',
        text,
        at,
        crypto.randomUUID(),
      );
    add('meet', '1', Date.now() - 90 * DAY + 60_000);
    add('meet', '2', Date.now() - DAY - 1);
    for (let n = 3; n <= 102; n++) add('meet', String(n));
    add('rm1', 'other');
    add('meet', 'expired', Date.now() - 90 * DAY);
    add('rm1', 'expired too', Date.now() - 91 * DAY);
  });
  const latest = await a.page();
  expect(latest).toMatchObject({ more: true, older: false });
  expect(latest.msgs.map((m) => m.text)).toEqual(Array.from({ length: 100 }, (_, i) => String(i + 3)));
  const earlier = await a.page(latest.msgs[0]!.id);
  expect(earlier).toMatchObject({ more: false, older: true });
  expect(earlier.msgs.map((m) => m.text)).toEqual(['1', '2']);
  const download = { token: crypto.randomUUID(), from: earlier.msgs[1]!.at, until: latest.msgs[0]!.at };
  a.c.send({ t: 'mt.transcript.sync', download });
  const selected = await a.c.next('mt.transcript');
  expect(selected.token).toBe(download.token);
  expect(selected.msgs.map((m) => m.text)).toEqual(['2']);
  expect(selected.more).toBe(false);
  a.c.send({
    t: 'mt.transcript.sync',
    download: { ...download, from: 0, until: Date.now() + 1 },
    before: latest.msgs[0]!.id,
  });
  expect((await a.c.next('mt.transcript')).msgs.map((m) => m.text)).toEqual(['1', '2']);
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    await o.alarm();
    expect(state.storage.sql.exec('SELECT count(*) AS n FROM meeting_speech').one().n).toBe(103);
  });
});

it('deletes a removed room’s transcript after the undo window without waiting for another edit', async () => {
  const { a, stub } = await setup();
  a.c.send({ t: 'land.add', x: 59, y: 0, w: 40, h: 40 });
  await a.c.next('layout', (m) => m.did === 'land');
  a.c.send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 2 });
  const id = (await a.c.next('layout', (m) => m.did === 'prefab')).layout.rooms[0]!.id;
  const room = roomZone(id);
  await a.state({ zone: room });
  expect(await a.text({ text: 'หนึ่ง' }, { 'X-Meeting-Room': room })).toBe(200);
  await a.state();
  expect(await a.text({ text: 'สอง' })).toBe(200);
  a.c.send({ t: 'room.del', id });
  await a.c.next('layout', (m) => m.did === 'room.del');
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const sql = state.storage.sql;
    const at = sql.exec<{ deleted_at: number }>('SELECT deleted_at FROM rooms WHERE id=?', id).one().deleted_at;
    expect(await state.storage.getAlarm()).toBe(at + UNDO_MS + 1);
    expireSpeech(sql, at + UNDO_MS);
    expect(sql.exec('SELECT text FROM meeting_speech WHERE room=?', room).one().text).toBe('หนึ่ง');
    sql.exec('UPDATE rooms SET deleted_at=? WHERE id=?', Date.now() - UNDO_MS - 1, id);
    await o.alarm();
    const row = sql.exec<{ room: string; at: number }>('SELECT room,at FROM meeting_speech').one();
    expect(row.room).toBe('meet');
    expect(await state.storage.getAlarm()).toBe(row.at + 90 * DAY);
  });
});

it('fails closed without a tagged service and discards in-flight results if the speaker leaves', async () => {
  const { a, stub } = await setup();
  await a.state();
  expect(speechAvailable({ ...env, SPEECH: undefined } as unknown as Env)).toBe(false);
  const header = { sid: a.sid, room: 'meet', clip: crypto.randomUUID(), age: 0 };
  await runInDurableObject(stub, async (_o, state) => {
    const off = new SpaceDO(state, { ...env, CF_VERSION_METADATA: { ...env.CF_VERSION_METADATA, tag: '' } });
    expect(await off.meetingSpeech(a.uid, header, 'ทดสอบ')).toBe(503);
    expect(await off.meetingSpeech(a.uid, header, new ArrayBuffer(3200))).toBe(503);
    const service = fakeService(async () => {
      const ws = state.getWebSockets(`sid:${a.sid}`)[0]!;
      ws.serializeAttachment({ ...ws.deserializeAttachment(), zone: 'under' });
      return Response.json({ text: 'ทดสอบ' });
    });
    const active = new SpaceDO(state, { ...env, SPEECH: service });
    expect(await active.meetingSpeech(a.uid, header, new ArrayBuffer(3200))).toBe(403);
    expect(state.storage.sql.exec('SELECT * FROM meeting_speech').toArray()).toEqual([]);
  });
});

it('handles unavailable and malformed inference, ignores silence, and caps uploaded audio per tab', async () => {
  const { a } = await setup();
  await a.state();
  const offline = fakeService(() => Promise.reject(new Error('offline')));
  expect(await transcribeClip(offline, new ArrayBuffer(3200))).toBeNull();
  expect(await a.pcm(3200, {}, 1)).toBe(503);
  expect(await a.pcm(3200, {}, 2)).toBe(503);
  for (let i = 0; i < 7; i++) expect(await a.pcm(320000, {}, 3)).toBe(200);
  expect(await a.pcm(320000, {}, 3)).toBe(429);
  expect((await a.page()).msgs).toEqual([]);
});

it('reads the tagged speaker again and drops an in-flight transcription after leaving the room', async () => {
  const { a, stub } = await setup();
  await a.state();
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const ws = state.getWebSockets(`sid:${a.sid}`)[0]!;
    const attachment = ws.deserializeAttachment();
    const pending = o.meetingSpeech(
      a.uid,
      { sid: a.sid, room: 'meet', age: 0, clip: crypto.randomUUID() },
      new ArrayBuffer(3200),
    );
    ws.serializeAttachment({ ...attachment, zone: 'yard' });
    expect(await pending).toBe(403);
    expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM meeting_speech').one().n).toBe(0);
  });
});

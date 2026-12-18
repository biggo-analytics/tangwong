import { env, runInDurableObject } from 'cloudflare:test';
import { roomZone, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { postStandup, slackRoute } from '../src/standup-slack';
import { connect, newHouse, signup } from './helpers';

const route = { house: 'fakehouse1', room: 'rm2', channel: 'C0000000000', token: `xoxb-${crypto.randomUUID()}` };
const receipt = () => Response.json({ ok: true, ts: '100.123', channel: route.channel });
afterEach(() => {
  vi.restoreAllMocks();
});

it('requires an explicit single-house, single-room bot route', () => {
  for (const bad of [
    undefined,
    '{',
    'null',
    '{}',
    ...[{ house: '*' }, { room: '' }, { room: 'rm0' }, { channel: '@everyone' }, { token: 'invalid' }].map((r) =>
      JSON.stringify({ ...route, ...r }),
    ),
  ])
    expect(slackRoute(bad)).toBeUndefined();
  expect(slackRoute(JSON.stringify(route))).toEqual(route);
});

it('sends long summaries as safe plain text in order and threads continuation messages', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    // Exercise workerd's RequestInit validation even though Slack itself is offline.
    const outbound = new Request(url, init);
    expect(outbound.redirect).toBe('manual');
    return receipt();
  });
  const text = `${'ก'.repeat(2799)}🦊 <!channel> <@U123>\n${'งานของทีม\n'.repeat(3300)}`;
  expect(await postStandup(route, text)).toBe(true);
  expect(request).toHaveBeenCalledTimes(2);
  const all: string[] = [];
  for (const [index, [url, opts]] of request.mock.calls.entries()) {
    expect(url).toBe('https://slack.com/api/chat.postMessage');
    expect(opts?.redirect).toBe('manual');
    expect(new Headers(opts?.headers).get('Authorization')).toBe(`Bearer ${route.token}`);
    const body = JSON.parse(String(opts?.body));
    expect(body.thread_ts).toBe(index ? '100.123' : undefined);
    expect(body.channel).toBe(route.channel);
    expect(body.text).toBeUndefined();
    expect(body.unfurl_links).toBe(false);
    for (const block of body.blocks) {
      expect(block.text.type).toBe('plain_text');
      expect(block.text.text.length).toBeLessThanOrEqual(2800);
      expect(block.text.text).not.toMatch(/[\uD800-\uDBFF]$/);
      all.push(block.text.text);
    }
  }
  expect(all.join('')).toBe(text);
});

it('rejects redirects without forwarding the bot token and logs only safe failure categories', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const request = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.redirect('https://other.invalid/', 307))
    .mockResolvedValueOnce(Response.json({ ok: false, error: 'missing_scope' }))
    .mockResolvedValueOnce(Response.json({ ok: false, error: route.token }))
    .mockRejectedValueOnce(new Error(route.token));
  for (const code of ['http', 'missing_scope', 'rejected', 'transport']) {
    expect(await postStandup(route, 'private report')).toBe(false);
    expect(JSON.parse(log.mock.calls.at(-1)![0])).toMatchObject({ msg: 'standup_slack_failed', code });
  }
  expect(request).toHaveBeenCalledTimes(4);
  const logged = JSON.stringify(log.mock.calls);
  for (const value of [route.token, route.channel, 'private report', 'other.invalid'])
    expect(logged).not.toContain(value);
});

it('retries only a short explicit rate limit and checks Slack acknowledgements', async () => {
  const request = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementationOnce(async () => new Response(null, { status: 429, headers: { 'retry-after': '1' } }))
    .mockImplementationOnce(async () => receipt());
  expect(await postStandup(route, 'สรุป')).toBe(true);
  expect(request).toHaveBeenCalledTimes(2);
  for (const response of [
    new Response(null, { status: 429 }),
    new Response(null, { status: 500 }),
    Response.json({ ok: false }),
    Response.json({
      ok: true,
      ts: '2',
      channel: route.channel,
      response_metadata: { warnings: ['message_truncated'] },
    }),
    new Response('invalid'),
  ]) {
    request.mockClear().mockImplementationOnce(async () => response);
    expect(await postStandup(route, 'สรุป')).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  }
});

it('posts once on an actual finish, never on edits, rejected duplicate ends or unrelated rooms', async () => {
  const owner = await signup('ต้น');
  const house = await newHouse(owner.cookie);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => receipt());
  const socket = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  expect((await socket.next('welcome')).meet.slackDaily).toBeUndefined();
  const configure = (room: string) =>
    runInDurableObject(stub, (obj: SpaceDO) => {
      Object.assign(obj, { dailySlack: { ...route, house: house.id, room } });
    });
  await configure('rm2');
  socket.send({
    t: 'state',
    zone: 'meet',
    status: 'free',
    mic: false,
    cam: false,
    share: false,
    sit: true,
    lock: false,
    call: false,
  });
  const start = async () => {
    socket.send({ t: 'mt.start', shuffle: false, secs: 90 });
    return (await socket.next('mt', (m) => !!m.meet.standup)).meet;
  };
  expect((await start()).slackDaily).toBeUndefined();
  socket.send({ t: 'mt.end' });
  await socket.next('mt', (m) => !m.meet.standup);
  await configure('meet');
  expect((await start()).slackDaily).toBe(true);
  socket.send({ t: 'mt.chat', text: 'เฉพาะในห้อง' });
  socket.send({ t: 'mt.update', yesterday: '', today: 'ตรวจมือถือ', blockers: 'รอสิทธิ์' });
  await socket.next('mt', (m) => m.meet.updates.length === 1);
  expect(request).not.toHaveBeenCalled();
  socket.send({ t: 'mt.next' });
  const done = await socket.next('mt', (m) => m.meet.history[0]?.slack === 'sent');
  expect(JSON.stringify(done)).not.toContain(route.token);
  socket.send({ t: 'mt.end' });
  await socket.next('error');
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]?.[1]?.body).toContain('ตรวจมือถือ');
  expect(request.mock.calls[0]?.[1]?.body).not.toContain('เฉพาะในห้อง');
  request.mockImplementationOnce(async () => Response.json({ ok: false }));
  await start();
  socket.send({ t: 'mt.end' });
  await socket.next('mt', (m) => m.meet.history[0]?.slack === 'failed');
  expect(request).toHaveBeenCalledTimes(2);
  socket.ws.close();
});

it('keeps a delayed Slack receipt for undo without broadcasting the deleted room', async () => {
  const owner = await signup('ต้น');
  const house = await newHouse(owner.cookie);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const socket = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  await socket.next('welcome');
  socket.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await socket.next('layout', (m) => m.did === 'land');
  socket.send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 2 });
  const id = (await socket.next('layout', (m) => m.did === 'prefab')).room!;
  const room = roomZone(id);
  await runInDurableObject(stub, (obj: SpaceDO) => {
    Object.assign(obj, { dailySlack: { ...route, house: house.id, room } });
  });
  let reply!: () => void;
  const pending = new Promise<void>((resolve) => {
    reply = resolve;
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    await pending;
    return receipt();
  });
  const state = {
    t: 'state',
    status: 'free',
    mic: false,
    cam: false,
    share: false,
    sit: false,
    lock: false,
    call: false,
  };
  socket.send({ ...state, zone: room });
  socket.send({ t: 'mt.start', room, shuffle: false, secs: 90 });
  socket.send({ t: 'mt.end', room });
  await socket.next('mt.room', (m) => m.zone === room && m.meet.history[0]?.slack === 'sending');
  socket.send({ ...state, zone: 'yard' });
  socket.send({ t: 'room.del', id });
  await socket.next('layout', (m) => m.did === 'room.del');
  reply();
  await vi.waitFor(async () => {
    const status = await runInDurableObject(
      stub,
      (_obj: SpaceDO, state) =>
        state.storage.sql
          .exec<{ status: string }>(
            "SELECT json_extract(v, '$.history[0].slack') AS status FROM kv WHERE k=?",
            `meet:${room}`,
          )
          .one().status,
    );
    expect(status).toBe('sent');
  });
  // The rejected lookup confirms every earlier frame has arrived while the room is still hidden.
  socket.send({ t: 'mt.chat.sync', room });
  await socket.next('error', (m) => m.code === 'mt_no_room');
  expect(socket.msgs.some((m) => m.t === 'mt.room' && m.zone === room && m.meet.history[0]?.slack === 'sent')).toBe(
    false,
  );
  socket.send({ t: 'room.undo', id });
  await socket.next('layout', (m) => m.did === 'room.undo');
  await socket.next('mt.room', (m) => m.zone === room && m.meet.history[0]?.slack === 'sent');
  socket.ws.close();
});

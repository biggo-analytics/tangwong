import { env, runInDurableObject } from 'cloudflare:test';
import { dayKey } from '@tangwong/meeting';
import type { SpaceServerMsg, StandupPreview } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { SpaceDO } from '../src/space-do';
import { api, type Client, connect, inviteAndJoin, newHouse, signup } from './helpers';

const clients: Client<SpaceServerMsg>[] = [];
afterEach(() => {
  for (const c of clients.splice(0)) c.ws.close();
  vi.restoreAllMocks();
});

async function setup() {
  const owner = await signup('ต้น');
  const { id } = await newHouse(owner.cookie);
  const friend = await signup('เพื่อน');
  await inviteAndJoin(owner.cookie, friend.cookie, id);
  const stub = env.SPACE.get(env.SPACE.idFromName(id));
  const link = (group: string | null) => runInDurableObject(stub, (o: SpaceDO) => o.setLineGroup(group));
  await link('house-group');
  const open = async (cookie: string) => {
    const c = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
    clients.push(c);
    const { sid } = await c.next('welcome');
    c.send({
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
    await c.next('state', (m) => m.sid === sid);
    const post = (fields: Record<string, unknown>) =>
      api(`/api/houses/${id}/standup-review`, {
        cookie,
        body: { room: 'meet', sid, provider: 'line', ...fields },
      });
    return { c, post, sid };
  };
  const a = await open(owner.cookie);
  const b = await open(friend.cookie);
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({}));
  return { ...a, friend: b, owner, link, request, stub };
}

it('sends only approved Daily text to the linked group once and invalidates a preview on relink', async () => {
  const { c, post, friend, link, request } = await setup();
  c.send({ t: 'mt.start', shuffle: false, secs: 90 });
  await c.next('mt', (m) => !!m.meet.standup);
  c.send({ t: 'mt.end' });
  const { meet } = await c.next('mt', (m) => !!m.meet.history[0]);
  const { id, startedAt, lineReview } = meet.history[0]!;
  expect(lineReview).toBe(true);
  const ref = { id, startedAt };
  const load = { ...ref, action: 'preview' };
  expect((await friend.post(load)).status).toBe(403);
  expect((await post({ ...load, to: 'other' })).status).toBe(400);
  const preview = async () => (await post(load)).json<StandupPreview>();
  const first = await preview();
  expect(JSON.stringify(first)).not.toContain('house-group');
  const send = (revision: string, text = 'ตรวจแล้ว') => post({ ...ref, action: 'send', revision, text });
  await link('changed-group');
  expect((await send(first.revision)).status).toBe(409);
  const current = await preview();
  expect((await send(current.revision, 'x'.repeat(4900))).status).toBe(403);
  expect(request).not.toHaveBeenCalled();
  const result = await Promise.all([send(current.revision), send(current.revision)]);
  expect(result.filter((r) => r.status === 200)).toHaveLength(1);
  await c.next('mt', (m) => m.meet.history[0]?.line === 'sent');
  expect(request).toHaveBeenCalledTimes(1);
  const [url, init] = request.mock.calls[0]!;
  expect(String(url)).toBe('https://api.line.me/v2/bot/message/push');
  expect(JSON.parse(String(init?.body))).toEqual({
    to: 'changed-group',
    messages: [{ type: 'text', text: `${current.header}\n\nตรวจแล้ว` }],
  });
  expect((await post(load)).status).toBe(403);
});

it('reserves a Daily review for the starter even when the starter is a member and the other attendee owns the house', async () => {
  const { friend, post, request } = await setup();
  friend.c.send({ t: 'mt.start', shuffle: false, secs: 90 });
  await friend.c.next('mt', (m) => !!m.meet.standup);
  friend.c.send({ t: 'mt.end' });
  const { meet } = await friend.c.next('mt', (m) => !!m.meet.history[0]);
  const { id, startedAt } = meet.history[0]!;
  const preview = { action: 'preview', id, startedAt };
  expect((await post(preview)).status).toBe(403);
  expect((await friend.post(preview)).status).toBe(200);
  expect(request).not.toHaveBeenCalled();
});

it('lets the owner review and approve meeting tasks without a speech service or recorded clips', async () => {
  const { c, owner, sid, request, stub } = await setup();
  c.send({ t: 'mt.add', list: 'todo', text: 'ส่งรายงาน', who: 'ต้น' });
  const { meet } = await c.next('mt', (m) => m.meet.todo.length === 1);
  const at = meet.todo[0]!.at;
  const ref = { provider: 'line', room: 'meet', sid, startedAt: at - 1, endedAt: at + 1 } as const;
  await runInDurableObject(stub, async (_o, state) => {
    const room = new SpaceDO(state, { ...env, SPEECH: undefined } as unknown as Env);
    const draft = await room.reviewStandup(owner.uid, { ...ref, action: 'meeting-preview' });
    if (typeof draft !== 'object' || !('revision' in draft)) throw new Error('Missing task preview');
    expect(draft).toMatchObject({ clips: 0, canSend: true });
    expect(draft.text).toContain('ส่งรายงาน');
    expect(request).not.toHaveBeenCalled();
    const result = await room.reviewStandup(owner.uid, {
      ...ref,
      action: 'meeting-send',
      text: draft.text,
      revision: draft.revision,
    });
    expect(result).toEqual({ ok: true, sent: true });
  });
  expect(request).toHaveBeenCalledOnce();
});

it('limits time range approval to the owner, rejects duplicate evidence after delivery failure and respects unlink', async () => {
  const { post, friend, owner, request, stub, link } = await setup();
  const now = Date.now();
  await runInDurableObject(stub, (_o, ctx) => {
    ctx.storage.sql.exec(
      'INSERT INTO meeting_speech(room,uid,name,text,at,clip) VALUES(?,?,?,?,?,?)',
      'meet',
      owner.uid,
      'ต้น',
      'วันนี้ทดสอบการประชุมแล้ว',
      now - 500,
      crypto.randomUUID(),
    );
  });
  const ref = { startedAt: now - 1000, endedAt: now };
  const load = { ...ref, action: 'meeting-preview' };
  const other = await (await friend.post(load)).json<StandupPreview>();
  expect(other.canSend).toBe(false);
  const send = { ...ref, action: 'meeting-send', text: 'ตรวจแล้ว' };
  expect((await friend.post({ ...send, revision: other.revision })).status).toBe(403);
  const draft = await (await post(load)).json<StandupPreview>();
  expect(draft.canSend).toBe(true);
  request.mockImplementationOnce(async () => new Response(null, { status: 502 }));
  expect(await (await post({ ...send, revision: draft.revision })).json()).toEqual({ ok: true, sent: false });
  expect((await post({ ...send, revision: draft.revision })).status).toBe(409);
  expect(request).toHaveBeenCalledTimes(1);
  await link(null);
  expect((await post(load)).status).toBe(403);
});

it('keeps an approval usable when the LINE daily quota is exhausted and delivers an exact-limit report intact', async () => {
  const { c, post, stub, request } = await setup();
  c.send({ t: 'mt.start', shuffle: false, secs: 90 });
  await c.next('mt', (m) => !!m.meet.standup);
  c.send({ t: 'mt.end' });
  const { meet } = await c.next('mt', (m) => !!m.meet.history[0]);
  const { id, startedAt } = meet.history[0]!;
  const draft = await (await post({ id, startedAt, action: 'preview' })).json<StandupPreview>();
  const text = `${'ก'.repeat(4900 - draft.header.length - 4)}📅`;
  const send = () => post({ id, startedAt, action: 'send', text, revision: draft.revision });
  const count = (n: number) =>
    runInDurableObject(stub, (_o, ctx) => {
      ctx.storage.sql.exec("INSERT OR REPLACE INTO kv(k,v) VALUES ('line:sent', ?)", `${dayKey(Date.now())}|${n}`);
    });
  await count(40);
  expect((await send()).status).toBe(403);
  expect(request).not.toHaveBeenCalled();
  await count(39);
  expect((await send()).status).toBe(200);
  await c.next('mt', (m) => m.meet.history[0]?.line === 'sent');
  const body = JSON.parse(String(request.mock.calls[0]![1]?.body));
  expect(body.messages[0].text).toEqual(`${draft.header}\n\n${text}`);
  expect(body.messages[0].text).toHaveLength(4900);
});

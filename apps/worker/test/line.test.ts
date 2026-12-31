import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { allowLineLink } from '../src/line';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, json, newHouse, ORIGIN, signup, waitFor } from './helpers';

const SECRET = 'line-bot-test-secret';

async function signed(body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  return btoa(String.fromCharCode(...sig));
}

async function hook(events: unknown[], signature?: string) {
  const body = JSON.stringify({ destination: 'U0', events });
  return SELF.fetch(`${ORIGIN}/api/line/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-line-signature': signature ?? (await signed(body)) },
    body,
  });
}

function lineApi() {
  const calls: { path: string; body: { to?: string; replyToken?: string; messages: { text: string }[] } }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ path: new URL(url).pathname, body: JSON.parse(String(init?.body)) });
    return new Response('{}', { status: 200 });
  });
  return calls;
}

afterEach(() => vi.restoreAllMocks());

it('links a LINE group with a one-time code, announces new games and reminds before they start', async () => {
  const owner = await signup('เจ้าของ');
  const friend = await signup('เพื่อน');
  const house = await newHouse(owner.cookie, 'บ้านริมคลอง');
  await inviteAndJoin(owner.cookie, friend.cookie, house.id);
  const calls = lineApi();

  // only staff can create a link code
  expect((await api(`/api/houses/${house.id}/line/link`, { body: {}, cookie: friend.cookie })).status).toBe(403);
  const { code } = await json<{ code: string }>(
    api(`/api/houses/${house.id}/line/link`, { body: {}, cookie: owner.cookie }),
  );
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

  // forged webhooks are refused
  expect((await hook([], 'bm90IGEgc2lnbmF0dXJl')).status).toBe(401);

  // ordinary chatter is ignored; the code links the group and the bot replies there
  const msg = (text: string) => ({
    type: 'message',
    replyToken: 'rt-1',
    source: { type: 'group', groupId: 'Cgroup123' },
    message: { type: 'text', text },
  });
  expect((await hook([null, {}, msg('ใครว่างคืนนี้')])).status).toBe(200);
  expect(calls).toHaveLength(0);
  expect((await hook([msg(`ตั้งวง ${code.toLowerCase()}`)])).status).toBe(200);
  await waitFor(() => calls.find((c) => c.path === '/v2/bot/message/reply'));
  expect(calls[0]!.body.messages[0]!.text).toContain('บ้านริมคลอง');
  expect(await json(api(`/api/houses/${house.id}/line`, { cookie: friend.cookie }))).toEqual({
    enabled: true,
    linked: true,
  });
  // the code works once
  await hook([msg(`ตั้งวง ${code}`)]);
  await waitFor(() => calls.filter((c) => c.path === '/v2/bot/message/reply').length === 2);
  expect(calls[1]!.body.messages[0]!.text).toContain('หมดอายุ');

  // a new game is announced in the group
  const ws = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  await ws.next('welcome');
  const at = Date.now() + 3 * 3_600_000;
  ws.send({ t: 'event.add', game: 'dummy', at, note: 'ใครแพ้ล้างจาน' });
  const { event } = await ws.next('event');
  const push = await waitFor(() => calls.find((c) => c.path === '/v2/bot/message/push'));
  expect(push.body.to).toBe('Cgroup123');
  expect(push.body.messages[0]!.text).toContain('นัดวงดัมมี่');
  expect(push.body.messages[0]!.text).toContain(`${ORIGIN}/h/${house.id}?event=${event.id}`);

  // 30 minutes before the start, the alarm reminds the group with who is coming
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  await runInDurableObject(stub, (_o: SpaceDO, state) => {
    state.storage.sql.exec('UPDATE events SET at = ?', Date.now() + 20 * 60_000);
  });
  await runDurableObjectAlarm(stub);
  const reminder = await waitFor(() => calls.filter((c) => c.path === '/v2/bot/message/push')[1]);
  expect(reminder.body.messages[0]!.text).toMatch(/^⏰ อีก \d+ นาที วงดัมมี่/);
  expect(reminder.body.messages[0]!.text).toContain('เจ้าของ');
  expect(reminder.body.messages[0]!.text).toContain(`${ORIGIN}/h/${house.id}?event=${event.id}`);
  // never twice
  await runDurableObjectAlarm(stub);
  expect(calls.filter((c) => c.path === '/v2/bot/message/push')).toHaveLength(2);

  // Unlink stops messages and invalidates any code generated before unlinking.
  const pending = await json<{ code: string }>(
    api(`/api/houses/${house.id}/line/link`, { body: {}, cookie: owner.cookie }),
  );
  expect((await api(`/api/houses/${house.id}/line/unlink`, { body: {}, cookie: owner.cookie })).status).toBe(200);
  await hook([msg(`ตั้งวง ${pending.code}`)]);
  expect(await json(api(`/api/houses/${house.id}/line`, { cookie: owner.cookie }))).toMatchObject({ linked: false });
  ws.send({ t: 'event.add', game: 'pokdeng', at: Date.now() + 5 * 3_600_000, note: '' });
  await ws.next('event');
  expect(calls.filter((c) => c.path === '/v2/bot/message/push')).toHaveLength(2);
});

it('forgets a link code when the house is handed over or deleted', async () => {
  const old = await signup('เจ้าของเดิม');
  const next = await signup('เจ้าของใหม่');
  const house = await newHouse(old.cookie, 'บ้านส่งต่อ');
  await inviteAndJoin(old.cookie, next.cookie, house.id);
  const calls = lineApi();
  const linkCode = async (cookie: string) =>
    (await json<{ code: string }>(api(`/api/houses/${house.id}/line/link`, { body: {}, cookie }))).code;
  // typed in a group of the person who made it
  const type = async (code: string) => {
    calls.length = 0;
    const text = { type: 'text', text: `ตั้งวง ${code}` };
    await hook([{ type: 'message', replyToken: 'rt', source: { type: 'group', groupId: 'Cother' }, message: text }]);
    const reply = await waitFor(() => calls.find((c) => c.path === '/v2/bot/message/reply'));
    return reply.body.messages[0]!.text;
  };
  const linked = () =>
    runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, state) =>
      state.storage.sql.exec("SELECT v FROM kv WHERE k = 'line'").toArray(),
    );
  const before = await linkCode(old.cookie);
  expect((await api(`/api/houses/${house.id}/transfer`, { cookie: old.cookie, body: { to: next.uid } })).status).toBe(
    200,
  );
  expect(await type(before)).toContain('หมดอายุ');
  expect(await linked()).toEqual([]);

  const last = await linkCode(next.cookie);
  expect((await api(`/api/houses/${house.id}/delete`, { cookie: next.cookie, body: { name: 'บ้านส่งต่อ' } })).status).toBe(
    200,
  );
  expect(await type(last)).toContain('หมดอายุ');
  expect(await linked()).toEqual([]);
});

it('limits link attempts using a pseudonymous key per group', async () => {
  const limit = vi.fn(async () => ({ success: false }));
  const bindings = { ...env, LIMITER: { limit } };
  expect(await allowLineLink(bindings, 'private-group')).toBe(false);
  expect(limit).toHaveBeenCalledWith({ key: expect.stringMatching(/^line-link:[a-zA-Z0-9_-]{43}$/) });
});

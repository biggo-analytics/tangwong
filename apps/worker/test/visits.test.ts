import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg, VisitMessage } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, newHouse, signup, waitFor } from './helpers';

async function lobby(target = 'meet=meet') {
  const owner = await signup('เจ้าบ้าน');
  const guest = await signup('ผู้มาเยือน');
  const { id } = await newHouse(owner.cookie);
  const path = `/api/houses/${id}`;
  const host = await connect<VisitMessage>(`${path}/visit?visit=new&${target}`, owner.cookie);
  const { code, now, until } = await host.next('visit');
  expect(until - now!).toBeGreaterThan(3590000);
  expect(until - now!).toBeLessThanOrEqual(3600000);
  const visitor = await connect<VisitMessage>(`${path}/visit?visit=${code}`, guest.cookie);
  const state = await visitor.next('visit');
  expect(state).toMatchObject({ waiting: true, people: [] });
  const list = await host.next('visit');
  expect(list.people.some((p) => p.waiting && p.sid === state.sid)).toBe(true);
  const admit = async () => {
    host.send({ t: 'admit', to: state.sid });
    expect(await visitor.next('visit')).toMatchObject({ waiting: false, host: false });
    await host.next('visit');
  };
  return { id, path, owner, guest, host, visitor, code, sid: state.sid, admit };
}
it('keeps waiting and admitted visitors off the house bus, including messages, media and history', async () => {
  const { path, owner, guest, host, visitor, code, sid, admit } = await lobby();
  const ice = () => api(`${path}/ice?visit=${code}`, { cookie: guest.cookie });
  const room = await connect<SpaceServerMsg>(`${path}/ws`, owner.cookie);
  await room.next('welcome');
  expect((await ice()).status).toBe(403);
  visitor.send({ t: 'admit', to: sid });
  visitor.send({ t: 'text', text: 'before admission' });
  await visitor.next('error');
  await visitor.next('error');
  await admit();
  expect((await ice()).status).toBe(200);
  expect((await api(path, { cookie: guest.cookie })).status).toBe(403);
  await expect(connect(`${path}/ws`, guest.cookie)).rejects.toThrow('403');
  room.send({ t: 'chat', text: 'internal only', scope: 'all' });
  await room.next('chat');
  visitor.send({ t: 'media', cam: true, share: false });
  expect((await host.next('visit')).people.find((p) => p.sid === sid)?.cam).toBe(true);
  await visitor.next('visit');
  visitor.send({ t: 'text', text: 'after admission' });
  expect(await host.next('text')).toMatchObject({ text: 'after admission' });
  expect(visitor.msgs.map((m) => m.t)).toEqual(['text']);
  host.send({ t: 'rtc', to: sid, data: { kind: 'hi' } });
  expect((await visitor.next('rtc')).data).toEqual({ kind: 'hi' });
  const offer = { kind: 'sdp', type: 'offer', sdp: `v=0\r\n${'a=rtpmap:96 VP8/90000\r\n'.repeat(330)}` };
  host.send({ t: 'rtc', to: sid, data: offer });
  expect((await visitor.next('rtc')).data).toEqual(offer);
  host.send({ t: 'remove', to: sid });
  await host.next('visit');
  expect((await ice()).status).toBe(403);
  host.ws.close();
  room.ws.close();
});
it('authorizes only a selected table with no old chat, and revokes the game connection with the host', async () => {
  const { path, host, guest, visitor, code, admit, owner } = await lobby('table=xo-1');
  const open = (id: string, cookie = guest.cookie) =>
    connect<
      { t: 'chats'; msgs: unknown[] } | { t: 'chat' } | { t: 'welcome' } | { t: 'state'; view: { you: number | null } }
    >(`${path}/tables/${id}/ws?visit=${code}`, cookie);
  const member = await connect<{ t: 'chat' }>(`${path}/tables/xo-1/ws`, owner.cookie);
  member.send({ t: 'chat', text: 'old game' });
  await member.next('chat');
  await expect(open('xo-1')).rejects.toThrow('403');
  await admit();
  await expect(open('xo-2')).rejects.toThrow('403');
  const table = await open('xo-1');
  expect((await table.next('chats')).msgs).toEqual([]);
  member.send({ t: 'chat', text: 'private during game' });
  await member.next('chat');
  table.send({ t: 'sit', seat: 0 });
  await table.next('state', (m) => m.view.you === 0);
  expect(table.msgs.some((m) => m.t === 'chat')).toBe(false);
  host.ws.close();
  await waitFor(() => visitor.ws.readyState !== WebSocket.OPEN);
  await waitFor(() => table.ws.readyState !== WebSocket.OPEN);
  await expect(open('xo-1')).rejects.toThrow('403');
  member.ws.close();
});
it('closes the lobby when expired even after hibernation, without creating a membership', async () => {
  const { id, guest, code, path, host, admit } = await lobby();
  await admit();
  const space = env.SPACE.get(env.SPACE.idFromName(id));
  await runInDurableObject(space, async (instance, ctx) => {
    for (const ws of ctx.getWebSockets('visitor')) {
      const info = ws.deserializeAttachment();
      ws.serializeAttachment({ ...info, until: Date.now() - 1 });
    }
    await instance.alarm();
  });
  await waitFor(() => host.ws.readyState !== WebSocket.OPEN);
  await expect(connect(`${path}/visit?visit=${code}`, guest.cookie)).rejects.toThrow('403');
  await expect(connect(`${path}/visit?visit=new&meet=meet`, guest.cookie)).rejects.toThrow('403');
});

it('revokes a signed-out nonmember on the periodic login check without putting them in the house index', async () => {
  const { id, guest, visitor, host, admit } = await lobby();
  await admit();
  expect((await api('/api/logout/all', { cookie: guest.cookie, body: {} })).status).toBe(200);
  const space = env.SPACE.get(env.SPACE.idFromName(id));
  await runInDurableObject(space, async (instance, ctx) => {
    for (const ws of ctx.getWebSockets('visitor')) {
      const info = ws.deserializeAttachment();
      ws.serializeAttachment({ ...info, checked: Date.now() - 61000 });
    }
    await instance.alarm();
  });
  await waitFor(() => visitor.ws.readyState !== WebSocket.OPEN);
  expect(host.ws.readyState).toBe(WebSocket.OPEN);
  host.ws.close();
});

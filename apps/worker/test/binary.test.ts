import {
  decodeEmoteRelay,
  decodeThrowRelay,
  encodeEmote,
  encodeTable,
  encodeThrow,
  OP_EMOTE,
  OP_TABLE,
  type SpaceServerMsg,
  type TableServerMsg,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, clearLegacy, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;
type T = TableServerMsg<unknown>;

it('throw and emote: binary in, binary relay to clients that asked for it and JSON to the others', async () => {
  const [u1, u2, u3] = [await signup('ต้น'), await signup('แพรว'), await signup('มด')];
  const house = await newHouse(u1.cookie, 'บ้านปา');
  for (const u of [u2, u3]) await inviteAndJoin(u1.cookie, u.cookie, house.id);
  const a = await connect<M>(`/api/houses/${house.id}/ws?bin=1`, u1.cookie);
  const b = await connect<M>(`/api/houses/${house.id}/ws?bin=1`, u2.cookie);
  const c = await connect<M>(`/api/houses/${house.id}/ws`, u3.cookie); // an old client
  const sidA = (await a.next('welcome')).sid;
  const sidB = (await b.next('welcome')).sid;
  await c.next('welcome');

  // a binary throw from a at b
  a.ws.send(encodeThrow({ item: 'egg', to: sidB }));
  await sleep(150);
  expect(b.bins.map((x) => decodeThrowRelay(x))).toContainEqual({ from: sidA, to: sidB, item: 'egg' });
  expect(await c.next('throw')).toEqual({ v: 1, t: 'throw', from: sidA, to: sidB, item: 'egg' });
  expect(c.bins).toHaveLength(0);

  // a JSON emote from the old client reaches the binary ones as binary
  c.send({ t: 'emote', e: 'heart' });
  await sleep(150);
  const sidC = (await b.bins.map((x) => decodeEmoteRelay(x)).find(Boolean))!.sid;
  expect(b.bins.map((x) => decodeEmoteRelay(x))).toContainEqual({ sid: sidC, e: 'heart' });

  // a binary emote from a
  a.ws.send(encodeEmote('fire'));
  expect(await c.next('emote', (m) => m.e === 'fire')).toEqual({ v: 1, t: 'emote', sid: sidA, e: 'fire' });

  // the checks of the JSON form: no such target, an emote that does not exist, a malformed frame
  a.ws.send(encodeThrow({ item: 'egg', to: 60_000 }));
  expect((await a.next('error')).code).toBe('no_target');
  a.ws.send(new Uint8Array([OP_EMOTE, 99]));
  expect((await a.next('error')).code).toBe('bad_message');
  a.ws.send(new Uint8Array([OP_EMOTE]));
  expect((await a.next('error')).code).toBe('bad_message');
});

it('throw and emote in binary count in the ordinary bucket (20 a second), like their JSON forms', async () => {
  const u1 = await signup('ต้น');
  const house = await newHouse(u1.cookie, 'บ้านปา');
  const a = await connect<M>(`/api/houses/${house.id}/ws?bin=1`, u1.cookie);
  await a.next('welcome');
  for (let i = 0; i < 30; i++) a.ws.send(encodeEmote('wave'));
  expect((await a.next('error')).code).toBe('rate_limited');
});

it('table frames: a game message as bytes is validated like its JSON text', async () => {
  const owner = await signup('ต้น');
  const house = await newHouse(owner.cookie);
  await clearLegacy(house);
  const add = await api(`/api/houses/${house.id}/tables`, {
    body: { game: 'spy', name: 'วงหนึ่ง' },
    cookie: owner.cookie,
  });
  expect(add.status).toBe(201);
  const a = await connect<T>(`/api/houses/${house.id}/tables/spy-1/ws?bin=1`, owner.cookie);
  expect((await a.next('welcome')).bin).toBe(true);
  const old = await connect<T>(`/api/houses/${house.id}/tables/spy-1/ws`, owner.cookie);
  expect((await old.next('welcome')).bin).toBeUndefined();
  await a.next('chats');

  a.ws.send(encodeTable({ t: 'chat', text: '  สวัสดี  ' }));
  expect((await a.next('chat')).msg).toMatchObject({ name: 'ต้น', text: 'สวัสดี' });

  // the schema's limits apply: too long, an unknown message, wrong field type
  a.ws.send(encodeTable({ t: 'chat', text: 'ก'.repeat(301) }));
  expect((await a.next('error')).code).toBe('bad_message');
  a.ws.send(encodeTable({ t: 'nope' }));
  expect((await a.next('error')).code).toBe('bad_message');
  a.ws.send(encodeTable({ t: 'sit', seat: '2' }));
  expect((await a.next('error')).code).toBe('bad_message');
  // the text size limit applies to the decoded message (4096 characters)
  a.ws.send(encodeTable({ t: 'chat', text: 'x'.repeat(5000) }));
  expect((await a.next('error')).code).toBe('bad_message');
  // a game message works: sit, then a game action reaches the game's own schema
  a.ws.send(encodeTable({ t: 'sit', seat: 0 }));
  expect((await a.next('state')).view).toBeTruthy();
  // not a table frame, or not a plain object
  a.ws.send(new Uint8Array([OP_TABLE, 6, 0]));
  expect((await a.next('error')).code).toBe('bad_frame');
  a.ws.send(new Uint8Array([1, 2, 3]));
  expect((await a.next('error')).code).toBe('bad_frame');

  // all frames, text or bytes, share the one rate limit
  for (let i = 0; i < 30; i++) a.ws.send(encodeTable({ t: 'sit', seat: 0 }));
  expect((await a.next('error', (m) => m.code === 'rate_limited')).code).toBe('rate_limited');
});

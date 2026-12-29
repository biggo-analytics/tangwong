import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { TK_MAX_ITEMS } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, readPush, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

const rows = <T>(id: string, q: string, ...a: (string | number)[]) =>
  runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_o, s) => s.storage.sql.exec(q, ...a).toArray() as T[]);

/** A board of two people with three columns and `count` cards in the first one. */
async function setup(count: number) {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านย้ายงาน');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const open = async (cookie: string) => {
    const c = await connect<M>(`/api/houses/${house.id}/ws`, cookie);
    await c.next('welcome');
    return c;
  };
  const ca = await open(a.cookie);
  ca.send({ t: 'tk.board.add', name: 'ทั้งคอลัมน์', members: [b.uid], initialLists: ['รอทำ', 'กำลังทำ', 'เสร็จ'] });
  const board = (await ca.next('tk.boards', (m) => m.boards.length === 1)).boards[0]!.id;
  ca.send({ t: 'tk.open', board });
  const lists = (await ca.next('tk.board')).lists.map((l) => l.id);
  const cards: number[] = [];
  for (let i = 1; i <= count; i++) {
    ca.send({ t: 'tk.card.add', list: lists[0]!, title: `งานที่ ${i}` });
    cards.push((await ca.next('tk.card', (m) => m.card.title === `งานที่ ${i}`)).card.id);
    // stay under 20 messages a second: the test is about what one message does
    if (count > 10) await sleep(60);
  }
  return { a, b, house, ca, open, board, lists: lists as [number, number, number], cards };
}

it('moves a whole column of cards to the end of another one, in order, with one message', async () => {
  const { house, ca, lists, cards, board } = await setup(26);
  const [from, to, empty] = lists;
  ca.send({ t: 'tk.card.add', list: to, title: 'อยู่ก่อน' });
  const first = (await ca.next('tk.card', (m) => m.card.title === 'อยู่ก่อน')).card.id;
  ca.send({ t: 'tk.list.clear', id: from, to });
  await ca.next('tk.card', (m) => m.card.id === cards.at(-1) && m.card.list === to);
  const order = await rows<{ id: number }>(house.id, 'SELECT id FROM tk_cards WHERE list = ? ORDER BY pos', to);
  expect(order.map((r) => r.id)).toEqual([first, ...cards]);
  expect(await rows(house.id, 'SELECT id FROM tk_cards WHERE list = ?', from)).toEqual([]);
  // each card keeps a line of its own history, with where it came from
  const moved = await rows<{ data: string }>(
    house.id,
    "SELECT data FROM tk_log WHERE board = ? AND kind = 'card.move'",
    board,
  );
  expect(moved).toHaveLength(cards.length);
  expect(JSON.parse(moved[0]!.data)).toEqual({ from, to });
  // nothing to do for an empty column, and a column cannot be emptied into itself, an archived one or a stranger's
  ca.send({ t: 'tk.list.clear', id: empty });
  ca.send({ t: 'tk.list.clear', id: to, to });
  expect((await ca.next('error')).code).toBe('tk_bad_target');
  ca.send({ t: 'tk.list.clear', id: to, to: 987_654 });
  expect((await ca.next('error')).code).toBe('tk_bad_target');
  ca.send({ t: 'tk.list.archive', id: empty });
  await ca.next('tk.gone', (m) => m.kind === 'list' && m.id === empty);
  ca.send({ t: 'tk.list.clear', id: to, to: empty });
  expect((await ca.next('error')).code).toBe('tk_bad_target');
});

it('archives every card of a column, and each comes back on its own', async () => {
  const { house, ca, lists, cards, board } = await setup(4);
  ca.send({ t: 'tk.list.clear', id: lists[0] });
  for (const id of cards) await ca.next('tk.gone', (m) => m.kind === 'card' && m.id === id);
  expect(await rows(house.id, 'SELECT id FROM tk_cards WHERE list = ? AND arch IS NULL', lists[0])).toEqual([]);
  ca.send({ t: 'tk.archive', board });
  expect((await ca.next('tk.archived')).cards.map((c) => c.id).sort((x, y) => x - y)).toEqual(cards);
  ca.send({ t: 'tk.card.restore', id: cards[1]! });
  expect((await ca.next('tk.card', (m) => m.card.id === cards[1])).card).toMatchObject({ list: lists[0] });
});

it('spreads the keys again when the target column has run out of room', async () => {
  const { house, ca, lists, cards } = await setup(2);
  ca.send({ t: 'tk.card.add', list: lists[1], title: 'ท้ายแถว' });
  const last = (await ca.next('tk.card', (m) => m.card.title === 'ท้ายแถว')).card.id;
  await rows(house.id, 'UPDATE tk_cards SET pos = ? WHERE id = ?', 'z'.repeat(47), last);
  ca.send({ t: 'tk.list.clear', id: lists[0], to: lists[1] });
  await ca.next('tk.card', (m) => m.card.id === last);
  await ca.next('tk.card', (m) => m.card.id === cards[1] && m.card.list === lists[1]);
  const after = await rows<{ id: number; pos: string }>(
    house.id,
    'SELECT id, pos FROM tk_cards WHERE list = ? ORDER BY pos',
    lists[1],
  );
  expect(after.map((r) => r.id)).toEqual([last, ...cards]);
  expect(Math.max(...after.map((r) => r.pos.length))).toBeLessThan(10);
});

it('sends one push for many cards changed at once, and keeps every line in the bell', async () => {
  const { b, house, ca, open, lists, cards } = await setup(5);
  const cb = await open(b.cookie);
  for (const card of cards) cb.send({ t: 'tk.watch', card, on: true });
  await waitFor(async () => (await rows(house.id, 'SELECT card FROM tk_watch WHERE uid = ?', b.uid)).length === 5);
  const calls = fakePushService();
  const sub = await subscriberKeys();
  expect((await api(`/api/houses/${house.id}/push`, { body: sub.json, cookie: b.cookie })).ok).toBe(true);
  cb.ws.close();
  await ca.next('leave');
  ca.send({ t: 'tk.list.clear', id: lists[0], to: lists[1] });
  await ca.next('tk.card', (m) => m.card.id === cards.at(-1) && m.card.list === lists[1]);
  await waitFor(() => calls.length > 0);
  await sleep(150);
  expect(calls).toHaveLength(1);
  expect((await readPush(calls[0]!, sub)).body).toContain('งานที่ 1 และอีก 4 การ์ด');
  expect(await rows(house.id, "SELECT id FROM tk_notice WHERE uid = ? AND kind = 'update'", b.uid)).toHaveLength(5);
});

it('adds pasted lines together, in order, and says so when the checklist is full', async () => {
  const { house, ca, cards } = await setup(1);
  const card = cards[0]!;
  ca.send({ t: 'tk.card.open', id: card });
  await ca.next('tk.detail');
  ca.send({ t: 'tk.check.add', card, title: 'เช็กลิสต์' });
  const check = (await ca.next('tk.detail', (m) => m.checks.length === 1)).checks[0]!.id;
  const texts = () =>
    rows<{ text: string }>(house.id, 'SELECT text FROM tk_items WHERE chk = ? ORDER BY pos, id', check).then((r) =>
      r.map((x) => x.text),
    );
  ca.send({ t: 'tk.item.add', check, text: 'แรก' });
  await ca.next('tk.detail', (m) => m.items.length === 1);
  ca.send({ t: 'tk.item.add', check, text: 'ก', more: ['ข', 'ค'], after: null });
  await ca.next('tk.detail', (m) => m.items.length === 4);
  expect(await texts()).toEqual(['ก', 'ข', 'ค', 'แรก']);
  const many = Array.from({ length: 99 }, (_, i) => `บรรทัด ${i + 1}`);
  ca.send({ t: 'tk.item.add', check, text: 'ท้าย', more: many });
  expect((await ca.next('error')).code).toBe('tk_limit');
  const all = await texts();
  expect(all).toHaveLength(TK_MAX_ITEMS);
  expect(all.slice(0, 6)).toEqual(['ก', 'ข', 'ค', 'แรก', 'ท้าย', 'บรรทัด 1']);
  ca.send({ t: 'tk.item.add', check, text: 'เกิน' });
  expect((await ca.next('error')).code).toBe('tk_limit');
});

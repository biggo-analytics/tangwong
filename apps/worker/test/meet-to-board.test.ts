import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

async function setup() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await ca.next('welcome');
  await cb.next('welcome');
  return { a, b, house: house.id, ca, cb };
}

it('turns action items into cards once, and follows where the cards are', async () => {
  const { a, b, house, ca, cb } = await setup();

  // nothing to send to before being on a board
  ca.send({ t: 'mt.targets' });
  expect((await ca.next('mt.targets')).boards).toEqual([]);

  ca.send({ t: 'tk.board.add', name: 'ทดสอบ', vis: 'members' });
  const { board } = await ca.next('tk.board.created');
  ca.send({ t: 'tk.open', board });
  const snap = await ca.next('tk.board');
  ca.send({ t: 'tk.list.add', board, name: 'รอทำ' });
  const list = (await ca.next('tk.list')).list.id;
  ca.send({ t: 'tk.list.add', board, name: 'กำลังทำ' });
  const doing = (await ca.next('tk.list', (m) => m.list.id !== list)).list.id;
  expect(snap.t).toBe('tk.board');

  ca.send({ t: 'mt.add', list: 'todo', text: 'ส่งรายงาน', who: 'ต้น', assignee: a.uid, due: '2027-01-02' });
  ca.send({ t: 'mt.add', list: 'todo', text: 'นัดลูกค้า', who: 'แพรว', assignee: b.uid });
  const items = (await ca.next('mt', (m) => m.meet.todo.length === 2)).meet.todo;
  const ids = items.map((i) => i.id);

  ca.send({ t: 'mt.targets' });
  const [target] = (await ca.next('mt.targets', (m) => m.boards.length === 1)).boards;
  expect(target).toMatchObject({ id: board, name: 'ทดสอบ', members: [{ uid: a.uid, name: 'ต้น' }] });

  // someone who is not on the board cannot send to it
  cb.send({ t: 'mt.send', list, ids });
  expect((await cb.next('error')).code).toMatch(/^tk_not_/);

  ca.send({ t: 'mt.send', list, ids: [...ids, ids[0]!] });
  const sent = (await cb.next('mt', (m) => m.meet.todo.length === 2 && m.meet.todo.every((i) => i.card))).meet.todo;
  const links = (await ca.next('mt.links', (m) => m.links.length === 2)).links;
  expect(links[0]).toMatchObject({ item: ids[0], board, boardName: 'ทดสอบ', listName: 'รอทำ' });

  // the card: title, due date, the person when on the board, otherwise their name in the description
  const first = sent[0]!.card!;
  ca.send({ t: 'tk.card.open', id: first });
  const d1 = await ca.next('tk.detail', (m) => m.card === first);
  expect(JSON.stringify(d1)).toContain('จากห้องประชุม');
  ca.send({ t: 'tk.open', board });
  const cards = (await ca.next('tk.board', (m) => m.cards.length === 2)).cards;
  expect(cards[0]).toMatchObject({ title: 'ส่งรายงาน', due: '2027-01-02', who: [a.uid] });
  expect(cards[1]).toMatchObject({ title: 'นัดลูกค้า', who: [] });
  ca.send({ t: 'tk.card.open', id: sent[1]!.card! });
  expect(JSON.stringify(await ca.next('tk.detail', (m) => m.card === sent[1]!.card))).toContain('ผู้รับผิดชอบ: แพรว');

  // outsiders of the board learn that it was sent, not where
  cb.send({ t: 'mt.links' });
  expect((await cb.next('mt.links')).links).toEqual([]);

  // sending again makes nothing new
  ca.send({ t: 'mt.send', list, ids });
  await ca.next('mt.links');
  ca.send({ t: 'tk.open', board });
  expect((await ca.next('tk.board')).cards).toHaveLength(2);

  // the column follows the card
  ca.send({ t: 'tk.card.move', id: first, list: doing, after: null });
  await ca.next('mt.links.stale');
  ca.send({ t: 'mt.links' });
  expect((await ca.next('mt.links', (m) => m.links[0]?.listName === 'กำลังทำ')).links[0]!.card).toBe(first);

  // archived: still linked, no column; deleted: the item may be sent again
  ca.send({ t: 'tk.card.archive', id: first });
  await ca.next('mt.links.stale');
  ca.send({ t: 'mt.links' });
  expect((await ca.next('mt.links', (m) => m.links[0]?.listName === '')).links).toHaveLength(2);
  ca.send({ t: 'tk.card.del', id: first });
  await ca.next('mt.links.stale');
  ca.send({ t: 'mt.links' });
  const freed = (await ca.next('mt', (m) => !!m.meet.todo[1]?.card && !m.meet.todo[0]?.card)).meet.todo;
  expect(freed[1]!.card).toBeDefined();

  // removing a sent item from the meeting leaves its card on the board
  ca.send({ t: 'mt.del', id: ids[1]! });
  await ca.next('mt', (m) => m.meet.todo.length === 1);
  // (asked of the database: one more board snapshot would pass the socket's message limit)
  const left = await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house)), (_, state) =>
    state.storage.sql.exec<{ title: string }>('SELECT title FROM tk_cards').toArray(),
  );
  expect(left).toEqual([{ title: 'นัดลูกค้า' }]);
});

it('takes a forgotten person out of the description of a card made for them', async () => {
  const { a, b, house, ca, cb } = await setup();
  ca.send({ t: 'tk.board.add', name: 'ทดสอบ', vis: 'members' });
  const { board } = await ca.next('tk.board.created');
  ca.send({ t: 'tk.open', board });
  await ca.next('tk.board');
  ca.send({ t: 'tk.list.add', board, name: 'รอทำ' });
  const list = (await ca.next('tk.list')).list.id;
  // แพรว is in the house but not on the board, so the card only names them in its description
  ca.send({ t: 'mt.add', list: 'todo', text: 'นัดลูกค้า', who: 'แพรว', assignee: b.uid });
  const [item] = (await ca.next('mt', (m) => m.meet.todo.length === 1)).meet.todo;
  ca.send({ t: 'mt.send', list, ids: [item!.id] });
  await ca.next('mt.links', (m) => m.links.length === 1);

  const descriptions = () =>
    runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house)), (_, state) =>
      state.storage.sql.exec<{ descr: string }>('SELECT descr FROM tk_cards').toArray(),
    );
  expect((await descriptions())[0]!.descr).toContain('ผู้รับผิดชอบ: แพรว');

  // a copy of the card carries the record with it
  const sent = await ca.next('mt', (m) => !!m.meet.todo[0]?.card);
  ca.send({ t: 'tk.card.copy', id: sent.meet.todo[0]!.card! });
  await ca.next('tk.card', (m) => m.card.id !== sent.meet.todo[0]!.card);
  expect((await descriptions()).filter((c) => c.descr.includes('แพรว'))).toHaveLength(2);

  const res = await api(`/api/houses/${house}/forget-me`, { body: {}, cookie: b.cookie });
  expect(res.status).toBe(200);
  const cards = await descriptions();
  expect(cards).toHaveLength(2);
  for (const card of cards) {
    expect(card.descr).not.toContain('แพรว');
    expect(card.descr).toContain('จากห้องประชุม');
  }
  expect(a.uid).not.toBe(b.uid);
  cb.ws.close();
});

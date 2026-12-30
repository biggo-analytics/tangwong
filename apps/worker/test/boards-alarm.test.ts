import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { card, crew, kit, settle, sql, wake } from './task-helpers';

/* The boards set the house's one alarm for every date they know of. After any other change it still looks at the dates soon. */

const stub = (house: string) => env.SPACE.get(env.SPACE.idFromName(house));
/** When the alarm looks at the dates again because something changed, or 0 when nothing has since it last ran. */
const look = async (house: string) =>
  Number((await sql<{ v: string }>(house, "SELECT v FROM kv WHERE k = 'tk:look'"))[0]?.v ?? 0);

it('tells somebody who starts to watch a card that is due already, within half a minute', async () => {
  const { people, house, cs } = await crew();
  const [a, b] = cs;
  const { lists } = await kit(a, 'ทีมงาน', { members: [people[1]!.uid] });
  const k = await card(a, lists[0]!, 'ติดตาม', { due: '2020-01-01' });
  await settle(a);
  // the alarm for the new date: there is nobody to tell yet
  await runDurableObjectAlarm(stub(house));
  expect(await look(house)).toBe(0);
  b.send({ t: 'tk.watch', card: k.id, on: true });
  await settle(b);
  const at = await runInDurableObject(stub(house), (_o: SpaceDO, state) => state.storage.getAlarm());
  expect(at).not.toBeNull();
  expect(at! - Date.now()).toBeLessThanOrEqual(30_000);
  await runDurableObjectAlarm(stub(house));
  const told = await b.next('tk.notices', (m) => m.fresh?.some((n) => n.kind === 'due') === true);
  expect(told.fresh).toEqual([expect.objectContaining({ card: k.id, kind: 'due' })]);
  expect(await look(house)).toBe(0);
});

it('knows when a rule of the new board is due for a card that came from another board', async () => {
  const { house, cs } = await crew(1);
  const [a] = cs;
  const from = await kit(a, 'ต้นทาง');
  const to = await kit(a, 'ปลายทาง');
  // two days before the due time, so earlier than the reminder a day before
  const trig = { on: 'due', mins: 2 * 1440 };
  a.send({ t: 'tk.rule.add', board: to.id, name: 'ใกล้ครบ', trig, acts: [{ do: 'done', on: true }] });
  await a.next('tk.rule');
  const k = await card(a, from.lists[0]!, 'ย้าย', { due: '2090-01-03', dueTime: '12:00' });
  expect(await wake(house)).toBe(Date.parse('2090-01-02T12:00:00+07:00'));
  a.send({ t: 'tk.card.move', id: k.id, list: to.lists[0]! });
  await settle(a);
  await runDurableObjectAlarm(stub(house));
  expect(await wake(house)).toBe(Date.parse('2090-01-01T12:00:00+07:00'));
});

it('asks for no alarm when a board is only looked at', async () => {
  const { house, cs } = await crew(1);
  const [a] = cs;
  const { id } = await kit(a);
  await settle(a);
  await runDurableObjectAlarm(stub(house));
  a.send({ t: 'tk.open', board: id });
  a.send({ t: 'tk.search', q: 'งาน' });
  a.send({ t: 'tk.archive', board: id });
  await settle(a);
  expect(await look(house)).toBe(0);
  a.send({ t: 'tk.list.add', board: id, name: 'ใหม่' });
  await settle(a);
  expect(await look(house)).toBeGreaterThan(Date.now());
});

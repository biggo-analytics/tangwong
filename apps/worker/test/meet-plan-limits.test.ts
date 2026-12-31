import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { MeetPlan, MeetPlanRequest } from '@tangwong/protocol/meet-plan';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { waitFor } from './helpers';
import { card, crew, kit, sql } from './task-helpers';

/* What a meeting plan may do for somebody who is not on its board, and how much of the assistant one plan may take. */

type Asked = {
  clips: { id: number }[];
  people: { id: number; name: string }[];
  cards: { id: number; title: string }[];
};
const SEATED = { status: 'free', mic: false, cam: false, share: false, sit: true, lock: false, call: false } as const;
const house = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));

/** A house of `n`, a board of its owner linked to the meeting room, and an assistant that answers with `answer`. */
async function meeting(n: number, mode: 'ask' | 'auto', answer: (r: Asked) => object[]) {
  const { people, house: id, cs } = await crew(n);
  const asked: Asked[] = [];
  const assistant = {
    async fetch(_url: RequestInfo, init?: RequestInit) {
      asked.push(JSON.parse(String(init!.body)) as Asked);
      const blank = { card: 0, who: [], name: '', title: '', due: '', stage: '', verdict: 'ok' };
      return Response.json({ tasks: answer(asked.at(-1)!).map((t) => ({ ...blank, ...t })), partial: false });
    },
  };
  await runInDurableObject(house(id), (o: SpaceDO) => void Reflect.set(o, 'env', { ...env, SPEECH: assistant }));
  const board = await kit(cs[0], 'งานทีม', { vis: 'members' });
  cs[0].send({ t: 'state', zone: 'meet', ...SEATED });
  const { sid } = await cs[0].next('state', (m) => m.zone === 'meet');
  const ask = (body: Record<string, unknown>) =>
    house(id).meetPlan(people[0].uid, { room: 'meet', sid, ...body } as unknown as MeetPlanRequest);
  await ask({ action: 'link', board: board.id, mode });
  const say = (who: number, text: string, ago: number) =>
    sql(
      id,
      "INSERT INTO meeting_speech(room, uid, name, text, at, clip) VALUES ('meet', ?, 'x', ?, ?, ?)",
      people[who]!.uid,
      text,
      Date.now() - ago,
      crypto.randomUUID(),
    );
  const newest = async () =>
    (
      await sql<{ id: number; state: string; pos: number; next: number; partial: number }>(
        id,
        'SELECT id, state, pos, next, partial FROM meet_plans ORDER BY id DESC LIMIT 1',
      )
    )[0]!;
  return { id, people, cs, board, asked, ask, say, newest };
}

it('leaves what somebody says who is not on the board to its members, whoever else is talking', async () => {
  const m = await meeting(3, 'auto', (r) => [
    {
      clips: [1, 2],
      op: 'done',
      card: r.cards.find((c) => c.title === 'แก้หน้าเข้าสู่ระบบ')!.id,
      text: 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว',
      stage: 'done',
    },
    {
      clips: [3, 4],
      op: 'new',
      title: 'ซื้อเค้กวันเกิดให้ทีม',
      text: 'ต้นซื้อเค้กวันเกิดให้ทีม',
      name: 'ต้น',
      who: [r.people.find((p) => p.name === 'ต้น')!.id],
      due: 'ภายในพรุ่งนี้',
      stage: 'todo',
    },
  ]);
  const login = await card(m.cs[0], m.board.lists[1]!, 'แก้หน้าเข้าสู่ระบบ');
  await m.say(0, 'การ์ดแก้หน้าเข้าสู่ระบบเป็นยังไงบ้าง', 60_000);
  await m.say(2, 'แก้หน้าเข้าสู่ระบบเสร็จแล้ว ปิดการ์ดได้เลย', 50_000);
  await m.say(0, 'วันนี้ฝนตกหนักมาก', 40_000);
  await m.say(2, 'ต้นช่วยซื้อเค้กวันเกิดให้ทีมหน่อยภายในพรุ่งนี้', 30_000);
  await m.ask({ action: 'run' });
  await waitFor(async () => !['wait', 'run'].includes((await m.newest()).state));
  const { items } = (await m.ask({ action: 'get', plan: (await m.newest()).id })) as MeetPlan;
  expect(items.map((i) => [i.op, i.state, i.why?.includes('other')])).toEqual([
    ['done', 'open', true],
    ['new', 'open', true],
  ]);
  expect(await sql(m.id, 'SELECT done FROM tk_cards WHERE id = ?', login.id)).toEqual([{ done: 0 }]);
  expect(await sql(m.id, "SELECT id FROM tk_cards WHERE title LIKE 'ซื้อเค้ก%'")).toEqual([]);
});

it('takes turns with the other houses: after ten parts a long plan rests, and it has an end', async () => {
  const m = await meeting(1, 'ask', () => []);
  // made-up words, as many as a changed page can send in some minutes
  await sql(
    m.id,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1600)
     INSERT INTO meeting_speech(room, uid, name, text, at, clip)
     SELECT 'meet', ?, 'x', i || replace(hex(zeroblob(245)), '0', 'ก'), ? + i * 500, 'c' || i FROM n`,
    m.people[0].uid,
    Date.now() - 1_100_000,
  );
  await m.ask({ action: 'run' });
  await waitFor(async () => (await m.newest()).state === 'wait', 10_000);
  expect(m.asked).toHaveLength(10);
  expect((await m.newest()).next).toBeGreaterThan(Date.now() + 5000);
  for (let turn = 0; turn < 12 && (await m.newest()).state === 'wait'; turn++) {
    await sql(m.id, 'UPDATE meet_plans SET next = 1');
    await runDurableObjectAlarm(house(m.id));
    await waitFor(async () => (await m.newest()).state !== 'run', 10_000);
  }
  expect(m.asked).toHaveLength(80);
  // and it says that it did not read everything
  expect(await m.newest()).toMatchObject({ pos: 80, partial: 1 });
});

import type { CalOffDay } from '@tangwong/protocol';
import { beforeEach, expect, it } from 'vitest';
import { bell, daysOff, rows, want } from './calendar-kit';
import { sameDay, sleep } from './helpers';
import { ask, err, inside, later, lv, monday, rules, setup, state, today, told } from './leave-kit';

/* Who is on leave today and whether the house is closed (ADR 0058), told to every open page without being asked. */

// the day turns at midnight in Bangkok here
beforeEach(() => sameDay(7 * 3_600_000), 15_000);

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const TEN_TO_NOON = { part: 'hours', t1: '10:00', t2: '12:00' };

it('tells every page who is away today and when, and the kind only to whoever may know it', async () => {
  const s = await setup();
  await rules(s, { week: EVERY_DAY });
  const sick = s.types.find((t) => t.name === 'ลาป่วย')!.id;
  const day = today();
  expect(await daysOff(s.cp)).toEqual([]);
  const first = await ask(s.cm, sick, day, day, { ...TEN_TO_NOON, reason: 'ไข้หวัดใหญ่' });
  // the pages that are open hear of it at once
  const hears = (c: typeof s.cp) => c.next('cal.off', (m) => !!m.days[0]?.away);
  const heard = await hears(s.cp);
  const away = (more: object = {}): CalOffDay[] => [{ day, away: [{ uid: s.mod.uid, at: [[600, 720]], ...more }] }];
  expect(heard.days).toEqual(away());
  expect((await hears(s.cm)).days).toEqual(away({ type: 'ลาป่วย' }));
  // and so does one that opens later
  expect(await daysOff(s.cb)).toEqual(away());
  expect(JSON.stringify(heard)).not.toContain('ไข้หวัดใหญ่');

  const cfg = { op: 'cfg', open: 540, close: 1080, view: 'month' } as const;
  await want(s.co, 'me', { ...cfg, leave: 'type' });
  expect(await daysOff(s.cp)).toEqual(away({ type: 'ลาป่วย' }));
  // a house that keeps leave to itself tells only those who read it in the leave form
  await want(s.co, 'me', { ...cfg, leave: 'none' });
  expect(await daysOff(s.cp)).toEqual([]);
  expect(await daysOff(s.cb)).toEqual(away());
  expect(await daysOff(s.cm)).toEqual(away({ type: 'ลาป่วย' }));
  await want(s.co, 'me', { ...cfg, leave: 'away' });

  // two parts of a day are two times, and what only lunch keeps apart is the whole day
  const second = await ask(s.cm, sick, day, day, { part: 'hours', t1: '15:00', t2: '16:30' });
  expect(await daysOff(s.cp)).toEqual([
    {
      day,
      away: [
        {
          uid: s.mod.uid,
          at: [
            [600, 720],
            [900, 990],
          ],
        },
      ],
    },
  ]);
  for (const id of [first, second]) lv(s.cm, { op: 'cancel', id });
  await state(s.cm);
  expect(await daysOff(s.cp)).toEqual([]);
  await ask(s.cm, sick, day, day, { part: 'am' });
  await ask(s.cm, sick, day, day, { part: 'pm' });
  expect(await daysOff(s.cp)).toEqual([{ day, away: [{ uid: s.mod.uid }] }]);
});

it('knows a week ahead, and leaves out the days that the house does not work', async () => {
  const s = await setup();
  const sick = s.types.find((t) => t.name === 'ลาป่วย')!.id;
  const day = today();
  await rules(s, { week: EVERY_DAY });
  lv(s.co, {
    op: 'hol',
    days: [
      { day: later(day, 1), name: 'วันหยุดของบ้าน' },
      { day: later(day, 8), name: 'วันหยุดที่ยังไกล' },
    ],
    mode: 'skip',
  });
  // three weeks in a row, with a holiday in them
  await ask(s.cm, sick, day, later(day, 20));
  const mod = { away: [{ uid: s.mod.uid }] };
  expect(await daysOff(s.cp)).toEqual([
    { day, ...mod },
    { day: later(day, 1), off: 'วันหยุดของบ้าน' },
    ...[2, 3, 4, 5, 6, 7].map((n) => ({ day: later(day, n), ...mod })),
  ]);
  // a house that works on one day of the week has nobody away on the others
  const weekday = new Date(`${later(day, 3)}T00:00:00Z`).getUTCDay();
  await rules(s, { week: [weekday] });
  expect(await daysOff(s.cp)).toEqual([
    { day: later(day, 1), off: 'วันหยุดของบ้าน' },
    { day: later(day, 3), ...mod },
  ]);
});

it('says nothing when nothing that people may know has changed', async () => {
  const s = await setup();
  await rules(s, { week: EVERY_DAY });
  await bell(s.cp);
  const quiet = async () => {
    await sleep(50);
    const n = s.cp.msgs.filter((m) => m.t === 'cal.off').length;
    s.cp.msgs.splice(0, s.cp.msgs.length);
    return n;
  };
  const errand = s.types.find((t) => t.name === 'ลากิจ')!.id;
  await ask(s.cm, errand, later(today(), 3));
  await quiet();
  // a request that waits is nobody's business yet, and one that is far away is told when its time comes
  const far = await ask(s.cm, errand, monday(7));
  await told(s.cb, 'wait');
  expect(await quiet()).toBe(0);
  lv(s.cb, { op: 'decide', id: far, ok: true });
  await told(s.cm, 'ok');
  expect(await quiet()).toBe(0);
  const [near] = (await state(s.cb)).inbox;
  lv(s.cb, { op: 'decide', id: near!.id, ok: true });
  expect((await s.cp.next('cal.off')).days).toEqual([{ day: later(today(), 3), away: [{ uid: s.mod.uid }] }]);
});

it('lets people take annual leave by the hour, in a house from before as well', async () => {
  const s = await setup();
  const hours = async () => (await state(s.co)).cfg.types.map((t) => [t.name, t.hourly]);
  expect(await hours()).toEqual([
    ['ลาพักร้อน', true],
    ['ลาป่วย', true],
    ['ลากิจ', true],
  ]);
  // as such a house was stored: of these only the annual leave changes, as the house itself closed the other one
  await inside(s.id, (sql) => {
    sql.exec("UPDATE lv_types SET hourly = 0 WHERE name IN ('ลาพักร้อน', 'ลากิจ')");
    sql.exec("DELETE FROM kv WHERE k = 'lv:hours'");
  });
  const before = await state(s.co);
  expect(before.cfg.types.map((t) => t.hourly)).toEqual([true, true, false]);
  const [annual] = before.cfg.types;
  const at = async (day: string, t1: string, t2: string) => {
    await ask(s.cm, annual!.id, day, day, { part: 'hours', t1, t2 });
    return (await state(s.cm)).mine[0]!.mins;
  };
  expect(await at(monday(), '10:00', '12:00')).toBe(120);
  // nobody works over lunch, and a whole day is eight hours
  expect(await at(monday(1), '11:00', '14:00')).toBe(120);
  expect(await at(monday(2), '09:00', '18:00')).toBe(480);
  // the house may switch it off again, and then it stays off
  await rules(s, { types: before.cfg.types.map((t) => ({ ...t, hourly: false })) });
  expect((await state(s.cm)).cfg.types.map((t) => t.hourly)).toEqual([false, false, false]);
  lv(s.cm, { op: 'new', type: annual!.id, from: monday(3), to: monday(3), reason: 'ธุระ', ...TEN_TO_NOON });
  expect(await err(s.cm)).toBe('lv_hourly');
});

it('shows leave that waits for an answer to whoever asked and to whoever answers', async () => {
  const s = await setup();
  const errand = s.types.find((t) => t.name === 'ลากิจ')!.id;
  const day = monday(1);
  const id = await ask(s.cm, errand, day, day, TEN_TO_NOON);
  const see = async (c: typeof s.cp, also?: ['ask']) => (await rows(c, day, day, also)).filter((e) => e.k === 'leave');
  const waits = {
    ...{ k: 'leave', id: `${s.mod.uid} ${day} 10:00`, title: 'มด ขอลากิจ', day, t1: 600, mins: 120 },
    ...{ uid: s.mod.uid, req: id, wait: true },
  };
  expect(await see(s.cm, ['ask'])).toEqual([{ ...waits, mine: true }]);
  expect(await see(s.cb, ['ask'])).toEqual([waits]);
  // somebody else does not learn of it, and a page from before cannot show it
  expect(await see(s.cp, ['ask'])).toEqual([]);
  expect(await see(s.cm)).toEqual([]);
  // sent back: the next word is with the one who asked
  lv(s.cb, { op: 'back', id, note: 'ขอเปลี่ยนวัน' });
  await told(s.cm, 'no', 'back');
  expect(await see(s.cm, ['ask'])).toEqual([{ ...waits, mine: true, wait: 'back' }]);
  expect(await see(s.cb, ['ask'])).toEqual([]);
  lv(s.cm, { op: 'edit', id, type: errand, from: day, to: day, ...TEN_TO_NOON, reason: 'ธุระ' });
  await told(s.cb, 'wait', 'edit');
  lv(s.cb, { op: 'decide', id, ok: true });
  await told(s.cm, 'ok');
  // agreed to: everybody sees it, and only those two can open the request
  const { wait: _wait, ...agreed } = { ...waits, title: 'มด ลา' };
  expect(await see(s.cm)).toEqual([{ ...agreed, title: 'มด ลากิจ', mine: true }]);
  expect(await see(s.cb)).toEqual([agreed]);
  const { req: _req, ...plain } = agreed;
  expect(await see(s.cp, ['ask'])).toEqual([plain]);
});

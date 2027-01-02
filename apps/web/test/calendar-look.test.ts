import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CalEntry, CalItem, CalRule } from '@tangwong/protocol';
import { CAL_KINDS } from '@tangwong/protocol/calendar';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startAgenda } from '../src/ui/calendar/agenda';
import { carried, draftOf, entryOf, whyNot } from '../src/ui/calendar/data';
import { partsOf } from '../src/ui/calendar/Hours';
import {
  asksMe,
  daysText,
  endOf,
  iconOf,
  keyOf,
  kindName,
  LAYERS,
  labelOf,
  layerOf,
  look,
  meets,
  openOf,
  rangeOf,
  setLook,
  shows,
  step,
  titleOf,
  touches,
  whenOf,
} from '../src/ui/calendar/look';
import { isOff, offClass, spansOf } from '../src/ui/calendar/Month';

// What the calendar page works out by itself (ADR 0057). 4 January 2027 is a Monday.

const entry = (over: Partial<CalEntry> = {}): CalEntry => ({
  k: 'meet',
  id: '7',
  title: 'ประชุมทีม',
  day: '2027-01-04',
  t1: 570,
  mins: 60,
  ...over,
});
const whole = (over: Partial<CalEntry> = {}): CalEntry => {
  const { t1: _t1, mins: _mins, ...rest } = entry(over);
  return rest;
};

describe('the days a view shows', () => {
  it('comes in whole weeks, and a day with the week it is in', () => {
    // January 2027 begins on a Friday and ends on a Sunday
    expect(rangeOf('month', '2027-01-15')).toEqual(['2026-12-28', '2027-01-31']);
    expect(rangeOf('week', '2027-01-06')).toEqual(['2027-01-04', '2027-01-10']);
    expect(rangeOf('day', '2027-01-10')).toEqual(['2027-01-04', '2027-01-10']);
    expect(rangeOf('list', '2027-01-04')).toEqual(['2027-01-04', '2027-02-14']);
  });

  it('goes on by as much as it shows', () => {
    expect(step('month', '2027-01-31', 1)).toBe('2027-02-01');
    expect(step('month', '2027-01-31', -1)).toBe('2026-12-01');
    expect(step('week', '2027-01-06', -1)).toBe('2026-12-30');
    expect(step('day', '2027-02-28', 1)).toBe('2027-03-01');
    expect(step('list', '2027-01-04', 1)).toBe('2027-02-15');
  });

  it('is named with the Buddhist year, once', () => {
    expect(titleOf('month', '2027-01-15')).toBe('มกราคม 2570');
    expect(titleOf('week', '2027-01-06')).toBe('4 – 10 ม.ค. 2570');
    expect(titleOf('week', '2026-12-30')).toBe('28 ธ.ค. 2569 – 3 ม.ค. 2570');
    expect(titleOf('week', '2027-03-30')).toBe('29 มี.ค. – 4 เม.ย. 2570');
    expect(titleOf('day', '2027-01-04')).toBe('จันทร์ 4 มกราคม 2570');
    expect(daysText('2027-01-04', '2027-01-04')).toBe('4 ม.ค. 2570');
  });
});

describe('what I choose to see', () => {
  beforeEach(() => {
    localStorage.clear();
    setLook({ off: [], mine: false });
  });

  it('has a group, a name and an icon for every kind', () => {
    for (const k of CAL_KINDS) {
      expect(LAYERS.map((l) => l.id)).toContain(layerOf({ k }));
      expect(kindName({ k })).not.toBe('');
      expect(iconOf({ k })).not.toBe('');
    }
    expect(layerOf({ k: 'daily' })).toBe('room');
    expect(layerOf({ k: 'check' })).toBe('task');
    // what a team room has stands with the same things of the house; Trello is a group of its own
    expect((['team', 'job', 'trello'] as const).map((k) => layerOf({ k }))).toEqual(['meet', 'task', 'trello']);
    expect(kindName({ k: 'team' })).toBe('นัดของทีม');
    expect(kindName({ k: 'team', list: 'เพจร้าน' })).toBe('แผนเนื้อหา');
  });

  it('hides a group, or everything that is not mine', () => {
    const mine = { off: [], mine: true };
    expect(shows(entry({ k: 'leave' }), { off: ['leave'], mine: false })).toBe(false);
    expect(shows(entry({ k: 'leave' }), { off: ['meet'], mine: false })).toBe(true);
    expect(shows(entry(), mine)).toBe(false);
    expect(shows(entry({ mine: true }), mine)).toBe(true);
    // what waits for my answer, holidays and important dates are for me too
    expect(shows(entry({ my: 'ask' }), mine)).toBe(true);
    expect(shows(entry({ my: 'no' }), mine)).toBe(false);
    expect(shows(whole({ k: 'holiday' }), mine)).toBe(true);
    expect(shows(whole({ k: 'day' }), mine)).toBe(true);
    // leave of others only while I have to say something about it
    expect(shows(whole({ k: 'leave' }), mine)).toBe(false);
    expect(shows(whole({ k: 'leave', wait: true }), mine)).toBe(true);
  });

  it('knows who has the next word about leave that is not agreed to', () => {
    const leave = (over: Partial<CalEntry>) => whole({ k: 'leave', ...over });
    const cases: [CalEntry, asks: boolean, says: string][] = [
      [entry({ my: 'ask' }), true, 'รอคุณตอบ'],
      [entry({ my: 'yes' }), false, ''],
      [leave({}), false, ''],
      [leave({ wait: true }), true, 'รอคุณอนุมัติ'],
      [leave({ wait: true, mine: true }), false, 'รออนุมัติ'],
      [leave({ wait: 'back', mine: true }), true, 'รอคุณแก้ไข'],
    ];
    for (const [e, asks, says] of cases) expect([asksMe(e), openOf(e)], says).toEqual([asks, says]);
  });

  it('is kept on the device, and anything strange in there is passed over', async () => {
    setLook({ view: 'week', off: ['leave'], mine: true });
    expect(JSON.parse(localStorage.getItem('tw-cal')!)).toEqual({ view: 'week', off: ['leave'], mine: true });
    const read = async (kept: string) => {
      localStorage.setItem('tw-cal', kept);
      vi.resetModules();
      return (await import('../src/ui/calendar/look')).look.value;
    };
    expect(await read('{"view":"week","off":["leave"],"mine":true}')).toEqual(look.value);
    expect(await read('{"view":"year","off":["nothing","task"],"mine":1}')).toEqual({ off: ['task'], mine: false });
    expect(await read('{"off":"all"}')).toEqual({ off: [], mine: false });
    expect(await read('null')).toEqual({ off: [], mine: false });
  });
});

describe('an entry', () => {
  it('ends on its last whole day; one by the clock counts for the day it began', () => {
    expect(endOf(whole({ days: 3 }))).toBe('2027-01-06');
    expect(endOf(whole())).toBe('2027-01-04');
    expect(endOf(entry({ t1: 1380, mins: 180 }))).toBe('2027-01-04');
    expect(['03', '04', '06', '07'].map((d) => touches(whole({ days: 3 }), `2027-01-${d}`))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('is told apart by its kind, number and time', () => {
    expect(keyOf(entry())).toBe('meet 7 2027-01-04');
    // one time that was moved keeps its name
    expect(keyOf(entry({ own: '2027-01-04', day: '2027-01-05' }))).toBe('meet 7 2027-01-04');
  });

  it('says in full when it is, and until when a task has to be done', () => {
    expect(whenOf(entry())).toBe('จันทร์ 4 ม.ค. 2570 · 09:30–10:30 น.');
    expect(whenOf(whole({ days: 2 }))).toBe('จันทร์ 4 ม.ค. 2570 ถึง อังคาร 5 ม.ค. 2570');
    expect(whenOf(whole({ k: 'card' }))).toBe('ครบกำหนดวันจันทร์ 4 ม.ค. 2570');
    expect(whenOf(entry({ k: 'card', t1: 1020, mins: 0 }))).toBe('ครบกำหนดวันจันทร์ 4 ม.ค. 2570 ก่อน 17:00 น.');
    expect(whenOf(entry({ k: 'trello', t1: 1020, mins: 0 }))).toBe('ครบกำหนดวันจันทร์ 4 ม.ค. 2570 ก่อน 17:00 น.');
    expect(whenOf(whole({ k: 'job' }))).toBe('ครบกำหนดวันจันทร์ 4 ม.ค. 2570');
  });

  it('knows what falls into the same time', () => {
    const noon = entry({ k: 'leave', t1: 600, mins: 120 });
    const both = (a: CalEntry, b: CalEntry) => {
      expect(meets(b, a)).toBe(meets(a, b));
      return meets(a, b);
    };
    expect(both(entry({ t1: 660 }), noon)).toBe(true);
    // one ends as the other begins
    expect(both(entry({ t1: 720 }), noon)).toBe(false);
    expect(both(entry({ day: '2027-01-05', t1: 660 }), noon)).toBe(false);
    // past midnight into the morning of the day after
    expect(both(entry({ t1: 1380, mins: 180 }), entry({ day: '2027-01-05', t1: 60, mins: 30 }))).toBe(true);
    // whole days meet everything in them, and a task is due all day
    expect(both(whole({ k: 'leave', days: 2 }), entry({ day: '2027-01-05' }))).toBe(true);
    expect(both(whole({ k: 'leave', days: 2 }), entry({ day: '2027-01-06' }))).toBe(false);
    expect(both(entry({ k: 'trello', t1: 1020, mins: 0 }), noon)).toBe(true);
  });

  it('has a name with everything that its colour and its place say', () => {
    expect(labelOf(entry({ my: 'ask' }))).toBe('ประชุมทีม, จันทร์ 4 มกราคม 09:30–10:30 น., นัดหมาย, ยังไม่ได้ตอบ');
    expect(labelOf(whole({ k: 'leave', title: 'มด ลา', days: 2 }))).toBe(
      'มด ลา, จันทร์ 4 มกราคม ถึง อังคาร 5 มกราคม, ลางาน',
    );
    expect(labelOf(entry({ k: 'card', title: 'ส่งแบบ', t1: 1020, board: 'บอร์ดทีม', done: true }))).toBe(
      'ส่งแบบ, จันทร์ 4 มกราคม, การ์ดครบกำหนด, บอร์ดทีม, เสร็จแล้ว',
    );
    expect(labelOf(whole({ k: 'trello', title: 'ตรวจงาน', board: 'งานลูกค้า', list: 'กำลังทำ' }))).toBe(
      'ตรวจงาน, จันทร์ 4 มกราคม, การ์ด Trello, งานลูกค้า, กำลังทำ',
    );
    expect(labelOf(entry({ k: 'leave', title: 'มด ขอลาพักร้อน', t1: 600, mins: 120, wait: true }))).toBe(
      'มด ขอลาพักร้อน, จันทร์ 4 มกราคม 10:00–12:00 น., ลางาน, รอคุณอนุมัติ',
    );
  });

  it('that goes on past midnight stands in both days', () => {
    const late = entry({ t1: 1380, mins: 180 });
    const parts = (day: string) => partsOf([late], day).map(({ from, to, head, tail }) => ({ from, to, head, tail }));
    expect(parts('2027-01-04')).toEqual([{ from: 1380, to: 1440, head: true, tail: false }]);
    expect(parts('2027-01-05')).toEqual([{ from: 0, to: 120, head: false, tail: true }]);
    expect(parts('2027-01-06')).toEqual([]);
    // one that ends at midnight does not reach into the next day
    expect(partsOf([entry({ t1: 1380, mins: 60 })], '2027-01-05')).toEqual([]);
    // whole days and tasks stand above the hours
    expect(partsOf([whole(), entry({ k: 'card' }), entry({ k: 'check' })], '2027-01-04')).toEqual([]);
  });

  it('makes room in a month by what it is: holidays first, the standup of every day last', () => {
    const rows = [
      entry({ k: 'daily', id: 'd', t1: 540 }),
      entry({ id: 'late', t1: 900 }),
      entry({ id: 'early', t1: 600 }),
      whole({ id: 'whole', days: 2 }),
      whole({ k: 'holiday', id: 'h' }),
    ];
    const spans = spansOf(rows);
    expect([...spans].sort((a, b) => a.rank - b.rank).map((s) => s.item.id)).toEqual([
      'h',
      'whole',
      'early',
      'late',
      'd',
    ]);
    expect(spans[3]!.span).toEqual({ from: '2027-01-04', to: '2027-01-05' });
  });

  it('knows the days off: holidays, and the weekdays the house does not work', () => {
    const p = { off: new Map([['2027-01-06', 'วันหยุดของบ้าน']]), week: [1, 2, 3, 4, 5] };
    expect(['04', '06', '08', '09', '10'].map((d) => isOff(`2027-01-${d}`, p))).toEqual([
      false,
      true,
      false,
      true,
      true,
    ]);
    // a holiday has its own colour, and stays one on a weekday that the house does not work
    expect(['04', '06', '09'].map((d) => offClass(`2027-01-${d}`, p))).toEqual(['', ' off hol', ' off']);
    // a house that works on Sundays and not on Mondays
    expect(isOff('2027-01-10', { off: new Map(), week: [0, 2, 3, 4, 5, 6] })).toBe(false);
    expect(isOff('2027-01-04', { off: new Map(), week: [0, 2, 3, 4, 5, 6] })).toBe(true);
  });
});

const item = (over: Partial<CalItem> = {}): CalItem => ({
  id: 7,
  kind: 'meet',
  title: 'ประชุมทีม',
  day: '2027-01-04',
  t1: 570,
  mins: 60,
  uid: 'me',
  name: 'ตุ่น',
  vis: 'house',
  guests: [
    { uid: 'mod', name: 'มด', answer: 'yes' },
    { uid: 'ton', name: 'ต้น' },
  ],
  can: true,
  changed: 0,
  ...over,
});
const weekly = (days?: number[]): CalRule => ({ unit: 'week', every: 1, ...(days && { days }) });

describe('what is sent back when something changes', () => {
  it('is all of it, or that one time without the rule', () => {
    const one = { own: '2027-01-11', title: 'ประชุมย้ายห้อง', day: '2027-01-12', t1: 600, mins: 30, moved: true };
    const it7 = item({ rule: weekly(), remind: 10, place: 'ห้องใหญ่', note: 'เตรียมงาน', one });
    expect(draftOf(it7, 'all')).toEqual({
      kind: 'meet',
      title: 'ประชุมทีม',
      day: '2027-01-04',
      t1: 570,
      mins: 60,
      place: 'ห้องใหญ่',
      note: 'เตรียมงาน',
      vis: 'house',
      guests: ['mod', 'ton'],
      rule: weekly(),
      remind: 10,
    });
    expect(draftOf(it7, 'one')).toEqual({
      kind: 'meet',
      title: 'ประชุมย้ายห้อง',
      day: '2027-01-12',
      t1: 600,
      mins: 30,
      vis: 'house',
      guests: ['mod', 'ton'],
      remind: 10,
    });
    expect(draftOf(it7, 'next')).toMatchObject({ day: '2027-01-12', rule: weekly() });
    // whole days have no time, and one day is not counted; for everybody there is no list
    const { t1: _t1, mins: _mins, ...days } = item({ kind: 'day', days: 3, all: true });
    expect(draftOf(days, 'all')).toMatchObject({ kind: 'day', days: 3, all: true });
    expect(draftOf(days, 'all')).not.toHaveProperty('guests');
    expect(draftOf({ ...days, days: 1 }, 'all')).not.toHaveProperty('days');
  });

  it('shows an item that a link opened as an entry', () => {
    expect(entryOf(item({ my: 'ask', vis: 'guests', zone: 'meet' }))).toEqual({
      k: 'meet',
      id: '7',
      title: 'ประชุมทีม',
      day: '2027-01-04',
      t1: 570,
      mins: 60,
      uid: 'me',
      my: 'ask',
      zone: 'meet',
      closed: true,
    });
    const one = { own: '2027-01-11', title: 'ย้ายห้อง', day: '2027-01-12', t1: 600, mins: 30 };
    expect(entryOf(item({ rule: weekly(), one }))).toMatchObject({ own: '2027-01-11', day: '2027-01-12', t1: 600 });
  });

  it('moves with the entry that was carried', () => {
    const spot = { day: '2027-01-06', t1: 600, mins: 60 };
    // a single one goes to where it was put
    expect(carried(item(), 'all', '2027-01-04', { day: '2027-01-06' })).toMatchObject({ day: '2027-01-06', t1: 570 });
    expect(carried(item(), 'all', '2027-01-04', spot)).toMatchObject(spot);
    // one time of many goes alone
    const many = item({ rule: weekly(), one: { own: '2027-01-11', title: 'x', day: '2027-01-11', t1: 570, mins: 60 } });
    const alone = carried(many, 'one', '2027-01-11', { ...spot, day: '2027-01-13' });
    expect(alone).toMatchObject({ day: '2027-01-13', t1: 600 });
    expect(alone).not.toHaveProperty('rule');
    // all of them change their weekday, from the first one on
    expect(carried(many, 'all', '2027-01-11', { day: '2027-01-13' })).toMatchObject({
      day: '2027-01-06',
      rule: weekly([3]),
    });
    // from this time on
    expect(carried(many, 'next', '2027-01-11', { day: '2027-01-13' })).toMatchObject({
      day: '2027-01-13',
      rule: weekly([3]),
    });
  });

  it('keeps the other weekdays of a rule, and its first day unless that has to go earlier', () => {
    const twice = item({ rule: weekly([1, 4]) });
    // Monday to Tuesday: the first Thursday stays, so the rule still begins at its first Monday
    expect(carried(twice, 'all', '2027-01-04', { day: '2027-01-05' })).toMatchObject({
      day: '2027-01-04',
      rule: weekly([2, 4]),
    });
    // Monday to the Sunday before it
    expect(carried(twice, 'all', '2027-01-04', { day: '2027-01-03' })).toMatchObject({
      day: '2027-01-03',
      rule: weekly([0, 4]),
    });
    // Thursday onto Monday: one of them is left
    expect(carried(twice, 'all', '2027-01-07', { day: '2027-01-04' })).toMatchObject({
      day: '2027-01-04',
      rule: weekly([1]),
    });
    // every month: the date goes along
    const monthly = item({ rule: { unit: 'month', every: 1 } });
    expect(carried(monthly, 'all', '2027-02-04', { day: '2027-02-06' })).toMatchObject({ day: '2027-01-06' });
  });

  it('comes back with a reason in words', () => {
    expect(whyNot({ is: 'no', no: 'gone' })).toContain('ไม่พบนัดนี้แล้ว');
    expect(whyNot({ is: 'no', no: 'room' })).toBe('ห้องนี้ไม่ว่าง เลือกเวลาหรือห้องอื่น');
    expect(whyNot({ is: 'no', no: 'room', day: '2027-01-11', what: 'ประชุมลูกค้า' })).toBe(
      'ห้องนี้ไม่ว่าง วันที่ 11 ม.ค. มี “ประชุมลูกค้า” อยู่ เลือกเวลาหรือห้องอื่น',
    );
  });
});

describe('the calculations in Rust', () => {
  const file = readFileSync(join(__dirname, '../src/lib/generated/agenda.wasm'));
  const agenda = startAgenda(new WebAssembly.Module(file));
  const work = { week: [1, 2, 3, 4, 5], holidays: ['2027-01-11'] };

  it('puts entries that share time beside each other', () => {
    const rows = [
      [540, 600],
      [570, 630],
      [630, 690],
      [900, 960],
    ] as const;
    expect(agenda.columns(rows, 28)).toEqual([
      { at: 0, of: 2, wide: 1 },
      { at: 1, of: 2, wide: 1 },
      // the first one is over by then, so this one is as wide as the day, like the one of the afternoon
      { at: 0, of: 1, wide: 1 },
      { at: 0, of: 1, wide: 1 },
    ]);
    // two short ones after each other do not fit under each other in lines of text
    expect(
      agenda
        .columns(
          [
            [540, 545],
            [550, 555],
          ],
          28,
        )
        .map((p) => p.at),
    ).toEqual([0, 1]);
    expect(agenda.columns([], 28)).toEqual([]);
  });

  it('gives the days of a rule, with the holidays of the house', () => {
    const days = (rule: CalRule, limit = 10) =>
      agenda.dates('2027-01-04', rule, work, '2027-01-01', '2027-01-31', limit).map((t) => t.day.slice(8));
    expect(days(weekly())).toEqual(['04', '11', '18', '25']);
    expect(days(weekly([1, 4]), 3)).toEqual(['04', '07', '11']);
    expect(days({ ...weekly(), off: 'skip' })).toEqual(['04', '18', '25']);
    expect(days({ ...weekly(), until: '2027-01-18' })).toEqual(['04', '11', '18']);
    expect(days({ ...weekly(), count: 2 })).toEqual(['04', '11']);
    // a time that moves away from a holiday keeps the name of its own day
    const after = agenda.dates('2027-01-04', { ...weekly(), off: 'after' }, work, '2027-01-10', '2027-01-17', 5);
    expect(after).toEqual([{ own: '2027-01-11', day: '2027-01-12' }]);
    expect(agenda.dates('2027-01-04', weekly(), work, '2026-01-01', '2026-12-31', 5)).toEqual([]);
  });

  it('refuses a file that is not whole', () => {
    // the smallest module there is, with nothing in it
    const empty = new WebAssembly.Module(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
    expect(() => startAgenda(empty)).toThrow('Incomplete calendar module');
  });
});

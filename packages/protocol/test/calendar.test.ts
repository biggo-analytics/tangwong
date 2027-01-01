import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  CAL_ALSO,
  CAL_FREE_PEOPLE,
  CAL_GUESTS_MAX,
  CAL_KINDS,
  CAL_NOTE_MAX,
  CAL_TITLE_MAX,
  type CalAction,
  CalActionSchema,
  type CalRule,
  SpaceClientSchema,
} from '../src';
import {
  calClock,
  calDay,
  calHours,
  calPlus,
  calRemindText,
  calRuleText,
  calWeekday,
  calWhen,
  calYear,
} from '../src/calendar-words';

const ok = (action: unknown) => v.safeParse(CalActionSchema, action).success;
const draft = { kind: 'meet', title: 'ประชุมทีม', day: '2027-01-04' };

describe('the messages of the calendar', () => {
  it('come with a number of their own, and hold nothing that the calendar does not know', () => {
    const msg = { v: 1, t: 'cal', req: 1, action: { op: 'view', from: '2027-01-01', to: '2027-01-31' } };
    expect(v.safeParse(SpaceClientSchema, msg).success).toBe(true);
    expect(v.safeParse(SpaceClientSchema, { ...msg, req: undefined }).success).toBe(false);
    expect(ok({ ...msg.action, more: 1 })).toBe(false);
    expect(ok({ op: 'party' })).toBe(false);
  });

  it('let a page name what it can show, also what came after the house', () => {
    const view = (also: unknown) => ok({ op: 'view', from: '2027-01-01', to: '2027-01-31', also });
    for (const good of [undefined, [], [...CAL_ALSO], ['trello', 'something-new']]) expect(view(good)).toBe(true);
    for (const bad of ['trello', [1], ['x'.repeat(17)], Array.from({ length: 33 }, () => 'x')])
      expect(view(bad), JSON.stringify(bad).slice(0, 80)).toBe(false);
    // each of them is a kind of its own, or leave that waits
    for (const kind of CAL_ALSO) expect([...CAL_KINDS, 'ask']).toContain(kind);
  });

  it('take a real day only', () => {
    for (const day of ['2027-02-30', '27-01-04', '2027-1-4', '', '2027-01-04T00:00'])
      expect(ok({ op: 'new', ...draft, day }), day).toBe(false);
    expect(ok({ op: 'new', ...draft, day: '2028-02-29' })).toBe(true);
    expect(ok({ op: 'open', id: 1, own: '2027-13-01' })).toBe(false);
  });

  it('keep text to one line, except the note', () => {
    const made = (more: Record<string, unknown>) => ok({ op: 'new', ...draft, ...more });
    const parsed = v.parse(CalActionSchema, { op: 'new', ...draft, title: '  ประชุม  ' }) as Extract<
      CalAction,
      { op: 'new' }
    >;
    expect(parsed.title).toBe('ประชุม');
    for (const title of ['', '   ', 'a\nb', 'x'.repeat(CAL_TITLE_MAX + 1)]) expect(made({ title })).toBe(false);
    expect(made({ note: 'บรรทัดแรก\nบรรทัดที่สอง\tต่อ' })).toBe(true);
    for (const note of ['a\u0007b', 'x'.repeat(CAL_NOTE_MAX + 1)]) expect(made({ note })).toBe(false);
    expect(made({ place: 'ร้านกาแฟ\n' })).toBe(true);
    expect(made({ place: 'a\u0000' })).toBe(false);
  });

  it('keep numbers and lists within bounds', () => {
    const made = (more: Record<string, unknown>) => ok({ op: 'new', ...draft, ...more });
    for (const good of [
      { t1: 0, mins: 5 },
      { t1: 1439, mins: 1440 },
      { days: 60 },
      { remind: 10_080 },
      { zone: 'meet' },
      { zone: 'rm12' },
      { guests: Array.from({ length: CAL_GUESTS_MAX }, (_, i) => `u${i}`) },
      { rule: { unit: 'week', every: 99, days: [0, 6], until: '2028-01-01', off: 'after' } },
      { rule: { unit: 'nth', every: 1, count: 500 } },
    ])
      expect(made(good), JSON.stringify(good).slice(0, 80)).toBe(true);
    for (const bad of [
      { t1: 1440 },
      { t1: -1 },
      { t1: 1.5 },
      { mins: 4 },
      { mins: 1441 },
      { days: 0 },
      { days: 61 },
      { remind: 7 },
      { zone: 'kitchen' },
      { vis: 'me' },
      { kind: 'party' },
      { guests: Array.from({ length: CAL_GUESTS_MAX + 1 }, (_, i) => `u${i}`) },
      { rule: { unit: 'week', every: 0 } },
      { rule: { unit: 'week', every: 1, days: [] } },
      { rule: { unit: 'week', every: 1, days: [7] } },
      { rule: { unit: 'hour', every: 1 } },
      { rule: { unit: 'day', every: 1, count: 501 } },
    ])
      expect(made(bad), JSON.stringify(bad).slice(0, 80)).toBe(false);
    const search = { op: 'free', uids: ['u1'], mins: 60, from: '2027-01-04', to: '2027-01-05' };
    expect(ok({ ...search, zone: 'rm1', skip: 4 })).toBe(true);
    expect(ok({ ...search, uids: [] })).toBe(false);
    expect(ok({ ...search, uids: Array.from({ length: CAL_FREE_PEOPLE + 1 }, (_, i) => `u${i}`) })).toBe(false);
    expect(ok({ op: 'cfg', leave: 'away', open: 540, close: 1080, view: 'month' })).toBe(true);
    expect(ok({ op: 'cfg', leave: 'why', open: 540, close: 1080, view: 'month' })).toBe(false);
    expect(ok({ op: 'edit', id: 1, scope: 'some', ...draft })).toBe(false);
    expect(ok({ op: 'answer', id: 1, answer: 'ask' })).toBe(false);
  });
});

describe('the words of the calendar', () => {
  it('names days and times', () => {
    expect([0, 570, 1440].map(calClock)).toEqual(['00:00', '09:30', '24:00']);
    expect([calWeekday('2027-01-03'), calWeekday('2027-01-04')]).toEqual([0, 1]);
    expect([calDay('2027-01-04'), calDay('2027-12-31')]).toEqual(['4 ม.ค.', '31 ธ.ค.']);
    expect(calYear('2027-01-04')).toBe(2570);
    expect([calPlus('2026-12-31', 1), calPlus('2028-03-01', -1)]).toEqual(['2027-01-01', '2028-02-29']);
    expect(calHours(570, 60)).toBe('09:30–10:30 น.');
    expect(calHours(1380, 60)).toBe('23:00–24:00 น.');
    expect(calHours(1380, 120)).toBe('23:00–01:00 น. วันถัดไป');
  });

  it('says when something is, in full', () => {
    const day = '2027-01-04';
    expect(calWhen({ day, t1: 570, mins: 60 })).toBe('จันทร์ 4 ม.ค. 2570 · 09:30–10:30 น.');
    expect(calWhen({ day })).toBe('จันทร์ 4 ม.ค. 2570');
    expect(calWhen({ day, days: 1 })).toBe('จันทร์ 4 ม.ค. 2570');
    expect(calWhen({ day: '2026-12-31', days: 2 })).toBe('พฤหัสบดี 31 ธ.ค. 2569 ถึง ศุกร์ 1 ม.ค. 2570');
  });

  it('says how something repeats', () => {
    const say = (rule: CalRule, first = '2027-01-04') => calRuleText(rule, first);
    expect(say({ unit: 'day', every: 1 })).toBe('ทุกวัน');
    expect(say({ unit: 'day', every: 3 })).toBe('ทุก 3 วัน');
    expect(say({ unit: 'week', every: 1 })).toBe('ทุกสัปดาห์ วันจันทร์');
    expect(say({ unit: 'week', every: 2, days: [0, 3, 1], until: '2027-06-30' })).toBe(
      'ทุก 2 สัปดาห์ วันจันทร์ วันพุธและวันอาทิตย์ ถึง 30 มิ.ย. 2570',
    );
    expect(say({ unit: 'week', every: 1, days: [1, 2, 3, 4, 5] })).toBe('ทุกสัปดาห์ วันจันทร์ถึงวันศุกร์');
    const all = [0, 1, 2, 3, 4, 5, 6];
    expect(say({ unit: 'week', every: 1, days: all })).toBe('ทุกวัน');
    expect(say({ unit: 'week', every: 2, days: all })).toBe('ทุก 2 สัปดาห์ ทุกวัน');
    expect(say({ unit: 'month', every: 1, off: 'before' }, '2027-01-25')).toBe(
      'ทุกเดือน วันที่ 25 · ตรงวันหยุดให้เลื่อนมาวันทำงานก่อนหน้า',
    );
    expect(say({ unit: 'month', every: 1 }, '2027-01-31')).toBe('ทุกเดือน วันที่ 31 (หรือวันสุดท้ายของเดือน)');
    expect(say({ unit: 'nth', every: 1, off: 'after' }, '2027-01-12')).toBe(
      'ทุกเดือน วันอังคารที่ 2 ของเดือน · ตรงวันหยุดให้เลื่อนไปวันทำงานถัดไป',
    );
    expect(say({ unit: 'nth', every: 3, off: 'skip' }, '2027-01-29')).toBe('ทุก 3 เดือน วันศุกร์สุดท้ายของเดือน · เว้นวันหยุด');
    expect(say({ unit: 'year', every: 1, count: 5 })).toBe('ทุกปี วันที่ 4 ม.ค. รวม 5 ครั้ง');
  });

  it('says how long before a reminder comes', () => {
    expect([0, 15, 60, 1440, 2880, 10_080].map((mins) => calRemindText(mins, false))).toEqual([
      'ตอนเริ่ม',
      'ก่อน 15 นาที',
      'ก่อน 1 ชั่วโมง',
      'ก่อน 1 วัน',
      'ก่อน 2 วัน',
      'ก่อน 1 สัปดาห์',
    ]);
    expect([0, 1440, 10_080].map((mins) => calRemindText(mins, true))).toEqual([
      'วันนั้น 09:00 น.',
      'ก่อน 1 วัน 09:00 น.',
      'ก่อน 1 สัปดาห์ 09:00 น.',
    ]);
  });
});

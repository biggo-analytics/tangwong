import { describe, expect, it } from 'vitest';
import { TK_KITS } from '../src';
import {
  dayOf,
  daysBetween,
  dueAt,
  laterDay,
  nextRepeat,
  plusDays,
  reminderMinutes,
  sprintStat,
  stageOf,
  TK_KIT_INFO,
  TK_REMIND_DEFAULT,
  TK_REMINDERS,
  TK_REPEATS,
  velocity,
} from '../src/task-logic';

describe('task board logic (ADR 0050)', () => {
  it('reads days and due times in Bangkok', () => {
    expect(dayOf(Date.parse('2030-01-01T16:59:00Z'))).toBe('2030-01-01');
    expect(dayOf(Date.parse('2030-01-01T17:00:00Z'))).toBe('2030-01-02');
    expect(plusDays('2030-02-27', 2)).toBe('2030-03-01');
    expect(plusDays('2030-03-01', -1)).toBe('2030-02-28');
    expect(daysBetween('2030-01-30', '2030-02-02')).toBe(3);
    expect(dueAt('2030-05-01', '09:30')).toBe(Date.parse('2030-05-01T09:30:00+07:00'));
    expect(dueAt('2030-05-01')).toBe(Date.parse('2030-05-01T23:59:00+07:00'));
    for (const bad of ['', 'x', '2030-5-1', '2030-13-45']) expect(dueAt(bad)).toBeNull();
  });

  it('knows every reminder the page offers, and treats what it does not know as the usual one', () => {
    expect(TK_REMINDERS.map((r) => reminderMinutes(r))).toEqual([null, 0, 10, 60, 120, 1440, 2880, 10_080]);
    expect(reminderMinutes(TK_REMIND_DEFAULT)).toBe(1440);
    for (const old of [undefined, '', '1d', 'toString']) expect(reminderMinutes(old)).toBe(1440);
  });

  it('steps a repeating date on from its own day, never into the past', () => {
    const next = (rep: string, day = '2030-01-31', today = day) => nextRepeat(day, rep, today);
    expect(TK_REPEATS.map((r) => next(r))).toEqual([
      null,
      '2030-02-01',
      '2030-02-01',
      '2030-02-07',
      '2030-02-14',
      '2030-02-28',
      '2031-01-31',
    ]);
    // finished early: still one step on; finished very late: the next one that is not over
    expect(next('ทุกสัปดาห์', '2030-01-31', '2030-01-10')).toBe('2030-02-07');
    expect(next('ทุกสัปดาห์', '2030-01-31', '2030-02-20')).toBe('2030-02-21');
    expect(next('ทุกเดือน', '2030-01-15', '2030-04-20')).toBe('2030-05-15');
    // a working day skips the weekend (2030-02-01 is a Friday)
    expect(next('ทุกวันทำงาน', '2030-02-01')).toBe('2030-02-04');
    for (const odd of ['week', '', 'constructor']) expect(next(odd)).toBeNull();
    expect(nextRepeat('', 'ทุกวัน', '2030-01-01')).toBeNull();
    expect(nextRepeat('2030-01-01', undefined, '2030-01-01')).toBeNull();
    expect(nextRepeat('1000-01-01', 'ทุกเดือน', '2030-01-01')).toBeNull();
    // the day of the month it began with: the 31st comes back after a shorter month, a leap day every fourth year
    const series = (rep: string, day: string, dom: number, n: number) =>
      Array.from({ length: n }, () => {
        day = nextRepeat(day, rep, day, dom)!;
        return day;
      });
    expect(series('ทุกเดือน', '2030-01-31', 31, 4)).toEqual(['2030-02-28', '2030-03-31', '2030-04-30', '2030-05-31']);
    expect(series('ทุกปี', '2032-02-29', 29, 4)).toEqual(['2033-02-28', '2034-02-28', '2035-02-28', '2036-02-29']);
    expect(next('ทุกเดือน', '2030-02-28')).toBe('2030-03-28');
  });

  it('ends for every day that can be typed: where the calendar stops there is no next one', () => {
    const today = '2030-01-15';
    for (const rep of TK_REPEATS) {
      for (const day of ['0000-01-01', '0002-12-31', '9999-12-24', '9999-12-30', '9999-12-31']) {
        const next = nextRepeat(day, rep, today, 31);
        if (next !== null) expect([rep, day, dueAt(next) !== null && next > day]).toEqual([rep, day, true]);
      }
      expect([rep, nextRepeat('9999-12-31', rep, today)]).toEqual([rep, null]);
    }
    // the last working day but one still has one after it
    expect(nextRepeat('9999-12-30', 'ทุกวันทำงาน', today)).toBe('9999-12-31');
    expect(laterDay('9999-12-31', 1)).toBe('');
    expect(laterDay('2030-12-31', 1)).toBe('2031-01-01');
  });

  it('takes the purpose of a column from its owner, and guesses the rest from the name', () => {
    expect(stageOf({ name: 'เสร็จแล้ว', stage: 'todo' })).toBe('todo');
    const guess: Record<string, string> = {
      Backlog: 'backlog',
      ไอเดีย: 'backlog',
      'To Do': 'todo',
      รอทำ: 'todo',
      'Sprint นี้': 'todo',
      'In Progress': 'doing',
      กำลังทำ: 'doing',
      'Code review': 'review',
      รอตรวจ: 'review',
      QA: 'review',
      Done: 'done',
      เสร็จแล้ว: 'done',
      ยังไม่เสร็จ: '',
      จันทร์: '',
      ความเห็นลูกค้า: '',
    };
    for (const [name, stage] of Object.entries(guess)) expect([name, stageOf({ name })]).toEqual([name, stage]);
    expect(stageOf({ name: 'Backlog', stage: '' })).toBe('backlog');
  });

  it('counts a sprint and what was left at the end of each day', () => {
    const at = (day: string) => Date.parse(`${day}T12:00:00+07:00`);
    const stat = sprintStat(
      [{ pts: 3, doneAt: at('2030-01-02') }, { pts: 2.5, doneAt: at('2030-01-03') }, { pts: 5 }, { doneAt: null }],
      '2030-01-01',
      '2030-01-04',
    );
    expect(stat).toMatchObject({ cards: 4, done: 2, pts: 10.5, donePts: 5.5 });
    expect(stat.days).toEqual([
      ['2030-01-01', 10.5, 4],
      ['2030-01-02', 7.5, 3],
      ['2030-01-03', 5, 2],
      ['2030-01-04', 5, 2],
    ]);
    expect(sprintStat([], '', '2030-01-04')).toEqual({ cards: 0, done: 0, pts: 0, donePts: 0, days: [] });
    expect(sprintStat([], '2030-01-01', '2031-01-01').days).toHaveLength(120);
  });

  it('averages the last three finished sprints', () => {
    const over = (ended: number, donePts: number) => ({
      state: 'done' as const,
      ended,
      stat: { cards: 5, done: 4, pts: 20, donePts, days: [] },
    });
    expect(velocity([])).toBeNull();
    expect(velocity([{ state: 'on' }])).toBeNull();
    expect(velocity([over(1, 100), over(4, 12), over(2, 9), over(3, 10)])).toEqual({ pts: 10.3, cards: 4 });
  });

  it('describes every ready-made board, with column names a board accepts', () => {
    expect(Object.keys(TK_KIT_INFO)).toEqual([...TK_KITS]);
    for (const k of Object.values(TK_KIT_INFO)) {
      expect(k.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(new Set(k.lists).size).toBe(k.lists.length);
      expect(k.about.length).toBeLessThan(80);
    }
  });
});

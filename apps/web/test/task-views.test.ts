import type { TkSprint } from '@tangwong/protocol';
import { sprintStat } from '@tangwong/protocol/task-logic';
import { describe, expect, test } from 'vitest';
import {
  barBox,
  behind,
  burndown,
  finished,
  firstOfMonth,
  foldWeek,
  longDay,
  monday,
  monthGrid,
  monthTitle,
  packWeek,
  shifted,
  spanOf,
  ticks,
  timeRange,
  weekday,
  weekOf,
} from '../src/ui/tasks/views/dates';

/** Noon in Bangkok on a day. */
const noon = (day: string) => Date.parse(`${day}T05:00:00Z`);

describe('the calendar', () => {
  test('a month is drawn in whole weeks from Monday', () => {
    const dec = monthGrid('2026-12-30');
    expect(dec).toHaveLength(5);
    expect(dec[0]?.[0]).toBe('2026-11-30');
    expect(dec.at(-1)?.at(-1)).toBe('2027-01-03');
    expect(dec.every((w) => w.length === 7 && weekday(w[0] as string) === 0)).toBe(true);
    // February 2027 begins on a Monday and has 28 days
    expect(monthGrid('2027-02-11')).toHaveLength(4);
    // May 2027 begins on a Saturday
    expect(monthGrid('2027-05-01')).toHaveLength(6);
  });
  test('titles are in Thai with the Buddhist year', () => {
    expect(monthTitle('2026-12-30')).toBe('ธันวาคม 2569');
    expect(longDay('2026-12-30')).toBe('พุธ 30 ธันวาคม');
    expect(longDay('2027-01-01', '2026-12-30')).toBe('ศุกร์ 1 มกราคม 2570');
  });
  test('months and weeks go over the end of a year', () => {
    expect(firstOfMonth('2026-12-30', 1)).toBe('2027-01-01');
    expect(firstOfMonth('2027-01-15', -1)).toBe('2026-12-01');
    expect(firstOfMonth('2026-12-30', -12)).toBe('2025-12-01');
    expect(weekOf('2027-01-03')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(monday('2026-12-28')).toBe('2026-12-28');
  });
  test('a card takes the days from its start to its due day', () => {
    expect(spanOf({ start: '2026-12-28', due: '2026-12-30' })).toEqual({ from: '2026-12-28', to: '2026-12-30' });
    expect(spanOf({ start: '', due: '2026-12-30' })).toEqual({ from: '2026-12-30', to: '2026-12-30' });
    expect(spanOf({ start: '2026-12-28', due: '' })).toEqual({ from: '2026-12-28', to: '2026-12-28' });
    // a start after the due day says nothing
    expect(spanOf({ start: '2027-01-05', due: '2026-12-30' })).toEqual({ from: '2026-12-30', to: '2026-12-30' });
    expect(spanOf({ start: '', due: '' })).toBeNull();
  });
  test('the bars of a week do not cover each other', () => {
    const week = weekOf('2026-12-30');
    const put = packWeek(
      [
        { item: 'short', span: { from: '2026-12-30', to: '2026-12-30' } },
        { item: 'long', span: { from: '2026-12-24', to: '2027-01-08' } },
        { item: 'after', span: { from: '2026-12-31', to: '2027-01-02' } },
        { item: 'gone', span: { from: '2026-12-01', to: '2026-12-27' } },
      ],
      week,
    );
    expect(put).toEqual([
      { item: 'long', a: 0, z: 6, lane: 0, head: false, tail: false },
      { item: 'short', a: 2, z: 2, lane: 1, head: true, tail: true },
      { item: 'after', a: 3, z: 5, lane: 1, head: true, tail: true },
    ]);
  });
  test('a finished card takes a free place under the others', () => {
    const week = weekOf('2026-12-30');
    const put = packWeek(
      [
        { item: 'done', span: { from: '2026-12-28', to: '2026-12-29' }, rank: 2 },
        { item: 'open', span: { from: '2026-12-29', to: '2026-12-30' } },
        { item: 'early, done', span: { from: '2026-12-28', to: '2026-12-28' }, rank: 2 },
      ],
      week,
    );
    expect(put.map((x) => [x.item, x.lane])).toEqual([
      ['open', 0],
      ['done', 1],
      ['early, done', 0],
    ]);
  });
  test('what does not fit goes behind +N, on the days it is on', () => {
    const week = weekOf('2026-12-30');
    const one = { from: '2026-12-30', to: '2026-12-30' };
    const put = packWeek(
      ['a', 'b', 'c', 'd'].map((item) => ({ item, span: one })),
      week,
    );
    expect(foldWeek(put, 4)).toEqual({ shown: 4, more: [0, 0, 0, 0, 0, 0, 0], bars: put });
    // one row goes to the "+2" itself
    expect(foldWeek(put, 3)).toEqual({ shown: 2, more: [0, 0, 2, 0, 0, 0, 0], bars: put.slice(0, 2) });
  });
  test('a card that has no row for the whole week is drawn on the days that have room', () => {
    const put = packWeek(
      [
        { item: 'a', span: { from: '2026-12-30', to: '2027-01-05' } },
        { item: 'b', span: { from: '2026-12-30', to: '2027-01-01' } },
        { item: 'done', span: { from: '2026-12-28', to: '2026-12-31' }, rank: 2 },
      ],
      weekOf('2026-12-30'),
    );
    expect(put.map((x) => x.lane)).toEqual([0, 1, 2]);
    const { shown, more, bars } = foldWeek(put, 2);
    expect(shown).toBe(1);
    expect(more).toEqual([0, 0, 2, 2, 1, 0, 0]);
    expect(bars.map(({ item, lane, a, z, head, tail }) => [item, lane, a, z, head, tail])).toEqual([
      ['a', 0, 2, 6, true, false],
      ['done', 0, 0, 1, true, false],
    ]);
  });
});

describe('the timeline', () => {
  const card = { start: '2026-12-28', due: '2026-12-30' };
  test('a bar is moved with its length, and an end stops at the other', () => {
    expect(shifted(card, 'move', 5)).toEqual({ start: '2027-01-02', due: '2027-01-04' });
    expect(shifted(card, 'end', 2)).toEqual({ start: '2026-12-28', due: '2027-01-01' });
    expect(shifted(card, 'end', -9)).toEqual({ start: '2026-12-28', due: '2026-12-28' });
    expect(shifted(card, 'start', -1)).toEqual({ start: '2026-12-27', due: '2026-12-30' });
    expect(shifted(card, 'start', 9)).toEqual({ start: '2026-12-30', due: '2026-12-30' });
  });
  test('a card with one date gets the other when its bar is pulled longer', () => {
    const due = { start: '', due: '2026-12-30' };
    expect(shifted(due, 'move', 1)).toEqual({ start: '', due: '2026-12-31' });
    expect(shifted(due, 'end', 2)).toEqual({ start: '2026-12-30', due: '2027-01-01' });
    expect(shifted(due, 'end', -1)).toEqual({ start: '', due: '2026-12-30' });
    expect(shifted(due, 'start', -2)).toEqual({ start: '2026-12-28', due: '2026-12-30' });
    expect(shifted({ start: '', due: '' }, 'end', 3)).toEqual({ start: '', due: '' });
  });
  test('the range is whole weeks round everything, but a wrong year does not stretch it', () => {
    const today = '2026-12-30';
    const near = timeRange([{ from: '2026-12-01', to: '2027-01-05' }], today, 28);
    expect(near.from).toBe('2026-11-23');
    expect(weekday(near.from)).toBe(0);
    expect(near.days % 7).toBe(0);
    const far = timeRange([{ from: '1999-01-01', to: '2099-01-01' }], today, 28);
    expect(far.from >= '2025-12-01').toBe(true);
    expect(far.days).toBeLessThan(1150);
  });
  test('a bar has its place in pixels, and a short one keeps a size to press', () => {
    const from = '2026-12-28';
    expect(barBox({ from: '2026-12-30', to: '2027-01-02' }, from, 26, 70)).toEqual({ left: 52, width: 104 });
    // one day of 9 pixels: 14 wide, and it still ends where the day ends
    expect(barBox({ from: '2026-12-30', to: '2026-12-30' }, from, 9, 70)).toEqual({ left: 13, width: 14 });
    // outside of the range it is kept at the edge
    expect(barBox({ from: '2020-01-01', to: '2020-01-05' }, from, 26, 70)).toEqual({ left: 0, width: 26 });
    expect(barBox({ from: '2030-01-01', to: '2030-01-05' }, from, 26, 70)).toEqual({ left: 69 * 26, width: 26 });
  });
});

describe('the summary', () => {
  const sprint = { start: '2026-12-28', end: '2026-12-31' };
  const cards = [{ pts: 5, doneAt: noon('2026-12-29') }, { pts: 3, doneAt: null }, { doneAt: noon('2026-12-30') }];
  test('the burndown begins with everything and follows the days', () => {
    const c = burndown(sprintStat(cards, sprint.start, '2026-12-30'), sprint, 'pts');
    expect(c.left).toEqual([8, 8, 3, 3]);
    expect(c.plan).toEqual([8, 6, 4, 2, 0]);
    expect(c.days).toEqual(['2026-12-28', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
    expect(burndown(sprintStat(cards, sprint.start, '2026-12-30'), sprint, 'cards').left).toEqual([3, 3, 2, 1]);
  });
  test('a sprint that runs over goes on with nothing planned', () => {
    const c = burndown(sprintStat(cards, sprint.start, '2027-01-02'), sprint, 'pts');
    expect(c.days).toHaveLength(7);
    expect(c.plan.slice(-3)).toEqual([0, 0, 0]);
    expect(behind(c)).toBe(3);
  });
  test('a sprint from the first to the last day of the calendar is drawn for a year', () => {
    const c = burndown(
      sprintStat(cards, '0000-01-01', '2026-12-30'),
      { start: '0000-01-01', end: '9999-12-31' },
      'pts',
    );
    expect(c.planned).toBe(366);
    expect(c.days).toHaveLength(367);
    expect(c.plan).toHaveLength(367);
  });
  test('it is on time between the plan of last night and of tonight', () => {
    const at = (left: number[]) => behind({ total: 8, left, plan: [8, 6, 4, 2, 0], days: [], planned: 4 });
    expect(at([8, 8, 7])).toBe(1);
    expect(at([8, 8, 6])).toBe(0);
    expect(at([8, 8, 4])).toBe(0);
    expect(at([8, 8, 3])).toBe(-1);
  });
  test('the speed shows the finished sprints, the oldest first', () => {
    const s = (id: number, state: TkSprint['state'], ended?: number): TkSprint => ({
      id,
      board: 1,
      name: `Sprint ${id}`,
      goal: '',
      start: '',
      end: '',
      state,
      ...(ended ? { ended, stat: { cards: 1, done: 1, pts: 2, donePts: 2, days: [] } } : {}),
    });
    const list = [s(3, 'done', 300), s(1, 'done', 100), s(4, 'on'), s(2, 'done', 200), s(5, 'plan')];
    expect(finished(list).map((x) => x.id)).toEqual([1, 2, 3]);
    expect(finished(list, 2).map((x) => x.id)).toEqual([2, 3]);
  });
  test('an axis has round numbers up to the most', () => {
    expect(ticks(39)).toEqual([0, 10, 20, 30, 40]);
    expect(ticks(24)).toEqual([0, 10, 20, 30]);
    expect(ticks(3)).toEqual([0, 1, 2, 3]);
    expect(ticks(0)).toEqual([0, 1]);
  });
});

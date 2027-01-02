import type { CalEntry } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { isFree, offDays } from '../src/ui/tasks/views/off';

// What the calendar of a board knows of holidays and leave (ADR 0058). 4 January 2027 is a Monday.

const days = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'];
const leave = (over: Partial<CalEntry> = {}): CalEntry => ({
  k: 'leave',
  id: 'mod 2027-01-05',
  title: 'มด ลา',
  day: '2027-01-05',
  uid: 'mod',
  ...over,
});

describe('the days off of a board', () => {
  it('are the holidays of the house and the leave of the people of the board', () => {
    const off = offDays(
      [
        { k: 'holiday', id: '2027-01-06', title: 'วันหยุดของบ้าน', day: '2027-01-06' },
        // it began before the days that are shown, and goes on into them
        leave({ id: 'mod 2027-01-01', day: '2027-01-01', days: 5 }),
        leave({ id: 'ton 2027-01-05 10:00', title: 'ต้น ลา', uid: 'ton', t1: 600, mins: 120 }),
        // somebody of another board, leave that waits, and an appointment
        leave({ id: 'nok 2027-01-05', title: 'นก ลา', uid: 'nok' }),
        leave({ id: 'mod 2027-01-07', title: 'มด ขอลากิจ', day: '2027-01-07', wait: true }),
        { k: 'meet', id: '7', title: 'ประชุมทีม', day: '2027-01-05', t1: 600, mins: 60, uid: 'mod' },
      ],
      days,
      ['mod', 'ton'],
    );
    expect([...off].sort(([a], [b]) => a.localeCompare(b))).toEqual([
      ['2027-01-04', { away: ['มด ลา'] }],
      ['2027-01-05', { away: ['มด ลา', 'ต้น ลา 10:00–12:00 น.'] }],
      ['2027-01-06', { name: 'วันหยุดของบ้าน', away: [] }],
    ]);
  });

  it('are the weekdays the house does not work, and the weekend until it has said so', () => {
    const free = (week?: number[]) =>
      ['2027-01-08', '2027-01-09', '2027-01-10', '2027-01-11'].map((d) => isFree(d, week));
    expect(free()).toEqual([false, true, true, false]);
    expect(free([1, 2, 3, 4, 5, 6])).toEqual([false, false, true, false]);
    expect(free([0, 2, 3, 4, 5, 6])).toEqual([false, false, false, true]);
  });
});

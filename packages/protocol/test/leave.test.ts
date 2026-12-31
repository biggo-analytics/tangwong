import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROLES,
  LV_DAY_MINS,
  LV_FILE_ID,
  leaveView,
  lvClash,
  lvCsvCell,
  lvEarliest,
  lvFiling,
  lvMinutes,
  lvParseDay,
  lvParseHolidays,
  lvPeriod,
  lvPeriodRange,
  lvReturn,
  PERMS,
  SpaceClientSchema,
} from '../src';
import { TH_HOLIDAYS, thHolidayShort } from '../src/holidays';

const full = (from: string, to: string) => lvMinutes({ from, to, part: 'full' });

describe('lvMinutes', () => {
  it('counts working days only (Monday to Friday)', () => {
    expect(full('2027-01-04', '2027-01-04')).toBe(LV_DAY_MINS); // Monday
    expect(full('2027-01-04', '2027-01-08')).toBe(5 * LV_DAY_MINS);
    expect(full('2027-01-04', '2027-01-11')).toBe(6 * LV_DAY_MINS); // a Saturday and a Sunday inside
    expect(full('2027-01-09', '2027-01-10')).toBe(0); // a weekend holds no working day
  });
  it('takes half a day off the first day (pm) or the last day (am)', () => {
    expect(lvMinutes({ from: '2027-01-04', to: '2027-01-04', part: 'am' })).toBe(240);
    expect(lvMinutes({ from: '2027-01-04', to: '2027-01-04', part: 'pm' })).toBe(240);
    expect(lvMinutes({ from: '2027-01-04', to: '2027-01-06', part: 'am' })).toBe(3 * LV_DAY_MINS - 240);
    expect(lvMinutes({ from: '2027-01-04', to: '2027-01-06', part: 'pm' })).toBe(3 * LV_DAY_MINS - 240);
    expect(lvMinutes({ from: '2027-01-09', to: '2027-01-09', part: 'am' })).toBe(0);
  });
  it('counts hours with the lunch hour left out, and 8 hours are one day', () => {
    const h = (t1: string, t2: string, day = '2027-01-04') => lvMinutes({ from: day, to: day, part: 'hours', t1, t2 });
    expect(h('13:00', '16:00')).toBe(180);
    expect(h('09:00', '12:00')).toBe(180);
    expect(h('09:00', '17:00')).toBe(7 * 60); // lunch out
    expect(h('08:00', '17:00')).toBe(LV_DAY_MINS);
    expect(h('08:00', '18:00')).toBe(LV_DAY_MINS); // never more than a day
    expect(h('12:00', '13:00')).toBe(0);
    expect(h('09:00', '12:00', '2027-01-09')).toBe(0);
    expect(h('16:00', '13:00')).toBeUndefined();
    expect(h('13:10', '16:00')).toBeUndefined();
  });
  it('refuses a span that makes no sense', () => {
    expect(full('2027-01-05', '2027-01-04')).toBeUndefined();
    expect(full('2027-02-30', '2027-02-30')).toBeUndefined();
    expect(full('2027-01-04', '2028-06-04')).toBeUndefined();
    expect(
      lvMinutes({ from: '2027-01-04', to: '2027-01-05', part: 'hours', t1: '09:00', t2: '10:00' }),
    ).toBeUndefined();
  });
});

describe('leaveView', () => {
  const req = { uid: 'a', approvers: [['lead'], ['hr1', 'hr2']] };
  const some = (...p: (typeof PERMS)[number][]) => ({ perms: new Set(p) });
  it('shows the reason to the requester and to the people of the approval list only', () => {
    expect(leaveView(req, { uid: 'a', ...some() })).toBe('full');
    expect(leaveView(req, { uid: 'lead', ...some() })).toBe('full');
    expect(leaveView(req, { uid: 'hr2', ...some() })).toBe('full');
    expect(leaveView(req, { uid: 'x', ...some() })).toBe('none');
  });
  it('gives a person with "ดูการลาทั้งหมด" a summary, never the reason, and forms alone shows nothing', () => {
    expect(leaveView(req, { uid: 'x', ...some('leave.all') })).toBe('summary');
    expect(leaveView(req, { uid: 'x', ...some('forms', 'leave.approve') })).toBe('none');
  });
});

describe('the leave permissions', () => {
  it('are not in the default helper role', () => {
    const helper = DEFAULT_ROLES.find((r) => r.id === 'helper');
    for (const p of ['forms', 'leave.approve', 'leave.all'] as const) {
      expect(PERMS).toContain(p);
      expect(helper?.perms).not.toContain(p);
    }
  });
});

describe('the lv message', () => {
  const ok = (action: unknown) => v.safeParse(SpaceClientSchema, { v: 1, t: 'lv', action }).success;
  const req = { op: 'new', type: 1, from: '2027-01-04', to: '2027-01-05', part: 'full', reason: 'กลับบ้าน' };
  it('takes the actions and nothing more', () => {
    expect(ok({ op: 'state' })).toBe(true);
    expect(ok(req)).toBe(true);
    expect(ok({ ...req, extra: 1 })).toBe(false);
    expect(ok({ ...req, from: '2027-02-30' })).toBe(false);
    expect(ok({ ...req, reason: '' })).toBe(false);
    expect(ok({ ...req, reason: 'x'.repeat(301) })).toBe(false);
    expect(ok({ ...req, t1: '9:00' })).toBe(false);
    expect(ok({ op: 'decide', id: 1, ok: false, note: 'ช่วงนั้นคนลาเยอะ' })).toBe(true);
    expect(ok({ op: 'decide', id: 0, ok: true })).toBe(false);
    expect(ok({ op: 'group', name: 'ดีไซน์', head: null, members: ['a'] })).toBe(true);
    expect(ok({ op: 'group', id: 1, name: 'ดีไซน์', head: 'a', members: [] })).toBe(true);
    expect(ok({ op: 'group', name: 'ดีไซน์', heads: ['a', 'b'], members: ['a'] })).toBe(true);
    expect(ok({ op: 'group', name: 'ดีไซน์', head: 'a', heads: ['a'], members: [] })).toBe(true);
    expect(ok({ op: 'group', name: 'ดีไซน์', heads: [1], members: [] })).toBe(false);
    expect(ok({ op: 'group.del', id: 1 })).toBe(true);
    expect(ok({ op: 'group', name: '', head: null, members: [] })).toBe(false);
    expect(ok({ op: 'cfg', on: true, types: [], steps: [{ kind: 'lead' }], room: null })).toBe(true);
    expect(ok({ op: 'cfg', on: true, types: [], steps: Array(5).fill({ kind: 'owner' }), room: null })).toBe(false);
    expect(ok({ op: 'cfg', on: true, types: [], steps: [{ kind: 'boss' }], room: null })).toBe(false);
  });
});

describe('lvFiling', () => {
  it('says when a request starts too soon, too far back or too far ahead', () => {
    expect(lvFiling(3, '2026-12-30', '2026-12-28')).toBe('late');
    expect(lvFiling(3, '2026-12-31', '2026-12-28')).toBe('ok');
    expect(lvEarliest(3, '2026-12-28')).toBe('2026-12-31');
    expect(lvFiling(0, '2026-11-20', '2026-12-28')).toBe('past');
    // too far back is said first, also for a type that has to be filed ahead
    expect(lvFiling(3, '2026-11-20', '2026-12-28')).toBe('past');
    expect(lvFiling(0, '2026-12-27', '2026-12-28', 0)).toBe('past');
    expect(lvFiling(0, '2026-11-20', '2026-12-28', 60)).toBe('ok');
    expect(lvFiling(0, '2026-12-01', '2026-12-28')).toBe('ok');
    expect(lvFiling(0, '2028-01-04', '2026-12-28')).toBe('far');
    expect(lvFiling(0, 'nope', '2026-12-28')).toBe('past');
  });
});

describe('lvMinutes with holidays', () => {
  const songkran = new Set(['2027-04-13', '2027-04-14']); // a Tuesday and a Wednesday
  it('does not count a holiday as a working day', () => {
    // Tue 13 to Thu 15 April: two days are holidays, so one working day remains
    expect(lvMinutes({ from: '2027-04-13', to: '2027-04-15', part: 'full' }, songkran)).toBe(LV_DAY_MINS);
    expect(lvMinutes({ from: '2027-04-13', to: '2027-04-15', part: 'full' })).toBe(3 * LV_DAY_MINS);
    expect(lvMinutes({ from: '2027-04-13', to: '2027-04-14', part: 'full' }, songkran)).toBe(0);
  });
  it('takes no half day off a day that is a holiday, and none by the hour', () => {
    // pm on the first day: the first day is a holiday, so only the working days count, whole
    expect(lvMinutes({ from: '2027-04-13', to: '2027-04-15', part: 'pm' }, songkran)).toBe(LV_DAY_MINS);
    // am on the last day: Thursday works, half of it goes
    expect(lvMinutes({ from: '2027-04-13', to: '2027-04-15', part: 'am' }, songkran)).toBe(LV_DAY_MINS / 2);
    expect(lvMinutes({ from: '2027-04-13', to: '2027-04-13', part: 'hours', t1: '13:00', t2: '16:00' }, songkran)).toBe(
      0,
    );
    expect(lvMinutes({ from: '2027-04-15', to: '2027-04-15', part: 'hours', t1: '13:00', t2: '16:00' }, songkran)).toBe(
      180,
    );
  });
});

describe('holiday files and periods', () => {
  it('reads Gregorian and Buddhist dates and refuses what is not a date', () => {
    expect(lvParseDay('2027-04-13')).toBe('2027-04-13');
    expect(lvParseDay('13/04/2570')).toBe('2027-04-13');
    expect(lvParseDay('13/4/2027')).toBe('2027-04-13');
    expect(lvParseDay('31/02/2570')).toBeUndefined();
    expect(lvParseDay('2027-13-01')).toBeUndefined();
    expect(lvParseDay('เมษา')).toBeUndefined();
  });
  it('reads rows, skips a heading and flags unreadable, nameless and repeated days', () => {
    const text =
      '\uFEFFวันที่,ชื่อ\r\n2027-05-04,วันฉัตรมงคล\r\n"13/04/2570","สงกรานต์, วันที่ 1"\r\n31/02/2570,ผิด\r\n2027-05-04,ซ้ำ\r\n2027-07-28,\r\n\r\n';
    const { rows, more } = lvParseHolidays(text);
    expect(more).toBe(false);
    expect(rows.map((r) => [r.line, r.day, r.error])).toEqual([
      [2, '2027-05-04', undefined],
      [3, '2027-04-13', undefined],
      [4, undefined, 'date'],
      [5, '2027-05-04', 'dup'],
      [6, '2027-07-28', 'name'],
    ]);
    expect(rows[1]?.name).toBe('สงกรานต์, วันที่ 1');
    expect(rows[1]?.raw).toBe('13/04/2570');
    const many = lvParseHolidays(Array.from({ length: 201 }, (_, i) => `2027-01-01,x${i}`).join('\n'));
    expect(many.rows).toHaveLength(200);
    expect(many.more).toBe(true);
  });
  it('puts a date in its period and gives the period its range', () => {
    expect(lvPeriod('2027-03-01', '01-01')).toBe(2027);
    expect(lvPeriod('2027-03-01', '10-01')).toBe(2026);
    expect(lvPeriod('2027-10-01', '10-01')).toBe(2027);
    expect(lvPeriodRange(2026, '10-01')).toEqual({ from: '2026-10-01', to: '2027-09-30' });
    expect(lvPeriodRange(2027, '01-01')).toEqual({ from: '2027-01-01', to: '2027-12-31' });
  });
  it('quotes a CSV cell and never lets a name start a formula', () => {
    expect(lvCsvCell('a,b')).toBe('"a,b"');
    expect(lvCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(lvCsvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(lvCsvCell('+66 81')).toBe("'+66 81");
    expect(lvCsvCell('＝SUM(A1)')).toBe("'＝SUM(A1)");
    // a spreadsheet that splits at these would find a formula behind them
    expect(lvCsvCell('ต้น;=A1')).toBe('"ต้น;=A1"');
    expect(lvCsvCell('ต้น\t=A1')).toBe('"ต้น\t=A1"');
    expect(lvCsvCell(-2)).toBe('-2');
    expect(lvCsvCell('ต้น')).toBe('ต้น');
  });
  it('accepts the phase 2 actions and refuses a bad one', () => {
    const ok = (a: unknown) => v.safeParse(SpaceClientSchema, { v: 1, t: 'lv', action: a }).success;
    expect(ok({ op: 'hol', days: [{ day: '2027-05-04', name: 'ฉัตรมงคล' }], mode: 'skip' })).toBe(true);
    expect(ok({ op: 'hol', days: [], mode: 'skip' })).toBe(false);
    expect(ok({ op: 'hol.del', day: '2027-05-04' })).toBe(true);
    expect(ok({ op: 'adj', uid: 'a', period: 2027, items: [{ type: 1, days: 2 }], reason: 'อายุงาน' })).toBe(true);
    expect(ok({ op: 'adj', uid: 'a', period: 2027, items: [{ type: 1, days: 2 }], reason: '' })).toBe(false);
    expect(ok({ op: 'away', from: '2027-01-01', to: '2027-12-31' })).toBe(true);
    expect(ok({ op: 'csv', period: 2027, cols: ['name', 'days'] })).toBe(true);
    expect(ok({ op: 'csv', period: 2027, cols: ['reason'] })).toBe(false);
    expect(ok({ op: 'csv', period: 2027, cols: ['name'], peek: true })).toBe(true);
    expect(ok({ op: 'cfg', on: true, types: [], steps: [], room: null, yearStart: '10-01', carry: 5 })).toBe(true);
    expect(ok({ op: 'cfg', on: true, types: [], steps: [], room: null, yearStart: '05-01' })).toBe(false);
  });
});

describe('the rules of a house', () => {
  it('counts the weekdays it works, or every day of the calendar', () => {
    const week = { from: '2027-01-04', to: '2027-01-10', part: 'full' as const };
    expect(lvMinutes(week, undefined, { week: [1, 2, 3, 4, 5, 6] })).toBe(6 * LV_DAY_MINS);
    expect(lvMinutes(week, undefined, { week: [] })).toBe(0);
    // as the law counts maternity leave
    expect(lvMinutes(week, new Set(['2027-01-04']), { every: true })).toBe(7 * LV_DAY_MINS);
  });
  it('knows the first day back at work', () => {
    expect(lvReturn('2027-01-06')).toBe('2027-01-07');
    // over a weekend, and over a holiday on the Monday
    expect(lvReturn('2027-01-08')).toBe('2027-01-11');
    expect(lvReturn('2027-01-08', new Set(['2027-01-11']))).toBe('2027-01-12');
    expect(lvReturn('2027-01-08', undefined, [6])).toBe('2027-01-09');
    // a house that never works, and no date at all
    expect(lvReturn('2027-01-08', undefined, [])).toBeUndefined();
    expect(lvReturn('soon')).toBeUndefined();
  });
  it('sees two requests over the same hours', () => {
    const day = (from: string, to = from, part: 'full' | 'am' | 'pm' = 'full') => ({ from, to, part });
    const hours = (t1: string, t2: string) => ({
      from: '2027-01-05',
      to: '2027-01-05',
      part: 'hours' as const,
      t1,
      t2,
    });
    expect(lvClash(day('2027-01-04'), day('2027-01-05'))).toBe(false);
    expect(lvClash(day('2027-01-04', '2027-01-06'), day('2027-01-05'))).toBe(true);
    // a morning ends at noon and an afternoon begins at one
    expect(lvClash(day('2027-01-04', '2027-01-05', 'am'), day('2027-01-05', '2027-01-07', 'pm'))).toBe(false);
    expect(lvClash(day('2027-01-04', '2027-01-05', 'pm'), day('2027-01-05', '2027-01-05', 'pm'))).toBe(true);
    expect(lvClash(day('2027-01-05', '2027-01-05', 'am'), hours('12:00', '14:00'))).toBe(false);
    expect(lvClash(day('2027-01-05', '2027-01-05', 'pm'), hours('12:00', '13:30'))).toBe(true);
    expect(lvClash(hours('09:00', '10:00'), hours('10:00', '11:00'))).toBe(false);
    expect(lvClash(hours('09:00', '10:30'), hours('10:00', '11:00'))).toBe(true);
    // both take whole days in between
    expect(lvClash(day('2027-01-04', '2027-01-08', 'am'), day('2027-01-04', '2027-01-08', 'pm'))).toBe(true);
  });
  it('takes the actions of a request on its way, and the settings that came with them', () => {
    const ok = (action: unknown) => v.safeParse(SpaceClientSchema, { v: 1, t: 'lv', action }).success;
    const file = `v${'a1'.repeat(10)}`;
    expect(file).toMatch(LV_FILE_ID);
    const ask = { type: 1, from: '2027-01-04', to: '2027-01-05', part: 'full', reason: 'กลับบ้าน' };
    expect(ok({ op: 'new', ...ask, cover: 'b', files: [file], for: 'c' })).toBe(true);
    expect(ok({ op: 'new', ...ask, files: ['t123'] })).toBe(false);
    expect(ok({ op: 'edit', id: 3, ...ask, cover: 'b' })).toBe(true);
    expect(ok({ op: 'edit', ...ask })).toBe(false);
    expect(ok({ op: 'back', id: 3, note: 'ขอวันอื่น' })).toBe(true);
    expect(ok({ op: 'back', id: 3, note: '  ' })).toBe(false); // sent back without a word helps nobody
    expect(ok({ op: 'bulk', ids: [1, 2] })).toBe(true);
    expect(ok({ op: 'bulk', ids: [] })).toBe(false);
    expect(ok({ op: 'cancel', id: 3, note: 'งานเข้า' })).toBe(true);
    for (const op of ['open', 'keep', 'nudge']) expect(ok({ op, id: 3 })).toBe(true);
    expect(ok({ op: 'undo', id: 3, ok: true })).toBe(true);
    expect(ok({ op: 'file', id: 3, files: [file] })).toBe(true);
    expect(ok({ op: 'file.del', file })).toBe(true);
    expect(ok({ op: 'sub', uid: 'a', from: '2027-01-04', to: '2027-01-08' })).toBe(true);
    expect(ok({ op: 'sub', uid: null })).toBe(true);
    expect(ok({ op: 'people' })).toBe(true);
    const type = { name: 'ลาคลอด', days: 120, mode: 'approve', advance: 0, hourly: false };
    const cfg = { op: 'cfg', on: true, steps: [], room: null };
    expect(
      ok({
        ...cfg,
        types: [{ ...type, pay: 'part', doc: 1, run: 120, back: 30, every: true }],
        week: [1, 6],
        remind: 1,
      }),
    ).toBe(true);
    expect(ok({ ...cfg, types: [{ ...type, pay: 'double' }] })).toBe(false);
    expect(ok({ ...cfg, types: [], week: [] })).toBe(false);
    expect(ok({ ...cfg, types: [], week: [7] })).toBe(false);
  });
});

describe('the public holidays', () => {
  it('are real days of their year, in order, each with a name that fits', () => {
    for (const [year, list] of Object.entries(TH_HOLIDAYS)) {
      const days = list.map((h) => h.day);
      expect(days).toEqual([...new Set(days)].sort());
      for (const h of list) {
        expect(h.day.startsWith(`${year}-`)).toBe(true);
        expect(lvParseDay(h.day)).toBe(h.day);
        expect(h.name.length).toBeLessThanOrEqual(160);
        expect(h.short.length).toBeLessThanOrEqual(30);
      }
    }
    // the days that the Bank of Thailand has announced for 2570
    expect(TH_HOLIDAYS[2027]).toHaveLength(18);
  });
  it('have a short name for a calendar, and any other day keeps its own', () => {
    const [first] = TH_HOLIDAYS[2027]!;
    expect(thHolidayShort(first!.day, first!.name)).toBe(first!.short);
    expect(thHolidayShort('2027-03-09', 'วันก่อตั้งบริษัท')).toBe('วันก่อตั้งบริษัท');
  });
});

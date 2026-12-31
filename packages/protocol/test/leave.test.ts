import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROLES,
  LV_DAY_MINS,
  leaveView,
  lvCsvCell,
  lvEarliest,
  lvFiling,
  lvMinutes,
  lvParseDay,
  lvParseHolidays,
  lvPeriod,
  lvPeriodRange,
  PERMS,
  SpaceClientSchema,
} from '../src';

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
    expect(lvFiling(0, '2026-11-20', '2026-12-28')).toBe('late');
    expect(lvFiling(0, '2026-12-01', '2026-12-28')).toBe('ok');
    expect(lvFiling(0, '2028-01-04', '2026-12-28')).toBe('far');
    expect(lvFiling(0, 'nope', '2026-12-28')).toBe('late');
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

import { seededRng } from '@tangwong/game-sdk';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cardPerson,
  currentTurn,
  dayKey,
  daysText,
  ERASED_NAME,
  KEEP_HISTORY,
  MAX_LIST,
  MAX_TURNS,
  type MeetAction,
  type MeetCtx,
  type MeetState,
  meetApply,
  meetInitial,
  meetRestore,
  meetView,
  minutesText,
  mmss,
  nextDaily,
  STALE_STANDUP_MS,
  summaryText,
  thaiDay,
  validDaily,
} from '../src';

const A = { uid: 'ua', name: 'ต้น' };
const B = { uid: 'ub', name: 'แพรว' };
const C = { uid: 'uc', name: 'บอย' };
/** 2026-11-23 09:00 in Bangkok (a Monday) */
const T0 = Date.UTC(2026, 10, 23, 2, 0, 0);

const room = (now = T0, extra: Partial<MeetCtx> = {}): MeetCtx => ({
  now,
  rng: seededRng(7),
  inRoom: true,
  staff: false,
  ...extra,
});

function run(s: MeetState, a: MeetAction, ctx: MeetCtx = room()): MeetState {
  const r = meetApply(s, a, ctx);
  if (!r.ok) throw new Error(`${a.t} rejected: ${r.code}`);
  return r.state;
}

function code(s: MeetState, a: MeetAction, ctx: MeetCtx = room()): string {
  const r = meetApply(s, a, ctx);
  return r.ok ? 'ok' : r.code;
}

describe('standup', () => {
  it('runs everyone in the room in turn, times each speaker and keeps a summary', () => {
    let s = meetInitial();
    s = run(s, { t: 'start', by: A, present: [A, B, C], shuffle: false, secs: 90 });
    expect(s.standup?.order.map((t) => t.uid)).toEqual(['ua', 'ub', 'uc']);
    expect(currentTurn(s)?.uid).toBe('ua');

    s = run(s, { t: 'next', by: B }, room(T0 + 75_000));
    expect(s.standup?.order[0]?.secs).toBe(75);
    expect(currentTurn(s)?.uid).toBe('ub');
    expect(s.standup?.turnAt).toBe(T0 + 75_000);

    s = run(s, { t: 'skip', by: A }, room(T0 + 80_000));
    expect(s.standup?.order[1]).toMatchObject({ secs: 0, skipped: true });
    expect(currentTurn(s)?.uid).toBe('uc');

    // the skipped person queues again at the end
    s = run(s, { t: 'join', by: B }, room(T0 + 81_000));
    expect(s.standup?.order.map((t) => t.uid)).toEqual(['ua', 'ub', 'uc', 'ub']);
    expect(code(s, { t: 'join', by: B })).toBe('already_queued');

    s = run(s, { t: 'next', by: C }, room(T0 + 200_000));
    s = run(s, { t: 'next', by: C }, room(T0 + 230_000)); // last speaker → ends
    expect(s.standup).toBeNull();
    expect(s.history).toHaveLength(1);
    const sum = s.history[0]!;
    expect(sum.turns.map((t) => [t.name, t.secs, t.skipped])).toEqual([
      ['ต้น', 75, false],
      ['แพรว', 0, true],
      ['บอย', 120, false],
      ['แพรว', 30, false],
    ]);
    expect(sum).toMatchObject({ by: A, startedAt: T0, endedAt: T0 + 230_000, turnSecs: 90, day: '2026-11-23' });
  });

  it('lets one person speak a limited number of times, so the queue has an end', () => {
    let s = run(meetInitial(), { t: 'start', by: A, present: [A, B], shuffle: false, secs: 60 });
    for (let turn = 1; turn < MAX_TURNS; turn++) {
      // the one who has just finished queues again while the other speaks
      s = run(run(s, { t: 'next', by: A }), { t: 'join', by: A });
      s = run(run(s, { t: 'next', by: A }), { t: 'join', by: B });
    }
    s = run(s, { t: 'next', by: A });
    expect(s.standup?.order).toHaveLength(2 * MAX_TURNS);
    expect(code(s, { t: 'join', by: A })).toBe('queue_full');
    expect(code(s, { t: 'join', by: C })).toBe('ok');
  });

  it('includes the starter even when the house did not list them, without duplicates', () => {
    const s = run(meetInitial(), { t: 'start', by: A, present: [B, B], shuffle: false, secs: 60 });
    expect(s.standup?.order.map((t) => t.uid)).toEqual(['ub', 'ua']);
  });

  it('puts the people the starter picked first in that order, then the rest as usual', () => {
    const start = (over: object) =>
      run(meetInitial(), {
        t: 'start',
        by: A,
        present: [A, B, C],
        shuffle: false,
        secs: 60,
        ...over,
      }).standup?.order.map((t) => t.uid);
    expect(start({ first: ['uc', 'ua'] })).toEqual(['uc', 'ua', 'ub']);
    // without a choice, the order is what it was
    expect(start({})).toEqual(['ua', 'ub', 'uc']);
    expect(start({ first: [] })).toEqual(['ua', 'ub', 'uc']);
    // somebody who is not in the room, and a name picked twice, are left out
    expect(start({ first: ['ub', 'ghost', 'ub'] })).toEqual(['ub', 'ua', 'uc']);
  });

  it('keeps the picked order when the rest are shuffled, and everyone appears once', async () => {
    await fc.assert(
      fc.property(fc.integer(), (seed) => {
        const s = run(
          meetInitial(),
          { t: 'start', by: A, present: [A, B, C], shuffle: true, secs: 60, first: ['uc'] },
          { ...room(), rng: seededRng(seed) },
        );
        const got = s.standup!.order.map((t) => t.uid);
        expect(got[0]).toBe('uc');
        expect([...got].sort()).toEqual(['ua', 'ub', 'uc']);
      }),
    );
  });

  it('shuffles with the injected rng and keeps everyone exactly once', async () => {
    await fc.assert(
      fc.property(fc.integer(), fc.uniqueArray(fc.integer({ min: 1, max: 99 }), { maxLength: 8 }), (seed, ids) => {
        const present = ids.map((i) => ({ uid: `u${i}`, name: `n${i}` }));
        const s = run(
          meetInitial(),
          { t: 'start', by: A, present, shuffle: true, secs: 120 },
          {
            ...room(),
            rng: seededRng(seed),
          },
        );
        const got = s.standup!.order.map((t) => t.uid).sort();
        expect(got).toEqual([...new Set([...present.map((p) => p.uid), 'ua'])].sort());
      }),
    );
  });

  it('ends early, recording the current speaker; people never reached stay unspoken', () => {
    let s = run(meetInitial(), { t: 'start', by: A, present: [A, B, C], shuffle: false, secs: 90 });
    s = run(s, { t: 'end', by: B }, room(T0 + 42_000));
    expect(s.history[0]?.turns.map((t) => t.secs)).toEqual([42, null, null]);
    expect(summaryText(s.history[0]!)).toContain('แพรว: ยังไม่ถึงคิว');
  });

  it('only runs from inside the room and refuses odd requests', () => {
    const s0 = meetInitial();
    const out = room(T0, { inRoom: false, staff: true });
    expect(code(s0, { t: 'start', by: A, present: [A], shuffle: false, secs: 90 }, out)).toBe('not_in_room');
    expect(code(s0, { t: 'start', by: A, present: [A], shuffle: false, secs: 45 })).toBe('bad_secs');
    expect(code(s0, { t: 'next', by: A })).toBe('no_standup');
    expect(code(s0, { t: 'join', by: A })).toBe('no_standup');
    expect(code(s0, { t: 'end', by: A })).toBe('no_standup');
    const s = run(s0, { t: 'start', by: A, present: [A], shuffle: false, secs: 90 });
    expect(code(s, { t: 'start', by: B, present: [B], shuffle: false, secs: 90 })).toBe('standup_running');
    expect(code(s, { t: 'next', by: A }, out)).toBe('not_in_room');
    expect(code(s, { t: 'join', by: B }, out)).toBe('not_in_room');
  });

  it('closes an abandoned standup into the history when a new one starts', () => {
    let s = run(meetInitial(), { t: 'start', by: A, present: [A, B], shuffle: false, secs: 90 });
    const later = T0 + STALE_STANDUP_MS + 1;
    s = run(s, { t: 'start', by: C, present: [C], shuffle: false, secs: 60 }, room(later));
    expect(s.history).toHaveLength(1);
    expect(s.standup?.by).toEqual(C);
    expect(s.standup?.order.map((t) => t.uid)).toEqual(['uc']);
  });

  it('keeps only the latest summaries', () => {
    let s = meetInitial();
    for (let i = 0; i < KEEP_HISTORY + 3; i++) {
      s = run(s, { t: 'start', by: A, present: [A], shuffle: false, secs: 90 }, room(T0 + i * 1000));
      s = run(s, { t: 'end', by: A }, room(T0 + i * 1000 + 500));
    }
    expect(s.history).toHaveLength(KEEP_HISTORY);
    expect(s.history[0]!.id).toBeGreaterThan(s.history[1]!.id);
  });
});

describe('written updates', () => {
  it('keeps one update per person per day and lists blockers in the summary', () => {
    let s = meetInitial();
    s = run(s, { t: 'update', by: B, yesterday: 'ทำหน้า login', today: 'ต่อ API', blockers: '' });
    s = run(s, { t: 'update', by: B, yesterday: 'ทำหน้า login', today: 'ต่อ API', blockers: 'รอ key' }, room(T0 + 1));
    s = run(s, { t: 'update', by: C, yesterday: '', today: '', blockers: 'เครื่องพัง' }, room(T0 + 2));
    expect(s.updates.filter((u) => u.uid === 'ub')).toHaveLength(1);
    expect(code(s, { t: 'update', by: A, yesterday: ' ', today: '\n', blockers: '' })).toBe('empty_update');

    s = run(s, { t: 'start', by: A, present: [A, B, C], shuffle: false, secs: 90 }, room(T0 + 10));
    s = run(s, { t: 'end', by: A }, room(T0 + 20));
    expect(s.history[0]?.blockers.map((b) => b.text)).toEqual(['รอ key', 'เครื่องพัง']);
    const text = summaryText(s.history[0]!);
    expect(text).toContain('Daily standup 23 พ.ย. 09:00–09:00 (1 นาที)');
    expect(text).toContain('- แพรว: รอ key');
  });

  it('works from anywhere (async standup), strips control characters and trims long text', () => {
    const s = run(
      meetInitial(),
      { t: 'update', by: A, yesterday: `a\u0007b${'x'.repeat(400)}`, today: '', blockers: '' },
      room(T0, { inRoom: false }),
    );
    expect(s.updates[0]!.yesterday.startsWith('a b')).toBe(true);
    expect(s.updates[0]!.yesterday).toHaveLength(300);
    const lines = run(meetInitial(), {
      t: 'update',
      by: A,
      yesterday: '- ข้อแรก\r\n- ข้อสอง\n\n\n\n- ข้อสาม\t',
      today: '',
      blockers: '',
    });
    expect(lines.updates[0]!.yesterday).toBe('- ข้อแรก\n- ข้อสอง\n\n- ข้อสาม');
  });

  it('forgets updates after two weeks and shows each person only their latest recent one', () => {
    let s = meetInitial();
    s = run(s, { t: 'update', by: A, yesterday: 'old', today: 'old', blockers: '' }, room(T0 - 20 * 86_400_000));
    s = run(s, { t: 'update', by: B, yesterday: 'x', today: 'two days ago', blockers: '' }, room(T0 - 2 * 86_400_000));
    s = run(s, { t: 'update', by: B, yesterday: 'x', today: 'yesterday', blockers: '' }, room(T0 - 86_400_000));
    s = run(s, { t: 'update', by: C, yesterday: 'x', today: 'four days ago', blockers: '' }, room(T0 - 4 * 86_400_000));
    s = run(s, { t: 'update', by: C, yesterday: 'x', today: 'today', blockers: '' });
    expect(s.updates.some((u) => u.uid === 'ua')).toBe(false); // older than 14 days
    const v = meetView(s, T0);
    expect(v.day).toBe('2026-11-23');
    expect(v.updates.map((u) => [u.uid, u.today])).toEqual([
      ['uc', 'today'],
      ['ub', 'yesterday'],
    ]);
  });
});

describe('agenda and action items', () => {
  it('adds, ticks and deletes entries; only the writer or staff may delete', () => {
    let s = meetInitial();
    s = run(s, { t: 'add', by: A, list: 'agenda', text: 'แผนสปรินต์', who: 'ignored' });
    s = run(s, { t: 'add', by: B, list: 'todo', text: 'แก้บั๊กหน้าแรก', who: 'บอย' });
    expect(s.agenda[0]).toMatchObject({ id: 1, text: 'แผนสปรินต์', who: '', done: false, name: 'ต้น' });
    expect(s.todo[0]).toMatchObject({ id: 2, who: 'บอย' });
    s = run(s, { t: 'done', by: C, id: 2, done: true });
    expect(s.todo[0]?.done).toBe(true);
    expect(code(s, { t: 'done', by: C, id: 99, done: true })).toBe('no_item');
    expect(code(s, { t: 'del', by: C, id: 1 })).toBe('not_allowed');
    expect(code(s, { t: 'del', by: C, id: 99 })).toBe('no_item');
    s = run(s, { t: 'del', by: C, id: 1 }, room(T0, { board: true }));
    s = run(s, { t: 'del', by: B, id: 2 });
    expect(s.agenda).toEqual([]);
    expect(s.todo).toEqual([]);
    expect(code(s, { t: 'add', by: A, list: 'todo', text: '   ', who: '' })).toBe('empty_item');
  });

  it('makes room in a full list by dropping the oldest finished entry', () => {
    let s = meetInitial();
    for (let i = 0; i < MAX_LIST; i++) s = run(s, { t: 'add', by: A, list: 'agenda', text: `เรื่อง ${i}`, who: '' });
    expect(code(s, { t: 'add', by: A, list: 'agenda', text: 'เกิน', who: '' })).toBe('list_full');
    s = run(s, { t: 'done', by: A, id: 3, done: true });
    s = run(s, { t: 'add', by: A, list: 'agenda', text: 'เกิน', who: '' });
    expect(s.agenda).toHaveLength(MAX_LIST);
    expect(s.agenda.some((i) => i.id === 3)).toBe(false);
    expect(s.agenda.at(-1)?.text).toBe('เกิน');
  });
});

describe('raised hands', () => {
  it('raises in the room, lowers anywhere, and drops hands of people who left', () => {
    let s = meetInitial();
    expect(code(s, { t: 'hand', by: A, up: true }, room(T0, { inRoom: false }))).toBe('not_in_room');
    s = run(s, { t: 'hand', by: A, up: true });
    s = run(s, { t: 'hand', by: B, up: true }, room(T0 + 5));
    expect(run(s, { t: 'hand', by: A, up: true })).toBe(s); // already up: no change
    expect(s.hands.map((h) => h.uid)).toEqual(['ua', 'ub']);
    s = run(s, { t: 'hand', by: A, up: false }, room(T0, { inRoom: false }));
    expect(run(s, { t: 'hand', by: A, up: false })).toBe(s);
    s = run(s, { t: 'away', uid: 'ub' });
    expect(s.hands).toEqual([]);
    expect(run(s, { t: 'away', uid: 'ub' })).toBe(s);
    s = run(s, { t: 'hand', by: C, up: true });
    expect(code(s, { t: 'hands.clear', by: A }, room(T0, { inRoom: false }))).toBe('not_in_room');
    s = run(s, { t: 'hands.clear', by: A }, room(T0, { inRoom: false, staff: true }));
    expect(s.hands).toEqual([]);
    expect(run(s, { t: 'hands.clear', by: A })).toBe(s);
  });
});

describe('the lock on the door', () => {
  it('locks from inside, opens from inside or by staff anywhere, and opens by itself when the room empties', () => {
    let s = meetInitial();
    const out = room(T0, { inRoom: false });
    expect(meetView(s, T0).locked).toBeUndefined();
    // people outside cannot lock (nor open, unless they are staff)
    expect(code(s, { t: 'lock', by: A, on: true }, out)).toBe('not_in_room');
    expect(code(s, { t: 'lock', by: A, on: true }, room(T0, { inRoom: false, staff: true }))).toBe('not_in_room');
    s = run(s, { t: 'lock', by: A, on: true });
    expect(s.lock).toEqual({ by: A, at: T0 });
    expect(meetView(s, T0).locked).toEqual({ by: A, at: T0 });
    // locking again keeps who locked it and when
    expect(run(s, { t: 'lock', by: B, on: true }, room(T0 + 9))).toBe(s);
    expect(code(s, { t: 'lock', by: C, on: false }, out)).toBe('not_in_room');
    // anyone inside opens it
    const open = run(s, { t: 'lock', by: B, on: false });
    expect(open.lock).toBeNull();
    expect(meetView(open, T0).locked).toBeUndefined();
    expect(run(open, { t: 'lock', by: B, on: false })).toBe(open);
    // staff open it from outside
    expect(run(s, { t: 'lock', by: C, on: false }, room(T0, { inRoom: false, staff: true })).lock).toBeNull();
    // the last one out: it opens by itself
    expect(run(s, { t: 'empty' }).lock).toBeNull();
    expect(run(open, { t: 'empty' })).toBe(open);
  });

  it('keeps the lock through a reload of older saved states and erases the name of who locked it', () => {
    expect(meetRestore({ seq: 1 } as never).lock).toBeNull();
    const s = run(meetInitial(), { t: 'lock', by: B, on: true });
    expect(meetRestore(JSON.parse(JSON.stringify(s)) as MeetState).lock).toEqual(s.lock);
    const gone = run(s, { t: 'forget', uid: 'ub' });
    expect(gone.lock?.by).toEqual({ uid: 'ub', name: ERASED_NAME });
    expect(JSON.stringify(gone)).not.toContain('แพรว');
  });
});

describe('settings and the daily time', () => {
  it('lets staff set the daily time, weekdays and speaking time', () => {
    const s0 = meetInitial();
    const cfg = { t: 'config', daily: '09:30', days: [5, 1, 1, 9, 3], turnSecs: 120 } as const;
    expect(code(s0, { ...cfg, days: [...cfg.days] })).toBe('not_allowed');
    const s = run(s0, { ...cfg, days: [...cfg.days] }, room(T0, { staff: true }));
    expect(s.settings).toEqual({ daily: '09:30', days: [1, 3, 5], turnSecs: 120 });
    const staff = room(T0, { staff: true });
    expect(code(s0, { t: 'config', daily: '24:00', days: [], turnSecs: 90 }, staff)).toBe('bad_time');
    expect(code(s0, { t: 'config', daily: '', days: [], turnSecs: 30 }, staff)).toBe('bad_secs');
    expect(validDaily('')).toBe(true);
    expect(validDaily('7:30')).toBe(false);
  });

  it('finds the next daily standup in Bangkok time, skipping days off', () => {
    const settings = { daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 90 };
    // Monday 09:00 → today 09:30
    expect(nextDaily(settings, T0)).toBe(Date.UTC(2026, 10, 23, 2, 30));
    // Monday 09:30:30 → still today (a minute of grace)
    expect(nextDaily(settings, Date.UTC(2026, 10, 23, 2, 30, 30))).toBe(Date.UTC(2026, 10, 23, 2, 30));
    // Friday 10:00 → Monday 09:30
    expect(nextDaily(settings, Date.UTC(2026, 10, 27, 3, 0))).toBe(Date.UTC(2026, 10, 30, 2, 30));
    // Sunday 23:30 Bangkok (Sunday 16:30 UTC) → Monday
    expect(nextDaily(settings, Date.UTC(2026, 10, 22, 16, 30))).toBe(Date.UTC(2026, 10, 23, 2, 30));
    expect(nextDaily({ ...settings, daily: '' }, T0)).toBeNull();
    expect(nextDaily({ ...settings, days: [] }, T0)).toBeNull();
  });

  it('has no daily standup on a holiday of the house', () => {
    const settings = { daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 90 };
    // Monday and Tuesday off → Wednesday; one that is not a standup day changes nothing
    expect(nextDaily(settings, T0, ['2026-11-23', '2026-11-24', '2026-11-29'])).toBe(Date.UTC(2026, 10, 25, 2, 30));
    // half past midnight in Bangkok is the day before in UTC
    expect(nextDaily({ ...settings, daily: '00:30' }, T0, ['2026-11-24'])).toBe(Date.UTC(2026, 10, 24, 17, 30));
    // once a week, and three of them in a row are holidays
    const monday = { ...settings, days: [1] };
    expect(nextDaily(monday, T0, ['2026-11-23', '2026-11-30', '2026-12-07'])).toBe(Date.UTC(2026, 11, 14, 2, 30));
  });
});

describe('erasure and loading', () => {
  it('forgets one person everywhere but keeps the meeting history for the others', () => {
    let s = meetInitial();
    s = run(s, { t: 'update', by: B, yesterday: '', today: '', blockers: 'ติดเรื่องส่วนตัว' });
    s = run(s, { t: 'update', by: C, yesterday: '', today: '', blockers: 'รอรีวิว' });
    s = run(s, { t: 'add', by: B, list: 'agenda', text: 'ของแพรว', who: '' });
    s = run(s, { t: 'hand', by: B, up: true });
    s = run(s, { t: 'start', by: B, present: [A, B, C], shuffle: false, secs: 90 });
    s = run(s, { t: 'end', by: A });
    s = run(s, { t: 'start', by: B, present: [B, C], shuffle: false, secs: 90 });
    s = run(s, { t: 'forget', uid: 'ub' });
    expect(s.updates.map((u) => u.uid)).toEqual(['uc']);
    expect(s.agenda).toEqual([]);
    expect(s.hands).toEqual([]);
    expect(s.standup?.by.name).toBe(ERASED_NAME);
    expect(s.standup?.order.map((t) => t.name)).toEqual([ERASED_NAME, 'บอย']);
    expect(s.history[0]?.turns.map((t) => t.name)).toEqual(['ต้น', ERASED_NAME, 'บอย']);
    expect(s.history[0]?.blockers.map((b) => b.text)).toEqual(['รอรีวิว']);
    expect(JSON.stringify(s)).not.toContain('แพรว');
    expect(run(meetInitial(), { t: 'forget', uid: 'ub' }).standup).toBeNull();
  });

  it('restores saved states from older versions', () => {
    expect(meetRestore(null)).toEqual(meetInitial());
    const r = meetRestore({ seq: 4, settings: { daily: '10:00' } } as never);
    expect(r.seq).toBe(4);
    expect(r.settings).toEqual({ daily: '10:00', days: [1, 2, 3, 4, 5], turnSecs: 90 });
    expect(r.todo).toEqual([]);
  });
});

describe('formatting', () => {
  it('formats days, clocks and durations', () => {
    expect(dayKey(Date.UTC(2026, 10, 22, 17, 0))).toBe('2026-11-23'); // midnight in Bangkok
    expect(thaiDay('2026-01-05')).toBe('5 ม.ค.');
    expect(mmss(65)).toBe('1:05');
    expect(mmss(-3)).toBe('0:00');
    const sum = run(
      run(meetInitial(), { t: 'start', by: A, present: [A], shuffle: false, secs: 90 }),
      { t: 'skip', by: A },
      room(T0 + 600_000),
    ).history[0]!;
    expect(summaryText(sum)).toBe('Daily standup 23 พ.ย. 09:00–09:10 (10 นาที)\n• ต้น: ข้าม\nไม่มีปัญหาที่บันทึกไว้');
    const overnight = {
      ...sum,
      startedAt: Date.parse('2026-11-23T23:57:00+07:00'),
      endedAt: Date.parse('2026-11-24T00:07:00+07:00'),
    };
    expect(summaryText(overnight)).toContain('23 พ.ย. 23:57–24 พ.ย. 00:07');
    expect(daysText([5, 4, 3, 2, 1])).toBe('จ–ศ');
    expect(daysText([0, 1, 2, 3, 4, 5, 6])).toBe('ทุกวัน');
    expect(daysText([1, 3, 5])).toBe('จ พ ศ');
  });

  it("writes meeting minutes with the agenda, action items and today's standup", () => {
    expect(minutesText(meetView(meetInitial(), T0))).toBe('บันทึกประชุม 23 พ.ย.\nยังไม่มีวาระ งาน หรือสแตนด์อัปวันนี้');
    let s = meetInitial();
    s = run(s, { t: 'add', by: A, list: 'agenda', text: 'สรุปสปรินต์', who: '' });
    s = run(s, { t: 'add', by: A, list: 'todo', text: 'ส่งรายงาน', who: 'บอย' });
    s = run(s, { t: 'add', by: A, list: 'todo', text: 'จองห้อง', who: '' });
    s = run(s, { t: 'done', by: A, id: 1, done: true });
    s = run(s, { t: 'start', by: A, present: [A], shuffle: false, secs: 90 });
    s = run(s, { t: 'next', by: A }, room(T0 + 30_000));
    expect(minutesText(meetView(s, T0 + 60_000))).toBe(
      [
        'บันทึกประชุม 23 พ.ย.',
        '',
        'วาระ',
        '☑ สรุปสปรินต์',
        '',
        'สิ่งที่ต้องทำ',
        '☐ ส่งรายงาน — บอย',
        '☐ จองห้อง',
        '',
        'Daily standup 23 พ.ย. 09:00–09:00 (1 นาที)',
        '• ต้น: 0:30',
        'ไม่มีปัญหาที่บันทึกไว้',
      ].join('\n'),
    );
  });
});

it('preserves task ownership across reloads and clears erased assignments without deleting the author’s task', () => {
  const old = run(meetInitial(), { t: 'add', by: A, list: 'todo', text: 'งานเดิม', who: 'ทีม' });
  const updated = run(old, { t: 'add', by: A, list: 'todo', text: 'งานใหม่', who: B.name, assignee: B.uid });
  const restored = meetRestore(JSON.parse(JSON.stringify(updated)));
  expect(restored.todo[1]?.assignee).toBe(B.uid);
  const forgotten = run(restored, { t: 'forget', uid: B.uid });
  expect(forgotten.todo[0]).toEqual(old.todo[0]);
  expect(forgotten.todo[1]).toMatchObject({ who: '', uid: A.uid, text: 'งานใหม่' });
  expect(forgotten.todo[1]).not.toHaveProperty('assignee');
});

describe('action items sent to a task board', () => {
  const ctx: MeetCtx = { now: Date.UTC(2026, 11, 28, 2), rng: seededRng(1), inRoom: false, staff: false };
  const run = (s: MeetState, a: MeetAction) => {
    const r = meetApply(s, a, ctx);
    if (!r.ok) throw new Error(r.code);
    return r.state;
  };
  const add = (s: MeetState, text: string, due?: string) =>
    run(s, { t: 'add', by: A, list: 'todo', text, who: '', ...(due ? { due } : {}) });

  it('keeps the wanted-by date and links each item to its card', () => {
    let s = add(add(meetInitial(), 'ส่งรายงาน', '2027-01-02'), 'นัดลูกค้า');
    const [first, second] = s.todo;
    expect(first!.due).toBe('2027-01-02');
    expect(second!.due).toBeUndefined();
    s = run(s, { t: 'linked', links: [{ id: first!.id, card: 7 }] });
    expect(s.todo.map((i) => i.card)).toEqual([7, undefined]);
    // another card going away changes nothing
    expect(run(s, { t: 'unlinked', cards: [99] })).toBe(s);
    s = run(s, { t: 'unlinked', cards: [7] });
    expect(s.todo[0]).not.toHaveProperty('card');
  });

  it('lets a sent item make room in a full list, like a ticked one', () => {
    let s = meetInitial();
    for (let n = 0; n < MAX_LIST; n++) s = add(s, `งาน ${n}`);
    const sent = s.todo[3]!.id;
    s = run(s, { t: 'linked', links: [{ id: sent, card: 1 }] });
    s = add(s, 'งานใหม่');
    expect(s.todo).toHaveLength(MAX_LIST);
    expect(s.todo.some((i) => i.id === sent)).toBe(false);
  });

  it('gives a card to the assigned member, or the one member the written name matches', () => {
    const members = [A, B, { uid: 'u2', name: 'แพรว' }];
    expect(cardPerson({ who: 'x', assignee: A.uid }, members)).toBe(A.uid);
    expect(cardPerson({ who: 'ต้น', assignee: 'gone' }, members)).toBeNull();
    expect(cardPerson({ who: 'ต้น' }, members)).toBe(A.uid);
    expect(cardPerson({ who: 'แพรว' }, members)).toBeNull();
    expect(cardPerson({ who: '' }, members)).toBeNull();
  });
});

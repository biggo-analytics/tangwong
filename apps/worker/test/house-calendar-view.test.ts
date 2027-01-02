import {
  CAL_ITEMS_MAX,
  CAL_MINE_MAX,
  CAL_ROWS_MAX,
  type CalAction,
  type CalDraft,
  type CalEntry,
  GAME_LABELS,
} from '@tangwong/protocol';
import { beforeEach, expect, it } from 'vitest';
import type { WorkBudget } from '../src/space-rate';
import { at, cal, calHouse, make, open, rows, want } from './calendar-kit';
import { grant, sameDay } from './helpers';
import { ask, inside, later, lv, monday, setup, state, today, told } from './leave-kit';

/* The calendar as the one place for what has a date (ADR 0057): what lives elsewhere in the house, free times and limits. */

// the day turns at midnight in Bangkok here
beforeEach(() => sameDay(7 * 3_600_000), 15_000);

const NO = (no: string) => ({ is: 'no', no });

it('shows what has a date elsewhere in the house, to those who see it there', async () => {
  const s = await calHouse();
  const mon = monday();
  const day = (n: number) => later(mon, n);
  lv(s.co, { op: 'hol', days: [{ day: day(1), name: 'วันหยุดของบ้าน' }], mode: 'skip' });
  s.co.send({ t: 'mt.config', daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 90 });
  await cal(s.co, { op: 'me' });
  const book = { kind: 'book', zone: 'meet', title: 'สัมภาษณ์งาน', start: at(mon, '14:00'), end: at(mon, '15:30') };
  s.cm.send({ t: 'office', action: book });
  const booking = (await s.cm.next('office.view', (m) => m.view.bookings.length === 1)).view.bookings[0]!.id;
  s.ct.send({ t: 'event.add', game: 'dummy', at: at(mon, '20:00'), note: 'รอบตัดเชือก' });
  const { event } = await s.ct.next('event');

  const daily = { k: 'daily', id: 'meet', title: 'สแตนด์อัป', day: mon, t1: 570, mins: 15, zone: 'meet' };
  const booked = {
    ...{ k: 'room', id: String(booking), title: 'สัมภาษณ์งาน', day: mon, t1: 840, mins: 90, zone: 'meet' },
    ...{ uid: s.mod.uid, who: [s.mod.uid] },
  };
  const plan = {
    ...{ k: 'event', id: String(event.id), title: `นัดวง${GAME_LABELS.dummy} · รอบตัดเชือก`, day: mon, t1: 1200 },
    ...{ mins: 60, uid: s.ton.uid, who: [s.ton.uid] },
  };
  expect(await rows(s.ct, mon)).toEqual([daily, booked, { ...plan, my: 'yes', mine: true }]);
  expect(await rows(s.cm, mon)).toEqual([daily, { ...booked, mine: true }, plan]);
  // a plan asks nobody. Whoever says that they come is in it
  s.cm.send({ t: 'event.rsvp', id: event.id, rsvp: 'maybe' });
  await s.cm.next('event', (m) => m.event.rsvp[s.mod.uid] === 'maybe');
  expect((await rows(s.cm, mon)).at(-1)).toMatchObject({ my: 'maybe', mine: true, who: [s.ton.uid, s.mod.uid] });
  // no standup on a holiday, nor at the weekend
  expect(await rows(s.ct, day(1))).toEqual([{ k: 'holiday', id: day(1), title: 'วันหยุดของบ้าน', day: day(1) }]);
  expect(await rows(s.ct, day(5), day(6))).toEqual([]);

  // a board of two people, with a card, something on a checklist, a sprint and a project
  s.co.send({
    ...{ t: 'tk.board.add', name: 'งานเปิดตัว', vis: 'members', members: [s.mod.uid], initialLists: ['ทำ'] },
    ...{ color: '#4a4fe0' },
  });
  const { board } = await s.co.next('tk.board.created');
  s.co.send({ t: 'tk.open', board });
  const list = (await s.co.next('tk.board', (m) => m.board.id === board)).lists[0]!.id;
  s.co.send({ t: 'tk.card.add', list, title: 'ทำหน้าแรก', due: mon, dueTime: '17:00', who: [s.mod.uid] });
  const card = (await s.co.next('tk.card', (m) => m.card.title === 'ทำหน้าแรก')).card.id;
  s.co.send({ t: 'tk.card.open', id: card });
  s.co.send({ t: 'tk.check.add', card, title: 'ย่อย' });
  const check = (await s.co.next('tk.detail', (m) => m.checks.length === 1)).checks[0]!.id;
  s.co.send({ t: 'tk.item.add', check, text: 'เลือกรูป' });
  const item = (await s.co.next('tk.detail', (m) => m.items.length === 1)).items[0]!.id;
  s.co.send({ t: 'tk.item.edit', id: item, who: s.mod.uid, due: day(2) });
  await s.co.next('tk.detail', (m) => m.items[0]?.due === day(2));
  s.co.send({ t: 'tk.project.add', name: 'เว็บใหม่', due: day(4) });
  const project = (await s.co.next('tk.project.created')).id;
  s.co.send({ t: 'tk.sprint.add', board, name: 'สปรินต์ 1', start: mon, end: day(13) });
  const of = async (c: typeof s.co, ...kinds: CalEntry['k'][]) =>
    (await rows(c, mon, day(6))).filter((e) => kinds.includes(e.k));
  const here = { board: 'งานเปิดตัว', color: '#4a4fe0' };
  const due = {
    ...{ k: 'card', id: `${board}.${card}`, title: 'ทำหน้าแรก', day: mon, t1: 1020, mins: 0 },
    ...{ who: [s.mod.uid], ...here },
  };
  // the owner made the project, and nobody else can see it yet
  const target = { k: 'plan', id: String(project), title: 'ครบกำหนดโครงการ เว็บใหม่', day: day(4) };
  expect(await of(s.co, 'card', 'check', 'plan')).toEqual([due, target]);
  const [sprint] = await of(s.co, 'sprint');
  expect(sprint).toEqual({ k: 'sprint', id: sprint!.id, title: 'สปรินต์ 1', day: mon, days: 14, ...here });
  expect(sprint!.id).toMatch(new RegExp(`^${board}\\.\\d+$`));
  const part = { k: 'check', id: `${board}.${card}.${item}`, title: 'เลือกรูป', day: day(2), uid: s.mod.uid, mine: true };
  expect(await of(s.cm, 'card', 'check', 'plan')).toEqual([
    { ...due, mine: true },
    { ...part, ...here },
  ]);
  s.co.send({ t: 'tk.board.edit', board, project });
  s.co.send({ t: 'tk.card.edit', id: card, done: true });
  s.co.send({ t: 'tk.item.edit', id: item, done: true });
  await cal(s.co, { op: 'me' });
  expect(await of(s.cm, 'card', 'check', 'plan')).toEqual([
    { ...due, mine: true, done: true },
    { ...part, ...here, done: true },
    target,
  ]);
  // who is not on the board sees nothing of it
  expect(await of(s.ct, 'card', 'check', 'plan', 'sprint')).toEqual([]);
  s.co.send({ t: 'tk.board.edit', board, vis: 'house' });
  await cal(s.co, { op: 'me' });
  expect((await of(s.ct, 'card', 'check', 'plan', 'sprint')).map((e) => e.k)).toEqual(['sprint', 'card', 'plan']);
});

it('shows who is on leave, and which kind only when the house says so', async () => {
  const s = await setup();
  const type = (name: string) => s.types.find((t) => t.name === name)!.id;
  const day = monday(1);
  await ask(s.cm, type('ลาป่วย'), day, later(day, 1), { reason: 'ไข้หวัดใหญ่' });
  await ask(s.cm, type('ลาป่วย'), later(day, 7), later(day, 7), { part: 'pm' });
  await ask(s.cm, type('ลากิจ'), later(day, 8), later(day, 8), { part: 'hours', t1: '13:00', t2: '15:00' });
  const see = async (c: typeof s.cp) => (await rows(c, day, later(day, 9))).filter((e) => e.k === 'leave');
  const away = { k: 'leave', id: `${s.mod.uid} ${day}`, title: 'มด ลา', day, days: 2, uid: s.mod.uid };
  const half = {
    ...away,
    id: `${s.mod.uid} ${later(day, 7)} pm`,
    title: 'มด ลา ครึ่งบ่าย',
    day: later(day, 7),
    days: undefined,
  };
  // somebody else in the house reads that they are away, and never why. What waits for an answer is no leave yet
  expect(await see(s.cp)).toEqual([away, half]);
  const waits = (await told(s.cb, 'wait')).req;
  lv(s.cb, { op: 'decide', id: waits, ok: true });
  await told(s.cm, 'ok');
  const hours = {
    ...away,
    id: `${s.mod.uid} ${later(day, 8)} 13:00`,
    day: later(day, 8),
    days: undefined,
    t1: 780,
    mins: 120,
  };
  expect(await see(s.cp)).toEqual([away, half, hours]);
  expect((await see(s.cm)).map((e) => [e.title, e.mine])).toEqual([
    ['มด ลาป่วย', true],
    ['มด ลาป่วย ครึ่งบ่าย', true],
    ['มด ลากิจ', true],
  ]);
  // somebody who is away has no time, and the search says why
  const search: CalAction = { op: 'free', uids: [s.mod.uid, s.peer.uid], mins: 60, from: day, to: later(day, 1) };
  const found = await want(s.cp, 'free', search);
  expect(found.busy).toEqual([{ uid: s.mod.uid, day, t1: 0, mins: 2880, leave: true }]);
  expect(found.slots[0]).toEqual({ day, t1: 540, away: [s.mod.uid] });

  // the form for leave says beforehand what the whole house will read
  expect((await state(s.cm)).shown).toBe('away');
  const cfg = { op: 'cfg', open: 540, close: 1080, view: 'month' } as const;
  await want(s.co, 'me', { ...cfg, leave: 'type' });
  expect((await state(s.cm)).shown).toBe('type');
  expect((await see(s.cp)).map((e) => e.title)).toEqual(['มด ลาป่วย', 'มด ลาป่วย ครึ่งบ่าย', 'มด ลากิจ']);
  // a house that keeps leave out of the calendar shows it to those who read it in the leave form
  await want(s.co, 'me', { ...cfg, leave: 'none' });
  expect((await state(s.cm)).shown).toBeUndefined();
  expect(await see(s.cp)).toEqual([]);
  expect((await want(s.cp, 'free', search)).busy).toEqual([{ uid: s.mod.uid, day, t1: 0, mins: 2880 }]);
  expect((await see(s.cb)).map((e) => e.title)).toContain('มด ลา');
  expect(await see(s.cm)).toHaveLength(3);
});

it('finds when people have time, in the hours and on the days of the house', async () => {
  const s = await calHouse();
  const mon = monday();
  const uids = [s.owner.uid, s.mod.uid, s.ton.uid];
  const busy: CalDraft = { kind: 'meet', title: 'สัมภาษณ์', day: mon, t1: 540, mins: 180, guests: [s.mod.uid] };
  const id = await make(s.co, busy);
  await make(s.ct, { kind: 'meet', title: 'หมอฟัน', day: mon, t1: 780, mins: 60, vis: 'guests' });
  // an important date takes nobody's time
  await make(s.co, { kind: 'day', title: 'ปิดงบ', day: mon });
  const free = async (mins: number, more: Partial<Extract<CalAction, { op: 'free' }>> = {}, c = s.co) => {
    const found = await want(c, 'free', { op: 'free', uids, mins, from: mon, to: mon, ...more });
    return { ...found, times: found.slots.map((slot) => [slot.t1, slot.away] as const) };
  };
  const all = await free(60);
  // noon, and the afternoon after two
  expect(all.times).toEqual([
    [720, []],
    [840, []],
    [900, []],
  ]);
  expect(all.days).toEqual([mon]);
  expect(all.busy).toEqual([
    { uid: s.owner.uid, day: mon, t1: 540, mins: 180, title: 'สัมภาษณ์' },
    { uid: s.mod.uid, day: mon, t1: 540, mins: 180, title: 'สัมภาษณ์' },
    { uid: s.ton.uid, day: mon, t1: 780, mins: 60 },
  ]);
  // four hours: one time for all, and one without two of them
  expect((await free(240)).times).toEqual([
    [840, []],
    [540, [s.owner.uid, s.mod.uid]],
  ]);
  // what is being moved is not in its own way
  expect((await free(240, { skip: id })).times[0]).toEqual([540, []]);
  // whoever said no has time then
  await want(s.cm, 'item', { op: 'answer', id, answer: 'no' });
  expect((await free(180, { uids: [s.mod.uid] })).times[0]).toEqual([540, []]);
  // a plan to play, and a booked room with the people in it
  s.cm.send({ t: 'event.add', game: 'dummy', at: at(mon, '09:00'), note: '' });
  await s.cm.next('event');
  expect((await free(60, { uids: [s.mod.uid] })).busy).toEqual([
    { uid: s.mod.uid, day: mon, t1: 540, mins: 60, title: `นัดวง${GAME_LABELS.dummy}` },
  ]);
  const book = { kind: 'book', zone: 'meet', title: 'ซ้อมใหญ่', start: at(mon, '10:00'), end: at(mon, '14:00') };
  s.cm.send({ t: 'office', action: book });
  await s.cm.next('office.view', (m) => m.view.bookings.length === 1);
  // the room itself is taken as well, whoever is asked
  expect((await free(240, { uids: [s.ton.uid], zone: 'meet' })).times).toEqual([[840, []]]);

  // the weekend is left out, unless nothing else was asked for
  const week = await free(60, { from: later(mon, -2), to: mon });
  expect([week.days, week.slots[0]!.day]).toEqual([[mon], mon]);
  const weekend = await free(60, { from: later(mon, -2), to: later(mon, -1) });
  expect([weekend.days, weekend.slots[0]]).toEqual([[], { day: later(mon, -2), t1: 540, away: [] }]);
  // the hours of the house
  await want(s.co, 'me', { op: 'cfg', leave: 'away', open: 600, close: 720, view: 'week' });
  expect((await free(60, { uids: [s.ton.uid], from: later(mon, 1), to: later(mon, 1) })).times).toEqual([
    [600, []],
    [660, []],
  ]);
  // days that are over are not proposed
  const past = await free(60, { uids: [s.ton.uid], from: later(today(), -5), to: later(today(), 5) });
  expect(past.slots.every((slot) => slot.day >= today())).toBe(true);
  for (const wrong of [
    { from: mon, to: later(mon, -1) },
    { from: mon, to: later(mon, 28) },
    { uids: ['somebody-else'] },
  ])
    expect(await cal(s.co, { op: 'free', uids, mins: 60, from: mon, to: mon, ...wrong })).toEqual(NO('bad'));
});

it('has settings of the house and of each person', async () => {
  const s = await calHouse();
  const first = await want(s.cm, 'me', { op: 'me' });
  expect(first).toEqual({
    is: 'me',
    me: { morning: false, manage: false },
    cfg: { leave: 'away', open: 540, close: 1080, view: 'month' },
    days: { week: [1, 2, 3, 4, 5], holidays: [] },
  });
  const cfg = { op: 'cfg', leave: 'type', open: 480, close: 1020, view: 'week' } as const;
  expect(await cal(s.cm, cfg)).toEqual(NO('denied'));
  await grant(s.owner.cookie, s.id, s.mod.uid, ['forms']);
  expect(await cal(s.cm, { ...cfg, close: 520 })).toEqual(NO('bad'));
  // whoever shows the calendar hears of a change once, until they ask again
  await rows(s.ct, today());
  const after = await want(s.cm, 'me', cfg);
  expect(after).toMatchObject({ cfg: { leave: 'type', open: 480, close: 1020, view: 'week' }, me: { manage: true } });
  await s.ct.next('cal.moved');
  await want(s.cm, 'me', cfg);
  await cal(s.ct, { op: 'me' });
  expect(s.ct.msgs.filter((m) => m.t === 'cal.moved')).toEqual([]);
  const { view } = await want(s.ct, 'view', { op: 'view', from: today(), to: later(today(), 6) });
  expect(view).toMatchObject({ cfg: { view: 'week' }, week: [1, 2, 3, 4, 5] });
  expect(view.cut).toBeUndefined();
  await want(s.cm, 'me', cfg);
  await s.ct.next('cal.moved');
  // one open appointment is enough to hear of the next change, before the days are asked for again
  const id = await make(s.cm, { kind: 'meet', title: 'นัด', day: later(today(), 3), t1: 600 });
  await open(s.ct, id);
  await want(s.cm, 'me', cfg);
  await s.ct.next('cal.moved');
  // the holidays of the coming year are there for the form
  lv(s.co, { op: 'hol', days: [{ day: later(today(), 30), name: 'วันหยุดของบ้าน' }], mode: 'skip' });
  await cal(s.co, { op: 'me' });
  const { days } = await want(s.cm, 'me', { op: 'me' });
  expect(days.holidays).toEqual([{ day: later(today(), 30), name: 'วันหยุดของบ้าน' }]);
});

it('keeps to its limits', async () => {
  const s = await calHouse();
  const day = monday();
  const draft: CalDraft = { kind: 'meet', title: 'นัด', day, t1: 540 };
  const from = today();
  for (const [a, b] of [
    [later(from, 1), from],
    [from, later(from, 62)],
  ] as const)
    expect(await cal(s.cm, { op: 'view', from: a, to: b })).toEqual(NO('bad'));
  expect(await cal(s.cm, { op: 'new', ...draft, day: later(from, -367) })).toEqual(NO('far'));
  expect(await cal(s.cm, { op: 'new', ...draft, day: later(from, 5 * 366 + 1) })).toEqual(NO('far'));
  // a time without a length takes an hour, and a whole day has none
  const plain = await make(s.cm, draft);
  expect(await open(s.cm, plain)).toMatchObject({ t1: 540, mins: 60 });
  const whole = await make(s.cm, { kind: 'day', title: 'วันเกิดบ้าน', day, days: 1, mins: 30, remind: 60 });
  const saved = await open(s.cm, whole);
  expect([saved.t1, saved.mins, saved.days, saved.remind]).toEqual([undefined, undefined, undefined, 0]);
  const rule = { unit: 'week', every: 1 } as const;
  const weekly = await make(s.cm, { ...draft, rule });

  /** Many of them at once, by somebody. */
  const fill = (uid: string, n: number, last: string) =>
    inside(s.id, (sql) => {
      sql.exec(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
         INSERT INTO cal_items(uid, name, kind, title, day, last, at, changed) SELECT ?, 'x', 'day', 'วัน ' || i, ?, ?, 0, 0 FROM n`,
        n,
        uid,
        last,
        last,
      );
    });
  await fill(s.mod.uid, CAL_MINE_MAX, day);
  expect(await cal(s.cm, { op: 'new', ...draft })).toEqual(NO('mine'));
  // a change from one time on makes two out of one
  const next = { ...draft, day: later(day, 7), rule };
  const cut = { op: 'edit', id: weekly, scope: 'next', own: next.day } as const;
  expect(await cal(s.cm, { ...cut, ...next })).toEqual(NO('mine'));
  const other = await make(s.ct, draft);
  await fill(s.owner.uid, CAL_ITEMS_MAX, day);
  expect(await cal(s.ct, { op: 'new', ...draft })).toEqual(NO('full'));
  // what is over does not count, and after two years it is gone
  await inside(s.id, (sql) => {
    sql.exec("UPDATE cal_items SET day = ?1, last = ?1 WHERE name = 'x'", later(from, -800));
  });
  await make(s.ct, draft);
  const left = await inside(s.id, (sql) => sql.exec("SELECT 1 FROM cal_items WHERE name = 'x'").toArray());
  expect(left).toEqual([]);
  expect(await open(s.ct, other)).toMatchObject({ title: 'นัด' });

  // nobody rings the bells of the others without end, and the others do not have to wait for them
  await inside(s.id, (_sql, o) => {
    const { bells } = (o as unknown as { calendar(): { bells: WorkBudget } }).calendar();
    bells.charge(s.mod.uid, 9999, Date.now());
  });
  expect(await cal(s.cm, { op: 'edit', id: plain, scope: 'all', ...draft, all: true })).toEqual(NO('busy'));
  expect(await cal(s.cm, { op: 'del', id: plain, scope: 'all' })).toEqual(NO('busy'));
  expect(await open(s.cm, plain)).not.toHaveProperty('all');
  await make(s.ct, draft);

  // a page never holds more than it can show
  await fill(s.owner.uid, CAL_ROWS_MAX + 1, later(day, 3));
  const { view } = await want(s.ct, 'view', { op: 'view', from: day, to: later(day, 6) });
  expect([view.rows.length, view.cut]).toEqual([CAL_ROWS_MAX, true]);

  // whoever asks too much at once has to wait a moment
  await inside(s.id, (_sql, o) => {
    (o as unknown as { lookups: { accept(): boolean } }).lookups = { accept: () => false };
  });
  expect(await cal(s.cm, { op: 'view', from, to: from })).toEqual(NO('busy'));
  expect(await cal(s.cm, { op: 'free', uids: [s.mod.uid], mins: 60, from, to: from })).toEqual(NO('busy'));
  expect(await cal(s.ct, { op: 'new', ...draft, zone: 'meet' })).toEqual(NO('busy'));
  await want(s.cm, 'item', { op: 'open', id: plain });
});

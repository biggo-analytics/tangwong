import { CAL_MOVES_MAX, type CalAction, type CalDraft, type CalRule } from '@tangwong/protocol';
import { beforeEach, expect, it } from 'vitest';
import { shortWhen } from '../src/calendar-words';
import { at, bell, cal, calHouse, make, open, rows, told, want } from './calendar-kit';
import { api, grant, sameDay } from './helpers';
import { inside, later, lv, monday } from './leave-kit';

/* Appointments and important dates (ADR 0057): who hears of them, who may change them, and single times of one that repeats. */

// the day turns at midnight in Bangkok here
beforeEach(() => sameDay(7 * 3_600_000), 15_000);

const GONE = { is: 'no', no: 'gone' };
const DENIED = { is: 'no', no: 'denied' };

it('invites people, takes their answers and asks again when the time changes', async () => {
  const s = await calHouse();
  const day = monday(1);
  const draft: CalDraft = {
    kind: 'meet',
    title: 'คุยแผนงาน',
    day,
    t1: 600,
    mins: 60,
    place: 'ร้านกาแฟ',
    note: 'เอาโน้ตบุ๊กมาด้วย',
    remind: 15,
    // whoever makes it is no guest, nobody is a guest twice, and a stranger is none
    guests: [s.mod.uid, s.mod.uid, s.owner.uid, 'somebody-else'],
  };
  const made = await want(s.co, 'done', { op: 'new', ...draft });
  expect(made.day).toBe(day);
  const { id } = made;
  const when = shortWhen({ title: '', day, t1: 600 });
  const invited = await told(s.cm, 'new');
  expect(invited).toMatchObject({ item: id, read: false, text: `เจ้าของ ชวนคุณ: คุยแผนงาน · ${when}` });
  expect(invited.text).not.toContain('โน้ตบุ๊ก');

  // the guest sees all of it and may answer
  const item = await open(s.cm, id);
  expect(item).toMatchObject({ id, kind: 'meet', uid: s.owner.uid, name: 'เจ้าของ', vis: 'house', remind: 15 });
  expect(item).toMatchObject({
    note: 'เอาโน้ตบุ๊กมาด้วย',
    my: 'ask',
    can: false,
    guests: [{ uid: s.mod.uid, name: 'มด' }],
  });
  expect(item.guests).toHaveLength(1);
  const entry = { k: 'meet', id: String(id), title: 'คุยแผนงาน', day, t1: 600, mins: 60, uid: s.owner.uid };
  const more = { who: [s.owner.uid, s.mod.uid], place: 'ร้านกาแฟ' };
  expect(await rows(s.cm, day)).toEqual([{ ...entry, ...more, mine: true, my: 'ask' }]);
  expect(await rows(s.co, day)).toEqual([{ ...entry, ...more, mine: true }]);
  // the rest of the house sees that it is there, and has no say in it
  expect(await rows(s.ct, day)).toEqual([{ ...entry, ...more }]);
  expect(await cal(s.ct, { op: 'answer', id, answer: 'yes' })).toEqual(GONE);
  expect(await cal(s.cm, { op: 'edit', id, scope: 'all', ...draft, title: 'อย่างอื่น' })).toEqual(DENIED);
  expect(await cal(s.cm, { op: 'del', id, scope: 'all' })).toEqual(DENIED);

  // whoever asked hears an answer once, and the question in the bell is dealt with
  const { item: after } = await want(s.cm, 'item', { op: 'answer', id, answer: 'yes' });
  expect(after).toMatchObject({ my: 'yes', guests: [{ uid: s.mod.uid, answer: 'yes' }] });
  expect((await told(s.co, 'yes')).text).toBe(`มด จะมา คุยแผนงาน · ${when}`);
  expect((await bell(s.cm)).unread).toBe(0);
  await want(s.cm, 'item', { op: 'answer', id, answer: 'yes' });
  const heard = await bell(s.co);
  expect([heard.items.length, heard.unread]).toEqual([1, 1]);
  s.co.send({ t: 'cal', req: 0, action: { op: 'read' } });
  expect((await bell(s.co)).unread).toBe(0);

  // another title is no news. Another time is, and the answer was for the old one
  await want(s.co, 'done', { op: 'edit', id, scope: 'all', ...draft, title: 'คุยแผนปีหน้า' });
  expect((await bell(s.cm)).items).toHaveLength(1);
  expect((await open(s.cm, id)).my).toBe('yes');
  await want(s.co, 'done', { op: 'edit', id, scope: 'all', ...draft, t1: 840 });
  const moved = shortWhen({ title: '', day, t1: 840 });
  expect((await told(s.cm, 'edit')).text).toBe(`เจ้าของ เปลี่ยนนัด คุยแผนงาน เป็น ${moved} ที่ร้านกาแฟ`);
  expect((await open(s.cm, id)).my).toBe('ask');

  // whoever cannot come is out of it
  await want(s.cm, 'item', { op: 'answer', id, answer: 'no' });
  expect((await told(s.co, 'no')).text).toBe(`มด มาไม่ได้: คุยแผนงาน · ${moved}`);
  const [refused] = await rows(s.cm, day);
  expect([refused!.my, refused!.mine, refused!.who]).toEqual(['no', undefined, undefined]);
  // and is not bothered when somebody else takes their place
  await want(s.co, 'done', { op: 'edit', id, scope: 'all', ...draft, t1: 840, guests: [s.ton.uid] });
  await told(s.ct, 'new');
  expect((await bell(s.cm)).items.map((n) => n.kind)).toEqual(['edit', 'new']);
  expect((await open(s.co, id)).guests).toEqual([{ uid: s.ton.uid, name: 'ต้น' }]);

  await want(s.co, 'done', { op: 'del', id, scope: 'all' });
  expect((await told(s.ct, 'gone')).text).toBe(`เจ้าของ ยกเลิกนัด คุยแผนงาน · ${moved}`);
  expect((await bell(s.ct)).items.map((n) => [n.kind, n.read])).toEqual([
    ['gone', false],
    ['new', true],
  ]);
  expect(await cal(s.ct, { op: 'open', id })).toEqual(GONE);
  expect(await cal(s.co, { op: 'del', id, scope: 'all' })).toEqual(GONE);
  expect(await rows(s.ct, day)).toEqual([]);
});

it('lets whoever looks after the board of the house change what others made', async () => {
  const s = await calHouse();
  const day = monday();
  const draft: CalDraft = { kind: 'day', title: 'ส่งงบประจำปี', day };
  // an important date asks nobody and takes no room
  const id = await make(s.ct, { ...draft, guests: [s.mod.uid], zone: 'meet', all: true });
  expect(await open(s.cm, id)).toMatchObject({ kind: 'day', can: false, guests: [] });
  expect(await rows(s.cm, day)).toEqual([{ k: 'day', id: String(id), title: 'ส่งงบประจำปี', day, uid: s.ton.uid }]);
  expect(await cal(s.cm, { op: 'edit', id, scope: 'all', ...draft })).toEqual(DENIED);

  await grant(s.owner.cookie, s.id, s.mod.uid, ['board']);
  expect((await open(s.cm, id)).can).toBe(true);
  await want(s.cm, 'done', { op: 'edit', id, scope: 'all', ...draft, day: later(day, 1), days: 2 });
  // it stays theirs, and they hear of it
  const days = shortWhen({ title: '', day: later(day, 1), days: 2 });
  expect((await told(s.ct, 'edit')).text).toBe(`มด เปลี่ยนนัด ส่งงบประจำปี เป็น ${days}`);
  expect(await open(s.ct, id)).toMatchObject({ uid: s.ton.uid, name: 'ต้น', day: later(day, 1), days: 2, can: true });
  // it is there on both of its days
  for (const n of [1, 2]) expect(await rows(s.co, later(day, n))).toHaveLength(1);
  expect(await rows(s.co, later(day, 3))).toEqual([]);
  await want(s.cm, 'done', { op: 'del', id, scope: 'all' });
  // nobody was to come, so nobody is told that it is called off
  expect((await bell(s.ct)).items.map((n) => n.kind)).toEqual(['edit']);
});

it('keeps a closed appointment to its people, and one room for one thing at a time', async () => {
  const s = await calHouse();
  const day = monday(2);
  const closed: CalDraft = { kind: 'meet', title: 'คุยเรื่องเงินเดือน', day, t1: 600, mins: 60, zone: 'meet' };
  const id = await make(s.co, { ...closed, vis: 'guests', guests: [s.mod.uid] });
  expect((await rows(s.cm, day))[0]).toMatchObject({ title: 'คุยเรื่องเงินเดือน', closed: true, zone: 'meet' });
  // everybody else only sees that the room is taken
  const hidden = {
    k: 'room',
    id: `x${id}`,
    own: day,
    title: 'มีคนใช้ห้อง',
    busy: true,
    day,
    t1: 600,
    mins: 60,
    zone: 'meet',
  };
  expect(await rows(s.ct, day)).toEqual([hidden]);
  expect(await cal(s.ct, { op: 'open', id })).toEqual(GONE);
  expect(await cal(s.ct, { op: 'edit', id, scope: 'all', ...closed })).toEqual(GONE);
  expect(await cal(s.ct, { op: 'del', id, scope: 'all' })).toEqual(GONE);
  const search: Extract<CalAction, { op: 'free' }> = { op: 'free', uids: [s.mod.uid], mins: 60, from: day, to: day };
  const times = await want(s.ct, 'free', search);
  expect(times.busy).toEqual([{ uid: s.mod.uid, day, t1: 600, mins: 60 }]);
  expect((await want(s.co, 'free', search)).busy).toEqual([{ ...times.busy[0], title: 'คุยเรื่องเงินเดือน' }]);
  // Only one long slot fits. The two people away appear in request order, without disclosing their appointment.
  const group = await want(s.ct, 'free', {
    ...search,
    uids: [s.mod.uid, s.ton.uid, s.owner.uid, s.mod.uid],
    mins: 540,
  });
  expect(group.slots).toEqual([{ day, t1: 540, away: [s.mod.uid, s.owner.uid] }]);
  expect(group.busy.map((b) => b.title)).toEqual([undefined, undefined]);

  // half past ten is taken. By what, only those may know who see it
  const other: CalDraft = { kind: 'meet', title: 'ซ้อมนำเสนอ', day, t1: 630, mins: 30, zone: 'meet' };
  expect(await cal(s.ct, { op: 'new', ...other })).toEqual({ is: 'no', no: 'room', day });
  expect(await cal(s.cm, { op: 'new', ...other })).toEqual({ is: 'no', no: 'room', day, what: 'คุยเรื่องเงินเดือน' });
  expect(await cal(s.cm, { op: 'new', ...other, zone: 'rm99' })).toEqual({ is: 'no', no: 'bad' });
  const next = await make(s.ct, { ...other, t1: 660 });
  // an appointment is not in its own way
  await want(s.ct, 'done', { op: 'edit', id: next, scope: 'all', ...other, t1: 675 });
  expect(await cal(s.ct, { op: 'edit', id: next, scope: 'all', ...other })).toEqual({ is: 'no', no: 'room', day });
  // every week from the day a week before: the second time clashes
  const often: CalDraft = { ...other, day: later(day, -7), rule: { unit: 'week', every: 1 } };
  expect(await cal(s.ct, { op: 'new', ...often })).toEqual({ is: 'no', no: 'room', day });

  // a room booked in the meeting tools and one taken in the calendar keep out of each other's way
  const book = (start: string, end: string) =>
    s.ct.send({
      t: 'office',
      action: { kind: 'book', zone: 'meet', title: 'สัมภาษณ์งาน', start: at(day, start), end: at(day, end) },
    });
  book('10:30', '11:00');
  expect((await s.ct.next('activity.error')).message).toBe('มีนัดในปฏิทินใช้ห้องนี้อยู่ เลือกเวลาอื่น');
  book('14:00', '15:00');
  await s.ct.next('office.view', (m) => m.view.bookings.length === 1);
  const clash = { is: 'no', no: 'room', day, what: 'สัมภาษณ์งาน' };
  expect(await cal(s.co, { op: 'new', ...other, t1: 870 })).toEqual(clash);
  // a room that somebody searches with is a room that has to be free
  const room = await want(s.co, 'free', { ...search, uids: [s.owner.uid], mins: 240, zone: 'meet' });
  expect(room.slots).toEqual([]);
});

const weekly: CalRule = { unit: 'week', every: 1, count: 6 };

it('changes one time of what repeats, or the rest of them, and leaves the others alone', async () => {
  const s = await calHouse();
  const first = monday();
  const draft: CalDraft = { kind: 'meet', title: 'ประชุมทีม', day: first, t1: 540, mins: 45, all: true, rule: weekly };
  const id = await make(s.co, draft);
  expect((await told(s.ct, 'new')).text).toContain('เจ้าของ ชวนคุณ: ประชุมทีม');
  /** What is there in seven weeks, as days after the first Monday. */
  const plan = async (c = s.cm) =>
    (await rows(c, first, later(first, 49))).map((e) => [
      Math.round((Date.parse(e.day) - Date.parse(first)) / 86_400_000),
      e.t1,
      Number(e.id),
    ]);
  const week = (n: number) => later(first, 7 * n);
  expect(await plan()).toEqual([0, 7, 14, 21, 28, 35].map((n) => [n, 540, id]));
  const [one] = await rows(s.cm, first);
  expect(one).toEqual({
    ...{ k: 'meet', id: String(id), title: 'ประชุมทีม', day: first, own: first, t1: 540, mins: 45 },
    ...{ uid: s.owner.uid, all: true, mine: true, my: 'ask' },
  });

  // the second on a Tuesday after lunch, and the third not at all
  const { rule: _rule, ...single } = draft;
  const change = { op: 'edit', id, scope: 'one', ...single } as const;
  await want(s.co, 'done', { ...change, own: week(1), day: later(week(1), 1), t1: 780, title: 'ประชุมทีม (ย้าย)' });
  expect(await told(s.cm, 'edit')).toMatchObject({ item: id, own: week(1) });
  await want(s.co, 'done', { op: 'del', id, scope: 'one', own: week(2) });
  expect((await told(s.cm, 'gone')).text).toBe(
    `เจ้าของ ยกเลิกนัด ประชุมทีม · ${shortWhen({ title: '', day: week(2), t1: 540 })}`,
  );
  expect(await plan()).toEqual([
    [0, 540, id],
    [8, 780, id],
    [21, 540, id],
    [28, 540, id],
    [35, 540, id],
  ]);
  const second = await open(s.cm, id, week(1));
  expect(second).toMatchObject({ title: 'ประชุมทีม', day: first, rule: weekly });
  expect(second.one).toEqual({
    ...{ own: week(1), title: 'ประชุมทีม (ย้าย)', day: later(week(1), 1), t1: 780, mins: 45, moved: true },
  });
  // a time that is not there, or no more
  for (const own of [week(2), later(first, 3)]) {
    expect(await cal(s.cm, { op: 'open', id, own })).toEqual(GONE);
    expect(await cal(s.co, { ...change, own })).toEqual(GONE);
    expect(await cal(s.co, { op: 'del', id, scope: 'next', own })).toEqual(GONE);
    expect(await cal(s.cm, { op: 'answer', id, answer: 'yes', own })).toEqual(GONE);
  }
  expect(await cal(s.co, change)).toEqual(GONE);

  // an answer for one time, and one for all of it, which takes its place
  const my = async () => (await rows(s.cm, first, week(5))).map((e) => e.my);
  await want(s.cm, 'item', { op: 'answer', id, answer: 'no', own: week(3) });
  expect(await my()).toEqual(['ask', 'ask', 'no', 'ask', 'ask']);
  await want(s.cm, 'item', { op: 'answer', id, answer: 'yes' });
  expect(await my()).toEqual(['yes', 'yes', 'yes', 'yes', 'yes']);
  // whoever asks the whole house reads that in the list, not in the bell
  expect((await bell(s.co)).items).toEqual([]);
  expect((await open(s.co, id)).guests).toEqual([{ uid: s.mod.uid, name: 'มด', answer: 'yes' }]);

  // from the fourth on at ten: an item of its own with the times that were left
  const rest = await want(s.co, 'done', {
    op: 'edit',
    id,
    scope: 'next',
    own: week(3),
    ...draft,
    day: week(3),
    t1: 600,
  });
  expect(rest).toMatchObject({ day: week(3) });
  expect(rest.id).not.toBe(id);
  expect(await plan()).toEqual([
    [0, 540, id],
    [8, 780, id],
    [21, 600, rest.id],
    [28, 600, rest.id],
    [35, 600, rest.id],
  ]);
  const old = (await open(s.co, id)).rule;
  expect(old).toEqual({ unit: 'week', every: 1, until: later(week(3), -1) });
  // the last two are dropped
  await want(s.co, 'done', { op: 'del', id: rest.id, scope: 'next', own: week(4) });
  expect((await plan()).map(([day]) => day)).toEqual([0, 8, 21]);
  // "from this one on" of the first is all of it
  await want(s.co, 'done', { op: 'del', id: rest.id, scope: 'next', own: week(3) });
  expect(await cal(s.co, { op: 'open', id: rest.id })).toEqual(GONE);

  // the whole of it starts a day later: what was done to single times goes
  await want(s.co, 'done', { ...change, scope: 'all', day: later(first, 1), rule: old });
  expect(await plan()).toEqual([1, 8, 15].map((n) => [n, 540, id]));
  // only the length is another: they stay
  await want(s.co, 'done', { op: 'del', id, scope: 'one', own: later(first, 8) });
  await want(s.co, 'done', { ...change, scope: 'all', day: later(first, 1), rule: old, mins: 90 });
  expect((await plan()).map(([day]) => day)).toEqual([1, 15]);
  // it does not repeat any more
  await want(s.co, 'done', { ...change, scope: 'all', day: later(first, 1) });
  expect((await plan()).map(([day]) => day)).toEqual([1]);
});

it('keeps out of the way of holidays, and follows them when they change', async () => {
  const s = await calHouse();
  const first = monday();
  const holiday = (day: string) => lv(s.co, { op: 'hol', days: [{ day, name: 'วันหยุดของบ้าน' }], mode: 'skip' });
  const days = async (id: number) =>
    (await rows(s.ct, first, later(first, 24)))
      .filter((e) => e.id === String(id))
      .map((e) => [e.own, e.day].map((day) => Math.round((Date.parse(day!) - Date.parse(first)) / 86_400_000)));
  const until = later(first, 14);
  const every = (off: CalRule['off'], more: Partial<CalDraft> = {}) =>
    make(s.co, { kind: 'day', title: off!, day: first, rule: { unit: 'week', every: 1, until, off }, ...more });
  const [keep, skip, before, after] = [
    await every('keep'),
    await every('skip'),
    await every('before'),
    await every('after'),
  ];
  const plain = [
    [0, 0],
    [7, 7],
    [14, 14],
  ];
  for (const id of [keep, skip, before, after]) expect(await days(id)).toEqual(plain);

  // whoever looks at the calendar hears that it changed: the second Monday is a holiday now
  holiday(later(first, 7));
  await s.ct.next('cal.moved');
  expect(await days(keep)).toEqual(plain);
  expect(await days(skip)).toEqual([plain[0], plain[2]]);
  expect(await days(before)).toEqual([plain[0], [7, 4], plain[2]]);
  expect(await days(after)).toEqual([plain[0], [7, 8], plain[2]]);
  // the last one moves past the end of the rule, and is still found there
  holiday(later(first, 14));
  await s.ct.next('cal.moved');
  expect((await rows(s.ct, later(first, 15))).map((e) => e.title)).toEqual(['after']);
  // the day it is shown on is not the day that names it
  expect((await open(s.ct, after, later(first, 14))).one).toMatchObject({
    day: later(first, 15),
    own: later(first, 14),
  });
  expect(await cal(s.ct, { op: 'open', id: after, own: later(first, 15) })).toEqual(GONE);

  // the first day is where the rule really begins, and a rule without any day is refused
  const tuesdays: CalDraft = { kind: 'meet', title: 'ทุกวันอังคาร', day: first, t1: 540 };
  const rule: CalRule = { unit: 'week', every: 1, days: [2] };
  expect((await want(s.co, 'done', { op: 'new', ...tuesdays, rule })).day).toBe(later(first, 1));
  const never = await cal(s.co, { op: 'new', ...tuesdays, rule: { ...rule, until: first } });
  expect(never).toEqual({ is: 'no', no: 'never' });
});

it('opens the time that comes next, and takes no more single changes than it can hold', async () => {
  const s = await calHouse();
  const first = monday();
  const rule: CalRule = { unit: 'day', every: 1 };
  const draft: CalDraft = { kind: 'meet', title: 'ออกกำลังกาย', day: first, t1: 1380, mins: 120, vis: 'guests' };
  const id = await make(s.cm, { ...draft, rule });
  expect((await open(s.cm, id)).one).toMatchObject({ own: first, day: first });
  // it goes on past midnight, so it touches the day after it
  expect((await rows(s.cm, later(first, 1))).map((e) => e.own)).toEqual([first, later(first, 1)]);
  await inside(s.id, (sql) => {
    sql.exec(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO cal_moves(item, own, gone) SELECT ?, '2020-01-01' || i, 1 FROM n`,
      CAL_MOVES_MAX,
      id,
    );
  });
  const own = later(first, 5);
  expect(await cal(s.cm, { op: 'del', id, scope: 'one', own })).toEqual({ is: 'no', no: 'moves' });
  expect(await cal(s.cm, { op: 'edit', id, scope: 'one', own, ...draft })).toEqual({ is: 'no', no: 'moves' });
  // "all of it" is still possible
  await want(s.cm, 'done', { op: 'del', id, scope: 'all' });
  expect(await inside(s.id, (sql) => sql.exec('SELECT * FROM cal_moves').toArray())).toEqual([]);
});

it('gives an appointment as a file to whoever sees it', async () => {
  const s = await calHouse();
  const day = monday();
  const draft: CalDraft = { kind: 'meet', title: 'กินข้าว; กับ, ทีม', day, t1: 720, mins: 60, note: 'ร้านเดิม' };
  const id = await make(s.co, { ...draft, vis: 'guests', guests: [s.mod.uid], zone: 'meet' });
  const get = (cookie: string, item: number | string, query = '') =>
    api(`/api/houses/${s.id}/cal/${item}${query}`, { cookie });
  const res = await get(s.mod.cookie, id);
  expect([res.status, res.headers.get('Content-Type')]).toEqual([200, 'text/calendar; charset=utf-8']);
  expect(res.headers.get('Content-Disposition')).toBe(`attachment; filename="tangwong-${id}.ics"`);
  const text = await res.text();
  expect(text).toContain('SUMMARY:กินข้าว\\; กับ\\, ทีม\r\n');
  expect(text).toContain(`DTSTART:${day.replaceAll('-', '')}T050000Z\r\n`);
  expect(text).toContain('LOCATION:ห้องประชุม\r\n');
  for (const [cookie, item, query] of [
    [s.ton.cookie, id, ''],
    [s.mod.cookie, id + 1, ''],
    [s.mod.cookie, 'one', ''],
    [s.mod.cookie, id, '?own=soon'],
  ] as const)
    expect((await get(cookie, item, query)).status).toBe(404);

  // each time of one that repeats is an entry of its own; one of them alone can be asked for
  const often = await make(s.co, { kind: 'day', title: 'วันเงินเดือนออก', day, days: 2, rule: { ...weekly, count: 3 } });
  const all = await (await get(s.ton.cookie, often)).text();
  expect(all.match(/BEGIN:VEVENT/g)).toHaveLength(3);
  expect(all).toContain('TRANSP:TRANSPARENT');
  const single = await (await get(s.ton.cookie, often, `?own=${later(day, 7)}`)).text();
  expect(single.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(single).toContain(`DTSTART;VALUE=DATE:${later(day, 7).replaceAll('-', '')}\r\n`);
  expect((await get(s.ton.cookie, often, `?own=${later(day, 1)}`)).status).toBe(404);
});

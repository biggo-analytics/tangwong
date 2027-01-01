import type { CalAlso, CalEntry } from '@tangwong/protocol';
import { CAL_ALSO } from '@tangwong/protocol/calendar';
import type { ExtraAction, TeamAction, TeamFeature } from '@tangwong/protocol/team';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { at, type CalHouse, calHouse, daysOff, file, rows, want } from './calendar-kit';
import { sameDay, waitFor } from './helpers';
import { inside, later, monday, type Peer, today } from './leave-kit';

/* What the team rooms have with a date, in the calendar of the house (ADR 0058): Trello, appointments, tasks and leave. */

// the day turns at midnight in Bangkok here
beforeEach(() => sameDay(7 * 3_600_000), 15_000);
afterEach(() => vi.restoreAllMocks());

const ZONE = 'meet';
const BOARD = 'a'.repeat(24);
const LIST = 'b'.repeat(24);
const MOT = 'e'.repeat(24);
const MINUTE = 60_000;
const iso = (time: number) => new Date(time).toISOString();
/** A card as Trello sends it. */
const card = (n: number, name: string, due: number | null, more: object = {}) => ({
  ...{ id: String(n).repeat(24), shortLink: `card000${n}`, idBoard: BOARD, idList: LIST, name },
  ...{ due: due === null ? null : iso(due), dueComplete: false, idMembers: [], ...more },
});

/** A house whose meeting room has a team: the owner looks after it, the second person is in it and the third is not. */
async function teamHouse(enabled: TeamFeature[], cards: object[] = []) {
  const s = await calHouse();
  const trello = { cards, status: 200, reads: 0 };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const { host, pathname } = new URL(String(input));
    if (host + pathname !== `api.trello.com/1/boards/${BOARD}`) throw new Error(`unexpected request to ${host}`);
    trello.reads++;
    const board = {
      ...{ id: BOARD, shortLink: 'board001', name: 'งานลูกค้า', closed: false, checklists: [] },
      lists: [{ id: LIST, idBoard: BOARD, name: 'กำลังทำ' }],
      members: [{ id: MOT, username: 'MotDang' }],
      cards: trello.cards,
    };
    return Response.json(board, { status: trello.status });
  });
  await inside(s.id, (_sql, o) => {
    const self = o as unknown as { env: Env };
    const route = { house: s.id, zone: ZONE, trello: { board: BOARD, key: 'testtest', token: 'testtest' } };
    self.env = { ...self.env, TEAM_INTEGRATIONS: JSON.stringify([route]) };
  });
  let revision = 0;
  const team = (uid: string, action: TeamAction) =>
    inside(s.id, async (_sql, o) => {
      const reply = await o.team(uid, ZONE, { revision, action });
      if (!('view' in reply)) throw new Error(JSON.stringify(reply));
      revision = reply.view.revision;
      return reply.view;
    });
  const extra = async (uid: string, action: ExtraAction) =>
    (await team(uid, { kind: 'extra', action })).extras.entries[0]!.id;
  await team(s.owner.uid, { kind: 'configure', name: 'ทีมเว็บ', enabled });
  await team(s.owner.uid, { kind: 'access', uid: s.mod.uid, role: 'member' });
  return { ...s, trello, team, extra };
}
/** What a person sees in the week from a Monday on. */
const week = (c: Peer, mon: string, also: CalAlso[] = [...CAL_ALSO]) => rows(c, mon, later(mon, 6), also);
/** So much time passes for what the house remembers of the boards. */
const pass = (s: CalHouse, ms: number) =>
  inside(s.id, (sql) => {
    sql.exec('UPDATE team_sources SET expiry = expiry - ?', ms);
    sql.exec('UPDATE team_receipts SET at = at - ?', ms);
  });

it('shows the cards of a Trello board on the day they are due, and keeps them fresh by itself', async () => {
  const mon = monday();
  const s = await teamHouse(
    ['trello'],
    [
      card(1, 'ส่งแบบร่าง', at(mon, '17:00'), { idMembers: [MOT] }),
      // half past midnight in Bangkok is still the day before in UTC
      card(2, 'ตรวจงาน', at(later(mon, 1), '00:30')),
      card(3, 'ไม่มีกำหนด', null),
      card(4, 'ส่งไปแล้ว', at(later(mon, 2), '09:00'), { dueComplete: true }),
      card(5, 'เดือนหน้า', at(later(mon, 40), '09:00')),
    ],
  );
  // names on Trello are the same in small letters
  await s.team(s.mod.uid, { kind: 'identity', trello: 'motdang', github: '' });
  // the first look has the house read the board, and the page hears when it is there
  expect(await week(s.cm, mon)).toEqual([]);
  await s.cm.next('cal.moved');
  const one = (n: number, title: string, day: string, t1: number, more: Partial<CalEntry> = {}) => ({
    ...{ k: 'trello', id: `${ZONE}.${String(n).repeat(24)}`, title, day, t1, mins: 0, ...more },
    ...{ board: 'งานลูกค้า', list: 'กำลังทำ', url: `https://trello.com/c/card000${n}`, team: ZONE },
  });
  const shown = [
    one(1, 'ส่งแบบร่าง', mon, 1020, { who: [s.mod.uid], mine: true }),
    one(2, 'ตรวจงาน', later(mon, 1), 30),
    one(4, 'ส่งไปแล้ว', later(mon, 2), 540, { done: true }),
  ];
  expect(await week(s.cm, mon)).toEqual(shown);
  // the owner of the house may open every room. Whoever is not in the team sees nothing, and neither does an old page
  const { mine: _mine, ...plain } = shown[0]!;
  expect(await week(s.co, mon)).toEqual([plain, ...shown.slice(1)]);
  expect(await week(s.ct, mon)).toEqual([]);
  expect(await week(s.cm, mon, ['team', 'job', 'ask'])).toEqual([]);
  expect(await rows(s.cm, mon, later(mon, 6))).toEqual([]);
  expect(s.trello.reads).toBe(1);

  // five minutes later it is asked again, and a change on Trello moves the card here
  s.trello.cards = [card(1, 'ส่งแบบจริง', at(later(mon, 3), '12:00'), { idMembers: [MOT] })];
  await pass(s, 6 * MINUTE);
  expect(await week(s.cm, mon)).toEqual(shown);
  await s.cm.next('cal.moved');
  const moved = one(1, 'ส่งแบบจริง', later(mon, 3), 720, { who: [s.mod.uid], mine: true });
  expect(await week(s.cm, mon)).toEqual([moved]);
  expect(s.trello.reads).toBe(2);

  // Trello does not answer: what was read before stays, and the house leaves it alone for a while
  s.trello.status = 500;
  await pass(s, 6 * MINUTE);
  await week(s.cm, mon);
  await waitFor(() => s.trello.reads === 3);
  await s.cm.next('cal.moved');
  expect(await week(s.cm, mon)).toEqual([moved]);
  await pass(s, 2 * MINUTE);
  expect(await week(s.cm, mon)).toEqual([moved]);
  expect(s.trello.reads).toBe(3);

  // the file for other programs has what is mine, with the way to Trello, and reads an old board first
  s.trello.status = 200;
  s.trello.cards = [card(1, 'ส่งแบบจริง', at(mon, '12:00'), { idMembers: [MOT] }), card(2, 'ตรวจงาน', at(mon, '13:00'))];
  await pass(s, 90 * MINUTE);
  const { feed } = (await want(s.cm, 'me', { op: 'me', feed: 'new' })).me;
  const text = (await (await file(feed!)).text()).replaceAll('\r\n ', '');
  for (const line of [
    'SUMMARY:ส่งแบบจริง',
    `DTSTART:${mon.replaceAll('-', '')}T050000Z`,
    'URL:https://trello.com/c/card0001',
    'DESCRIPTION:บอร์ด งานลูกค้า · กำลังทำ',
    'TRANSP:TRANSPARENT',
  ])
    expect(text).toContain(`${line}\r\n`);
  expect(text).not.toContain('ตรวจงาน');
  expect(s.trello.reads).toBe(4);

  // a room that stops using Trello takes its cards out of the calendar
  await s.team(s.owner.uid, { kind: 'configure', name: 'ทีมเว็บ', enabled: ['work'] });
  expect(await week(s.cm, mon)).toEqual([]);
});

it('shows the appointments, what is to be published, the tasks and the leave of a room to its people', async () => {
  const mon = monday();
  const s = await teamHouse(['work', 'calendar', 'content', 'leave']);
  const { uid } = s.mod;
  const span = (day: string, from: string, to: string, last = day) => ({ start: at(day, from), end: at(last, to) });
  const link = 'https://meet.example.test/a';
  const talk = await s.extra(uid, {
    kind: 'create',
    draft: { feature: 'calendar', title: 'คุยกับลูกค้า', link, ...span(mon, '10:00', '11:30') },
  });
  const post = await s.extra(uid, {
    kind: 'create',
    draft: { feature: 'content', title: 'โพสต์เปิดตัว', page: 'เพจหลัก', ...span(later(mon, 1), '09:00', '10:00') },
  });
  const trip = await s.extra(uid, {
    kind: 'create',
    draft: { feature: 'leave', ...span(later(mon, 2), '13:00', '17:00', later(mon, 3)) },
  });
  const due = later(mon, 4);
  const made = await s.team(uid, { kind: 'create', title: 'เขียนสรุป', owner: uid, due });
  const own = { uid, team: ZONE, mine: true };
  const shown = [
    { k: 'team', id: `${ZONE}.${talk}`, title: 'คุยกับลูกค้า', day: mon, t1: 600, mins: 90, url: link, ...own },
    {
      ...{ k: 'team', id: `${ZONE}.${post}`, title: 'โพสต์เปิดตัว', day: later(mon, 1), t1: 540, mins: 60 },
      ...{ list: 'เพจหลัก', ...own },
    },
    { k: 'job', id: `${ZONE}.${made.tasks[0]!.id}`, title: 'เขียนสรุป', day: due, who: [uid], team: ZONE, mine: true },
  ];
  const away = { k: 'leave', id: `${ZONE}.${trip}`, title: 'มด ขอลา', day: later(mon, 2), days: 2, uid, team: ZONE };
  const sorted = (leave: object) => [shown[0], shown[1], leave, shown[2]];
  expect(await week(s.cm, mon)).toEqual(sorted({ ...away, wait: true, mine: true }));
  // whoever looks after the room has to answer, and is not in what the others do
  const theirs = await week(s.co, mon);
  expect(theirs.map((e) => [e.title, e.mine, e.wait])).toEqual([
    ['คุยกับลูกค้า', undefined, undefined],
    ['โพสต์เปิดตัว', undefined, undefined],
    ['มด ขอลา', undefined, true],
    ['เขียนสรุป', undefined, undefined],
  ]);
  expect(await week(s.ct, mon)).toEqual([]);
  // an old page knows none of it, and leave that waits is none yet
  expect(await rows(s.cm, mon, later(mon, 6))).toEqual([]);

  await s.team(s.owner.uid, { kind: 'extra', action: { kind: 'decide', id: trip, approved: true } });
  expect(await week(s.cm, mon)).toEqual(sorted({ ...away, title: 'มด ลา', mine: true }));
  expect(await rows(s.co, mon, later(mon, 6))).toEqual([{ ...away, title: 'มด ลา' }]);
  expect(await week(s.ct, mon)).toEqual([]);
  const closed = { status: 'done', result: 'ส่งแล้ว', remaining: '', blocker: '' } as const;
  await s.team(uid, { kind: 'report', id: made.tasks[0]!.id, ...closed });
  expect((await week(s.cm, mon)).at(-1)).toEqual({ ...shown[2], done: true });

  // the search for a time knows all of it, and says no more than the one who asks may know
  const free = async (c: Peer, day: string) =>
    (await want(c, 'free', { op: 'free', uids: [uid], mins: 60, from: day, to: day })).busy;
  const meeting = { uid, day: mon, t1: 600, mins: 90 };
  expect(await free(s.co, mon)).toEqual([{ ...meeting, title: 'คุยกับลูกค้า' }]);
  expect(await free(s.ct, mon)).toEqual([meeting]);
  const afternoon = { uid, day: later(mon, 2), t1: 780, mins: 660 };
  expect(await free(s.co, later(mon, 2))).toEqual([{ ...afternoon, leave: true }]);
  expect(await free(s.ct, later(mon, 2))).toEqual([afternoon]);

  // a house that keeps leave out of the calendar shows it to them and to whoever looks after the room
  await want(s.co, 'me', { op: 'cfg', leave: 'none', open: 540, close: 1080, view: 'month' });
  const leave = async (c: Peer) => (await week(c, mon)).filter((e) => e.k === 'leave').length;
  expect([await leave(s.cm), await leave(s.co)]).toEqual([1, 1]);
  await s.team(s.owner.uid, { kind: 'access', uid: s.ton.uid, role: 'member' });
  expect(await leave(s.ct)).toBe(0);
});

it('says at the rooms who of the team is on leave today', async () => {
  const s = await teamHouse(['leave']);
  const day = today();
  // a house that works every day, so that today is a day of work
  await inside(s.id, (sql) => {
    sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('lv:week', '0123456')");
  });
  const draft = { feature: 'leave', start: at(day, '10:00'), end: at(day, '12:00') } as const;
  const id = await s.extra(s.mod.uid, { kind: 'create', draft });
  expect(await daysOff(s.co)).toEqual([]);
  await s.team(s.owner.uid, { kind: 'extra', action: { kind: 'decide', id, approved: true } });
  const away = [{ day, away: [{ uid: s.mod.uid, at: [[600, 720]] }] }];
  expect((await s.co.next('cal.off', (m) => !!m.days[0]?.away)).days).toEqual(away);
  expect(await daysOff(s.cm)).toEqual(away);
  // leave that was asked for in a room is known in that room
  expect(await daysOff(s.ct)).toEqual([]);
  await s.team(s.owner.uid, { kind: 'access', uid: s.ton.uid, role: 'member' });
  expect(await daysOff(s.ct)).toEqual(away);
  await s.team(s.mod.uid, { kind: 'extra', action: { kind: 'remove', id } });
  expect(await daysOff(s.ct)).toEqual([]);
});

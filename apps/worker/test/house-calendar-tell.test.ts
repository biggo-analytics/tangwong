import { env } from 'cloudflare:test';
import type { CalDraft } from '@tangwong/protocol';
import { calWhen } from '@tangwong/protocol/calendar-words';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { shortWhen } from '../src/calendar-words';
import { alarm, at, bell, cal, calHouse, file, make, open, told, want } from './calendar-kit';
import { api, ORIGIN, sameDay, waitFor } from './helpers';
import { ask, inside, later, lv, monday, rules, setup, today } from './leave-kit';
import { address, mailAbout, mails } from './mail-kit';
import { fakePushService, readPush, subscriberKeys } from './push-helpers';

/* What the calendar says by itself (ADR 0057): reminders, the list of the day, mail, and the file for other programs. */

// the day turns at midnight in Bangkok here
beforeEach(() => sameDay(7 * 3_600_000), 15_000);
afterEach(() => vi.restoreAllMocks());

const MINUTE = 60_000;
const DAY = 86_400_000;
const thai = (time: number) => new Date(time + 7 * 60 * MINUTE).toISOString();
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

/** This person's browser takes pushes. Gives what it got so far, opened. */
async function devices(house: string, cookie: string) {
  const calls = fakePushService();
  const sub = await subscriberKeys();
  expect((await api(`/api/houses/${house}/push`, { body: sub.json, cookie })).status).toBe(200);
  return () => Promise.all(calls.filter((c) => c.endpoint === sub.endpoint).map((c) => readPush(c, sub)));
}
const kv = (house: string, k: string) =>
  inside(house, (sql) => sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v);

it('reminds whoever comes a while before, each time once', async () => {
  const s = await calHouse();
  const pushes = await devices(s.id, s.mod.cookie);
  // it starts in twenty minutes, and half an hour before that is over already
  const start = Math.ceil(Date.now() / MINUTE) * MINUTE + 20 * MINUTE;
  const due = start - 30 * MINUTE;
  const [day, clock] = [thai(start).slice(0, 10), thai(start).slice(11, 16)];
  const t1 = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  const draft: CalDraft = { kind: 'meet', title: 'ซ้อมใหญ่', day, t1, mins: 30, remind: 30 };
  const id = await make(s.co, {
    ...{ ...draft, zone: 'meet', guests: [s.mod.uid, s.ton.uid] },
    rule: { unit: 'day', every: 1 },
  });
  await want(s.ct, 'item', { op: 'answer', id, answer: 'no' });
  const next = (item: number) =>
    inside(
      s.id,
      (sql) => sql.exec<{ next: number | null }>('SELECT next FROM cal_items WHERE id = ?', item).one().next,
    );
  const set = (item: number, time: number) =>
    inside(s.id, (sql) => {
      sql.exec('UPDATE cal_items SET next = ? WHERE id = ?', time, item);
    });
  // so the first reminder is that of tomorrow
  expect(await next(id)).toBe(due + DAY);
  await set(id, due);
  await alarm(s.id);
  const soon = await told(s.cm, 'soon');
  expect(soon.text).toMatch(new RegExp(`^อีก (20|21) นาที: ซ้อมใหญ่ · ${clock} น\\. · ห้องประชุม$`));
  expect(soon).toMatchObject({ item: id, own: day, read: false });
  // it reaches the devices of somebody who is in the house as well
  const [push] = await waitFor(async () => {
    const got = await pushes();
    return got.length ? got : undefined;
  });
  expect(push).toMatchObject({
    title: 'บ้านนัด',
    body: soon.text,
    tag: `${s.id}:cal:${id}`,
    url: `/h/${s.id}?cal=${id}`,
  });
  // whoever made it hears it too, and whoever said no does not
  expect((await bell(s.co)).items.map((n) => n.kind)).toEqual(['soon', 'no']);
  expect((await bell(s.ct)).items.map((n) => n.kind)).toEqual(['new']);
  expect(await next(id)).toBe(due + DAY);
  // the newest reminder of an item takes the place of the one before
  await set(id, due);
  await alarm(s.id);
  expect((await told(s.cm, 'soon')).id).toBeGreaterThan(soon.id);
  expect((await bell(s.cm)).items.map((n) => n.kind)).toEqual(['soon', 'new']);

  // an important date is for everybody. One that is an hour late helps nobody any more
  const date = await make(s.ct, { ...draft, kind: 'day', title: 'ปิดระบบ' });
  expect(await next(date)).toBeNull();
  await set(date, due);
  await alarm(s.id);
  for (const c of [s.co, s.cm, s.ct]) expect((await bell(c)).items[0]).toMatchObject({ kind: 'soon', item: date });
  const before = start - 130 * MINUTE;
  const past = thai(before);
  const old = await make(s.ct, {
    ...{ ...draft, kind: 'day', title: 'เริ่มไปแล้ว', day: past.slice(0, 10) },
    t1: Number(past.slice(11, 13)) * 60 + Number(past.slice(14, 16)),
  });
  await set(old, before - 30 * MINUTE);
  await alarm(s.id);
  expect(await next(old)).toBeNull();
  expect((await bell(s.cm)).items.some((n) => n.item === old)).toBe(false);

  // whole days are brought up at nine, on the day or some days before
  const later5 = later(today(), 5);
  const tax: CalDraft = { kind: 'day', title: 'ส่งภาษี', day: later5, remind: 1440 };
  expect(await next(await make(s.cm, tax))).toBe(at(later(later5, -1), '09:00'));
  expect(await next(await make(s.cm, { ...tax, remind: 0 }))).toBe(at(later5, '09:00'));
  const { remind: _remind, ...silent } = tax;
  expect(await next(await make(s.cm, silent))).toBeNull();
});

it('sends the day in the morning to those who want it, with who is on leave', async () => {
  const s = await setup();
  await rules(s, { week: EVERY_DAY });
  const pushes = await devices(s.id, s.peer.cookie);
  await address(s.peer.uid, 'cal-peer@example.test');
  expect(await want(s.cp, 'me', { op: 'me', morning: true })).toMatchObject({ me: { morning: true } });
  const planned = Number(await kv(s.id, 'cal:morning'));
  expect(thai(planned).slice(11, 16)).toBe('07:30');
  expect(planned).toBeGreaterThan(Date.now());
  expect(planned).toBeLessThanOrEqual(Date.now() + DAY);

  const day = today();
  await make(s.co, { kind: 'day', title: 'วันปิดงบ', day });
  const night: CalDraft = { kind: 'meet', title: 'คุยงาน', day, t1: 1380, mins: 30, place: 'ร้านกาแฟ' };
  await make(s.co, { ...night, guests: [s.peer.uid] });
  await make(s.co, { ...night, title: 'ไม่เกี่ยวกัน', guests: [s.boss.uid] });
  s.cp.send({ t: 'tk.board.add', name: 'งานของฉัน', vis: 'members', initialLists: ['ทำ'] });
  const { board } = await s.cp.next('tk.board.created');
  s.cp.send({ t: 'tk.open', board });
  const list = (await s.cp.next('tk.board', (m) => m.board.id === board)).lists[0]!.id;
  s.cp.send({ t: 'tk.card.add', list, title: 'ส่งแบบ', due: day, who: [s.peer.uid] });
  await s.cp.next('tk.card', (m) => m.card.title === 'ส่งแบบ');
  await ask(s.cm, s.types.find((t) => t.name === 'ลาป่วย')!.id, day, day, { reason: 'ไข้หวัดใหญ่' });

  /** The time of the list came this long ago. */
  const morning = async (ago: number) => {
    await inside(s.id, (sql) => {
      sql.exec("UPDATE kv SET v = ? WHERE k = 'cal:morning'", String(Date.now() - ago));
    });
    await alarm(s.id);
  };
  await morning(1000);
  const [push] = await waitFor(async () => {
    const got = await pushes();
    return got.length ? got : undefined;
  });
  expect(push).toMatchObject({
    body: 'วันนี้: วันปิดงบ · 23:00 คุยงาน · ครบกำหนด 1 งาน · ลา 1 คน',
    url: `/h/${s.id}?cal=today`,
  });
  const mail = await mailAbout('cal-peer@example.test', 'วันนี้มี 3 เรื่อง');
  expect(mail.subject).toContain(calWhen({ day }));
  for (const words of ['คุยงาน · ร้านกาแฟ', 'ส่งแบบ · งานของฉัน', 'มด', `/h/${s.id}?cal=today`])
    expect(mail.text).toContain(words);
  expect(mail.text).not.toMatch(/ไม่เกี่ยวกัน|ไข้หวัดใหญ่|ลาป่วย/);
  expect(Number(await kv(s.id, 'cal:morning'))).toBeGreaterThan(Date.now());

  // three hours late is no morning any more, and nobody hears of it who does not want to
  await morning(4 * 60 * MINUTE);
  expect(Number(await kv(s.id, 'cal:morning'))).toBeGreaterThan(Date.now());
  expect(await want(s.cp, 'me', { op: 'me', morning: false })).toMatchObject({ me: { morning: false } });
  await morning(1000);
  expect(await kv(s.id, 'cal:morning')).toBeUndefined();
  expect(await pushes()).toHaveLength(1);
});

it('sends mail about an appointment to whoever is in it', async () => {
  const s = await calHouse();
  const to = 'cal-mod@example.test';
  await address(s.mod.uid, to);
  const day = monday();
  const draft: CalDraft = {
    ...{ kind: 'meet', title: 'คุยแผนงาน', day, t1: 600, mins: 60, place: 'ร้านกาแฟ', note: 'เรื่องเงินเดือน' },
    guests: [s.mod.uid],
    rule: { unit: 'week', every: 2, count: 3 },
  };
  const id = await make(s.co, draft);
  const invite = await mailAbout(to, 'ชวนคุณ');
  expect(invite.subject).toContain(`เจ้าของ ชวนคุณ: คุยแผนงาน · ${shortWhen({ title: '', day, t1: 600 })}`);
  for (const words of ['ทุก 2 สัปดาห์ วันจันทร์ รวม 3 ครั้ง', 'ร้านกาแฟ', 'บ้านนัด', `/h/${s.id}?cal=${id}`])
    expect(invite.text).toContain(words);
  await want(s.co, 'done', { op: 'edit', id, scope: 'all', ...draft, t1: 660 });
  expect((await mailAbout(to, 'เปลี่ยนนัด')).text).toContain('11:00–12:00 น.');
  await want(s.co, 'done', { op: 'del', id, scope: 'all' });
  expect((await mailAbout(to, 'ยกเลิกนัด')).text).toContain(`/h/${s.id}?cal=today`);
  // the note stays in the calendar
  expect(JSON.stringify(await mails(to))).not.toContain('เงินเดือน');
  // what is over is put down without calling anybody
  const past = later(today(), -3);
  await make(s.co, { ...draft, title: 'ย้อนหลัง', day: past, rule: undefined });
  expect((await bell(s.cm)).items.map((n) => n.kind)).toEqual(['gone', 'edit', 'new']);
});

it('gives everybody a secret address for other calendar programs', async () => {
  const s = await calHouse();
  const day = monday();
  const id = await make(s.co, { kind: 'meet', title: 'คุยแผนงาน', day, t1: 600, guests: [s.mod.uid], zone: 'meet' });
  await make(s.co, { kind: 'meet', title: 'ไม่เกี่ยวกับมด', day, t1: 900, guests: [s.ton.uid] });
  await make(s.ct, { kind: 'day', title: 'วันเปิดตัว', day, days: 2 });
  lv(s.co, { op: 'hol', days: [{ day: later(day, 1), name: 'วันหยุดของบ้าน' }], mode: 'skip' });
  await cal(s.co, { op: 'me' });
  const { feed } = (await want(s.cm, 'me', { op: 'me', feed: 'new' })).me;
  // bots get no answer at the address of the site
  expect(feed).toMatch(new RegExp(`^${env.FEED_ORIGIN}/api/cal/${s.id}/[0-9a-f]{48}\\.ics$`));
  expect((await want(s.cm, 'me', { op: 'me' })).me.feed).toBe(feed);
  const res = await file(feed!);
  expect([res.status, res.headers.get('Content-Type')]).toEqual([200, 'text/calendar; charset=utf-8']);
  expect(res.headers.get('Cache-Control')).toBe('private, no-cache');
  const text = await res.text();
  expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  for (const line of [
    'SUMMARY:คุยแผนงาน (ยังไม่ตอบ)',
    'LOCATION:ห้องประชุม',
    `URL:${ORIGIN}/h/${s.id}?cal=${id}`,
    'SUMMARY:วันเปิดตัว',
    'SUMMARY:วันหยุดของบ้าน',
  ])
    expect(text).toContain(`${line}\r\n`);
  // of the rest of the house there is nothing in it
  expect(text).not.toContain('ไม่เกี่ยวกับมด');
  await want(s.cm, 'item', { op: 'answer', id, answer: 'yes' });
  expect(await (await file(feed!)).text()).toContain('SUMMARY:คุยแผนงาน\r\n');

  // a new address takes the place of the old one, which works no more
  const again = (await want(s.cm, 'me', { op: 'me', feed: 'new' })).me.feed!;
  expect(again).not.toBe(feed);
  expect((await file(feed!)).status).toBe(404);
  expect((await file(again)).status).toBe(200);
  expect((await want(s.cm, 'me', { op: 'me', feed: 'off' })).me.feed).toBeUndefined();
  for (const wrong of [again, `${ORIGIN}/api/cal/${s.id}/nope.ics`, again.replace(s.id, 'nowhere')])
    expect((await file(wrong)).status).toBe(404);
});

it('keeps what somebody made when they leave, and takes it away when they are erased', async () => {
  const s = await calHouse();
  const day = monday();
  const draft: CalDraft = { kind: 'meet', title: 'ของบ้าน', day, t1: 840 };
  const own = await make(s.co, { ...draft, guests: [s.mod.uid, s.ton.uid] });
  const theirs = await make(s.cm, { ...draft, title: 'ของมด', guests: [s.ton.uid] });
  // nobody else is in it, so nobody would ever see it again
  const alone = await make(s.cm, { ...draft, title: 'ส่วนตัว', vis: 'guests' });
  const made = await make(s.ct, { ...draft, title: 'ของต้น', guests: [s.owner.uid] });
  await want(s.ct, 'item', { op: 'answer', id: theirs, answer: 'yes' });
  const { feed } = (await want(s.cm, 'me', { op: 'me', feed: 'new', morning: true })).me;
  const post = (path: string, cookie: string) => api(`/api/houses/${s.id}/${path}`, { body: {}, cookie });
  expect((await post('leave', s.mod.cookie)).status).toBe(200);
  expect(await open(s.co, theirs)).toMatchObject({
    title: 'ของมด',
    name: 'มด',
    guests: [{ uid: s.ton.uid, answer: 'yes' }],
  });
  expect((await open(s.co, own)).guests).toEqual([{ uid: s.ton.uid, name: 'ต้น' }]);
  expect((await file(feed!)).status).toBe(404);
  const left = (uid: string) =>
    inside(s.id, (sql) =>
      ['cal_guests', 'cal_notice', 'cal_feeds', 'cal_mornings'].flatMap((table) =>
        sql.exec(`SELECT * FROM ${table} WHERE uid = ?`, uid).toArray(),
      ),
    );
  expect(await left(s.mod.uid)).toEqual([]);
  const items = () => inside(s.id, (sql) => sql.exec<{ id: number }>('SELECT id FROM cal_items ORDER BY id').toArray());
  expect((await items()).map((r) => r.id)).toEqual([own, theirs, made]);
  expect(alone).not.toBe(made);

  // erased: what they made goes with them, and what others heard of it
  await told(s.co, 'new');
  expect((await post('forget-me', s.ton.cookie)).status).toBe(200);
  expect((await items()).map((r) => r.id)).toEqual([own, theirs]);
  expect(await left(s.ton.uid)).toEqual([]);
  expect((await open(s.co, theirs)).guests).toEqual([]);
  expect((await bell(s.co)).items).toEqual([]);
});

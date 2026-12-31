import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { LV_FILE_ID, type LvFile, type LvLog } from '@tangwong/protocol';
import { TH_HOLIDAYS } from '@tangwong/protocol/holidays';
import { beforeEach, expect, it } from 'vitest';
import type { AccountDO } from '../src/account-do';
import type { MailOffice } from '../src/mail-office';
import { api, grant, json, newHouse, ORIGIN, sameDay, signup, waitFor } from './helpers';
import {
  ask,
  detail,
  err,
  inside,
  type LeaveHouse,
  later,
  lv,
  monday,
  type Peer,
  rules,
  setup,
  state,
  stub,
  today,
  told,
} from './leave-kit';

// the day turns at midnight in Bangkok here
beforeEach(() => sameDay(7 * 3_600_000), 15_000);

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const type = (s: LeaveHouse, name: string) => s.types.find((t) => t.name === name)!;
const acts = (log: LvLog[]) => log.map((l) => [l.act, l.by, ...(l.step === undefined ? [] : [l.step])]);

// ── the mail office, from the inside ──
const office = <T>(fn: (sql: SqlStorage, mail: MailOffice) => T | Promise<T>): Promise<T> =>
  runInDurableObject(env.ACCOUNTS.get(env.ACCOUNTS.idFromName('mail')), (o: AccountDO, st) =>
    fn(st.storage.sql, (o as unknown as { mail: MailOffice }).mail),
  );
/** An address for somebody, without the round of codes. */
const address = (uid: string, to: string) =>
  office((sql) => {
    sql.exec(
      "INSERT OR REPLACE INTO mail_box(uid, ref, reporter, address, at, topics, quiet) VALUES (?, ?, ?, ?, 0, '{}', '[]')",
      uid,
      uid.padEnd(20, '0').slice(0, 20),
      `reporter-${uid}`,
      to,
    );
  });
/** Everything that waits in the office goes out, and these are the subjects of what this address got. */
const mails = async (to: string) => {
  await office(async (sql, mail) => {
    sql.exec('UPDATE mail_out SET due = 0 WHERE due IS NOT NULL');
    await mail.alarm();
  });
  const got = await json<{ mails: { subject: string; text: string }[] }>(api(`/api/e2e/mail?to=${to}`));
  return got.mails;
};

it('goes back to be changed, starts again at the first step and keeps its history', async () => {
  const s = await setup();
  await rules(s, { steps: [{ kind: 'lead' }, { kind: 'owner' }] });
  const vac = type(s, 'ลาพักร้อน');
  await address(s.mod.uid, 'mod@example.test');
  const id = await ask(s.cm, vac.id, monday(), monday(1), { reason: 'ไปหาหมอฟัน' });
  expect((await told(s.cb, 'wait')).text).toContain('มด ขอลาพักร้อน');
  const first = await detail(s.cb, id);
  expect(first.req).toMatchObject({ reason: 'ไปหาหมอฟัน', step: 0, steps: 2, can: true, waits: [s.boss.uid] });
  expect(first.req.no).toBe(`${Number(today().slice(0, 4)) + 543}/0001`);
  expect(acts(first.log)).toEqual([['new', 'มด']]);
  expect(first.way).toEqual([
    { kind: 'lead', uids: [s.boss.uid] },
    { kind: 'owner', uids: [s.owner.uid] },
  ]);
  expect(first.returns).toBe(monday(2));
  expect(first.mates).toEqual([]);
  // whoever has opened it has read its news
  const read = await s.cb.next('lv.badge', (m) => m.wait === 1 && m.news === 0);
  expect(read.on).toBe(true);
  // nobody else opens it, and a wrong number says the same
  lv(s.cp, { op: 'open', id });
  expect(await err(s.cp)).toBe('lv_gone');
  lv(s.cm, { op: 'open', id: 9999 });
  expect(await err(s.cm)).toBe('lv_gone');

  // sent back: it is the asker's turn, and only theirs
  lv(s.cb, { op: 'back', id, note: 'ขอเลื่อนไปอีกสองวัน' });
  const news = await told(s.cm, 'no', 'back');
  expect(news.text).toContain('ต้องแก้ไขก่อน');
  expect(news.text).not.toContain('เลื่อน');
  const back = (await state(s.cm)).mine[0]!;
  expect(back).toMatchObject({ status: 'wait', back: { by: 'ตุ่น', note: 'ขอเลื่อนไปอีกสองวัน' } });
  expect(back.waits).toBeUndefined();
  expect((await state(s.cb)).inbox).toEqual([]);
  lv(s.cb, { op: 'decide', id, ok: true });
  expect(await err(s.cb)).toBe('lv_gone');
  lv(s.cm, { op: 'nudge', id });
  expect(await err(s.cm)).toBe('lv_gone');
  const change = { op: 'edit', id, type: vac.id, from: monday(2), to: monday(3), part: 'pm', reason: 'เลื่อนแล้ว' };
  lv(s.cp, change);
  expect(await err(s.cp)).toBe('lv_gone');
  // the days it had are free again, but the rules still hold
  lv(s.cm, { ...change, to: monday(20) });
  expect(await err(s.cm)).toBe('lv_balance');
  lv(s.cm, change);
  expect((await told(s.cb, 'wait', 'edit')).text).toContain('แก้ไขคำขอ');

  // both steps say yes, each with a word for the asker
  lv(s.cb, { op: 'decide', id, ok: true, note: 'ฝากงานให้เรียบร้อย' });
  await told(s.co, 'wait');
  expect((await state(s.cm)).mine[0]).toMatchObject({ status: 'wait', step: 1, steps: 2, mins: 720 });
  // somebody has agreed to it: it can no longer be changed, only taken back
  lv(s.cm, change);
  expect(await err(s.cm)).toBe('lv_gone');
  lv(s.co, { op: 'decide', id, ok: true, note: 'พักให้สนุก' });
  await told(s.cm, 'ok');
  const mine = (await state(s.cm)).mine[0]!;
  expect(mine).toMatchObject({ status: 'ok', by: 'เจ้าของ', said: 'พักให้สนุก' });
  expect(mine.note).toBeUndefined();
  const done = await detail(s.cm, id);
  expect(acts(done.log)).toEqual([
    ['new', 'มด'],
    ['back', 'ตุ่น', 0],
    ['edit', 'มด'],
    ['ok', 'ตุ่น', 0],
    ['ok', 'เจ้าของ', 1],
  ]);
  expect(done.log.map((l) => l.note)).toEqual([undefined, 'ขอเลื่อนไปอีกสองวัน', undefined, 'ฝากงานให้เรียบร้อย', 'พักให้สนุก']);
  // who may see all leave reads what happened, but no words of anybody
  await grant(s.owner.cookie, s.id, s.peer.uid, ['leave.all']);
  const seen = await detail(s.cp, id);
  expect(acts(seen.log)).toEqual(acts(done.log));
  expect(JSON.stringify(seen)).not.toMatch(/เลื่อน|ฝากงาน|สนุก/);

  // the mails: one for each thing that happened, with the facts and without anybody's words
  await waitFor(async () => (await office((sql) => sql.exec('SELECT 1 FROM mail_out').toArray().length)) || undefined);
  const got = await waitFor(async () => {
    const all = await mails('mod@example.test');
    return all.some((m) => m.subject.includes('อนุมัติ')) ? all : undefined;
  });
  expect(got.some((m) => m.text.includes(`/h/${s.id}?leave=${id}`))).toBe(true);
  expect(JSON.stringify(got)).not.toMatch(/หมอฟัน|เลื่อนไป|สนุก/);

  // before the first day it is taken back at once, and everybody who agreed hears of it
  lv(s.cm, { op: 'cancel', id, note: 'งานเข้า' });
  await told(s.cb, 'cancelled');
  await told(s.co, 'cancelled');
  expect((await state(s.cm)).mine[0]!.status).toBe('cancelled');
});

it('asks an approver before it takes back a leave that has begun', async () => {
  const s = await setup();
  const vac = type(s, 'ลาพักร้อน');
  // every day is a day of work here, so that today is one
  await rules(s, { week: EVERY_DAY, types: s.types.map((t) => (t.id === vac.id ? { ...t, advance: 0 } : t)) });
  const id = await ask(s.cm, vac.id, today(), later(today(), 1), { cover: s.peer.uid });
  await told(s.cb, 'wait');
  lv(s.cb, { op: 'decide', id, ok: true });
  await told(s.cm, 'ok');
  // whoever looks after the work hears when, and not what kind of leave it is
  const cover = await told(s.cp, 'auto', 'cover');
  expect(cover.text).toContain('ฝากงานไว้กับคุณ');
  expect(cover.text).not.toContain('พักร้อน');

  lv(s.cm, { op: 'cancel', id, note: 'กลับมาทำงานก่อน' });
  await told(s.cb, 'wait', 'undo');
  const waits = await state(s.cb);
  expect(waits.inbox).toEqual([]);
  expect(waits.undos).toMatchObject([{ id, status: 'ok', can: true, undo: { by: 'มด', note: 'กลับมาทำงานก่อน' } }]);
  lv(s.cb, { op: 'badge' });
  await s.cb.next('lv.badge', (m) => m.undo === 1 && m.wait === 0);
  // until somebody answers it is still leave, and asking twice changes nothing
  expect((await state(s.cm)).mine[0]).toMatchObject({ status: 'ok', undo: { by: 'มด' } });
  lv(s.cm, { op: 'cancel', id });
  expect(await err(s.cm)).toBe('lv_gone');
  // an answer to the leave itself is no answer to this
  lv(s.cb, { op: 'decide', id, ok: true });
  expect(await err(s.cb)).toBe('lv_gone');
  lv(s.cp, { op: 'undo', id, ok: true });
  expect(await err(s.cp)).toBe('lv_gone');

  // the person thinks again
  lv(s.cp, { op: 'keep', id });
  expect(await err(s.cp)).toBe('lv_gone');
  lv(s.cm, { op: 'keep', id });
  await waitFor(async () => ((await state(s.cb)).undos === undefined ? true : undefined));
  expect((await state(s.cm)).mine[0]!.undo).toBeUndefined();
  // the approver says no, and yes the next time
  lv(s.cm, { op: 'cancel', id });
  await told(s.cb, 'wait', 'undo');
  lv(s.cb, { op: 'undo', id, ok: false, note: 'ลาไปแล้วครึ่งวัน' });
  await told(s.cm, 'no', 'kept');
  expect((await state(s.cm)).mine[0]!.status).toBe('ok');
  lv(s.cm, { op: 'cancel', id });
  await told(s.cb, 'wait', 'undo');
  lv(s.cb, { op: 'undo', id, ok: true });
  await told(s.cm, 'cancelled', 'undone');
  await told(s.cp, 'cancelled', 'cover');
  const after = await state(s.cm);
  expect(after.mine[0]).toMatchObject({ status: 'cancelled' });
  expect(after.used[after.year]?.[vac.id]).toBeUndefined();
  expect(acts((await detail(s.cm, id)).log).map(([act]) => act)).toEqual([
    'new',
    'ok',
    'undo',
    'keep',
    'undo',
    'kept',
    'undo',
    'undone',
  ]);
  // leave that nobody had to approve is taken back without asking, also on its day
  const sick = await ask(s.cm, type(s, 'ลาป่วย').id, today());
  await told(s.cb, 'auto');
  lv(s.cm, { op: 'cancel', id: sick });
  await told(s.cb, 'cancelled');
});

const upload = (s: LeaveHouse, cookie: string, query: string, body: BodyInit) =>
  SELF.fetch(`${ORIGIN}/api/houses/${s.id}/leave-files?${query}`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body,
  });
const bytes = (text: string) => new TextEncoder().encode(text);
const PDF = bytes('%PDF-1.7 ใบรับรองแพทย์');
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const code = async (res: Response) => [res.status, ((await res.json()) as { error: string }).error];

it('keeps documents with the reason: for the person and the approvers alone, and no longer than the request', async () => {
  const s = await setup();
  const sick = type(s, 'ลาป่วย');
  const name = encodeURIComponent('ใบรับรองแพทย์.pdf');
  const pdf = `name=${name}&type=application%2Fpdf`;
  expect(await code(await upload(s, s.mod.cookie, `name=${name}&type=text%2Fplain`, PDF))).toEqual([
    400,
    'lv_filetype',
  ]);
  expect(await code(await upload(s, s.mod.cookie, `name=a.png&type=image%2Fpng`, PDF))).toEqual([400, 'lv_filetype']);
  expect(await code(await upload(s, s.mod.cookie, pdf, new Uint8Array()))).toEqual([400, 'empty_file']);
  expect(await code(await upload(s, s.mod.cookie, 'name=..&type=application%2Fpdf', PDF))).toEqual([400, 'bad_name']);
  const stranger = await signup('คนนอก');
  expect((await upload(s, stranger.cookie, pdf, PDF)).status).toBe(403);
  expect((await api(`/api/houses/${s.id}/leave-files?${pdf}`, { cookie: s.mod.cookie, body: {} })).status).toBe(400);

  const made = await upload(s, s.mod.cookie, pdf, PDF);
  expect(made.status).toBe(201);
  const { file } = (await made.json()) as { file: LvFile };
  expect(file).toMatchObject({ name: 'ใบรับรองแพทย์.pdf', type: 'application/pdf', size: PDF.byteLength });
  expect(file.id).toMatch(LV_FILE_ID);
  const url = `/api/houses/${s.id}/leave-files/${file.id}`;
  const get = (cookie: string, path = url) => api(path, { cookie });
  // until a request names it, it is there for the person who uploaded it
  const own = await get(s.mod.cookie);
  expect(own.headers.get('Content-Disposition')).toContain('attachment');
  expect(own.headers.get('Content-Security-Policy')).toContain('sandbox');
  expect(new Uint8Array(await own.arrayBuffer())).toEqual(PDF);
  expect((await get(s.boss.cookie)).status).toBe(404);
  expect((await get(s.mod.cookie, `/api/houses/${s.id}/leave-files/nope`)).status).toBe(404);
  // nobody files with somebody else's document
  lv(s.cp, { op: 'new', type: sick.id, from: monday(), to: monday(), part: 'full', reason: 'ไข้', files: [file.id] });
  expect(await err(s.cp)).toBe('lv_files');

  // three days of sick leave ask for a certificate, which may come later
  const id = await ask(s.cm, sick.id, monday(), monday(2));
  expect((await state(s.cm)).mine[0]!.needDoc).toBe(true);
  await told(s.cb, 'auto');
  lv(s.cm, { op: 'file', id, files: [file.id] });
  expect((await told(s.cb, 'auto', 'file')).text).toContain('แนบเอกสาร');
  const lead = await detail(s.cb, id);
  expect(lead.files).toMatchObject([{ id: file.id, name: 'ใบรับรองแพทย์.pdf' }]);
  expect(lead.req.files).toBe(1);
  expect(lead.req.needDoc).toBeUndefined();
  expect((await get(s.boss.cookie)).status).toBe(200);
  // the settings holder and the rest of the house do not read a sick note
  expect((await get(s.owner.cookie)).status).toBe(404);
  expect((await get(s.peer.cookie)).status).toBe(404);
  // the head who may no longer approve does not read it either, although the leave was told to them long ago
  const role = async (on: boolean) =>
    expect(
      (
        await api(`/api/houses/${s.id}/members/${s.boss.uid}/roles`, {
          body: { role: s.bossRole, on },
          cookie: s.owner.cookie,
        })
      ).status,
    ).toBe(200);
  await role(false);
  expect((await get(s.boss.cookie)).status).toBe(404);
  lv(s.cb, { op: 'open', id });
  expect(await err(s.cb)).toBe('lv_gone');
  await role(true);
  expect((await get(s.boss.cookie)).status).toBe(200);
  // the same document cannot serve twice, and what is decided keeps its papers
  lv(s.cm, { op: 'file', id, files: [file.id] });
  expect(await err(s.cm)).toBe('lv_files');
  lv(s.cm, { op: 'file.del', file: file.id });
  expect(await err(s.cm)).toBe('lv_gone');

  // a picture opens in the page; one that is not wanted after all goes, from a request that still waits as well
  const picture = async () =>
    ((await (await upload(s, s.mod.cookie, 'name=a.png&type=image%2Fpng', PNG)).json()) as { file: LvFile }).file.id;
  const [one, two, three] = [await picture(), await picture(), await picture()];
  const shown = await get(s.mod.cookie, `/api/houses/${s.id}/leave-files/${one}`);
  expect(shown.headers.get('Content-Type')).toBe('image/png');
  expect(shown.headers.get('Content-Disposition')).toContain('inline');
  await shown.arrayBuffer();
  lv(s.cp, { op: 'file.del', file: one });
  expect(await err(s.cp)).toBe('lv_gone');
  lv(s.cm, { op: 'file.del', file: one });
  const trip = await ask(s.cm, type(s, 'ลากิจ').id, monday(3), monday(3), { files: [two] });
  expect((await detail(s.cm, trip)).files).toHaveLength(1);
  lv(s.cm, { op: 'file.del', file: two });
  const log = await waitFor(async () => {
    const d = await detail(s.cm, trip);
    return d.files.length ? undefined : d.log;
  });
  expect(acts(log).map(([act]) => act)).toEqual(['new', 'unfile']);
  // an upload that nothing used goes after a day
  await inside(s.id, async (sql, o) => {
    sql.exec('UPDATE lv_files SET at = at - 86400000 WHERE id = ?', three);
    await o.alarm();
  });
  for (const gone of [one, two, three])
    expect((await get(s.mod.cookie, `/api/houses/${s.id}/leave-files/${gone}`)).status).toBe(404);

  // the person is erased: request, papers and their bytes go
  const store = env.FILES.get(env.FILES.idFromName(s.id));
  expect(await store.taskChunk(file.id, 0)).not.toBeNull();
  expect((await api(`/api/houses/${s.id}/forget-me`, { body: {}, cookie: s.mod.cookie })).status).toBe(200);
  await waitFor(async () => ((await store.taskChunk(file.id, 0)) === null ? true : undefined));
  expect(await inside(s.id, (sql) => sql.exec('SELECT id FROM lv_files').toArray())).toEqual([]);
});

/** Move everything that waits `days` into the past, and let the house's alarm run. */
const morning = (s: LeaveHouse, days: number) =>
  inside(s.id, async (sql, o) => {
    sql.exec("UPDATE lv_reqs SET asked = asked - ?, remind = 1 WHERE remind IS NOT NULL AND status <> 'no'", days);
    await o.alarm();
  });
const DAY = 86_400_000;

it('brings up what waits on a morning, all of it at once, and asks the owner in the end', async () => {
  const s = await setup();
  const vac = type(s, 'ลาพักร้อน');
  await rules(s, { week: EVERY_DAY, remind: 2, rise: 4 });
  await address(s.boss.uid, 'boss@example.test');
  await address(s.owner.uid, 'owner@example.test');
  const one = await ask(s.cm, vac.id, monday());
  await told(s.cb, 'wait');
  const at = () =>
    inside(s.id, (sql) => sql.exec<{ remind: number | null }>('SELECT remind FROM lv_reqs ORDER BY id').toArray());
  const [plan] = await at();
  // nine in the morning in Bangkok, on the second day after today
  expect(plan!.remind).toBe(Date.parse(`${later(today(), 2)}T02:00:00Z`));
  const two = await ask(s.cm, vac.id, monday(1));
  await told(s.cb, 'wait');

  await morning(s, 3 * DAY);
  await told(s.cb, 'wait', 'remind');
  await told(s.cb, 'wait', 'remind');
  expect((await state(s.co)).inbox).toEqual([]);
  // two requests are one mail
  const subject = 'คำขอลา 2 รายการรอคุณตอบ';
  await waitFor(async () => ((await mails('boss@example.test')).some((m) => m.subject === subject) ? true : undefined));
  // the next time is the next morning, and nobody has asked the owner yet
  for (const { remind } of await at()) expect(remind).toBe(Date.parse(`${later(today(), 1)}T02:00:00Z`));

  await morning(s, 2 * DAY);
  await told(s.co, 'wait', 'rise');
  await told(s.co, 'wait', 'rise');
  const owner = await state(s.co);
  expect(owner.inbox.map((r) => r.id).sort()).toEqual([one, two]);
  await waitFor(async () =>
    (await mails('owner@example.test')).some((m) => m.subject === subject) ? true : undefined,
  );
  expect(acts((await detail(s.cm, one)).log)).toEqual([
    ['new', 'มด'],
    ['remind', '', 0],
    ['rise', '', 0],
    ['remind', '', 0],
  ]);
  // only the newest reminder of a request stays in the bell
  lv(s.cb, { op: 'badge' });
  const bell = await s.cb.next('lv.notices', (m) => m.items.filter((i) => i.more === 'remind').length === 2);
  expect(bell.items.filter((i) => i.req === one && i.more === 'remind')).toHaveLength(1);

  // the owner answers one of them. The other is brought up five times in all, and then it only waits
  lv(s.co, { op: 'decide', id: one, ok: true });
  await told(s.cm, 'ok');
  for (let n = 0; n < 3; n++) await morning(s, DAY);
  expect((await at()).map((r) => r.remind)).toEqual([null, null]);
  await rules(s, { remind: 0, rise: 0 });
  expect((await at()).map((r) => r.remind)).toEqual([null, null]);

  // sent back, it is the asker who hears of it again
  lv(s.cb, { op: 'back', id: two, note: 'ขอวันอื่น' });
  await told(s.cm, 'no', 'back');
  await rules(s, { remind: 1 });
  await morning(s, 2 * DAY);
  await told(s.cm, 'no', 'back');
  // a request from before the reminders takes its turn without a word on the first morning
  const before = s.cb.msgs.length;
  await inside(s.id, async (sql, o) => {
    sql.exec("UPDATE lv_reqs SET asked = 0, nudged = 0, back = '', remind = 1 WHERE id = ?", two);
    await o.alarm();
  });
  expect(s.cb.msgs.slice(before).filter((m) => m.t === 'lv.notices')).toEqual([]);
  expect((await at())[1]!.remind).toBeGreaterThan(Date.now());
});

it('lets somebody stand in for an approver, approves several at once and is reminded once a day', async () => {
  const s = await setup();
  const vac = type(s, 'ลาพักร้อน');
  const until = later(today(), 3);
  lv(s.cm, { op: 'sub', uid: s.peer.uid });
  expect(await err(s.cm)).toBe('lv_forbidden');
  lv(s.cb, { op: 'sub', uid: s.peer.uid, from: today(), to: until });
  expect(await err(s.cb)).toBe('lv_sub'); // who may not approve cannot stand in
  await grant(s.owner.cookie, s.id, s.peer.uid, ['leave.approve'], 'ผู้อนุมัติสำรอง');
  lv(s.cb, { op: 'sub', uid: s.peer.uid, from: today(), to: later(today(), -1) });
  expect(await err(s.cb)).toBe('lv_range');
  lv(s.cb, { op: 'sub', uid: s.boss.uid });
  expect(await err(s.cb)).toBe('lv_sub');
  lv(s.cb, { op: 'sub', uid: s.peer.uid, from: today(), to: until });
  expect((await state(s.cb)).sub).toEqual({ uid: s.peer.uid, from: today(), to: until });
  expect((await state(s.cp)).stands).toEqual(['ตุ่น']);

  // both hear of it, and the one who stands in answers
  const one = await ask(s.cm, vac.id, monday());
  await told(s.cb, 'wait');
  await told(s.cp, 'wait');
  lv(s.cp, { op: 'decide', id: one, ok: true });
  await told(s.cm, 'ok');
  // afterwards they still read what they answered, but the next request goes to the approver alone
  lv(s.cb, { op: 'sub', uid: null });
  expect((await state(s.cb)).sub).toBeNull();
  expect((await state(s.cp)).stands).toEqual([]);
  expect((await detail(s.cp, one)).req.reason).toBe('ธุระส่วนตัว');
  const two = await ask(s.cm, vac.id, monday(1));
  await told(s.cb, 'wait');
  expect((await state(s.cp)).inbox).toEqual([]);
  // nobody stands in for the answer to their own request
  lv(s.co, { op: 'group', name: 'สอง', heads: [s.boss.uid], members: [s.mod.uid, s.boss.uid, s.peer.uid] });
  lv(s.cb, { op: 'sub', uid: s.peer.uid });
  const own = await ask(s.cp, vac.id, monday());
  expect((await state(s.cp)).mine[0]).toMatchObject({ id: own, waits: [s.boss.uid], can: false });
  await told(s.cb, 'wait');

  // the asker may bring it up, once a day
  lv(s.cm, { op: 'nudge', id: two });
  expect((await told(s.cb, 'wait', 'nudge')).text).toContain('ฝากเตือน');
  lv(s.cm, { op: 'nudge', id: two });
  expect(await err(s.cm)).toBe('lv_soon');
  // several at once: what is not theirs to answer is left out
  lv(s.cb, { op: 'bulk', ids: [two, own, own, one, 9999] });
  await told(s.cm, 'ok');
  await told(s.cp, 'ok');
  expect((await state(s.cb)).inbox).toEqual([]);
  lv(s.cb, { op: 'bulk', ids: [two] });
  expect(await err(s.cb)).toBe('lv_gone');

  // an approver is erased: what they did stays, without their name and their words
  const last = await ask(s.cm, vac.id, monday(3));
  lv(s.cb, { op: 'decide', id: last, ok: true, note: 'โชคดี' });
  await waitFor(async () => ((await state(s.cm)).mine[0]!.status === 'ok' ? true : undefined));
  expect((await api(`/api/houses/${s.id}/forget-me`, { body: {}, cookie: s.boss.cookie })).status).toBe(200);
  const mine = (await state(s.cm)).mine[0]!;
  expect(mine).toMatchObject({ status: 'ok', by: 'อดีตสมาชิก' });
  expect(mine.said).toBeUndefined();
  const { log } = await detail(s.cm, last);
  expect(acts(log)).toEqual([
    ['new', 'มด'],
    ['ok', 'อดีตสมาชิก', 0],
  ]);
  expect(JSON.stringify(log)).not.toContain('โชคดี');
  expect(
    await inside(s.id, (sql) => sql.exec('SELECT id FROM lv_reqs WHERE instr(approvers, ?) > 0', s.boss.uid).toArray()),
  ).toEqual([]);
  // nobody who said yes is left: the owner hears that the leave does not take place
  lv(s.cm, { op: 'cancel', id: last });
  expect((await told(s.co, 'cancelled')).text).toContain('มด');
});

it('files for somebody else, shows who is left to ask, and holds to the rules of each type', async () => {
  const s = await setup();
  const [vac, biz] = [type(s, 'ลาพักร้อน'), type(s, 'ลากิจ')];
  const day = { type: vac.id, from: monday(), to: monday(), part: 'full', reason: 'โทรมาแจ้ง' };
  lv(s.cp, { op: 'new', ...day, for: s.mod.uid });
  expect(await err(s.cp)).toBe('lv_forbidden');
  const people = async (c: Peer) => {
    lv(c, { op: 'people' });
    return (await c.next('lv.people')).rows;
  };
  expect(await people(s.cp)).toEqual([]);
  // a head files for the team and sees nobody's days; who holds everything sees both
  expect(await people(s.cb)).toEqual([{ uid: s.mod.uid, team: 'ดีไซน์', file: true }]);
  const all = await people(s.co);
  expect(all.map((p) => [p.uid, !!p.file]).sort()).toEqual(
    [
      [s.owner.uid, false],
      [s.boss.uid, true],
      [s.mod.uid, true],
      [s.peer.uid, true],
    ].sort(),
  );
  expect(all.find((p) => p.uid === s.mod.uid)!.bal![vac.id]).toEqual({ total: 6 * 480, used: 0, wait: 0 });
  for (const cover of [s.mod.uid, 'nobody']) {
    lv(s.co, { op: 'new', ...day, for: s.mod.uid, cover });
    expect(await err(s.co)).toBe('lv_cover');
  }
  lv(s.co, { op: 'new', ...day, for: s.mod.uid, cover: s.peer.uid });
  expect((await told(s.cm, 'auto', 'filed')).text).toContain('เจ้าของ ยื่น');
  await told(s.cb, 'wait');
  const mine = (await state(s.cm)).mine[0]!;
  expect(mine).toMatchObject({ mine: true, filer: 'เจ้าของ', cover: s.peer.uid, status: 'wait' });
  // the approver sees who else is away in those days, and not why
  await ask(s.cb, type(s, 'ลาป่วย').id, monday(), monday(), { reason: 'ปวดท้อง' });
  const { mates } = await detail(s.cb, mine.id);
  expect(mates).toEqual([{ uid: s.boss.uid, name: 'ตุ่น', from: monday(), to: monday(), part: 'full' }]);
  expect((await detail(s.cm, mine.id)).mates).toBeUndefined();
  // whoever looks after the work is told once it is certain, and opens it without the kind of leave
  lv(s.cp, { op: 'open', id: mine.id });
  expect(await err(s.cp)).toBe('lv_gone');
  lv(s.cb, { op: 'decide', id: mine.id, ok: true });
  await told(s.cp, 'auto', 'cover');
  const help = await detail(s.cp, mine.id);
  expect(help).toMatchObject({ req: { type: 0, name: 'มด', status: 'ok' }, log: [], way: [], returns: monday(1) });
  expect(JSON.stringify(help)).not.toMatch(/พักร้อน|โทรมา/);
  // the one in no team: the owner hears of leave that needs nobody's word
  expect((await state(s.cp)).hears).toEqual([s.owner.uid]);
  expect((await state(s.cm)).hears).toEqual([s.boss.uid]);

  // no two requests over the same hours
  const again = (more: Record<string, unknown>) =>
    lv(s.cm, { op: 'new', type: biz.id, from: monday(), to: monday(), part: 'full', reason: 'ธุระ', ...more });
  again({});
  expect(await err(s.cm)).toBe('lv_clash');
  await ask(s.cm, biz.id, monday(2), monday(2), { part: 'am' });
  again({ from: monday(2), to: monday(2), part: 'hours', t1: '11:00', t2: '14:00' });
  expect(await err(s.cm)).toBe('lv_clash');
  await ask(s.cm, biz.id, monday(2), monday(2), { part: 'pm' });

  // the longest run, how far back, every day of the calendar, and a page from before that knows none of these
  const types = (await state(s.co)).cfg.types;
  await rules(s, {
    types: types.map((t) => (t.id === biz.id ? { ...t, days: 90, advance: 0, run: 2, back: 0, every: true } : t)),
  });
  again({ from: monday(7), to: monday(9) });
  expect(await err(s.cm)).toBe('lv_long');
  again({ from: later(today(), -1), to: later(today(), -1) });
  expect(await err(s.cm)).toBe('lv_past');
  await ask(s.cm, biz.id, monday(12), monday(13)); // a Saturday and a Sunday
  expect((await state(s.cm)).mine[0]!.mins).toBe(2 * 480);
  const kept = await rules(s, {
    types: types.map((t) => ({
      id: t.id,
      name: t.name,
      days: 90,
      mode: t.mode,
      advance: 0,
      hourly: t.hourly,
    })),
  });
  expect(kept.cfg.types.find((t) => t.id === biz.id)).toMatchObject({ days: 90, run: 2, back: 0, every: true });

  // the file has the number of the document and whether pay goes on
  lv(s.co, { op: 'csv', period: Number(monday().slice(0, 4)), cols: ['no', 'name', 'type', 'pay'] });
  const { text } = await s.co.next('lv.csv');
  expect(text).toContain('เลขที่,ชื่อ,ประเภท,ค่าจ้าง');
  expect(text).toContain(`${mine.no},มด,ลาพักร้อน,ได้ค่าจ้าง`);
});

it('fills in the public holidays once, and opens a leave notice on its request', async () => {
  const owner = await signup('เจ้าของ');
  const { id } = await newHouse(owner.cookie);
  const { connect } = await import('./helpers');
  const c = (await connect(`/api/houses/${id}/ws`, owner.cookie)) as Peer;
  await c.next('welcome');
  const year = Number(today().slice(0, 4));
  const known = [year, year + 1].flatMap((y) => TH_HOLIDAYS[y] ?? []);
  const first = (await state(c)).holidays!;
  expect(first).toEqual(known.map(({ day, name }) => ({ day, name })));
  // one that the house works on stays out
  const [gone] = first;
  if (gone) {
    lv(c, { op: 'hol.del', day: gone.day });
    expect((await state(c)).holidays).toEqual(first.slice(1));
  }
  // a house with holidays of its own in a year keeps those
  await inside(id, (sql) => {
    sql.exec("DELETE FROM kv WHERE k LIKE 'lv:hol:%'");
    sql.exec('DELETE FROM lv_holidays');
    for (const y of [year, year + 1]) sql.exec('INSERT INTO lv_holidays(day, name) VALUES (?, ?)', `${y}-03-09`, 'เอง');
  });
  expect((await state(c)).holidays!.map((h) => h.name)).toEqual(['เอง', 'เอง']);

  const links = await runInDurableObject(stub(id), (o) => {
    const house = o as unknown as { pushPayload(key: string, body: string): { url: string } };
    return ['lv:12', 'lv:inbox', 'lv:x', 'tk:plan:4'].map((key) => house.pushPayload(key, '').url);
  });
  expect(links).toEqual([`/h/${id}?leave=12`, `/h/${id}?leave=inbox`, `/h/${id}`, `/h/${id}?plan=4`]);
});

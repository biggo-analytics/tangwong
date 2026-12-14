import { env, runInDurableObject } from 'cloudflare:test';
import { houseDay, houseDayStart, type SpaceServerMsg, type TableServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup } from './helpers';

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
async function pair() {
  const a = await signup('เจ้าบ้าน');
  const b = await signup('เพื่อน');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  const cb = await open(id, b.cookie);
  const wa = await ca.next('welcome');
  await cb.next('welcome');
  return { a, b, id, ca, cb, wa };
}

it('keeps progress private and ignores presence, near chat, DMs, rooms and rejected actions', async () => {
  const { a, b, ca, cb, id, wa } = await pair();
  expect(wa.journal).toEqual({});
  expect(wa.memberBadges).toEqual({});
  ca.send({ t: 'chat', scope: 'near', text: 'ทักทาย' });
  await ca.next('chat');
  ca.send({ t: 'dm', to: b.uid, text: 'ถึงเพื่อน' });
  await cb.next('dm');
  ca.send({ t: 'ch.add', name: 'ห้อง', members: [] });
  const room = (await ca.next('ch')).channel;
  ca.send({ t: 'chat', scope: 'all', ch: room.id, text: 'ในห้อง' });
  await ca.next('chat');
  ca.send({ t: 'note.add', text: ' ', color: 0 });
  expect((await ca.next('error')).code).toBe('bad_message');
  ca.send({ t: 'event.add', game: 'board', note: '', at: Date.now() - 7_200_000 });
  expect((await ca.next('error')).code).toBe('bad_time');
  expect((await (await open(id, a.cookie)).next('welcome')).journal).toEqual({});
  ca.send({ t: 'chat', scope: 'all', text: 'วันนี้มาเล่นด้วยกัน' });
  const first = (await ca.next('journal')).journal;
  expect(first).toMatchObject({ active: { days: 1 }, earned: { first: houseDay(Date.now()) } });
  ca.send({ t: 'chat', scope: 'all', text: 'อีกครั้ง' });
  await ca.next('chat', (m) => m.msg.text === 'อีกครั้ง');
  expect(ca.msgs.some((m) => m.t === 'journal')).toBe(false);
  ca.send({ t: 'note.add', text: 'คิดถึง', color: 0 });
  expect((await ca.next('journal')).journal).toMatchObject({ active: { days: 1 }, notes: { days: 1 } });
  ca.send({ t: 'music.add', vid: 'aaaaaaaaaa1', title: 'เพลง', channel: 'ช่อง' });
  const j = (await ca.next('journal')).journal;
  expect(j).toMatchObject({ active: { days: 1 }, music: { days: 1 } });
  expect(JSON.stringify(j)).not.toContain('คิดถึง');
  await cb.next('music');
  expect(cb.msgs.some((m) => m.t === 'journal')).toBe(false);
  expect((await (await open(id, b.cookie)).next('welcome')).journal).toEqual({});
  const other = await newHouse(a.cookie);
  expect((await (await open(other.id, a.cookie)).next('welcome')).journal).toEqual({});
});

it('only the house can award badges and only the chosen one is visible, including on reconnect', async () => {
  const { a, b, ca, cb, id } = await pair();
  ca.send({ t: 'journal.pin', badge: 'first', uid: b.uid });
  expect((await ca.next('error')).code).toBe('bad_message');
  ca.send({ t: 'journal.pin', badge: 'hundred' });
  expect((await ca.next('error')).code).toBe('badge_locked');
  await runInDurableObject(stub(id), (_, state) => {
    state.storage.sql.exec(
      'UPDATE members SET joined = ? WHERE uid = ?',
      houseDayStart(houseDay(Date.now()) - 100),
      a.uid,
    );
  });
  ca.send({ t: 'journal.pin', badge: 'hundred' });
  expect(await cb.next('journal.pin')).toEqual({ v: 1, t: 'journal.pin', uid: a.uid, badge: 'hundred' });
  ca.send({ t: 'note.add', text: 'ฝากไว้บนบอร์ด', color: 1 });
  await ca.next('journal');
  ca.send({ t: 'journal.pin', badge: 'first' });
  await cb.next('journal.pin', (m) => m.badge === 'first');
  const late = await (await open(id, b.cookie)).next('welcome');
  expect(late.memberBadges).toEqual({ [a.uid]: 'first' });
  expect(late.journal).toEqual({});
  ca.send({ t: 'journal.pin', badge: null });
  expect((await cb.next('journal.pin')).badge).toBeNull();
  expect((await (await open(id, a.cookie)).next('welcome')).memberBadges).toEqual({});
});

it('limits thanks across tabs, never tells bystanders, and only counts a day once for the recipient', async () => {
  const { a, b, ca, cb, id } = await pair();
  const third = await signup('อีกคน');
  const extra = await open(id, a.cookie);
  await extra.next('welcome');
  for (const to of [a.uid, third.uid]) {
    ca.send({ t: 'journal.thank', to });
    expect((await ca.next('error')).code).toBe('thanks_target');
  }
  await inviteAndJoin(a.cookie, third.cookie, id);
  const cc = await open(id, third.cookie);
  await cc.next('welcome');
  ca.send({ t: 'journal.thank', to: b.uid });
  for (const tab of [ca, extra]) {
    const sent = await tab.next('journal');
    expect(sent.notice).toBe('sent');
    expect(sent.journal.active?.days).toBe(1);
    expect(JSON.stringify(sent)).not.toContain(b.uid);
  }
  const day = houseDay(Date.now());
  expect(await cb.next('journal')).toEqual({
    v: 1,
    t: 'journal',
    journal: { kind: { days: 1, last: day } },
    notice: 'received',
  });
  extra.send({ t: 'journal.thank', to: third.uid });
  expect((await extra.next('error')).code).toBe('thanks_today');
  expect(cc.msgs.some((m) => m.t === 'journal')).toBe(false);
  cc.send({ t: 'journal.thank', to: b.uid });
  expect((await cc.next('journal')).notice).toBe('sent');
  expect((await (await open(id, b.cookie)).next('welcome')).journal).toEqual({ kind: { days: 1, last: day } });
  expect(cb.msgs.some((m) => m.t === 'journal')).toBe(false);
  await runInDurableObject(stub(id), (_, state) => {
    const rows = state.storage.sql
      .exec<{ k: string; v: string }>("SELECT k,v FROM kv WHERE k GLOB 'journal:*'")
      .toArray();
    expect(rows).toHaveLength(3);
    for (const row of rows) for (const u of [a, b, third]) expect(row.v).not.toContain(u.uid);
  });
});

it('allows a fresh day, including for an offline recipient, and delivers the earned badge on reconnect', async () => {
  const a = await signup('สมาชิกหนึ่ง');
  const b = await signup('สมาชิกสอง');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const today = houseDay(Date.now());
  await runInDurableObject(stub(id), (_, state) => {
    const write = (uid: string, data: object) =>
      state.storage.sql.exec('INSERT INTO kv(k,v) VALUES(?,?)', `journal:${uid}`, JSON.stringify(data));
    write(a.uid, {
      lastThanks: today - 1,
      active: { days: 2, last: today - 1 },
      earned: { first: today - 10, thanks: today - 1 },
    });
    write(b.uid, { kind: { days: 2, last: today - 2 } });
  });
  const sender = await open(id, a.cookie);
  await sender.next('welcome');
  sender.send({ t: 'journal.thank', to: b.uid });
  const sent = (await sender.next('journal')).journal;
  expect(sent.active).toEqual({ days: 3, last: today });
  expect(sent.earned?.thanks).toBe(today - 1);
  const receiver = await open(id, b.cookie);
  const back = await receiver.next('welcome');
  expect(back.journal).toEqual({ kind: { days: 3, last: today }, earned: { kind: today } });
  expect(back.memberBadges).toEqual({});
  receiver.send({ t: 'journal.pin', badge: 'kind' });
  expect(await sender.next('journal.pin')).toMatchObject({ uid: b.uid, badge: 'kind' });
});

it('counts a future invitation when someone else accepts, not a self reply or a past event', async () => {
  const { ca, cb } = await pair();
  ca.send({ t: 'event.add', game: 'board', note: '', at: Date.now() - 60_000 });
  const past = (await cb.next('event')).event.id;
  cb.send({ t: 'event.rsvp', id: past, rsvp: 'yes' });
  await cb.next('event');
  expect(cb.msgs.some((m) => m.t === 'journal')).toBe(false);
  ca.send({ t: 'event.add', game: 'board', note: '', at: Date.now() + 3_600_000 });
  const id = (await cb.next('event')).event.id;
  expect((await ca.next('journal')).journal.earned?.host).toBeUndefined();
  ca.send({ t: 'event.rsvp', id, rsvp: 'yes' });
  await cb.next('event');
  expect(ca.msgs.some((m) => m.t === 'journal')).toBe(false);
  cb.send({ t: 'event.rsvp', id, rsvp: 'maybe' });
  expect((await cb.next('journal')).journal.active?.days).toBe(1);
  cb.send({ t: 'event.rsvp', id, rsvp: 'yes' });
  expect((await ca.next('journal')).journal.earned?.host).toBe(houseDay(Date.now()));
});

it('counts starting a table with a friend and draw & guess, just once across games', async () => {
  const { id, a, b, ca, cb, wa } = await pair();
  const xo = wa.tables.find((t) => t.game === 'xo')!;
  const table = (cookie: string) => connect<TableServerMsg<unknown>>(`/api/houses/${id}/tables/${xo.table}/ws`, cookie);
  const ta = await table(a.cookie);
  const tb = await table(b.cookie);
  ta.send({ t: 'sit', seat: 0 });
  tb.send({ t: 'sit', seat: 1 });
  await ca.next('tables', (m) => m.tables.some((t) => t.table === xo.table && t.players.length === 2));
  expect(ca.msgs.some((m) => m.t === 'journal')).toBe(false);
  ta.send({ t: 'start' });
  for (const tab of [ca, cb])
    expect((await tab.next('journal')).journal).toMatchObject({ games: { days: 1 }, active: { days: 1 } });
  ca.send({ t: 'dg.join' });
  cb.send({ t: 'dg.join' });
  await ca.next('dg', (m) => m.game.players.length === 2);
  ca.send({ t: 'dg.start', laps: 1 });
  await ca.next('dg', (m) => m.game.phase === 'draw');
  const j = (await (await open(id, a.cookie)).next('welcome')).journal;
  expect(j?.games?.days).toBe(1);
  expect(j?.active?.days).toBe(1);
});

it('ignores bots and stale table reports even when a previous member rejoins', async () => {
  const { a, b, id, wa } = await pair();
  const report = {
    ...wa.tables.find((t) => t.game === 'xo')!,
    live: true,
    players: [
      { uid: a.uid, name: 'คนเล่น', bot: false },
      { uid: b.uid, name: 'บอท', bot: true },
    ],
  };
  await stub(id).tableUpdate(report, Date.now());
  expect((await (await open(id, a.cookie)).next('welcome')).journal).toEqual({});
  report.players[1]!.bot = false;
  const before = Date.now();
  await stub(id).remove(b.uid, b.uid, false);
  await stub(id).tableUpdate(report, before);
  await inviteAndJoin(a.cookie, b.cookie, id);
  await stub(id).tableUpdate(report, before);
  expect((await (await open(id, b.cookie)).next('welcome')).journal).toEqual({});
  expect((await (await open(id, a.cookie)).next('welcome')).journal).toEqual({});
});

it.each(['leave', 'forget-me', 'kick'])('clears the private journal and displayed badge on %s', async (action) => {
  const { a, b, id, ca, cb } = await pair();
  cb.send({ t: 'note.add', text: 'ฝากไว้', color: 0 });
  await cb.next('journal');
  cb.send({ t: 'journal.pin', badge: 'first' });
  await ca.next('journal.pin');
  const path = action === 'kick' ? `members/${b.uid}/kick` : action;
  expect(
    (await api(`/api/houses/${id}/${path}`, { cookie: action === 'kick' ? a.cookie : b.cookie, body: {} })).status,
  ).toBe(200);
  expect(await ca.next('journal.pin')).toMatchObject({ uid: b.uid, badge: null });
  ca.send({ t: 'journal.thank', to: b.uid });
  expect((await ca.next('error')).code).toBe('thanks_target');
  if (action === 'kick') expect(await stub(id).adminForget(b.uid)).toEqual({ ok: true });
  await runInDurableObject(stub(id), (_, state) => {
    expect(
      state.storage.sql.exec('SELECT k FROM kv WHERE k IN (?, ?)', `journal:${b.uid}`, `badge:${b.uid}`).toArray(),
    ).toEqual([]);
  });
  if (action !== 'kick') {
    await inviteAndJoin(a.cookie, b.cookie, id);
    const back = await (await open(id, b.cookie)).next('welcome');
    expect(back.journal).toEqual({});
    expect(back.memberBadges).toEqual({});
  }
});

import { env, runInDurableObject, SELF } from 'cloudflare:test';
import type { HouseEvent, Note, SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { AccountDO } from '../src/account-do';
import type { BankDO } from '../src/bank-do';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, json, LOOK, newHouse, ORIGIN, signup } from './helpers';

type M = SpaceServerMsg;

describe('privacy: notice and erasure', () => {
  it('the privacy page learns the service name and the contact, which is optional', async () => {
    const about = await json<{ app: string; contact: string | null; idleDays?: number }>(api('/api/about'));
    expect(about.app).toBe('ตั้งวง');
    expect(about.contact).toBeNull();
    expect(about.idleDays).toBeUndefined(); // no house is erased for being idle
  });

  it('a member can leave and erase their chat, notes, events, replies, files and league rows', async () => {
    const a = await signup('เจ้าของ');
    const b = await signup('คนที่จะลบ');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    await ca.next('welcome');
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');

    // A writes things that must stay; B writes things that must go
    ca.send({ t: 'chat', text: 'ของเจ้าของ', scope: 'all' });
    await ca.next('chat');
    ca.send({ t: 'event.add', game: 'pokdeng', at: Date.now() + 3_600_000, note: 'นัดของเจ้าของ' });
    const ownEvent = (await cb.next('event')) as { event: HouseEvent };
    cb.send({ t: 'event.rsvp', id: ownEvent.event.id, rsvp: 'yes' });
    await ca.next('event', (m) => Object.keys(m.event.rsvp).includes(b.uid));
    cb.send({ t: 'chat', text: 'ข้อความของบี', scope: 'all' });
    await ca.next('chat', (m) => m.msg.uid === b.uid);
    cb.send({ t: 'note.add', text: 'โน้ตของบี', color: 1 });
    await ca.next('note');
    cb.send({ t: 'event.add', game: 'dummy', at: Date.now() + 7_200_000, note: 'นัดของบี' });
    await ca.next('event', (m) => m.event.uid === b.uid);
    const upload = await SELF.fetch(`${ORIGIN}/api/houses/${house.id}/files?name=b.txt`, {
      method: 'POST',
      headers: { Cookie: b.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: 'ไฟล์ของบี',
    });
    expect(upload.status).toBe(201);
    const bank = env.BANK.get(env.BANK.idFromName(house.id));
    await bank.recordRound({
      key: 'r1',
      results: [
        { id: a.uid, name: 'เจ้าของ', delta: -10, label: '3 แต้ม' },
        { id: b.uid, name: 'คนที่จะลบ', delta: 10, label: '7 แต้ม' },
      ],
    });

    // the owner cannot erase themselves this way
    expect((await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: a.cookie })).status).toBe(409);
    const r = await json<{ ok: boolean; files: number }>(
      api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: b.cookie }),
    );
    expect(r).toEqual({ ok: true, files: 1 });

    expect(await ca.next('purge')).toMatchObject({ uid: b.uid });
    expect((await ca.next('file.del')).ids).toHaveLength(1);
    expect((await api(`/api/houses/${house.id}`, { cookie: b.cookie })).status).toBe(403);

    await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, state) => {
      const sql = state.storage.sql;
      const count = (q: string) => sql.exec<{ n: number }>(q, b.uid).one().n;
      expect(count('SELECT COUNT(*) AS n FROM chat WHERE uid = ?')).toBe(0);
      expect(count('SELECT COUNT(*) AS n FROM notes WHERE uid = ?')).toBe(0);
      expect(count('SELECT COUNT(*) AS n FROM events WHERE uid = ?')).toBe(0);
      expect(count('SELECT COUNT(*) AS n FROM members WHERE uid = ?')).toBe(0);
      expect(count("SELECT COUNT(*) AS n FROM events WHERE rsvp LIKE '%' || ? || '%'")).toBe(0);
      // what the owner wrote is untouched
      expect(sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM chat WHERE text = 'ของเจ้าของ'").one().n).toBe(1);
      expect(sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM events WHERE note = 'นัดของเจ้าของ'").one().n).toBe(1);
    });
    expect((await env.FILES.get(env.FILES.idFromName(house.id)).list()).files).toHaveLength(0);
    await runInDurableObject(bank, (_o: BankDO, state) => {
      const sql = state.storage.sql;
      expect(sql.exec('SELECT COUNT(*) AS n FROM stats WHERE uid = ?', b.uid).one().n).toBe(0);
      expect(sql.exec('SELECT COUNT(*) AS n FROM daily WHERE uid = ?', b.uid).one().n).toBe(0);
      expect(sql.exec('SELECT COUNT(*) AS n FROM stats WHERE uid = ?', a.uid).one().n).toBe(1);
    });
    expect((await bank.audit()).sum).toBe(0);

    // a fresh welcome carries none of it
    const again = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    const w = (await again.next('welcome')) as { chat: { uid: string }[]; notes: Note[]; events: HouseEvent[] };
    expect(w.chat.some((c) => c.uid === b.uid)).toBe(false);
    expect(w.notes.some((n) => n.uid === b.uid)).toBe(false);
    expect(w.events.some((e) => e.uid === b.uid || b.uid in e.rsvp)).toBe(false);
  });

  it('deleting the account removes linked sign-ins and the saved profile, and signs out', async () => {
    const a = await signup('มีบัญชี');
    const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
    await accounts.resolve({
      key: 'k-test-identity',
      provider: 'google',
      current: { uid: a.uid, name: 'มีบัญชี', look: LOOK },
      fresh: { uid: 'unused', name: 'x' },
    });
    await accounts.saveProfile(a.uid, 'มีบัญชี', LOOK);

    expect((await api('/api/me/delete', { body: {} })).status).toBe(401);
    const res = await api('/api/me/delete', { body: {}, cookie: a.cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/Max-Age=0/);
    await runInDurableObject(accounts, (_o: AccountDO, state) => {
      const sql = state.storage.sql;
      expect(sql.exec('SELECT COUNT(*) AS n FROM identities WHERE uid = ?', a.uid).one().n).toBe(0);
      expect(sql.exec('SELECT COUNT(*) AS n FROM profiles WHERE uid = ?', a.uid).one().n).toBe(0);
    });
  });
});

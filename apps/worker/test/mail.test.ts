import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { MAIL_AGAIN_MS, MAIL_CODE_MS, MAIL_CODE_TRIES, MAIL_DEFAULT, type MailSettings } from '@tangwong/protocol/mail';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountDO } from '../src/account-do';
import type { DirectoryDO } from '../src/directory-do';
import { HouseMail, type HouseMailHost } from '../src/house-mail';
import { FAILED, type MailDraft, mailDomain, renderMail, whyFailed } from '../src/mail';
import { CODES_PER_DAY, HOLD_MS, MAIL_PER_DAY, MailOffice, NOTICES_PER_DAY } from '../src/mail-office';
import type { SpaceDO } from '../src/space-do';
import { api, inviteAndJoin, json, newHouse, ORIGIN, sameDay, signup, waitFor } from './helpers';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TABLES = ['mail_box', 'mail_code', 'mail_out', 'mail_count', 'mail_state', 'mail_fake'];
const admin = { Authorization: 'Bearer admin-test-token-that-is-long-enough-0123456789' };

type Sent = { subject: string; html: string; text: string; headers: Record<string, string> };
type Waiting = { id: string; due: number | null; tries: number; mail: string };

const office = () => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('mail'));
/** The office from the inside, for what no request reaches: its clock and its queue. */
const inside = <T>(fn: (mail: MailOffice, state: DurableObjectState) => T | Promise<T>): Promise<T> =>
  runInDurableObject(office(), (o: AccountDO, state) => fn((o as unknown as { mail: MailOffice }).mail, state));
const rows = <T>(query: string, ...args: (string | number)[]) =>
  inside(
    (_m, state) => state.storage.sql.exec<Record<string, SqlStorageValue>>(query, ...args).toArray() as unknown as T[],
  );
const queue = () => rows<Waiting>('SELECT id, due, tries, mail FROM mail_out ORDER BY seq');
/** Another office over the same tables, with other settings or a stand-in for Cloudflare's service. */
const officeWith = <T>(over: Partial<Env>, fn: (mail: MailOffice, state: DurableObjectState) => T | Promise<T>) =>
  inside((_m, state) => fn(new MailOffice(state, { ...env, ...over } as Env), state));

const mailsTo = async (to: string) =>
  (await json<{ mails: Sent[] }>(api(`/api/e2e/mail?to=${encodeURIComponent(to)}`))).mails;
const subjects = async (to: string) => (await mailsTo(to)).map((mail) => mail.subject);
const codeFor = async (to: string) => /\d{6}/.exec((await mailsTo(to))[0]!.subject)![0];
const settings = (cookie: string) => json<MailSettings>(api('/api/me/email', { cookie }));
const post = (cookie: string, path = '', body: unknown = {}) => api(`/api/me/email${path}`, { cookie, body });
const refused = async (res: Response | Promise<Response>) => {
  const answer = await res;
  return [answer.status, ((await answer.json()) as { error: string }).error];
};
/** Everything that waits goes out now, whatever its time. */
const sendAll = () =>
  inside(async (mail, state) => {
    state.storage.sql.exec('UPDATE mail_out SET due = 0 WHERE due IS NOT NULL');
    await mail.alarm();
  });

let people = 0;
/** Somebody with a confirmed address. */
async function person(name: string) {
  const who = await signup(name);
  const address = `person${++people}@example.test`;
  expect((await post(who.cookie, '', { address })).status).toBe(200);
  expect((await post(who.cookie, '/confirm', { code: await codeFor(address) })).status).toBe(200);
  return { ...who, address };
}
/** A box without the round of codes, for the queue. */
const box = (uid: string, address: string) =>
  inside((_m, state) => {
    state.storage.sql.exec(
      "INSERT OR REPLACE INTO mail_box(uid, ref, reporter, address, at, topics, quiet) VALUES (?, ?, ?, ?, 0, '{}', '[]')",
      uid,
      uid.padEnd(20, '0').slice(0, 20),
      `reporter-${uid}`,
      address,
    );
  });
const draft = (over: Partial<MailDraft> = {}): MailDraft => ({
  id: 'one',
  about: 'house',
  subject: 'หัวเรื่อง',
  title: 'หัวข้อ',
  lines: ['เนื้อหา'],
  ...over,
});

beforeEach(async () => {
  await sameDay();
  await inside(async (_m, state) => {
    for (const table of TABLES) state.storage.sql.exec(`DELETE FROM ${table}`);
    await state.storage.deleteAlarm();
  });
}, 15_000);
afterEach(() => vi.restoreAllMocks());

describe('an address', () => {
  it('is confirmed with a code that works once, and is shown to nobody else', async () => {
    expect((await SELF.fetch(`${ORIGIN}/api/me/email`)).status).toBe(401);
    const { cookie, uid } = await signup('มีอีเมล');
    expect(await settings(cookie)).toEqual({ on: true, address: null, topics: MAIL_DEFAULT, quiet: [] });
    expect(await refused(post(cookie, '', { address: 'ไม่ใช่อีเมล' }))).toEqual([400, 'bad_address']);
    const asked = await json<MailSettings>(post(cookie, '', { address: ' Someone@Example.TEST ' }));
    expect(asked.address).toBeNull();
    expect(asked.pending?.address).toBe('Someone@example.test');
    expect(await refused(post(cookie, '', { address: 'other@example.test' }))).toEqual([429, 'mail_wait']);

    const code = await codeFor('Someone@example.test');
    // the store has a keyed proof, not the code
    expect(JSON.stringify(await rows('SELECT * FROM mail_code'))).not.toContain(code);
    expect(await refused(post(cookie, '/confirm', { code: '12345' }))).toEqual([400, 'bad_code']);
    const wrong = code === '000000' ? '000001' : '000000';
    expect(await refused(post(cookie, '/confirm', { code: wrong }))).toEqual([400, 'mail_code_wrong']);
    const mine = await json<MailSettings>(post(cookie, '/confirm', { code }));
    expect(mine).toEqual({ on: true, address: 'Someone@example.test', topics: MAIL_DEFAULT, quiet: [] });
    expect(await refused(post(cookie, '/confirm', { code }))).toEqual([409, 'mail_code_old']);

    const other = await signup('คนอื่น');
    expect((await settings(other.cookie)).address).toBeNull();
    expect(uid).not.toBe(other.uid);
  });

  it('needs a new code after five wrong ones, after a quarter of an hour and for another address', async () => {
    const at = Date.UTC(2030, 0, 1, 3);
    await inside(async (mail) => {
      expect(await mail.ask('ua', 'a@example.test', at)).toEqual({ ok: true });
      const code = /\d{6}/.exec(mail.fake('a@example.test')[0]!.subject)![0];
      const wrong = code === '000000' ? '000001' : '000000';
      for (let i = 1; i < MAIL_CODE_TRIES; i++)
        expect(await mail.confirm('ua', wrong, at)).toEqual({ ok: false, code: 'mail_code_wrong' });
      expect(await mail.confirm('ua', wrong, at)).toEqual({ ok: false, code: 'mail_code_old' });
      expect(await mail.confirm('ua', code, at)).toEqual({ ok: false, code: 'mail_code_old' });

      const later = at + MAIL_AGAIN_MS;
      expect(await mail.ask('ua', 'b@example.test', later)).toEqual({ ok: true });
      expect(await mail.confirm('ua', code, later)).toEqual({ ok: false, code: 'mail_code_wrong' });
      const second = /\d{6}/.exec(mail.fake('b@example.test')[0]!.subject)![0];
      expect(await mail.confirm('ua', second, later + MAIL_CODE_MS)).toEqual({ ok: false, code: 'mail_code_old' });
      expect(await mail.confirm('ua', second, later + MAIL_CODE_MS - 1)).toEqual({ ok: true });
      expect(mail.settings('ua').address).toBe('b@example.test');
    });
  });

  it('limits the codes one person asks for and the codes one address is sent', async () => {
    const at = Date.UTC(2030, 0, 1, 3);
    const many = { ok: false, code: 'mail_many' };
    await inside(async (mail) => {
      for (let i = 0; i < CODES_PER_DAY; i++)
        expect(await mail.ask('uone', `a${i}@example.test`, at + i * MAIL_AGAIN_MS)).toEqual({ ok: true });
      expect(await mail.ask('uone', 'more@example.test', at + HOUR)).toEqual(many);
      expect(await mail.ask('uone', 'more@example.test', at + DAY)).toEqual({ ok: true });
      // five different people type somebody else's address, in any case
      for (let i = 0; i < CODES_PER_DAY; i++)
        expect(await mail.ask(`u${i}`, i % 2 ? 'Target@example.test' : 'target@EXAMPLE.test', at)).toEqual({
          ok: true,
        });
      expect(await mail.ask('ulast', 'target@example.test', at)).toEqual(many);
      expect(await mail.ask('ulast', 'free@example.test', at)).toEqual({ ok: true });
    });
  });

  it('moves only after the new one is confirmed, and the old one hears about it', async () => {
    const who = await person('ย้ายอีเมล');
    await post(who.cookie, '/topics', { topics: { report: false } });
    const before = (await rows<{ ref: string }>('SELECT ref FROM mail_box WHERE uid = ?', who.uid))[0]!.ref;
    expect((await post(who.cookie, '', { address: 'new@example.test' })).status).toBe(200);
    expect((await settings(who.cookie)).address).toBe(who.address);
    expect((await post(who.cookie, '/confirm', { code: await codeFor('new@example.test') })).status).toBe(200);
    expect(await settings(who.cookie)).toMatchObject({ address: 'new@example.test', topics: { report: false } });
    expect((await subjects(who.address))[0]).toContain('เปลี่ยนอีเมล');
    // links in mails to the old address stop nothing any more
    const after = (await rows<{ ref: string }>('SELECT ref FROM mail_box WHERE uid = ?', who.uid))[0]!.ref;
    expect(after).not.toBe(before);
  });

  it('says when a mail cannot reach it, and lets the person try again at once', async () => {
    const { cookie } = await signup('พิมพ์ผิด');
    expect(await refused(post(cookie, '', { address: 'gone@example.test' }))).toEqual([400, 'mail_address']);
    expect(await refused(post(cookie, '', { address: 'busy@example.test' }))).toEqual([503, 'mail_failed']);
    expect((await post(cookie, '', { address: 'fine@example.test' })).status).toBe(200);
  });

  it('is offered from a linked Google sign-in, but still has to be confirmed', async () => {
    const { cookie, uid } = await signup('มี Google');
    const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
    await runInDurableObject(accounts, (_o: AccountDO, state) => {
      state.storage.sql.exec(
        "INSERT INTO identities(k, provider, uid, at, label, email) VALUES ('key', 'google', ?, 1, 'ฉัน', 'mine@example.test')",
        uid,
      );
    });
    const mine = await settings(cookie);
    expect(mine).toMatchObject({ address: null, suggest: 'mine@example.test' });
    expect(await rows('SELECT uid FROM mail_box WHERE uid = ?', uid)).toEqual([]);
  });

  it('goes with everything that waits for it, and with the account after one last mail', async () => {
    const who = await person('ลบอีเมล');
    await inside((mail) => mail.post(null, [{ uid: who.uid, draft: draft() }]));
    expect(await queue()).toHaveLength(1);
    expect(await json<MailSettings>(post(who.cookie, '/remove'))).toMatchObject({ address: null });
    expect(
      await rows('SELECT uid FROM mail_box UNION SELECT uid FROM mail_code UNION SELECT uid FROM mail_out'),
    ).toEqual([]);
    expect(await refused(post(who.cookie, '/test'))).toEqual([409, 'mail_none']);
    expect(await refused(post(who.cookie, '/topics', { topics: { house: false } }))).toEqual([409, 'mail_none']);

    const leaver = await person('ลบบัญชี');
    expect((await api('/api/me/delete', { cookie: leaver.cookie, body: {} })).status).toBe(200);
    expect((await subjects(leaver.address))[0]).toContain('ลบบัญชี');
    expect(await rows('SELECT uid FROM mail_box')).toEqual([]);
    // somebody without an address leaves without a mail
    const quiet = await signup('ไม่มีอีเมล');
    expect((await api('/api/me/delete', { cookie: quiet.cookie, body: {} })).status).toBe(200);
  });
});

describe('what somebody takes mail about', () => {
  it('keeps a switch for each topic and for each house', async () => {
    const { cookie } = await person('เลือกเรื่อง');
    const choose = (body: unknown) => json<MailSettings>(post(cookie, '/topics', body));
    expect((await choose({ topics: { house: false } })).topics).toEqual({ ...MAIL_DEFAULT, house: false });
    expect((await choose({ house: { id: 'abcdefghij', on: false } })).quiet).toEqual(['abcdefghij']);
    expect((await choose({ house: { id: 'abcdefghij', on: true } })).quiet).toEqual([]);
    expect((await choose({ topics: { house: true } })).topics).toEqual(MAIL_DEFAULT);
    expect((await post(cookie, '/topics', { topics: { unknown: true } })).status).toBe(400);
    expect((await post(cookie, '/topics', { house: { id: 'x', on: false } })).status).toBe(400);
    await box('ua', 'a@example.test');
    await inside((mail) => {
      for (let i = 0; i < 60; i++)
        mail.choose('ua', { house: { id: `house${String(i).padStart(5, '0')}`, on: false } });
      expect(mail.settings('ua').quiet).toHaveLength(50);
      expect(mail.settings('ua').quiet.at(-1)).toBe('house00059');
    });
  });

  it('stops one topic from the link in a mail, and only when the button is pressed', async () => {
    const who = await person('หยุดรับ');
    await inside((mail) => mail.post('abcdefghij', [{ uid: who.uid, draft: draft() }]));
    await sendAll();
    const mail = (await mailsTo(who.address))[0]!;
    const link = /https:\/\/tangwong\.test\/api\/mail\/off\?k=\S+/.exec(mail.text)![0];
    expect(mail.html).toContain(link.replaceAll('&', '&amp;'));
    // The button of a mail program has the same link on the address without a bot rule. The calls below stay on the test
    // host: with the test switches on, the Worker answers 500 on any other.
    expect(mail.headers['List-Unsubscribe']).toBe(`<${link.replace('https://tangwong.test', env.FEED_ORIGIN)}>`);
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');

    const page = await SELF.fetch(link);
    expect(page.status).toBe(200);
    expect(page.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(await page.text()).toContain('<form method="post">');
    expect((await settings(who.cookie)).topics.house).toBe(true);

    // a mail program sends this by itself: no cookie, no Origin, one of two form types
    const click = (address: string, type = 'application/x-www-form-urlencoded', body = 'List-Unsubscribe=One-Click') =>
      SELF.fetch(address, { method: 'POST', headers: { 'Content-Type': type }, body });
    expect((await click(link, 'application/json', '{}')).status).toBe(400);
    const changed = link.replace('.house.', '.report.');
    expect((await click(changed)).status).toBe(404);
    expect((await SELF.fetch(changed)).status).toBe(404);
    expect((await SELF.fetch(`${ORIGIN}/api/mail/off`)).status).toBe(404);
    expect((await settings(who.cookie)).topics).toEqual(MAIL_DEFAULT);
    expect((await click(link)).status).toBe(200);
    expect((await settings(who.cookie)).topics).toEqual({ ...MAIL_DEFAULT, house: false });
    const parts = '--x\r\nContent-Disposition: form-data; name="List-Unsubscribe"\r\n\r\nOne-Click\r\n--x--\r\n';
    expect((await click(link, 'multipart/form-data; boundary=x', parts)).status).toBe(200);

    // the address was removed since: the same answer, and nothing to change
    await post(who.cookie, '/remove');
    expect((await click(link)).status).toBe(200);
    expect(await rows('SELECT uid FROM mail_box')).toEqual([]);
  });

  it('tries the address on request, five times a day, and marks one that sends mail back', async () => {
    const who = await person('ลองส่ง');
    for (let i = 0; i < CODES_PER_DAY; i++) expect((await post(who.cookie, '/test')).status).toBe(200);
    expect((await subjects(who.address))[0]).toContain('ลองส่ง');
    expect(await refused(post(who.cookie, '/test'))).toEqual([429, 'mail_many']);

    await inside((_m, state) => {
      state.storage.sql.exec('DELETE FROM mail_count');
      state.storage.sql.exec("UPDATE mail_box SET address = 'gone@example.test'");
    });
    expect(await refused(post(who.cookie, '/test'))).toEqual([400, 'mail_address']);
    expect((await settings(who.cookie)).trouble).toBe(true);
    await inside((mail) => mail.post(null, [{ uid: who.uid, draft: draft() }]));
    expect(await queue()).toEqual([]);
    // confirming an address again clears it
    expect((await post(who.cookie, '', { address: who.address })).status).toBe(200);
    expect((await post(who.cookie, '/confirm', { code: await codeFor(who.address) })).status).toBe(200);
    expect((await settings(who.cookie)).trouble).toBeUndefined();
  });
});

describe('the queue', () => {
  const at = Date.UTC(2030, 0, 1, 3);
  beforeEach(() => box('ua', 'a@example.test'));

  it('sends a notice once, a moment later, and a newer one of its thread takes its place', async () => {
    await inside(async (mail) => {
      await mail.post(null, [{ uid: 'ua', draft: draft({ id: '1', thread: 't', subject: 'เก่า' }) }], at);
      await mail.post(null, [{ uid: 'ua', draft: draft({ id: '2', thread: 't', subject: 'ใหม่' }) }], at + 1000);
      await mail.post(null, [{ uid: 'nobody', draft: draft({ id: '3' }) }], at);
      await mail.alarm(at + HOLD_MS);
      expect(mail.fake('a@example.test')).toEqual([]);
      await mail.alarm(at + 1000 + HOLD_MS);
      expect(mail.fake('a@example.test').map((m) => m.subject)).toEqual(['ใหม่']);
      // handed over once more, and a later one of the same thread after the first went out
      await mail.post(null, [{ uid: 'ua', draft: draft({ id: '2', thread: 't' }) }], at + HOUR);
      await mail.post(null, [{ uid: 'ua', draft: draft({ id: '4', thread: 't', subject: 'หลังสุด' }) }], at + HOUR);
      await mail.alarm(at + 2 * HOUR);
      expect(mail.fake('a@example.test').map((m) => m.subject)).toEqual(['หลังสุด', 'ใหม่']);
    });
    // what was in it is gone, its id stays for three days
    expect((await queue()).map(({ id, due, mail }) => ({ id, due, mail }))).toEqual([
      { id: '2', due: null, mail: '' },
      { id: '4', due: null, mail: '' },
    ]);
    await inside((mail) => mail.alarm(at + 4 * DAY));
    expect(await queue()).toEqual([]);
  });

  it('asks the box at the last moment: a switch, a quiet house, the address and the time may have changed', async () => {
    const waiting = [
      draft({ id: 'topic', about: 'report' }),
      draft({ id: 'quiet' }),
      draft({ id: 'late', until: at + 1000 }),
      draft({ id: 'safe', about: 'account', rank: 0 }),
    ];
    await inside(async (mail) => {
      await mail.post(
        'abcdefghij',
        waiting.map((one) => ({ uid: 'ua', draft: one })),
        at,
      );
      await mail.post(null, [{ uid: 'ua', draft: draft({ id: 'over', until: at }) }], at);
      mail.choose('ua', { topics: { report: false }, house: { id: 'abcdefghij', on: false } });
      await mail.alarm(at + HOLD_MS);
      // only the news about the account itself has no switch
      expect(mail.fake('a@example.test')).toHaveLength(1);
      expect(mail.state(at).waiting).toBe(0);
      // and none of the others is even taken in now
      await mail.post('abcdefghij', [{ uid: 'ua', draft: draft({ id: 'again' }) }], at);
      expect(mail.state(at).waiting).toBe(0);
      expect(mail.stop('nobodysreference0000', 'house')).toBe(false);
    });
  });

  it('tries again for a day while the service is busy, later each time', async () => {
    await box('ub', 'busy@example.test');
    const waits: number[] = [];
    await inside(async (mail, state) => {
      const due = () =>
        state.storage.sql.exec<{ due: number | null }>("SELECT due FROM mail_out WHERE uid = 'ub'").one();
      await mail.post(null, [{ uid: 'ub', draft: draft({ rank: 0 }) }], at);
      for (let now = at; ; ) {
        await mail.alarm(now);
        const next = due().due;
        if (next === null) break;
        waits.push((next - now) / MINUTE);
        now = next;
      }
      expect(await state.storage.getAlarm()).not.toBeNull();
    });
    expect(waits).toEqual([1, 5, 30, 120, 360, 720]);
    expect((await queue())[0]).toMatchObject({ due: null, mail: '' });
  });

  it('writes nothing more to an address that sends mail back', async () => {
    await box('ub', 'gone@example.test');
    await inside(async (mail) => {
      await mail.post(
        null,
        ['1', '2'].map((id) => ({ uid: 'ub', draft: draft({ id, rank: 0 }) })),
        at,
      );
      await mail.alarm(at);
      expect(mail.settings('ub').trouble).toBe(true);
      expect(mail.state(at)).toMatchObject({ waiting: 0, trouble: { code: 'E_RECIPIENT_SUPPRESSED' } });
    });
    expect(await rows("SELECT n FROM mail_count WHERE k = 'failed'")).toEqual([{ n: 1 }]);
  });

  it('leaves a part of the day to whatever somebody waits for', async () => {
    await officeWith({ MAIL_PER_DAY: '10' }, async (mail, state) => {
      const day = new Date(at).toISOString().slice(0, 10);
      const sent = (n: number) =>
        state.storage.sql.exec("INSERT OR REPLACE INTO mail_count(day, k, n) VALUES (?, 'sent', ?)", day, n);
      const left = () => mail.state(at).waiting;
      await mail.post(
        null,
        ([0, 1, 2] as const).map((rank) => ({ uid: 'ua', draft: draft({ id: `r${rank}`, rank }) })),
        at,
      );
      sent(10);
      await mail.alarm(at + HOLD_MS);
      expect(left()).toBe(3);
      sent(9);
      await mail.alarm(at + HOLD_MS + HOUR);
      expect(left()).toBe(2);
      sent(8);
      await mail.alarm(at + HOLD_MS + 2 * HOUR);
      expect(left()).toBe(1);
      sent(6);
      await mail.alarm(at + HOLD_MS + 3 * HOUR);
      expect(left()).toBe(0);
      expect(mail.state(at).most).toBe(10);
    });
    // waiting for room is not one of the tries
    expect((await queue()).map((row) => row.tries)).toEqual([0, 0, 0]);
    for (const most of ['', '0', '-5', 'many'])
      await officeWith({ MAIL_PER_DAY: most }, (mail) => expect(mail.state().most).toBe(MAIL_PER_DAY));
  });

  it('sends one person no more than a set number a day, and twenty at a time', async () => {
    const posts = Array.from({ length: NOTICES_PER_DAY + 2 }, (_, i) => ({
      uid: 'ua',
      draft: draft({ id: `n${i}`, rank: 0 }),
    }));
    await inside(async (mail, state) => {
      await mail.post(null, posts, at);
      await mail.alarm(at);
      expect(mail.state(at).waiting).toBe(NOTICES_PER_DAY + 2 - 20);
      // the rest does not wait for anything
      expect(await state.storage.getAlarm()).toBe(at + 1000);
      await mail.alarm(at);
      await mail.alarm(at);
      expect(mail.state(at).waiting).toBe(0);
    });
    expect(await rows('SELECT COUNT(*) AS n FROM mail_fake')).toEqual([{ n: NOTICES_PER_DAY }]);
    // the numbers of people go with the day, the site's own two stay for a while
    await inside((mail) => mail.alarm(at + DAY));
    expect(await rows('SELECT DISTINCT k FROM mail_count')).toEqual([{ k: 'sent' }]);
    await inside((mail) => mail.alarm(at + 40 * DAY));
    expect(await rows('SELECT k FROM mail_count')).toEqual([]);
  });
});

describe("Cloudflare's service", () => {
  const refusal = (code?: string) => Object.assign(new Error('refused'), code ? { code } : {});

  it('gets the whole mail, and nobody else gets the address', async () => {
    const at = Date.UTC(2030, 0, 1, 3);
    const got: unknown[] = [];
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await box('ua', 'a@example.test');
    let fail: Error | null = null;
    const EMAIL = {
      send: async (mail: unknown) => {
        if (fail) throw fail;
        got.push(mail);
        return { messageId: 'x' };
      },
    } as unknown as SendEmail;
    await officeWith({ E2E_FAKE_MAIL: undefined, EMAIL }, async (mail, state) => {
      const send = async (id: string, now: number) => {
        await mail.post(null, [{ uid: 'ua', draft: draft({ id, rank: 0 }) }], now);
        await mail.alarm(now);
      };
      await send('1', at);
      expect(got).toHaveLength(1);
      expect(got[0]).toMatchObject({
        to: 'a@example.test',
        from: { email: 'noreply@tangwong.test', name: env.APP_NAME },
        subject: 'หัวเรื่อง',
        headers: { 'Auto-Submitted': 'auto-generated', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      expect(mail.fake('a@example.test')).toEqual([]);

      // this site may not send yet: everything waits an hour, and only one mail finds that out
      fail = refusal('E_SENDER_NOT_VERIFIED');
      await mail.post(null, [{ uid: 'ua', draft: draft({ id: '2', rank: 0 }) }], at);
      await send('3', at);
      expect(mail.state(at)).toMatchObject({
        waiting: 2,
        paused: at + HOUR,
        trouble: { code: 'E_SENDER_NOT_VERIFIED' },
      });
      fail = null;
      await mail.alarm(at + HOUR - 1);
      expect(got).toHaveLength(1);
      await mail.alarm(at + HOUR);
      expect(got).toHaveLength(3);
      expect(mail.state(at + HOUR)).toMatchObject({ waiting: 0, paused: null });

      // a mail that the service finds wrong is not tried again, and is not held against the address
      fail = refusal('E_HEADER_NOT_ALLOWED');
      await send('4', at + 2 * HOUR);
      expect(mail.state(at)).toMatchObject({ waiting: 0 });
      expect(mail.settings('ua').trouble).toBeUndefined();
      fail = refusal('E_VALIDATION_ERROR');
      expect(await mail.ask('ub', 'typo@example.test', at)).toEqual({ ok: false, code: 'mail_address' });
      expect(await state.storage.getAlarm()).not.toBeNull();
    });
    const lines = log.mock.calls.flat().join('\n');
    expect(lines).toContain('mail_failed');
    expect(lines).not.toContain('example.test');
  });

  it('is asked again only when that can help', () => {
    const kinds: [string | undefined, number][] = [
      ['E_DAILY_LIMIT_EXCEEDED', FAILED.quota],
      ['E_RATE_LIMIT_EXCEEDED', FAILED.busy],
      ['E_DELIVERY_FAILED', FAILED.busy],
      ['E_RECIPIENT_SUPPRESSED', FAILED.address],
      ['E_RECIPIENT_PLAN_RESTRICTED', FAILED.setup],
      ['E_CONTENT_TOO_LARGE', FAILED.content],
      ['not a code', FAILED.busy],
      [undefined, FAILED.busy],
    ];
    for (const [code, kind] of kinds) expect(whyFailed(refusal(code)).kind).toBe(kind);
    expect(whyFailed(new TypeError('x'))).toEqual({ kind: FAILED.content, code: 'type_error' });
    expect(whyFailed('x')).toEqual({ kind: FAILED.busy, code: 'unreachable' });
  });

  it('is left alone while the site has no domain for it', async () => {
    const EMAIL = {} as SendEmail;
    expect(mailDomain({ ...env, MAIL_DOMAIN: ' TangWong.Test ' } as Env)).toBe('tangwong.test');
    for (const MAIL_DOMAIN of [undefined, '', 'nodot', 'https://a.test', 'a.test/x', '-a.test', 'a..test'])
      expect(mailDomain({ ...env, MAIL_DOMAIN } as Env)).toBeNull();
    expect(mailDomain({ ...env, E2E_FAKE_MAIL: undefined, EMAIL } as Env)).toBe('tangwong.test');
    expect(mailDomain({ ...env, E2E_FAKE_MAIL: undefined, EMAIL: undefined } as unknown as Env)).toBeNull();
    await box('ua', 'a@example.test');
    await officeWith({ MAIL_DOMAIN: undefined }, async (mail) => {
      const off = { ok: false, code: 'mail_off' };
      expect(mail.settings('ua')).toMatchObject({ on: false, address: 'a@example.test' });
      expect(await mail.ask('ub', 'b@example.test')).toEqual(off);
      expect(await mail.test('ua')).toEqual(off);
      await mail.post(null, [{ uid: 'ua', draft: draft() }]);
      expect(mail.state()).toMatchObject({ on: false, waiting: 0, people: 1 });
      await mail.farewell('ua');
      expect(mail.fake('a@example.test')).toEqual([]);
      expect(mail.state().people).toBe(0);
    });
  });
});

describe('news from a house and from the site', () => {
  /** The newest mail to an address, once it is about this. */
  const arrives = (to: string, about: string) =>
    waitFor(async () => {
      await sendAll();
      const newest = (await mailsTo(to))[0];
      return newest?.subject.includes(about) ? newest : undefined;
    }, 8000);

  it('tells the people it concerns about rights, a removal and the end of a house', async () => {
    const owner = await person('เจ้าของ');
    const member = await person('สมาชิก');
    const silent = await signup('ไม่มีอีเมล');
    const house = await newHouse(owner.cookie, 'บ้าน <b>ทดสอบ</b>');
    const path = `/api/houses/${house.id}`;
    for (const who of [member, silent]) await inviteAndJoin(owner.cookie, who.cookie, house.id);
    const act = async (cookie: string, route: string, body: unknown = {}) =>
      expect((await api(path + route, { cookie, body })).status).toBe(200);

    await act(owner.cookie, `/members/${member.uid}/co-owner`, { on: true });
    const first = await arrives(member.address, 'เจ้าของร่วม');
    expect(first.html).toContain('&lt;b&gt;ทดสอบ&lt;/b&gt;');
    expect(first.html).toContain(`https://tangwong.test/h/${house.id}`);

    await act(owner.cookie, '/transfer', { to: member.uid });
    await arrives(member.address, 'คุณเป็นเจ้าของบ้าน');
    await arrives(owner.address, 'โอนบ้าน');

    await act(member.cookie, `/members/${owner.uid}/kick`);
    await arrives(owner.address, 'ถูกนำออก');

    const before = await subjects(owner.address);
    await act(member.cookie, '/delete', { name: house.name });
    await arrives(member.address, 'ถูกลบแล้ว');
    // somebody who was removed hears nothing more from that house
    expect(await subjects(owner.address)).toEqual(before);
  });

  it('keeps a notice in the house until the office has it', async () => {
    const owner = await signup('เจ้าของ');
    const house = await newHouse(owner.cookie);
    await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), async (_o: SpaceDO, state) => {
      let now = Date.UTC(2030, 0, 1);
      let down = true;
      const got: { house: string; notices: { uid: string; draft: MailDraft }[] }[] = [];
      const work: Promise<unknown>[] = [];
      const host: HouseMailHost = {
        sql: state.storage.sql,
        env,
        now: () => now,
        house: () => ({ id: 'abcdefghij', name: 'บ้าน' }),
        post: async (id, notices) => {
          if (down) throw new Error('unreachable');
          got.push({ house: id, notices });
        },
        later: (promise) => void work.push(promise),
        wake: vi.fn(),
      };
      const mail = new HouseMail(host);
      mail.send(['ua', 'ub', 'ua'], draft({ id: 'x', thread: 't' }));
      mail.send([], draft());
      await Promise.all(work);
      expect(got).toEqual([]);
      expect(mail.deadline()).toBe(now + MINUTE);
      // not before its time
      down = false;
      await mail.flush();
      expect(got).toEqual([]);
      now += MINUTE;
      mail.forget('ub');
      await mail.flush();
      expect(got).toEqual([
        {
          house: 'abcdefghij',
          notices: [{ uid: 'ua', draft: { ...draft(), id: 'abcdefghij:x', thread: 'abcdefghij:t', place: 'บ้าน' } }],
        },
      ]);
      expect(mail.deadline()).toBeNull();
      // given up after a day
      down = true;
      mail.send(['ua'], draft());
      await work.at(-1);
      for (let next = mail.deadline(); next !== null; next = mail.deadline()) {
        now = next;
        await mail.flush();
      }
      expect(now - Date.UTC(2030, 0, 1)).toBeLessThan(DAY + HOUR);
      expect(got).toHaveLength(1);
      // a site that sends no mail writes nothing down
      const off = new HouseMail({ ...host, env: { ...env, MAIL_DOMAIN: undefined } as Env });
      off.send(['ua'], draft());
      expect(off.on).toBe(false);
      new HouseMail({ ...host, house: () => null }).send(['ua'], draft());
      expect(mail.deadline()).toBeNull();
    });
  });

  it('erases what waits when a house or one person in it is erased', async () => {
    await box('ua', 'a@example.test');
    await box('ub', 'b@example.test');
    const fill = () =>
      inside(async (mail) => {
        for (const uid of ['ua', 'ub'])
          for (const house of ['aaaaaaaaaa', 'bbbbbbbbbb'])
            await mail.post(house, [{ uid, draft: draft({ id: `${house}:1` }) }]);
      });
    const left = () => rows<{ uid: string; house: string }>('SELECT uid, house FROM mail_out ORDER BY uid, house');
    await fill();
    await office().mailDrop('aaaaaaaaaa', 'ua');
    expect(await left()).toHaveLength(3);
    await office().mailDrop('aaaaaaaaaa');
    expect(await left()).toEqual([
      { uid: 'ua', house: 'bbbbbbbbbb' },
      { uid: 'ub', house: 'bbbbbbbbbb' },
    ]);
  });

  it('answers a problem report by mail, without naming the reporter anywhere else', async () => {
    const who = await person('ผู้แจ้ง');
    const close = async (body: unknown, about: string) => {
      const { id } = await json<{ id: string }>(
        api('/api/reports', { cookie: who.cookie, body: { category: 'bug', message: 'เปิดประตูไม่ได้' } }),
      );
      expect((await api(`/api/admin/reports/${id}/close`, { headers: admin, body })).status).toBe(200);
      return { id, mail: await arrives(who.address, about) };
    };
    const { id, mail } = await close({ status: 'fixed', reply: 'แก้แล้วในรุ่นวันนี้' }, 'เรื่องที่คุณแจ้งแก้แล้ว');
    expect(mail.text).toContain('แก้แล้วในรุ่นวันนี้');
    expect(mail.text).toContain(id);
    // what they wrote themselves is not sent around
    expect(mail.text).not.toContain('เปิดประตูไม่ได้');
    expect((await close({ status: 'wontfix' }, 'ทีมงานตอบ')).mail.text).toContain('ขอบคุณที่ช่วยแจ้ง');
    const kept = await runInDurableObject(
      env.DIRECTORY.get(env.DIRECTORY.idFromName('directory')),
      (_o: DirectoryDO, s) => JSON.stringify(s.storage.sql.exec('SELECT * FROM report_outcomes').toArray()),
    );
    expect(kept).not.toContain(who.uid);
    await office().mailReport('nobody', draft());
    expect(await inside((mail2) => mail2.state().waiting)).toBe(0);
  });

  it('tells the account when it signs out everywhere', async () => {
    const who = await person('ออกทุกเครื่อง');
    expect((await api('/api/logout/all', { cookie: who.cookie, body: {} })).status).toBe(200);
    const mail = await arrives(who.address, 'ลงชื่อออกทุกอุปกรณ์');
    // it is about the account, so it cannot be switched off from the mail
    expect(mail.headers['List-Unsubscribe']).toBeUndefined();
  });

  it('writes a mail for somebody who has no box without any link to stop it', async () => {
    const mail = await renderMail(env, 'tangwong.test', draft({ code: '123456', facts: [['ชื่อ', 'ค่า']] }));
    expect(mail.headers).toEqual({ 'Auto-Submitted': 'auto-generated', 'Content-Language': 'th' });
    expect(mail.html).not.toContain('/api/mail/off');
    expect(mail.text).toContain('123456');
    expect(mail.text).toContain('ชื่อ: ค่า');
  });

  it('gives the button of the mail program the address that no bot rule guards, where there is one', async () => {
    const button = async (FEED_ORIGIN?: string) =>
      (await renderMail({ ...env, FEED_ORIGIN } as Env, 'tangwong.test', draft(), 'a'.repeat(20))).headers[
        'List-Unsubscribe'
      ];
    expect(await button('https://feed.test')).toMatch(/^<https:\/\/feed\.test\/api\/mail\/off\?k=a{20}\./);
    for (const none of ['', undefined])
      expect(await button(none)).toMatch(/^<https:\/\/tangwong\.test\/api\/mail\/off\?k=a{20}\./);
  });
});

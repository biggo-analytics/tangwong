/*
 * The one place that knows where somebody gets mail (ADR 0055): the `mail` instance of the accounts namespace. A house,
 * the report box or the Worker hands over a notice for a uid. Whether that person takes mail, about what and at which
 * address is settled in here, and the caller is never told.
 */

import type { MonitorMail } from '@tangwong/protocol';
import {
  isMailTopic,
  MAIL_AGAIN_MS,
  MAIL_CODE_LENGTH,
  MAIL_CODE_MS,
  MAIL_CODE_TRIES,
  MAIL_DEFAULT,
  type MailChoice,
  type MailSettings,
  type MailTopic,
} from '@tangwong/protocol/mail';
import { randomId, reportSender, sign } from './auth';
import { FAILED, type MailDraft, mailDomain, renderMail, sendMail } from './mail';
import { wasm } from './wasm';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** How long the id of a finished notice is kept, so that handing it over again sends nothing. */
const REMEMBER = 3 * DAY;
/** A notice that could not go out for this long is old news. */
const WORTH = DAY;
/** Mails a day: codes for one person or one address, and notices for one person. */
export const CODES_PER_DAY = 5;
export const NOTICES_PER_DAY = 40;
/** The whole site's mails a day, unless MAIL_PER_DAY says otherwise. The paid plan includes 3,000 a month. */
export const MAIL_PER_DAY = 300;
/** Notices sent by one alarm. The next alarm takes the rest at once. */
const BATCH = 20;
/** A notice with a thread waits a moment, so that a newer one about the same thing can take its place. */
export const HOLD_MS = 20_000;
/** While one is on its way nobody else takes it. After a crash it is tried again. */
const LEASE = 10 * MINUTE;
const HOUSES_QUIET = 50;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS mail_box(uid TEXT PRIMARY KEY, ref TEXT NOT NULL UNIQUE, reporter TEXT NOT NULL,
    address TEXT NOT NULL, at INTEGER NOT NULL, topics TEXT NOT NULL, quiet TEXT NOT NULL, trouble INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS mail_reporter ON mail_box(reporter);
  CREATE TABLE IF NOT EXISTS mail_code(uid TEXT PRIMARY KEY, address TEXT NOT NULL, code TEXT NOT NULL,
    tries INTEGER NOT NULL, until INTEGER NOT NULL, again INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS mail_out(seq INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, id TEXT NOT NULL,
    thread TEXT, house TEXT, rank INTEGER NOT NULL, mail TEXT NOT NULL, at INTEGER NOT NULL, due INTEGER,
    until INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, busy INTEGER NOT NULL DEFAULT 0, UNIQUE(uid, id));
  CREATE INDEX IF NOT EXISTS mail_due ON mail_out(due) WHERE due IS NOT NULL;
  CREATE TABLE IF NOT EXISTS mail_count(day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day, k)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS mail_state(k TEXT PRIMARY KEY, v TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS mail_fake(seq INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT NOT NULL, mail TEXT NOT NULL);`;

type Box = { ref: string; address: string; topics: Record<MailTopic, boolean>; quiet: string[]; trouble: boolean };
type Out = {
  seq: number;
  uid: string;
  house: string | null;
  rank: number;
  mail: string;
  at: number;
  until: number;
  tries: number;
};
/** Why something about the address could not be done. The page has a sentence for each. */
export type MailRefusal =
  | 'mail_off'
  | 'mail_wait'
  | 'mail_many'
  | 'mail_failed'
  | 'mail_address'
  | 'mail_code_old'
  | 'mail_code_wrong'
  | 'mail_none';
type Answer = { ok: true } | { ok: false; code: MailRefusal };
const refuse = (code: MailRefusal): Answer => ({ ok: false, code });

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
/** The domain is not case sensitive, the name before it may be. */
const tidy = (address: string) => {
  const at = address.lastIndexOf('@');
  return `${address.slice(0, at)}@${address.slice(at + 1).toLowerCase()}`;
};
const topicsOf = (saved: Partial<Record<string, boolean>>): Record<MailTopic, boolean> =>
  Object.fromEntries(Object.entries(MAIL_DEFAULT).map(([topic, on]) => [topic, saved[topic] ?? on])) as Record<
    MailTopic,
    boolean
  >;

export class MailOffice {
  private sql: SqlStorage;
  constructor(
    private ctx: DurableObjectState,
    private env: Env,
  ) {
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
  }

  // ---------- one person's address ----------
  private box(uid: string): Box | null {
    const row = this.sql
      .exec<{ ref: string; address: string; topics: string; quiet: string; trouble: number }>(
        'SELECT ref, address, topics, quiet, trouble FROM mail_box WHERE uid = ?',
        uid,
      )
      .toArray()[0];
    return row
      ? {
          ref: row.ref,
          address: row.address,
          topics: topicsOf(JSON.parse(row.topics)),
          quiet: JSON.parse(row.quiet),
          trouble: !!row.trouble,
        }
      : null;
  }

  settings(uid: string, now = Date.now()): MailSettings {
    const box = this.box(uid);
    const wait = this.sql
      .exec<{ address: string; until: number; again: number }>(
        'SELECT address, until, again FROM mail_code WHERE uid = ? AND until > ?',
        uid,
        now,
      )
      .toArray()[0];
    return {
      on: mailDomain(this.env) !== null,
      address: box?.address ?? null,
      ...(wait && { pending: wait }),
      ...(box?.trouble && { trouble: true }),
      topics: box?.topics ?? { ...MAIL_DEFAULT },
      quiet: box?.quiet ?? [],
    };
  }

  /** Send a code to an address. It is sent inside the request, so the page can say what happened. */
  async ask(uid: string, typed: string, now = Date.now()): Promise<Answer> {
    const domain = mailDomain(this.env);
    if (!domain) return refuse('mail_off');
    const address = tidy(typed);
    const last = this.sql.exec<{ again: number }>('SELECT again FROM mail_code WHERE uid = ?', uid).toArray()[0];
    if (last && last.again > now) return refuse('mail_wait');
    const secret = this.env.SESSION_SECRET;
    const code = randomId(MAIL_CODE_LENGTH, '0123456789');
    const [proof, target] = await Promise.all([
      sign(secret, `mail-code|${uid}|${address}|${code}`),
      sign(secret, `mail-to|${address.toLowerCase()}`),
    ]);
    // Somebody else's address can be typed here, so what counts is also how many codes it was sent.
    if (!this.take([`code:${uid}`, `code:${target.slice(0, 22)}`], CODES_PER_DAY, now)) return refuse('mail_many');
    this.sql.exec(
      'INSERT OR REPLACE INTO mail_code(uid, address, code, tries, until, again) VALUES (?, ?, ?, 0, ?, ?)',
      uid,
      address,
      proof,
      now + MAIL_CODE_MS,
      now + MAIL_AGAIN_MS,
    );
    await this.wake(now + MAIL_CODE_MS);
    const failed = await this.deliver(domain, address, {
      id: 'code',
      about: 'account',
      subject: `รหัสยืนยันอีเมล ${code}`,
      title: 'รหัสยืนยันอีเมลของคุณ',
      lines: [`พิมพ์รหัสนี้ในหน้าตั้งค่าแจ้งเตือนของ${this.env.APP_NAME} ใช้ได้ ${MAIL_CODE_MS / MINUTE} นาที`],
      code,
      notes: ['ถ้าคุณไม่ได้ขอรหัสนี้ ไม่ต้องทำอะไร เราจะไม่ส่งเรื่องอื่นมาที่อีเมลนี้'],
      why: `ส่งเพราะมีคนใส่อีเมลนี้ใน${this.env.APP_NAME}`,
    });
    if (!failed) return { ok: true };
    this.sql.exec('DELETE FROM mail_code WHERE uid = ? AND code = ?', uid, proof);
    // The only part of this mail that somebody typed is the address, so a mail that is not valid means the address.
    const typo = failed.kind === FAILED.address || failed.code === 'E_VALIDATION_ERROR';
    return refuse(typo ? 'mail_address' : 'mail_failed');
  }

  /** The right code makes the address theirs. The old address, when there was one, hears about it. */
  async confirm(uid: string, code: string, now = Date.now()): Promise<Answer> {
    const row = this.sql
      .exec<{ address: string; code: string; tries: number }>(
        'SELECT address, code, tries FROM mail_code WHERE uid = ? AND until > ?',
        uid,
        now,
      )
      .toArray()[0];
    if (!row || row.tries >= MAIL_CODE_TRIES) return refuse('mail_code_old');
    // the try is counted before anything is awaited, so tries at the same moment cannot share one
    this.sql.exec('UPDATE mail_code SET tries = tries + 1 WHERE uid = ?', uid);
    const [proof, reporter] = await Promise.all([
      sign(this.env.SESSION_SECRET, `mail-code|${uid}|${row.address}|${code}`),
      reportSender(this.env.SESSION_SECRET, uid),
    ]);
    if (proof !== row.code) return refuse(row.tries + 1 >= MAIL_CODE_TRIES ? 'mail_code_old' : 'mail_code_wrong');
    const done = this.sql.exec('DELETE FROM mail_code WHERE uid = ? AND code = ? RETURNING uid', uid, proof).toArray();
    if (!done.length) return refuse('mail_code_old');
    const before = this.box(uid);
    this.sql.exec(
      `INSERT INTO mail_box(uid, ref, reporter, address, at, topics, quiet) VALUES (?, ?, ?, ?, ?, '{}', '[]')
       ON CONFLICT(uid) DO UPDATE SET ref = excluded.ref, address = excluded.address, at = excluded.at, trouble = 0`,
      uid,
      randomId(20),
      reporter,
      row.address,
      now,
    );
    const domain = mailDomain(this.env);
    if (domain && before && before.address !== row.address)
      await this.deliver(
        domain,
        before.address,
        {
          id: 'moved',
          about: 'account',
          subject: `เปลี่ยนอีเมลของบัญชี${this.env.APP_NAME}แล้ว`,
          title: 'อีเมลแจ้งเตือนถูกเปลี่ยนแล้ว',
          lines: ['ต่อไปเรื่องของบัญชีนี้จะส่งไปที่อีเมลใหม่ ไม่ส่งมาที่นี่อีก'],
          notes: ['ถ้าไม่ใช่คุณ ให้เปิด “บัญชีของฉัน” แล้วกด “ลงชื่อออกทุกอุปกรณ์”'],
          action: { label: 'ดูบัญชีของฉัน', path: '/?account=1' },
        },
        before.ref,
      );
    return { ok: true };
  }

  choose(uid: string, choice: MailChoice): Answer {
    const box = this.box(uid);
    if (!box) return refuse('mail_none');
    const topics = { ...box.topics };
    for (const [topic, on] of Object.entries(choice.topics ?? {})) if (isMailTopic(topic)) topics[topic] = on;
    let quiet = box.quiet;
    if (choice.house) {
      const { id, on } = choice.house;
      quiet = quiet.filter((house) => house !== id);
      if (!on) quiet = [...quiet, id].slice(-HOUSES_QUIET);
    }
    this.sql.exec(
      'UPDATE mail_box SET topics = ?, quiet = ? WHERE uid = ?',
      JSON.stringify(topics),
      JSON.stringify(quiet),
      uid,
    );
    return { ok: true };
  }

  /** One topic off, from the link at the end of a mail. The link knows the box by its random name only. */
  stop(ref: string, topic: string): boolean {
    const uid = this.sql.exec<{ uid: string }>('SELECT uid FROM mail_box WHERE ref = ?', ref).toArray()[0]?.uid;
    if (!uid || !isMailTopic(topic)) return false;
    return this.choose(uid, { topics: { [topic]: false } }).ok;
  }

  async test(uid: string, now = Date.now()): Promise<Answer> {
    const domain = mailDomain(this.env);
    const box = this.box(uid);
    if (!domain) return refuse('mail_off');
    if (!box) return refuse('mail_none');
    if (!this.take([`test:${uid}`], CODES_PER_DAY, now)) return refuse('mail_many');
    const failed = await this.deliver(
      domain,
      box.address,
      {
        id: 'test',
        about: 'account',
        subject: `ลองส่งจาก${this.env.APP_NAME}`,
        title: 'อีเมลมาถึงแล้ว',
        lines: ['ต่อไปเรื่องที่คุณเปิดรับไว้จะส่งมาที่นี่'],
        action: { label: `เปิด${this.env.APP_NAME}`, path: '/' },
      },
      box.ref,
    );
    if (failed?.kind === FAILED.address) this.sql.exec('UPDATE mail_box SET trouble = 1 WHERE uid = ?', uid);
    return failed ? refuse(failed.kind === FAILED.address ? 'mail_address' : 'mail_failed') : { ok: true };
  }

  /** Erase the address and whatever waits for it: all that this place knows about a person. */
  forget(uid: string) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM mail_box WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM mail_code WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM mail_out WHERE uid = ?', uid);
    });
  }

  /** The account is gone: erase first, then say so one last time to the address that was just forgotten. */
  async farewell(uid: string) {
    const domain = mailDomain(this.env);
    const box = this.box(uid);
    this.forget(uid);
    if (!domain || !box || box.trouble) return;
    await this.deliver(domain, box.address, {
      id: 'farewell',
      about: 'account',
      subject: `ลบบัญชี${this.env.APP_NAME}แล้ว`,
      title: 'บัญชีของคุณถูกลบแล้ว',
      lines: ['ข้อมูลของบัญชีนี้ถูกลบ รวมถึงอีเมลนี้ด้วย นี่เป็นฉบับสุดท้ายที่เราส่งถึงคุณ'],
      why: 'ส่งเพราะอีเมลนี้เคยใช้กับบัญชีที่เพิ่งถูกลบ',
    });
  }

  /** A house was erased, or one person's part in it: its words go with it, sent or not. */
  drop(house: string, uid: string | null) {
    this.sql.exec('DELETE FROM mail_out WHERE house = ? AND (? IS NULL OR uid = ?)', house, uid, uid);
  }

  // ---------- the queue ----------
  /** Take notices in. The address is looked up only when one goes out, so a change in between counts. */
  async post(house: string | null, notices: { uid: string; draft: MailDraft }[], now = Date.now()) {
    if (!mailDomain(this.env)) return;
    let first = Infinity;
    for (const { uid, draft } of notices) {
      const box = this.box(uid);
      if (!box || box.trouble || !wants(box, house, draft)) continue;
      const until = Math.min(draft.until ?? Infinity, now + 7 * DAY);
      if (until <= now) continue;
      const rank = draft.rank ?? 1;
      const due = rank && draft.thread ? now + HOLD_MS : now;
      const known = this.sql.exec('SELECT 1 FROM mail_out WHERE uid = ? AND id = ?', uid, draft.id).toArray().length;
      if (known) continue;
      if (draft.thread)
        this.sql.exec(
          'DELETE FROM mail_out WHERE uid = ? AND thread = ? AND due IS NOT NULL AND busy = 0',
          uid,
          draft.thread,
        );
      this.sql.exec(
        'INSERT INTO mail_out(uid, id, thread, house, rank, mail, at, due, until) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        uid,
        draft.id,
        draft.thread ?? null,
        house,
        rank,
        JSON.stringify(draft),
        now,
        due,
        until,
      );
      first = Math.min(first, due);
    }
    if (first < Infinity) await this.wake(first);
  }

  /** The answer to a problem report. The report box knows its sender by a keyed code only, and so it stays. */
  async answer(sender: string, draft: MailDraft) {
    const uid = this.sql.exec<{ uid: string }>('SELECT uid FROM mail_box WHERE reporter = ?', sender).toArray()[0]?.uid;
    if (uid) await this.post(null, [{ uid, draft }]);
  }

  /** Send what is due, forget what is over, and say when to come back. */
  async alarm(now = Date.now()) {
    this.sql.exec('DELETE FROM mail_code WHERE until <= ?', now);
    this.sql.exec('DELETE FROM mail_out WHERE due IS NULL AND at < ?', now - REMEMBER);
    // Numbers of people go with the day. The site's own two are kept for the operator.
    this.sql.exec("DELETE FROM mail_count WHERE day <> ? AND k NOT IN ('sent', 'failed')", dayOf(now));
    this.sql.exec('DELETE FROM mail_count WHERE day < ?', dayOf(now - 35 * DAY));
    const domain = mailDomain(this.env);
    if (domain && this.paused() <= now) {
      const rows = this.sql
        .exec<Out>(
          'SELECT seq, uid, house, rank, mail, at, until, tries FROM mail_out WHERE due <= ? ORDER BY rank, due, seq LIMIT ?',
          now,
          BATCH,
        )
        .toArray();
      for (const row of rows) if (!(await this.sendOne(domain, row, now))) break;
    }
    const next = this.next(now);
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }

  /** One notice on its way. False when the site cannot send at all, so the rest waits with it. */
  private async sendOne(domain: string, row: Out, now: number): Promise<boolean> {
    const draft = JSON.parse(row.mail) as MailDraft;
    const box = this.box(row.uid);
    // the address, a switch or the house may have gone quiet while this waited
    if (!box || box.trouble || !wants(box, row.house, draft) || row.until <= now) {
      this.done(row.seq);
      return true;
    }
    if (!wasm.mail_fits(row.rank, this.count('sent', now), this.perDay())) return this.later(row, FAILED.quota, now);
    if (!this.take([`to:${row.uid}`], NOTICES_PER_DAY, now)) {
      this.done(row.seq);
      return true;
    }
    this.sql.exec('UPDATE mail_out SET busy = 1, due = ? WHERE seq = ?', now + LEASE, row.seq);
    const failed = await this.deliver(domain, box.address, draft, box.ref);
    if (!failed) {
      this.done(row.seq);
      return true;
    }
    if (failed.kind === FAILED.setup || failed.kind === FAILED.quota) {
      this.set('paused', String(now + 60 * MINUTE));
      this.later(row, failed.kind, now);
      return false;
    }
    if (failed.kind === FAILED.busy) return this.later(row, failed.kind, now);
    if (failed.kind === FAILED.address) this.sql.exec('UPDATE mail_box SET trouble = 1 WHERE uid = ?', row.uid);
    this.done(row.seq);
    return true;
  }

  private later(row: Out, kind: number, now: number): true {
    // waiting for a new day or for the operator is not one of the tries
    const tries = row.tries + Number(kind === FAILED.busy);
    const minutes = wasm.mail_retry(kind, tries, (Math.min(row.until, row.at + WORTH) - now) / MINUTE);
    if (minutes < 0) this.done(row.seq);
    else
      this.sql.exec(
        'UPDATE mail_out SET busy = 0, tries = ?, due = ? WHERE seq = ?',
        tries,
        now + minutes * MINUTE,
        row.seq,
      );
    return true;
  }

  /** Finished one way or the other: its words go, its id stays for a while. */
  private done(seq: number) {
    this.sql.exec("UPDATE mail_out SET due = NULL, busy = 0, mail = '' WHERE seq = ?", seq);
  }

  private async deliver(domain: string, address: string, draft: MailDraft, ref?: string) {
    const now = Date.now();
    const mail = await renderMail(this.env, domain, draft, ref);
    let failed: Awaited<ReturnType<typeof sendMail>> = null;
    if (this.env.E2E_FAKE_MAIL === '1') {
      // an address that starts with "gone" bounces, one that starts with "busy" is out of reach
      if (address.startsWith('gone')) failed = { kind: FAILED.address, code: 'E_RECIPIENT_SUPPRESSED' };
      else if (address.startsWith('busy')) failed = { kind: FAILED.busy, code: 'E_DELIVERY_FAILED' };
      else this.sql.exec('INSERT INTO mail_fake(address, mail) VALUES (?, ?)', address, JSON.stringify(mail));
    } else failed = await sendMail(this.env, domain, address, mail);
    this.add(failed ? 'failed' : 'sent', now);
    if (failed) {
      this.set('trouble', JSON.stringify({ at: now, code: failed.code }));
      console.error(JSON.stringify({ msg: 'mail_failed', about: draft.about, code: failed.code }));
    }
    return failed;
  }

  // ---------- numbers and times ----------
  private perDay() {
    const most = Number(this.env.MAIL_PER_DAY);
    return Number.isInteger(most) && most > 0 ? Math.min(most, 1_000_000) : MAIL_PER_DAY;
  }
  private count(k: string, now: number) {
    return (
      this.sql.exec<{ n: number }>('SELECT n FROM mail_count WHERE day = ? AND k = ?', dayOf(now), k).toArray()[0]?.n ??
      0
    );
  }
  private add(k: string, now: number) {
    this.sql.exec(
      'INSERT INTO mail_count(day, k, n) VALUES (?, ?, 1) ON CONFLICT(day, k) DO UPDATE SET n = n + 1',
      dayOf(now),
      k,
    );
  }
  /** Count one for every key, or none of them when one is full. */
  private take(keys: string[], most: number, now: number): boolean {
    if (keys.some((k) => this.count(k, now) >= most)) return false;
    for (const k of keys) this.add(k, now);
    return true;
  }
  private get(k: string) {
    return this.sql.exec<{ v: string }>('SELECT v FROM mail_state WHERE k = ?', k).toArray()[0]?.v;
  }
  private set(k: string, value: string) {
    this.sql.exec('INSERT OR REPLACE INTO mail_state(k, v) VALUES (?, ?)', k, value);
  }
  private paused() {
    return Number(this.get('paused') ?? 0);
  }

  private next(now: number): number | null {
    const { due } = this.sql.exec<{ due: number | null }>('SELECT MIN(due) AS due FROM mail_out').one();
    const { until } = this.sql.exec<{ until: number | null }>('SELECT MIN(until) AS until FROM mail_code').one();
    const { old } = this.sql
      .exec<{ old: number | null }>('SELECT MIN(at) AS old FROM mail_out WHERE due IS NULL')
      .one();
    const times = [until, old === null ? null : old + REMEMBER + 1];
    if (due !== null && mailDomain(this.env)) times.push(Math.max(due, this.paused()));
    const waits = times.filter((time) => time !== null);
    return waits.length ? Math.max(now + 1000, Math.min(...waits)) : null;
  }
  private async wake(at: number) {
    const set = await this.ctx.storage.getAlarm();
    if (set === null || at < set) await this.ctx.storage.setAlarm(at);
  }

  /** For the operator's page: numbers only. */
  state(now = Date.now()): MonitorMail {
    const { waiting } = this.sql
      .exec<{ waiting: number }>('SELECT COUNT(*) AS waiting FROM mail_out WHERE due IS NOT NULL')
      .one();
    const { people } = this.sql.exec<{ people: number }>('SELECT COUNT(*) AS people FROM mail_box').one();
    const trouble = this.get('trouble');
    return {
      on: mailDomain(this.env) !== null,
      sent: this.count('sent', now),
      failed: this.count('failed', now),
      most: this.perDay(),
      waiting,
      people,
      paused: this.paused() > now ? this.paused() : null,
      trouble: trouble ? (JSON.parse(trouble) as { at: number; code: string }) : null,
    };
  }

  /** Tests read here what would have been sent (E2E_FAKE_MAIL). */
  fake(address: string): { subject: string; html: string; text: string }[] {
    if (this.env.E2E_FAKE_MAIL !== '1') return [];
    return this.sql
      .exec<{ mail: string }>('SELECT mail FROM mail_fake WHERE address = ? ORDER BY seq DESC LIMIT 20', address)
      .toArray()
      .map((row) => JSON.parse(row.mail));
  }
}

function wants(box: Box, house: string | null, draft: MailDraft): boolean {
  if (draft.about === 'account') return true;
  return box.topics[draft.about] && !(house && box.quiet.includes(house));
}

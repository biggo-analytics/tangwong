/*
 * What a house has to say by e-mail (ADR 0055). A house knows its people by uid and never learns who takes mail, so it
 * writes one notice for each of them and hands them to the mail office. A notice waits here until the office has it:
 * a call that fails is made again by the house's alarm.
 */
import { type MailDraft, mailDomain } from './mail';
import { wasm } from './wasm';

export const HOUSE_MAIL_SCHEMA = `
  CREATE TABLE IF NOT EXISTS mail_todo(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, draft TEXT NOT NULL, at INTEGER NOT NULL, due INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS mail_todo_due ON mail_todo(due);`;

export interface HouseMailHost {
  sql: SqlStorage;
  env: Env;
  now(): number;
  house(): { id: string; name: string } | null;
  /** Hand notices to the mail office. */
  post(house: string, notices: { uid: string; draft: MailDraft }[]): Promise<void>;
  later(work: Promise<unknown>): void;
  /** The alarm has to look again: something waits. */
  wake(): void;
}

/** A notice as the features of a house write it. The house adds its name and makes the id its own. */
export type HouseDraft = Omit<MailDraft, 'place'>;

const DAY = 86_400_000;
const MINUTE = 60_000;
/** Notices in one call. */
const BATCH = 100;
const FIRST = 30_000;

export class HouseMail {
  private busy = false;
  constructor(private host: HouseMailHost) {}

  /** Whether writing a notice makes sense at all. Features ask before they gather what a mail would say. */
  get on(): boolean {
    return mailDomain(this.host.env) !== null;
  }

  /** Runs inside the caller's transaction, so a notice exists exactly when what it tells about does. */
  send(uids: Iterable<string>, draft: HouseDraft) {
    const house = this.host.house();
    if (!this.on || !house) return;
    const now = this.host.now();
    const text = JSON.stringify({
      ...draft,
      id: `${house.id}:${draft.id}`,
      ...(draft.thread && { thread: `${house.id}:${draft.thread}` }),
      place: house.name,
    } satisfies MailDraft);
    let any = false;
    for (const uid of new Set(uids)) {
      // handed over right away; the alarm looks after it only if this instance stops before that
      this.host.sql.exec('INSERT INTO mail_todo(uid, draft, at, due) VALUES (?, ?, ?, ?)', uid, text, now, now + FIRST);
      any = true;
    }
    if (!any) return;
    // after the transaction that this is part of
    this.host.later(Promise.resolve().then(() => this.flush()));
    this.host.wake();
  }

  /** Hand over what waits. One run at a time; what comes in meanwhile is taken by the same run. */
  async flush() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let runs = 0; ; runs++) {
        const now = this.host.now();
        const house = this.host.house();
        const rows = this.host.sql
          .exec<{ id: number; uid: string; draft: string; at: number; tries: number }>(
            'SELECT id, uid, draft, at, tries FROM mail_todo WHERE tries = 0 OR due <= ? ORDER BY id LIMIT ?',
            now,
            BATCH,
          )
          .toArray();
        if (!house || !rows.length) {
          // nothing waits any more, so the time that was set for it goes; most alarms find nothing here at all
          if (runs) this.host.wake();
          return;
        }
        try {
          await this.host.post(
            house.id,
            rows.map((row) => ({ uid: row.uid, draft: JSON.parse(row.draft) as MailDraft })),
          );
          for (const { id } of rows) this.host.sql.exec('DELETE FROM mail_todo WHERE id = ?', id);
        } catch {
          for (const row of rows) {
            const wait = wasm.mail_retry(0, row.tries + 1, (row.at + DAY - now) / MINUTE);
            if (wait < 0) this.host.sql.exec('DELETE FROM mail_todo WHERE id = ?', row.id);
            else
              this.host.sql.exec(
                'UPDATE mail_todo SET tries = tries + 1, due = ? WHERE id = ?',
                now + wait * MINUTE,
                row.id,
              );
          }
          return this.host.wake();
        }
      }
    } finally {
      this.busy = false;
    }
  }

  deadline(): number | null {
    return this.host.sql.exec<{ at: number | null }>('SELECT MIN(due) AS at FROM mail_todo').one().at;
  }

  forget(uid: string) {
    this.host.sql.exec('DELETE FROM mail_todo WHERE uid = ?', uid);
  }
}

import { env, runInDurableObject } from 'cloudflare:test';
import type { AccountDO } from '../src/account-do';
import type { MailOffice } from '../src/mail-office';
import { api, json, waitFor } from './helpers';

/* The mail office from the inside (ADR 0055), for the tests of what a house sends to somebody. */

export const office = <T>(fn: (sql: SqlStorage, mail: MailOffice) => T | Promise<T>): Promise<T> =>
  runInDurableObject(env.ACCOUNTS.get(env.ACCOUNTS.idFromName('mail')), (o: AccountDO, st) =>
    fn(st.storage.sql, (o as unknown as { mail: MailOffice }).mail),
  );

/** An address for somebody, without the round of codes. */
export const address = (uid: string, to: string) =>
  office((sql) => {
    sql.exec(
      "INSERT OR REPLACE INTO mail_box(uid, ref, reporter, address, at, topics, quiet) VALUES (?, ?, ?, ?, 0, '{}', '[]')",
      uid,
      uid.padEnd(20, '0').slice(0, 20),
      `reporter-${uid}`,
      to,
    );
  });

export interface Mail {
  subject: string;
  text: string;
}

/** Everything that waits in the office goes out, and this is what the address got. */
export const mails = async (to: string): Promise<Mail[]> => {
  await office(async (sql, mail) => {
    sql.exec('UPDATE mail_out SET due = 0 WHERE due IS NOT NULL');
    await mail.alarm();
  });
  return (await json<{ mails: Mail[] }>(api(`/api/e2e/mail?to=${to}`))).mails;
};

/** The mail with these words in its subject, once it is there. */
export const mailAbout = (to: string, words: string): Promise<Mail> =>
  waitFor(async () => (await mails(to)).find((m) => m.subject.includes(words)));

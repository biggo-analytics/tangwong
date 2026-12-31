/**
 * The tables of the calendar (ADR 0057). Run every time the house wakes, so a house that is older than the feature gets
 * them too; every statement is idempotent and nothing is renamed.
 */
export const CALENDAR_SCHEMA = `
  -- days are YYYY-MM-DD and t1 is minutes since midnight in Thai time (NULL: whole days). 'last' is the last day that any
  -- time of the item can touch, and 'next' when its next reminder is due.
  CREATE TABLE IF NOT EXISTS cal_items(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL,
    kind TEXT NOT NULL, title TEXT NOT NULL, day TEXT NOT NULL, days INTEGER NOT NULL DEFAULT 1, t1 INTEGER,
    mins INTEGER NOT NULL DEFAULT 0, place TEXT NOT NULL DEFAULT '', zone TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '', vis TEXT NOT NULL DEFAULT 'house', everyone INTEGER NOT NULL DEFAULT 0,
    rule TEXT NOT NULL DEFAULT '', last TEXT NOT NULL, remind INTEGER, at INTEGER NOT NULL, changed INTEGER NOT NULL,
    seq INTEGER NOT NULL DEFAULT 0, next INTEGER);
  CREATE INDEX IF NOT EXISTS cal_items_last ON cal_items(last);
  CREATE INDEX IF NOT EXISTS cal_items_uid ON cal_items(uid);
  CREATE INDEX IF NOT EXISTS cal_items_next ON cal_items(next) WHERE next IS NOT NULL;
  -- 'own' is empty for the whole item, or the day of the one time that the answer is for
  CREATE TABLE IF NOT EXISTS cal_guests(item INTEGER NOT NULL, uid TEXT NOT NULL, own TEXT NOT NULL DEFAULT '',
    invited INTEGER NOT NULL DEFAULT 1, answer TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY(item, uid, own)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS cal_guests_uid ON cal_guests(uid, item);
  -- one time of a repeating item that was moved or taken out; 'data' is all of it as it is now
  CREATE TABLE IF NOT EXISTS cal_moves(item INTEGER NOT NULL, own TEXT NOT NULL, gone INTEGER NOT NULL DEFAULT 0,
    day TEXT NOT NULL DEFAULT '', data TEXT NOT NULL DEFAULT '', PRIMARY KEY(item, own)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS cal_notice(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, kind TEXT NOT NULL,
    item INTEGER NOT NULL, own TEXT NOT NULL DEFAULT '', actor TEXT NOT NULL DEFAULT '', text TEXT NOT NULL,
    at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS cal_notice_uid ON cal_notice(uid, id);
  CREATE INDEX IF NOT EXISTS cal_notice_item ON cal_notice(item);
  -- the secret part of the address that other calendar programs read
  CREATE TABLE IF NOT EXISTS cal_feeds(uid TEXT PRIMARY KEY, secret TEXT NOT NULL UNIQUE, at INTEGER NOT NULL) WITHOUT ROWID;
  -- who gets a short list of the day in the morning
  CREATE TABLE IF NOT EXISTS cal_mornings(uid TEXT PRIMARY KEY) WITHOUT ROWID;`;

/**
 * The tables of the leave requests (ADR 0043). Run every time the house wakes, so a house that is older than the
 * feature gets them too; every statement is idempotent and nothing is renamed.
 */
export const LEAVE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS lv_types(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, days INTEGER NOT NULL, mode TEXT NOT NULL, advance INTEGER NOT NULL DEFAULT 0, hourly INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS lv_steps(pos INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS lv_groups(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, head TEXT NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS lv_group_members(uid TEXT PRIMARY KEY, grp INTEGER NOT NULL) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS lv_group_members_grp ON lv_group_members(grp);
  CREATE TABLE IF NOT EXISTS lv_heads(grp INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(grp, uid)) WITHOUT ROWID;
  INSERT OR IGNORE INTO lv_heads(grp, uid) SELECT id, head FROM lv_groups WHERE head != '';
  UPDATE lv_groups SET head = '' WHERE head != '';
  CREATE TABLE IF NOT EXISTS lv_reqs(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, type INTEGER NOT NULL, from_d TEXT NOT NULL, to_d TEXT NOT NULL, part TEXT NOT NULL, t1 TEXT NOT NULL DEFAULT '', t2 TEXT NOT NULL DEFAULT '', mins INTEGER NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL, step INTEGER NOT NULL DEFAULT 0, approvers TEXT NOT NULL DEFAULT '[]', need TEXT NOT NULL DEFAULT '[]', by TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, decided INTEGER, auto INTEGER NOT NULL DEFAULT 0, ch INTEGER, chat INTEGER);
  CREATE INDEX IF NOT EXISTS lv_reqs_uid ON lv_reqs(uid, from_d);
  CREATE INDEX IF NOT EXISTS lv_reqs_status ON lv_reqs(status);
  CREATE TABLE IF NOT EXISTS lv_notice(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, kind TEXT NOT NULL, req INTEGER NOT NULL, actor TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS lv_notice_uid ON lv_notice(uid, id);`;

/**
 * The tables of the leave requests (ADR 0043, ADR 0056). Run every time the house wakes, so a house that is older than
 * the feature gets them too; every statement is idempotent and nothing is renamed.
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
  CREATE TABLE IF NOT EXISTS lv_holidays(day TEXT PRIMARY KEY, name TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS lv_adj(uid TEXT NOT NULL, type INTEGER NOT NULL, period INTEGER NOT NULL, days INTEGER NOT NULL, reason TEXT NOT NULL, by TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY(uid, type, period)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS lv_reqs(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, type INTEGER NOT NULL, from_d TEXT NOT NULL, to_d TEXT NOT NULL, part TEXT NOT NULL, t1 TEXT NOT NULL DEFAULT '', t2 TEXT NOT NULL DEFAULT '', mins INTEGER NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL, step INTEGER NOT NULL DEFAULT 0, approvers TEXT NOT NULL DEFAULT '[]', need TEXT NOT NULL DEFAULT '[]', by TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, decided INTEGER, auto INTEGER NOT NULL DEFAULT 0, ch INTEGER, chat INTEGER);
  CREATE INDEX IF NOT EXISTS lv_reqs_uid ON lv_reqs(uid, from_d);
  CREATE INDEX IF NOT EXISTS lv_reqs_status ON lv_reqs(status);
  CREATE TABLE IF NOT EXISTS lv_notice(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, kind TEXT NOT NULL, req INTEGER NOT NULL, actor TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS lv_notice_uid ON lv_notice(uid, id);
  CREATE TABLE IF NOT EXISTS lv_log(id INTEGER PRIMARY KEY AUTOINCREMENT, req INTEGER NOT NULL, at INTEGER NOT NULL, act TEXT NOT NULL, who TEXT NOT NULL DEFAULT '', step INTEGER, note TEXT NOT NULL DEFAULT '');
  CREATE INDEX IF NOT EXISTS lv_log_req ON lv_log(req, id);
  CREATE TABLE IF NOT EXISTS lv_subs(uid TEXT PRIMARY KEY, sub TEXT NOT NULL, from_d TEXT NOT NULL, to_d TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS lv_files(id TEXT PRIMARY KEY, req INTEGER, uid TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS lv_files_req ON lv_files(req);`;

/** What the first version of a table did not have. */
const LATER: Record<string, readonly (readonly [name: string, type: string])[]> = {
  lv_reqs: [
    // the number on the document, and the kind of each approval step beside its people
    ['no', "TEXT NOT NULL DEFAULT ''"],
    ['kinds', "TEXT NOT NULL DEFAULT '[]'"],
    ['filer', "TEXT NOT NULL DEFAULT ''"],
    ['cover', "TEXT NOT NULL DEFAULT ''"],
    // who sent it back, or asks to cancel a leave that has begun: {by, at, note} as JSON, or empty
    ['back', "TEXT NOT NULL DEFAULT ''"],
    ['undo', "TEXT NOT NULL DEFAULT ''"],
    // since when it waits where it stands, how often that was brought up, and when it will be again
    ['asked', 'INTEGER NOT NULL DEFAULT 0'],
    ['nudged', 'INTEGER NOT NULL DEFAULT 0'],
    ['remind', 'INTEGER'],
  ],
  lv_types: [
    ['pay', "TEXT NOT NULL DEFAULT ''"],
    ['doc', 'INTEGER NOT NULL DEFAULT 0'],
    ['run', 'INTEGER NOT NULL DEFAULT 0'],
    // days back that a request may start; empty for the usual ones
    ['back', 'INTEGER'],
    ['every', 'INTEGER NOT NULL DEFAULT 0'],
  ],
  lv_notice: [['more', "TEXT NOT NULL DEFAULT ''"]],
};

/** Run after `LEAVE_SCHEMA`, on every wake as well: a house of any age gets the columns it lacks. */
export function leaveColumns(sql: SqlStorage) {
  for (const [table, columns] of Object.entries(LATER)) {
    const have = new Set(
      sql
        .exec<{ name: string }>('SELECT name FROM pragma_table_info(?)', table)
        .toArray()
        .map((c) => c.name),
    );
    for (const [name, type] of columns) {
      if (have.has(name)) continue;
      sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
      // what already waits for somebody gets its place among the reminders at the next alarm
      if (name === 'remind') sql.exec("UPDATE lv_reqs SET remind = at WHERE status = 'wait'");
    }
  }
  sql.exec('CREATE INDEX IF NOT EXISTS lv_reqs_remind ON lv_reqs(remind) WHERE remind IS NOT NULL');
}

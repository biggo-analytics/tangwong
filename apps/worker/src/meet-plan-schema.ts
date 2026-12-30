/** Meeting rooms linked to a task board, the plans made from what was said there, and whose words a comment carries (ADR 0051). */
export const MEET_PLAN_SCHEMA = `
  CREATE TABLE IF NOT EXISTS meet_links(room TEXT PRIMARY KEY, board INTEGER NOT NULL, mode TEXT NOT NULL, by TEXT NOT NULL,
    at INTEGER NOT NULL, upto INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT 0, seen TEXT NOT NULL DEFAULT '[]') WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS meet_plans(id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, board INTEGER NOT NULL,
    mode TEXT NOT NULL, state TEXT NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL, since INTEGER NOT NULL,
    until INTEGER NOT NULL, at INTEGER NOT NULL, pos INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0,
    next INTEGER NOT NULL DEFAULT 0, partial INTEGER NOT NULL DEFAULT 0, people TEXT NOT NULL DEFAULT '[]',
    items TEXT NOT NULL DEFAULT '[]');
  CREATE INDEX IF NOT EXISTS meet_plans_room ON meet_plans(room, id);
  CREATE INDEX IF NOT EXISTS meet_plans_at ON meet_plans(at);
  CREATE INDEX IF NOT EXISTS meet_plans_next ON meet_plans(next) WHERE state IN ('wait', 'run');
  CREATE TABLE IF NOT EXISTS meet_said(comment INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(comment, uid)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS meet_said_uid ON meet_said(uid);`;

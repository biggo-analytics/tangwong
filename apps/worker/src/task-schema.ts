/** The tables of the task boards (ADR 0038), created by one appended migration. Every statement is idempotent. */
export const TASK_SCHEMA = `
  CREATE TABLE IF NOT EXISTS tk_boards(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '',
    vis TEXT NOT NULL DEFAULT 'members', tpl INTEGER NOT NULL DEFAULT 0, by TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS tk_members(board INTEGER NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member',
    watch INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(board, uid)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS tk_members_uid ON tk_members(uid);
  CREATE TABLE IF NOT EXISTS tk_lists(id INTEGER PRIMARY KEY AUTOINCREMENT, board INTEGER NOT NULL, name TEXT NOT NULL,
    pos TEXT NOT NULL, arch INTEGER);
  CREATE INDEX IF NOT EXISTS tk_lists_board ON tk_lists(board, arch, pos);
  CREATE TABLE IF NOT EXISTS tk_cards(id INTEGER PRIMARY KEY AUTOINCREMENT, board INTEGER NOT NULL, list INTEGER NOT NULL,
    title TEXT NOT NULL, descr TEXT NOT NULL DEFAULT '', pos TEXT NOT NULL, start TEXT NOT NULL DEFAULT '',
    due TEXT NOT NULL DEFAULT '', due_time TEXT NOT NULL DEFAULT '', rem TEXT NOT NULL DEFAULT '', rep TEXT NOT NULL DEFAULT '',
    done INTEGER NOT NULL DEFAULT 0, cover TEXT NOT NULL DEFAULT '', tpl INTEGER NOT NULL DEFAULT 0, arch INTEGER,
    att TEXT NOT NULL DEFAULT '[]', by TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, active INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS tk_cards_list ON tk_cards(list, arch, pos);
  CREATE INDEX IF NOT EXISTS tk_cards_board ON tk_cards(board, arch);
  CREATE INDEX IF NOT EXISTS tk_cards_due ON tk_cards(due) WHERE due != '';
  CREATE TABLE IF NOT EXISTS tk_labels(id INTEGER PRIMARY KEY AUTOINCREMENT, board INTEGER NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS tk_labels_board ON tk_labels(board);
  CREATE TABLE IF NOT EXISTS tk_card_members(card INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(card, uid)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS tk_card_members_uid ON tk_card_members(uid);
  CREATE TABLE IF NOT EXISTS tk_card_labels(card INTEGER NOT NULL, label INTEGER NOT NULL, PRIMARY KEY(card, label)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS tk_card_labels_label ON tk_card_labels(label);
  CREATE TABLE IF NOT EXISTS tk_checks(id INTEGER PRIMARY KEY AUTOINCREMENT, card INTEGER NOT NULL, title TEXT NOT NULL, pos TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS tk_checks_card ON tk_checks(card, pos);
  CREATE TABLE IF NOT EXISTS tk_items(id INTEGER PRIMARY KEY AUTOINCREMENT, chk INTEGER NOT NULL, card INTEGER NOT NULL,
    text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, who TEXT NOT NULL DEFAULT '', due TEXT NOT NULL DEFAULT '', pos TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS tk_items_chk ON tk_items(chk, pos);
  CREATE INDEX IF NOT EXISTS tk_items_card ON tk_items(card);
  CREATE TABLE IF NOT EXISTS tk_comments(id INTEGER PRIMARY KEY AUTOINCREMENT, card INTEGER NOT NULL, uid TEXT NOT NULL,
    text TEXT NOT NULL, att TEXT NOT NULL DEFAULT '[]', at INTEGER NOT NULL, edited INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS tk_comments_card ON tk_comments(card, id);
  CREATE INDEX IF NOT EXISTS tk_comments_uid ON tk_comments(uid);
  CREATE TABLE IF NOT EXISTS tk_reacts(comment INTEGER NOT NULL, uid TEXT NOT NULL, emoji TEXT NOT NULL,
    PRIMARY KEY(comment, uid, emoji)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS tk_reacts_uid ON tk_reacts(uid);
  CREATE TABLE IF NOT EXISTS tk_log(id INTEGER PRIMARY KEY AUTOINCREMENT, board INTEGER NOT NULL, card INTEGER,
    uid TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS tk_log_card ON tk_log(card, id);
  CREATE INDEX IF NOT EXISTS tk_log_board ON tk_log(board, id);
  -- the name a person had when they left, kept only while what they wrote stays (ADR 0038)
  CREATE TABLE IF NOT EXISTS tk_former(uid TEXT PRIMARY KEY, name TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS tk_fields(id INTEGER PRIMARY KEY AUTOINCREMENT, board INTEGER NOT NULL, name TEXT NOT NULL,
    type TEXT NOT NULL, opts TEXT NOT NULL DEFAULT '[]', front INTEGER NOT NULL DEFAULT 0, pos TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS tk_fields_board ON tk_fields(board, pos);
  CREATE TABLE IF NOT EXISTS tk_values(card INTEGER NOT NULL, field INTEGER NOT NULL, val TEXT NOT NULL,
    PRIMARY KEY(card, field)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS tk_values_field ON tk_values(field);
  CREATE TABLE IF NOT EXISTS tk_watch(card INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(card, uid)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS tk_watch_uid ON tk_watch(uid);
  CREATE TABLE IF NOT EXISTS tk_notice(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, kind TEXT NOT NULL,
    board INTEGER NOT NULL, card INTEGER NOT NULL, item INTEGER NOT NULL DEFAULT 0, actor TEXT NOT NULL DEFAULT '',
    at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS tk_notice_uid ON tk_notice(uid, id);
  CREATE TABLE IF NOT EXISTS tk_sent(key TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;`;

/** Attachments (ADR 0041). `card` is NULL until a card or comment names the upload; `tk_filegone` is the delete outbox. */
export const TASK_FILE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS tk_files(id TEXT PRIMARY KEY, board INTEGER NOT NULL, card INTEGER, uid TEXT NOT NULL,
    name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS tk_files_card ON tk_files(card);
  CREATE INDEX IF NOT EXISTS tk_files_uid ON tk_files(uid);
  CREATE TABLE IF NOT EXISTS tk_filegone(id TEXT PRIMARY KEY) WITHOUT ROWID;`;

/** Copies of a card's files that still have to be made in FileDO (the new row exists first, so quota is held at once). */
export const TASK_FILECOPY_SCHEMA = `
  CREATE TABLE IF NOT EXISTS tk_filecopy(id TEXT PRIMARY KEY, src TEXT NOT NULL) WITHOUT ROWID;`;

/** Names written into a card's description from the meeting room, so that erasing a person can take them out again. */
export const TASK_MEET_NAMES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS tk_meet_names(card INTEGER NOT NULL, uid TEXT NOT NULL, line TEXT NOT NULL,
    PRIMARY KEY(card, uid)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS tk_meet_names_uid ON tk_meet_names(uid);`;

/**
 * Projects, sprints, rules, stars, links, votes and list watching (ADR 0050), and the columns they need. A function
 * because SQLite has no `ADD COLUMN IF NOT EXISTS`: running it twice changes nothing.
 */
export function taskMoreSchema(sql: SqlStorage) {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS tk_projects(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
      descr TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', start TEXT NOT NULL DEFAULT '',
      due TEXT NOT NULL DEFAULT '', closed INTEGER, by TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS tk_sprints(id INTEGER PRIMARY KEY AUTOINCREMENT, board INTEGER NOT NULL, name TEXT NOT NULL,
      goal TEXT NOT NULL DEFAULT '', start TEXT NOT NULL DEFAULT '', fin TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'plan', began INTEGER, ended INTEGER, stat TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS tk_sprints_board ON tk_sprints(board, state);
    CREATE TABLE IF NOT EXISTS tk_rules(id INTEGER PRIMARY KEY AUTOINCREMENT, board INTEGER NOT NULL, name TEXT NOT NULL,
      trig TEXT NOT NULL, acts TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0, by TEXT NOT NULL DEFAULT '',
      at INTEGER NOT NULL, next INTEGER);
    CREATE INDEX IF NOT EXISTS tk_rules_board ON tk_rules(board);
    CREATE TABLE IF NOT EXISTS tk_stars(uid TEXT NOT NULL, board INTEGER NOT NULL, PRIMARY KEY(uid, board)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS tk_stars_board ON tk_stars(board);
    CREATE TABLE IF NOT EXISTS tk_links(id INTEGER PRIMARY KEY AUTOINCREMENT, card INTEGER NOT NULL, url TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '', uid TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS tk_links_card ON tk_links(card, id);
    CREATE INDEX IF NOT EXISTS tk_links_uid ON tk_links(uid);
    CREATE TABLE IF NOT EXISTS tk_votes(card INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(card, uid)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS tk_votes_uid ON tk_votes(uid);
    CREATE TABLE IF NOT EXISTS tk_list_watch(list INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(list, uid)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS tk_list_watch_uid ON tk_list_watch(uid);`);
  const columns: [table: string, column: string, type: string][] = [
    ['tk_boards', 'descr', "TEXT NOT NULL DEFAULT ''"],
    ['tk_boards', 'closed', 'INTEGER'],
    ['tk_boards', 'project', 'INTEGER'],
    ['tk_boards', 'agile', 'INTEGER NOT NULL DEFAULT 0'],
    ['tk_lists', 'color', "TEXT NOT NULL DEFAULT ''"],
    ['tk_lists', 'lim', 'INTEGER NOT NULL DEFAULT 0'],
    ['tk_lists', 'stage', "TEXT NOT NULL DEFAULT ''"],
    ['tk_cards', 'pts', 'REAL'],
    ['tk_cards', 'sprint', 'INTEGER'],
    ['tk_cards', 'done_at', 'INTEGER'],
    ['tk_notice', 'ev', "TEXT NOT NULL DEFAULT ''"],
  ];
  const have = new Set(
    sql
      .exec<{ c: string }>(
        `SELECT m.name || '.' || p.name AS c FROM sqlite_master m JOIN pragma_table_info(m.name) p
         WHERE m.type = 'table' AND m.name IN ('tk_boards', 'tk_lists', 'tk_cards', 'tk_notice')`,
      )
      .toArray()
      .map((r) => r.c),
  );
  for (const [table, column, type] of columns)
    if (!have.has(`${table}.${column}`)) sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  // the day an already finished card was finished is not known: the last change to it is the nearest there is
  sql.exec('UPDATE tk_cards SET done_at = active WHERE done = 1 AND done_at IS NULL');
  sql.exec('CREATE INDEX IF NOT EXISTS tk_cards_sprint ON tk_cards(sprint) WHERE sprint IS NOT NULL');
}

/** Mirror cards (ADR 0052): a card that shows another one names it here. Running it twice changes nothing. */
export function taskMirrorSchema(sql: SqlStorage) {
  if (!sql.exec("SELECT 1 FROM pragma_table_info('tk_cards') WHERE name = 'mirror'").toArray().length)
    sql.exec('ALTER TABLE tk_cards ADD COLUMN mirror INTEGER');
  sql.exec('CREATE INDEX IF NOT EXISTS tk_cards_mirror ON tk_cards(mirror) WHERE mirror IS NOT NULL');
}

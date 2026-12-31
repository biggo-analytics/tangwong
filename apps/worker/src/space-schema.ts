import { defaultTableName, GAMES, gameOfTable, STARTER_TABLES } from '@tangwong/games';
import {
  DECORATOR_ROLE_ID,
  DEFAULT_ROLES,
  extractLinks,
  HELPER_ROLE_ID,
  LEGACY_BY,
  legacySet,
  MAP_LATEST,
  type MapVersion,
  mapOf,
  planFuse,
  planUnderHouse,
  type TableConf,
  TILE,
  type UnderPlan,
  type UnderRow,
} from '@tangwong/protocol';
import { AREA_SCHEMA, areaUndoSchema } from './areas';
import { CALENDAR_SCHEMA } from './calendar-schema';
import { HOUSE_MAIL_SCHEMA } from './house-mail';
import { LEAVE_SCHEMA, leaveColumns } from './leave-schema';
import { MEET_PLAN_SCHEMA } from './meet-plan-schema';
import {
  TASK_FILE_SCHEMA,
  TASK_FILECOPY_SCHEMA,
  TASK_MEET_NAMES_SCHEMA,
  TASK_SCHEMA,
  taskMirrorSchema,
  taskMoreSchema,
} from './task-schema';
import { TEAM_SCHEMA } from './team-store';
import { USAGE_SCHEMA } from './usage';
import { WORK_SCHEMA } from './work-store';

/** Houses from before table settings (and new houses) run the first table of every starter game. */
export const DEFAULT_TABLES: TableConf[] = STARTER_TABLES.map((table) => ({
  table,
  game: gameOfTable(table)!.id,
  name: defaultTableName(table),
}));

export type DecorRow = {
  id: number;
  item: string;
  x: number;
  y: number;
  turn: number;
  flip: number;
  on_: number;
  w: number | null;
  h: number | null;
  desk: number | null;
  tbl: string | null;
  /** 0 by base line, 1 in front of its neighbours, -1 behind them. */
  layer: number;
  by: string;
  at: number;
};

/** What the 'bath' prefab names its room (kept as text: a shipped migration must not follow later renames). */
const BATH_NAME = 'ห้องน้ำ';

/** The map version in a house's kv (a house without one is a v1 house). */
export const mapOfKv = (sql: SqlStorage): MapVersion =>
  mapOf(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'map'").toArray()[0]?.v);

export function seedHouseFurniture(sql: SqlStorage) {
  const at = Date.now();
  // the set is the house's map version's (a house migrating from nothing is a new one: see migrate())
  for (const p of legacySet(mapOfKv(sql)).first)
    sql.exec(
      'INSERT INTO decor(item, x, y, turn, flip, by, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      p.item,
      p.x,
      p.y,
      p.turn ?? 0,
      p.flip ? 1 : 0,
      LEGACY_BY,
      at,
    );
}
/**
 * The first house's game spots (XO easel, pok deng mat, dummy cot) and its two fans, as pieces of their own (the second list of
 * packages/protocol/src/legacy.ts). A game spot takes the first table of its game that this house runs and no piece owns yet; XO was never a
 * starter game, so a house with no XO table gets xo-1 opened (the table object itself starts on first use, like a starter table).
 */
export function seedGameSpots(sql: SqlStorage) {
  const at = Date.now();
  const raw = sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'tables'").toArray()[0]?.v;
  const confs: TableConf[] = raw ? (JSON.parse(raw) as TableConf[]) : [...DEFAULT_TABLES];
  const owned = new Set(
    sql
      .exec<{ tbl: string }>('SELECT tbl FROM decor WHERE tbl IS NOT NULL AND gone_with IS NULL')
      .toArray()
      .map((r) => r.tbl),
  );
  let added = false;
  for (const p of legacySet(mapOfKv(sql)).games) {
    let tbl: string | null = null;
    if (p.game) {
      const mine = confs
        .filter((c) => c.game === p.game && !owned.has(c.table))
        .sort((a, b) => (a.table < b.table ? -1 : 1))[0];
      if (mine) tbl = mine.table;
      else if (p.ensure && !confs.some((c) => c.table === p.ensure) && !owned.has(p.ensure)) {
        confs.push({ table: p.ensure, game: p.game, name: defaultTableName(p.ensure) });
        added = true;
        tbl = p.ensure;
      }
      if (tbl) owned.add(tbl);
    }
    sql.exec(
      'INSERT INTO decor(item, x, y, turn, flip, tbl, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      p.item,
      p.x,
      p.y,
      p.turn ?? 0,
      p.flip ? 1 : 0,
      tbl,
      LEGACY_BY,
      at,
    );
  }
  if (added) {
    const key = (c: TableConf) => `${GAMES.findIndex((g) => g.id === c.game)}:${c.table}`;
    const list = JSON.stringify([...confs].sort((a, b) => (key(a) < key(b) ? -1 : 1)));
    sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('tables', ?)", list);
  }
}

/**
 * The under-house of a map v2 house shrank (packages/protocol/src/under-house.ts): the house's own pieces move from their old
 * places to the new places of the same entries, and what people placed or moved that no longer fits (off the smaller floor,
 * on the moved whisper room, entrance or stairs) goes to the nearest free valid spot, a desk with its chair and what lies on
 * it as one. Whatever finds no spot is hidden like a deleted piece (undo bin). Only for a map v2 house; running it again moves
 * nothing, because everything is already where it should be. What was done is kept in kv 'under_move'.
 */
export function moveUnderHouse(sql: SqlStorage) {
  if (mapOfKv(sql) !== 'v2') return;
  movePieces(sql, planUnderHouse, 'under_move');
}

/**
 * A fused plan (compact-c, packages/protocol/src/under-house.ts planFuse) is placed in a map v2 house, or the house already had it
 * when this migration ran: everything of the old map that is not inside the building (yard, stairs, lawn, the strip above the back
 * wall) moves onto the under-house's floor, the same way. A house without a fused plan is left alone. What was done is kept in kv
 * 'fuse_move'; the house's kv 'fuse' is the flag the layout carries.
 */
export function moveFused(sql: SqlStorage) {
  if (mapOfKv(sql) !== 'v2') return;
  if (sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'fuse'").toArray()[0]?.v !== '1') return;
  movePieces(sql, planFuse, 'fuse_move');
}

/** Move (or hide) the pieces a planner says, and keep what was done in kv under `key`. */
export function movePieces(
  sql: SqlStorage,
  planner: (live: UnderRow[], hidden: UnderRow[], allowed: (x: number, y: number) => boolean) => UnderPlan,
  key: string,
): UnderPlan {
  const cols = 'id, item, x, y, turn, flip, w, h, desk, tbl, by';
  const row = (r: DecorRow): UnderRow => ({
    id: r.id,
    item: r.item,
    x: r.x,
    y: r.y,
    turn: r.turn,
    flip: !!r.flip,
    ...(r.w != null ? { w: r.w } : {}),
    ...(r.h != null ? { h: r.h } : {}),
    ...(r.desk != null ? { desk: r.desk } : {}),
    tbl: r.tbl,
    by: r.by,
  });
  const live = sql.exec<DecorRow>(`SELECT ${cols} FROM decor WHERE gone_with IS NULL ORDER BY id`).toArray();
  const bin = sql.exec<DecorRow>(`SELECT ${cols} FROM decor WHERE gone_with = 0 ORDER BY id`).toArray();
  // (a room someone owns takes no furniture of others: none can stand in the house, but the rule is the placing rule)
  const rooms = sql
    .exec<{ x: number; y: number; w: number; h: number; owner: string | null }>(
      'SELECT x, y, w, h, owner FROM rooms WHERE deleted_at IS NULL AND owner IS NOT NULL',
    )
    .toArray();
  const allowed = (x: number, y: number) =>
    !rooms.some(
      (r) =>
        Math.floor(x / TILE) >= r.x &&
        Math.floor(x / TILE) < r.x + r.w &&
        Math.floor((y - 1) / TILE) >= r.y &&
        Math.floor((y - 1) / TILE) < r.y + r.h,
    );
  const plan = planner(live.map(row), bin.map(row), allowed);
  for (const m of plan.moves) sql.exec('UPDATE decor SET x = ?, y = ? WHERE id = ?', m.x, m.y, m.id);
  if (plan.hide.length) {
    const batch = Number(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'decor_batch'").toArray()[0]?.v ?? 0) + 1;
    sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('decor_batch', ?)", String(batch));
    const at = Date.now();
    for (const id of plan.hide)
      sql.exec(
        'UPDATE decor SET gone_with = 0, gone_at = ?, gone_by = (SELECT by FROM decor WHERE id = ?), gone_batch = ? WHERE id = ? AND gone_with IS NULL',
        at,
        id,
        batch,
        id,
      );
  }
  const item = new Map([...live, ...bin].map((r) => [r.id, r]));
  const report = {
    seeded: plan.moves.filter((m) => m.why === 'seed').length,
    moved: plan.moves
      .filter((m) => m.why === 'off')
      .map((m) => ({
        id: m.id,
        item: item.get(m.id)?.item,
        from: [item.get(m.id)?.x, item.get(m.id)?.y],
        to: [m.x, m.y],
      })),
    hidden: plan.hide.map((id) => ({ id, item: item.get(id)?.item, at: [item.get(id)?.x, item.get(id)?.y] })),
    kept: plan.kept.map((id) => ({ id, item: item.get(id)?.item, at: [item.get(id)?.x, item.get(id)?.y] })),
  };
  sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', key, JSON.stringify(report));
  return plan;
}

/** Schema changes after v0, applied in order and recorded in kv('schema'). Never edit a shipped entry. */
const MIGRATIONS: (string | ((sql: SqlStorage) => void))[] = [
  `ALTER TABLE chat ADD COLUMN file TEXT;
   ALTER TABLE chat ADD COLUMN fid TEXT;
   CREATE INDEX IF NOT EXISTS chat_fid ON chat(fid);
   CREATE TABLE IF NOT EXISTS dg_strokes(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);`,
  'ALTER TABLE events ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;',
  'CREATE TABLE IF NOT EXISTS meet_strokes(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);',
  'CREATE TABLE IF NOT EXISTS meet_chat(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);',
  `ALTER TABLE chat ADD COLUMN ch INTEGER NOT NULL DEFAULT 0;
   CREATE INDEX IF NOT EXISTS chat_ch ON chat(ch);
   CREATE TABLE IF NOT EXISTS channels(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, members TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL);`,
  'CREATE TABLE IF NOT EXISTS decor(id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL);',
  `ALTER TABLE decor ADD COLUMN turn INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE decor ADD COLUMN flip INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE decor ADD COLUMN on_ INTEGER NOT NULL DEFAULT 0;`,
  'ALTER TABLE members ADD COLUMN decor INTEGER NOT NULL DEFAULT 0;',
  // private messages: (a, b) is the pair with a < b, uid the sender; dm_read keeps how far each person has read
  `CREATE TABLE IF NOT EXISTS dm(id INTEGER PRIMARY KEY AUTOINCREMENT, a TEXT NOT NULL, b TEXT NOT NULL, uid TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS dm_pair ON dm(a, b);
   CREATE TABLE IF NOT EXISTS dm_read(uid TEXT NOT NULL, peer TEXT NOT NULL, upto INTEGER NOT NULL, PRIMARY KEY(uid, peer));`,
  // stretchable tables: size in map px (NULL = the picture's own size)
  `ALTER TABLE decor ADD COLUMN w INTEGER;
   ALTER TABLE decor ADD COLUMN h INTEGER;`,
  // room builder: land plots, rooms (deleted_at = soft delete, brought back by undo) and corridors, in tiles;
  // gone_with hides furniture together with the room it stands in
  `CREATE TABLE IF NOT EXISTS land(id INTEGER PRIMARY KEY AUTOINCREMENT, x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS rooms(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '', x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, floor INTEGER NOT NULL DEFAULT 0, wall INTEGER NOT NULL DEFAULT 0, by TEXT NOT NULL, at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE TABLE IF NOT EXISTS corridors(id INTEGER PRIMARY KEY AUTOINCREMENT, x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, floor INTEGER NOT NULL DEFAULT 0, by TEXT NOT NULL, at INTEGER NOT NULL);
   ALTER TABLE decor ADD COLUMN gone_with INTEGER;`,
  // doors opened by hand (the ประตู tool), in tiles
  'CREATE TABLE IF NOT EXISTS doors(id INTEGER PRIMARY KEY AUTOINCREMENT, x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL);',
  // interior walls (partitions) inside rooms, in tiles; gone_with hides them together with a deleted room
  'CREATE TABLE IF NOT EXISTS walls(id INTEGER PRIMARY KEY AUTOINCREMENT, x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL, gone_with INTEGER);',
  // room ownership: priv = a private room that can have an owner (rooms placed before this existed are found by the
  // names of the private ready-made rooms), owner = uid, locked, plate = a name the owner gave the door plate;
  // room_pass = a knock that was answered "ให้เข้า" (spent when the visitor walks in, or when it runs out)
  `ALTER TABLE rooms ADD COLUMN priv INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE rooms ADD COLUMN owner TEXT;
   ALTER TABLE rooms ADD COLUMN locked INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE rooms ADD COLUMN plate TEXT NOT NULL DEFAULT '';
   CREATE TABLE IF NOT EXISTS room_pass(room INTEGER NOT NULL, uid TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(room, uid));
   UPDATE rooms SET priv = 1 WHERE name IN ('ห้องส่วนตัว (ทำงาน)', 'ห้องส่วนตัว (พักผ่อน)', 'ห้องส่วนตัว (ทำงาน + พักผ่อน)');`,
  // desks: an office chair (decor id) that someone keeps as their own; desk_sit = who sits at a chair now (off_since
  // is when that person went offline: they stand up after DESK_OFFLINE_MS)
  `CREATE TABLE IF NOT EXISTS desks(chair INTEGER PRIMARY KEY, owner TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS desk_sit(chair INTEGER PRIMARY KEY, uid TEXT NOT NULL, off_since INTEGER);`,
  // chat message actions: kind 'c' = a house/room message (chat.id), 'd' = a private message (dm.id). reactions: one row per
  // person per emoji; pins: one per message; saved: a person's own list; marks: "unread from here", conv = 'c:<room>' or 'd:<peer>'
  `CREATE TABLE IF NOT EXISTS reactions(kind TEXT NOT NULL, id INTEGER NOT NULL, emoji TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(kind, id, emoji, uid));
   CREATE TABLE IF NOT EXISTS pins(kind TEXT NOT NULL, id INTEGER NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(kind, id));
   CREATE TABLE IF NOT EXISTS saved(uid TEXT NOT NULL, kind TEXT NOT NULL, id INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(uid, kind, id));
   CREATE TABLE IF NOT EXISTS marks(uid TEXT NOT NULL, conv TEXT NOT NULL, id INTEGER NOT NULL, PRIMARY KEY(uid, conv));`,
  // all chat history is kept (nothing is pruned). Paging, files and links, and search need these:
  // indexes for paging by id inside one conversation; links found in messages (ch = room, or -1 for a private chat with
  // pair a < b); full-text indexes over the message text (trigram, so Thai without spaces is found by any 3+ letters)
  `CREATE INDEX IF NOT EXISTS chat_ch_id ON chat(ch, id);
   CREATE INDEX IF NOT EXISTS chat_files ON chat(ch, id) WHERE file IS NOT NULL;
   CREATE INDEX IF NOT EXISTS dm_pair_id ON dm(a, b, id);
   CREATE TABLE IF NOT EXISTS links(kind TEXT NOT NULL, id INTEGER NOT NULL, url TEXT NOT NULL, domain TEXT NOT NULL, label TEXT NOT NULL, ltype TEXT NOT NULL, at INTEGER NOT NULL, ch INTEGER NOT NULL, a TEXT NOT NULL DEFAULT '', b TEXT NOT NULL DEFAULT '', PRIMARY KEY(kind, id, url));
   CREATE INDEX IF NOT EXISTS links_conv ON links(kind, ch, id);
   CREATE VIRTUAL TABLE IF NOT EXISTS chat_fts USING fts5(text, content='chat', content_rowid='id', tokenize='trigram');
   CREATE VIRTUAL TABLE IF NOT EXISTS dm_fts USING fts5(text, content='dm', content_rowid='id', tokenize='trigram');
   CREATE TRIGGER IF NOT EXISTS chat_fts_ai AFTER INSERT ON chat BEGIN INSERT INTO chat_fts(rowid, text) VALUES (new.id, new.text); END;
   CREATE TRIGGER IF NOT EXISTS chat_fts_ad AFTER DELETE ON chat BEGIN INSERT INTO chat_fts(chat_fts, rowid, text) VALUES ('delete', old.id, old.text); END;
   CREATE TRIGGER IF NOT EXISTS dm_fts_ai AFTER INSERT ON dm BEGIN INSERT INTO dm_fts(rowid, text) VALUES (new.id, new.text); END;
   CREATE TRIGGER IF NOT EXISTS dm_fts_ad AFTER DELETE ON dm BEGIN INSERT INTO dm_fts(dm_fts, rowid, text) VALUES ('delete', old.id, old.text); END;
   INSERT INTO chat_fts(chat_fts) VALUES ('rebuild');
   INSERT INTO dm_fts(dm_fts) VALUES ('rebuild');`,
  // links of the messages written before this existed
  (sql) => {
    const put = (kind: 'c' | 'd', r: { id: number; text: string; at: number; ch?: number; a?: string; b?: string }) => {
      for (const l of extractLinks(r.text))
        sql.exec(
          'INSERT OR IGNORE INTO links(kind, id, url, domain, label, ltype, at, ch, a, b) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          kind,
          r.id,
          l.url,
          l.domain,
          l.label,
          l.type,
          r.at,
          kind === 'c' ? (r.ch ?? 0) : -1,
          r.a ?? '',
          r.b ?? '',
        );
    };
    for (const r of sql
      .exec<{ id: number; text: string; at: number; ch: number }>(
        "SELECT id, text, at, ch FROM chat WHERE scope = 'all' AND text LIKE '%http%'",
      )
      .toArray())
      put('c', r);
    for (const r of sql
      .exec<{ id: number; text: string; at: number; a: string; b: string }>(
        "SELECT id, text, at, a, b FROM dm WHERE text LIKE '%http%'",
      )
      .toArray())
      put('d', r);
  },
  // threads (parent = the message replied to, also = the reply is shown in the room too), the threads a person follows
  // (active 0 = they turned it off), how far each person has read a thread, and the activity feed
  `ALTER TABLE chat ADD COLUMN parent INTEGER;
   ALTER TABLE chat ADD COLUMN also INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE dm ADD COLUMN parent INTEGER;
   ALTER TABLE dm ADD COLUMN also INTEGER NOT NULL DEFAULT 0;
   CREATE INDEX IF NOT EXISTS chat_parent ON chat(parent) WHERE parent IS NOT NULL;
   CREATE INDEX IF NOT EXISTS dm_parent ON dm(parent) WHERE parent IS NOT NULL;
   CREATE TABLE IF NOT EXISTS follows(uid TEXT NOT NULL, kind TEXT NOT NULL, id INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(uid, kind, id));
   CREATE TABLE IF NOT EXISTS thread_read(uid TEXT NOT NULL, kind TEXT NOT NULL, id INTEGER NOT NULL, upto INTEGER NOT NULL, PRIMARY KEY(uid, kind, id));
   CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, type TEXT NOT NULL, kind TEXT NOT NULL, mid INTEGER NOT NULL, actor TEXT NOT NULL, emoji TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX IF NOT EXISTS activity_uid ON activity(uid, id);`,
  // small pieces on a desk top: the chair id of the desk they belong to (NULL = ordinary furniture)
  'ALTER TABLE decor ADD COLUMN desk INTEGER;',
  // gone_with hides a door together with the deleted room it was cut in (undo brings it back)
  'ALTER TABLE doors ADD COLUMN gone_with INTEGER;',
  // the first house's own furniture (it used to be drawn into the map, so nobody could move it): one decor row per piece,
  // once per house because a migration runs once. `by` = LEGACY_BY tells them from what people placed.
  seedHouseFurniture,
  // a deleted piece is hidden, not dropped: gone_with = 0 (no room has id 0, so every "gone_with IS NULL" query skips it),
  // when and by whom, and which delete it belonged to (decor.undo brings back the last one)
  `ALTER TABLE decor ADD COLUMN gone_at INTEGER;
   ALTER TABLE decor ADD COLUMN gone_by TEXT;
   ALTER TABLE decor ADD COLUMN gone_batch INTEGER;`,
  // board-game sets: the table (xo-1, chs-2 …) that belongs to a placed set (NULL = ordinary furniture)
  'ALTER TABLE decor ADD COLUMN tbl TEXT;',
  // the first house's game spots (XO easel, pok deng mat, dummy cot) and its two fans, as pieces of their own (LEGACY_V2).
  // A game spot takes the first table of its game that this house runs and no piece owns yet; XO was never a starter game,
  // so a house with no XO table gets xo-1 opened (the table object itself starts on first use, like a starter table).
  seedGameSpots,
  // Web Push (ADR 0019): the browsers each member asked this house to notify (vapid = the start of the server key they
  // subscribed with); push_batch = per person and conversation key, when the last push went out and what is counted
  // since (line = the newest counted message's notification text and actor = who wrote it, both emptied once sent);
  // push_out = pushes waiting to be sent (seconds)
  `CREATE TABLE IF NOT EXISTS push_subs(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, vapid TEXT NOT NULL, at INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS push_subs_uid ON push_subs(uid);
   CREATE TABLE IF NOT EXISTS push_batch(uid TEXT NOT NULL, key TEXT NOT NULL, last INTEGER NOT NULL, pending INTEGER NOT NULL, total INTEGER NOT NULL, line TEXT NOT NULL, actor TEXT NOT NULL, PRIMARY KEY(uid, key));
   CREATE TABLE IF NOT EXISTS push_out(id INTEGER PRIMARY KEY AUTOINCREMENT, sub INTEGER NOT NULL, uid TEXT NOT NULL, actor TEXT NOT NULL, msg TEXT NOT NULL, ttl INTEGER NOT NULL, at INTEGER NOT NULL);`,
  // meeting rooms built from the ห้องประชุม ready-made room: rooms.meet marks one, and its board and chat rows carry the
  // room (a zone id) they belong to. Everything that existed before is the built-in meeting room, 'meet'
  `ALTER TABLE rooms ADD COLUMN meet INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE meet_chat ADD COLUMN room TEXT NOT NULL DEFAULT 'meet';
   ALTER TABLE meet_strokes ADD COLUMN room TEXT NOT NULL DEFAULT 'meet';
   CREATE INDEX IF NOT EXISTS meet_chat_room ON meet_chat(room, id);
   CREATE INDEX IF NOT EXISTS meet_strokes_room ON meet_strokes(room, id);`,
  // room voice: voice = 'room' (everyone inside hears each other) or 'near' (only those in each other's circle),
  // auto_mute = walking in turns the visitor's mic off
  // (a function so that running it again, as the migration tests do, finds the columns there and leaves them)
  (sql) => {
    const have = new Set(
      sql
        .exec<{ name: string }>("SELECT name FROM pragma_table_info('rooms')")
        .toArray()
        .map((c) => c.name),
    );
    if (!have.has('voice')) sql.exec("ALTER TABLE rooms ADD COLUMN voice TEXT NOT NULL DEFAULT 'room'");
    if (!have.has('auto_mute')) {
      sql.exec('ALTER TABLE rooms ADD COLUMN auto_mute INTEGER NOT NULL DEFAULT 0');
      // bathrooms built before this existed ask for it too; only here, once, so a bath where someone later turned it off stays off
      sql.exec('UPDATE rooms SET auto_mute = 1 WHERE priv = 0 AND name = ?', BATH_NAME);
    }
  },

  // the map version (map.ts): a house that has no value yet is one made before map versions, so it keeps the map it has
  // ('v1'); a new house had 'v2' written before its first step (migrate()), which this leaves alone
  "INSERT OR IGNORE INTO kv(k, v) VALUES ('map', 'v1');",

  // roles (ADR: house roles): members.roles holds the ids of the roles a member has (a JSON list), the definitions are the
  // kv row 'roles'. Every house gets the two default roles; each moderator ('mod') becomes a member holding ผู้ช่วยดูแล and
  // each member allowed to decorate holds ช่างตกแต่ง. members.decor stays in the table, no longer read.
  // (a function so that running it again, as the migration tests do, leaves what is there)
  (sql) => {
    const have = new Set(
      sql
        .exec<{ name: string }>("SELECT name FROM pragma_table_info('members')")
        .toArray()
        .map((c) => c.name),
    );
    if (!have.has('roles')) sql.exec("ALTER TABLE members ADD COLUMN roles TEXT NOT NULL DEFAULT '[]'");
    sql.exec("INSERT OR IGNORE INTO kv(k, v) VALUES ('roles', ?)", JSON.stringify(DEFAULT_ROLES));
    const give = (where: string, id: string) => {
      for (const r of sql
        .exec<{ uid: string; roles: string }>(`SELECT uid, roles FROM members WHERE ${where}`)
        .toArray()) {
        const held = JSON.parse(r.roles) as string[];
        if (!held.includes(id))
          sql.exec('UPDATE members SET roles = ? WHERE uid = ?', JSON.stringify([...held, id]), r.uid);
      }
    };
    give("role = 'mod'", HELPER_ROLE_ID);
    give("role = 'member' AND decor = 1 AND banned = 0", DECORATOR_ROLE_ID);
    sql.exec("UPDATE members SET role = 'member' WHERE role = 'mod'");
  },
  // the house's own standing fans are gone (their animation kept the map repainting): only the pieces the house itself
  // seeded (by = LEGACY_BY), never a fan a person placed. Deleted outright; idempotent.
  (sql) => {
    sql.exec("DELETE FROM decor WHERE item = 'legacy-fan' AND by = ?", LEGACY_BY);
  },
  // the under-house of a map v2 house shrank: its furniture moves with it (house pieces to the new places, the others to the
  // nearest free valid spot, desks as one; what finds no spot is hidden). Houses of map v1 are left alone.
  moveUnderHouse,

  // a fused plan (compact-c) joins the under-house and the room block into one building: the old map's yard, stairs and lawn are
  // gone, so a house that already has the plan (its kv 'fuse') moves what stood there onto the floor. A house without it is left alone
  // (placing the plan does the same move at that moment).
  moveFused,

  // a file sent in a private chat: its announcement carries the file (JSON) and its id, like a chat message
  (sql) => {
    const cols = sql.exec<{ name: string }>('PRAGMA table_info(dm)').toArray();
    for (const c of ['file', 'fid'])
      if (!cols.some((x) => x.name === c)) sql.exec(`ALTER TABLE dm ADD COLUMN ${c} TEXT`);
    sql.exec('CREATE INDEX IF NOT EXISTS dm_fid ON dm(fid) WHERE fid IS NOT NULL');
  },
  // a chat message that is a live card of a vote (social votes live in kv, this only says which message shows which)
  'CREATE TABLE IF NOT EXISTS vote_cards(chat INTEGER PRIMARY KEY, vote INTEGER NOT NULL);',
  // which side of its neighbours a piece is drawn on: 0 by its base line, 1 in front of them, -1 behind them
  (sql) => {
    const has = sql
      .exec<{ name: string }>("SELECT name FROM pragma_table_info('decor')")
      .toArray()
      .some((c) => c.name === 'layer');
    if (!has) sql.exec('ALTER TABLE decor ADD COLUMN layer INTEGER NOT NULL DEFAULT 0;');
  },
  // board notes: the picture file ids of a note (a JSON list, empty when none) and whether it is pinned to the top
  (sql) => {
    const have = new Set(
      sql
        .exec<{ name: string }>("SELECT name FROM pragma_table_info('notes')")
        .toArray()
        .map((c) => c.name),
    );
    if (!have.has('pics')) sql.exec("ALTER TABLE notes ADD COLUMN pics TEXT NOT NULL DEFAULT ''");
    if (!have.has('pinned')) sql.exec('ALTER TABLE notes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0');
  },
  // hearts and comments on board notes (they go with the note, and with a person who forgets themselves)
  (sql) => {
    sql.exec(
      'CREATE TABLE IF NOT EXISTS note_hearts(note INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(note, uid)) WITHOUT ROWID',
    );
    sql.exec(
      'CREATE TABLE IF NOT EXISTS note_comments(id INTEGER PRIMARY KEY AUTOINCREMENT, note INTEGER NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, reply INTEGER NOT NULL DEFAULT 0, gone INTEGER NOT NULL DEFAULT 0)',
    );
    sql.exec('CREATE INDEX IF NOT EXISTS note_comments_note ON note_comments(note)');
    sql.exec('CREATE INDEX IF NOT EXISTS note_hearts_uid ON note_hearts(uid)');
  },
  // a picture file id on a comment (empty when none)
  (sql) => {
    const has = sql
      .exec<{ name: string }>("SELECT name FROM pragma_table_info('note_comments')")
      .toArray()
      .some((c) => c.name === 'pic');
    if (!has) sql.exec("ALTER TABLE note_comments ADD COLUMN pic TEXT NOT NULL DEFAULT ''");
  },
  // messages to the people nearby are no longer stored: remove the ones kept so far, with whatever hung on them
  (sql) => {
    const gone = "(SELECT id FROM chat WHERE scope = 'near')";
    for (const t of ['reactions', 'pins', 'saved', 'links'])
      sql.exec(`DELETE FROM ${t} WHERE kind = 'c' AND id IN ${gone}`);
    sql.exec(`DELETE FROM activity WHERE kind = 'c' AND mid IN ${gone}`);
    sql.exec("DELETE FROM chat WHERE scope = 'near'");
  },
  // a message its writer changed: when (shown as "edited"); the search index follows the new text
  `CREATE TABLE IF NOT EXISTS msg_edit(kind TEXT NOT NULL, id INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(kind, id)) WITHOUT ROWID;
   CREATE TRIGGER IF NOT EXISTS chat_fts_au AFTER UPDATE OF text ON chat BEGIN INSERT INTO chat_fts(chat_fts, rowid, text) VALUES ('delete', old.id, old.text); INSERT INTO chat_fts(rowid, text) VALUES (new.id, new.text); END;
   CREATE TRIGGER IF NOT EXISTS dm_fts_au AFTER UPDATE OF text ON dm BEGIN INSERT INTO dm_fts(dm_fts, rowid, text) VALUES ('delete', old.id, old.text); INSERT INTO dm_fts(rowid, text) VALUES (new.id, new.text); END;`,
  // messages written now and posted later (one row per waiting message; the house alarm posts them)
  `CREATE TABLE IF NOT EXISTS chat_sched(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, ch INTEGER NOT NULL, peer TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, at INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS chat_sched_uid ON chat_sched(uid);
   CREATE INDEX IF NOT EXISTS chat_sched_at ON chat_sched(at);`,
  // "เตือนฉันทีหลัง": one row per person and message ('c' = chat.id, 'd' = dm.id), gone once it fires
  `CREATE TABLE IF NOT EXISTS chat_remind(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, kind TEXT NOT NULL, mid INTEGER NOT NULL, at INTEGER NOT NULL, UNIQUE(uid, kind, mid));
   CREATE INDEX IF NOT EXISTS chat_remind_at ON chat_remind(at);`,
  // open chat rooms (anyone may join) and a line about each room
  (sql) => {
    const have = new Set(
      sql
        .exec<{ name: string }>("SELECT name FROM pragma_table_info('channels')")
        .toArray()
        .map((c) => c.name),
    );
    if (!have.has('open')) sql.exec('ALTER TABLE channels ADD COLUMN open INTEGER NOT NULL DEFAULT 0');
    if (!have.has('about')) sql.exec("ALTER TABLE channels ADD COLUMN about TEXT NOT NULL DEFAULT ''");
  },
  // roles that could manage chat (and so made private rooms until now) keep making them
  (sql) => {
    const row = sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'roles'").toArray()[0];
    if (!row) return;
    const roles = JSON.parse(row.v) as { perms: string[] }[];
    for (const r of roles)
      if (r.perms.includes('chat') && !r.perms.includes('channels.private')) r.perms.push('channels.private');
    sql.exec("UPDATE kv SET v = ? WHERE k = 'roles'", JSON.stringify(roles));
  },
  // private group chats live in the channels table, marked by grp
  (sql) => {
    const have = sql.exec<{ name: string }>("SELECT name FROM pragma_table_info('channels')").toArray();
    if (!have.some((c) => c.name === 'grp')) sql.exec('ALTER TABLE channels ADD COLUMN grp INTEGER NOT NULL DEFAULT 0');
  },
  // GitHub cards in a room's chat: a card (JSON) and the ref (PR or run) that later events replace it by
  (sql) => {
    const have = new Set(
      sql
        .exec<{ name: string }>("SELECT name FROM pragma_table_info('meet_chat')")
        .toArray()
        .map((c) => c.name),
    );
    if (!have.has('card')) sql.exec('ALTER TABLE meet_chat ADD COLUMN card TEXT');
    if (!have.has('ref')) sql.exec('ALTER TABLE meet_chat ADD COLUMN ref TEXT');
    sql.exec('CREATE INDEX IF NOT EXISTS meet_chat_ref ON meet_chat(room, ref)');
  },
  // task boards (ADR 0038): boards, lists, cards, checklists, comments, fields, history and notices
  TASK_SCHEMA,
  // task attachments (ADR 0041): who may see which file, and what still has to leave FileDO
  TASK_FILE_SCHEMA,
  // copying a card with its files: copies FileDO still has to make
  TASK_FILECOPY_SCHEMA,
  // names a meeting action item wrote on a card, for erasure
  TASK_MEET_NAMES_SCHEMA,
  // calls to people who were away (ADR 0045): waiting ones, and missed ones not yet seen
  'CREATE TABLE IF NOT EXISTS calls(caller TEXT NOT NULL, callee TEXT NOT NULL, at INTEGER NOT NULL, pushed INTEGER NOT NULL DEFAULT 0, missed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(caller, callee))',
  // when those calls rang their devices, for the limit per pair (kept an hour)
  'CREATE TABLE IF NOT EXISTS call_rings(caller TEXT NOT NULL, callee TEXT NOT NULL, at INTEGER NOT NULL)',
  // projects, sprints, rules, links, votes and list watching on the task boards (ADR 0050)
  taskMoreSchema,
  // every chat line wrote index rows for nothing: chat_ch and dm_pair hold what chat_ch_id and dm_pair_id hold (an index
  // ends with the row's id by itself), and few lines carry a file
  `DROP INDEX IF EXISTS chat_ch;
   DROP INDEX IF EXISTS dm_pair;
   DROP INDEX IF EXISTS chat_fid;
   CREATE INDEX chat_fid ON chat(fid) WHERE fid IS NOT NULL;`,
  // meeting rooms linked to a task board, and the plans made from what was said there (ADR 0051)
  MEET_PLAN_SCHEMA,
  // cards that show a card of another list or board (ADR 0052)
  taskMirrorSchema,
  // the areas beside the house and their furniture (ADR 0053)
  AREA_SCHEMA,
  areaUndoSchema,
  // the checklist lines that somebody has to be told about, so that no edit reads every line of the house to find them
  "CREATE INDEX IF NOT EXISTS tk_items_due ON tk_items(due) WHERE due != '' AND done = 0 AND who != ''",
  // a meeting room answered to more than one name ('rm7' and 'rm007'): what was kept under the others is nobody's any more
  `DELETE FROM kv WHERE k GLOB 'meet:rm0*' OR k GLOB 'meetpass:rm0*' OR k GLOB 'feed:rm0*';
   ${['meet_chat', 'meet_strokes', 'meeting_speech', 'meet_links', 'meet_plans']
     .map((t) => `DELETE FROM ${t} WHERE room GLOB 'rm0*';`)
     .join(' ')}
   DELETE FROM gh_feed_pref WHERE zone GLOB 'rm0*';`,
  // One independent RSVP and queue per occurrence. Legacy events keep their shape.
  (sql) => {
    const present = sql.exec("SELECT 1 FROM pragma_table_info('events') WHERE name = 'details'").toArray();
    if (!present.length) sql.exec("ALTER TABLE events ADD COLUMN details TEXT NOT NULL DEFAULT '{}'");
  },
];

const SCHEMA = `CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS members(uid TEXT PRIMARY KEY, name TEXT NOT NULL, look TEXT NOT NULL, role TEXT NOT NULL, joined INTEGER NOT NULL, banned INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, scope TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, color INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS note_hearts(note INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(note, uid)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS note_comments(id INTEGER PRIMARY KEY AUTOINCREMENT, note INTEGER NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, reply INTEGER NOT NULL DEFAULT 0, gone INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS note_comments_note ON note_comments(note);
      CREATE INDEX IF NOT EXISTS note_hearts_uid ON note_hearts(uid);
      CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, game TEXT NOT NULL, at INTEGER NOT NULL, note TEXT NOT NULL, rsvp TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS desk_notes(id INTEGER PRIMARY KEY AUTOINCREMENT, chair INTEGER NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, priv INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS desk_notes_chair ON desk_notes(chair);
      CREATE INDEX IF NOT EXISTS desk_notes_uid ON desk_notes(uid);
      CREATE TABLE IF NOT EXISTS strokes(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tables(tbl TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS push_preferences(sub INTEGER PRIMARY KEY REFERENCES push_subs(id) ON DELETE CASCADE, muted INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS house_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, action TEXT NOT NULL, actor TEXT NOT NULL, target TEXT, role TEXT);
      CREATE INDEX IF NOT EXISTS house_audit_at ON house_audit(at);
      CREATE TABLE IF NOT EXISTS house_visit(uid TEXT PRIMARY KEY, day INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS house_visit_day ON house_visit(day);
      ${USAGE_SCHEMA}
      CREATE TABLE IF NOT EXISTS meeting_speech(
        id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, uid TEXT NOT NULL,
        name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, clip TEXT NOT NULL, UNIQUE(uid,clip));
      CREATE INDEX IF NOT EXISTS speech_room ON meeting_speech(room,id);
      CREATE INDEX IF NOT EXISTS speech_at ON meeting_speech(at);
      CREATE TABLE IF NOT EXISTS gh_feed_pref(uid TEXT NOT NULL, zone TEXT NOT NULL, level TEXT NOT NULL, PRIMARY KEY(uid, zone)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS gh_house_repos(repo TEXT PRIMARY KEY, installation TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, lost INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS gh_chat_feeds(ch INTEGER NOT NULL, repo TEXT NOT NULL, cfg TEXT NOT NULL, PRIMARY KEY(ch, repo)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS gh_chat_cards(chat INTEGER PRIMARY KEY, ch INTEGER NOT NULL, repo TEXT NOT NULL, ref TEXT NOT NULL, card TEXT NOT NULL, UNIQUE(ch, repo, ref));
      ${LEAVE_SCHEMA}
      ${CALENDAR_SCHEMA}
      ${HOUSE_MAIL_SCHEMA}
      ${TEAM_SCHEMA}
      ${WORK_SCHEMA}`;

export function migrateHouse(storage: DurableObjectStorage) {
  const sql = storage.sql;
  sql.exec(SCHEMA);
  leaveColumns(sql);
  const row = sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'schema'").toArray()[0];
  const from = row ? Number(row.v) : 0;
  if (from >= MIGRATIONS.length) return;
  storage.transactionSync(() => {
    // nothing stored yet: a new house, which gets the newest map (every house that ever stored a schema keeps v1 unless it says otherwise)
    if (!row) sql.exec("INSERT OR IGNORE INTO kv(k, v) VALUES ('map', ?)", MAP_LATEST);
    for (const step of MIGRATIONS.slice(from)) {
      if (typeof step === 'string') sql.exec(step);
      else step(sql);
    }
    sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('schema', ?)", String(MIGRATIONS.length));
  });
}

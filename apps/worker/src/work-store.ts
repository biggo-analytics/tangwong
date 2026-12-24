import { applyWork, forgetWork, MEET_ZONE, type WorkEvent, type WorkItem, type WorkPerson } from '@tangwong/meeting';
import { roomZone, UNDO_MS, type WorkAction } from '@tangwong/protocol';
import { periodEnd } from './bangkok';
import { orderTasks } from './task-order';
import { wasm } from './wasm';

/** Independent, idempotent additions to the house schema. A NULL room is the original v1 room.
 * A permanently removed room, an expired task and an explicit deletion all cascade to the same data.
 * Owners survive snapshot trimming so an erasure also covers text copied across a handover. */
export const WORK_SCHEMA = `
  CREATE TABLE IF NOT EXISTS work_items(
    id TEXT PRIMARY KEY, room INTEGER REFERENCES rooms(id) ON DELETE CASCADE,
    updated_at INTEGER NOT NULL, closed_at INTEGER, body TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS work_room ON work_items(room);
  CREATE INDEX IF NOT EXISTS work_closed ON work_items(closed_at, updated_at);
  CREATE INDEX IF NOT EXISTS work_updated ON work_items(updated_at DESC, id);
  CREATE TABLE IF NOT EXISTS work_events(
    work TEXT NOT NULL REFERENCES work_items(id) ON DELETE CASCADE, revision INTEGER NOT NULL,
    actor TEXT NOT NULL, body TEXT NOT NULL, terms TEXT NOT NULL, PRIMARY KEY(work,revision)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS work_actor ON work_events(actor);
  CREATE INDEX IF NOT EXISTS work_month ON work_events(work, json_extract(body,'$.at'));
  CREATE TABLE IF NOT EXISTS work_owners(
    work TEXT NOT NULL REFERENCES work_items(id) ON DELETE CASCADE, uid TEXT NOT NULL, PRIMARY KEY(work,uid)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS work_owner ON work_owners(uid);`;

export const WORK_RETENTION_MS = 90 * 86_400_000;
const ACTIVE_LIMIT = 100;
const HISTORY_LIMIT = 30;

/** First deadline for the house's shared alarm. A soft-deleted room can still be restored at exactly UNDO_MS. */
export function workDeadline(sql: SqlStorage): number | null {
  const { closed, deleted } = sql
    .exec<{ closed: number | null; deleted: number | null }>(
      `SELECT (SELECT MIN(closed_at) FROM work_items) AS closed,
         (SELECT MIN(deleted_at) FROM rooms r WHERE deleted_at IS NOT NULL
           AND EXISTS (SELECT 1 FROM work_items i WHERE i.room=r.id)) AS deleted`,
    )
    .one();
  const at = wasm.retention_deadline(closed ?? Infinity, WORK_RETENTION_MS, deleted ?? Infinity, UNDO_MS);
  return Number.isFinite(at) ? at : null;
}

export function expireWork(sql: SqlStorage, now: number) {
  const closed = sql.exec('DELETE FROM work_items WHERE closed_at <= ?', now - WORK_RETENTION_MS).rowsWritten;
  const removed = sql.exec(
    'DELETE FROM work_items WHERE room IN (SELECT id FROM rooms WHERE deleted_at < ?)',
    now - UNDO_MS,
  ).rowsWritten;
  return closed + removed > 0;
}

// Index only text approved for sharing. Never make UIDs, task identifiers or internal keys searchable.
function terms(item: WorkItem) {
  return [
    item.title,
    item.result,
    item.remaining,
    item.blocker,
    item.help,
    item.owner.name,
    item.target?.name,
    item.helper?.name,
    item.handoff?.target.name,
    item.handoff?.note,
  ]
    .filter(Boolean)
    .join('\n')
    .normalize()
    .toLowerCase();
}

type Body = { body: string };
const itemOf = (row: Body) => JSON.parse(row.body) as WorkItem;

/** Current shared items for one verified meeting room. Include untouched work and only today's closures.
 * Seek the two ranges on work_closed instead of scanning up to 90 days of the room's archive. */
export function dailyItems(sql: SqlStorage, zone: string, day: string): WorkItem[] {
  const room = zone === MEET_ZONE ? null : Number(zone.slice(2));
  const start = Date.parse(`${day}T00:00:00+07:00`);
  if (!Number.isFinite(start) || (room !== null && (!Number.isSafeInteger(room) || roomZone(room) !== zone))) return [];
  const range = `FROM work_items INDEXED BY work_closed
       WHERE room IS ? AND (closed_at IS NULL OR (closed_at >= ? AND closed_at < ?))`;
  const end = start + 86_400_000;
  // A plain ORDER BY allows SQLite to use its sorter instead of maintaining
  // a top-N index over full task bodies. Stop reading at the Wasm batch limit.
  const rows = sql.exec<Body & { updated_at: number }>(`SELECT body,updated_at ${range} ORDER BY id`, room, start, end);
  const ordered = orderTasks(rows);
  if (ordered) return ordered;
  rows.close();
  // Preserve the full query and SQLite's own JSON collation on overflow
  // or unsupported owner metadata. Never return a truncated meeting.
  return sql
    .exec<Body>(
      `SELECT body ${range} ORDER BY json_extract(body,'$.owner.name'), json_extract(body,'$.owner.uid'), updated_at DESC, id`,
      room,
      start,
      end,
    )
    .toArray()
    .map(itemOf);
}

/** A member who leaves can no longer respond to a request. Keep historical records until erasure. */
export function releaseWork(sql: SqlStorage, uid: string): boolean {
  let changed = false;
  for (const row of sql.exec<Body>('SELECT body FROM work_items WHERE closed_at IS NULL').toArray()) {
    const current = itemOf(row);
    const next = forgetWork(current, uid);
    if (!next || current === next) continue;
    sql.exec('UPDATE work_items SET body=? WHERE id=?', JSON.stringify(next), current.id);
    changed = true;
  }
  return changed;
}

/** Erase the member's authored snapshots and redact references in everyone else's, including hidden rooms. */
export function eraseWork(sql: SqlStorage, uid: string) {
  sql.exec('DELETE FROM work_items WHERE id IN (SELECT work FROM work_owners WHERE uid=?)', uid);
  sql.exec('DELETE FROM work_events WHERE actor=?', uid);
  releaseWork(sql, uid);
  const events = sql
    .exec<Body>(
      `SELECT body FROM work_events WHERE ? IN (
        json_extract(body, '$.item.target.uid'), json_extract(body, '$.item.helper.uid'),
        json_extract(body, '$.item.handoff.target.uid'))`,
      uid,
    )
    .toArray();
  for (const row of events) {
    const event = JSON.parse(row.body) as WorkEvent;
    const item = forgetWork(event.item, uid)!; // owners' items and all their events were removed above
    item.revision = event.item.revision;
    sql.exec(
      'UPDATE work_events SET body=?, terms=? WHERE work=? AND revision=?',
      JSON.stringify({ ...event, item }),
      terms(item),
      item.id,
      item.revision,
    );
  }
}

function save(sql: SqlStorage, event: WorkEvent) {
  const { item, by } = event;
  // REPLACE would delete dependent snapshots before reinserting the row.
  sql.exec(
    `INSERT INTO work_items(id,room,updated_at,closed_at,body) VALUES (?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at, closed_at=excluded.closed_at, body=excluded.body`,
    item.id,
    item.zone === MEET_ZONE ? null : Number(item.zone.slice(2)),
    item.updatedAt,
    item.closedAt ?? null,
    JSON.stringify(item),
  );
  if (event.kind === 'create' || event.kind === 'takeover')
    sql.exec('INSERT OR IGNORE INTO work_owners(work,uid) VALUES (?,?)', item.id, item.owner.uid);
  sql.exec(
    'INSERT INTO work_events(work,revision,actor,body,terms) VALUES (?,?,?,?,?)',
    item.id,
    item.revision,
    by.uid,
    JSON.stringify(event),
    terms(item),
  );
  if (item.revision > HISTORY_LIMIT + 1)
    sql.exec(
      `DELETE FROM work_events WHERE work=? AND revision>1 AND revision<=
       (SELECT revision FROM work_events WHERE work=? ORDER BY revision DESC LIMIT 1 OFFSET ?)`,
      item.id,
      item.id,
      HISTORY_LIMIT,
    );
}

const VISIBLE = '(room IS NULL AND ? OR room IN (SELECT id FROM rooms WHERE meet=1 AND deleted_at IS NULL))';
interface WorkContext {
  now: number;
  by: WorkPerson;
  target?: WorkPerson;
  board: boolean;
  zone: string;
  builtIn: boolean;
}
type WorkReply = { items?: WorkItem[]; events?: WorkEvent[]; error?: string };

/** Authoritative, synchronous read-modify-write inside a SpaceDO transaction. Only the requester gets data. */
export function runWork(sql: SqlStorage, action: WorkAction, ctx: WorkContext): WorkReply {
  const builtin = Number(ctx.builtIn);
  if (action.kind === 'list') {
    const active = sql
      .exec<Body>(
        `SELECT body FROM work_items WHERE closed_at IS NULL AND ${VISIBLE} ORDER BY updated_at DESC,id`,
        builtin,
      )
      .toArray();
    const closed = sql
      .exec<Body>(
        `SELECT body FROM work_items WHERE closed_at IS NOT NULL AND ${VISIBLE} ORDER BY closed_at DESC,id LIMIT 100`,
        builtin,
      )
      .toArray();
    return { items: [...active, ...closed].map(itemOf) };
  }
  if (action.kind === 'find') {
    const words = [...new Set(action.q.trim().normalize().toLowerCase().split(/\s+/u))];
    if (!words[0] || words.length > 8) return { error: 'ค้นหาด้วยคำ 1 ถึง 8 คำ' };
    // Bound every term to an event in the same Bangkok calendar month.
    const bounds: number[] = [];
    if (action.month) {
      const start = Date.parse(`${action.month}-01T00:00:00+07:00`);
      bounds.push(start, periodEnd(start, 'month'));
    }
    const within = bounds.length ? "AND json_extract(e.body,'$.at') >= ? AND json_extract(e.body,'$.at') < ?" : '';
    // The bounded per-item history can match terms across different updates. instr treats SQL wildcards literally.
    const rows = sql
      .exec<Body>(
        `SELECT i.body FROM work_items i WHERE ${VISIBLE}
       AND NOT EXISTS (SELECT 1 FROM json_each(?) q WHERE NOT EXISTS (
         SELECT 1 FROM work_events e WHERE e.work=i.id ${within} AND instr(e.terms,q.value)>0
       )) ORDER BY updated_at DESC,id LIMIT 40`,
        builtin,
        JSON.stringify(words),
        ...bounds,
      )
      .toArray();
    return { items: rows.map(itemOf) };
  }
  if (action.kind === 'create') {
    const room = Number(action.zone.slice(2));
    const exists =
      action.zone === MEET_ZONE
        ? ctx.builtIn
        : Number.isSafeInteger(room) &&
          roomZone(room) === action.zone &&
          sql.exec('SELECT 1 FROM rooms WHERE id=? AND meet=1 AND deleted_at IS NULL', room).toArray().length;
    if (action.zone !== ctx.zone || !exists) return { error: 'เข้าห้องประชุมนี้ก่อนยืนยันแผน' };
  }
  const row = sql.exec<Body>(`SELECT body FROM work_items WHERE id=? AND ${VISIBLE}`, action.id, builtin).toArray()[0];
  const current = row ? itemOf(row) : null;
  if (action.kind === 'get') return { items: current ? [current] : [] };
  if (action.kind === 'history') {
    if (!current) return { error: 'ไม่พบงานนี้' };
    const events = sql
      .exec<Body>('SELECT body FROM work_events WHERE work=? ORDER BY revision', action.id)
      .toArray()
      .map((r) => JSON.parse(r.body) as WorkEvent);
    return { events };
  }
  // A soft-deleted room still owns its IDs during the undo window.
  if (action.kind === 'create' && sql.exec('SELECT 1 FROM work_items WHERE id=?', action.id).toArray().length)
    return { error: 'รหัสงานนี้ถูกใช้ไปแล้ว' };
  const result = applyWork(current, action, ctx);
  if (!result.ok) return { error: result.error };
  if (!result.item) {
    sql.exec('DELETE FROM work_items WHERE id=?', action.id);
    return {};
  }
  if (
    (action.kind === 'create' || action.kind === 'reopen') &&
    sql.exec<{ count: number }>('SELECT COUNT(*) AS count FROM work_items WHERE closed_at IS NULL').one().count >=
      ACTIVE_LIMIT
  )
    return { error: 'มีงานที่ยังไม่ปิดครบ 100 งานแล้ว กรุณาปิดหรือลบงานก่อน' };
  save(sql, { kind: action.kind, by: ctx.by, at: ctx.now, item: result.item });
  return {};
}

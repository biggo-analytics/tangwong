// The areas beside a house (ADR 0053): their list and their furniture, in tables of their own, so that nothing that works
// on the house's furniture (rooms, desks, tables, undo) ever meets a piece that stands somewhere else.
import {
  AREA_DECOR_MAX,
  AREA_GONE_MAX,
  AREA_ID_BASE,
  AREA_KEEP_MS,
  AREA_MAX,
  AREA_SIZES,
  type Area,
  type AreaDoor,
  type AreaFloor,
  type AreaIcon,
  type AreaKind,
  type AreaSize,
  boardSetGame,
  DECOR_UNDO_MS,
  type Decor,
  type GoneArea,
  isDeskItem,
  type SpaceClientMsg,
  TILE,
} from '@tangwong/protocol';
import { startPieces } from '@tangwong/protocol/area-starts';

export const AREA_SCHEMA = `CREATE TABLE IF NOT EXISTS areas(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, icon TEXT NOT NULL, size TEXT NOT NULL, door TEXT NOT NULL, floor TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, gone_at INTEGER);
  CREATE TABLE IF NOT EXISTS area_decor(id INTEGER PRIMARY KEY AUTOINCREMENT, area INTEGER NOT NULL, item TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, turn INTEGER NOT NULL DEFAULT 0, flip INTEGER NOT NULL DEFAULT 0, on_ INTEGER NOT NULL DEFAULT 0, w INTEGER, h INTEGER, layer INTEGER NOT NULL DEFAULT 0, by TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS area_decor_area ON area_decor(area);`;
/**
 * A piece taken out stays for a while, marked, so that `decor.undo` brings back the very piece (a crop with its age).
 * Running it twice changes nothing.
 */
export function areaUndoSchema(sql: SqlStorage) {
  if (!sql.exec("SELECT 1 FROM pragma_table_info('area_decor') WHERE name = 'gone_at'").toArray().length)
    sql.exec('ALTER TABLE area_decor ADD COLUMN gone_at INTEGER');
}

type Row = {
  id: number;
  item: string;
  x: number;
  y: number;
  turn: number;
  flip: number;
  on_: number;
  w: number | null;
  h: number | null;
  layer: number;
  by: string;
  at: number;
};

const toDecor = (r: Row): Decor => ({
  id: r.id + AREA_ID_BASE,
  item: r.item,
  x: r.x,
  y: r.y,
  ...(r.turn ? { turn: r.turn } : {}),
  ...(r.flip ? { flip: true } : {}),
  ...(r.on_ ? { on: true } : {}),
  ...(r.w ? { w: r.w } : {}),
  ...(r.h ? { h: r.h } : {}),
  ...(r.layer ? { layer: r.layer > 0 ? ('front' as const) : ('back' as const) } : {}),
  by: r.by,
  at: r.at,
});

const layerNum = (l: 'front' | 'back' | 'auto'): number => (l === 'front' ? 1 : l === 'back' ? -1 : 0);

export function listAreas(sql: SqlStorage): Area[] {
  return sql
    .exec<{ id: number; name: string; icon: string; size: string; door: string; floor: string; kind: string }>(
      'SELECT id, name, icon, size, door, floor, kind FROM areas WHERE gone_at IS NULL ORDER BY id',
    )
    .toArray()
    .map((r) => ({
      id: r.id,
      name: r.name,
      icon: r.icon as AreaIcon,
      size: r.size as AreaSize,
      door: r.door as AreaDoor,
      floor: r.floor as AreaFloor,
      kind: r.kind as AreaKind,
    }));
}

/** Deleted areas still kept. Those past their days are dropped here, with their furniture. */
export function goneAreas(sql: SqlStorage, now: number): GoneArea[] {
  const old = now - AREA_KEEP_MS;
  sql.exec('DELETE FROM area_decor WHERE area IN (SELECT id FROM areas WHERE gone_at <= ?)', old);
  sql.exec('DELETE FROM areas WHERE gone_at <= ?', old);
  return sql
    .exec<{ id: number; name: string; icon: string; gone_at: number }>(
      'SELECT id, name, icon, gone_at FROM areas WHERE gone_at IS NOT NULL ORDER BY gone_at DESC',
    )
    .toArray()
    .map((r) => ({ id: r.id, name: r.name, icon: r.icon as AreaIcon, until: r.gone_at + AREA_KEEP_MS }));
}

/** A new area, or the code of why not. */
export function addArea(
  sql: SqlStorage,
  a: Omit<Area, 'id'>,
  uid: string,
  now: number,
): 'ok' | 'area_full' | 'area_name' | 'area_door' | 'area_gone_full' {
  const have = listAreas(sql);
  if (have.length >= AREA_MAX) return 'area_full';
  // every deleted area keeps its furniture for days: deleting and adding again must not pile them up without end
  if (goneAreas(sql, now).length >= AREA_GONE_MAX) return 'area_gone_full';
  if (have.some((x) => x.name === a.name)) return 'area_name';
  if (have.some((x) => x.door === a.door)) return 'area_door';
  const { id } = sql
    .exec<{ id: number }>(
      'INSERT INTO areas(name, icon, size, door, floor, kind, at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
      a.name,
      a.icon,
      a.size,
      a.door,
      a.floor,
      a.kind,
      now,
    )
    .one();
  for (const { item, x, y, at } of startPieces(a.kind, a.size, now))
    sql.exec('INSERT INTO area_decor(area, item, x, y, by, at) VALUES (?, ?, ?, ?, ?, ?)', id, item, x, y, uid, at);
  return 'ok';
}

export function renameArea(sql: SqlStorage, id: number, name: string, icon?: AreaIcon): 'ok' | 'no_area' | 'area_name' {
  const have = listAreas(sql);
  if (!have.some((a) => a.id === id)) return 'no_area';
  if (have.some((a) => a.id !== id && a.name === name)) return 'area_name';
  sql.exec('UPDATE areas SET name = ?, icon = COALESCE(?, icon) WHERE id = ?', name, icon ?? null, id);
  return 'ok';
}

/** Put an area aside: it and everything in it can be brought back for AREA_KEEP_MS. */
export function dropArea(sql: SqlStorage, id: number, now: number): 'ok' | 'no_area' {
  if (!listAreas(sql).some((a) => a.id === id)) return 'no_area';
  sql.exec('UPDATE areas SET gone_at = ? WHERE id = ?', now, id);
  return 'ok';
}

export function restoreArea(sql: SqlStorage, id: number, now: number): 'ok' | 'no_area' | 'area_full' | 'area_name' {
  const gone = goneAreas(sql, now).find((a) => a.id === id);
  if (!gone) return 'no_area';
  const have = listAreas(sql);
  if (have.length >= AREA_MAX) return 'area_full';
  if (have.some((a) => a.name === gone.name)) return 'area_name';
  sql.exec('UPDATE areas SET gone_at = NULL WHERE id = ?', id);
  return 'ok';
}

export function areaDecor(sql: SqlStorage, area: number): Decor[] {
  return sql
    .exec<Row>('SELECT * FROM area_decor WHERE area = ? AND gone_at IS NULL ORDER BY id', area)
    .toArray()
    .map(toDecor);
}

type DecorMsg = Extract<SpaceClientMsg, { t: `decor.${string}` }>;
/** One piece as it is now, or several that came back or went (`skipped` did not go through), or the code of why not. */
export type AreaDecorResult =
  { decor: Decor } | { back: Decor[]; gone: number[]; skipped: number[] } | { error: string };

/** Furnishing an area: place, move, turn, remove and take that back. Desks and board-game sets stay in the house. */
export function areaDecorMessage(sql: SqlStorage, area: Area, uid: string, m: DecorMsg, now: number): AreaDecorResult {
  const [w, h] = AREA_SIZES[area.size];
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= w * TILE && y <= h * TILE;
  const one = (id: number) =>
    sql
      .exec<Row>('SELECT * FROM area_decor WHERE id = ? AND area = ? AND gone_at IS NULL', id - AREA_ID_BASE, area.id)
      .toArray()[0];
  switch (m.t) {
    case 'decor.add': {
      if (m.desk !== undefined || isDeskItem(m.item) || boardSetGame(m.item)) return { error: 'area_item' };
      if (!inside(m.x, m.y)) return { error: 'not_allowed' };
      if (areaDecor(sql, area.id).length >= AREA_DECOR_MAX) return { error: 'too_many_decor' };
      const row = sql
        .exec<Row>(
          'INSERT INTO area_decor(area, item, x, y, turn, flip, w, h, layer, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *',
          area.id,
          m.item,
          m.x,
          m.y,
          m.turn ?? 0,
          m.flip ? 1 : 0,
          m.w ?? null,
          m.h ?? null,
          layerNum(m.layer ?? 'auto'),
          uid,
          now,
        )
        .one();
      return { decor: toDecor(row) };
    }
    case 'decor.move':
    case 'decor.set': {
      const r = one(m.id);
      if (!r) return { error: 'no_decor' };
      const x = m.t === 'decor.move' ? m.x : r.x;
      const y = m.t === 'decor.move' ? m.y : r.y;
      if (!inside(x, y)) return { error: 'not_allowed' };
      sql.exec(
        'UPDATE area_decor SET x = ?, y = ?, turn = ?, flip = ?, on_ = ?, w = ?, h = ?, layer = ? WHERE id = ?',
        x,
        y,
        m.turn ?? r.turn,
        (m.flip ?? !!r.flip) ? 1 : 0,
        (m.t === 'decor.set' ? (m.on ?? !!r.on_) : !!r.on_) ? 1 : 0,
        m.w ?? r.w,
        m.h ?? r.h,
        m.t === 'decor.set' && m.layer ? layerNum(m.layer) : r.layer,
        r.id,
      );
      return { decor: toDecor(one(m.id)!) };
    }
    case 'decor.del':
    case 'decor.delMany': {
      const ids = [...new Set(m.t === 'decor.del' ? [m.id] : m.ids)];
      const gone = ids.filter((id) => one(id));
      if (!gone.length) return { error: 'no_decor' };
      sql.exec('DELETE FROM area_decor WHERE gone_at < ?', now - DECOR_UNDO_MS);
      // what goes together shares one moment, by which it comes back together
      for (const id of gone) sql.exec('UPDATE area_decor SET gone_at = ? WHERE id = ?', now, id - AREA_ID_BASE);
      return { back: [], gone, skipped: ids.filter((id) => !gone.includes(id)) };
    }
    case 'decor.undo': {
      const last = sql
        .exec<Row & { gone_at: number }>(
          'SELECT * FROM area_decor WHERE area = ? AND gone_at >= ? ORDER BY gone_at DESC, id',
          area.id,
          now - DECOR_UNDO_MS,
        )
        .toArray()
        .filter((r, _, all) => r.gone_at === all[0]!.gone_at);
      if (!last.length) return { error: 'nothing_to_undo' };
      const blocked = new Set(m.skip ?? []);
      const spot = (d: Pick<Row, 'item' | 'x' | 'y'>) => `${d.item}:${d.x}:${d.y}`;
      const live = areaDecor(sql, area.id);
      const taken = new Set(live.map(spot));
      const back = last
        .filter((r) => !blocked.has(r.id + AREA_ID_BASE) && !taken.has(spot(r)))
        .slice(0, Math.max(0, AREA_DECOR_MAX - live.length));
      const out = last.filter((r) => !back.includes(r));
      for (const r of back) sql.exec('UPDATE area_decor SET gone_at = NULL WHERE id = ?', r.id);
      // what found no room is gone for good, as in the house: the next undo is for the delete before this one
      for (const r of out) sql.exec('DELETE FROM area_decor WHERE id = ?', r.id);
      return { back: back.map(toDecor), gone: [], skipped: out.map((r) => r.id + AREA_ID_BASE) };
    }
    default:
      return { error: 'not_allowed' };
  }
}

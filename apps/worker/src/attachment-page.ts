import type { SpaceClientMsg } from '@tangwong/protocol';
import { DEEP_PAGE, ITEM_PAGE, itemPage } from './projections-rust';
import { contains } from './sql-text';

type Request = Pick<Extract<SpaceClientMsg, { t: 'items' }>, 'kind' | 'q' | 'sort' | 'offset'>;
type Filter = { sql: string; args: (string | number)[] };
type Source = Filter & { src: 0 | 1 | 2 };
type Message = { id: number; uid: string; name: string; text: string; at: number; ch: number };
type Row = Message &
  (
    | { file: string }
    | { file: null; url: string; domain: string; label: string; ltype: string; lch: number; la: string; lb: string }
  );

const MAX_BINDINGS = 100;
const LIMIT = ITEM_PAGE + 1;
const MEDIA = "(json_extract(c.file, '$.type') LIKE 'image/%' OR json_extract(c.file, '$.type') LIKE 'video/%')";
const LINKS = 'l.url, l.domain, l.label, l.ltype, l.ch AS lch, l.a AS la, l.b AS lb';

// An item has one of three origins, in tie order: a file, a room link, or a DM link.
// Keep the same permission predicates and bind order for all three pagination strategies.
function sources(rooms: Filter, dm: Filter | null, m: Request): Source[] {
  const parts: Source[] = [];
  if (m.kind !== 'link' && rooms.args.length) {
    const media = m.kind === 'media' ? ` AND ${MEDIA}` : m.kind === 'file' ? ` AND NOT ${MEDIA}` : '';
    const named = m.q ? contains("json_extract(c.file, '$.name')", m.q) : null;
    parts.push({
      src: 0,
      sql: `FROM chat c WHERE c.file IS NOT NULL AND c.scope = 'all' AND c.ch IN (${rooms.sql})${media}${named ? ` AND ${named.where}` : ''}`,
      args: named ? [...rooms.args, named.arg] : rooms.args,
    });
  }
  if (m.kind === 'link' || m.kind === 'all') {
    const url = m.q ? contains('l.url', m.q) : null;
    const label = m.q ? contains('l.label', m.q) : null;
    const named = url && label ? ` AND (${url.where} OR ${label.where})` : '';
    const words = url && label ? [url.arg, label.arg] : [];
    if (rooms.args.length)
      parts.push({
        src: 1,
        sql: `FROM links l JOIN chat c ON c.id = l.id WHERE l.kind = 'c' AND c.scope = 'all' AND l.ch IN (${rooms.sql})${named}`,
        args: [...rooms.args, ...words],
      });
    if (dm)
      parts.push({
        src: 2,
        sql: `FROM links l JOIN dm d ON d.id = l.id WHERE l.kind = 'd' AND ${dm.sql}${named}`,
        args: [...dm.args, ...words],
      });
  }
  return parts;
}

function orderedRows(part: Source, order: string) {
  const message = part.src === 2 ? 'd' : 'c';
  const columns = part.src === 0 ? 'c.file, c.ch' : `NULL AS file, ${part.src === 2 ? '-1 AS ch' : 'c.ch'}, ${LINKS}`;
  const name = part.src === 2 ? "'' AS name" : 'c.name';
  return `SELECT ${message}.id, ${message}.uid, ${name}, ${message}.text, ${message}.at, ${columns} ${part.sql}
    ORDER BY ${message}.at ${order}, ${message}.id ${order}${part.src === 0 ? '' : ', l.rowid ASC'} LIMIT ?`;
}

// Sort numeric keys only. Load message bodies, file JSON and link metadata only for the final page.
// Links with identical timestamps and message IDs stay in their insertion order in either direction.
function unionPage(parts: Source[], order: string) {
  const keys = parts.map((part) => {
    const message = part.src === 2 ? 'd' : 'c';
    return `SELECT ${message}.at AS at, ${message}.id AS id, ${part.src} AS src, ${part.src === 0 ? '0' : 'l.rowid'} AS pos ${part.sql}`;
  });
  return `WITH page AS (
    ${keys.join(' UNION ALL ')}
    ORDER BY at ${order}, id ${order}, src ASC, pos ASC LIMIT ? OFFSET ?
  )
  SELECT p.id, COALESCE(c.uid,d.uid) AS uid, COALESCE(c.name,'') AS name, COALESCE(c.text,d.text) AS text, p.at,
    CASE WHEN p.src = 0 THEN c.file END AS file, COALESCE(c.ch,-1) AS ch, ${LINKS}
  FROM page p
  LEFT JOIN chat c ON p.src <> 2 AND c.id = p.id
  LEFT JOIN dm d ON p.src = 2 AND d.id = p.id
  LEFT JOIN links l ON p.src <> 0 AND l.rowid = p.pos
  ORDER BY p.at ${order}, p.id ${order}, p.src ASC, p.pos ASC`;
}

function readPage(sql: SqlStorage, parts: Source[], m: Request, oversized: boolean): Row[] {
  if (!parts.length) return [];
  const order = m.sort === 'new' ? 'DESC' : 'ASC';
  if (parts.length === 1) {
    const part = parts[0]!;
    return sql.exec<Row>(`${orderedRows(part, order)} OFFSET ?`, ...part.args, LIMIT, m.offset).toArray();
  }
  if (!oversized && m.offset >= DEEP_PAGE) {
    const args = parts.flatMap((part) => part.args);
    if (args.length + 2 <= MAX_BINDINGS)
      return sql.exec<Row>(unionPage(parts, order), ...args, LIMIT, m.offset).toArray();
  }
  const cursors: SqlStorageCursor<Row>[] = [];
  try {
    for (const part of parts) cursors.push(sql.exec<Row>(orderedRows(part, order), ...part.args, LIMIT + m.offset));
    return itemPage(cursors, m.offset, m.sort === 'new');
  } finally {
    for (const cursor of cursors) cursor.close();
  }
}

/** Pass only room IDs and a DM predicate already authorized by SpaceDO.scopeFor and dmWhere. */
export function attachmentPage(sql: SqlStorage, roomIds: number[], dm: Filter | null, m: Request) {
  const ids = [...new Set(roomIds)];
  // Leave space for the two search parameters and LIMIT/OFFSET even in an individual query.
  const oversized = ids.length + 4 > MAX_BINDINGS;
  const rooms: Filter = oversized
    ? { sql: 'SELECT value FROM json_each(?)', args: [JSON.stringify(ids)] }
    : { sql: ids.map(() => '?').join(','), args: ids };
  const page = readPage(sql, sources(rooms, dm, m), m, oversized);
  if (m.offset !== 0) return { page };

  // Counts cover the whole conversation, independent of the current kind or search filter.
  const one = (query: string, args: Filter['args']) => sql.exec<{ n: number }>(query, ...args).one().n;
  const files = `SELECT COUNT(*) AS n FROM chat c WHERE c.file IS NOT NULL AND c.scope = 'all' AND c.ch IN (${rooms.sql})`;
  const media = ids.length ? one(`${files} AND ${MEDIA}`, rooms.args) : 0;
  const file = ids.length ? one(`${files} AND NOT ${MEDIA}`, rooms.args) : 0;
  let link = ids.length
    ? one(`SELECT COUNT(*) AS n FROM links l WHERE l.kind = 'c' AND l.ch IN (${rooms.sql})`, rooms.args)
    : 0;
  if (dm) link += one(`SELECT COUNT(*) AS n FROM links l WHERE l.kind = 'd' AND ${dm.sql}`, dm.args);
  return { page, counts: { file, media, link } };
}

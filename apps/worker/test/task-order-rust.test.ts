import { env, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { orderTasks, TASK_BATCH } from '../src/task-order';
import { dailyItems } from '../src/work-store';

const day = '2027-02-01';
const start = Date.parse('2027-01-31T17:00:00Z');
const end = start + 86_400_000;
const withHouse = (run: (sql: SqlStorage) => void) =>
  runInDurableObject(env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID())), (_, state) => {
    migrateHouse(state.storage);
    run(state.storage.sql);
  });

function reference(sql: SqlStorage) {
  return sql
    .exec<{ body: string }>(
      `SELECT body FROM work_items INDEXED BY work_closed
     WHERE room IS NULL AND (closed_at IS NULL OR (closed_at >= ? AND closed_at < ?))
     ORDER BY json_extract(body,'$.owner.name'), json_extract(body,'$.owner.uid'), updated_at DESC, id`,
      start,
      end,
    )
    .toArray()
    .map((row) => JSON.parse(row.body));
}

it('matches SQLite BINARY for Thai, mixed Unicode, owner renames and timestamp ties', () =>
  withHouse((sql) => {
    const names = ['ไผ่', 'ไทย', 'ไผ่', '😀', '\uE000', 'e', 'e\u0301', 'é', 'a', 'ab', 'a😀', 'a\uE000'];
    const ids = ['😀', '\uE000', 'ab', 'a'];
    for (let i = 0; i < 144; i++) {
      const name = names[i % names.length]!;
      const uid = ids[Math.floor(i / names.length) % ids.length]!;
      const closed = [null, start, end - 1, null, end, start - 1, null][i % 7]!;
      // Deliberately disagree with the SQL id and updated_at columns.
      const body = JSON.stringify({ id: String(1000 - i), owner: { name, uid }, updatedAt: start - i });
      sql.exec(
        'INSERT INTO work_items(id,room,updated_at,closed_at,body) VALUES (?,NULL,?,?,?)',
        `${ids[i % ids.length]}${i}`,
        start + (i % 5),
        closed,
        body,
      );
    }
    const rows = sql
      .exec<{ body: string; updated_at: number }>(
        'SELECT body,updated_at FROM work_items WHERE closed_at IS NULL OR (closed_at >= ? AND closed_at < ?) ORDER BY id',
        start,
        end,
      )
      .toArray();
    const expected = reference(sql);
    expect(orderTasks(rows)).toEqual(expected);
    expect(dailyItems(sql, 'meet', day)).toEqual(expected);
  }));

it('uses the full SQL order for legacy owner metadata', () =>
  withHouse((sql) => {
    for (const [i, owner] of [
      null,
      { name: 'ก', uid: 42 },
      { name: 'ก', uid: 'z' },
      { name: 'ก', uid: 'a' },
    ].entries()) {
      sql.exec(
        'INSERT INTO work_items(id,updated_at,body) VALUES (?,?,?)',
        String(i),
        i,
        JSON.stringify({ id: String(i), owner }),
      );
    }
    expect(dailyItems(sql, 'meet', day)).toEqual(reference(sql));
  }));

it('returns the complete result if one extra task exceeds the scratch buffer', () =>
  withHouse((sql) => {
    sql.exec(
      `WITH RECURSIVE nums(i) AS (VALUES(0) UNION ALL SELECT i+1 FROM nums WHERE i<64)
      INSERT INTO work_items(id,updated_at,closed_at,body)
      SELECT CAST(n AS TEXT), ?, ?, json_object('id',CAST(n AS TEXT),'owner',json_object('name','ก','uid','u'))
      FROM (SELECT a.i*65+b.i AS n FROM nums a CROSS JOIN nums b) WHERE n<=?`,
      start,
      start,
      TASK_BATCH,
    );
    const result = dailyItems(sql, 'meet', day);
    expect(result).toHaveLength(TASK_BATCH + 1);
    expect(result.map((item) => item.id)).toEqual(reference(sql).map((item) => item.id));
  }));

it('handles all buffer slots and requests SQL for unsupported rows', () => {
  const rows = Array.from({ length: TASK_BATCH }, (_, i) => ({
    body: JSON.stringify({ id: String(i), owner: { name: 'ก', uid: 'u' } }),
    updated_at: i,
  }));
  const ordered = orderTasks(rows);
  expect(ordered).toHaveLength(TASK_BATCH);
  expect(ordered?.[0]?.id).toBe(String(TASK_BATCH - 1));
  expect(ordered?.at(-1)?.id).toBe('0');
  expect(orderTasks([...rows, rows[0]!])).toBeNull();
  for (const body of [
    '{',
    'null',
    '{}',
    JSON.stringify({ owner: { name: 'a\0b', uid: 'u' } }),
    JSON.stringify({ owner: { name: 'a', uid: String.fromCharCode(0xd800) } }),
  ]) {
    expect(orderTasks([{ body, updated_at: 0 }])).toBeNull();
  }
  expect(orderTasks([{ body: rows[0]!.body, updated_at: Number.MAX_SAFE_INTEGER + 1 }])).toBeNull();
});

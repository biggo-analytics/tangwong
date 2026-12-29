/**
 * The small values of a Durable Object, in its table `kv(k TEXT PRIMARY KEY, v TEXT NOT NULL)`. A value is updated in place:
 * REPLACE would delete the row and write it again together with its index entry, twice the rows, and rows written are the
 * dearest thing the storage bills. The same value again writes nothing.
 */
export function setKv(sql: SqlStorage, k: string, value: string | null) {
  if (value === null) sql.exec('DELETE FROM kv WHERE k = ?', k);
  else
    sql.exec(
      'INSERT INTO kv(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE v <> excluded.v',
      k,
      value,
    );
}

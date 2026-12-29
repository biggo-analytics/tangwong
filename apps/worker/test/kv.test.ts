import { env, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { setKv } from '../src/kv';
import type { TableDO } from '../src/table-do';

it('updates a stored value in place, and writes nothing for the same value', async () => {
  const stub = env.TABLE.get(env.TABLE.idFromName('kvtest0001:xo-1'));
  await runInDurableObject(stub, (_o: TableDO, state) => {
    const { sql } = state.storage;
    /** The rows one call writes, as Cloudflare bills them. */
    const written = (value: string | null) => {
      let rows = 0;
      const counting = {
        exec(query: string, ...args: SqlStorageValue[]) {
          const cursor = sql.exec(query, ...args);
          cursor.toArray();
          rows += cursor.rowsWritten;
          return cursor;
        },
      } as unknown as SqlStorage;
      setKv(counting, 'x', value);
      return rows;
    };
    const stored = () => sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'x'").toArray();
    // (a new value is a row and its index entry)
    expect(written('one')).toBe(2);
    expect(written('two')).toBe(1);
    expect(stored()).toEqual([{ v: 'two' }]);
    expect(written('two')).toBe(0);
    written(null);
    expect(stored()).toEqual([]);
    setKv(sql, 'x', null);
    expect(stored()).toEqual([]);
  });
});

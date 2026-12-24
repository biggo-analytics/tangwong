import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { ITEM_PAGE, itemPage, streamItems } from '../src/projections-rust';
import { compare } from './compare';

// Simulate three authorized result sets. The real ACL and attachment queries run under workerd.
for (const offset of [0, 256, 2048]) {
  it(`compares chat page strategies with SQLite cursors at offset ${offset}`, () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(`CREATE TABLE items(src INTEGER, at INTEGER, id INTEGER, body TEXT);
        CREATE INDEX by_source ON items(src, at DESC, id DESC);
        WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<4096)
        INSERT INTO items SELECT i%3, i/8, i/2, json_object('key',i) FROM seq`);
      const count = ITEM_PAGE + 1;
      const parts = [0, 1, 2].map((i) => `SELECT * FROM items WHERE src=${i}`);
      const queries = parts.map((sql) => db.prepare(`${sql} ORDER BY at DESC,id DESC LIMIT ?`));
      const merged = db.prepare(`${parts.join(' UNION ALL ')} ORDER BY at DESC,id DESC,src LIMIT ? OFFSET ?`);
      const materialize = (rows) => rows.slice(0, ITEM_PAGE).map((row) => JSON.parse(row.body).key);
      const sqlPage = () => materialize(merged.all(count, offset));
      const select = (strategy) => () => {
        const cursors = queries.map((query) => query.iterate(offset + count));
        try {
          return materialize(strategy(cursors, offset, true));
        } finally {
          for (const cursor of cursors) cursor.return?.();
        }
      };
      const worker = select(itemPage);
      const stream = select(streamItems);
      expect(worker()).toEqual(sqlPage());
      expect(worker()).toEqual(stream());
      const probe = (read) => () => read().reduce((a, b) => a + b, 0);
      const n = offset === 0 ? 32 : offset === 256 ? 8 : 4;
      compare(`attachment SQLite offset ${offset} vs TS cursor`, n, probe(stream), probe(worker));
      compare(`attachment SQLite offset ${offset} vs UNION ALL`, n, probe(sqlPage), probe(worker));
    } finally {
      db.close();
    }
  });
}

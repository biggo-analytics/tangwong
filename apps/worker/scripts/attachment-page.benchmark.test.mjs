import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { attachmentPage } from '../src/attachment-page';
import { ITEM_PAGE, itemPage, streamItems } from '../src/projections-rust';
import { seedAttachments } from './attachment-fixtures';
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

// Exercise the production SQL against chat, dm and links. Use the same cached statements, filters,
// pagination and JSON materialization for the cursor baselines and the new key-only UNION ALL.
it('measures SQL pagination on mixed files and links including ties, joins and attachment payloads', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE chat(id INTEGER PRIMARY KEY, uid TEXT, name TEXT, text TEXT, scope TEXT, at INTEGER, ch INTEGER, file TEXT, fid TEXT);
      CREATE TABLE dm(id INTEGER PRIMARY KEY, a TEXT, b TEXT, uid TEXT, text TEXT, at INTEGER);
      CREATE TABLE links(kind TEXT, id INTEGER, url TEXT, domain TEXT, label TEXT, ltype TEXT, at INTEGER, ch INTEGER, a TEXT, b TEXT, PRIMARY KEY(kind,id,url));
      CREATE INDEX links_conv ON links(kind,ch,id);
      CREATE INDEX chat_ch_id ON chat(ch,id);
      CREATE INDEX chat_files ON chat(ch,id) WHERE file IS NOT NULL;
      CREATE INDEX dm_pair_id ON dm(a,b,id);`);
    seedAttachments((query, ...args) => db.prepare(query).run(...args), 'a', 'b');
    const dm = { sql: '(l.a = ? OR l.b = ?)', args: ['b', 'b'] };
    const cache = new Map();
    const prepare = (query) => {
      if (!cache.has(query)) cache.set(query, db.prepare(query));
      return cache.get(query);
    };
    // Capture the same three authorized SELECTs used for short pages, without their final LIMIT value.
    const sources = [];
    const capture = {
      exec(query, ...args) {
        sources.push([prepare(query), args.slice(0, -1)]);
        return { [Symbol.iterator]: () => [][Symbol.iterator](), close() {} };
      },
    };
    const request = { kind: 'all', sort: 'new', offset: 1 };
    attachmentPage(capture, [0], dm, request);
    expect(sources).toHaveLength(3);
    const storage = { exec: (query, ...args) => ({ toArray: () => prepare(query).all(...args) }) };
    const materialize = (page) =>
      page.slice(0, ITEM_PAGE).map((r) => (r.file === null ? r.url : JSON.parse(r.file).name));
    for (const offset of [128, 256, 2048]) {
      const selected = () => materialize(attachmentPage(storage, [0], dm, { ...request, offset }).page);
      const baseline = (strategy) => () => {
        const cursors = sources.map(([stmt, args]) => stmt.iterate(...args, offset + ITEM_PAGE + 1));
        try {
          return materialize(strategy(cursors, offset, true));
        } finally {
          for (const cursor of cursors) cursor.return?.();
        }
      };
      const probe = (read) => () => read().reduce((sum, text, i) => sum + (i + 1) * text.length, 0);
      for (const [name, strategy] of [
        ['TS', streamItems],
        ['Rust', itemPage],
      ]) {
        const previous = baseline(strategy);
        expect(selected()).toEqual(previous());
        compare(`attachment real SQL offset ${offset} vs ${name} cursor`, 8, probe(previous), probe(selected));
      }
    }
  } finally {
    db.close();
  }
});

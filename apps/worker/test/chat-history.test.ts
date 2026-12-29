import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { migrateHouse } from '../src/space-schema';
import {
  connect,
  dropMeetRoomsSchema,
  dropThreadsSchema,
  inviteAndJoin,
  newHouse,
  setSchemaBefore,
  signup,
  sleep,
} from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie, 'บ้านประวัติแชท');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  const cc = await connect<M>(path, c.cookie);
  await cc.next('welcome');
  return { a, b, c, house, path, ca, cb, cc };
}
type X = Awaited<ReturnType<typeof crew>>;

/** Insert many house messages straight into storage (faster than 20 msgs/s over the socket). */
async function seed(x: X, n: number, text = (i: number) => `ข้อความที่ ${i}`, ch = 0) {
  const stub = env.SPACE.get(env.SPACE.idFromName(x.house.id));
  return runInDurableObject(stub, (o: SpaceDO) => {
    const sql = (o as unknown as { sql: SqlStorage }).sql;
    const ids: number[] = [];
    for (let i = 1; i <= n; i++)
      ids.push(
        sql
          .exec<{ id: number }>(
            "INSERT INTO chat(uid, name, text, scope, at, ch) VALUES (?, 'ต้น', ?, 'all', ?, ?) RETURNING id",
            x.a.uid,
            text(i),
            1_700_000_000_000 + i * 1000,
            ch,
          )
          .one().id,
      );
    return ids;
  });
}

it('keeps every message: no pruning past the old 300 / 200 limits', async () => {
  const x = await crew();
  const ids = await seed(x, 350);
  // a live message after the seed used to trigger pruning at ids divisible by 50
  for (let i = 0; i < 3; i++) {
    x.ca.send({ t: 'chat', text: `สด ${i}`, scope: 'all' });
    await sleep(40);
  }
  const stub = env.SPACE.get(env.SPACE.idFromName(x.house.id));
  const n = await runInDurableObject(
    stub,
    (o: SpaceDO) =>
      (o as unknown as { sql: SqlStorage }).sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM chat WHERE ch = 0').one()
        .n,
  );
  expect(n).toBeGreaterThanOrEqual(353);
  expect(ids).toHaveLength(350);
  // private messages too: 230 in storage, then live ones (each used to prune the pair down to 200)
  const [pa, pb] = [x.a.uid, x.b.uid].sort() as [string, string];
  await runInDurableObject(stub, (o: SpaceDO) => {
    const sql = (o as unknown as { sql: SqlStorage }).sql;
    for (let i = 0; i < 230; i++)
      sql.exec('INSERT INTO dm(a, b, uid, text, at) VALUES (?, ?, ?, ?, ?)', pa, pb, x.a.uid, `ส่วนตัว ${i}`, i);
  });
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'สด' });
  await x.cb.next('dm');
  const dms = await runInDurableObject(
    stub,
    (o: SpaceDO) =>
      (o as unknown as { sql: SqlStorage }).sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM dm').one().n,
  );
  expect(dms).toBe(231);
}, 30_000);

it('pages history with cursors: latest, before, after, around', async () => {
  const x = await crew();
  const ids = await seed(x, 200);
  x.ca.send({ t: 'hist', ch: 0 });
  const latest = await x.ca.next('hist', (m) => m.mode === 'latest');
  expect(latest.msgs).toHaveLength(60);
  expect(latest.msgs.at(-1)?.id).toBe(ids[199]);
  expect(latest.before).toBe(true);
  expect(latest.after).toBe(false);

  x.ca.send({ t: 'hist', ch: 0, before: latest.msgs[0]!.id });
  const older = await x.ca.next('hist', (m) => m.mode === 'before');
  expect(older.msgs).toHaveLength(60);
  expect(older.msgs.at(-1)?.id).toBe(ids[199 - 60]);
  expect(older.msgs[0]?.id).toBe(ids[199 - 119]);
  expect(older.before).toBe(true);

  // walk back to the very first message
  let before = older.msgs[0]!.id;
  let first = before;
  for (let i = 0; i < 5; i++) {
    x.ca.send({ t: 'hist', ch: 0, before });
    const page = await x.ca.next('hist', (m) => m.mode === 'before' && m.msgs.at(-1)!.id < before);
    first = page.msgs[0]!.id;
    before = first;
    if (!page.before) break;
  }
  expect(first).toBe(ids[0]);

  x.ca.send({ t: 'hist', ch: 0, around: ids[100] });
  const mid = await x.ca.next('hist', (m) => m.mode === 'around');
  expect(mid.found).toBe(true);
  expect(mid.msgs.map((m) => m.id)).toContain(ids[100]);
  expect(mid.before).toBe(true);
  expect(mid.after).toBe(true);
  x.ca.send({ t: 'hist', ch: 0, after: mid.msgs.at(-1)!.id });
  const next = await x.ca.next('hist', (m) => m.mode === 'after');
  expect(next.msgs[0]?.id).toBe(ids[mid.msgs.length + 100 - 30]);

  x.ca.send({ t: 'hist', ch: 0, around: 999_999_999 });
  expect((await x.ca.next('hist', (m) => m.mode === 'around' && m.found === false)).msgs).toEqual([]);
});

it('history paging respects rooms and private chats', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'ลับ', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  const ids = await seed(x, 5, (i) => `ในห้อง ${i}`, ch);
  x.cc.send({ t: 'hist', ch });
  expect((await x.cc.next('error')).code).toBe('not_allowed');
  x.cb.send({ t: 'hist', ch });
  expect((await x.cb.next('hist')).msgs.map((m) => m.id)).toEqual(ids);
  // a private chat is "me with X": c asking for a/b's chat only ever sees their own
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'ลับเฉพาะ' });
  await x.cb.next('dm');
  x.cc.send({ t: 'hist', dm: x.a.uid });
  expect((await x.cc.next('hist')).msgs).toEqual([]);
  x.cb.send({ t: 'hist', dm: x.a.uid });
  expect((await x.cb.next('hist')).msgs.map((m) => m.text)).toEqual(['ลับเฉพาะ']);
  // reactions work on an old page too
  x.cb.send({ t: 'msg.rx', ch, id: ids[0]!, emoji: '👍', on: true });
  await x.ca.next('msg.rx');
  x.ca.send({ t: 'hist', ch, around: ids[0] });
  expect((await x.ca.next('hist')).msgs[0]?.rx).toEqual({ '👍': [x.b.uid] });
});

it('links are extracted when written and typed by where they point', async () => {
  const x = await crew();
  x.ca.send({
    t: 'chat',
    text: 'ดูเอกสาร https://docs.google.com/document/d/abc/edit และ https://www.youtube.com/watch?v=1, ด้วย',
    scope: 'all',
  });
  await x.cb.next('chat');
  await sleep(40);
  x.ca.send({
    t: 'chat',
    text: 'ชีต https://docs.google.com/spreadsheets/d/x https://figma.com/file/abc https://example.com/a/b',
    scope: 'all',
  });
  await x.cb.next('chat', (m) => m.msg.text.startsWith('ชีต'));
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'ลิงก์ส่วนตัว https://forms.gle/zzz' });
  await x.cb.next('dm');
  x.cb.send({ t: 'items', req: 1, ch: 0, kind: 'link', sort: 'old', offset: 0 });
  const r = await x.cb.next('items', (m) => m.req === 1);
  expect(r.items.map((i) => i.link?.type)).toEqual(['gdoc', 'youtube', 'gsheet', 'figma', 'link']);
  expect(r.items[4]?.link).toMatchObject({ domain: 'example.com', label: 'example.com/a/b' });
  expect(r.counts?.link).toBe(5);
  // everywhere includes the private link, a stranger's view does not
  x.cb.send({ t: 'items', req: 2, kind: 'link', sort: 'new', offset: 0 });
  expect((await x.cb.next('items', (m) => m.req === 2)).items.map((i) => i.link?.type)).toContain('gform');
  x.cc.send({ t: 'items', req: 3, kind: 'link', sort: 'new', offset: 0 });
  const rc = await x.cc.next('items', (m) => m.req === 3);
  expect(rc.items.map((i) => i.link?.type)).not.toContain('gform');
  expect(rc.items).toHaveLength(5);
  // search inside links
  x.cb.send({ t: 'items', req: 4, ch: 0, kind: 'link', q: 'figma', sort: 'new', offset: 0 });
  expect((await x.cb.next('items', (m) => m.req === 4)).items).toHaveLength(1);
});

it('links of messages written before the feature are found by the migration backfill', async () => {
  const x = await crew();
  const stub = env.SPACE.get(env.SPACE.idFromName(x.house.id));
  await runInDurableObject(stub, (o: SpaceDO) => {
    const sql = (o as unknown as { sql: SqlStorage; migrate(): void }).sql;
    sql.exec(
      "INSERT INTO chat(uid, name, text, scope, at, ch) VALUES ('u', 'เก่า', 'ของเก่า https://www.figma.com/file/old', 'all', 1, 0)",
    );
    sql.exec('DELETE FROM links');
    dropThreadsSchema(sql);
    dropMeetRoomsSchema(sql); // the newest step (meeting rooms) runs again too
    sql.exec('ALTER TABLE decor DROP COLUMN desk'); // the newest steps (desk tops, door gone_with) run again too
    sql.exec('ALTER TABLE doors DROP COLUMN gone_with');
    for (const col of ['gone_at', 'gone_by', 'gone_batch', 'tbl']) sql.exec(`ALTER TABLE decor DROP COLUMN ${col}`);
    // re-run the migration steps from the backfill on, as an upgrade of an older house would
    sql.exec("DELETE FROM decor WHERE by = 'house'"); // ...and so does the house's own furniture (the newest step)
    setSchemaBefore(sql, 'chatLinkBackfill');
    (o as unknown as { migrate(): void }).migrate();
  });
  x.ca.send({ t: 'items', req: 9, ch: 0, kind: 'link', sort: 'new', offset: 0 });
  const r = await x.ca.next('items', (m) => m.req === 9);
  expect(r.items.map((i) => i.link?.type)).toEqual(['figma']);
});

it('files and pictures are listed per kind with counts, paged and filtered by name', async () => {
  const x = await crew();
  const stub = env.SPACE.get(env.SPACE.idFromName(x.house.id));
  await runInDurableObject(stub, (o: SpaceDO) => {
    const sql = (o as unknown as { sql: SqlStorage }).sql;
    const file = (name: string, type: string, i: number) =>
      sql.exec(
        "INSERT INTO chat(uid, name, text, scope, at, ch, file, fid) VALUES ('u', 'ต้น', ?, 'all', ?, 0, ?, ?)",
        name,
        i,
        JSON.stringify({ id: `f${i}`, name, type, size: 10, uid: 'u', by: 'ต้น', at: i }),
        `f${i}`,
      );
    file('รูปทีม.png', 'image/png', 1);
    file('คลิป.mp4', 'video/mp4', 2);
    file('สรุป.pdf', 'application/pdf', 3);
    file('รายงาน.xlsx', 'application/vnd.ms-excel', 4);
  });
  x.cb.send({ t: 'items', req: 1, ch: 0, kind: 'media', sort: 'new', offset: 0 });
  const media = await x.cb.next('items', (m) => m.req === 1);
  expect(media.items.map((i) => i.msg.text)).toEqual(['คลิป.mp4', 'รูปทีม.png']);
  expect(media.counts).toEqual({ file: 2, media: 2, link: 0 });
  x.cb.send({ t: 'items', req: 2, ch: 0, kind: 'file', sort: 'old', offset: 0 });
  expect((await x.cb.next('items', (m) => m.req === 2)).items.map((i) => i.msg.text)).toEqual([
    'สรุป.pdf',
    'รายงาน.xlsx',
  ]);
  x.cb.send({ t: 'items', req: 3, kind: 'all', q: 'รูป', sort: 'new', offset: 0 });
  expect((await x.cb.next('items', (m) => m.req === 3)).items.map((i) => i.kind)).toEqual(['media']);
  x.cb.send({ t: 'items', req: 4, ch: 0, kind: 'all', sort: 'new', offset: 3 });
  const tail = await x.cb.next('items', (m) => m.req === 4);
  expect(tail.items).toHaveLength(1);
  expect(tail.more).toBe(false);
});

it('search: Thai substrings inside sentences, case-insensitive Latin, short queries, and visibility', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'ลับ', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  await seed(x, 1, () => 'พรุ่งนี้มีการประชุมทีมตอนเก้าโมง');
  await seed(x, 1, () => 'Meeting notes are ready');
  await seed(x, 1, () => 'ประชุมลับเรื่องงบ', ch);
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'ขอคุยเรื่องประชุมส่วนตัว' });
  await x.cb.next('dm');

  const find = async (c: typeof x.ca, q: string, extra: { ch?: number; dm?: string } = {}) => {
    const req = Math.floor(Math.random() * 1e6);
    c.send({ t: 'search', req, q, ...extra });
    return (await c.next('search', (m) => m.req === req)).hits;
  };
  // Thai with no spaces: found in the middle of a sentence
  const a1 = await find(x.ca, 'ประชุม');
  expect(a1.map((h) => h.msg.text).sort()).toEqual(
    ['ขอคุยเรื่องประชุมส่วนตัว', 'ประชุมลับเรื่องงบ', 'พรุ่งนี้มีการประชุมทีมตอนเก้าโมง'].sort(),
  );
  expect(a1.find((h) => h.msg.text.startsWith('ขอคุย'))?.with).toBe(x.b.uid);
  expect(a1.find((h) => h.msg.text.startsWith('ประชุมลับ'))?.ch).toBe(ch);
  // c is not in the room and not in the private chat
  expect((await find(x.cc, 'ประชุม')).map((h) => h.msg.text)).toEqual(['พรุ่งนี้มีการประชุมทีมตอนเก้าโมง']);
  // b sees the room and the DM
  expect(await find(x.cb, 'ประชุม')).toHaveLength(3);
  // one conversation only
  expect((await find(x.ca, 'ประชุม', { ch: 0 })).map((h) => h.msg.text)).toEqual(['พรุ่งนี้มีการประชุมทีมตอนเก้าโมง']);
  x.cc.send({ t: 'search', req: 5, q: 'ประชุม', ch });
  expect((await x.cc.next('error')).code).toBe('not_allowed');
  // Latin is case-insensitive; two-letter queries fall back to a scan
  expect((await find(x.ca, 'MEETING')).map((h) => h.msg.text)).toEqual(['Meeting notes are ready']);
  expect((await find(x.ca, 'ที')).length).toBeGreaterThanOrEqual(1);
  // quotes and wildcard characters are plain text
  expect(await find(x.ca, '"ประชุม')).toEqual([]);
  expect(await find(x.ca, '%')).toEqual([]);
});

it('deleted messages leave the search index and the links list', async () => {
  const x = await crew();
  x.ca.send({ t: 'chat', text: 'ลบฉันนะ https://example.com/x', scope: 'all' });
  const id = (await x.ca.next('chat')).msg.id;
  x.ca.send({ t: 'msg.del', id });
  await x.ca.next('msg.gone');
  x.ca.send({ t: 'search', req: 1, q: 'ลบฉัน' });
  expect((await x.ca.next('search')).hits).toEqual([]);
  x.ca.send({ t: 'items', req: 2, ch: 0, kind: 'link', sort: 'new', offset: 0 });
  expect((await x.ca.next('items')).items).toEqual([]);
});

it('an older house loses its duplicate indexes: two rows less for every line, and the same lookups', async () => {
  const x = await crew();
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, state) => {
    const { sql } = state.storage;
    /** The rows that one line of chat writes. */
    const line = () => {
      const c = sql.exec("INSERT INTO chat(uid, name, text, scope, at, ch) VALUES ('u', 'ต้น', 'สวัสดี', 'all', 1, 0)");
      c.toArray();
      return c.rowsWritten;
    };
    const plan = (q: string) =>
      sql
        .exec<{ detail: string }>(`EXPLAIN QUERY PLAN ${q}`)
        .toArray()
        .map((r) => r.detail)
        .join();
    sql.exec('CREATE INDEX chat_ch ON chat(ch)');
    sql.exec('CREATE INDEX dm_pair ON dm(a, b)');
    sql.exec('DROP INDEX chat_fid');
    sql.exec('CREATE INDEX chat_fid ON chat(fid)');
    const before = line();
    setSchemaBefore(sql, 'duplicateIndexes');
    migrateHouse(state.storage);
    migrateHouse(state.storage);
    expect(before - line()).toBe(2);
    expect(plan('SELECT id FROM chat WHERE ch = 0 AND id < 9 ORDER BY id DESC')).toContain('INDEX chat_ch_id');
    expect(plan("SELECT id FROM chat WHERE fid = 'f1'")).toContain('INDEX chat_fid');
    expect(plan("SELECT MAX(id) FROM dm WHERE a = 'a' AND b = 'b'")).toContain('INDEX dm_pair_id');
  });
});

import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { contains } from '../src/sql-text';
import { connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';

/* Looking through a whole house: what is found, and how much of its one thread that may take. */

type M = SpaceServerMsg;
const stub = (house: string) => env.SPACE.get(env.SPACE.idFromName(house));

async function pair() {
  const [a, b] = [await signup('ต้น'), await signup('แพรว')];
  const house = await newHouse(a.cookie, 'บ้านค้นหา');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const clients = [];
  for (const p of [a, b]) {
    const c = await connect<M>(`/api/houses/${house.id}/ws`, p.cookie);
    await c.next('welcome');
    clients.push(c);
  }
  return { house: house.id, a: clients[0]!, b: clients[1]! };
}

it('finds a text wherever LIKE found it, with signs as they are written and however long it is', async () => {
  const { house } = await pair();
  const long = 'ข้อความภาษาไทยที่ยาวกว่าสิบหกตัวอักษร';
  const texts = [`รายงาน ${long} ฉบับสุดท้าย`, 'Final REPORT.pdf', '100% แล้ว', '100 แล้ว', 'a_b', 'axb', 'ÉCOLE', ''];
  await runInDurableObject(stub(house), (_o: SpaceDO, state) => {
    const { sql } = state.storage;
    sql.exec('CREATE TABLE zz(id INTEGER PRIMARY KEY, text TEXT)');
    for (const text of texts) sql.exec('INSERT INTO zz(text) VALUES (?)', text);
    const found = (q: string) => {
      const c = contains('text', q);
      return sql.exec<{ text: string }>(`SELECT text FROM zz WHERE ${c.where} ORDER BY id`, c.arg).toArray();
    };
    const like = (q: string) =>
      sql.exec<{ text: string }>("SELECT text FROM zz WHERE text LIKE '%' || ? || '%' ORDER BY id", q).toArray();
    for (const q of ['report', 'REPORT', 'Report.PDF', 'รายงาน', 'แล้ว', 'É', 'é', '100', ' ', 'zzz'])
      expect(found(q), q).toEqual(like(q));
    expect(found(long)).toEqual([{ text: texts[0] }]);
    expect(found('100%')).toEqual([{ text: '100% แล้ว' }]);
    expect(found('A_B')).toEqual([{ text: 'a_b' }]);
    sql.exec('DROP TABLE zz');
  });
});

it('finds a file and a link by a long name', async () => {
  const { house, a } = await pair();
  const name = 'สรุปค่าใช้จ่ายบ้านประจำเดือนธันวาคม.pdf';
  await runInDurableObject(stub(house), (_o: SpaceDO, { storage: { sql } }) => {
    sql.exec(
      "INSERT INTO chat(uid, name, text, scope, at, file, ch) VALUES ('u', 'x', '', 'all', 1, ?, 0)",
      JSON.stringify({ id: 'f', name, size: 1, type: 'application/pdf' }),
    );
  });
  for (const [q, n] of [
    ['ค่าใช้จ่ายบ้านประจำเดือนธันวาคม.PDF', 1],
    ['ค่าใช้จ่ายบ้านประจำเดือนพฤศจิกายน', 0],
  ] as const) {
    a.send({ t: 'items', req: n, kind: 'all', sort: 'new', q });
    expect((await a.next('items', (m) => m.req === n)).items, q).toHaveLength(n);
  }
});

it('lets somebody look as fast as they type, and stops a page that never stops looking', async () => {
  const { a, b } = await pair();
  const codes = () => a.msgs.filter((m) => m.t === 'error').map((m) => m.code);
  const answers = () => a.msgs.filter((m) => m.t === 'search' || m.t === 'items').length;
  const start = Date.now();
  // both ways of looking through everything count together, 17 a second
  for (let i = 0; i < 48; i++) {
    a.send(i % 2 ? { t: 'search', req: i, q: 'กข' } : { t: 'items', req: i, kind: 'all', sort: 'new', q: 'กข' });
    if (i % 17 === 16) await sleep(1050);
  }
  await waitFor(() => answers() + codes().length === 48);
  // thirty at once and three more a second, however long this took
  const refused = codes().filter((c) => c === 'rate_limited').length;
  expect(answers()).toBeGreaterThanOrEqual(30);
  expect(answers()).toBeLessThanOrEqual(31 + (3 * (Date.now() - start)) / 1000);
  expect(answers() + refused).toBe(48);
  // nobody else waits for it, and they themselves look again right away
  b.send({ t: 'search', req: 1, q: 'กข' });
  expect((await b.next('search')).hits).toEqual([]);
  await sleep(1000);
  a.msgs.length = 0;
  a.send({ t: 'search', req: 99, q: 'กข' });
  expect((await a.next('search')).req).toBe(99);
  expect(codes()).toEqual([]);
});

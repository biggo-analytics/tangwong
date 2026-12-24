import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { dailyItems, WORK_SCHEMA } from '../src/work-store';
import { compare } from './compare';

// Both paths include the SQLite range scan, sorting, row conversion and JSON parsing.
// Include old closures to exercise the production index instead of a full table scan.
for (const count of [20, 150]) {
  it(`measures the meeting summary with ${count} tasks`, () => {
    const db = new DatabaseSync(':memory:');
    const sql = {
      exec(query, ...args) {
        const rows = db.prepare(query).all(...args);
        return { toArray: () => rows, [Symbol.iterator]: () => rows.values(), close() {} };
      },
    };
    try {
      db.exec(`CREATE TABLE rooms(id INTEGER PRIMARY KEY);${WORK_SCHEMA}`);
      const insert = db.prepare('INSERT INTO work_items(id,room,updated_at,closed_at,body) VALUES (?,NULL,?,?,?)');
      const day = '2027-02-01';
      const start = Date.parse(`${day}T00:00:00+07:00`);
      const names = ['ไผ่', 'ทีม', 'ต้น', 'ฟ้า', 'ไผ่', 'ทีม', 'แดง', 'แก้ว'];
      for (let i = 0; i < count + 200; i++) {
        const id = `task-${String((i * 73) % 997).padStart(4, '0')}`;
        const updatedAt = i >= count ? start - i * 60000 : start + ((i * 91) % 67) * 60000;
        const closedAt = i >= count || i % 3 === 0 ? updatedAt : undefined;
        const owner = { uid: `member-${i % names.length}`, name: names[i % names.length] };
        const body = JSON.stringify({
          id,
          owner,
          zone: 'meet',
          title: `ตรวจสอบการเชื่อมต่อระบบ ${i}`,
          due: '',
          planDay: day,
          createdAt: start - 86_400_000,
          updatedAt,
          revision: 2,
          status: closedAt ? 'done' : 'working',
          result: 'ทบทวนผลการทำงานกับทีมแล้ว',
          remaining: closedAt ? '' : 'แก้ไขรายงาน',
          blocker: '',
          reportDay: day,
          help: '',
          closedAt,
        });
        insert.run(id, updatedAt, closedAt ?? null, body);
      }
      const old = () => {
        const at = Date.parse(`${day}T00:00:00+07:00`);
        return sql
          .exec(
            `SELECT body FROM work_items INDEXED BY work_closed
          WHERE room IS ? AND (closed_at IS NULL OR (closed_at >= ? AND closed_at < ?))
          ORDER BY json_extract(body,'$.owner.name'), json_extract(body,'$.owner.uid'), updated_at DESC, id`,
            null,
            at,
            at + 86_400_000,
          )
          .toArray()
          .map((row) => JSON.parse(row.body));
      };
      const next = () => dailyItems(sql, 'meet', day);
      expect(old()).toHaveLength(count);
      expect(next()).toEqual(old());
      compare(
        `Meeting summary task order incl. SQLite (${count} tasks)`,
        count === 20 ? 60 : 15,
        () => old()[0].updatedAt,
        () => next()[0].updatedAt,
      );
    } finally {
      db.close();
    }
  });
}

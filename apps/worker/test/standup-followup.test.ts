import { env, runInDurableObject } from 'cloudflare:test';
import { dayKey, type Summary, type Update, type WorkChange, type WorkItem } from '@tangwong/meeting';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { standupFollowup } from '../src/standup-followup';
import { dailyItems, runWork } from '../src/work-store';

const day = '2027-01-01';
const at = (time: string) => Date.parse(`${day}T${time}+07:00`);
const midnight = at('00:00');
const owner = { uid: 'test-owner', name: 'ต้น' };
const peer = { uid: 'test-peer', name: 'เมฆ' };
const turn = { ...owner, secs: 30, skipped: false };
const morning: Summary = {
  id: 1,
  by: owner,
  day,
  startedAt: at('08:30'),
  endedAt: at('09:00'),
  turns: [turn],
  turnSecs: 60,
  blockers: [],
};
const evening = { ...morning, id: 2, startedAt: at('16:30'), endedAt: at('17:00') };
const withRoom = (run: (sql: SqlStorage) => void) =>
  runInDurableObject(env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID())), (_, state) => {
    migrateHouse(state.storage);
    run(state.storage.sql);
  });

function save(sql: SqlStorage, now: number, action: WorkChange, by = owner) {
  expect(
    runWork(sql, action, {
      now,
      by,
      target: peer,
      zone: action.kind === 'create' ? action.zone : 'meet',
      builtIn: true,
      board: false,
    }),
  ).toEqual({});
}
function plan(id = 'test-id', zone = 'meet', title = 'ตรวจระบบ') {
  return { kind: 'create', id, zone, title, due: '', blocker: '' } as const;
}
function report(revision: number, status: 'working' | 'blocked' | 'done', id = 'test-id') {
  return {
    kind: 'report',
    revision,
    status,
    id,
    result: 'test-result',
    remaining: 'test-remaining',
    blocker: status === 'blocked' ? 'test-blocker' : '',
    due: '',
  } as const;
}
const state = { history: [morning], updates: [] };
const compare = (sql: SqlStorage, round = evening, items = dailyItems(sql, 'meet', day)) =>
  standupFollowup(sql, 'meet', round, state, items);

it('compares Bangkok yesterday, the last completed morning round and evening without copying event text', () =>
  withRoom((sql) => {
    save(sql, midnight - 1, { ...plan(), blocker: 'test-blocker' });
    save(sql, morning.endedAt, report(1, 'working'));
    save(sql, morning.endedAt + 1, report(2, 'blocked'));
    save(sql, evening.endedAt, report(3, 'done'));
    const unchanged = () => sql.exec('SELECT * FROM work_events ORDER BY revision').toArray();
    const before = unchanged();
    expect(compare(sql).get(owner.uid)).toEqual(['• เทียบสถานะ · ตรวจระบบ — เมื่อวาน ติดปัญหา → เช้า กำลังทำ → เย็น ปิดแล้ว']);
    expect(compare(sql, morning).size).toBe(0);
    const items = dailyItems(sql, 'meet', day);
    const stale = { ...morning, endedAt: at('11:50'), startedAt: at('08:00') };
    const early = { ...morning, endedAt: at('08:58') };
    expect(
      standupFollowup(sql, 'meet', evening, { updates: [], history: [early, stale, evening, morning] }, items),
    ).toEqual(compare(sql));
    expect(unchanged()).toEqual(before);
  }));

it('uses noon as a strict boundary without a saved morning round and excludes missing or invalid closure timestamps', () =>
  withRoom((sql) => {
    const noon = at('12:00');
    save(sql, noon - 1, plan());
    save(sql, noon, report(1, 'done'));
    save(sql, noon, plan('afternoon'));
    const read = (items: WorkItem[]) =>
      standupFollowup(sql, 'meet', { ...evening, startedAt: noon }, { history: [], updates: [] }, items);
    const items = dailyItems(sql, 'meet', day);
    expect(read(items).get(owner.uid)).toEqual(['• เทียบสถานะ · ตรวจระบบ — เช้า อยู่ในแผน → เย็น ปิดแล้ว']);
    const done = items.find((item) => item.status === 'done')!;
    for (const closedAt of [undefined, midnight - 1, noon - 1, evening.endedAt + 1]) {
      expect(read([{ ...done, closedAt }]).size).toBe(0);
    }
    expect(read([{ ...done, status: 'working' }]).size).toBe(0);
  }));

it('checks the owner’s actual progress time and carries open tasks across the year without guessing closure', () =>
  withRoom((sql) => {
    save(sql, midnight - 3, plan());
    save(sql, midnight - 2, report(1, 'working'));
    save(sql, midnight - 1, { kind: 'carry', id: 'test-id', revision: 2 });
    expect(compare(sql, morning).get(owner.uid)).toEqual(['• ต่อจากเมื่อวาน · ตรวจระบบ — ไม่พบรายงานเช้านี้ในรายการงาน']);
    save(sql, morning.startedAt, report(3, 'working'));
    save(sql, at('11:00'), { kind: 'ask', id: 'test-id', revision: 4, help: 'test-help' });
    save(sql, at('16:00'), { kind: 'accept', id: 'test-id', revision: 5 }, peer);
    expect(compare(sql).get(owner.uid)).toEqual(['• ต่อจากเมื่อวาน · ตรวจระบบ — ไม่พบรายงานรอบเย็นในรายการงาน']);
    const item = dailyItems(sql, 'meet', day)[0]!;
    expect(compare(sql, evening, [{ ...item, reportedAt: undefined }]).get(owner.uid)).toEqual([
      '• ต่อจากเมื่อวาน · ตรวจระบบ — กำลังทำ',
    ]);
    save(sql, at('16:05'), report(6, 'working'));
    expect(compare(sql).get(owner.uid)).toEqual(['• ต่อจากเมื่อวาน · ตรวจระบบ — กำลังทำ']);
  }));

it('shows changes already made by morning, re-openings and unreported morning plans', () =>
  withRoom((sql) => {
    save(sql, midnight - 1, plan());
    save(sql, midnight, report(1, 'done'));
    expect(compare(sql, morning).get(owner.uid)).toEqual(['• เทียบสถานะ · ตรวจระบบ — เมื่อวาน อยู่ในแผน → เช้า ปิดแล้ว']);
    expect(compare(sql).get(owner.uid)).toEqual(['• เทียบสถานะ · ตรวจระบบ — เมื่อวาน อยู่ในแผน → เช้าและเย็น ปิดแล้ว']);
    save(sql, at('14:30'), { kind: 'reopen', id: 'test-id', revision: 2 });
    save(sql, at('08:11'), plan('other', 'meet', 'จัดเอกสาร'));
    expect(compare(sql).get(owner.uid)).toEqual([
      '• เทียบสถานะ · ตรวจระบบ — เมื่อวาน อยู่ในแผน → เช้า ปิดแล้ว → เย็น กำลังทำ',
      '• ตามแผนเช้า · จัดเอกสาร — ไม่พบรายงานรอบเย็นในรายการงาน',
    ]);
  }));

it('does not compare through an ownership transfer, a trimmed history or an out-of-window edit', () =>
  withRoom((sql) => {
    save(sql, midnight - 1, plan());
    save(sql, at('13:30'), { kind: 'handoff', id: 'test-id', revision: 1, target: peer.uid, note: 'test-handoff' });
    save(sql, at('14:00'), { kind: 'takeover', id: 'test-id', revision: 2 }, peer);
    save(sql, midnight - 1, plan('trim'));
    for (let n = 1; n <= 32; n++) save(sql, at('12:00') + n, report(n, 'working', 'trim'));
    save(sql, midnight - 1, plan('later'));
    const stale = dailyItems(sql, 'meet', day);
    save(sql, evening.endedAt + 1, report(1, 'done', 'later'));
    expect(compare(sql).size).toBe(0);
    expect(compare(sql, evening, stale).size).toBe(0);
  }));

it('limits even a mixed input list to the verified room and actual task IDs', () =>
  withRoom((sql) => {
    sql.exec("INSERT INTO rooms(id,x,y,w,h,by,at,meet) VALUES(1,0,0,4,4,'test',0,1)");
    save(sql, midnight - 2, plan('other', 'rm1', 'ตรวจบัญชี'));
    save(sql, midnight - 1, plan());
    save(sql, at('14:00'), report(1, 'blocked'));
    const items = [...dailyItems(sql, 'meet', day), ...dailyItems(sql, 'rm1', day)];
    const existing = standupFollowup(sql, 'rm1', evening, state, items);
    expect(existing.get(owner.uid)).toEqual(['• ต่อจากเมื่อวาน · ตรวจบัญชี — ไม่พบรายงานรอบเย็นในรายการงาน']);
    expect(compare(sql, evening, items).get(owner.uid)).toEqual([
      '• เทียบสถานะ · ตรวจระบบ — เมื่อวานและเช้า อยู่ในแผน → เย็น ติดปัญหา',
    ]);
    expect(compare(sql, evening, [{ ...items[1]!, zone: 'meet' }]).size).toBe(0);
    for (const zone of ['yard', 'rm01', 'rm0', 'rm2'])
      expect(standupFollowup(sql, zone, evening, state, items).size).toBe(0);
    expect(compare(sql, { ...morning, day: 'invalid' }).size).toBe(0);
  }));

it('compares only retained Daily fields, without inventing a task or leaking a skipped or absent speaker’s previous text', () =>
  withRoom((sql) => {
    const earlier: Update = {
      ...owner,
      day: dayKey(midnight - 1),
      at: midnight - 1,
      today: 'ตรวจ\n ระบบ',
      yesterday: '',
      blockers: 'ไม่มี',
    };
    const current = { ...earlier, at: midnight, day, today: 'ตรวจ ระบบ' };
    const notes = (updates: Update[], round = evening) =>
      standupFollowup(sql, 'meet', round, { history: [morning], updates }, []);
    expect(notes([earlier, current]).get(owner.uid)).toEqual(['• แผนวันนี้ตรงกับแผนที่บันทึกไว้เมื่อวาน']);
    const blocker = { ...earlier, blockers: 'รอไฟล์' };
    expect(notes([blocker, { ...current, blockers: 'รอไฟล์' }]).get(owner.uid)).toEqual([
      '• แจ้งปัญหาเดียวกับเมื่อวานในแบบฟอร์ม Daily',
    ]);
    expect(notes([earlier]).get(owner.uid)).toEqual(['• ติดตามแผนเมื่อวาน · ตรวจ ระบบ — ไม่พบอัปเดต Daily วันนี้']);
    expect(notes([blocker]).get(owner.uid)).toEqual(['• ติดตามปัญหาเมื่อวาน · รอไฟล์ — ไม่พบอัปเดต Daily วันนี้']);
    expect(notes([earlier, { ...current, at: evening.endedAt + 1 }]).size).toBe(0);
    expect(
      notes([
        { ...earlier, today: '-' },
        { ...earlier, ...peer },
      ]).size,
    ).toBe(0);
    expect(notes([{ ...earlier, at: midnight }]).size).toBe(0);
    expect(notes([earlier], { ...evening, turns: [{ ...turn, skipped: true }] }).size).toBe(0);
    expect(notes([earlier], { ...evening, turns: [{ ...turn, secs: null }] }).size).toBe(0);
  }));

it('only compares an overwritten morning blocker against independently saved evening evidence', () =>
  withRoom((sql) => {
    const history = [
      {
        ...morning,
        blockers: [
          { ...owner, text: 'รอสิทธิ์' },
          { ...peer, text: 'test-other' },
        ],
      },
    ];
    const latest = { ...owner, day, at: at('16:00'), today: '', yesterday: '', blockers: 'รอสิทธิ์' };
    const read = (...updates: Update[]) => standupFollowup(sql, 'meet', evening, { history, updates }, []);
    expect(read(latest).get(owner.uid)).toEqual(['• แจ้งปัญหาเดียวกับรอบเช้าในแบบฟอร์ม Daily']);
    expect(read(latest, { ...latest, at: midnight - 1, day: dayKey(midnight - 1) }).get(owner.uid)).toEqual([
      '• แจ้งปัญหาเดียวกับเมื่อวานและรอบเช้าในแบบฟอร์ม Daily',
    ]);
    expect(read({ ...latest, at: morning.endedAt }).size).toBe(0);
    expect(read({ ...latest, blockers: '' }).size).toBe(0);
    expect(read({ ...latest, at: evening.endedAt + 1 }).size).toBe(0);
  }));

it('bounds historical comparison to 100 eligible tasks, preferring open work without dropping any underlying records', () =>
  withRoom((sql) => {
    for (let n = 0; n < 100; n++) {
      const id = String(n);
      save(sql, midnight - 1, plan(id));
      save(sql, evening.startedAt, report(1, 'done', id));
    }
    save(sql, midnight - 1, plan('active', 'meet', 'รายงานยังเปิดอยู่'));
    const items = dailyItems(sql, 'meet', day);
    expect(items).toHaveLength(101);
    const result = compare(sql, evening, items).get(owner.uid)!;
    expect(result).toHaveLength(100);
    expect(result[0]).toContain('รายงานยังเปิดอยู่');
    expect(dailyItems(sql, 'meet', day)).toEqual(items);
  }));

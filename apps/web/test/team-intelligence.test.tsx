import { meetInitial, meetView } from '@tangwong/meeting';
import { initialExtras, type TeamTask, type TeamView } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { Intelligence } from '../src/ui/team/Intelligence';
import { analyse } from '../src/ui/team/insights';
import { indexSources, prepareSources, rankSources, sources } from '../src/ui/team/knowledge';

const today = '2026-01-10';
const now = Date.parse(`${today}T12:00:00+07:00`);
const day = 86400000;
const uid = `u${'1'.repeat(20)}`;
const task = (patch: Partial<TeamTask> = {}): TeamTask => ({
  title: 'ทดสอบระบบค้นหา',
  id: 'work',
  created: now - 2 * day,
  updated: now,
  owner: uid,
  status: 'working',
  blocker: '',
  result: '',
  remaining: '',
  help: '',
  due: '2026-01-11',
  planDay: today,
  ...patch,
});
const view = (patch: Partial<TeamView> = {}): TeamView => ({
  zone: 'meet',
  revision: 1,
  enabled: ['work', 'search', 'manager'],
  people: [{ uid, name: 'ทีม', admin: false }],
  tasks: [task()],
  providers: [],
  writable: [],
  data: {},
  stale: [],
  name: 'โครงการ',
  admin: false,
  owner: false,
  extras: initialExtras(),
  audit: [],
  links: [],
  ...patch,
});
const host = document.createElement('div');
afterEach(() => {
  act(() => render(null, host));
  vi.unstubAllGlobals();
});

it('reports verified dates in Bangkok, flags blocked jobs and does not invent an age or probability', () => {
  const v = view({
    tasks: [
      task({ status: 'blocked', due: '2026-01-09', blockedSince: now - 7200000 }),
      task({ status: 'blocked', id: 'old', due: '' }),
      task({ status: 'done', reportedAt: now - 6 * day }),
      task({ status: 'done', completedAt: now - 7 * day, reportedAt: now }),
      task({ id: 'due', due: today }),
      task({ id: 'gone', owner: 'left', due: '2026-02-10' }),
    ],
  });
  const data = analyse(v, today, now);
  expect(data).toMatchObject({ samples: 1, total: 6, done: 2, blocked: 2, near: 1, late: 1, recent: 1 });
  expect(data.active[0]!.reasons).toEqual(['เกินกำหนด 1 วัน', 'ติดปัญหา 2 ชม.']);
  expect(data.active.find((a) => a.task.id === 'old')!.reasons).toEqual(['ติดปัญหา', 'ยังไม่กำหนดวันส่ง']);
  expect(data.active.find((a) => a.task.id === 'gone')!.priority).toBe(3);
  expect(data.active.every((a) => !a.estimate)).toBe(true);
  expect(analyse({ ...v, enabled: ['work'] }, today, now).total).toBe(0);
});

it('learns from similar completed tasks, abstains on small or unrelated samples and respects the local midnight cutoff', () => {
  const tasks = Array.from({ length: 6 }, (_, i) =>
    task({
      id: String(i),
      status: 'done',
      due: '2026-01-06',
      created: now - 7 * day,
      completedAt: Date.parse('2026-01-06T17:00:00Z') + (i < 4 ? 0 : -1),
    }),
  );
  const predict = (list: TeamTask[], open = task()) => analyse(view({ tasks: [...list, open] }), today, now).active[0]!;
  expect(predict(tasks.slice(1)).estimate).toBeUndefined();
  expect(predict(tasks)).toMatchObject({ priority: 2, estimate: { late: 4, total: 6, high: true } });
  expect(predict(tasks, task({ due: '2026-11-10' })).estimate).toBeUndefined();
  expect(predict(tasks, task({ due: '2026-01-09' })).estimate).toBeUndefined();
  expect(predict(tasks.map((t) => ({ ...t, completedAt: now - 5 * day }))).estimate?.high).toBe(false);
});

it('relies only on current enabled GitHub checks matched by full URL', () => {
  const url = 'https://example.invalid/pr/1';
  const v = view({
    enabled: ['manager', 'work', 'github'],
    tasks: [task({ related: [{ source: 'github:pr:1', url }] })],
    data: {
      github: {
        repo: 'test/project',
        limited: false,
        issues: [],
        deployments: [],
        pulls: [
          { url, number: 1, title: 'test', state: 'เปิด', review: '', checks: 'ไม่ผ่าน', author: 'dev', sha: 'test' },
        ],
      },
    },
  });
  expect(analyse(v, today, now).active[0]?.priority).toBe(3);
  expect(analyse({ ...v, stale: ['github'] }, today, now).active[0]?.priority).toBe(1);
  expect(analyse({ ...v, tasks: [task()] }, today, now).active[0]?.priority).toBe(1);
});

it('indexes only explicitly allowed fields from the current room and removes sources on disable', () => {
  const m = meetView(meetInitial(), now);
  const member = { name: 'ทีม', uid };
  m.updates = [{ ...member, day: today, today: 'เตรียมเอกสาร', yesterday: '', blockers: '', at: now }];
  m.agenda = [{ ...member, id: 1, at: now, who: '', done: false, text: 'อนุมัติแผน' }];
  const base = { uid, created: now, updated: now, stage: 0 };
  const v = view({
    admin: true,
    enabled: ['search', 'work', 'knowledge', 'support', 'meeting', 'room', 'leave'],
    tasks: [task({ help: 'privateHelp', resolutions: [{ problem: 'เชื่อมต่อไม่ได้', result: 'เปลี่ยนใบรับรอง', at: now }] })],
    links: [{ title: 'ลิงก์คู่มือ', url: 'https://example.invalid/', id: 'l' }],
    extras: {
      seq: 3,
      entries: [
        { ...base, feature: 'knowledge', id: 1, title: 'เอกสารระบบ', category: 'คู่มือ', body: 'แจ้งปัญหาเครือข่าย' },
        {
          ...base,
          feature: 'support',
          id: 2,
          title: 'ทดสอบ',
          feedback: false,
          slaHours: 2,
          body: 'ลืมรหัส',
          reply: 'คืนสิทธิ์',
        },
      ],
    },
  });
  const docs = sources(v, m);
  expect(docs).toHaveLength(7);
  const search = indexSources(docs);
  expect(search('ใบรับรอง')[0]?.doc.kind).toBe('วิธีแก้ปัญหา');
  expect(search('เครือข่าย')[0]?.doc.kind).toBe('เอกสาร');
  expect(search('คืนสิทธิ์')[0]?.doc.kind).toBe('รับเรื่อง');
  expect(search('อนุมัติแผน')[0]?.doc.kind).toBe('ประชุม');
  expect(search('privateHelp')).toEqual([]);
  expect(sources({ ...v, enabled: ['search', 'meeting'] }, m)).toEqual([]);
  expect(sources({ ...v, enabled: ['work', 'meeting', 'knowledge'] }, m)).toEqual([]);
  expect(sources({ ...v, enabled: ['search', 'work'] }, m).map((d) => d.kind)).toEqual(['งาน', 'วิธีแก้ปัญหา']);
});

it('uses repeated co-occurrence as labelled related evidence after direct hits, and never guesses on an empty query', () => {
  const find = indexSources(
    ['oauth callback', 'oauth callback code', 'callback URL', 'network', 'storage', 'phone'].map((title) => ({
      title,
      kind: 'งาน',
      body: '',
    })),
  );
  expect(find('OAuth').map((hit) => hit.related)).toEqual(['', '', 'callback']);
  expect(find('    ')).toEqual([]);
  expect(find('missing')).toEqual([]);
  expect(find('storage')[0]?.doc.title).toBe('storage');
});

it('renders scoped evidence as text, drops results with permission changes and keeps queries on the device', () => {
  const house = new HouseSession('abcdefgh12', uid, 'v1');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const setup = { today, uid, house, open: vi.fn(), send: vi.fn() };
  const draw = (v: TeamView, feature: 'manager' | 'search') =>
    act(() => render(<Intelligence {...setup} view={v} feature={feature} />, host));
  const v = view({ tasks: [task({ result: '<iframe>ทดสอบ</iframe>' })] });
  draw(v, 'manager');
  expect(host.textContent).toContain('ข้อมูลยังไม่พอ');
  draw(v, 'search');
  const box = host.querySelector('input')!;
  act(() => {
    box.value = 'ทดสอบ';
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(host.querySelector('summary')?.textContent).toBe('ทดสอบระบบค้นหา');
  expect(host.textContent).toContain('<iframe>');
  expect(host.querySelector('iframe')).toBeNull();
  draw({ ...v, enabled: ['search'] }, 'search');
  expect(host.textContent).toContain('ยังไม่มีข้อมูลที่ค้นหาได้');
  draw({ ...v, enabled: [] }, 'search');
  expect(host.textContent).toBe('');
  expect(fetch).not.toHaveBeenCalled();
  house.close();
});

it('defers snippets until visible, and recomputes ranking within the selected sources', () => {
  let reads = 0;
  const docs = Array.from({ length: 25 }, (_, i) => ({
    kind: i % 2 ? ('งาน' as const) : ('ประชุม' as const),
    title: `Issue ${i}`,
    get body() {
      reads++;
      return `รายละเอียด\nIssue ${i}`;
    },
  }));
  const prepared = prepareSources(docs);
  const hits = rankSources(prepared)('issue');
  expect(hits).toHaveLength(25);
  expect(reads).toBe(25);
  expect(hits.slice(0, 12).map((h) => h.extract)).toHaveLength(12);
  expect(hits[0]?.extract).toBe('Issue 0');
  const subset = rankSources(prepared.filter(({ doc }) => doc.kind === 'งาน'))('issue');
  expect(subset).toHaveLength(12);
  expect(reads).toBe(37);
  expect(subset.map((h) => h.doc.title)).toEqual(
    indexSources(docs.filter((d) => d.kind === 'งาน'))('issue').map((h) => h.doc.title),
  );
});

it('retains the earliest nine equally close jobs and replaces more distant jobs first', () => {
  const jobs = Array.from({ length: 15 }, (_, i) =>
    task({
      id: String(i),
      status: 'done',
      title: i < 3 ? 'demo extra' : 'demo',
      completedAt: i < 8 ? now + 4 * day : now,
    }),
  );
  const open = task({ title: 'demo' });
  expect(analyse(view({ tasks: [...jobs, open] }), today, now).active[0]?.estimate).toEqual({
    late: 5,
    total: 9,
    high: true,
  });
});

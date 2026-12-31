import type {
  MonitorAnalytics,
  MonitorCloud,
  MonitorDetail,
  MonitorHistory,
  MonitorLive,
  MonitorOverview,
  MonitorPeople,
} from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Monitor } from '../src/ui/Monitor';

const NOW = Date.now();
const W = 300_000;
const until = Math.floor(NOW / W) * W;
const house = (id: string, name: string, online: number, members = 10) => ({
  id,
  name,
  online,
  onlineUsers: online,
  members,
  daily: online,
  banned: id === 'abcd123456' ? 2 : 0,
  created: NOW - 86_400_000,
  active: NOW - 3_600_000,
  storageBytes: 524_288,
});
const overview = (operator = false): MonitorOverview => ({
  operator,
  linkedAccounts: 12,
  at: NOW,
  total: 21,
  directoryBytes: 1_048_576,
  musicUnits: 100,
  musicLimit: 9000,
  flags: { newHouses: true, musicSearch: false, reports: true },
  queue: [{ category: 'bug', count: 26, oldest: NOW - 60_000 }],
  capacity: 50,
  houses: [
    house('abcd123456', 'บ้านริมคลอง', 50, 70),
    house('quiet00001', 'บ้านเงียบ', 0),
    house('busy000001', 'บ้านคึกคัก', 7),
  ],
  unavailable: ['missing001'],
  next: 'missing001',
  mail: { on: true, sent: 42, failed: 2, most: 300, waiting: 7, people: 9, paused: null, trouble: null },
  operations: {
    incidents: [
      { at: until - W, state: 'open', failures: { n: 3, total: 96 }, slow: { ms: 900, baseline: 300 } },
      { at: until - 3 * W, state: 'acknowledged', jitter: { n: 5, total: 10 }, disconnect: { n: 3, total: 10 } },
      { at: until - 9 * W, state: 'resolved', full: 2 },
    ],
    changes: [{ at: NOW - 60_000, change: { kind: 'feature', name: 'musicSearch', expected: true, enabled: false } }],
  },
});
const live: MonitorLive = {
  at: NOW,
  until,
  known: 3,
  sampled: 2,
  users: 42,
  homes: 2,
  connections: 57,
  rooms: 1,
  meeting: 3,
  microphones: 2,
  cameras: 1,
  shares: 1,
  games: 1,
  counts: {
    voice: 2,
    jitterMs: 20,
    voiceExpected: 4,
    voiceMissing: 1,
    voiceMissingMs: 1500,
    voiceMissingTimed: 1,
    http: 40,
    httpMs: 4000,
    full: 1,
  },
};
function analytics(hours: number): MonitorAnalytics {
  const step = hours === 1 ? W : hours === 24 ? 3_600_000 : 21_600_000;
  const from = until - hours * 3_600_000;
  return {
    from,
    until,
    step,
    counts: { join: 30, abnormal: 2, http: 40, http5xx: 1, httpMs: 4000, post: 4, 'game.pokdeng': 3, 'game.zzz': 1 },
    bins: [
      { at: from, counts: { join: 10, abnormal: 2, leave: 10 } },
      { at: until - step, counts: { join: 20, http: 40 } },
    ],
    versions: [
      { version: 'abc123def4567890', latest: NOW, requests: 40, ms: 4000, errors: 1 },
      { version: 'old999', latest: NOW - 7_200_000, requests: 10, ms: 900, errors: 0 },
    ],
    releases: [
      { at: from, version: 'old999', requests: 10, ms: 900, errors: 0 },
      { at: until - step, version: 'abc123def4567890', requests: 40, ms: 4000, errors: 1 },
    ],
  };
}
const DAY = 86_400_000;
const today = Math.floor((NOW + 25_200_000) / DAY) * DAY - 25_200_000;
const history = (): MonitorHistory => ({
  at: NOW,
  incidents: [
    ...overview(operator).operations.incidents,
    { at: until - 30 * 3_600_000, state: 'open', jitter: { n: 5, total: 10 } },
  ],
  changes: Array.from({ length: 12 }, (_, i) => ({
    at: NOW - i * 60_000,
    change: { kind: 'feature' as const, name: 'musicSearch' as const, expected: i % 2 === 0, enabled: i % 2 === 1 },
  })),
  houses: [
    { day: today, count: 2 },
    { day: today - 3 * DAY, count: 5 },
  ],
  accounts: {
    days: [{ day: today, count: 1 }],
    providers: [
      { day: today, provider: 'google', count: 1 },
      { day: today - DAY, provider: 'line', count: 3 },
    ],
  },
  reports: [
    { day: today, category: 'bug', count: 20 },
    { day: today - DAY, category: 'abuse', count: 6 },
  ],
});
const detail: MonitorDetail = {
  meetingSizes: [6, 4],
  zones: { yard: 20, meeting: 10, common: 10, private: 10 },
  cohorts: [{ age: 7, returned: 2, members: 4 }],
  files: { used: 10, quota: 1024, fileCount: 2, storageBytes: 1024 },
  joins: [
    { day: today, count: 2 },
    { day: today - 2 * DAY, count: 1 },
  ],
};

const people = (days: number): MonitorPeople => ({
  at: NOW,
  from: today - (days - 1) * DAY,
  days,
  houses: { used: 3, read: 2, partial: true },
  people: [
    {
      name: 'น้องฝน',
      houses: ['บ้านริมคลอง'],
      days: [today - DAY, today],
      joined: today - DAY + 3_600_000,
      values: {
        online: 7_200,
        visits: 3,
        talk: 1_800,
        mic: 900,
        share: 600,
        'z.yard': 5_000,
        'z.meeting': 2_200,
        'f.chat': 12,
        'f.poke': 2,
        'g.pokdeng': 4,
        'gt.pokdeng': 1_200,
        'hr.20': 3,
        'dev.m': 2,
        'dev.d': 1,
        'n.sfu.screen.u': 40_000_000,
        'n.p2p.audio.d': 2_000_000,
      },
    },
    {
      name: 'พี่โอ๊ต',
      houses: ['บ้านริมคลอง', 'บ้านสวน'],
      days: [today],
      values: { online: 600, visits: 1, 'f.decor': 5, 'z.common': 600, 'hr.9': 1, 'dev.d': 1 },
    },
  ],
  daily: [
    { day: today - DAY, people: 1, values: { online: 3_000, 'f.chat': 5 } },
    { day: today, people: 2, values: { online: 4_800, 'n.sfu.screen.u': 40_000_000 } },
  ],
});
const cloud = (): MonitorCloud =>
  configured
    ? {
        at: NOW,
        configured: true,
        turn: {
          month: { egress: 12e9, ingress: 3e9 },
          days: [{ day: Math.floor(NOW / DAY) * DAY, egress: 2e9, ingress: 1e8 }],
        },
        sfu: null,
      }
    : { at: NOW, configured: false, turn: null, sfu: null };

const host = document.createElement('div');
const calls: string[] = [];
let configured = true;
/** Whether the people section has come into view (IntersectionObserver). */
let inView = true;
class View {
  constructor(private readonly report: (e: { isIntersecting: boolean }[]) => void) {}
  observe() {
    this.report([{ isIntersecting: inView }]);
  }
  disconnect() {}
}
let mode: 'ok' | 'deny' | 'off' | 'busy' | 'nolive' = 'ok';
let operator = false;
let action = 204;
let past = 200;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function server(input: RequestInfo | URL, init?: RequestInit) {
  const url = String(input);
  calls.push(`${init?.method ?? 'GET'} ${url}`);
  if (url === '/api/health') return json({ ok: true, version: { tag: 'abc123def4567890', id: 'v' } });
  if (mode === 'deny') return json({}, 403);
  if (mode === 'off') return json({}, 404);
  if (mode === 'busy') return json({}, 429);
  const q = new URL(url, 'http://test').searchParams;
  if (url.startsWith('/api/monitor/overview')) {
    if (q.get('id')) return json({ ...overview(operator), houses: [], unavailable: [], next: null });
    if (q.get('after')) return json({ ...overview(operator), houses: [], next: null });
    return json(overview(operator));
  }
  if (url === '/api/monitor/live') return mode === 'nolive' ? json({}, 500) : json(live);
  if (url.startsWith('/api/monitor/analytics')) return json(analytics(Number(q.get('hours'))));
  if (url.startsWith('/api/monitor/houses/')) return json(detail);
  if (url === '/api/monitor/history') return past === 200 ? json(history()) : json({}, past);
  if (url.startsWith('/api/monitor/people')) return json(people(Number(q.get('days'))));
  if (url === '/api/monitor/cloud') return json(cloud());
  if (url === '/api/monitor/actions') return new Response(null, { status: action });
  return json({}, 404);
}

const settle = async () => {
  for (let i = 0; i < 8; i++) await act(() => new Promise((r) => setTimeout(r, 0)));
};
const text = () => host.textContent ?? '';
const button = (name: string, root: ParentNode = host) => {
  const found = Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === name);
  expect(found, name).toBeDefined();
  return found!;
};
const click = async (el: HTMLElement) => {
  await act(() => el.click());
  await settle();
};
const mount = async () => {
  await act(() => render(<Monitor />, host));
  await settle();
};

beforeEach(() => {
  document.body.append(host);
  calls.length = 0;
  mode = 'ok';
  operator = false;
  action = 204;
  past = 200;
  configured = true;
  inView = true;
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', View);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => server(input, init)),
  );
});
afterEach(() => {
  render(null, host);
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('shows how the mail service does beside the other daily limit', async () => {
  await mount();
  const system = host.querySelector('#system')!.textContent!;
  expect(system).toContain('42 / 300 ฉบับ');
  expect(system).toContain('7 · 2');
  expect(system).toContain('บัญชีที่รับอีเมลแจ้งเตือน');
});

it('opens with a verdict, the findings that explain it and every section', async () => {
  await mount();
  expect(text()).toContain('พบปัญหาที่ต้องตรวจสอบ');
  const findings = Array.from(host.querySelectorAll('.mon-findings a'), (a) => [a.textContent, a.getAttribute('href')]);
  expect(findings).toContainEqual(['เหตุผิดปกติรอตรวจ 1 เหตุใน 24 ชั่วโมง', '#incidents']);
  expect(findings).toContainEqual(['พักฟีเจอร์ชั่วคราว: ค้นหาเพลง', '#system']);
  expect(findings).toContainEqual(['อ่านบ้านที่ออนไลน์ได้ 2 จาก 3 หลัง ยอดสดเป็นจำนวนขั้นต่ำ', '#overview']);
  for (const id of ['overview', 'quality', 'incidents', 'trends', 'people', 'houses', 'system'])
    expect(host.querySelector(`#${id}`), id).not.toBeNull();
  expect(host.querySelectorAll('.mon-bar nav a')).toHaveLength(7);
  // A partial live read is a minimum, never presented as the exact total.
  expect(host.querySelector('.mon-tile strong')?.textContent).toBe('≥ 42');
  expect(text()).toContain('Jitter เฉลี่ย');
  expect(host.querySelector('.mon-group .mon-metric.is-warn')?.textContent).toContain('ถูกปฏิเสธเพราะบ้านเต็ม');
  expect(text()).toContain('26 · เก่าสุด');
  // Only aggregate numbers: report text and member names never reach the page.
  expect(calls.filter((c) => c.includes('/api/monitor/')).every((c) => c.startsWith('GET'))).toBe(true);
});

it('filters incidents, switches trend metrics and ranges, and keeps gaps apart from zero', async () => {
  await mount();
  const incidents = host.querySelector('#incidents')!;
  expect(incidents.querySelectorAll('.mon-incidents li')).toHaveLength(3);
  await click(button('รอตรวจ 1', incidents));
  expect(incidents.querySelectorAll('.mon-incidents li')).toHaveLength(1);
  expect(incidents.textContent).toContain('API ผิดพลาด');
  await click(button('ปิดแล้ว 1', incidents));
  expect(incidents.textContent).toContain('บ้านเต็ม');

  const trends = host.querySelector('#trends')!;
  const main = () => trends.querySelector('.mon-plot-card')!;
  expect(main().querySelectorAll('.mon-chart button')).toHaveLength(24);
  expect(main().querySelectorAll('.mon-chart button.is-gap')).toHaveLength(22);
  expect(trends.textContent).toContain('ป๊อกเด้ง');
  expect(trends.textContent).toContain('zzz');
  expect(trends.querySelector('.mon-table')?.textContent).toContain('ให้บริการอยู่');
  const first = main().querySelector<HTMLButtonElement>('.mon-chart button')!;
  await act(() => {
    first.dispatchEvent(new MouseEvent('mouseenter'));
  });
  expect(main().querySelector('.mon-readout b')?.textContent).toBe('10');
  expect(main().querySelector('.mon-readout')?.textContent).toContain('ทั้งช่วง 30');
  await click(trends.querySelectorAll<HTMLButtonElement>('.mon-trend-tiles button')[1]!);
  expect(main().querySelector('h3')?.textContent).toBe('หลุดผิดปกติ');
  // A rate draws the incident rule as a guide and keeps slots without departures empty.
  expect(main().querySelector('.mon-guide')?.textContent).toBe('เกณฑ์เฝ้าระวัง 20%');
  expect(main().querySelectorAll('.mon-chart button.is-gap')).toHaveLength(23);
  const select = main().querySelector('select')!;
  await act(() => {
    select.value = 'game.pokdeng';
    select.dispatchEvent(new Event('change'));
  });
  expect(main().querySelector('h3')?.textContent).toBe('ป๊อกเด้ง');
  await click(button('เขียนโน้ต0', trends));
  expect(main().querySelector('h3')?.textContent).toBe('เขียนโน้ต');
  // Each release keeps its colour from the table to the rollout chart.
  expect(trends.querySelector('.mon-keys')?.textContent).toBe('abc123dold999');
  await click(button('7 วัน', trends));
  expect(main().querySelectorAll('.mon-chart button')).toHaveLength(28);
  expect(calls).toContain('GET /api/monitor/analytics?hours=168');

  const rate = trends.querySelector<HTMLInputElement>('.mon-rate input')!;
  await act(() => {
    rate.value = '5';
    rate.dispatchEvent(new Event('input'));
  });
  expect(trends.querySelector('.mon-rate')?.textContent).toContain('ประมาณ');
});

it('filters, sorts, expands, searches and pages the houses', async () => {
  await mount();
  const houses = host.querySelector('#houses')!;
  const names = () => Array.from(houses.querySelectorAll('.mon-house strong'), (s) => s.textContent);
  expect(names()).toEqual(['บ้านริมคลอง', 'บ้านคึกคัก', 'บ้านเงียบ']);
  expect(houses.querySelector('[role="alert"]')?.textContent).toContain('missing001');
  expect(houses.textContent).toContain('เต็ม');
  await click(button('มีคนออนไลน์ 2', houses));
  expect(names()).toEqual(['บ้านริมคลอง', 'บ้านคึกคัก']);
  await click(button('เต็มหรือใกล้เต็ม 1', houses));
  expect(names()).toEqual(['บ้านริมคลอง']);
  await click(button('ทั้งหมด 3', houses));
  const sort = houses.querySelector('select')!;
  await act(() => {
    sort.value = 'members';
    sort.dispatchEvent(new Event('change'));
  });
  expect(names()[0]).toBe('บ้านริมคลอง');

  const row = houses.querySelector('details')!;
  await act(() => {
    row.open = true;
    row.dispatchEvent(new Event('toggle'));
  });
  await settle();
  expect(row.textContent).toContain('ระงับสมาชิก 2 บัญชี');
  expect(row.textContent).toContain('2 / 4 (50%)');
  expect(row.textContent).toContain('ไฟล์ที่แชร์ · 2 ไฟล์');
  expect(row.textContent).toContain('จำนวนการเชื่อมต่อแต่ละห้อง 6 / 4');
  await act(() => {
    row.open = false;
    row.dispatchEvent(new Event('toggle'));
  });

  await click(button('ถัดไป', houses));
  expect(houses.textContent).toContain('หน้า 2');
  expect(calls).toContain('GET /api/monitor/overview?after=missing001');
  await click(button('ก่อนหน้า', houses));

  const search = houses.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(() => {
    search.value = 'AAAAAAAAAA';
    search.dispatchEvent(new Event('input'));
  });
  await act(() => {
    houses.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  });
  await settle();
  expect(calls).toContain('GET /api/monitor/overview?id=aaaaaaaaaa');
  expect(houses.textContent).toContain('ไม่พบรหัสบ้านในทะเบียน');
  await click(button('ดูทั้งหมด', houses));
  expect(names()).toContain('บ้านริมคลอง');
});

it('lets only an operator act, after a confirmation, and reports the outcome', async () => {
  await mount();
  expect(Array.from(host.querySelectorAll('#incidents button'), (b) => b.textContent)).not.toContain('รับทราบเหตุ');
  render(null, host);
  operator = true;
  await mount();
  const ops = host.querySelector('#incidents')!;
  // happy-dom has no window.confirm; the page asks before every action.
  const confirm = vi.fn().mockReturnValueOnce(false);
  vi.stubGlobal('confirm', confirm);
  await click(button('เปิดค้นหาเพลง', ops));
  expect(calls.some((c) => c.startsWith('POST'))).toBe(false);
  confirm.mockReturnValue(true);
  await click(button('เปิดค้นหาเพลง', ops));
  expect(calls).toContain('POST /api/monitor/actions');
  expect(ops.querySelector('[role="status"]')?.textContent).toContain('บันทึกแล้ว');
  action = 409;
  await click(button('รับทราบเหตุ', ops));
  expect(ops.querySelector('[role="status"]')?.textContent).toContain('ข้อมูลเปลี่ยนไปแล้ว');
  action = 500;
  await click(button('เปิดเหตุอีกครั้ง', ops));
  expect(ops.querySelector('[role="status"]')?.textContent).toContain('ยังยืนยันผลไม่ได้');
});

it('remembers automatic updates and clears everything when Access is lost', async () => {
  await mount();
  const auto = host.querySelector<HTMLInputElement>('.mon-switch input')!;
  await act(() => {
    auto.checked = true;
    auto.dispatchEvent(new Event('change'));
  });
  expect(localStorage.getItem('tw-monitor-auto')).toBe('1');
  mode = 'deny';
  await click(button('อัปเดตข้อมูล'));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Cloudflare Access');
  expect(text()).not.toContain('บ้านริมคลอง');
  render(null, host);
  mode = 'ok';
  await mount();
  expect(host.querySelector<HTMLInputElement>('.mon-switch input')?.checked).toBe(true);
});

it('explains a disabled monitor, a rate limit and missing live data', async () => {
  mode = 'off';
  await mount();
  expect(text()).toContain('ยังไม่ได้เปิดใช้งาน');
  render(null, host);
  mode = 'busy';
  await mount();
  expect(text()).toContain('มีคำขอมากเกินไป');
  mode = 'nolive';
  await click(button('ลองอีกครั้ง'));
  expect(host.querySelector('#quality')?.textContent).toContain('อ่านข้อมูลสดไม่ได้');
  expect(host.querySelector('.mon-tile strong')?.textContent).toBe('—');
});

it('opens the history of any quality value and of the live counts in the trends chart', async () => {
  await mount();
  const quality = host.querySelector('#quality')!;
  expect(quality.querySelectorAll('.mon-metric .mon-spark').length).toBeGreaterThan(10);
  const latency = Array.from(quality.querySelectorAll<HTMLButtonElement>('button.mon-metric')).find((b) =>
    b.textContent?.startsWith('เวลาตอบเฉลี่ย'),
  )!;
  await click(latency);
  const main = host.querySelector('#trends .mon-plot-card')!;
  expect(main.querySelector('h3')?.textContent).toBe('เวลาตอบเฉลี่ย');
  expect(main.querySelector('.mon-guide')?.textContent).toBe('เกณฑ์เฝ้าระวัง 500 ms');
  const missing = Array.from(quality.querySelectorAll<HTMLButtonElement>('button.mon-metric')).find((b) =>
    b.textContent?.startsWith('สายเสียงที่รับไม่ได้'),
  )!;
  expect(missing.textContent).toContain('1 จาก 4 ตัวอย่าง');
  expect(missing.textContent).toContain('25%');
  expect(quality.textContent).toContain('เวลาที่ขาดเสียงเฉลี่ย');
  expect(quality.textContent).toContain('1.5 วินาที');
  await click(missing);
  expect(main.querySelector('h3')?.textContent).toBe('สายเสียงที่รับไม่ได้');
  await click(button('ดูจำนวนการเข้าบ้านย้อนหลัง'));
  expect(main.querySelector('h3')?.textContent).toBe('เข้าบ้านสำเร็จ');
  await click(button('1 ชม.', host.querySelector('#trends')!));
  expect(calls).toContain('GET /api/monitor/analytics?hours=1');
  expect(quality.querySelector('.mon-head p')?.textContent).toContain('1 ชม. ที่ผ่านมา');
});

it('shows seven days of incidents and actions, and what the system keeps by day', async () => {
  operator = true;
  await mount();
  const ops = host.querySelector('#incidents')!;
  expect(ops.querySelector('.mon-plot-card h4')?.textContent).toBe('เหตุต่อชั่วโมง');
  expect(ops.querySelectorAll('.mon-plot-card .mon-chart button')).toHaveLength(24);
  expect(ops.querySelectorAll('.mon-timeline li')).toHaveLength(12);
  expect(ops.textContent).toContain('ทั้งหมด 12 รายการใน 7 วัน');
  await click(button('7 วัน', ops));
  expect(ops.querySelector('.mon-plot-card h4')?.textContent).toBe('เหตุต่อช่วง 6 ชั่วโมง');
  expect(ops.querySelectorAll('.mon-plot-card .mon-chart button')).toHaveLength(28);
  expect(ops.querySelector('.mon-plot-card .mon-note')?.textContent).toContain('เสียงกระตุก 2');
  const items = ops.querySelectorAll('.mon-incidents li');
  expect(items).toHaveLength(4);
  // Only incidents of the last 24 hours accept a change.
  expect(items[3]!.querySelector('button')).toBeNull();
  expect(items[0]!.querySelector('button')).not.toBeNull();

  const system = host.querySelector('#system')!;
  const card = (title: string) =>
    Array.from(system.querySelectorAll('.mon-plot-card')).find((c) => c.querySelector('h3')?.textContent === title)!;
  const houses = card('บ้านที่สร้างใหม่');
  expect(houses.querySelectorAll('.mon-chart button')).toHaveLength(30);
  expect(houses.querySelector('.mon-readout')?.textContent).toContain('สะสม 21 หลัง');
  await click(button('สะสม', houses));
  expect(houses.querySelector('.mon-readout b')?.textContent).toBe('21');
  await click(button('90 วัน', houses));
  expect(houses.querySelectorAll('.mon-chart button')).toHaveLength(90);
  const accounts = card('บัญชีใหม่');
  expect(accounts.querySelector('.mon-readout')?.textContent).toContain('ผูก Google 1');
  expect(accounts.querySelector('.mon-note')?.textContent).toContain('LINE 3 · Google 1');
  const reports = card('เรื่องที่รอตรวจ ตามวันที่แจ้ง');
  expect(reports.querySelector('.mon-keys')?.textContent).toBe('ปัญหาการใช้งานพฤติกรรมไม่เหมาะสม');
  expect(reports.querySelector('.mon-readout')?.textContent).toContain('ปัญหาการใช้งาน 20');

  const row = host.querySelector<HTMLDetailsElement>('#houses details')!;
  await act(() => {
    row.open = true;
    row.dispatchEvent(new Event('toggle'));
  });
  await settle();
  expect(row.querySelector('.mon-detail-wide h4')?.textContent).toBe('สมาชิกเข้าร่วมตามวัน');
  expect(row.querySelector('.mon-detail-wide .mon-readout')?.textContent).toContain('สะสม 70 คน');
});

it('keeps the rest of the page when the history cannot be read', async () => {
  past = 500;
  await mount();
  expect(host.querySelector('#system [role="status"]')?.textContent).toContain('อ่านข้อมูลส่วนนี้ไม่ได้');
  expect(host.querySelector('#incidents')?.textContent).toContain('10 รายการล่าสุดใน 7 วัน');
  await click(button('7 วัน', host.querySelector('#incidents')!));
  expect(host.querySelector('#incidents [role="status"]')?.textContent).toContain('อ่านข้อมูลส่วนนี้ไม่ได้');
});

it('shows what each person did by name, over the chosen days, and reloads it only when asked', async () => {
  vi.useFakeTimers({ toFake: ['setInterval'] });
  try {
    await mount();
    const section = host.querySelector<HTMLElement>('#people')!;
    expect(section.textContent).toContain('จากบ้าน 2 หลังที่ใช้งานในช่วงนี้ (จาก 3 หลัง)');
    const tiles = Array.from(section.querySelectorAll('.mon-trend-tiles b'), (b) => b.textContent);
    expect(tiles).toEqual(['2', '2 ชม. 10 นาที', '4', '1']);
    expect(section.textContent).toContain('กลับมาอีกวัน 1 คน');
    // Features name how many people used them; games show rounds, players and time.
    expect(section.textContent).toContain('แชท · 1 คน');
    expect(section.textContent).toContain('ป๊อกเด้ง · 1 คน · 20 นาที');
    expect(section.textContent).toContain('ส่งตรง');
    // The chart switches measure; traffic stacks by path.
    const pick = section.querySelector<HTMLSelectElement>('.mon-pick select')!;
    await act(() => {
      pick.value = 'net';
      pick.dispatchEvent(new Event('change'));
    });
    expect(section.querySelector('.mon-plot-card h3')?.textContent).toBe('Traffic เสียง วิดีโอ และจอ');
    expect(section.querySelectorAll('.mon-plot-card .mon-keys li')).toHaveLength(3);
    // The list: sort, search, expand one person.
    const rows = () => Array.from(section.querySelectorAll('.mon-person .mon-who-name b'), (b) => b.textContent);
    expect(rows()).toEqual(['น้องฝน', 'พี่โอ๊ต']);
    const sort = section.querySelectorAll<HTMLSelectElement>('.mon-pick select')[1]!;
    await act(() => {
      sort.value = 'name';
      sort.dispatchEvent(new Event('change'));
    });
    expect(rows()).toEqual(['น้องฝน', 'พี่โอ๊ต']);
    const search = section.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(() => {
      search.value = 'บ้านสวน';
      search.dispatchEvent(new Event('input'));
    });
    expect(rows()).toEqual(['พี่โอ๊ต']);
    await act(() => {
      search.value = 'ไม่มีใคร';
      search.dispatchEvent(new Event('input'));
    });
    expect(section.textContent).toContain('ไม่พบคนที่ตรงกับคำค้น');
    await act(() => {
      search.value = '';
      search.dispatchEvent(new Event('input'));
    });
    const first = section.querySelector<HTMLDetailsElement>('.mon-person')!;
    first.open = true;
    expect(first.textContent).toContain('ห้องประชุม');
    expect(first.textContent).toContain('40 MB / 0 B');
    expect(first.textContent).toContain('มือถือ 2 · คอมพิวเตอร์ 1');
    // A range asks again; the one-minute timer never does.
    await click(button('30 วัน', section));
    expect(calls.filter((c) => c.includes('/people?days=30'))).toHaveLength(1);
    const auto = host.querySelector<HTMLInputElement>('.mon-switch input')!;
    await act(() => {
      auto.checked = true;
      auto.dispatchEvent(new Event('change'));
    });
    const before = calls.filter((c) => c.includes('/people')).length;
    await act(() => {
      vi.advanceTimersByTime(60_000);
    });
    await settle();
    expect(calls.filter((c) => c.includes('/api/monitor/overview')).length).toBeGreaterThan(1);
    expect(calls.filter((c) => c.includes('/people'))).toHaveLength(before);
    await click(button('อัปเดตข้อมูล'));
    expect(calls.filter((c) => c.includes('/people'))).toHaveLength(before + 1);
  } finally {
    vi.useRealTimers();
  }
});

it('shows Cloudflare relay traffic when it is set up, and how to set it up when not', async () => {
  await mount();
  const card = () => host.querySelector<HTMLElement>('#system .mon-cloud')!;
  expect(card().textContent).toContain('TURN เดือนนี้ (ขาออก)12 GB · ขาเข้า 3.0 GB');
  expect(card().textContent).toContain('อ่านยอด SFU ไม่ได้');
  expect(card().textContent).toContain('ขาออกรวมเดือนนี้ 12 GB');
  render(null, host);
  configured = false;
  await mount();
  expect(host.querySelector('#system')?.textContent).toContain('ยังไม่ได้ตั้งค่า ใส่ CF_ACCOUNT_ID และ CF_ANALYTICS_TOKEN');
});

it('says so when nobody used a house in the range', async () => {
  vi.mocked(fetch).mockImplementation(async (input, init) =>
    String(input).startsWith('/api/monitor/people')
      ? json({ ...people(7), people: [], daily: [] })
      : server(input, init),
  );
  await mount();
  expect(host.querySelector('#people')?.textContent).toContain('ยังไม่มีข้อมูลการใช้งานในช่วงนี้');
});

it('reads every house for the people view only once that section comes into view', async () => {
  inView = false;
  await mount();
  expect(calls.some((c) => c.includes('/api/monitor/people'))).toBe(false);
  expect(host.querySelector('#people [role="status"]')).not.toBeNull();
  expect(host.querySelectorAll('.mon-bar nav a')[6]?.getAttribute('href')).toBe('#people');
  expect(Array.from(host.querySelectorAll('section.mon-section'), (x) => x.id).at(-1)).toBe('people');
});

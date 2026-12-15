import type { MonitorAnalytics, MonitorDetail, MonitorLive, MonitorOverview } from '@tangwong/protocol';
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
  counts: { voice: 2, jitterMs: 20, http: 40, httpMs: 4000, full: 1 },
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
      { at: from, counts: { join: 10, abnormal: 2 } },
      { at: until - step, counts: { join: 20, http: 40 } },
    ],
    versions: [
      { version: 'abc123def4567890', latest: NOW, requests: 40, ms: 4000, errors: 1 },
      { version: 'old999', latest: NOW - 7_200_000, requests: 10, ms: 900, errors: 0 },
    ],
  };
}
const detail: MonitorDetail = {
  meetingSizes: [6, 4],
  zones: { yard: 20, meeting: 10, common: 10, private: 10 },
  cohorts: [{ age: 7, returned: 2, members: 4 }],
  files: { used: 10, quota: 1024, fileCount: 2, storageBytes: 1024 },
};

const host = document.createElement('div');
const calls: string[] = [];
let mode: 'ok' | 'deny' | 'off' | 'busy' | 'nolive' = 'ok';
let operator = false;
let action = 204;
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
  localStorage.clear();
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

it('opens with a verdict, the findings that explain it and every section', async () => {
  await mount();
  expect(text()).toContain('พบปัญหาที่ต้องตรวจสอบ');
  const findings = Array.from(host.querySelectorAll('.mon-findings a'), (a) => [a.textContent, a.getAttribute('href')]);
  expect(findings).toContainEqual(['เหตุผิดปกติรอตรวจ 1 เหตุใน 24 ชั่วโมง', '#incidents']);
  expect(findings).toContainEqual(['พักฟีเจอร์ชั่วคราว: ค้นหาเพลง', '#system']);
  expect(findings).toContainEqual(['อ่านบ้านที่ออนไลน์ได้ 2 จาก 3 หลัง ยอดสดเป็นจำนวนขั้นต่ำ', '#overview']);
  for (const id of ['overview', 'quality', 'incidents', 'trends', 'houses', 'system'])
    expect(host.querySelector(`#${id}`), id).not.toBeNull();
  expect(host.querySelectorAll('.mon-bar nav a')).toHaveLength(6);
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
  expect(trends.querySelectorAll('.mon-chart button')).toHaveLength(24);
  expect(trends.querySelectorAll('.mon-chart button.is-gap')).toHaveLength(22);
  expect(trends.textContent).toContain('ป๊อกเด้ง');
  expect(trends.textContent).toContain('zzz');
  expect(trends.querySelector('.mon-table')?.textContent).toContain('ให้บริการอยู่');
  const first = trends.querySelector<HTMLButtonElement>('.mon-chart button')!;
  await act(() => {
    first.dispatchEvent(new MouseEvent('mouseenter'));
  });
  expect(trends.querySelector('.mon-readout')?.textContent).toContain('10 ครั้ง');
  await click(trends.querySelectorAll<HTMLButtonElement>('.mon-trend-tiles button')[1]!);
  expect(trends.querySelector('.mon-plot-card h3')?.textContent).toBe('หลุดผิดปกติ');
  await click(button('7 วัน', trends));
  expect(trends.querySelectorAll('.mon-chart button')).toHaveLength(28);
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

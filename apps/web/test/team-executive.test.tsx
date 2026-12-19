import { type ExecutiveRow, initialExtras, type TeamView } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { Executive } from '../src/ui/team/Executive';

const host = document.createElement('div');
const fetchReport = vi.fn<(url: string, options: RequestInit) => Promise<Response>>();
const switchTo = vi.fn<(zone: string) => void>();
const hour = 3_600_000;
const first: ExecutiveRow = {
  name: 'โครงการหนึ่ง',
  zone: 'meet',
  today: '2026-01-28',
  open: 6,
  review: 1,
  blocked: 2,
  late: 1,
  timedBlocked: 1,
  longestMs: 26 * hour,
  blockedMs: 27 * hour,
  delivered: [1, 2, 3, 4],
  due: 8,
  onTime: 6,
  timedDeliveries: 4,
  cycleMs: 8 * hour,
};
const second: ExecutiveRow = {
  ...first,
  name: 'โครงการสอง',
  zone: 'rm2',
  open: 1,
  review: 0,
  blocked: 0,
  late: 0,
  timedBlocked: 0,
  longestMs: 0,
  blockedMs: 2 * hour,
  delivered: [3, 0, 0, 0],
  due: 2,
  onTime: 2,
  timedDeliveries: 1,
  cycleMs: 7 * hour,
};
let house: HouseSession;
let view: TeamView;
const draw = (patch: Partial<TeamView> = {}) =>
  act(() => render(<Executive house={house} view={{ ...view, ...patch }} switchTo={switchTo} />, host));
const tick = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(150);
  });
const reply = (items: ExecutiveRow[]) => new Response(JSON.stringify(items));
const filter = (name: string) =>
  act(() => {
    const select = host.querySelector('select')!;
    select.value = name;
    select.dispatchEvent(new Event('change'));
  });
const click = (label: string) =>
  act(() => [...host.querySelectorAll('button')].find((button) => button.textContent === label)!.click());

beforeEach(() => {
  vi.useFakeTimers();
  document.body.append(host);
  house = new HouseSession('abcdefgh12', 'u11111111111111111111', 'v1');
  view = {
    revision: 1,
    zone: first.zone,
    name: first.name,
    admin: true,
    owner: false,
    enabled: ['work', 'executive'],
    people: [],
    providers: [],
    writable: [],
    data: {},
    stale: [],
    extras: initialExtras(),
    tasks: [],
    links: [],
    audit: [],
  };
  fetchReport.mockReset();
  switchTo.mockReset();
  vi.stubGlobal('fetch', fetchReport);
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('never loads the report for a non-admin or a room missing either flag', async () => {
  for (const patch of [
    { admin: false },
    { enabled: ['work', 'dashboard'] },
    { enabled: ['executive'] },
  ] satisfies Partial<TeamView>[]) {
    draw(patch);
    await tick();
    expect(host.textContent).toBe('');
    expect(fetchReport).not.toHaveBeenCalled();
  }
});

it('weights delivery samples across projects, renders text equivalents and filters only project details', async () => {
  fetchReport.mockResolvedValueOnce(reply([first, second])).mockResolvedValueOnce(reply([first]));
  draw();
  await tick();
  expect(fetchReport).toHaveBeenCalledWith(
    '/api/houses/abcdefgh12/team-executive',
    expect.objectContaining({
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    }),
  );
  expect(host.textContent).toContain('2 โครงการที่คุณดูแล');
  expect(host.textContent).toContain('ส่งมอบ 13 งานใน 28 วัน');
  expect(host.textContent).toContain('80% (8/10)');
  expect(host.textContent).toContain('เริ่มถึงเสร็จเฉลี่ย · 3 ชม. 0 นาที');
  expect(host.textContent).toContain('ครั้งที่ยังค้างนานที่สุด · 1 วัน 2 ชม.');
  expect(host.textContent).toContain('สะสมทุกงาน · 1 วัน 5 ชม.');
  expect(host.textContent).toContain('ทราบเวลาเริ่ม 1 จาก 2 งาน');
  expect(host.textContent).toContain('7 วันล่าสุด เพิ่ม 1 งาน');
  expect([...host.querySelectorAll('.th-exec-week')].map((e) => e.textContent)).toEqual([
    '1 ม.ค. – 7 ม.ค.4 งาน',
    '8 ม.ค. – 14 ม.ค.2 งาน',
    '15 ม.ค. – 21 ม.ค.3 งาน',
    '22 ม.ค. – 28 ม.ค.4 งาน',
  ]);
  expect(host.querySelectorAll('article')).toHaveLength(2);
  click('ดูโครงการ');
  expect(switchTo).toHaveBeenCalledWith('rm2');
  filter('blocked');
  expect(host.querySelectorAll('article')).toHaveLength(1);
  expect(host.textContent).not.toContain(second.name);
  expect(host.textContent).toContain('ส่งมอบ 13 งานใน 28 วัน');
  click('อัปเดตภาพรวม');
  await tick();
  expect(host.querySelector('select')?.value).toBe('blocked');
  expect(host.textContent).toContain('ส่งมอบ 10 งานใน 28 วัน');
});

it('shows unknown durations instead of zero estimates and handles empty project lists', async () => {
  fetchReport
    .mockResolvedValueOnce(
      reply([
        { ...first, timedBlocked: 0, longestMs: 0, blockedMs: 0, due: 0, onTime: 0, timedDeliveries: 0, cycleMs: 0 },
      ]),
    )
    .mockResolvedValueOnce(reply([]));
  draw();
  await tick();
  expect(host.textContent).toContain('ไม่ทราบเวลาเริ่ม');
  expect(host.textContent).toContain('ยังไม่มีเวลาสะสม');
  expect(host.textContent).toContain('ไม่มีงานระบุวันส่ง');
  expect(host.textContent).toContain('เริ่มถึงเสร็จเฉลี่ย · ไม่มีข้อมูล');
  act(() => {
    house.status.value = 'open';
  });
  await tick();
  expect(host.textContent).toContain('ยังไม่มีโครงการที่คุณดูแล');
});

it('discards another room on access changes and ignores in-flight data after demotion', async () => {
  let finish!: (response: Response) => void;
  fetchReport
    .mockResolvedValueOnce(reply([first, second]))
    .mockResolvedValueOnce(new Response('private', { status: 403 }))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  draw();
  await tick();
  expect(host.textContent).toContain(second.name);
  act(() => {
    house.teamChanges.value = { zone: 'rm2' };
  });
  expect(host.textContent).not.toContain(second.name);
  await tick();
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('ตรวจสอบสิทธิ์');
  expect(host.textContent).not.toContain('private');
  click('โหลดใหม่');
  await tick();
  const signal = fetchReport.mock.calls[2]![1].signal!;
  draw({ admin: false });
  expect(signal.aborted).toBe(true);
  finish(reply([first]));
  await tick();
  expect(host.textContent).toBe('');
});

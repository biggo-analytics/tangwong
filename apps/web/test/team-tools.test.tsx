import { initialExtras, type TeamOverview, type TeamView } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { Availability } from '../src/ui/team/Availability';
import { Portfolio } from '../src/ui/team/Portfolio';
import { SlackInbox } from '../src/ui/team/SlackInbox';
import type { Panel } from '../src/ui/team/shared';

const host = document.createElement('div');
const fetchTeam = vi.fn<(url: string, options: RequestInit) => Promise<Response>>();
const send = vi.fn<Panel['send']>();
const switchTo = vi.fn<(zone: string) => void>();
const now = Date.UTC(2026, 11, 21, 2);
const uid = 'u11111111111111111111';
const peer = 'u22222222222222222222';
const row: TeamOverview = {
  name: 'โครงการแรก',
  zone: 'rm2',
  open: 8,
  blocked: 1,
  mine: 2,
  late: 3,
  completed: 5,
};
const slack = { id: '692d0347-7ba9-4c08-a0ee-8aad63215023', at: now, url: 'https://example.test/message' };
let house: HouseSession;
let view: TeamView;
const props = () => ({ house, view, uid, today: '2026-12-21', zone: view.zone, members: [], send, open: vi.fn() });
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const tick = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
const click = (label: string) => act(() => button(label).click());
function toggle(open: boolean) {
  const details = host.querySelector('details')!;
  act(() => {
    details.open = open;
    details.dispatchEvent(new Event('toggle'));
  });
}
const portfolio = () => act(() => render(<Portfolio house={house} view={view} switchTo={switchTo} />, host));
const availability = () => act(() => render(<Availability {...props()} />, host));
const inbox = () => act(() => render(<SlackInbox {...props()} />, host));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  document.body.append(host);
  house = new HouseSession('abcdefgh12', uid, 'v1');
  view = {
    revision: 7,
    name: row.name,
    zone: row.zone,
    admin: true,
    owner: true,
    people: [
      { uid, name: 'คนแรก', admin: true },
      { uid: peer, name: 'คนถัดไป', admin: false },
    ],
    enabled: ['dashboard', 'availability', 'slack', 'work'],
    providers: ['slack'],
    writable: ['slack'],
    data: {},
    stale: [],
    extras: initialExtras(),
    audit: [],
    tasks: [],
    links: [],
  };
  send.mockReset().mockResolvedValue(true);
  switchTo.mockReset();
  fetchTeam.mockReset();
  vi.stubGlobal('fetch', fetchTeam);
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('defers private portfolio reads until expanded, batches room changes and only offers navigation to other rooms', async () => {
  fetchTeam
    .mockResolvedValueOnce(reply([row, { ...row, zone: 'rm4', name: 'โครงการถัดไป' }]))
    .mockResolvedValueOnce(reply([]));
  portfolio();
  house.teamChanges.value = { zone: 'rm2' };
  await tick(200);
  expect(fetchTeam).not.toHaveBeenCalled();
  toggle(true);
  await tick(150);
  expect(fetchTeam).toHaveBeenCalledOnce();
  expect(fetchTeam).toHaveBeenCalledWith(
    '/api/houses/abcdefgh12/team-overview',
    expect.objectContaining({
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
    }),
  );
  expect(host.textContent).toContain('โครงการแรก · rm2');
  expect(host.textContent).toContain('ของฉัน 2');
  expect(host.textContent).toContain('เกินกำหนด 3');
  expect(host.textContent).toContain('เสร็จใน 7 วัน 5');
  expect(host.querySelectorAll('button')).toHaveLength(1);
  click('ดูโครงการ');
  expect(switchTo).toHaveBeenCalledWith('rm4');
  act(() => {
    house.teamChanges.value = { zone: 'rm4' };
    house.teamChanges.value = { zone: 'rm2' };
  });
  expect(host.textContent).not.toContain('โครงการถัดไป');
  await tick(150);
  expect(fetchTeam).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain('ยังไม่มีโครงการ');
});

it('cancels pending portfolio work on collapse and ignores a late response from the old disclosure', async () => {
  let finish!: (response: Response) => void;
  fetchTeam
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(reply([]));
  portfolio();
  toggle(true);
  toggle(false);
  await tick(200);
  expect(fetchTeam).not.toHaveBeenCalled();
  toggle(true);
  await tick(150);
  const signal = fetchTeam.mock.calls[0]![1].signal!;
  expect(signal.aborted).toBe(false);
  toggle(false);
  expect(signal.aborted).toBe(true);
  toggle(true);
  await tick(150);
  finish(reply([row]));
  await tick();
  expect(host.textContent).not.toContain(row.name);
  expect(host.textContent).toContain('ยังไม่มีโครงการ');
});

it('drops previous portfolio data after a rights change and requires an explicit retry after 403', async () => {
  fetchTeam
    .mockResolvedValueOnce(reply([row]))
    .mockResolvedValueOnce(reply({ error: 'private' }, 403))
    .mockResolvedValueOnce(reply([]));
  portfolio();
  toggle(true);
  await tick(150);
  expect(host.textContent).toContain(row.name);
  view = { ...view, revision: view.revision + 1 };
  portfolio();
  await tick(500);
  expect(host.textContent).not.toContain(row.name);
  expect(host.textContent).not.toContain('private');
  expect(fetchTeam).toHaveBeenCalledTimes(2);
  click('โหลดใหม่');
  await tick(150);
  expect(host.textContent).toContain('ยังไม่มีโครงการ');
});

it('only shows overlapping times once two people share and confirms withdrawal separately', async () => {
  view.availability = { count: 1, common: [now] };
  availability();
  expect(host.textContent).toContain('รอผู้แชร์อย่างน้อย 2 คน');
  expect(host.textContent).not.toContain('21 ธ.ค.');
  expect(button('หยุดแชร์')).toBeUndefined();
  view.availability = { count: 2, common: [now], sharedUntil: now + 3_600_000 };
  availability();
  expect(host.textContent).toContain('21 ธ.ค. · 09:00 น.');
  expect(host.textContent).toContain('คุณแชร์ถึง 21 ธ.ค. · 10:00 น.');
  click('หยุดแชร์');
  expect(send).not.toHaveBeenCalled();
  await tick(3600);
  expect(button('ยืนยันลบช่วงของฉัน')).toBeUndefined();
  click('หยุดแชร์');
  click('ยืนยันลบช่วงของฉัน');
  expect(send).toHaveBeenCalledExactlyOnceWith({ kind: 'withdrawSlots' });
  expect(fetchTeam).not.toHaveBeenCalled();
});

it('prepares one Google consent link only on demand and removes it immediately on a rejected request', async () => {
  const url = 'https://accounts.google.com/o/oauth2/v2/auth';
  fetchTeam
    .mockResolvedValueOnce(reply({ url }))
    .mockResolvedValueOnce(reply({ url }, 403))
    .mockResolvedValueOnce(reply({ url }, 404))
    .mockResolvedValueOnce(reply({ url: 'https://accounts.google.com.example.test/auth' }));
  availability();
  expect(fetchTeam).not.toHaveBeenCalled();
  click('เตรียมแชร์เวลาว่าง');
  expect(button('กำลังเตรียม…').disabled).toBe(true);
  await tick();
  expect(fetchTeam).toHaveBeenCalledWith(
    '/api/houses/abcdefgh12/team/rm2/availability',
    expect.objectContaining({
      method: 'POST',
      mode: 'same-origin',
      redirect: 'error',
      body: JSON.stringify({ revision: 7 }),
    }),
  );
  const link = host.querySelector('a')!;
  expect(link.href).toBe(url);
  expect(link.target).toBe('_blank');
  expect(link.rel).toContain('noreferrer');
  click('เตรียมแชร์เวลาว่าง');
  expect(host.querySelector('a')).toBeNull();
  await tick();
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('ตรวจสิทธิ์');
  expect(host.querySelector('a')).toBeNull();
  click('เตรียมแชร์เวลาว่าง');
  await tick();
  expect(host.textContent).toContain('ยังไม่ได้เชื่อม Google Calendar');
  click('เตรียมแชร์เวลาว่าง');
  await tick();
  expect(host.querySelector('a')).toBeNull();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it('shows Slack links to admins only and confirms an explicitly reviewed title, owner and deadline', () => {
  view.inbox = [slack];
  view.admin = view.owner = false;
  inbox();
  expect(host.textContent).toBe('');
  expect(host.querySelector('a')).toBeNull();
  view.admin = true;
  inbox();
  expect(host.querySelector('a')?.href).toBe(slack.url);
  expect(button('สร้างงานพร้อมลิงก์').disabled).toBe(true);
  const title = host.querySelector<HTMLInputElement>('input[maxlength="140"]')!;
  const owner = host.querySelector('select')!;
  const due = host.querySelector<HTMLInputElement>('input[type="date"]')!;
  act(() => {
    title.value = 'ตรวจข้อมูลก่อนส่ง';
    owner.value = peer;
    due.value = '2026-12-25';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    owner.dispatchEvent(new Event('change', { bubbles: true }));
    due.dispatchEvent(new Event('input', { bubbles: true }));
  });
  click('สร้างงานพร้อมลิงก์');
  expect(send).not.toHaveBeenCalled();
  click('ยืนยันแชร์ลิงก์กับทีม');
  expect(send).toHaveBeenCalledExactlyOnceWith({
    kind: 'inbox',
    id: slack.id,
    task: { title: title.value, owner: peer, due: '2026-12-25' },
  });
  expect(fetchTeam).not.toHaveBeenCalled();
});

it('cancels a pending Slack dismissal on permission loss and requires confirmation again', () => {
  view.inbox = [slack];
  inbox();
  click('นำออก');
  expect(send).not.toHaveBeenCalled();
  view.owner = view.admin = false;
  inbox();
  expect(host.textContent).toBe('');
  view.admin = true;
  inbox();
  expect(button('ยืนยันนำลิงก์ออก')).toBeUndefined();
  click('นำออก');
  click('ยืนยันนำลิงก์ออก');
  expect(send).toHaveBeenCalledExactlyOnceWith({ kind: 'inbox', id: slack.id });
  view.inbox = [];
  inbox();
  expect(host.textContent).toBe('');
});

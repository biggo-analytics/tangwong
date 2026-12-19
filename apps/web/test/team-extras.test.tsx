import {
  EXTRA_FEATURES,
  type ExtraEntry,
  type ExtraFeature,
  type TeamAction,
  type TeamView,
} from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Extras } from '../src/ui/team/Extras';
import { calendarExport, thaiInput, thaiTime, withinOffice } from '../src/ui/team/extra-tools';

const now = Date.parse('2026-03-01T02:00:00Z');
const base = { id: 1, stage: 0, uid: 'member', created: now, updated: now };
const member = { uid: 'member', name: 'A', admin: false };
const admin = { uid: 'admin', name: 'B', admin: true };
const note = {
  ...base,
  feature: 'knowledge',
  title: 'Doc',
  body: 'Steps',
  category: 'คู่มือ',
  link: 'https://example.org/doc',
} as const;
const event = { ...base, feature: 'calendar', title: 'Team', start: now, end: now + 3600000 } as const;
const ticket = { ...base, feature: 'support', title: 'Help', body: 'Message', feedback: false, slaHours: 1 } as const;
const host = document.createElement('div');
const send = vi.fn(async (_a: TeamAction) => true);
const show = (
  feature: ExtraFeature,
  entries: ExtraEntry[] = [],
  asAdmin = false,
  overrides: Partial<TeamView> = {},
) => {
  const view: TeamView = {
    zone: 'rm1',
    name: 'Project',
    revision: 1,
    owner: false,
    admin: asAdmin,
    people: [member, admin],
    enabled: [...EXTRA_FEATURES],
    extras: { seq: 0, entries },
    tasks: [],
    links: [],
    providers: [],
    writable: [],
    audit: [],
    stale: [],
    data: {},
    ...overrides,
  };
  act(() =>
    render(<Extras key={feature} feature={feature} view={view} uid={asAdmin ? 'admin' : 'member'} send={send} />, host),
  );
};
const text = () => host.textContent ?? '';
function click(label: string) {
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === label);
  expect(button, label).toBeDefined();
  act(() => button!.click());
}
function type(selector: string, value: string) {
  const node = host.querySelector<HTMLInputElement>(selector)!;
  act(() => {
    node.value = value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
function fill(name: string, value: string) {
  type(`[name="${name}"]`, value);
}
async function submit(selector = 'form.th-tint') {
  await act(async () => {
    host.querySelector(selector)!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}
function sent() {
  const a = send.mock.lastCall?.[0];
  expect(a?.kind).toBe('extra');
  if (a?.kind === 'extra') return a.action;
  throw Error('No action');
}
beforeEach(() => {
  document.body.append(host);
  vi.useFakeTimers();
  vi.setSystemTime(now);
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('renders every create form with validated, module-specific payloads', async () => {
  const values: Record<string, string> = {
    title: 'Item',
    sha: 'a'.repeat(40),
    link: 'https://example.org',
    body: 'Body',
    category: 'คู่มือ',
    sla: '2',
    type: 'feedback',
    start: '2026-06-21T18:30',
    end: '2026-06-21T19:00',
    page: 'Page',
    code: 'Q7',
    mode: 'wfh',
    scope: 'Consult',
    baht: '750.65',
    expires: '2026-07-01T11:30',
  };
  for (const f of EXTRA_FEATURES) {
    show(f, [], true);
    click('+ เพิ่มรายการ');
    for (const input of host.querySelectorAll<HTMLInputElement>('form.th-tint [name]'))
      fill(input.name, values[input.name]!);
    await submit();
    expect(sent()).toMatchObject({ kind: 'create', draft: { feature: f } });
    if (f === 'crm') expect(sent()).toMatchObject({ draft: { satang: 75065 } });
    if (f === 'checkin') expect(sent()).toEqual({ kind: 'create', draft: { feature: 'checkin', mode: 'wfh' } });
    if (f === 'support') expect(sent()).toMatchObject({ draft: { feedback: true, slaHours: 2 } });
    if (f === 'calendar') expect(sent()).toMatchObject({ draft: { start: Date.parse('2026-06-21T11:30:00Z') } });
    expect(host.querySelector('form.th-tint')).toBeNull();
    send.mockClear();
  }
});
it('offers a scoped knowledge search, rejects invalid links and confirms permanent removal', async () => {
  show('knowledge', [note]);
  type('[type=search]', 'steps');
  expect(text()).toContain('Doc');
  type('[type=search]', 'missing');
  expect(text()).not.toContain('Doc');
  type('[type=search]', '');
  click('แก้ไข');
  fill('link', 'http://example.org');
  await submit();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(send).not.toHaveBeenCalled();
  fill('link', '');
  fill('title', 'Updated');
  await submit();
  expect(sent()).toMatchObject({ kind: 'edit', id: 1, draft: { title: 'Updated', body: 'Steps' } });
  click('ลบ');
  expect(send).toHaveBeenCalledTimes(1);
  click('ยืนยันลบถาวร');
  expect(sent()).toEqual({ kind: 'remove', id: 1 });
});
it('hides private areas and allows only an independent approver', () => {
  show('crm');
  expect(text()).toBe('');
  show('hiring');
  expect(text()).toBe('');
  show('release', [], false, { enabled: [] });
  expect(text()).toBe('');
  const row = { ...base, feature: 'leave', start: now, end: now + 3600000 } as const;
  show('leave', [row]);
  expect(text()).not.toContain('ไม่อนุมัติ');
  show('leave', [row], true);
  click('อนุมัติ');
  click('ยืนยันอนุมัติ');
  expect(sent()).toEqual({ kind: 'decide', id: 1, approved: true });
});
it('captures evidence one step at a time and permits only admins other than the creator to approve', async () => {
  const row = { ...base, feature: 'release', title: 'Test' } as const;
  show('release', [row]);
  type('input[type=url]', 'https://example.org/status');
  await submit('form');
  expect(sent()).toEqual({ kind: 'verify', id: 1, step: 0, evidence: 'https://example.org/status' });
  show('release', [{ ...row, stage: 10 }]);
  expect(host.querySelector('form')).toBeNull();
  show('release', [{ ...row, stage: 10 }], true);
  expect(text()).toContain('อนุมัติขึ้น Production');
  expect(host.querySelector('form')).not.toBeNull();
});
it('requires an explicit second click to forward a reviewed ticket through GitHub', () => {
  const github = { issues: [], pulls: [], deployments: [], repo: 'example/test', limited: false };
  show('support', [ticket], false, {
    enabled: ['github', 'support'],
    data: { github },
    destinations: { github: 'example/test' },
    writable: ['github'],
  });
  expect(text()).not.toContain('สร้าง Issue');
  click('รับเรื่องนี้');
  expect(sent()).toEqual({ kind: 'claim', id: 1 });
  send.mockClear();
  show('support', [ticket], true, {
    enabled: ['github', 'support'],
    data: { github },
    destinations: { github: 'example/test' },
    writable: ['github'],
  });
  click('สร้าง Issue');
  expect(send).not.toHaveBeenCalled();
  click('ยืนยันส่งไป GitHub');
  expect(send).toHaveBeenCalledWith({
    kind: 'provider',
    action: { op: 'githubCreate', title: 'Help', body: 'Message' },
  });
});
it('shows breached deadlines and saves a local response without sending it externally', async () => {
  vi.setSystemTime(now + 3600001);
  show('support', [{ ...ticket, stage: 1, handler: 'member' }]);
  expect(text()).toContain('เกินกำหนด');
  type('form input', 'Fixed');
  await submit('form');
  expect(sent()).toEqual({ kind: 'resolve', id: 1, reply: 'Fixed' });
});
it('keeps voluntary position checks local and excludes coordinates from the check-in', async () => {
  const get = vi.fn((cb: PositionCallback) =>
    cb({ coords: { latitude: 0, longitude: 0, accuracy: 20 } } as GeolocationPosition),
  );
  const geo = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: get }, configurable: true });
  try {
    show('checkin', [], false, { extras: { seq: 0, entries: [], site: { latE4: 0, lonE4: 0, radius: 50 } } });
    click('+ เพิ่มรายการ');
    expect(get).not.toHaveBeenCalled();
    click('อนุญาตและตรวจตำแหน่ง');
    expect(text()).toContain('อยู่ภายในระยะที่กำหนด');
    expect(send).not.toHaveBeenCalled();
    fill('mode', 'office');
    await submit();
    expect(sent()).toEqual({ kind: 'create', draft: { feature: 'checkin', mode: 'office' } });
    show('checkin', [{ ...base, feature: 'checkin', mode: 'office' }]);
    expect(text()).not.toContain('+ เพิ่มรายการ');
    click('เลิกงาน');
    click('ยืนยันเลิกงาน');
    expect(sent()).toEqual({ kind: 'checkout', id: 1 });
  } finally {
    if (geo) Object.defineProperty(navigator, 'geolocation', geo);
    else Reflect.deleteProperty(navigator, 'geolocation');
  }
});
it('requires the accuracy circle to be within range', () => {
  const coords = { latitude: 0, longitude: 0, accuracy: 20 };
  expect(withinOffice(0, 0, 10, coords)).toBe(false);
  expect(withinOffice(0, 0.01, 50, coords)).toBe(false);
  expect(withinOffice(0, 0, 50, coords)).toBe(true);
  expect(withinOffice(91, 0, 50, coords)).toBe(false);
});
it('uses Bangkok time, escapes calendar text, and folds Thai at UTF-8 code point boundaries', () => {
  const date = '2026-03-01T09:00';
  expect(thaiInput(now)).toBe(date);
  expect(thaiTime(date)).toBe(now);
  const title = 'แผน,ทดสอบ;'.repeat(8);
  const { ics, google } = calendarExport({ ...event, title });
  expect(ics).toContain('DTSTART:20260301T020000Z');
  expect(ics.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  expect(ics.replaceAll('\r\n ', '')).toContain('แผน\\,ทดสอบ\\;'.repeat(8));
  expect(new URL(google).searchParams.get('text')).toBe(title);
  const content = { ...event, id: 2, feature: 'content', title: 'News', page: 'Sample' } as const;
  show('calendar', [event, content]);
  expect(text()).toContain('News');
  show('calendar', [event, content], false, { enabled: ['calendar'] });
  expect(text()).not.toContain('News');
});

it('stores a shared office reference only via the administrator controls', async () => {
  show('checkin', [], true);
  fill('lat', '12.3456');
  fill('lon', '100.0000');
  fill('radius', '75');
  await submit('details form');
  expect(sent()).toEqual({ kind: 'site', site: { latE4: 123456, lonE4: 1000000, radius: 75 } });
});

it('offers the first full gap after adjacent bookings without revealing leave times', async () => {
  show(
    'calendar',
    [
      event,
      { ...event, id: 2, start: event.end, end: event.end + 3600000 },
      { ...base, feature: 'leave', id: 3, start: event.end + 3600000, end: event.end + 7200000 },
    ],
    true,
  );
  click('+ เพิ่มรายการ');
  fill('title', 'Review');
  fill('start', '2026-03-01T09:45');
  fill('end', '2026-03-01T10:15');
  expect(text()).toContain('ซ้อนกับนัด');
  expect(host.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(true);
  click('ใช้ช่วงว่าง 2026-03-01 11:00 – 2026-03-01 11:30');
  await submit();
  expect(sent()).toMatchObject({ draft: { start: now + 7200000, end: now + 9000000 } });
});

it('suggests exact-SHA evidence without approving or deploying', () => {
  const sha = '1'.repeat(40);
  const pull = {
    sha,
    url: 'https://github.com/example/test/pull/10',
    number: 10,
    title: 'Patch',
    state: 'Ready',
    author: 'A',
    checks: 'Waiting',
    review: 'Reviewed',
  };
  const github = {
    repo: 'example/test',
    issues: [],
    pulls: [pull, { ...pull, number: 42, sha: '2'.repeat(40) }],
    limited: false,
    deployments: [
      { environment: 'DEV', sha, state: 'Waiting' },
      { environment: 'prod', sha, state: 'Failed' },
    ],
  };
  const row = { ...base, feature: 'release', title: 'Patch', sha } as const;
  const open = (stage: number) =>
    show('release', [{ ...row, stage }], false, { enabled: ['release', 'github'], data: { github } });
  open(0);
  expect(text()).toContain('#10');
  expect(text()).not.toContain('#42');
  click('ใช้ลิงก์ PR');
  expect(host.querySelector<HTMLInputElement>('input[type=url]')!.value).toBe(pull.url);
  open(4);
  expect(text()).toContain('DEV · Waiting');
  expect(text()).not.toContain('prod · Failed');
  open(11);
  expect(text()).toContain('prod · Failed');
  expect(send).not.toHaveBeenCalled();
});

it('prefills a private knowledge draft from a visible task, waits for review, and discards it after source revocation', async () => {
  const task = {
    id: 'task',
    title: 'Project Task',
    status: 'blocked',
    owner: 'member',
    updated: now,
    created: now,
    result: 'Tested',
    blocker: 'Pending',
    remaining: 'Review',
    help: 'Request',
    planDay: '',
    due: '2026-03-05',
    url: 'https://example.org',
  } as const;
  const prepare = () => {
    show('knowledge', [], false, { enabled: ['work', 'knowledge'], tasks: [task] });
    type('details label:first-child select', 'task');
    type('details label:nth-child(2) select', 'ส่งต่องาน');
    click('ตรวจร่าง');
    expect(host.querySelector<HTMLTextAreaElement>('textarea')!.value).toContain('Tested');
    expect(host.querySelector<HTMLTextAreaElement>('textarea')!.value).not.toContain('https://');
  };
  prepare();
  expect(send).not.toHaveBeenCalled();
  show('knowledge', [], false, { enabled: ['knowledge'] });
  expect(host.querySelector('textarea')).toBeNull();
  click('กลับไปเลือกงาน');
  prepare();
  fill('body', 'Reviewed');
  await submit();
  expect(sent()).toMatchObject({
    kind: 'create',
    draft: { feature: 'knowledge', title: 'Project Task', body: 'Reviewed', category: 'ส่งต่องาน' },
  });
});
it('links support to a project task after confirmation with a calculated due date and no customer content', async () => {
  show('support', [ticket], false, { enabled: ['support'] });
  expect(text()).not.toContain('ติดตามงานนี้');
  show('support', [ticket], false, { enabled: ['support', 'work'] });
  click('ติดตามงานนี้');
  expect(send).not.toHaveBeenCalled();
  await submit();
  expect(send).toHaveBeenCalledWith({
    kind: 'create',
    title: 'Help',
    owner: 'member',
    source: 'support:1',
    due: '2026-03-01',
  });
});
it('prefills a calendar event from a shared upcoming half-hour and respects the availability flag', async () => {
  const availability = { count: 2, common: [now + 3600000] };
  show('calendar', [], false, { enabled: ['calendar'], availability });
  click('+ เพิ่มรายการ');
  expect(host.querySelector('select')).toBeNull();
  show('calendar', [], false, { enabled: ['calendar', 'availability'], availability });
  type('select', String(now + 3600000));
  fill('title', 'Team');
  expect(send).not.toHaveBeenCalled();
  await submit();
  expect(sent()).toEqual({
    kind: 'create',
    draft: { title: 'Team', feature: 'calendar', start: now + 3600000, end: now + 5400000 },
  });
});

it('does not submit stale edits after the room refreshes the same entry', async () => {
  show('knowledge', [note]);
  click('แก้ไข');
  fill('body', 'Local draft');
  show('knowledge', [{ ...note, body: 'Another edit', updated: now + 1 }]);
  expect(host.querySelector('[role=alert]')?.textContent).toContain('อีกหน้าจอ');
  expect(host.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(true);
  await submit();
  expect(send).not.toHaveBeenCalled();
  click('ยกเลิก');
  expect(text()).toContain('Another edit');
});

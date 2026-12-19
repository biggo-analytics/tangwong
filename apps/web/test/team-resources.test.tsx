import {
  initialExtras,
  initialResources,
  type ResourceState,
  type TeamAction,
  type TeamTask,
  type TeamView,
  type TimeEntry,
} from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Resources } from '../src/ui/team/Resources';

const member = { uid: 'member', name: 'A', admin: false };
const admin = { uid: 'admin', name: 'B', admin: true };
const today = '2026-04-07';
const week = '2026-04-06';
const task: TeamTask = {
  id: 'work',
  title: 'Design',
  status: 'working',
  planDay: today,
  owner: member.uid,
  due: '',
  blocker: '',
  result: '',
  remaining: '',
  help: '',
  created: 1,
  updated: 1,
};
const entry: TimeEntry = {
  uid: member.uid,
  task: task.id,
  day: today,
  note: 'Detail',
  minutes: 60,
  status: 'pending',
  updated: 1,
};
const resources: ResourceState = {
  capacities: [
    { uid: member.uid, week, minutes: 60 },
    { uid: admin.uid, week, minutes: 180 },
  ],
  estimates: [{ task: task.id, week, minutes: 90 }],
  rates: [{ uid: member.uid, satang: 20350 }],
  budget: 20000,
  entries: [entry],
};
const send = vi.fn(async (_: TeamAction) => true);
const host = document.createElement('div');
function show(feature: 'workload' | 'timesheet', asAdmin = false, overrides: Partial<TeamView> = {}) {
  const view: TeamView = {
    zone: 'rm1',
    name: 'Project',
    revision: 1,
    owner: false,
    admin: asAdmin,
    people: [member, admin],
    tasks: [task],
    enabled: ['work', 'workload', 'timesheet'],
    extras: initialExtras(),
    resources,
    links: [],
    providers: [],
    writable: [],
    audit: [],
    stale: [],
    data: {},
    ...overrides,
  };
  act(() =>
    render(
      <Resources
        key={feature}
        view={view}
        uid={asAdmin ? admin.uid : member.uid}
        today={today}
        feature={feature}
        open={() => {}}
        send={send}
      />,
      host,
    ),
  );
}
const text = () => host.textContent ?? '';
const buttons = () => [...host.querySelectorAll('button')];
function click(label: string) {
  const button = buttons().find((b) => b.textContent === label);
  expect(button, label).toBeDefined();
  act(() => button!.click());
}
function change(selector: string, value: string, index = 0) {
  const field = host.querySelectorAll<HTMLInputElement>(selector)[index]!;
  act(() => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
function submit(selector: string, index = 0) {
  const form = host.querySelectorAll(selector)[index]!;
  act(() => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => document.body.append(host));
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  vi.clearAllMocks();
});

it('renders planned capacity, filters overload, navigates weeks and lets members estimate their own work', () => {
  show('workload');
  expect(text()).toContain('เกิน 30 นาที');
  expect(text()).not.toMatch(/ย้ายงาน|บาท|Detail/);
  click('เกินเวลาที่มี');
  expect(host.querySelectorAll('article')).toHaveLength(1);
  change('[name="amount"]', '120');
  submit('form');
  expect(send).toHaveBeenCalledWith({
    kind: 'resource',
    action: { kind: 'capacity', uid: 'member', week, minutes: 120 },
  });
  change('select', '2026-04-13');
  change('[name="amount"]', '45', 1);
  submit('form', 1);
  expect(send).toHaveBeenLastCalledWith({
    kind: 'resource',
    action: { kind: 'estimate', task: 'work', week: '2026-04-13', minutes: 45 },
  });
  click('ถัดไป →');
  expect(text()).not.toContain('Design');
  click('สัปดาห์นี้');
  expect(text()).toContain('Design');
});

it('offers assignment only to admins and uses the standard project assignment after confirmation', () => {
  show('workload', true);
  expect(send).not.toHaveBeenCalled();
  click('ย้ายงานให้ B');
  expect(send).not.toHaveBeenCalled();
  click('ยืนยันย้ายงาน');
  expect(send).toHaveBeenCalledWith({ kind: 'assign', id: 'work', uid: 'admin' });
});

it('submits personal times only, preserves existing totals and allows withdrawal until approved', () => {
  show('timesheet');
  expect(text()).not.toMatch(/บาท|งบแรงงาน|ยืนยันอนุมัติ/);
  change('select', 'work');
  expect(host.querySelector<HTMLInputElement>('[name="minutes"]')?.value).toBe('60');
  expect(host.querySelector<HTMLInputElement>('[name="note"]')?.value).toBe('Detail');
  change('[name="minutes"]', '95');
  change('[name="note"]', '  Finished  ');
  submit('form.th-card');
  expect(send).toHaveBeenCalledWith({
    kind: 'resource',
    action: { kind: 'log', task: 'work', day: today, minutes: 95, note: 'Finished' },
  });
  click('ถอนรายการ');
  click('ยืนยันถอนรายการ');
  expect(send).toHaveBeenLastCalledWith({ kind: 'resource', action: { kind: 'withdraw', task: 'work', day: today } });
  show('timesheet', false, {
    resources: { ...resources, entries: [{ ...entry, status: 'approved', reviewer: admin.uid, approvedRate: 12345 }] },
  });
  expect(host.querySelector<HTMLInputElement>('[name="minutes"]')?.disabled).toBe(true);
  expect(text()).not.toMatch(/บาท|ถอนรายการ/);
});

it('sets admin satang rates and budget, previews booking, requires confirmation and never self-approves', () => {
  show('timesheet', true);
  expect(text()).toContain('หากอนุมัติจะเพิ่มต้นทุน 203.50 บาท');
  change('[name="amount"]', '5500.25');
  submit('form');
  expect(send).toHaveBeenCalledWith({ kind: 'resource', action: { kind: 'budget', satang: 550025 } });
  change('[name="amount"]', '20.01', 1);
  submit('form', 1);
  expect(send).toHaveBeenLastCalledWith({ kind: 'resource', action: { kind: 'rate', uid: 'member', satang: 2001 } });
  click('รอฉันตรวจทั้งหมด · 1');
  click('อนุมัติ');
  click('ยืนยันอนุมัติ');
  expect(send).toHaveBeenLastCalledWith({
    kind: 'resource',
    action: { kind: 'review', uid: 'member', task: 'work', day: today, approve: true },
  });
  show('timesheet', true, { resources: { ...resources, entries: [{ ...entry, uid: admin.uid }] } });
  expect(buttons().some((b) => b.textContent === 'อนุมัติ')).toBe(false);
  click('สัปดาห์ที่เลือก');
  expect(buttons().some((b) => b.textContent === 'อนุมัติ')).toBe(false);
});

it('blocks approval without the rate, shows historical costs for deleted tasks, and clears admin data on demotion', () => {
  show('timesheet', true, { resources: { ...resources, rates: [] } });
  expect(buttons().find((b) => b.textContent === 'อนุมัติ')?.disabled).toBe(true);
  click('ส่งกลับ');
  click('ยืนยันส่งกลับ');
  expect(send).toHaveBeenLastCalledWith({
    kind: 'resource',
    action: { kind: 'review', uid: 'member', task: 'work', day: today, approve: false },
  });
  show('timesheet', true, {
    tasks: [],
    resources: { ...resources, entries: [{ ...entry, status: 'approved', approvedRate: 20350 }] },
  });
  expect(text()).toContain('เกินงบ 3.50 บาท');
  expect(text()).toContain('งานที่ลบแล้ว');
  click('ลบประวัติ');
  click('ยืนยันลบถาวร');
  expect(send).toHaveBeenLastCalledWith({
    kind: 'resource',
    action: { kind: 'remove', uid: 'member', task: 'work', day: today },
  });
  show('timesheet', false, { resources: { ...resources, entries: [{ ...entry, uid: admin.uid }] } });
  expect(text()).not.toMatch(/บาท|Detail|ลบประวัติ/);
  show('timesheet', false, { enabled: ['timesheet'] });
  expect(text()).toContain('กรุณาเปิดงานของฉัน');
  show('workload', true, { enabled: ['work'] });
  expect(host.querySelector('form')).toBeNull();
});

it('loads an older view and shows the current selection only after changing weeks', () => {
  show('timesheet', false, { resources: initialResources() });
  click('← ก่อนหน้า');
  change('select', 'work');
  expect(host.querySelectorAll<HTMLInputElement>('[type="date"]')[1]?.value).toBe('2026-03-30');
  show('workload', true, { resources: undefined });
  expect(text()).toContain('ยังไม่ประเมิน 1 งาน');
  click('เกินเวลาที่มี');
  expect(text()).toContain('ไม่มีรายการในกลุ่มนี้');
});

it('disambiguates duplicate names and task titles before a reviewer can confirm', () => {
  show('timesheet', true, {
    people: [member, { ...admin, name: member.name }],
    tasks: [task, { ...task, id: 'other' }],
  });
  expect(host.querySelector('article')?.textContent).toContain('A · ember');
  expect(host.querySelector('article')?.textContent).toContain('Design · work');
  expect(host.querySelector('select')?.textContent).toContain('A · admin');
});

import { type AutomationRule, initialAutomation, initialExtras, type TeamView } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Automation } from '../src/ui/team/Automation';
import { Settings } from '../src/ui/team/Settings';
import type { Panel } from '../src/ui/team/shared';

const host = document.createElement('div');
const send = vi.fn<Panel['send']>();
const open = vi.fn<Panel['open']>();
const uid = 'u11111111111111111111';
const source = 'a'.repeat(24);
const list = 'b'.repeat(24);
const repo = 'sample/project';
const channel = 'C00000001';
const rule: AutomationRule = { id: 1, event: 'cardMoved', source, list, by: uid };
let view: TeamView;
const paint = () =>
  act(() => render(<Automation view={{ ...view }} uid={uid} today="2026-12-01" send={send} open={open} />, host));
const click = (text: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!.click());
const select = (i: number, value: string) =>
  act(() => {
    const field = host.querySelectorAll('select')[i]!;
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
beforeEach(() => {
  document.body.append(host);
  send.mockReset().mockResolvedValue(true);
  open.mockReset();
  view = {
    revision: 1,
    name: 'sample',
    zone: 'meet',
    admin: true,
    owner: true,
    people: [{ uid, name: 'demo', admin: true }],
    enabled: ['trello', 'github', 'automation', 'work', 'slack'],
    providers: ['trello', 'github', 'slack'],
    writable: ['slack'],
    destinations: { trello: source, github: repo, slack: channel },
    tasks: [],
    links: [],
    stale: [],
    audit: [],
    extras: initialExtras(),
    automation: initialAutomation(),
    data: {
      trello: {
        name: 'sample',
        url: 'https://trello.com/b/12345678',
        lists: [{ id: list, name: 'Ready' }],
        limited: false,
        cards: [
          {
            id: 'c'.repeat(24),
            list,
            url: 'https://trello.com/c/12345678',
            title: 'ตัวอย่างงาน',
            members: [],
            checks: [],
          },
        ],
      },
    },
  };
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
});
it('only offers the room administrator configured sources and creates a local rule with an optional list', () => {
  view.admin = false;
  paint();
  expect(host.textContent).toBe('');
  view.admin = true;
  view.destinations = {};
  paint();
  expect(host.querySelector('form')).toBeNull();
  view.destinations = { trello: source, github: repo, slack: channel };
  paint();
  expect(host.textContent).toContain('เพิ่มกฎแบบเก็บร่าง');
  select(0, 'cardMoved');
  select(1, list);
  click('เพิ่มกฎแบบเก็บร่าง');
  expect(send).toHaveBeenLastCalledWith({
    kind: 'automation',
    action: { kind: 'add', event: 'cardMoved', source, list },
  });
  select(0, 'checksFailed');
  expect(host.querySelectorAll('select')).toHaveLength(1);
  click('ไปดึงข้อมูลต้นทาง');
  expect(open).toHaveBeenCalledWith('github');
  click('เพิ่มกฎแบบเก็บร่าง');
  expect(send).toHaveBeenLastCalledWith({
    kind: 'automation',
    action: { kind: 'add', event: 'checksFailed', source: repo },
  });
});
it('requires a second deliberate confirmation per channel and can stop or remove the rule', () => {
  view.automation!.rules = [rule];
  paint();
  expect(host.textContent).toContain('Ready');
  expect(host.textContent).toContain('แม้ไม่ได้อยู่ในห้องนี้');
  click('เปิดส่งอัตโนมัติ');
  expect(send).not.toHaveBeenCalled();
  view.destinations!.slack = 'C00000002';
  paint();
  expect(host.textContent).not.toContain('ยืนยันส่งอัตโนมัติ');
  click('เปิดส่งอัตโนมัติ');
  click('ยืนยันส่งอัตโนมัติไป C00000002');
  expect(send).toHaveBeenCalledWith({
    kind: 'automation',
    action: { kind: 'authorize', id: 1, event: rule.event, source, list, channel: 'C00000002', confirm: true },
  });
  view.automation!.rules = [{ ...rule, slack: { by: uid, channel } }];
  paint();
  expect(host.textContent).toContain('การเชื่อมต่อไม่ตรง');
  click('ปิดการส่งอัตโนมัติ');
  expect(send).toHaveBeenLastCalledWith({ kind: 'automation', action: { kind: 'draft', id: 1 } });
  click('ลบกฎ');
  click('ยืนยันลบกฎและประวัติ');
  expect(send).toHaveBeenLastCalledWith({ kind: 'automation', action: { kind: 'remove', id: 1 } });
});
it('enriches draft references only with current source data and reuses explicit task intake', () => {
  view.automation = {
    rules: [rule],
    next: 3,
    history: [{ id: 2, rule: 1, status: 'draft', at: 100, count: 1, refs: ['12345678'] }],
  };
  paint();
  expect(host.querySelector('a')?.href).toBe('https://trello.com/c/12345678');
  click('ติดตามงานนี้');
  expect(host.querySelector('input')?.value).toBe('ตัวอย่างงาน');
  expect(send).not.toHaveBeenCalled();
  view.stale = ['trello'];
  paint();
  expect(host.querySelector('a')).toBeNull();
  click('นำออกจากประวัติ');
  expect(send).toHaveBeenCalledWith({ kind: 'automation', action: { kind: 'dismiss', id: 2 } });
});

it('requires confirmation when disabling an approved source and revokes the previous checkbox after a second warning', () => {
  view.automation!.rules = [{ ...rule, slack: { by: uid, channel } }];
  act(() => render(<Settings view={view} members={[]} uid={uid} today="2026-12-01" send={send} open={open} />, host));
  const toggle = (text: string) =>
    act(() =>
      [...host.querySelectorAll('label')]
        .find((label) => label.textContent?.includes(text))!
        .querySelector('input')!
        .click(),
    );
  toggle('บอร์ด Trello');
  expect(host.textContent).toContain('ลบกฎ ร่าง และประวัติ');
  toggle('ยืนยันการเปลี่ยนแปลง');
  const confirmed = () => host.querySelector<HTMLInputElement>('input[type=checkbox][required]')!.checked;
  expect(confirmed()).toBe(true);
  toggle('กฎอัตโนมัติ');
  expect(host.textContent).toContain('ยกเลิกการส่งอัตโนมัติทุกกฎ');
  expect(confirmed()).toBe(false);
});

it('only warns for incomplete data that affects the selected trigger', () => {
  view.data.trello!.limited = true;
  view.data.github = { repo, issues: [], pulls: [], deployments: [], limited: true, issuesLimited: false };
  paint();
  expect(host.textContent).toContain('รายชื่อการ์ดไม่ครบ');
  view.data.trello!.cardsLimited = false;
  paint();
  expect(host.textContent).not.toContain('สองรอบติดกัน');
  select(0, 'issueAdded');
  expect(host.textContent).not.toContain('สองรอบติดกัน');
  view.data.github.issuesLimited = true;
  paint();
  expect(host.textContent).toContain('Issue ที่เปิดอยู่ไม่ครบ');
  select(0, 'prApproved');
  expect(host.textContent).not.toContain('สองรอบติดกัน');
});

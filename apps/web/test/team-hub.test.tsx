import { dayKey, meetInitial, meetView } from '@tangwong/meeting';
import { DEFAULT_LOOK, type Member } from '@tangwong/protocol';
import { initialExtras, TEAM_FEATURES, type TeamRequest, type TeamTask, type TeamView } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { TeamHub } from '../src/ui/team/TeamHub';

const uid = 'u11111111111111111111';
const peer = 'u22222222222222222222';
const me = { uid, name: 'คนแรก', admin: true };
const teammate = { uid: peer, name: 'คนถัดไป', admin: false };
const members: Member[] = [
  { ...me, role: 'owner', joined: 1, look: DEFAULT_LOOK },
  { ...teammate, role: 'member', joined: 2, look: DEFAULT_LOOK },
];
const host = document.createElement('div');
const http = vi.fn<(path: string, options: RequestInit) => Promise<Response>>();
let house: HouseSession;
let state: TeamView;
const reply = (data: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }));
const task = (patch: Partial<TeamTask> = {}): TeamTask => ({
  id: 'a61fbb2d-88a6-42df-812f-7bb92339581e',
  title: 'ทบทวนตาราง',
  due: '',
  owner: uid,
  status: 'planned',
  created: 1,
  updated: 1,
  help: '',
  blocker: '',
  result: '',
  remaining: '',
  planDay: '2025-12-20',
  ...patch,
});
beforeEach(() => {
  document.body.append(host);
  house = new HouseSession('abcdefgh12', uid, 'v1');
  house.status.value = 'open';
  state = {
    revision: 4,
    name: 'โครงการทดสอบ',
    owner: true,
    admin: true,
    zone: 'meet',
    enabled: ['work', 'help', 'meeting', 'dashboard', 'morning', 'evening', 'room'],
    people: [me, teammate],
    links: [],
    data: {},
    tasks: [],
    audit: [],
    extras: initialExtras(),
    providers: [],
    writable: [],
    stale: [],
  };
  http.mockReset();
  http.mockImplementation(async (_path, options) => {
    if (options.method === 'POST') state = { ...state, revision: state.revision + 1 };
    return reply(state);
  });
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  vi.unstubAllGlobals();
});
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
async function draw() {
  act(() => render(<TeamHub house={house} members={members} />, host));
  await settle();
}
const buttons = () => [...host.querySelectorAll('button')];
const named = (text: string) => buttons().find((b) => b.textContent?.trim() === text);
async function click(text: string) {
  const b = named(text);
  if (!b) throw new Error(`No ${text} in ${buttons().map((item) => item.textContent)}`);
  act(() => b.click());
  await settle();
}
function change(selector: string, text: string) {
  const el = host.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector)!;
  act(() => {
    el.value = text;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}
const last = () =>
  JSON.parse(String(http.mock.calls.filter(([, o]) => o.method === 'POST').at(-1)![1].body)) as TeamRequest;

it('starts empty for owners, enables the work dependency, and submits a room-level ACL change', async () => {
  state.enabled = [];
  state.people = [me];
  await draw();
  expect(http.mock.calls[0]![0]).toBe('/api/houses/abcdefgh12/team/meet');
  expect(http.mock.calls[0]![1]).toMatchObject({ cache: 'no-store', redirect: 'error', mode: 'same-origin' });
  expect(named('งานของฉัน')).toBeUndefined();
  const byLabel = (text: string) =>
    [...host.querySelectorAll('label')].find((l) => l.textContent?.trim() === text)!.querySelector('input')!;
  act(() => byLabel('งานจากที่ประชุม').click());
  expect(byLabel('งานของฉัน').checked).toBe(true);
  change('input[maxlength="60"]', 'ทีมทดสอบ');
  await click('บันทึกการตั้งค่า');
  expect(last()).toEqual({ revision: 4, action: { kind: 'configure', name: 'ทีมทดสอบ', enabled: ['work', 'meeting'] } });
  change('select[aria-label="เลือกสมาชิกในบ้าน"]', peer);
  await click('เพิ่มสมาชิกเข้าทีม');
  expect(last()).toEqual({ revision: 5, action: { kind: 'access', uid: peer, role: 'member' } });
});

it('limits the daily preset to the plan and keeps paused switches until an admin explicitly removes them', async () => {
  state.enabled = [];
  state.plan = { features: ['work', 'meeting', 'room'], rooms: 1, active: 1, full: false, configured: ['morning'] };
  await draw();
  const field = (name: string) =>
    [...host.querySelectorAll('label')].find((l) => l.textContent?.startsWith(name))!.querySelector('input')!;
  expect(field('ขอคนช่วย').disabled).toBe(true);
  expect(field('แผนเช้า').checked).toBe(true);
  expect(named('แผนเช้า')).toBeUndefined();
  expect(host.textContent).toContain('พักไว้ 1 เครื่องมือ');
  await click('เลือกชุดงานประจำวัน');
  await click('บันทึกการตั้งค่า');
  expect(last().action).toMatchObject({ enabled: ['morning', 'work', 'meeting', 'room'] });
  act(() => field('แผนเช้า').click());
  await click('บันทึกการตั้งค่า');
  expect(last().action).toMatchObject({ enabled: ['work', 'meeting', 'room'] });
});

it('blocks a full house from enabling tools in a new room and refreshes when capacity changes', async () => {
  state.enabled = [];
  state.plan = { features: ['work', 'meeting', 'room'], rooms: 1, active: 1, full: true, configured: [] };
  await draw();
  const available = () =>
    [...host.querySelectorAll<HTMLInputElement>('.th-switches input')].filter((input) => !input.disabled);
  expect(host.textContent).toContain('ใช้ห้องโครงการครบแล้ว');
  expect(named('เลือกชุดงานประจำวัน')?.disabled).toBe(true);
  expect(available()).toHaveLength(0);
  state.plan = { ...state.plan, active: 0, full: false };
  act(() => {
    house.teamChanges.value = { zone: 'meet' };
  });
  await settle();
  expect(named('เลือกชุดงานประจำวัน')?.disabled).toBe(false);
  expect(available()).toHaveLength(3);
});

it('uses the member id on meeting intake, prevents duplicate imports and never posts to the public todo list', async () => {
  const send = vi.spyOn(house, 'send');
  house.meet.value = {
    ...meetView(meetInitial(), Date.now()),
    todo: [{ id: 19, at: 1, done: false, uid, name: 'คนแรก', text: 'ทดสอบเอกสาร', assignee: peer, who: 'คนถัดไป' }],
  };
  await draw();
  await click('งานจากที่ประชุม');
  await click('ติดตามงานนี้');
  expect(host.querySelector('input[maxlength="140"]')).toHaveProperty('value', 'ทดสอบเอกสาร');
  state.tasks = [task({ owner: peer, source: 'meeting:19' })];
  await click('บันทึกงาน');
  expect(last().action).toMatchObject({
    kind: 'create',
    title: 'ทดสอบเอกสาร',
    owner: peer,
    due: '',
    source: 'meeting:19',
  });
  expect(named('ติดตามงานนี้')).toBeUndefined();
  expect(send).not.toHaveBeenCalled();
});

it('shows filtered tools to a member and clears the entire private view on a live revocation', async () => {
  state.admin = state.owner = false;
  state.enabled.push('crm', 'hiring', 'support');
  state.tasks = [task()];
  await draw();
  expect(named('รับเรื่อง')).toBeDefined();
  for (const key of ['ตั้งค่าห้อง', 'ดีลและใบเสนอราคา', 'การรับสมัคร', 'บอร์ด Trello']) expect(named(key)).toBeUndefined();
  expect(host.textContent).toContain('ทบทวนตาราง');
  house.teamChanges.value = { zone: 'rm2' };
  await settle();
  expect(http).toHaveBeenCalledTimes(1);
  http.mockImplementationOnce(() => reply({ error: 'ไม่มีสิทธิ์เข้าถึงรายการนี้' }, 403));
  house.teamChanges.value = { zone: 'meet' };
  await settle();
  expect(host.textContent).not.toContain('ทบทวนตาราง');
  expect(host.textContent).not.toContain(state.name);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('ไม่มีสิทธิ์');
  await click('โหลดใหม่');
  expect(host.textContent).toContain('ทบทวนตาราง');
  expect(host.querySelector('[role="alert"]')).toBeNull();
});

it('ignores a stale room reply while the permission recheck is pending', async () => {
  let first!: (r: Response) => void;
  let second!: (r: Response) => void;
  http
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          first = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          second = resolve;
        }),
    );
  await draw();
  expect(http.mock.calls[0]![1].headers).toMatchObject({ 'X-TW-Viewer': uid });
  house.teamChanges.value = { zone: 'meet', revision: state.revision + 1 };
  first(await reply(state));
  await settle();
  expect(http).toHaveBeenCalledTimes(2);
  expect(host.textContent).not.toContain(state.name);
  second(await reply({ error: 'ไม่มีสิทธิ์' }, 403));
  await settle();
  expect(host.textContent).not.toContain(state.name);
  expect(host.textContent).toContain('ไม่มีสิทธิ์');
  await click('โหลดใหม่');
  expect(host.textContent).toContain(state.name);
  act(() => {
    house.status.value = 'signedout';
  });
  const previous = http.mock.calls.length;
  document.dispatchEvent(new Event('visibilitychange'));
  house.teamChanges.value = { zone: 'meet' };
  await settle();
  expect(http).toHaveBeenCalledTimes(previous);
  expect(host.textContent).not.toContain(state.name);
});

it('does not redirect a stale project shortcut to an unrelated meeting room', async () => {
  act(() => render(<TeamHub house={house} members={members} zone="rm123" initial="work" task="removed" />, host));
  await settle();
  expect(host.textContent).toContain('ไม่พบห้องโครงการนี้แล้ว');
  expect(http).not.toHaveBeenCalled();
});

it('keeps failed actions explicit, reloads once on conflict and drafts the evening report from reportedAt only', async () => {
  state.tasks = [task({ updated: Date.now(), result: 'ข้อมูลเมื่อวาน' })];
  await draw();
  await click('สรุปเย็น');
  const draft = () => host.querySelector('textarea[rows="7"]')!.getAttribute('placeholder');
  expect(draft()).toContain('พิมพ์สรุป');
  expect(host.querySelector<HTMLTextAreaElement>('textarea')!.value).toContain('ยังไม่ได้รายงานวันนี้');
  await click('รายงานผล');
  change('article select', 'blocked');
  change('article textarea:nth-of-type(1)', 'ผลล่าสุด');
  const rows = host.querySelectorAll<HTMLTextAreaElement>('article textarea');
  act(() => {
    for (const [index, text] of ['ผลล่าสุด', 'รอทดสอบ', 'รอสิทธิ์'].entries()) {
      rows[index]!.value = text;
      rows[index]!.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  http.mockImplementationOnce(() => reply({ error: 'ข้อมูลเปลี่ยนแล้ว' }, 409));
  await click('บันทึกผล');
  expect(last().action).toMatchObject({
    kind: 'report',
    status: 'blocked',
    result: 'ผลล่าสุด',
    remaining: 'รอทดสอบ',
    blocker: 'รอสิทธิ์',
  });
  expect(http.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'POST', 'GET']);
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('ข้อมูลเปลี่ยนแล้ว');
});

it('supports keyboard-accessible board changes, assignment, help and morning plans without duplicating tasks', async () => {
  state.tasks = [task()];
  await draw();
  await click('ดูบอร์ด');
  expect(host.querySelectorAll('.th-column')).toHaveLength(5);
  await click('มอบหมาย');
  change('article select', peer);
  await click('ยืนยันมอบหมาย');
  expect(last().action).toEqual({ kind: 'assign', id: state.tasks[0]!.id, uid: peer });
  await click('ขอผู้ช่วย');
  change('article textarea', 'ช่วยตรวจรายการ');
  await click('ส่งคำขอช่วย');
  expect(last().action).toMatchObject({ kind: 'help', text: 'ช่วยตรวจรายการ' });
  await click('แผนเช้า');
  act(() => host.querySelector<HTMLInputElement>('.th-scroll input[type="checkbox"]')!.click());
  await click('ยืนยันแผนเช้า 1 งาน');
  expect(last().action).toEqual({ kind: 'plan', ids: [state.tasks[0]!.id] });
});

it('discards drafts on room switch and does not retain listeners after closing', async () => {
  house.layout.value = {
    ...house.layout.value,
    rooms: [{ id: 3, meet: true, name: 'ทีมอีกห้อง', floor: 1, wall: 1, x: 1, y: 1, w: 5, h: 5 }],
  };
  await draw();
  await click('+ เพิ่มงาน');
  change('input[maxlength="140"]', 'ร่างที่ยังไม่บันทึก');
  state = { ...state, zone: 'rm3', name: 'อีกห้องทดสอบ' };
  change('select[aria-label="ห้องของทีม"]', 'rm3');
  await settle();
  expect(http.mock.calls.at(-1)![0]).toContain('/team/rm3');
  expect(host.querySelector('input[maxlength="140"]')).toBeNull();
  act(() => render(null, host));
  house.teamChanges.value = { zone: 'rm3' };
  await settle();
  expect(http).toHaveBeenCalledTimes(2);
});

it('limits Slack and LINE to reviewed drafts, pins the destination and does not resend when the network fails', async () => {
  state.enabled.push('slack', 'line');
  state.providers = state.writable = ['slack', 'line'];
  state.destinations = { slack: 'ช่องทดสอบ', line: 'กลุ่มทดสอบ' };
  state.tasks = [
    task({ status: 'blocked', blocker: 'รอทบทวน', reportedAt: Date.now() }),
    task({ status: 'done', title: 'เก่า', reportedAt: 1 }),
  ];
  await draw();
  await click('ส่งสรุปไป Slack');
  expect(host.textContent).toContain('ช่องทดสอบ');
  expect(host.querySelector('textarea')!.value).not.toContain('เก่า');
  await click('ส่งไป Slack');
  expect(http).toHaveBeenCalledTimes(1);
  change('textarea', 'ร่างใหม่');
  expect(named('ยืนยันส่งไป Slack')).toBeUndefined();
  await click('ส่งไป Slack');
  http.mockRejectedValueOnce(new Error());
  await click('ยืนยันส่งไป Slack');
  expect(last()).toEqual({
    revision: 4,
    destination: 'ช่องทดสอบ',
    action: { kind: 'provider', action: { op: 'slackSend', text: 'ร่างใหม่' } },
  });
  expect(http.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'POST', 'GET']);
  expect(host.textContent).toContain('ตรวจสอบรายการล่าสุด');
  await click('แจ้งเหตุผ่าน LINE');
  expect(host.querySelector('textarea')!.value).toContain('รอทบทวน');
  await click('ส่งไป LINE');
  await click('ยืนยันส่งไป LINE');
  expect(last()).toMatchObject({ destination: 'กลุ่มทดสอบ', action: { action: { op: 'lineAlert' } } });
});

it('shows personal assignments and lets an admin confirm a Trello move, a checklist update and a GitHub issue', async () => {
  state.enabled.push('trello', 'github');
  state.providers = state.writable = ['trello', 'github'];
  state.destinations = { trello: 'บอร์ดทดสอบ', github: 'ตัวอย่าง' };
  state.people = [{ ...me, trello: 'one', github: 'one' }];
  state.data = {
    trello: {
      name: 'บอร์ดทดสอบ',
      url: 'https://example.test/board',
      limited: true,
      lists: [
        { id: 'a', name: 'เริ่ม' },
        { id: 'b', name: 'จบ' },
      ],
      cards: [
        {
          id: 'c',
          title: 'ทบทวนรายการ',
          list: 'a',
          url: 'https://example.test/card',
          due: `${dayKey(Date.now())}T02:00:00Z`,
          members: ['one'],
          checks: [{ id: 'i', title: 'ข้อแรก', done: false }],
        },
      ],
    },
    github: {
      repo: 'test/work',
      issues: [{ number: 4, title: 'งานตัวอย่าง', url: 'https://example.test/issue', assignees: ['One'], state: 'เปิด' }],
      pulls: [
        {
          number: 2,
          title: 'แก้รายการ',
          state: 'เปิด',
          url: 'https://example.test/pr',
          review: 'รอรีวิว',
          checks: 'ไม่ผ่าน',
          author: 'two',
          requestedReviewers: ['one'],
          sha: '123456789',
        },
      ],
      deployments: [],
      limited: false,
    },
  };
  await draw();
  expect(host.textContent).toContain('รอคุณรีวิว');
  expect(host.textContent).toContain('ทบทวนรายการ');
  await click('บอร์ด Trello');
  await click('ดึงข้อมูลจาก Trello');
  expect(last()).toEqual({ revision: 4, action: { kind: 'provider', action: { op: 'trelloSync' } } });
  change('article select', 'b');
  await click('ยืนยันย้ายใน Trello');
  expect(last()).toMatchObject({
    destination: 'บอร์ดทดสอบ',
    action: { action: { op: 'trelloMove', card: 'c', list: 'b' } },
  });
  await click('ทำเสร็จแล้ว');
  await click('ยืนยันแก้ใน Trello');
  expect(last().action).toMatchObject({ action: { op: 'trelloCheck', done: true } });
  await click('GitHub และการรีวิว');
  expect(host.textContent).toContain('CI ไม่ผ่าน');
  change('input[maxlength="140"]', 'ส่งเรื่องทดสอบ');
  await click('เผยแพร่ GitHub Issue');
  await click('ยืนยันสร้าง GitHub Issue');
  expect(last()).toMatchObject({
    destination: 'ตัวอย่าง',
    action: { action: { op: 'githubCreate', title: 'ส่งเรื่องทดสอบ' } },
  });
});

it('offers help and reviewer hints only for free team members and waits for the user before opening a call', async () => {
  const member = {
    ...members[1]!,
    sid: 17,
    x: 1,
    y: 2,
    dir: 'down' as const,
    zone: 'yard',
    status: 'free' as const,
    mic: false,
    cam: false,
    share: false,
    sit: false,
    lock: false,
    call: false,
    label: '',
    ring: 100,
    pair: 0,
    pose: '' as const,
    carry: '',
  };
  const outsider = { ...member, uid: 'other', sid: 18, name: 'บุคคลนอกทีม' };
  house.roster.value = [member, outsider];
  state.enabled.push('github');
  state.providers = ['github'];
  state.people = [me, { ...teammate, github: 'reviewer' }];
  state.data.github = {
    repo: 'test/work',
    issues: [],
    limited: false,
    deployments: [],
    pulls: [
      {
        title: 'ทดสอบการรีวิว',
        url: 'https://example.test/21',
        number: 21,
        review: 'รอรีวิว',
        state: 'เปิด',
        checks: 'สำเร็จ',
        author: 'writer',
        requestedReviewers: ['REVIEWER'],
        sha: '0123456789',
      },
    ],
  };
  const talk = vi.fn();
  const enter = vi.fn();
  act(() => render(<TeamHub house={house} members={members} talk={talk} enter={enter} />, host));
  await settle();
  change('.th-mobile', 'help');
  expect(talk).not.toHaveBeenCalled();
  expect(enter).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain('บุคคลนอกทีม');
  await click('ชวน คนถัดไป คุยส่วนตัว');
  expect(talk).toHaveBeenCalledWith(17);
  await click('เข้าห้องเพื่อช่วยกัน');
  expect(enter).toHaveBeenCalledWith('meet');
  await click('GitHub และการรีวิว');
  expect(host.textContent).toContain('ผู้รีวิวที่อาจว่าง · คนถัดไป');
  expect(host.textContent).not.toContain('สร้าง GitHub Issue');
  act(() => {
    house.roster.value = [member, { ...member, sid: 19, status: 'focus' }, outsider];
  });
  expect(host.textContent).not.toContain('ผู้รีวิวที่อาจว่าง');
  await click('ขอคนช่วย');
  expect(named('ชวน คนถัดไป คุยส่วนตัว')).toBeUndefined();
  expect(http).toHaveBeenCalledTimes(1);
});

it('navigates with the mobile tool picker and refuses untrusted links in a private room', async () => {
  state.enabled.push('availability');
  state.availability = { count: 2, common: [Date.now()] };
  state.links = [
    { id: 'safe', title: 'คู่มือ', url: 'https://example.test/guide' },
    { id: 'wrong', title: 'ลิงก์เก่า', url: 'http://example.test/plain' },
  ];
  await draw();
  change('.th-mobile', 'room');
  await act(() => vi.dynamicImportSettled());
  const links = host.querySelectorAll('a');
  expect(links).toHaveLength(1);
  expect(links[0]!.rel).toContain('noreferrer');
  expect(host.textContent).toContain('ลิงก์ไม่ถูกต้อง');
  change('.th-mobile', 'availability');
  expect(host.textContent).toContain('2 คนที่แชร์');
  expect(http).toHaveBeenCalledTimes(1);
  http.mockImplementationOnce(() => reply({ url: 'https://example.test/redirect' }));
  await click('เตรียมแชร์เวลาว่าง');
  expect(host.querySelector('a')).toBeNull();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
});

it('reveals only configured provider actions and keeps stale Trello snapshots read-only', async () => {
  state.enabled.push('trello');
  state.providers = state.writable = ['trello'];
  state.destinations = { trello: 'ตัวอย่าง' };
  state.stale = ['trello'];
  state.data.trello = {
    name: 'ทดสอบ',
    url: 'https://example.test/board',
    lists: [{ id: 'a', name: 'รอทำ' }],
    limited: false,
    cards: [{ id: 'one', title: 'แก้เอกสาร', members: [], list: 'a', url: 'https://example.test/card', checks: [] }],
  };
  await draw();
  await click('บอร์ด Trello');
  expect(host.textContent).toContain('แก้เอกสาร');
  expect(host.textContent).toContain('ดึงข้อมูลใหม่ก่อนแก้ไข');
  expect(host.textContent).not.toContain('สร้างการ์ด Trello');
  expect(host.querySelector('article select')).toBeNull();
  expect(host.querySelector('[draggable="true"]')).toBeNull();
});

it('coalesces the socket echo of a saved task but does not miss a newer edit', async () => {
  await draw();
  await click('+ เพิ่มงาน');
  change('input[maxlength="140"]', 'งานใหม่');
  http.mockImplementationOnce(async () => {
    house.teamChanges.value = { zone: 'meet', revision: 5 };
    state = { ...state, revision: 5, tasks: [task()] };
    return reply(state);
  });
  await click('บันทึกงาน');
  await settle();
  expect(http).toHaveBeenCalledTimes(2);
  house.teamChanges.value = { zone: 'meet', revision: 5 };
  await settle();
  expect(http).toHaveBeenCalledTimes(2);
  http.mockImplementationOnce(async () => {
    house.teamChanges.value = { zone: 'meet', revision: 8 };
    const older = reply({ ...state, revision: 6 });
    state = { ...state, revision: 8, name: 'อัปเดตล่าสุด' };
    return older;
  });
  house.teamChanges.value = { zone: 'meet', revision: 6 };
  await settle();
  await settle();
  expect(http).toHaveBeenCalledTimes(4);
  expect(host.textContent).toContain(state.name);
});

it('shows one task with meeting context and review and CI evidence matched by the full PR link', async () => {
  const url = 'https://github.com/sample/project/pull/4';
  state.enabled.push('github');
  state.tasks = [task({ source: 'meeting:7', related: [{ source: 'github:pr:4', url }], status: 'review' })];
  state.data.github = {
    repo: 'sample/project',
    issues: [],
    pulls: [
      {
        url,
        number: 4,
        title: 'งาน',
        state: 'เปิด',
        author: 'cat',
        review: 'รอรีวิว',
        checks: 'ไม่ผ่าน',
        sha: 'a'.repeat(40),
      },
    ],
    limited: false,
    deployments: [],
  };
  await draw();
  const item = host.querySelector('article')!;
  expect(item.textContent).toContain('รอตรวจ');
  expect(item.textContent).toContain('จากที่ประชุม #7');
  expect(item.querySelector('a')?.getAttribute('href')).toBe(url);
  expect(item.textContent).toContain('PR #4 · รอรีวิว · CI ไม่ผ่าน');
});

it('lets a room admin review all 28 flags and stage a bulk shutdown without publishing a change', async () => {
  state.enabled = [...TEAM_FEATURES];
  await draw();
  await click('ตั้งค่าห้อง');
  const controls = () => [...host.querySelectorAll<HTMLInputElement>('.th-switches input[type=checkbox]')];
  expect(controls()).toHaveLength(28);
  expect(controls().every((field) => field.checked)).toBe(true);
  await click('ปิดทุกเครื่องมือ');
  expect(controls().every((field) => !field.checked)).toBe(true);
  expect(host.textContent).toContain('เลือก 0 จาก 28');
  expect(host.querySelector('input[type=checkbox][required]')).not.toBeNull();
  expect(http).toHaveBeenCalledTimes(1);
  act(() => host.querySelector<HTMLInputElement>('input[type=checkbox][required]')!.click());
  await click('บันทึกการตั้งค่า');
  expect(last().action).toEqual({ kind: 'configure', name: state.name, enabled: [] });
});

it('lists recent commits with their files on request, and edits or archives a Trello card only after confirmation', async () => {
  const sha = 'a'.repeat(40);
  state.enabled.push('trello', 'github');
  state.providers = state.writable = ['trello', 'github'];
  state.destinations = { trello: 'บอร์ดทดสอบ', github: 'ตัวอย่าง' };
  state.people = [{ ...me, trello: 'one', github: 'one' }];
  state.data = {
    trello: {
      name: 'บอร์ดทดสอบ',
      url: 'https://example.test/board',
      limited: false,
      lists: [
        { id: 'a', name: 'เริ่ม' },
        { id: 'b', name: 'จบ' },
      ],
      cards: [{ id: 'c', title: 'ทบทวนรายการ', list: 'a', url: 'https://example.test/card', members: [], checks: [] }],
    },
    github: {
      repo: 'test/work',
      branch: 'main',
      issues: [],
      pulls: [],
      deployments: [],
      limited: false,
      commits: [{ sha, title: 'Add commit tab', author: 'demo', at: new Date().toISOString(), pr: 7 }],
    },
  };
  await draw();
  await click('GitHub และการรีวิว');
  await click('Commit');
  expect(host.textContent).toContain('Commit ล่าสุดของ main');
  expect(host.textContent).toContain('aaaaaaa · Add commit tab');
  expect(host.textContent).toContain('PR #7');
  await click('ดูไฟล์ที่แก้');
  expect(last()).toMatchObject({ action: { kind: 'provider', action: { op: 'githubCommit', sha } } });
  state.data.github!.commitFiles = {
    sha,
    additions: 5,
    deletions: 1,
    total: 2,
    files: [
      { name: 'a.ts', add: 4, del: 1 },
      { name: 'b.ts', add: 1, del: 0 },
    ],
  };
  await click('โหลดใหม่');
  await click('GitHub และการรีวิว');
  await click('Commit');
  expect(host.textContent).toContain('2 ไฟล์ · +5 −1');
  expect(host.textContent).toContain('a.ts · +4 −1');
  expect(host.textContent).toContain('เปิดใน GitHub');

  await click('บอร์ด Trello');
  expect(named('บันทึกการแก้ไข')!.disabled).toBe(true);
  change('article input[maxlength="140"]', 'ชื่อใหม่');
  await click('บันทึกการแก้ไข');
  expect(http.mock.calls.filter(([, o]) => o.method === 'POST')).toHaveLength(1);
  await click('ยืนยันแก้ใน Trello');
  expect(last()).toMatchObject({
    destination: 'บอร์ดทดสอบ',
    action: { action: { op: 'trelloEdit', card: 'c', title: 'ชื่อใหม่' } },
  });
  await click('เก็บการ์ดถาวร');
  expect(host.textContent).toContain('กู้คืนได้ใน Trello');
  await click('ยืนยัน เก็บการ์ด (กู้คืนได้ใน Trello)');
  expect(last()).toMatchObject({ action: { action: { op: 'trelloArchive', card: 'c' } } });
});

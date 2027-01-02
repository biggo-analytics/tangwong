import type { CalAction, CalAnswer, CalEntry, CalItem, Member } from '@tangwong/protocol';
import { CAL_ALSO } from '@tangwong/protocol/calendar';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { toasts } from '../src/lib/store';
import { Calendar } from '../src/ui/Calendar';
import '../src/ui/CalendarForm';
import { agenda } from '../src/ui/calendar/agenda';
import { endOf, look, rangeOf } from '../src/ui/calendar/look';

// The page of the calendar (ADR 0057): what it asks the house for, and what it sends back. It is Monday, 4 January 2027,
// ten past nine in the morning.

vi.mock('../src/lib/browser-wasm', async (orig) => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const file = readFileSync(join(__dirname, '../src/lib/generated/agenda.wasm'));
  return {
    ...(await orig<typeof import('../src/lib/browser-wasm')>()),
    compileBrowserWasm: async () => new WebAssembly.Module(file),
  };
});

const member = (uid: string, name: string) => ({ uid, name, role: 'member' }) as unknown as Member;
const members = [member('me', 'ตุ่น'), member('mod', 'มด'), member('ton', 'ต้น')];

const TEAM: CalEntry = {
  k: 'meet',
  id: '7',
  title: 'ประชุมทีม',
  day: '2027-01-04',
  t1: 600,
  mins: 60,
  uid: 'me',
  who: ['me', 'mod'],
  mine: true,
};
const SYNC: CalEntry = {
  k: 'meet',
  id: '8',
  title: 'ซิงก์งาน',
  day: '2027-01-05',
  own: '2027-01-05',
  t1: 840,
  mins: 30,
  uid: 'mod',
  who: ['me', 'mod'],
  mine: true,
  my: 'ask',
};
const LEAVE: CalEntry = { k: 'leave', id: '3', title: 'ต้น ลา', day: '2027-01-06', days: 2, uid: 'ton' };
const CARD: CalEntry = { k: 'card', id: '4.9', title: 'ส่งแบบร่าง', day: '2027-01-08', board: 'บอร์ดทีม', who: ['mod'] };
const NEW_YEAR: CalEntry = { k: 'holiday', id: '2027-01-01', title: 'วันขึ้นปีใหม่', day: '2027-01-01' };
/** What a page asks for when it goes to other days: with everything that it can show. */
const viewOf = (from: string, to: string) => ({ op: 'view', from, to, also: [...CAL_ALSO] });

const team: CalItem = {
  id: 7,
  kind: 'meet',
  title: 'ประชุมทีม',
  day: '2027-01-04',
  t1: 600,
  mins: 60,
  place: 'ชั้น 2',
  uid: 'me',
  name: 'ตุ่น',
  vis: 'house',
  guests: [{ uid: 'mod', name: 'มด', answer: 'yes' }],
  can: true,
  changed: 1,
};
const sync = (over: Partial<CalItem> = {}, own = '2027-01-05'): CalItem => ({
  id: 8,
  kind: 'meet',
  title: 'ซิงก์งาน',
  day: '2027-01-05',
  t1: 840,
  mins: 30,
  uid: 'mod',
  name: 'มด',
  vis: 'house',
  guests: [{ uid: 'me', name: 'ตุ่น' }],
  rule: { unit: 'week', every: 1 },
  remind: 10,
  my: 'ask',
  can: true,
  changed: 1,
  one: { own, title: 'ซิงก์งาน', day: own, t1: 840, mins: 30 },
  ...over,
});

const host = document.createElement('div');
const ways = { openTab: vi.fn(), go: vi.fn(), openLeave: vi.fn(), enter: vi.fn(), onClose: vi.fn() };
const cfg = { leave: 'away', open: 540, close: 1080, view: 'month' } as const;
const days = { week: [1, 2, 3, 4, 5], holidays: [{ day: '2027-01-01', name: 'วันขึ้นปีใหม่' }] };
let house: HouseSession;
let made = 0;
let rows: CalEntry[];
/** Everything the page asked for, and what it hears back when that is not the usual. */
let asked: CalAction[];
let instead: (action: CalAction) => CalAnswer | null | undefined;

function answer(action: CalAction): CalAnswer | null {
  const other = instead(action);
  if (other !== undefined) return other;
  if (action.op === 'view') {
    const { from, to } = action;
    const inside = rows.filter((e) => e.day <= to && endOf(e) >= from);
    return { is: 'view', view: { from, to, rows: inside, cfg, week: days.week } };
  }
  if (action.op === 'open') return { is: 'item', item: action.id === 7 ? team : sync({}, action.own) };
  if (action.op === 'me') return { is: 'me', me: { morning: false, manage: true }, cfg, days };
  return { is: 'done', id: 7 };
}
const rest = (ms = 5) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));
const draw = async () => {
  await act(() => render(<Calendar house={house} members={members} {...ways} />, host));
  await rest();
};
const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const texts = (selector: string) => [...document.querySelectorAll(selector)].map((e) => e.textContent?.trim());
const bars = () => [...document.querySelectorAll<HTMLElement>('.cal-bar, .cal-box')].map((e) => e.title);
const button = (name: string | RegExp) =>
  [...document.querySelectorAll<HTMLElement>('button')].find((b) => {
    const says = b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '';
    return typeof name === 'string' ? says === name : name.test(says);
  })!;
const click = async (what: HTMLElement | string | RegExp) => {
  const el = typeof what === 'string' || what instanceof RegExp ? button(what) : what;
  await act(() => el.click());
  await rest();
};
const type = (label: string, value: string) =>
  act(() => {
    const field = find<HTMLInputElement>(`.cal-form [aria-label="${label}"]`);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const pick = async (label: string, option: string) => {
  await click(find(`.cal-form button[aria-label="${label}"]`));
  await click([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent === option)!);
};
const save = async () => {
  await act(() => void find('.cal-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await rest();
};
const key = async (code: string, on: EventTarget = document.body) => {
  // a Thai keyboard gives another letter in the same place
  await act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { code, key: 'ะ', bubbles: true })));
  await rest();
};
const pointer = (kind: string, clientX: number, clientY: number, on: EventTarget = window) =>
  act(() => {
    const at = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX, clientY };
    on.dispatchEvent(new PointerEvent(kind, { ...at, bubbles: true, cancelable: true }));
  });
const told = () => toasts.value.map((t) => t.text);
const last = () => asked.at(-1);
/** The last thing of this kind: the page may ask for the days again in between. */
const sent = (op: CalAction['op']) => asked.filter((a) => a.op === op).at(-1);
const form = () => vi.waitFor(() => expect(find('.cal-form')).toBeTruthy(), 5000);
const title = () => find('.cal-head h3').textContent;

beforeEach(() => {
  // the clock alone: what waits a moment on the page does so here too
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 4, 2, 10), toFake: ['Date'] });
  document.body.append(host);
  localStorage.clear();
  look.value = { off: [], mine: false };
  toasts.value = [];
  rows = [NEW_YEAR, TEAM, SYNC, LEAVE, CARD];
  asked = [];
  instead = () => undefined;
  // the page keeps what it has loaded, by house
  house = new HouseSession(`home${++made}`, 'me');
  house.status.value = 'open';
  house.ask = (async ({ action }: { action: CalAction }) => {
    asked.push(action);
    return answer(action);
  }) as unknown as HouseSession['ask'];
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const way of Object.values(ways)) way.mockReset();
});

describe('what the calendar shows', () => {
  it('asks for a month once the house is there, and again when something in it changed', async () => {
    house.status.value = 'connecting';
    await draw();
    expect(asked).toEqual([]);
    expect(title()).toBe('มกราคม 2570');
    await act(() => {
      house.status.value = 'open';
    });
    await rest();
    expect(asked).toEqual([viewOf('2026-12-28', '2027-01-31')]);
    // each in its week: what takes whole days first, then by the clock
    expect(bars()).toEqual(['วันขึ้นปีใหม่', 'ต้น ลา', 'ส่งแบบร่าง', 'ประชุมทีม', 'ซิงก์งาน']);
    rows = [TEAM];
    await act(() => {
      house.calMoved.value++;
      house.calMoved.value++;
    });
    // several changes in a row are one question
    await vi.waitFor(() => expect(asked).toHaveLength(2), 3000);
    await rest();
    expect(bars()).toEqual(['ประชุมทีม']);
  });

  it('asks again when I come back to it, as from Trello', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const turn = async (on: EventTarget, event: string) => {
      await act(() => void on.dispatchEvent(new Event(event)));
      await rest();
    };
    await draw();
    expect(asked).toHaveLength(1);
    hidden.mockReturnValue(true);
    await turn(document, 'visibilitychange');
    expect(asked).toHaveLength(1);
    rows = [TEAM];
    hidden.mockReturnValue(false);
    await turn(document, 'visibilitychange');
    expect(asked).toHaveLength(2);
    expect(bars()).toEqual(['ประชุมทีม']);
    // another window beside this one, which was in sight all the time
    await turn(window, 'focus');
    expect(asked).toHaveLength(3);
    expect(last()).toEqual(viewOf('2026-12-28', '2027-01-31'));
  });

  it('says when it cannot be had, and tries again when I ask', async () => {
    await draw();
    instead = () => null;
    await click('ถัดไป');
    expect(title()).toBe('กุมภาพันธ์ 2570');
    expect(find('.cal-fail').textContent).toContain('ยังโหลดปฏิทินไม่ได้');
    instead = () => undefined;
    await click('ลองใหม่');
    expect(find('.cal-fail')).toBeNull();
    expect(last()).toEqual(viewOf('2027-02-01', '2027-02-28'));
  });

  it('goes through its views and days with keys, on every keyboard', async () => {
    await draw();
    await key('KeyJ');
    expect(title()).toBe('กุมภาพันธ์ 2570');
    await key('KeyT');
    await key('KeyW');
    expect(title()).toBe('4 – 10 ม.ค. 2570');
    expect(document.querySelectorAll('.cal-col')).toHaveLength(7);
    expect(button('สัปดาห์').getAttribute('aria-selected')).toBe('true');
    await key('KeyK');
    expect(title()).toBe('28 ธ.ค. 2569 – 3 ม.ค. 2570');
    await key('KeyT');
    await key('KeyD');
    expect(title()).toBe('จันทร์ 4 มกราคม 2570');
    expect(bars()).toEqual(['ประชุมทีม']);
    await key('KeyA');
    expect(JSON.parse(localStorage.getItem('tw-cal')!)).toMatchObject({ view: 'list' });
    // today first, though it has something in it; the two days of leave stand once
    expect(texts('.cal-list section .cal-num')).toEqual(['4', '5', '6', '8']);
    // letters in a box are letters
    const box = document.createElement('input');
    document.body.append(box);
    await key('KeyM', box);
    expect(title()).toBe('4 ม.ค. – 14 ก.พ. 2570');
    box.remove();
  });

  it('asks for the month where a held key stops, not for all on the way', async () => {
    // all of it in one moment, however slow the machine is
    vi.spyOn(performance, 'now').mockReturnValue(5000);
    await draw();
    for (let n = 0; n < 24; n++) await key('KeyJ');
    expect(title()).toBe('มกราคม 2572');
    const [from, to] = rangeOf('month', '2029-01-04');
    await vi.waitFor(() => expect(last()).toEqual(viewOf(from, to)), 3000);
    // the first ten at once, and where it stopped
    expect(asked).toHaveLength(11);
  });

  it('shows a week as a list where the calculations cannot be loaded', async () => {
    look.value = { view: 'week', off: [], mine: false };
    await draw();
    const kept = agenda.value;
    await act(() => {
      agenda.value = null;
    });
    expect(find('.cal-hours')).toBeNull();
    expect(texts('.cal-list section .cal-num')).toEqual(['4', '5', '6', '8']);
    await act(() => {
      agenda.value = kept;
    });
    expect(find('.cal-hours')).toBeTruthy();
  });

  it('hides what I do not want to see, and says that it does', async () => {
    await draw();
    await click('ตัวกรองและเครื่องมือ');
    // an appointment that waits for me stands first
    expect(texts('.cal-side h3')).toEqual(['รอคุณตอบ 1', 'แสดงในปฏิทิน']);
    await click(find('.cal-layer[data-l="leave"] input'));
    expect(bars()).not.toContain('ต้น ลา');
    expect(find('.cal-hid').textContent).toContain('ซ่อนอยู่ 1 รายการ');
    await click(find('.cal-mine input'));
    expect(bars()).toEqual(['วันขึ้นปีใหม่', 'ประชุมทีม', 'ซิงก์งาน']);
    await click('แสดงทั้งหมด');
    expect(bars()).toHaveLength(5);
    expect(find('.cal-hid')).toBeNull();
  });

  it('has room for a day under the month on a phone, and no week', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
    await draw();
    expect(texts('.cal-head [role="tab"]')).toEqual(['เดือน', 'วัน', 'รายการ']);
    expect(find('.cal-dayl h3').textContent).toBe('จันทร์ 4 มกราคมวันนี้');
    expect(texts('.cal-dayl .cal-row b')).toEqual(['ประชุมทีม']);
    await click(find('.cal-dday[data-day="2027-01-07"]'));
    // the second day of the leave
    expect(texts('.cal-dayl .cal-row time')).toEqual(['ต่อเนื่อง']);
    await click('วัน');
    expect(document.querySelectorAll('.cal-dotw')).toHaveLength(1);
    expect(document.querySelectorAll('.cal-col')).toHaveLength(1);
  });

  it('keeps the filters open beside it where there is room', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
    await draw();
    expect(button('ตัวกรองและเครื่องมือ')).toBeUndefined();
    await click(find('.cal-minig [aria-label="พุธ 13 มกราคม"]'));
    expect(find('.cal-cell[data-day="2027-01-13"]').tabIndex).toBe(0);
    // the arrow keys walk on from there
    const cell = find('.cal-cell[data-day="2027-01-13"]');
    await act(() => void cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    expect(document.activeElement).toBe(find('.cal-cell[data-day="2027-01-20"]'));
  });

  it('opens a day with all that is in it, and starts something new there', async () => {
    await draw();
    await click(find('.cal-cell[data-day="2027-01-06"]'));
    expect(find('.cal-daypop').getAttribute('aria-label')).toBe('พุธ 6 มกราคม');
    expect(texts('.cal-daypop .cal-row b')).toEqual(['ต้น ลา']);
    await click(find('.cal-daypop footer .primary'));
    await form();
    expect(find('.cal-form button[aria-label="วันที่"]').textContent).toBe('6 ม.ค. 2570');
    // another day than today begins with the hours of the house
    expect(find('.cal-form button[aria-label="เวลาเริ่ม"]').textContent).toBe('09:00');
  });
});

describe('an entry', () => {
  it('says when it is and who is in it, and takes my answer for every time or for one', async () => {
    await draw();
    await click(find('.cal-bar[title="ซิงก์งาน"]'));
    expect(last()).toEqual({ op: 'open', id: 8, own: '2027-01-05' });
    const about = find('.cal-detail');
    expect(about.textContent).toContain('อังคาร 5 ม.ค. 2570 · 14:00–14:30 น.');
    expect(about.textContent).toContain('ทุกสัปดาห์ วันอังคาร');
    expect(texts('.cal-who li')).toEqual(['มด คนสร้าง', 'ตุ่น ยังไม่ตอบ']);
    expect(about.textContent).toContain('คุณจะมาไหม');
    // the first answer is for all of it
    expect(button('ทุกครั้ง').getAttribute('aria-pressed')).toBe('true');
    await click('มา');
    expect(sent('answer')).toEqual({ op: 'answer', id: 8, answer: 'yes' });
    expect(told()).toContain('ตอบแล้วว่าจะมา');
    // the house says that something changed: the window asks again, and a second answer is for this time
    instead = (a) => (a.op === 'open' ? { is: 'item', item: sync({ my: 'yes' }) } : undefined);
    await act(() => {
      house.calMoved.value++;
    });
    await vi.waitFor(() => expect(find('.cal-ans b').textContent).toBe('คำตอบของคุณ'), 3000);
    await click('ไม่มา');
    expect(sent('answer')).toEqual({ op: 'answer', id: 8, answer: 'no', own: '2027-01-05' });
  });

  it('leads to where it lives when that is not the calendar', async () => {
    await draw();
    await click(find('.cal-bar[title="ส่งแบบร่าง"]'));
    // what lives elsewhere is not asked for
    expect(asked.map((a) => a.op)).toEqual(['view']);
    expect(find('.cal-detail').textContent).toContain('ครบกำหนดวันศุกร์ 8 ม.ค. 2570');
    expect(find('.cal-detail header small').textContent).toContain('บอร์ดทีม');
    await click('เปิดการ์ด');
    expect(ways.go).toHaveBeenCalledWith({ k: 'task', board: 4, card: 9 });
  });

  it('that repeats asks which times are meant before anything changes', async () => {
    await draw();
    await click(find('.cal-bar[title="ซิงก์งาน"]'));
    await click('แก้ไข');
    expect(find('.cal-detail')).toBeNull();
    await click(/^เฉพาะครั้งนี้/);
    await form();
    // one time has its own day, time and words; its people and its rule belong to all of it
    expect(find('.cal-form [aria-label="ซ้ำ"]')).toBeNull();
    expect(find('.cal-form [aria-label="ชวน"]')).toBeNull();
    type('ชื่อ', ' ซิงก์งานพิเศษ ');
    await save();
    expect(sent('edit')).toEqual({
      op: 'edit',
      id: 8,
      scope: 'one',
      own: '2027-01-05',
      kind: 'meet',
      title: 'ซิงก์งานพิเศษ',
      day: '2027-01-05',
      t1: 840,
      mins: 30,
      vis: 'house',
      guests: ['me'],
      remind: 10,
    });
    expect(told()).toContain('บันทึกแล้ว');
    expect(find('.cal-form')).toBeNull();
    await click(find('.cal-bar[title="ซิงก์งาน"]'));
    await click('ลบ');
    await click(/^ทุกครั้ง/);
    expect(sent('del')).toEqual({ op: 'del', id: 8, scope: 'all', own: '2027-01-05' });
    expect(told()).toContain('ลบ “ซิงก์งาน” แล้ว');
  });

  it('that comes once is deleted on the second press', async () => {
    await draw();
    await click(find('.cal-bar[title="ประชุมทีม"]'));
    await click('ลบ');
    expect(last()).toEqual({ op: 'open', id: 7 });
    await click('ลบเลย');
    expect(last()).toEqual({ op: 'del', id: 7, scope: 'all' });
  });

  it('opens from a link or a reminder, on its day; one that is gone says so', async () => {
    house.openCal.value = { id: 8, own: '2027-02-09' };
    await draw();
    expect(asked).toContainEqual({ op: 'open', id: 8, own: '2027-02-09' });
    expect(house.openCal.value).toBeNull();
    expect(title()).toBe('กุมภาพันธ์ 2570');
    expect(find('.cal-detail h3').textContent).toBe('ซิงก์งาน');
    // the reminder of the morning is about today
    await act(() => {
      house.openCal.value = { id: 0 };
    });
    await rest();
    expect(title()).toBe('มกราคม 2570');
    expect(find('.cal-detail')).toBeNull();
    instead = (a) => (a.op === 'open' ? { is: 'no', no: 'gone' } : undefined);
    await act(() => {
      house.openCal.value = { id: 99 };
    });
    await rest();
    expect(told()).toContain('ไม่พบนัดนี้แล้ว อาจถูกลบหรือย้ายไป');
    expect(find('.cal-detail')).toBeNull();
  });
});

describe('leave, holidays and the rooms of teams (ADR 0058)', () => {
  const ON = { on: true, wait: 0, news: 0 };
  const off = (over: Partial<CalEntry> = {}): CalEntry => ({
    k: 'leave',
    id: 'mod 2027-01-04 10:00',
    title: 'มด ลา',
    day: '2027-01-04',
    t1: 600,
    mins: 120,
    uid: 'mod',
    ...over,
  });

  it('names the holidays of a month on a phone, and takes leave from a day in a house that has the form', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
    await draw();
    expect(texts('.cal-hols button')).toEqual(['1 ม.ค. วันขึ้นปีใหม่']);
    expect(find('.cal-dday[data-day="2027-01-01"]').classList.contains('hol')).toBe(true);
    await click(find('.cal-hols button'));
    expect(find('.cal-dayl h3').textContent).toBe('ศุกร์ 1 มกราคม');
    expect(texts('.cal-dayl .cal-row b')).toEqual(['วันขึ้นปีใหม่']);
    expect(button('ขอลา')).toBeUndefined();
    await act(() => {
      house.lvBadge.value = ON;
    });
    await click(find('.cal-dday[data-day="2027-01-12"]'));
    await click('ขอลา');
    expect(ways.openLeave).toHaveBeenCalledWith({ day: '2027-01-12' });
    await click('ถัดไป');
    expect(find('.cal-hols')).toBeNull();
  });

  it('takes the day, or the time that was picked, along to the leave form', async () => {
    house.lvBadge.value = ON;
    await draw();
    await click(find('.cal-cell[data-day="2027-01-06"]'));
    await click('ขอลา');
    expect(ways.openLeave).toHaveBeenLastCalledWith({ day: '2027-01-06' });
    await click('นัดใหม่');
    await form();
    await pick('เวลาเริ่ม', '10:00');
    await click(find('.cal-form button[aria-label="เวลาจบ"]'));
    await click(
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => /^12:00/.test(o.textContent!))!,
    );
    await click('ขอลา');
    expect(ways.openLeave).toHaveBeenLastCalledWith({ day: '2027-01-04', t1: 600, mins: 120 });
  });

  it('says beside an appointment which holiday it is on and who of its people is on leave then', async () => {
    rows = [
      TEAM,
      off(),
      // over by then, somebody who is not in it, and leave that nobody has agreed to
      off({ id: 'mod 2027-01-04 13:00', title: 'มด ลาบ่าย', t1: 780 }),
      off({ id: 'ton 2027-01-04', title: 'ต้น ลา', uid: 'ton' }),
      off({ id: 'mod 2027-01-04 10:30', title: 'มด ขอลาพักร้อน', t1: 630, wait: true }),
      { ...NEW_YEAR, day: '2027-01-04', title: 'วันหยุดของบ้าน' },
    ];
    look.value = { view: 'list', off: [], mine: false };
    await draw();
    await click(find('.cal-row[aria-label^="ประชุมทีม"]'));
    expect(texts('.cal-detail .cal-line p')).toEqual(['มด ลา 10:00–12:00 น.', 'ตรงกับวันหยุด วันหยุดของบ้าน']);
  });

  it('says in the form already that the day is a holiday and who of its people is on leave then', async () => {
    rows = [
      off(),
      { ...LEAVE, day: '2027-01-04' },
      off({ id: 'mod 2027-01-04 09:00', title: 'มด ขอลากิจ', t1: 540, wait: true }),
      // in the time of an appointment that comes every week
      off({ id: 'me 2027-01-05 14:00', title: 'ตุ่น ลา', day: '2027-01-05', t1: 840, uid: 'me', mine: true }),
      SYNC,
    ];
    look.value = { view: 'list', off: [], mine: false };
    const said = () => texts('.cal-form .cal-line p');
    await draw();
    await click('นัดใหม่');
    await form();
    await rest();
    // from half past nine for an hour, with nobody in it but me
    expect(said()).toEqual([]);
    await pick('ชวน', 'มด');
    expect(said()).toEqual(['มด ลา 10:00–12:00 น.']);
    await click(find('.cal-form input[aria-label="ชวนทั้งบ้าน"]'));
    expect(said()).toEqual(['มด ลา 10:00–12:00 น.', 'ต้น ลา']);
    await pick('เวลาเริ่ม', '13:00');
    expect(said()).toEqual(['ต้น ลา']);
    expect(find('.cal-form').textContent).not.toContain('ตรงกับวันหยุด');
    await click(find('.cal-form button[aria-label="วันที่"]'));
    await click('1 ม.ค. 2570 วันขึ้นปีใหม่');
    expect(said()).toEqual([]);
    expect(find('.cal-form').textContent).toContain('ตรงกับวันหยุด วันขึ้นปีใหม่');
    // one time of it has no people to pick, and says it all the same
    await click('ยกเลิก');
    await click(find('.cal-row[aria-label^="ซิงก์งาน"]'));
    await click('แก้ไข');
    await click(/^เฉพาะครั้งนี้/);
    await form();
    await rest();
    expect(said()).toEqual(['ตุ่น ลา 14:00–16:00 น.']);
  });

  it('puts leave that waits for me with the questions, and opens its request', async () => {
    const ask = { title: 'มด ขอลาพักร้อน', req: 5, wait: true } as const;
    rows = [
      // asked for afterwards: the day is over, the question is not
      off({ ...ask, day: '2027-01-01' }),
      off({ id: 'me 2027-01-12', title: 'ตุ่น ขอลากิจ', day: '2027-01-12', uid: 'me', mine: true, req: 6, wait: 'back' }),
      off({ id: 'me 2027-01-13', title: 'ตุ่น ขอลาป่วย', day: '2027-01-13', uid: 'me', mine: true, req: 7, wait: true }),
    ];
    await draw();
    await click('ตัวกรองและเครื่องมือ');
    expect(texts('.cal-side .cal-row b')).toEqual(['มด ขอลาพักร้อน', 'ตุ่น ขอลากิจ']);
    await click(find('.cal-side .cal-row'));
    expect(find('.cal-detail header small').textContent).toBe('ลางาน · รอคุณอนุมัติ');
    await click('ตรวจใบลา');
    expect(ways.openLeave).toHaveBeenLastCalledWith(5);
    await click(find('.cal-bar[title="ตุ่น ขอลาป่วย"]'));
    expect(find('.cal-detail header small').textContent).toBe('ลางาน · รออนุมัติ');
    await click('เปิดใบลา');
    expect(ways.openLeave).toHaveBeenLastCalledWith(7);
  });

  it('shows what a team has with the name of its room, and leads to it there or in Trello', async () => {
    const at = { day: '2027-01-07', team: 'meet' };
    const url = 'https://trello.com/c/abc';
    rows = [
      { ...at, k: 'trello', id: 'meet.c1', title: 'ตรวจงาน', who: ['mod'], board: 'งานลูกค้า', list: 'กำลังทำ', url },
      { ...at, k: 'job', id: 'meet.17', title: 'เขียนสรุป', who: ['mod'] },
      { ...at, k: 'team', id: 'meet.p1', title: 'โพสต์เปิดตัว', t1: 600, mins: 30, list: 'เพจร้าน' },
      { ...at, k: 'team', id: 'meet.p2', title: 'คุยกับลูกค้า', t1: 660, mins: 30 },
      { ...at, k: 'leave', id: 'meet.l1', title: 'มด ลา', uid: 'mod' },
    ];
    look.value = { view: 'list', off: [], mine: false };
    await draw();
    const row = (name: string) => find(`.cal-row[aria-label^="${name}"]`);
    const open = async (name: string) => {
      await click(row(name));
      return find('.cal-detail');
    };
    // the room stands where a card has its board
    expect(row('เขียนสรุป').querySelector('small')!.textContent).toBe('งานของทีม · ห้องประชุม');
    expect(row('ตรวจงาน').querySelector('small')!.textContent).toBe('การ์ด Trello · งานลูกค้า · กำลังทำ');
    const card = await open('ตรวจงาน');
    expect(card.querySelector('header small')!.textContent).toBe('การ์ด Trello · งานลูกค้า · กำลังทำ');
    expect(card.textContent).toContain('ห้องประชุม');
    expect(card.querySelector<HTMLAnchorElement>('a.cal-way')!.href).toBe(url);
    expect(card.querySelector('a.cal-way')!.textContent).toBe('เปิดใน Trello');
    const tools: string[] = [];
    for (const name of ['ตรวจงาน', 'เขียนสรุป', 'โพสต์เปิดตัว', 'คุยกับลูกค้า', 'มด ลา']) {
      await open(name);
      await click('เปิดพื้นที่ทีม');
      tools.push(ways.openTab.mock.lastCall![0]);
    }
    expect(tools).toEqual([
      'team:meet/trello',
      'team:meet:17',
      'team:meet/content',
      'team:meet/calendar',
      'team:meet/leave',
    ]);
    // all of Trello can be left out
    await click('ตัวกรองและเครื่องมือ');
    await click(find('.cal-layer[data-l="trello"] input'));
    expect(texts('.cal-list .cal-row b')).not.toContain('ตรวจงาน');
  });
});

describe('making and moving', () => {
  it('makes an appointment, and keeps the form open with the reason when the house says no', async () => {
    await draw();
    await click('นัดใหม่');
    await form();
    await save();
    expect(find('.cal-form [role="alert"]').textContent).toBe('ใส่ชื่อนัดก่อน');
    type('ชื่อ', 'วางแผนไตรมาส');
    await pick('ชวน', 'มด');
    expect(button('เอา มด ออก')).toBeTruthy();
    await pick('ซ้ำ', 'ทุกวันทำงานเว้นวันหยุดของบ้าน');
    // the days that it really falls on: Friday, then Monday
    const next = texts('.cal-next span');
    expect(next).toHaveLength(6);
    expect(next.slice(-2)).toEqual([expect.stringContaining('8 ม.ค.'), expect.stringContaining('11 ม.ค.')]);
    instead = (a) => (a.op === 'new' ? { is: 'no', no: 'room', day: '2027-01-06', what: 'ประชุมลูกค้า' } : undefined);
    await save();
    expect(find('.cal-form [role="alert"]').textContent).toBe('ห้องนี้ไม่ว่าง วันที่ 6 ม.ค. มี “ประชุมลูกค้า” อยู่ เลือกเวลาหรือห้องอื่น');
    instead = (a) => (a.op === 'new' ? { is: 'done', id: 9, day: '2027-02-01' } : undefined);
    await save();
    expect(sent('new')).toEqual({
      op: 'new',
      kind: 'meet',
      title: 'วางแผนไตรมาส',
      day: '2027-01-04',
      // the next half hour
      t1: 570,
      mins: 60,
      remind: 10,
      guests: ['mod'],
      rule: { unit: 'week', every: 1, days: [1, 2, 3, 4, 5], off: 'skip' },
    });
    expect(told()).toContain('สร้างนัดและแจ้งทุกคนแล้ว');
    // the calendar goes to the day it is on
    expect(title()).toBe('กุมภาพันธ์ 2570');
  });

  it('starts today at the hour the house opens when it is earlier than that', async () => {
    vi.setSystemTime(Date.UTC(2027, 0, 3, 21, 11));
    await draw();
    await click('นัดใหม่');
    await form();
    expect(find('.cal-form button[aria-label="วันที่"]').textContent).toBe('4 ม.ค. 2570');
    expect(find('.cal-form button[aria-label="เวลาเริ่ม"]').textContent).toBe('09:00');
  });

  it('makes an important date, which takes whole days', async () => {
    await draw();
    await click('นัดใหม่');
    await form();
    await click('วันสำคัญ');
    type('ชื่อ', 'ส่งงานลูกค้า');
    expect(find('.cal-form [aria-label="เวลาเริ่ม"]')).toBeNull();
    await click(find('.cal-form button[aria-label="วันสุดท้าย"]'));
    await click('6 ม.ค. 2570');
    await save();
    // it reminds in the morning of the day
    expect(sent('new')).toEqual({
      op: 'new',
      kind: 'day',
      title: 'ส่งงานลูกค้า',
      day: '2027-01-04',
      days: 3,
      remind: 0,
    });
  });

  it('finds a time that suits everybody', async () => {
    instead = (a) =>
      a.op === 'free'
        ? {
            is: 'free',
            days: ['2027-01-04', '2027-01-05'],
            busy: [{ uid: 'mod', day: '2027-01-04', t1: 570, mins: 60, title: 'ประชุมลูกค้า' }],
            slots: [
              { day: '2027-01-04', t1: 660, away: [] },
              { day: '2027-01-05', t1: 540, away: ['mod'] },
            ],
          }
        : undefined;
    await draw();
    await click('ตัวกรองและเครื่องมือ');
    await click('หาเวลาที่ว่างตรงกัน');
    await form();
    await pick('ชวน', 'มด');
    await vi.waitFor(
      () => expect(last()).toEqual({ op: 'free', uids: ['me', 'mod'], mins: 60, from: '2027-01-04', to: '2027-01-17' }),
      3000,
    );
    await rest();
    // the one who is busy at the time that is picked now stands out
    expect(texts('.cal-lines .clash span')).toEqual(['มด']);
    expect(texts('.cal-slots small')).toEqual(['ว่างทุกคน', 'ขาด มด']);
    await click(find('.cal-slots button'));
    expect(find('.cal-form button[aria-label="เวลาเริ่ม"]').textContent).toBe('11:00');
    expect(document.querySelector('.cal-lines .clash')).toBeNull();
  });

  it('carries an entry to another time with the mouse, or pulls its end', async () => {
    look.value = { view: 'week', off: [], mine: false };
    await draw();
    // seven days of 100 pixels, 48 pixels for an hour
    const area = { left: 0, top: 0, right: 700, bottom: 1152, width: 700, height: 1152, x: 0, y: 0 };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ ...area, toJSON: () => area });
    const box = () => find('.cal-box[title="ประชุมทีม"]');
    pointer('pointerdown', 50, 490, box());
    pointer('pointermove', 150, 538);
    expect(find('.cal-box.aim').textContent).toBe('11:00–12:00 น.');
    pointer('pointerup', 150, 538);
    // it stands there at once, before the house has said yes
    expect(find('.cal-col[data-day="2027-01-05"]').contains(box())).toBe(true);
    await rest(80);
    const all = { op: 'edit', id: 7, scope: 'all', kind: 'meet', title: 'ประชุมทีม', place: 'ชั้น 2', vis: 'house' };
    expect(last()).toEqual({ ...all, day: '2027-01-05', t1: 660, mins: 60, guests: ['mod'] });
    expect(told()).toContain('ย้าย “ประชุมทีม” ไป 5 ม.ค. 11:00–12:00 น. แล้ว');
    // the house has it; and now its end goes on for an hour more
    await act(() => {
      house.calMoved.value++;
    });
    await vi.waitFor(() => expect(find('.cal-col[data-day="2027-01-04"]').contains(box())).toBe(true), 3000);
    pointer('pointerdown', 50, 526, find('.cal-box[title="ประชุมทีม"] .cal-pull'));
    pointer('pointermove', 50, 576);
    pointer('pointerup', 50, 576);
    await rest(80);
    expect(last()).toEqual({ ...all, day: '2027-01-04', t1: 600, mins: 120, guests: ['mod'] });
  });

  it('starts a new one where the mouse was drawn over a free time', async () => {
    look.value = { view: 'week', off: [], mine: false };
    await draw();
    const area = { left: 0, top: 0, right: 700, bottom: 1152, width: 700, height: 1152, x: 0, y: 0 };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ ...area, toJSON: () => area });
    pointer('pointerdown', 350, 480, find('.cal-col[data-day="2027-01-07"]'));
    pointer('pointermove', 350, 552);
    pointer('pointerup', 350, 552);
    await form();
    await rest(80);
    expect(find('.cal-form button[aria-label="วันที่"]').textContent).toBe('7 ม.ค. 2570');
    expect(find('.cal-form button[aria-label="เวลาเริ่ม"]').textContent).toBe('10:00');
    expect(find('.cal-form button[aria-label="เวลาจบ"]').textContent).toBe('11:30');
  });
});

describe('the settings of the calendar', () => {
  it('give an address for other programs, a list every morning, and how the house shows leave', async () => {
    await draw();
    await click('ตัวกรองและเครื่องมือ');
    await click('เชื่อมกับปฏิทินอื่น และตั้งค่า');
    await form();
    await rest();
    expect(last()).toEqual({ op: 'me' });
    const feed = '/api/cal/home/0123456789abcdef.ics';
    instead = (a) =>
      a.op === 'me' && a.feed === 'new'
        ? { is: 'me', me: { morning: false, manage: true, feed }, cfg, days }
        : a.op === 'cfg'
          ? { is: 'me', me: { morning: true, manage: true }, cfg: { ...cfg, leave: a.leave }, days }
          : undefined;
    await click('สร้างลิงก์ของฉัน');
    expect(last()).toEqual({ op: 'me', feed: 'new' });
    expect(find<HTMLInputElement>('.cal-feed input').value).toBe(`${location.origin}${feed}`);
    await click(find('.cal-form input[aria-label="สรุปของวันทุกเช้า"]'));
    expect(last()).toEqual({ op: 'me', morning: true });
    await pick('วันลาของคนอื่น', 'ไม่แสดงเห็นเฉพาะคนที่ดูใบลานั้นได้อยู่แล้ว');
    expect(last()).toEqual({ op: 'cfg', ...cfg, leave: 'none' });
    expect(told()).toContain('บันทึกให้ทั้งบ้านแล้ว');
    expect(find('.cal-form button[aria-label="วันลาของคนอื่น"]').textContent).toBe('ไม่แสดง');
  });
});

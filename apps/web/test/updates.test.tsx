import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
// @ts-expect-error plain ESM helper without types
import { pages } from '../scripts/updates-pages.mjs';
import { language } from '../src/lib/i18n';
import { KINDS, type Note } from '../src/lib/updates';
import { Updates } from '../src/ui/Updates';

const few: Note[] = [
  {
    id: 'better-calendar',
    day: '2026-01-31',
    kind: 'improved',
    th: ['ดูนัดง่ายขึ้น', 'แตะวันบนปฏิทินเพื่อดูนัดทั้งหมด'],
    en: ['See your plans', 'Select a calendar day to see your plans.'],
  },
  {
    id: 'shared-room',
    day: '2026-02-02',
    kind: 'new',
    th: ['แชร์ห้องกับทีม', 'คัดลอกลิงก์ห้องได้จากแถบด้านข้าง'],
    en: ['Share a room', 'Copy a room link from the sidebar.'],
  },
  {
    id: 'phone-layout',
    day: '2026-02-02',
    kind: 'fixed',
    th: ['ปฏิทินบนมือถือ', 'อ่านชื่อนัดยาว ๆ ได้ครบแล้ว'],
    en: ['Mobile calendar', 'Long event names are now fully visible.'],
  },
  {
    id: 'next-release',
    day: null,
    kind: 'new',
    th: ['ปักหมุดโน้ต', 'เก็บข้อความสำคัญไว้ด้านบน'],
    en: ['Pin notes', 'Keep useful notes at the top.'],
  },
];
/** Some entries of one day, one kind after the other. */
const made = (day: string, count: number, patch?: (i: number) => Partial<Note>): Note[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${day}-${i}`,
    day,
    kind: KINDS[i % 3]!,
    th: [`ข่าว ${day} ที่ ${i}`, `วิธีใช้ ${day} ที่ ${i}`],
    en: [`News ${day} no ${i}`, `How to ${day} no ${i}`],
    ...patch?.(i),
  }));
/** Ten days with 15 entries each: three files of three days, and the newest day in a fourth. */
const many = Array.from({ length: 10 }, (_, d) => made(`2026-03-${String(d + 1).padStart(2, '0')}`, 15)).flat();
/** Headlines of such a day: all five new ones, as "1 more" would take as much room, and three of each other kind. */
const HEADLINES = 5 + 3 + 3;

const host = document.createElement('div');
const request = vi.fn<typeof fetch>();
const asked = () => request.mock.calls.map(([path]) => String(path));
/** The public files as a build makes them, and what answers in the place of one of them. */
let feed: Note[];
const instead = new Map<string, () => Response | Promise<Response>>();
function file(path: string) {
  const { latest, files } = pages(feed);
  if (path === '/updates.json') return Response.json(feed);
  return Response.json(path === '/updates/latest.json' ? latest : files[Number(/\d+/.exec(path)) - 1]);
}

/** What the page watches while people scroll, and how to say that it came into view or left. */
const watched = new Map<Element, (isIntersecting: boolean) => Promise<void>>();
class View {
  private readonly mine: Element[] = [];
  constructor(private readonly report: (seen: { isIntersecting: boolean }[]) => void) {}
  observe(el: Element) {
    this.mine.push(el);
    watched.set(el, (isIntersecting) => act(() => this.report([{ isIntersecting }])));
  }
  disconnect() {
    for (const el of this.mine) watched.delete(el);
  }
}

beforeEach(() => {
  document.body.append(host);
  language.value = 'th';
  feed = few;
  vi.stubGlobal('IntersectionObserver', View);
  vi.stubGlobal(
    'fetch',
    request.mockReset().mockImplementation(async (path) => (await instead.get(String(path))?.()) ?? file(String(path))),
  );
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  instead.clear();
  watched.clear();
  history.replaceState(null, '', '/updates');
  language.value = 'th';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Let the answers that are on their way arrive, and those to what the page asks for after them. */
async function settle() {
  for (let i = 0; i < 4; i++) await act(() => new Promise<void>((done) => setTimeout(done)));
}
async function mount() {
  await act(() => render(<Updates />, host));
  await settle();
}

const text = (selector: string) => [...host.querySelectorAll(selector)].map((node) => node.textContent);
/** The headlines of the daily summary, and the entries in full. */
const lines = () => text('.news-day summary');
const articles = () => text('.news-day article');
const days = () => [...host.querySelectorAll('time[datetime]')].map((node) => node.getAttribute('datetime'));
const status = () => host.querySelector('[role=status]')?.textContent;
const month = () => host.querySelector<HTMLSelectElement>('.news-controls select')!;
function chooseMonth(value: string) {
  act(() => {
    month().value = value;
    month().dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function search(value: string) {
  act(() => {
    const input = host.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
}
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).includes(label));
async function click(label: string) {
  expect(button(label), label).toBeDefined();
  await act(() => button(label)!.click());
  await settle();
}
/** Scroll until the button under the list is near. */
async function scrollOn() {
  await watched.get(host.querySelector('.news-message > button')!)!(true);
  await settle();
}

it('opens with the newest days only, without credentials, one heading for each day', async () => {
  await mount();
  expect(asked()).toEqual(['/updates/latest.json']);
  expect(request).toHaveBeenCalledWith(
    '/updates/latest.json',
    expect.objectContaining({ credentials: 'omit', cache: 'no-cache', mode: 'same-origin', redirect: 'error' }),
  );
  expect(host.querySelector('h1')?.textContent).toContain('มีอะไรใหม่');
  expect(button('สรุปรายวัน')?.getAttribute('aria-selected')).toBe('true');
  expect(days()).toEqual(['2026-02-02', '2026-01-31']);
  expect(host.querySelector('section h2')?.textContent).toContain('ตัวอย่างก่อนเปิดใช้');
  expect(host.querySelector('time')?.closest('.news-date')?.textContent).toMatch(/วันจันทร์ · 2 เรื่อง.*ล่าสุด/);
  expect(lines()).toEqual(['ปักหมุดโน้ต', 'แชร์ห้องกับทีม', 'ปฏิทินบนมือถือ', 'ดูนัดง่ายขึ้น']);
  expect(text('.news-end')).toEqual(['ครบทุกวันแล้ว เริ่มจดตั้งแต่ 31 มกราคม 2569']);
});

it('sums a day up with what mattered most, and turns into the whole day and back', async () => {
  const into = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
  feed = [
    ...made('2026-02-02', 6, (i) => ({ kind: 'new', ...(i === 5 && { top: true }) })),
    ...made('2026-02-02', 4, (i) => ({ kind: 'improved', id: `better-${i}`, th: [`ดีขึ้น ${i}`, 'กดดู'] })),
    ...made('2026-02-02', 1, () => ({ kind: 'fixed', id: 'repaired', th: ['แก้แล้ว', 'เปิดได้เหมือนเดิม'] })),
  ];
  await mount();
  expect(host.querySelector('.news-blocks')?.getAttribute('aria-label')).toBe('ของใหม่ 6 · ปรับปรุง 4 · แก้ปัญหา 1');
  expect(host.querySelectorAll('.news-blocks i')).toHaveLength(11);
  expect(lines()).toEqual([
    ...[5, 0, 1, 2].map((i) => `ข่าว 2026-02-02 ที่ ${i}`),
    // a fourth one instead of "1 more"
    ...[0, 1, 2, 3].map((i) => `ดีขึ้น ${i}`),
    'แก้แล้ว',
  ]);
  expect(host.querySelector('details[open]')).toBeNull();
  expect(articles()).toEqual([]);

  await click('อ่านครบ 11 เรื่อง');
  expect(lines()).toEqual([]);
  expect(articles()).toHaveLength(11);
  // as they were written, and not by kind
  expect(articles()[0]).toContain('วิธีใช้ 2026-02-02 ที่ 0');
  expect(into).not.toHaveBeenCalled();
  await click('ย่อเหลือสรุป');
  expect(lines()).toHaveLength(9);
  expect(into).toHaveBeenCalledOnce();
  expect(asked()).toEqual(['/updates/latest.json']);
});

it('brings older days while people scroll, and asks for each file once', async () => {
  feed = many;
  await mount();
  // three days were in the first answer, the fourth is in the third file
  expect(asked()).toEqual(['/updates/latest.json', '/updates/3.json']);
  expect(days()).toEqual(['2026-03-10', '2026-03-09', '2026-03-08', '2026-03-07']);
  expect(lines()).toHaveLength(4 * HEADLINES);
  await scrollOn();
  expect(days()).toHaveLength(8);
  expect(asked().slice(2).sort()).toEqual(['/updates/1.json', '/updates/2.json']);
  expect(text('.news-end')).toEqual([]);
  await scrollOn();
  expect(days()).toHaveLength(10);
  expect(new Set(days()).size).toBe(10);
  expect(text('.news-end')).toEqual(['ครบทุกวันแล้ว เริ่มจดตั้งแต่ 1 มีนาคม 2569']);
  expect(host.querySelector('.news-message > button')).toBeNull();
  expect(request).toHaveBeenCalledTimes(4);
});

it('waits for a day before it goes on, also without anything that watches the scrolling', async () => {
  vi.stubGlobal('IntersectionObserver', undefined);
  feed = many;
  let arrive = (_: Response) => {};
  instead.set('/updates/3.json', () => new Promise((done) => (arrive = done)));
  await mount();
  const waiting = host.querySelectorAll('.news-day')[3]!;
  // what it brought is known before its entries are here
  expect(waiting.textContent).toContain('15 เรื่อง');
  expect(waiting.querySelectorAll('.news-blocks i')).toHaveLength(15);
  expect(waiting.querySelector('[aria-busy=true]')?.textContent).toContain('กำลังโหลด');
  expect(button('ดูวันก่อนหน้านี้')?.disabled).toBe(true);
  await act(() => arrive(file('/updates/3.json')));
  await settle();
  expect(waiting.querySelectorAll('summary')).toHaveLength(HEADLINES);
  await click('ดูวันก่อนหน้านี้');
  expect(days()).toHaveLength(8);
});

it('shows every entry in full on the second tab, which has an address of its own', async () => {
  feed = many;
  await mount();
  await click('ทุกเรื่อง');
  expect(location.hash).toBe('#all');
  // a step may end in the middle of a day
  expect(articles()).toHaveLength(20);
  expect(days()).toEqual(['2026-03-10', '2026-03-09']);
  for (let i = 0; i < 7; i++) await scrollOn();
  expect(articles()).toHaveLength(150);
  expect(articles().at(-1)).toContain('วิธีใช้ 2026-03-01 ที่ 14');
  expect(text('.news-end')).toHaveLength(1);
  expect(request).toHaveBeenCalledTimes(4);

  act(() => render(null, host));
  await mount();
  expect(button('ทุกเรื่อง')?.getAttribute('aria-selected')).toBe('true');
  expect(articles()).toHaveLength(20);
  act(() => {
    button('ทุกเรื่อง')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  });
  expect(document.activeElement).toBe(button('สรุปรายวัน'));
  expect(button('สรุปรายวัน')?.getAttribute('aria-selected')).toBe('true');
  expect(location.hash).toBe('');
  expect(articles()).toEqual([]);
});

it('offers the days of a file that failed again, and keeps the others', async () => {
  feed = many;
  // as with an answer of another release, which does not have the day yet
  for (const broken of [() => new Response('unavailable', { status: 503 }), () => Response.json(few)]) {
    instead.set('/updates/3.json', broken);
    await mount();
    expect(days()).toHaveLength(4);
    expect(lines()).toHaveLength(3 * HEADLINES);
    expect(host.querySelector('.news-day [role=alert]')?.textContent).toContain('โหลดวันนี้ไม่ได้');
    expect(button('ดูวันก่อนหน้านี้')?.disabled).toBe(true);
    instead.clear();
    await click('ลองอีกครั้ง');
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(lines()).toHaveLength(4 * HEADLINES);
    act(() => render(null, host));
  }
});

it('searches every day there is, once, and opens what it finds', async () => {
  feed = many;
  await mount();
  let arrive = (_: Response) => {};
  instead.set('/updates.json', () => new Promise((done) => (arrive = done)));
  await search('  วิธีใช้ 2026-03-01 ที่ 7 ');
  expect(status()).toBe('กำลังค้นหาทุกวัน…');
  expect(days()).toEqual([]);
  await act(() => arrive(file('/updates.json')));
  await settle();
  expect(status()).toBe('พบ 1 รายการ');
  expect(days()).toEqual(['2026-03-01']);
  expect(lines()).toEqual(['ข่าว 2026-03-01 ที่ 7']);
  expect(host.querySelector('details')?.open).toBe(true);
  expect(request).toHaveBeenLastCalledWith(
    '/updates.json',
    expect.objectContaining({ credentials: 'omit', cache: 'no-store', mode: 'same-origin', redirect: 'error' }),
  );
  // what somebody looks for stays on their device
  expect(location.href).not.toContain(encodeURIComponent('วิธีใช้'));
  expect(asked().join()).not.toContain('วิธีใช้');

  // all of what it finds in a day is there, not only the headlines
  await search('2026-03-02');
  expect(lines()).toHaveLength(15);
  expect(button('อ่านครบ')).toBeUndefined();
  await click('ล้างตัวกรอง');
  expect(days()).toHaveLength(4);
  await scrollOn();
  expect(asked()).toEqual(['/updates/latest.json', '/updates/3.json', '/updates.json']);
});

it('says so when it could not search the earlier days', async () => {
  feed = many;
  instead.set('/updates.json', () => Promise.reject(new TypeError('offline')));
  await mount();
  await search('ที่ 7');
  expect(status()).toBe('พบ 4 รายการ');
  expect(host.querySelector('[role=alert]')?.textContent).toContain('ค้นวันก่อนหน้านี้ไม่ได้');
  instead.clear();
  await click('ลองอีกครั้ง');
  expect(host.querySelector('[role=alert]')).toBeNull();
  expect(status()).toBe('พบ 10 รายการ');
});

it('counts and filters by kind before the older days are here', async () => {
  feed = many;
  await mount();
  await click('แก้ปัญหา');
  expect(status()).toBe('พบ 50 รายการ');
  expect(host.querySelector('.news-date')?.textContent).toContain('5 เรื่อง');
  expect(lines()).toHaveLength(4 * 3);
  chooseMonth('2026-03');
  expect(status()).toBe('พบ 50 รายการ');
  expect(asked()).toEqual(['/updates/latest.json', '/updates/3.json']);
});

it('combines category with title and body searches and resets even after no matches', async () => {
  await mount();
  await search('  ปฏิทิน  ');
  expect(lines()).toHaveLength(2);
  await click('ปรับปรุง');
  expect(lines()).toEqual(['ดูนัดง่ายขึ้น']);
  expect(days()).toEqual(['2026-01-31']);
  await click('แก้ปัญหา');
  expect(lines()).toEqual(['ปฏิทินบนมือถือ']);
  await click('ของใหม่');
  expect(lines()).toEqual([]);
  expect(status()).toContain('ไม่พบอัปเดต');
  await click('ล้างตัวกรอง');
  expect(host.querySelector('button[aria-pressed=true]')?.textContent).toBe('ทั้งหมด');
  expect(lines()).toHaveLength(4);
  expect(host.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('');
  // every day was here from the start, so there was nothing more to fetch
  expect(request).toHaveBeenCalledTimes(1);
});

it('keeps every month available across years, languages, filters and previews', async () => {
  feed = [
    ...few,
    { ...few[0]!, id: 'earlier-day', day: '2026-02-01' },
    { ...few[1]!, id: 'last-year', day: '2025-02-28' },
  ];
  await mount();
  expect(month().getAttribute('aria-label')).toBe('เดือนที่อัปเดต');
  expect([...month().options].map((opt) => opt.textContent)).toEqual([
    'ทุกเดือน',
    'ตัวอย่างก่อนเปิดใช้',
    'กุมภาพันธ์ 2569',
    'มกราคม 2569',
    'กุมภาพันธ์ 2568',
  ]);
  chooseMonth('2026-02');
  expect(days()).toEqual(['2026-02-02', '2026-02-01']);
  expect(lines()).toHaveLength(3);
  act(() => {
    language.value = 'en';
  });
  expect(month().getAttribute('aria-label')).toBe('Update month');
  expect(month().value).toBe('2026-02');
  expect([...month().options].map((opt) => opt.textContent)).toEqual([
    'All months',
    'In preview',
    'February 2026',
    'January 2026',
    'February 2025',
  ]);
  chooseMonth('preview');
  expect(lines()).toEqual(['Pin notes']);
  expect(status()).toBe('1 result');
  await click('New');
  await search('sidebar');
  expect(lines()).toEqual([]);
  chooseMonth('2025-02');
  expect(days()).toEqual(['2025-02-28']);
  await click('Clear filters');
  expect(month().value).toBe('');
  await click('Every update');
  expect(articles()).toHaveLength(6);
  expect(request).toHaveBeenCalledTimes(1);
});

it('shows the first published month even before a second month is available', async () => {
  feed = few.slice(1, 3);
  await mount();
  expect([...month().options].map((opt) => opt.value)).toEqual(['', '2026-02']);
  expect(month().value).toBe('');
  chooseMonth('2026-02');
  expect(lines()).toHaveLength(2);
});

it('changes language and searches case-insensitively without downloading the list again', async () => {
  await mount();
  act(() => {
    language.value = 'en';
  });
  expect(host.querySelector('h1')?.textContent).toContain('What’s new');
  expect(host.querySelector('time')?.textContent).toContain('2 February 2026');
  expect(host.querySelector('time')?.closest('.news-date')?.textContent).toContain('Monday · 2 updates');
  await search('SIDEBAR');
  expect(lines()).toEqual(['Share a room']);
  expect(request).toHaveBeenCalledTimes(1);
});

it('goes back to the top, where the heading has the focus', async () => {
  await mount();
  expect(button('ขึ้นบนสุด')).toBeUndefined();
  const tabs = host.querySelector('.news-tabs')!;
  await watched.get(tabs)!(false);
  const main = host.querySelector('main')!;
  const scroll = vi.spyOn(main, 'scrollTo').mockImplementation(() => {});
  await click('ขึ้นบนสุด');
  expect(scroll).toHaveBeenCalledWith({ top: 0 });
  expect(document.activeElement).toBe(host.querySelector('h1'));
  await watched.get(tabs)!(true);
  expect(button('ขึ้นบนสุด')).toBeUndefined();
});

it('reads the whole list where its page files are missing', async () => {
  // an address that is not there answers with the app itself
  instead.set('/updates/latest.json', () => new Response('<!doctype html><title>ตั้งวง</title>'));
  await mount();
  expect(asked()).toEqual(['/updates/latest.json', '/updates.json']);
  expect(days()).toEqual(['2026-02-02', '2026-01-31']);
  expect(lines()).toHaveLength(4);
});

it('gives up after ten seconds and offers retry, which replaces the error with the recovered feed', async () => {
  vi.useFakeTimers();
  request.mockImplementation(
    (_path, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      }),
  );
  await act(() => render(<Updates />, host));
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  await wait(9_900);
  expect(host.querySelector('[role=status]')?.textContent).toContain('กำลังโหลด');
  await wait(10_200);
  expect(asked()).toEqual(['/updates/latest.json', '/updates.json']);
  expect(host.querySelector('[role=alert]')?.textContent).toContain('โหลดรายการอัปเดตไม่ได้');
  expect(lines()).toEqual([]);
  vi.useRealTimers();
  request.mockImplementation(async (path) => file(String(path)));
  await click('ลองอีกครั้ง');
  expect(host.querySelector('[role=alert]')).toBeNull();
  expect(lines()).toHaveLength(4);
});

it('rejects malformed records and distinguishes an empty feed after retry', async () => {
  const wrong = () => Response.json([{ ...few[0], kind: 'unsupported' }]);
  instead.set('/updates/latest.json', wrong).set('/updates.json', wrong);
  await mount();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(lines()).toEqual([]);
  instead.clear();
  feed = [];
  await click('ลองอีกครั้ง');
  expect(host.querySelector('[role=alert]')).toBeNull();
  expect(host.textContent).toContain('ยังไม่มีรายการอัปเดต');
  expect(month()).toBeNull();
});

it('cancels an unfinished request when visitors leave and restores the previous page title', async () => {
  const title = document.title;
  request.mockImplementationOnce(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      }),
  );
  await mount();
  const signal = request.mock.calls[0]?.[1]?.signal;
  expect(signal?.aborted).toBe(false);
  expect(document.title).toContain('มีอะไรใหม่');
  await act(() => render(null, host));
  await settle();
  expect(signal?.aborted).toBe(true);
  expect(document.title).toBe(title);
  // nobody is there any more to read the whole list instead
  expect(request).toHaveBeenCalledTimes(1);
});

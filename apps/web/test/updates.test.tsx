import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { language } from '../src/lib/i18n';
import { Updates } from '../src/ui/Updates';

const notes = [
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
const host = document.createElement('div');
const request = vi.fn<typeof fetch>();

beforeEach(() => {
  document.body.append(host);
  language.value = 'th';
  vi.stubGlobal(
    'fetch',
    request.mockReset().mockImplementation(async () => Response.json(notes)),
  );
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  language.value = 'th';
  vi.unstubAllGlobals();
});

async function mount() {
  await act(() => render(<Updates />, host));
  await act(() => Promise.resolve());
}

const articles = () => [...host.querySelectorAll('article')].map((node) => node.textContent);
const days = () => [...host.querySelectorAll('time[datetime]')].map((node) => node.getAttribute('datetime'));
const month = () => host.querySelector<HTMLSelectElement>('.news-controls select')!;
function chooseMonth(value: string) {
  act(() => {
    month().value = value;
    month().dispatchEvent(new Event('change', { bubbles: true }));
  });
}
function search(value: string) {
  act(() => {
    const input = host.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function click(label: string) {
  const trigger = [...host.querySelectorAll('button')].find((button) =>
    (button.getAttribute('aria-label') ?? button.textContent).includes(label),
  );
  expect(trigger, label).toBeDefined();
  await act(() => trigger!.click());
  await act(() => Promise.resolve());
}

it('loads public notes without credentials and groups releases once per date, newest first', async () => {
  await mount();
  expect(request).toHaveBeenCalledWith(
    '/updates.json',
    expect.objectContaining({ credentials: 'omit', cache: 'no-store', mode: 'same-origin', redirect: 'error' }),
  );
  expect(host.querySelector('h1')?.textContent).toContain('มีอะไรใหม่');
  expect(days()).toEqual(['2026-02-02', '2026-01-31']);
  expect(host.querySelector('section h2')?.textContent).toContain('ตัวอย่างก่อนเปิดใช้');
  expect(host.querySelector('time')?.parentElement?.textContent).toContain('ล่าสุด');
  expect(articles()).toHaveLength(4);
  expect(articles()[0]).toContain('ปักหมุดโน้ต');
  expect(articles().at(-1)).toContain('ดูนัดง่ายขึ้น');
});

it('combines category with title and body searches and resets even after no matches', async () => {
  await mount();
  search('  ปฏิทิน  ');
  expect(articles()).toHaveLength(2);
  await click('ปรับปรุง');
  expect(articles()).toHaveLength(1);
  expect(articles()[0]).toContain('ดูนัดง่ายขึ้น');
  expect(days()).toEqual(['2026-01-31']);
  await click('แก้ปัญหา');
  expect(articles()[0]).toContain('ปฏิทินบนมือถือ');
  await click('ของใหม่');
  expect(articles()).toEqual([]);
  expect(host.querySelector('[role=status]')?.textContent).toContain('ไม่พบอัปเดต');
  await click('ล้างตัวกรอง');
  expect(host.querySelector('button[aria-pressed=true]')?.textContent).toBe('ทั้งหมด');
  expect(articles()).toHaveLength(4);
  expect(host.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('');
  expect(request).toHaveBeenCalledTimes(1);
});

it('keeps every month available across years, languages, filters and previews', async () => {
  request.mockResolvedValueOnce(
    Response.json([
      ...notes,
      { ...notes[0], id: 'earlier-day', day: '2026-02-01' },
      { ...notes[1], id: 'last-year', day: '2025-02-28' },
    ]),
  );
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
  expect(articles()).toHaveLength(3);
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
  expect(articles()).toHaveLength(1);
  expect(articles()[0]).toContain('Pin notes');
  expect(host.querySelector('[role=status]')?.textContent).toBe('1 result');
  await click('New');
  search('sidebar');
  expect(articles()).toEqual([]);
  chooseMonth('2025-02');
  expect(days()).toEqual(['2025-02-28']);
  await click('Clear filters');
  expect(month().value).toBe('');
  expect(articles()).toHaveLength(6);
  expect(request).toHaveBeenCalledTimes(1);
});

it('shows the first published month even before a second month is available', async () => {
  request.mockResolvedValueOnce(Response.json(notes.slice(1, 3)));
  await mount();
  expect([...month().options].map((opt) => opt.value)).toEqual(['', '2026-02']);
  expect(month().value).toBe('');
  chooseMonth('2026-02');
  expect(articles()).toHaveLength(2);
});

it('changes language and searches case-insensitively without downloading the list again', async () => {
  await mount();
  act(() => {
    language.value = 'en';
  });
  expect(host.querySelector('h1')?.textContent).toContain('What’s new');
  expect(host.querySelector('time')?.textContent).toContain('2 February 2026');
  search('SIDEBAR');
  expect(articles()).toHaveLength(1);
  expect(articles()[0]).toContain('Share a room');
  expect(request).toHaveBeenCalledTimes(1);
});

it('offers retry on a failed download and replaces the error with the recovered feed', async () => {
  request.mockResolvedValueOnce(new Response('unavailable', { status: 503 }));
  await mount();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(articles()).toEqual([]);
  await click('ลองอีกครั้ง');
  expect(host.querySelector('[role=alert]')).toBeNull();
  expect(articles()).toHaveLength(4);
  expect(request).toHaveBeenCalledTimes(2);
});

it('rejects malformed records and distinguishes an empty feed after retry', async () => {
  request
    .mockResolvedValueOnce(Response.json([{ ...notes[0], kind: 'unsupported' }]))
    .mockResolvedValueOnce(Response.json([]));
  await mount();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(articles()).toEqual([]);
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
  expect(signal?.aborted).toBe(true);
  expect(document.title).toBe(title);
});

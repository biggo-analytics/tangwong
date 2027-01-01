import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { language } from '../src/lib/i18n';
import { HELP, manualAt, openManual, type Part } from '../src/lib/manual';
import { guideNews } from '../src/lib/updates';
import { HelpButton, Modal } from '../src/ui/common';
import { Manual, plain } from '../src/ui/Manual';

const host = document.createElement('div');
const request = vi.fn<typeof fetch>();
const narrow = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const news = [
  { id: 'n1', day: today, kind: 'new', guide: 'talk-and-chat#chat', th: 'แชทใหม่', en: 'New chat' },
  { id: 'n2', day: '2026-01-01', kind: 'improved', guide: 'house#decorate', th: 'แต่งง่ายขึ้น', en: 'Easier' },
  { id: 'n3', day: null, kind: 'improved', guide: 'no#card', th: 'หาย', en: 'Gone' },
];
const closed = vi.fn();

const find = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const button = (name: string) =>
  [...host.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === name || b.querySelector('span:not(.ico)')?.textContent === name,
  )!;
const press = (el: Element) => act(() => void (el as HTMLElement).click());
const type = (value: string) =>
  act(() => {
    const input = find<HTMLInputElement>('input')!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const card = (id: string) => find(`#manual-${id.replace('#', '--')}`)!;
const show = async (at: string) => {
  await act(() => render(<Manual at={at} onClose={closed} />, host));
  await vi.waitFor(() => expect(find('nav, .manual-page')).toBeTruthy());
};

beforeEach(() => {
  document.body.append(host);
  language.value = 'th';
  narrow.matches = false;
  vi.stubGlobal('matchMedia', () => narrow);
  vi.stubGlobal(
    'fetch',
    request.mockReset().mockImplementation(async () => Response.json(news)),
  );
});
afterEach(() => {
  render(null, host);
  host.remove();
  manualAt.value = null;
  closed.mockReset();
  vi.unstubAllGlobals();
});

it('opens at the card a window asked for, with its labels and blocks', async () => {
  await show(HELP.chat);
  const chat = card(HELP.chat);
  expect(chat.dataset.here).toBe('true');
  expect(chat.querySelector('[aria-expanded="true"]')).toBeTruthy();
  expect(chat.textContent).toContain('เข้าจาก');
  expect(chat.textContent).toContain('ใครใช้ได้');
  await vi.waitFor(() => expect(chat.querySelector('.manual-tag')?.textContent).toBe('ใหม่'));
  // the button of the path has its icon
  expect(chat.querySelector('.manual-step .pxi')).toBeTruthy();
  await press(chat.querySelector('.manual-head')!);
  expect(card(HELP.chat).textContent).not.toContain('ใครใช้ได้');
  expect(card(HELP.chat).textContent).toContain('เข้าจาก');
});

it('lists the categories, searches all of them, and says when nothing matches', async () => {
  await show('');
  expect(find('.manual-page h3')?.textContent).toBe('เริ่มใช้ตั้งวง');
  await press(button('เล่นด้วยกัน'));
  expect(find('.manual-page h3')?.textContent).toBe('เล่นด้วยกัน');
  await type('แชร์จอ');
  expect(find('.manual-page output')?.textContent).toMatch(/พบ \d+ เรื่อง/);
  expect(find('.manual-page mark')?.textContent).toBe('แชร์จอ');
  await type('zzzqqq');
  expect(find('.manual-page output')?.textContent).toBe('ไม่พบเรื่องนี้');
  await press(button('ล้างคำค้น'));
  expect(find('.manual-page h3')?.textContent).toBe('เล่นด้วยกัน');
  await press(button('ปิดคู่มือ'));
  expect(closed).toHaveBeenCalled();
});

it('leads from what is new and from a link to the card', async () => {
  await show('');
  await press(button('มีอะไรใหม่'));
  await vi.waitFor(() => expect(find('.manual-news button')).toBeTruthy());
  expect(host.querySelectorAll('.manual-news button')).toHaveLength(2);
  await press(find('.manual-news button')!);
  expect(card(HELP.chat).dataset.here).toBe('true');
});

it('reads in English, and on a phone starts at the categories with the menu step in a path', async () => {
  language.value = 'en';
  narrow.matches = true;
  await show('');
  expect(find('.manual-page')).toBeNull();
  await press(button('Calendar of the house') ?? find('nav button:nth-child(7)')!);
  expect(find('.manual-page')).toBeTruthy();
  expect(find('nav')).toBeNull();
  expect(find('.manual-page dt')?.textContent).toBe('Open from');
  expect(find('.manual-page .manual-step')?.textContent).toBe('Menu');
  await press(button('Back to all categories'));
  expect(find('nav')).toBeTruthy();
});

it('opens from the "?" of a window', async () => {
  await act(() =>
    render(
      <>
        <HelpButton at={HELP.decorate} />
        <Modal open onClose={() => {}} title="x" help={HELP.games}>
          y
        </Modal>
      </>,
      host,
    ),
  );
  const [decorate, games] = host.querySelectorAll<HTMLElement>('[aria-label="คู่มือเรื่องนี้"]');
  await press(decorate!);
  expect(manualAt.value).toBe(HELP.decorate);
  await press(games!);
  expect(manualAt.value).toBe(HELP.games);
  openManual();
  expect(manualAt.value).toBe('');
});

it('falls back to the whole list of updates where the small one is not built', async () => {
  const note = { id: 'n', day: null, kind: 'new', th: ['ก', 'ข'], en: ['a', 'b'] };
  request.mockImplementation(async (path) =>
    String(path) === '/updates.json'
      ? Response.json([note, { ...note, id: 'g', guide: 'house#decorate' }])
      : new Response('<!doctype html>'),
  );
  expect(await guideNews(new AbortController().signal)).toEqual([
    { id: 'g', day: null, kind: 'new', guide: 'house#decorate', th: 'ก', en: 'a' },
  ]);
  const left = new AbortController();
  left.abort();
  await expect(guideNews(left.signal)).rejects.toThrow();
  expect(plain([['b', ['a']] as Part, 'b'])).toBe('ab');
});

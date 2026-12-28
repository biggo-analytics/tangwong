import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dndUntil } from '../src/lib/dnd';
import { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';
import { StatusPop } from '../src/ui/StatusPop';

const root = document.createElement('div');
let house: HouseSession;

beforeEach(() => {
  document.body.append(root);
  me.value = { uid: 'self', name: 'ฉัน', look: DEFAULT_LOOK };
  house = new HouseSession('abcdefghij', 'self');
  house.status.value = 'open';
  vi.spyOn(house, 'send').mockImplementation(() => {});
  dndUntil.value = 0;
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
});

const props = () => ({
  house,
  status: 'free' as const,
  onPick: vi.fn(),
  focus: false,
  onFocus: vi.fn(),
  label: '',
  draft: '',
  onDraft: vi.fn(),
  onLabel: vi.fn(),
  journal: true,
  onClose: vi.fn(),
  onLook: vi.fn(),
  onJournal: vi.fn(),
});
const button = (text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes(text))!;

it('shows one status row that opens the six statuses, ticks the current one and picks another', () => {
  const p = props();
  act(() => render(<StatusPop {...p} />, root));
  expect(root.querySelector('.sp-cur')?.textContent).toContain('ว่าง');
  expect(root.querySelector('.sp-menu')).toBeNull();
  act(() => root.querySelector<HTMLButtonElement>('.sp-cur')!.click());
  const opts = [...root.querySelectorAll<HTMLButtonElement>('.sp-opt')];
  expect(opts.map((o) => o.textContent)).toEqual(['ว่าง', 'กำลังทำงาน', 'โฟกัส อย่าเพิ่งกวน', 'พักกินข้าว', 'ติดประชุม', 'ไม่อยู่']);
  expect(opts[0]!.getAttribute('aria-pressed')).toBe('true');
  act(() => opts[4]!.click());
  expect(p.onPick).toHaveBeenCalledWith('meeting');
  expect(p.onClose).toHaveBeenCalled();
});

it('closes the status list on Escape and shows the focus switch only in a meeting', () => {
  const p = props();
  act(() => render(<StatusPop {...p} />, root));
  act(() => root.querySelector<HTMLButtonElement>('.sp-cur')!.click());
  act(() => {
    root.querySelector('.sp-menu')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(root.querySelector('.sp-menu')).toBeNull();
  expect(root.textContent).not.toContain('โฟกัสด้วย');
  act(() => render(<StatusPop {...p} status="meeting" />, root));
  const sw = button('โฟกัสด้วย');
  expect(sw.getAttribute('role')).toBe('switch');
  act(() => sw.click());
  expect(p.onFocus).toHaveBeenCalledWith(true);
});

it('sets and clears the label, and opens the look and the journal', () => {
  const p = props();
  act(() => render(<StatusPop {...p} draft="ทำรายงาน" label="ทำรายงาน" />, root));
  act(() => {
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  expect(p.onLabel).toHaveBeenCalledWith('ทำรายงาน');
  expect(p.onClose).toHaveBeenCalled();
  act(() => root.querySelector<HTMLButtonElement>('[aria-label="ลบป้าย"]')!.click());
  expect(p.onLabel).toHaveBeenLastCalledWith('');
  act(() => {
    const input = root.querySelector<HTMLInputElement>('input')!;
    input.value = 'พัก';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(p.onDraft).toHaveBeenCalledWith('พัก');
  act(() => button('แต่งตัวละคร').click());
  expect(p.onLook).toHaveBeenCalled();
  act(() => button('สมุดประจำบ้าน').click());
  expect(p.onJournal).toHaveBeenCalled();
  act(() => render(<StatusPop {...p} journal={false} />, root));
  expect(root.textContent).not.toContain('สมุดประจำบ้าน');
});

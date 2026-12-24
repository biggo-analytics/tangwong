import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import * as pictures from '../src/lib/shrink-image';
import { me, toasts } from '../src/lib/store';
import { Notes } from '../src/ui/Board';
import * as sketch from '../src/ui/SketchPad';

const host = document.createElement('div');
let house: HouseSession;
const note = (id: number, o: object = {}) => ({ id, uid: 'u1', name: 'ฉัน', text: `โน้ต ${id}`, color: 0, at: 1, ...o });
const set = (list: object[]) =>
  act(() => {
    house.notes.value = list as never;
  });
const ids = () => [...host.querySelectorAll('.bc')].map((c) => c.querySelector('.bc-text')?.textContent);
const chip = (name: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('.bc-filters button')].find((b) => b.textContent === name)!;
const sent = () => vi.mocked(house.send).mock.calls.map(([m]) => m);

beforeEach(() => {
  document.body.append(host);
  me.value = { uid: 'u1', name: 'ฉัน', look: { skin: 2, hair: 1, style: 'short', shirt: 7, pattern: 'none' } } as never;
  toasts.value = [];
  house = new HouseSession('home', 'u1');
  house.status.value = 'open';
  vi.spyOn(house, 'send').mockImplementation(() => {});
  act(() => render(<Notes house={house} />, host));
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
  vi.restoreAllMocks();
});

it('shows pinned notes first with a label, then the newest', () => {
  set([note(1), note(2, { pinned: true, uid: 'u2' }), note(3)]);
  expect(ids()).toEqual(['โน้ต 2', 'โน้ต 3', 'โน้ต 1']);
  expect(host.querySelectorAll('.bc-pin')).toHaveLength(1);
  expect(host.querySelector('.bc-pin')?.textContent).toContain('ปักหมุด');
});

it('filters by pin, pictures, links and writer', () => {
  set([
    note(1, { pinned: true }),
    note(2, { pics: ['fabcdefghijklmno'] }),
    note(3, { text: 'ดู https://example.com/a' }),
    note(4, { uid: 'u2' }),
  ]);
  for (const [name, want] of [
    ['ปักหมุด', ['โน้ต 1']],
    ['มีรูป', ['โน้ต 2']],
    ['ของฉัน', ['โน้ต 1', 'โน้ต 2']],
  ] as const) {
    act(() => chip(name).click());
    expect(ids().filter((t) => t?.startsWith('โน้ต'))).toEqual(want);
  }
  act(() => chip('มีลิงก์').click());
  expect(host.querySelectorAll('.bc')).toHaveLength(1);
  expect(host.querySelector('.bc-link b')?.textContent).toBe('example.com');
  act(() => chip('ทั้งหมด').click());
  expect(host.querySelectorAll('.bc')).toHaveLength(4);
});

it('draws "- " and "• " lines as a list and only https links as cards', () => {
  set([note(1, { text: 'ซื้อ\n- นม\n• ไข่\nhttp://plain.test https://example.com/x' })]);
  expect([...host.querySelectorAll('.bc-text li')].map((l) => l.textContent)).toEqual(['นม', 'ไข่']);
  expect(host.querySelectorAll('.bc-link')).toHaveLength(1);
  expect(host.querySelector('.bc-link')?.getAttribute('href')).toBe('https://example.com/x');
});

it('lets the writer or staff pin and delete, and nobody else', () => {
  set([note(1, { uid: 'u2' })]);
  expect(host.querySelector('.bc-acts')).toBeNull();
  vi.spyOn(house, 'can').mockReturnValue(true);
  act(() => render(<Notes house={house} />, host));
  set([note(1, { uid: 'u2' })]);
  act(() => host.querySelector<HTMLButtonElement>('.bc-acts button[aria-label="ปักหมุดโน้ต"]')!.click());
  expect(sent().at(-1)).toEqual({ t: 'note.pin', id: 1, on: true });
});

it('keeps at most three pictures in the composer', () => {
  const file = (n: string) => new File(['x'], n, { type: 'image/png' });
  const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
  const pick = (files: File[]) =>
    act(() => {
      Object.defineProperty(input, 'files', { value: files, configurable: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
  globalThis.URL.revokeObjectURL = vi.fn();
  pick([file('a.png'), file('b.png')]);
  expect(host.querySelectorAll('.bc-drafts li')).toHaveLength(2);
  pick([file('c.png'), file('d.png')]);
  expect(host.querySelectorAll('.bc-drafts li')).toHaveLength(3);
  expect(toasts.value.map((t) => t.text).join()).toContain('ไม่เกิน 3 รูป');
  act(() => host.querySelector<HTMLButtonElement>('.bc-drafts button')!.click());
  expect(host.querySelectorAll('.bc-drafts li')).toHaveLength(2);
});

it('removes partial uploads when a second picture fails and keeps the draft for retry', async () => {
  const file = new File(['x'], 'a.png', { type: 'image/png' });
  const other = new File(['x'], 'b.png', { type: 'image/png' });
  const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
  globalThis.URL.revokeObjectURL = vi.fn();
  vi.spyOn(pictures, 'shrinkImage').mockResolvedValue(file);
  const upload = vi
    .spyOn(api, 'upload')
    .mockResolvedValueOnce({
      name: 'a.png',
      id: 'fabcdefghijklmno',
      by: 'ฉัน',
      uid: 'u1',
      at: 1,
      size: 1,
      type: 'image/png',
    })
    .mockRejectedValueOnce(new Error('offline'));
  const remove = vi.spyOn(api, 'deleteFile').mockResolvedValue({});
  act(() => {
    const text = host.querySelector('textarea')!;
    text.value = 'ยังไม่เสร็จ';
    text.dispatchEvent(new Event('input', { bubbles: true }));
    Object.defineProperty(input, 'files', { value: [file, other], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await expect.poll(() => remove.mock.calls.length).toBe(1);
  });
  expect(upload).toHaveBeenCalledTimes(2);
  expect(remove).toHaveBeenCalledExactlyOnceWith('home', 'fabcdefghijklmno');
  expect(sent()).toHaveLength(0);
  expect(host.querySelectorAll('.bc-drafts li')).toHaveLength(2);
  expect(host.querySelector('textarea')!.value).toBe('ยังไม่เสร็จ');
});

it('keeps a sketch through caption edits and clears only the images in a confirmed note', async () => {
  const caption = host.querySelector('textarea')!;
  const type = (value: string) =>
    act(() => {
      caption.value = value;
      caption.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const drafts = () => [...host.querySelectorAll('.bc-drafts img')].map((img) => img.getAttribute('src'));
  globalThis.URL.createObjectURL = vi.fn().mockReturnValueOnce('blob:sent').mockReturnValueOnce('blob:next');
  globalThis.URL.revokeObjectURL = vi.fn();
  vi.spyOn(sketch, 'SketchPad').mockImplementation(({ onDone }) => (
    <button type="button" class="save-sketch" onClick={() => onDone(new Blob(['x'], { type: 'image/png' }))}>
      เสร็จ
    </button>
  ));
  const draw = () => {
    act(() =>
      [...host.querySelectorAll<HTMLButtonElement>('.bc-tools button')]
        .find((b) => b.textContent?.includes('สเก็ตช์'))!
        .click(),
    );
    act(() => host.querySelector<HTMLButtonElement>('.save-sketch')!.click());
  };
  const fid = 'fabcdefghijklmno';
  vi.spyOn(api, 'upload').mockResolvedValue({
    name: 'sketch.png',
    id: fid,
    by: 'ฉัน',
    uid: 'u1',
    at: 1,
    size: 1,
    type: 'image/png',
  });
  type('เดิม');
  draw();
  type('');
  expect(drafts()).toEqual(['blob:sent']);
  type('เปลี่ยนข้อความ');
  await act(async () => {
    host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await expect.poll(() => sent().length).toBe(1);
  });
  expect(sent()[0]).toMatchObject({ t: 'note.add', text: 'เปลี่ยนข้อความ', pics: [fid] });
  draw();
  set([note(1, { text: 'เปลี่ยนข้อความ', pics: ['fotherpicture123'] })]);
  expect(caption.value).toBe('เปลี่ยนข้อความ');
  expect(drafts()).toEqual(['blob:sent', 'blob:next']);
  set([note(2, { text: 'เปลี่ยนข้อความ', pics: [fid] })]);
  expect(caption.value).toBe('');
  expect(drafts()).toEqual(['blob:next']);
  expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:sent');
});

it('posts a note that is a picture alone, and still refuses an empty one', async () => {
  const file = new File(['x'], 'a.png', { type: 'image/png' });
  const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
  const form = () => host.querySelector('form')!;
  // nothing at all: refused with a toast, nothing sent
  await act(async () => {
    form().dispatchEvent(new Event('submit', { cancelable: true }));
  });
  expect(sent()).toHaveLength(0);
  expect(toasts.value.at(-1)?.text).toContain('แนบรูป');
  // a picture and no words
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
  globalThis.URL.revokeObjectURL = vi.fn();
  vi.spyOn(pictures, 'shrinkImage').mockResolvedValue(file);
  vi.spyOn(api, 'upload').mockResolvedValue({
    name: 'a.png',
    id: 'fabcdefghijklmno',
    by: 'ฉัน',
    uid: 'u1',
    at: 1,
    size: 1,
    type: 'image/png',
  });
  act(() => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(host.querySelector('textarea')!.getAttribute('placeholder')).toContain('ไม่ใส่ก็ได้ถ้ามีรูป');
  await act(async () => {
    form().dispatchEvent(new Event('submit', { cancelable: true }));
    await expect.poll(() => sent().length).toBe(1);
  });
  expect(sent()[0]).toMatchObject({ t: 'note.add', text: '', pics: ['fabcdefghijklmno'] });
});

it('shows a note with no words as a picture card without a text block', () => {
  set([note(1, { text: '', pics: ['fabcdefghijklmno'] }), note(2)]);
  const cards = [...host.querySelectorAll('.bc')];
  expect(cards[0]!.classList.contains('photo')).toBe(false);
  const photo = cards.find((c) => c.classList.contains('photo'))!;
  expect(photo.querySelector('.bc-text')).toBeNull();
  expect(photo.querySelectorAll('.bc-pics img')).toHaveLength(1);
});

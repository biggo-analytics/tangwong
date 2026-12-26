import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { me, toasts } from '../src/lib/store';
import { Notes } from '../src/ui/Board';

const host = document.createElement('div');
let house: HouseSession;
const box = () => host.querySelector('textarea') as HTMLTextAreaElement;
const type = (value: string) =>
  act(() => {
    box().value = value;
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = () =>
  act(() => void host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true })));
const count = () => host.querySelector('.ncount')?.textContent ?? null;
const sentNotes = () => vi.mocked(house.send).mock.calls.filter(([m]) => m.t === 'note.add');
const note = (id: number, text: string, uid = 'u1') => ({ id, uid, name: 'ฉัน', text, color: 0, at: 1 });

beforeEach(() => {
  document.body.append(host);
  me.value = { uid: 'u1', name: 'ฉัน' } as never;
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
});

it('shows the counter only near the limit and blocks an over-long note with a message, keeping the text', () => {
  type('สั้น');
  expect(count()).toBeNull();
  type('ก'.repeat(432));
  expect(count()).toBe('432/500');
  const long = 'ก'.repeat(520);
  type(long);
  expect(count()).toContain('520/500');
  submit();
  expect(sentNotes()).toHaveLength(0);
  expect(toasts.value.map((t) => t.text).join()).toContain('ไม่เกิน 500');
  expect(box().value).toBe(long);
});

it('sends a multi-line note, keeps the text until the note comes back, then clears it', () => {
  type('บรรทัดหนึ่ง\r\nบรรทัดสอง  ');
  submit();
  expect(sentNotes()[0]![0]).toMatchObject({ t: 'note.add', text: 'บรรทัดหนึ่ง\nบรรทัดสอง' });
  expect(box().value).toContain('บรรทัดสอง');
  // someone else's note does not clear it
  act(() => {
    house.notes.value = [note(1, 'บรรทัดหนึ่ง\nบรรทัดสอง', 'other')];
  });
  expect(box().value).toContain('บรรทัดสอง');
  act(() => {
    house.notes.value = [note(2, 'บรรทัดหนึ่ง\nบรรทัดสอง'), ...house.notes.value];
  });
  expect(box().value).toBe('');
});

it('keeps the text and says so when the connection is not open', () => {
  house.status.value = 'closed';
  type('โน้ตสำคัญ');
  submit();
  expect(sentNotes()).toHaveLength(0);
  expect(box().value).toBe('โน้ตสำคัญ');
  expect(toasts.value.map((t) => t.text).join()).toContain('ข้อความของคุณยังอยู่');
});

it('renders line breaks, links only https as anchors, and folds a long note behind อ่านต่อ', () => {
  const text = `ประชุม\nhttps://example.com/a?b=1 และ http://plain.test ${'ข'.repeat(200)}`;
  act(() => {
    house.notes.value = [note(1, text)];
  });
  const p = host.querySelector('.bc-text') as HTMLElement;
  expect(p.textContent).toContain('ประชุม\nhttps://example.com/a?b=1');
  const links = [...p.querySelectorAll('a')];
  expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.com/a?b=1']);
  expect(links[0]!.getAttribute('rel')).toBe('noopener noreferrer');
  expect(links[0]!.getAttribute('target')).toBe('_blank');
  expect(p.classList.contains('folded')).toBe(true);
  const more = host.querySelector('.nmore') as HTMLButtonElement;
  act(() => more.click());
  expect(p.classList.contains('folded')).toBe(false);
  expect(more.textContent).toBe('ย่อ');
  // a short note has no toggle
  act(() => {
    house.notes.value = [note(3, 'สั้น ๆ')];
  });
  expect(host.querySelector('.nmore')).toBeNull();
});

it('guards two submissions in the same turn and keeps any edits made while waiting for the echo', () => {
  act(() => {
    house.notes.value = [note(3, 'ข้อความ')];
  });
  type('ข้อความ');
  const form = host.querySelector('form')!;
  const button = form.querySelector('button[type=submit]') as HTMLButtonElement;
  act(() => {
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
  });
  expect(sentNotes()).toHaveLength(1);
  expect(button.disabled).toBe(true);
  type('ข้อความใหม่');
  act(() => {
    house.notes.value = [note(4, 'ข้อความ'), ...house.notes.value];
  });
  expect(box().value).toBe('ข้อความใหม่');
  expect(button.disabled).toBe(false);
  submit();
  expect(sentNotes()).toHaveLength(2);
});

it('allows a retry after a server error or disconnect and keeps the draft', () => {
  type('เก็บข้อความไว้');
  submit();
  act(() => {
    house.lastError.value = 'rate_limited';
  });
  submit();
  expect(sentNotes()).toHaveLength(2);
  act(() => {
    house.status.value = 'retrying';
  });
  act(() => {
    house.status.value = 'open';
  });
  expect(box().value).toBe('เก็บข้อความไว้');
  submit();
  expect(sentNotes()).toHaveLength(3);
});

it('keeps the draft after an echo timeout and never resends automatically', () => {
  vi.useFakeTimers();
  try {
    type('รอยืนยัน');
    submit();
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(sentNotes()).toHaveLength(1);
    expect(box().value).toBe('รอยืนยัน');
    expect(toasts.value.some((t) => t.text === 'ยังไม่ทราบว่าแปะสำเร็จไหม ดูรายการก่อนแปะซ้ำ')).toBe(true);
    submit();
    expect(sentNotes()).toHaveLength(2);
  } finally {
    vi.useRealTimers();
  }
});

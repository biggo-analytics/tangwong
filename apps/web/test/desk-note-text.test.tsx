import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { toasts } from '../src/lib/store';
import { DeskNotes } from '../src/ui/Desks';

const host = document.createElement('div');
let house: HouseSession;
const box = () => host.querySelector('textarea') as HTMLTextAreaElement;
const type = (value: string) =>
  act(() => {
    box().value = value;
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
const post = () => act(() => (host.querySelector('.dn-bar button') as HTMLButtonElement).click());
const sent = () => vi.mocked(house.send).mock.calls.filter(([m]) => m.t === 'desknote.add');
const note = (id: number, text: string, uid = 'me') => ({ id, chair: 4, uid, name: 'ฉัน', text, at: 1 });

beforeEach(() => {
  document.body.append(host);
  toasts.value = [];
  house = new HouseSession('home', 'me');
  house.status.value = 'open';
  vi.spyOn(house, 'send').mockImplementation(() => {});
  act(() => render(<DeskNotes house={house} chair={4} myUid="me" isOwner={false} />, host));
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
});

it('sends a multi-line note, keeps the text until the note comes back, then clears it', () => {
  type('ซื้อน้ำ\r\nส่งรายงาน  ');
  post();
  expect(sent()[0]![0]).toMatchObject({ t: 'desknote.add', chair: 4, text: 'ซื้อน้ำ\nส่งรายงาน' });
  expect(box().value).toContain('ส่งรายงาน');
  act(() => {
    house.deskNotes.value = [note(1, 'ซื้อน้ำ\nส่งรายงาน', 'other')];
  });
  expect(box().value).toContain('ส่งรายงาน');
  act(() => {
    house.deskNotes.value = [note(2, 'ซื้อน้ำ\nส่งรายงาน'), ...house.deskNotes.value];
  });
  expect(box().value).toBe('');
});

it('keeps the text and says so when the connection is not open', () => {
  house.status.value = 'closed';
  type('โน้ตสำคัญ');
  post();
  expect(sent()).toHaveLength(0);
  expect(box().value).toBe('โน้ตสำคัญ');
  expect(toasts.value.map((t) => t.text).join()).toContain('ข้อความของคุณยังอยู่');
});

it('shows line breaks and links only https as anchors', () => {
  act(() => {
    house.deskNotes.value = [note(1, 'ดูที่\nhttps://example.com/d และ http://plain.test')];
  });
  const t = host.querySelector('.dn-t') as HTMLElement;
  expect(t.textContent).toContain('ดูที่\nhttps://example.com/d');
  const links = [...t.querySelectorAll('a')];
  expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.com/d']);
  expect(links[0]!.getAttribute('rel')).toBe('noopener noreferrer');
});

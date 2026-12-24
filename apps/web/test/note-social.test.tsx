import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import * as pictures from '../src/lib/shrink-image';
import { me, toasts } from '../src/lib/store';
import { Notes } from '../src/ui/Board';

const host = document.createElement('div');
let house: HouseSession;
const note = (o: object = {}) => ({ id: 7, uid: 'u2', name: 'บอย', text: 'โน้ตบอย', color: 0, at: 1, ...o });
const set = (list: object[]) =>
  act(() => {
    house.notes.value = list as never;
  });
const sent = () => vi.mocked(house.send).mock.calls.map(([m]) => m);
const btn = (text: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes(text))!;
const handle = (m: object) => act(() => (house as unknown as { handle: (m: object) => void }).handle({ v: 1, ...m }));

beforeEach(() => {
  document.body.append(host);
  me.value = { uid: 'u1', name: 'ฉัน', look: { skin: 2, hair: 1, style: 'short', shirt: 7, pattern: 'none' } } as never;
  toasts.value = [];
  house = new HouseSession('home', 'u1');
  house.status.value = 'open';
  vi.spyOn(house, 'send').mockImplementation(() => {});
  act(() => render(<Notes house={house} members={[{ uid: 'u2', name: 'บอย' }] as never} />, host));
});
afterEach(() => {
  act(() => render(null, host));
  house.close();
  host.remove();
});

it('hearts and un-hearts a note, and lists who on tap', () => {
  set([note({ hearts: ['u2'], comments: 2 })]);
  expect(btn('1 คน')).toBeTruthy();
  act(() => host.querySelector<HTMLButtonElement>('.bs-heart')!.click());
  expect(sent()).toContainEqual({ t: 'note.heart', id: 7, on: true });
  set([note({ hearts: ['u2', 'u1'] })]);
  expect(host.querySelector('.bs-heart')?.getAttribute('aria-pressed')).toBe('true');
  act(() => btn('คุณและอีก 1 คน').click());
  expect([...host.querySelectorAll('.bs-who li')].map((l) => l.textContent)).toEqual(['บอย', 'คุณ']);
  act(() => host.querySelector<HTMLButtonElement>('.bs-heart')!.click());
  expect(sent()).toContainEqual({ t: 'note.heart', id: 7, on: false });
});

it('opens a thread, shows replies under their comment and a deleted one as such', () => {
  set([note({ comments: 2 })]);
  act(() => btn('ความคิดเห็น 2').click());
  expect(sent()).toContainEqual({ t: 'note.comments', id: 7 });
  act(() => {
    house.threads.value = {
      7: [
        { id: 1, note: 7, uid: '', name: '', text: '', at: 1, gone: true },
        { id: 2, note: 7, uid: 'u2', name: 'บอย', text: 'ตอบ', at: 2, replyTo: 1 },
        { id: 3, note: 7, uid: 'u1', name: 'ฉัน', text: 'ของฉัน', at: 3 },
      ],
    };
  });
  expect(host.querySelector('.bs-gone')?.textContent).toBe('ความคิดเห็นถูกลบ');
  expect(host.querySelectorAll('.bs-c.re')).toHaveLength(1);
  // I may delete mine, and anything under my own note's staff rules: here the note is not mine
  const del = [...host.querySelectorAll('.bs-acts button')].filter((b) => b.textContent === 'ลบ');
  expect(del).toHaveLength(1);
  act(() => (del[0] as HTMLButtonElement).click());
  expect(sent()).toContainEqual({ t: 'note.comment.del', id: 3 });
});

it('sends a comment and a reply with replyTo, trimmed', () => {
  set([note()]);
  act(() => btn('ความคิดเห็น 0').click());
  act(() => {
    house.threads.value = { 7: [{ id: 1, note: 7, uid: 'u2', name: 'บอย', text: 'แรก', at: 1 }] };
  });
  const area = () => host.querySelectorAll<HTMLTextAreaElement>('.bs-form textarea');
  const type = (el: HTMLTextAreaElement, v: string) =>
    act(() => {
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  type(area()[0]!, '  สวัสดี  ');
  act(() => host.querySelector<HTMLFormElement>('.bs-form')!.requestSubmit());
  expect(sent()).toContainEqual({ t: 'note.comment.add', id: 7, text: 'สวัสดี' });
  act(() => btn('ตอบกลับ').click());
  type(area()[0]!, 'ตอบนะ');
  act(() => host.querySelector<HTMLFormElement>('.bs-form')!.requestSubmit());
  expect(sent()).toContainEqual({ t: 'note.comment.add', id: 7, text: 'ตอบนะ', replyTo: 1 });
});

it('keeps a thread up to date and scrubs a purged member', () => {
  const c = (id: number, uid: string, o: object = {}) => ({
    id,
    note: 7,
    uid,
    name: uid,
    text: `c${id}`,
    at: id,
    ...o,
  });
  handle({ t: 'note.thread', id: 7, items: [c(1, 'u2'), c(2, 'u3', { replyTo: 1 }), c(3, 'u2')] });
  handle({ t: 'note.comment', c: c(4, 'u3') });
  handle({ t: 'note.comment', c: c(4, 'u3') });
  expect(house.threads.value[7]).toHaveLength(4);
  handle({ t: 'note.comment.del', note: 7, id: 3 });
  handle({ t: 'note.comment.del', note: 7, id: 1, gone: true });
  expect(house.threads.value[7]!.map((x) => x.id)).toEqual([1, 2, 4]);
  expect(house.threads.value[7]![0]).toMatchObject({ gone: true, text: '' });
  set([note({ hearts: ['u3', 'u9'] })]);
  handle({ t: 'purge', uid: 'u3' });
  expect(house.notes.value[0]!.hearts).toEqual(['u9']);
  // u3's reply has nothing under it, so it goes; the rest stays
  expect(house.threads.value[7]!.map((x) => x.id)).toEqual([1]);
  handle({ t: 'note.del', id: 7 });
  expect(house.threads.value[7]).toBeUndefined();
});

it('puts a comment or reply in the bell, tied to the person so it goes with their data', () => {
  handle({ t: 'note.notice', kind: 'comment', note: 7, name: 'บอย', uid: 'u3' });
  handle({ t: 'note.notice', kind: 'reply', note: 7, name: 'แพรว', uid: 'u4' });
  const [reply, comment] = house.notices.value;
  expect(reply).toMatchObject({ kind: 'reply', who: 'แพรว', uid: 'u4', text: 'แพรว ตอบความคิดเห็นของคุณบนบอร์ด' });
  expect(comment).toMatchObject({ kind: 'reply', who: 'บอย', uid: 'u3', target: { k: 'note', id: 7 } });
  handle({ t: 'purge', uid: 'u3' });
  expect(house.notices.value.map((n) => n.uid)).toEqual(['u4']);
});

it('opens the thread of the note named by a bell notice', async () => {
  set([note()]);
  await act(async () => {
    house.openNote.value = 7;
  });
  expect(sent()).toContainEqual({ t: 'note.comments', id: 7 });
  expect(house.openNote.value).toBeNull();
  expect(host.textContent).toContain('กำลังโหลด');
  expect(btn('ความคิดเห็น').getAttribute('aria-expanded')).toBe('true');
});

it('shows a comment picture as a thumbnail with no words, and sends a comment with a picture alone', async () => {
  set([note({ comments: 1 })]);
  act(() => btn('ความคิดเห็น 1').click());
  act(() => {
    house.threads.value = { 7: [{ id: 1, note: 7, uid: 'u2', name: 'บอย', text: '', at: 1, pic: 'fabcdefghijklmno' }] };
  });
  expect(host.querySelectorAll('.bs-c .bs-pic img')).toHaveLength(1);
  expect(host.querySelector('.bs-c .bs-text')).toBeNull();
  // send: only a picture, no words
  const file = new File(['x'], 'a.png', { type: 'image/png' });
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
  globalThis.URL.revokeObjectURL = vi.fn();
  vi.spyOn(pictures, 'shrinkImage').mockResolvedValue(file);
  vi.spyOn(api, 'upload').mockResolvedValue({
    name: 'a.jpg',
    id: 'fzyxwvutsrqponml',
    by: 'ฉัน',
    uid: 'u1',
    at: 1,
    size: 1,
    type: 'image/jpeg',
  });
  const submit = () => host.querySelector<HTMLButtonElement>('.bs-thread form [type=submit]')!;
  expect(submit().disabled).toBe(true);
  const input = host.querySelector<HTMLInputElement>('.bs-thread input[type=file]')!;
  act(() => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(host.querySelectorAll('.bs-thumb img')).toHaveLength(1);
  expect(submit().disabled).toBe(false);
  await act(async () => {
    host.querySelector('.bs-thread form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await expect.poll(() => sent().some((m) => (m as { t: string }).t === 'note.comment.add')).toBe(true);
  });
  expect(sent().at(-1)).toEqual({ t: 'note.comment.add', id: 7, text: '', pic: 'fzyxwvutsrqponml' });
  expect(host.querySelector('.bs-thumb')).toBeNull();
});

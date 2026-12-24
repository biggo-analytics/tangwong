import type { Note } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { noteBlocks, noteLinks, noteMatches, sortNotes, toggleBullets } from '../src/lib/note-view';

const n = (id: number, o: Partial<Note> = {}): Note => ({
  id,
  uid: 'u1',
  name: 'ก',
  text: 't',
  color: 0,
  at: id,
  ...o,
});

it('turns lines starting with "- " or "• " into lists and keeps the rest as text', () => {
  expect(noteBlocks('ซื้อของ\n- นม\n• ไข่\n-ไม่ใช่\nจบ')).toEqual([
    { kind: 'text', text: 'ซื้อของ' },
    { kind: 'list', items: ['นม', 'ไข่'] },
    { kind: 'text', text: '-ไม่ใช่\nจบ' },
  ]);
  expect(noteBlocks('แค่ข้อความ')).toEqual([{ kind: 'text', text: 'แค่ข้อความ' }]);
});

it('toggles bullets on the lines touched, and takes them off again', () => {
  const a = toggleBullets('หนึ่ง\nสอง\nสาม', 0, 8);
  expect(a.text).toBe('• หนึ่ง\n• สอง\nสาม');
  expect(toggleBullets(a.text, 0, 10).text).toBe('หนึ่ง\nสอง\nสาม');
  expect(toggleBullets('', 0, 0).text).toBe('• ');
  expect(toggleBullets('- นม', 0, 0).text).toBe('• นม');
});

it('finds https links only, with the host and a short path, and never fetches anything', () => {
  const l = noteLinks(
    'ดู http://a.example/x https://www.example.com/a/very/long/path/that/goes/on/and/on?q=1 และ https://user:pw@b.example/ และ https://example.com/ซ้ำ',
    5,
  );
  expect(l.map((x) => x.host)).toEqual(['example.com', 'example.com']);
  expect(l[0]!.path.length).toBeLessThanOrEqual(28);
  expect(l[0]!.path.endsWith('…')).toBe(true);
  expect(noteLinks('https://example.com/')[0]!.path).toBe('');
  expect(noteLinks('a https://x.example/1 https://x.example/2 https://x.example/3')).toHaveLength(2);
});

it('filters by pin, pictures, links and writer, and puts pinned first', () => {
  const list = [
    n(1, { pinned: true }),
    n(2, { pics: ['fabcdefghijklmno'] }),
    n(3, { text: 'ดู https://example.com' }),
    n(4, { uid: 'u2' }),
  ];
  expect(list.filter((x) => noteMatches(x, 'pinned', 'u1')).map((x) => x.id)).toEqual([1]);
  expect(list.filter((x) => noteMatches(x, 'pics', 'u1')).map((x) => x.id)).toEqual([2]);
  expect(list.filter((x) => noteMatches(x, 'links', 'u1')).map((x) => x.id)).toEqual([3]);
  expect(list.filter((x) => noteMatches(x, 'mine', 'u1')).map((x) => x.id)).toEqual([1, 2, 3]);
  expect(list.filter((x) => noteMatches(x, 'all', 'u1'))).toHaveLength(4);
  expect(sortNotes(list).map((x) => x.id)).toEqual([1, 4, 3, 2]);
});

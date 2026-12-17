import type { DeskNote } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { deskNoteMarks, NOTE_SQUARES, PIN_CHARS, pinText } from '../src/world/desk-notes';

const n = (id: number, chair: number, priv?: true, extra: Partial<DeskNote> = {}): DeskNote => ({
  id,
  chair,
  uid: 'u',
  name: 'x',
  text: 't',
  at: 1,
  ...(priv ? { priv } : {}),
  ...extra,
});

describe('deskNoteMarks', () => {
  it('counts every note of a desk but shows only the newest few squares, private ones marked', () => {
    const m = deskNoteMarks([n(1, 7), n(2, 7, true), n(3, 7), n(4, 7), n(5, 7), n(6, 9)]);
    expect(m.get(7)).toEqual({ squares: [false, false, false].slice(0, NOTE_SQUARES), count: 5 });
    expect(m.get(9)).toEqual({ squares: [false], count: 1 });
    expect(m.size).toBe(2);
  });
  it('has nothing for a desk without notes', () => {
    expect(deskNoteMarks([]).size).toBe(0);
  });
});

describe('a pinned note on the map', () => {
  it('shows the pinned public note text on its desk, cut at 40 characters with an ellipsis', () => {
    const long = 'ก'.repeat(PIN_CHARS + 5);
    const m = deskNoteMarks([
      n(1, 7, undefined, { text: 'ขอยืมที่ชาร์จ', pinned: true }),
      n(2, 7),
      n(3, 8, undefined, { text: long, pinned: true }),
    ]);
    expect(m.get(7)?.pin).toBe('ขอยืมที่ชาร์จ');
    expect(m.get(7)?.count).toBe(2);
    expect(m.get(8)?.pin).toBe(`${'ก'.repeat(PIN_CHARS)}…`);
  });
  it('keeps the small squares and badge for a desk without a pin, and never pins a private note', () => {
    const m = deskNoteMarks([n(1, 7), n(2, 7, true, { pinned: true })]);
    expect(m.get(7)).toEqual({ squares: [true, false], count: 2 });
    expect(pinText('  a\n b  ')).toBe('a b');
  });
});

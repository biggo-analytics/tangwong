import type { DeskNote } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { deskNoteMarks, NOTE_SQUARES } from '../src/world/desk-notes';

const n = (id: number, chair: number, priv?: true): DeskNote => ({
  id,
  chair,
  uid: 'u',
  name: 'x',
  text: 't',
  at: 1,
  ...(priv ? { priv } : {}),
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

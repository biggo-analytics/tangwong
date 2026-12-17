import type { DeskNote } from '@tangwong/protocol';

/** How many sticky squares show on a desk top; the badge counts them all. */
export const NOTE_SQUARES = 3;

/** What to draw for each desk that has notes: the squares (newest first, public yellow or private blue) and the count. */
export function deskNoteMarks(notes: readonly DeskNote[]): Map<number, { squares: boolean[]; count: number }> {
  const by = new Map<number, DeskNote[]>();
  for (const n of notes) {
    const l = by.get(n.chair);
    if (l) l.push(n);
    else by.set(n.chair, [n]);
  }
  const out = new Map<number, { squares: boolean[]; count: number }>();
  for (const [chair, l] of by) {
    l.sort((a, b) => b.id - a.id);
    out.set(chair, { squares: l.slice(0, NOTE_SQUARES).map((n) => !!n.priv), count: l.length });
  }
  return out;
}

import type { DeskNote } from '@tangwong/protocol';

/** How many sticky squares show on a desk top; the badge counts them all. */
export const NOTE_SQUARES = 3;
/** The longest text a pinned note shows on the map (longer ends in an ellipsis). */
export const PIN_CHARS = 40;

export interface NoteMark {
  squares: boolean[];
  count: number;
  /** The pinned public note's text as the map shows it (cut at PIN_CHARS), left out when nothing is pinned. */
  pin?: string;
}

/** The text a pinned note shows on the map: one line, at most PIN_CHARS characters, then an ellipsis. */
export function pinText(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  const a = Array.from(t);
  return a.length > PIN_CHARS ? `${a.slice(0, PIN_CHARS).join('')}…` : t;
}

/** What to draw for each desk that has notes: the squares (newest first, public yellow or private blue), the count and the pin. */
export function deskNoteMarks(notes: readonly DeskNote[]): Map<number, NoteMark> {
  const by = new Map<number, DeskNote[]>();
  for (const n of notes) {
    const l = by.get(n.chair);
    if (l) l.push(n);
    else by.set(n.chair, [n]);
  }
  const out = new Map<number, NoteMark>();
  for (const [chair, l] of by) {
    l.sort((a, b) => b.id - a.id);
    const pinned = l.find((n) => n.pinned && !n.priv);
    out.set(chair, {
      squares: l.slice(0, NOTE_SQUARES).map((n) => !!n.priv),
      count: l.length,
      ...(pinned ? { pin: pinText(pinned.text) } : {}),
    });
  }
  return out;
}

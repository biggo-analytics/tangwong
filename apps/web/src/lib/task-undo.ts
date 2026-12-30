/*
 * Taking back what I did to cards (Z on the board, and the button in a message), newest first, and doing it again
 * (Shift + Z). A step is the message that gives a card back what it had. It takes back what I did and nothing else: what a
 * rule of the board did because of it stays.
 */
import type { TkCard } from '@tangwong/protocol';

/** What a step was about: what happened to the whole card, or which part of it changed. */
export type UndoKind =
  'move' | 'archive' | 'mirror' | 'title' | 'desc' | 'done' | 'who' | 'lbs' | 'dates' | 'pts' | 'sprint' | 'cover';
export interface UndoStep {
  kind: UndoKind;
  title: string;
  /** Sends the message that takes it back, which is a step of its own. */
  back: () => void;
}
/** A card, with its description where that is known. */
type Known = TkCard & { desc?: string | undefined };

/** What a card has now, by the field of `tk.card.edit` that gives it back. The others cannot be taken back. */
const FIELDS: Record<string, [UndoKind, (c: Known) => unknown]> = {
  title: ['title', (c) => c.title],
  desc: ['desc', (c) => c.desc],
  done: ['done', (c) => c.done],
  who: ['who', (c) => c.who],
  lbs: ['lbs', (c) => c.lbs],
  start: ['dates', (c) => c.start],
  due: ['dates', (c) => c.due],
  dueTime: ['dates', (c) => c.dueTime ?? ''],
  rem: ['dates', (c) => c.rem ?? ''],
  rep: ['dates', (c) => c.rep ?? ''],
  pts: ['pts', (c) => c.pts ?? null],
  sprint: ['sprint', (c) => c.sprint ?? null],
  cover: ['cover', (c) => c.cover],
};

/** The change that takes this one back, or null when nothing changes or not all of what was there is known. */
export function undoing(c: Known, fields: Record<string, unknown>): { kind: UndoKind; was: typeof fields } | null {
  // without its day a card loses the hour too
  const keys = Object.keys('due' in fields ? { ...fields, dueTime: 0 } : fields);
  const was = Object.fromEntries(keys.map((k) => [k, FIELDS[k]?.[1](c)]));
  const kind = FIELDS[keys[0] ?? '']?.[0];
  if (!kind || Object.values(was).includes(undefined)) return null;
  const same = Object.keys(fields).every((k) => JSON.stringify(fields[k]) === JSON.stringify(was[k]));
  return same ? null : { kind, was };
}

const MAX = 50;

export class UndoStack {
  private steps: UndoStep[] = [];
  private again: UndoStep[] = [];
  /** What is being done now: taking a step back makes one to do again, and the other way round. */
  private now: 'do' | 'undo' | 'redo' = 'do';

  add(step: UndoStep): UndoStep {
    if (this.now === 'do') this.again = [];
    const to = this.now === 'undo' ? this.again : this.steps;
    to.push(step);
    if (to.length > MAX) to.shift();
    return step;
  }
  /** Take back the last thing I did, or this one. Returns it, or undefined when there is nothing left. */
  undo(step = this.steps.at(-1)): UndoStep | undefined {
    this.steps = this.steps.filter((s) => s !== step);
    return this.run('undo', step);
  }
  /** Do once more what was taken back last. */
  redo(): UndoStep | undefined {
    return this.run('redo', this.again.pop());
  }
  clear() {
    this.steps = [];
    this.again = [];
  }
  private run(as: 'undo' | 'redo', step: UndoStep | undefined) {
    this.now = as;
    step?.back();
    this.now = 'do';
    return step;
  }
}

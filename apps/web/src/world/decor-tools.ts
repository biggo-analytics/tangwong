// What the decorate tools share: deleting one or many pieces with an undo bar, and the answer of the house.
import { signal } from '@preact/signals';
import type { Decor } from '@tangwong/protocol';
import { DECOR_BY_ID } from '../art/decor';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';

/** How long the "เลิกทำ" bar stays on screen (the house keeps the pieces for longer: DECOR_UNDO_MS). */
export const DECOR_UNDO_BAR_MS = 15_000;

/** The bar after a delete: what it says and the pieces (as they were) that `decor.undo` should bring back. */
export interface DecorUndoBar {
  text: string;
  items: Decor[];
}
export const decorUndo = signal<DecorUndoBar | null>(null);
let timer = 0;

export const clearDecorUndo = () => {
  clearTimeout(timer);
  decorUndo.value = null;
};

const nameOf = (item: string) => DECOR_BY_ID.get(item)?.th ?? 'ของแต่ง';

/**
 * Delete these pieces (the caller has already left out what this person may not delete) and offer to take it back.
 * One piece goes by `decor.del`, several by `decor.delMany`; both are soft deletes on the house.
 */
export function deleteDecor(house: HouseSession, ids: number[]): void {
  const list = house.decor.value;
  const items = ids.flatMap((id) => list.find((d) => d.id === id) ?? []);
  if (!items.length) return;
  if (items.length === 1) house.send({ t: 'decor.del', id: items[0]!.id });
  else house.send({ t: 'decor.delMany', ids: items.map((d) => d.id) });
  // the bar names what was asked for; if the house turns some down, its answer corrects the bar
  decorUndo.value = {
    text: items.length === 1 ? `ลบ ${nameOf(items[0]!.item)} แล้ว` : `ลบ ${items.length} ชิ้นแล้ว`,
    items,
  };
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    decorUndo.value = null;
  }, DECOR_UNDO_BAR_MS);
}

/** "เลิกทำ": ask the house to bring back the last delete; `blocked` = pieces this screen sees no free spot for. */
export function undoDelete(house: HouseSession, blocked: number[] = []): void {
  house.send({ t: 'decor.undo', ...(blocked.length ? { skip: blocked } : {}) });
  clearDecorUndo();
}

/** The house's answer to delMany / undo: a short toast when something did not go through. */
export function decorResultToast(m: { op: 'delMany' | 'undo'; done: number[]; skipped: number[] }): void {
  if (m.op === 'undo') {
    if (m.skipped.length) toast(`กู้คืน ${m.done.length} ชิ้น · ${m.skipped.length} ชิ้นวางคืนไม่ได้ เพราะที่เดิมไม่ว่างหรือของเต็มแล้ว`);
    else if (m.done.length > 1) toast(`กู้คืน ${m.done.length} ชิ้นแล้ว`);
    return;
  }
  if (m.skipped.length) toast(`ลบไม่ได้ ${m.skipped.length} ชิ้น (ไม่มีสิทธิ์)`);
  const cur = decorUndo.value;
  if (cur) {
    const done = new Set(m.done);
    const items = cur.items.filter((d) => done.has(d.id));
    if (items.length !== cur.items.length)
      decorUndo.value = items.length ? { text: `ลบ ${items.length} ชิ้นแล้ว`, items } : null;
  }
}

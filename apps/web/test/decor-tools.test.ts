import { signal } from '@preact/signals';
import type { Decor } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DECOR_BY_ID } from '../src/art/decor';
import type { HouseSession, OutMsg } from '../src/lib/house';
import { toasts } from '../src/lib/store';
import {
  clearDecorUndo,
  DECOR_UNDO_BAR_MS,
  decorResultToast,
  decorUndo,
  deleteDecor,
  undoDelete,
} from '../src/world/decor-tools';

const piece = (id: number, item: string): Decor => ({ id, item, x: id * 20, y: 40, by: 'me', at: 1 });

function house(decor: Decor[]) {
  const sent: OutMsg[] = [];
  const h = { decor: signal(decor), send: (m: OutMsg) => sent.push(m) };
  return { h: h as unknown as HouseSession, sent };
}

const texts = () => toasts.value.map((t) => t.text);
const chess = DECOR_BY_ID.get('board-chess')!;

beforeEach(() => {
  vi.useFakeTimers();
  toasts.value = [];
  clearDecorUndo();
});
afterEach(() => vi.useRealTimers());

describe('deleting furniture with an undo bar', () => {
  it('deletes one piece by name and offers to bring it back for a while', () => {
    const { h, sent } = house([piece(1, 'board-chess'), piece(2, 'board-xo')]);
    deleteDecor(h, [1]);
    expect(sent).toEqual([{ t: 'decor.del', id: 1 }]);
    expect(decorUndo.value).toEqual({ text: `ลบ ${chess.th} แล้ว`, items: [piece(1, 'board-chess')] });
    vi.advanceTimersByTime(DECOR_UNDO_BAR_MS - 1);
    expect(decorUndo.value).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(decorUndo.value).toBeNull();
  });

  it('deletes several at once, leaving out ids it does not know, and names an unknown item plainly', () => {
    const { h, sent } = house([piece(1, 'board-chess'), piece(2, 'no-such-thing'), piece(3, 'board-xo')]);
    deleteDecor(h, [1, 3, 99]);
    expect(sent).toEqual([{ t: 'decor.delMany', ids: [1, 3] }]);
    expect(decorUndo.value?.text).toBe('ลบ 2 ชิ้นแล้ว');
    deleteDecor(h, [2]);
    expect(decorUndo.value?.text).toBe('ลบ ของแต่ง แล้ว');
  });

  it('does nothing for pieces that are gone already', () => {
    const { h, sent } = house([piece(1, 'board-chess')]);
    deleteDecor(h, [5, 6]);
    expect(sent).toEqual([]);
    expect(decorUndo.value).toBeNull();
  });

  it('a second delete starts the bar over', () => {
    const { h } = house([piece(1, 'board-chess'), piece(2, 'board-xo')]);
    deleteDecor(h, [1]);
    vi.advanceTimersByTime(DECOR_UNDO_BAR_MS - 1000);
    deleteDecor(h, [2]);
    vi.advanceTimersByTime(5000);
    expect(decorUndo.value?.items.map((d) => d.id)).toEqual([2]);
  });

  it('undo asks the house for the last delete, naming the pieces with no free spot, and closes the bar', () => {
    const { h, sent } = house([piece(1, 'board-chess')]);
    deleteDecor(h, [1]);
    undoDelete(h);
    undoDelete(h, [4, 5]);
    expect(sent.slice(1)).toEqual([{ t: 'decor.undo' }, { t: 'decor.undo', skip: [4, 5] }]);
    expect(decorUndo.value).toBeNull();
  });
});

describe("the house's answer to a delete or an undo", () => {
  it('says how many came back, and why some did not', () => {
    decorResultToast({ op: 'undo', done: [1], skipped: [] });
    expect(texts()).toEqual([]);
    decorResultToast({ op: 'undo', done: [1, 2, 3], skipped: [] });
    decorResultToast({ op: 'undo', done: [1], skipped: [2, 3] });
    expect(texts()).toEqual(['กู้คืน 3 ชิ้นแล้ว', 'กู้คืน 1 ชิ้น · 2 ชิ้นวางคืนไม่ได้ เพราะที่เดิมไม่ว่างหรือของเต็มแล้ว']);
  });

  it('corrects the bar to the pieces that were really deleted', () => {
    const { h } = house([piece(1, 'board-chess'), piece(2, 'board-xo'), piece(3, 'board-hos')]);
    deleteDecor(h, [1, 2, 3]);
    decorResultToast({ op: 'delMany', done: [1, 2, 3], skipped: [] });
    expect(decorUndo.value?.text).toBe('ลบ 3 ชิ้นแล้ว');
    expect(texts()).toEqual([]);
    decorResultToast({ op: 'delMany', done: [1, 3], skipped: [2] });
    expect(texts()).toEqual(['ลบไม่ได้ 1 ชิ้น (ไม่มีสิทธิ์)']);
    expect(decorUndo.value).toEqual({
      text: 'ลบ 2 ชิ้นแล้ว',
      items: [piece(1, 'board-chess'), piece(3, 'board-hos')],
    });
    // none went through: no bar at all
    decorResultToast({ op: 'delMany', done: [], skipped: [1, 3] });
    expect(decorUndo.value).toBeNull();
  });
});

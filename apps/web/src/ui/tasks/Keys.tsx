import { useEffect } from 'preact/hooks';
import type { UndoKind } from '../../lib/task-undo';
import { type Board, canEdit, type Filter, ME, mayEditCard, NO_FILTER, sprintNow, tk } from './data';
import { Sheet, say, ui } from './parts';
import { archive, openQuick, type QuickStep, toColumn } from './Quick';

/*
 * The keyboard on a board, with Trello's letters. The card is the one under the mouse, or else the focused one. Letters
 * go by their place on the keyboard (`code`), so they work while a Thai layout is on.
 */

const HELP: [string, string][] = [
  ['← → ↑ ↓', 'เลือกการ์ด'],
  ['Enter', 'เปิดการ์ด'],
  ['N', 'เพิ่มการ์ดในคอลัมน์นี้'],
  ['E', 'แก้ไขด่วน'],
  ['T', 'เปลี่ยนชื่อ'],
  ['L', 'ป้าย'],
  ['M', 'คนรับผิดชอบ'],
  ['D', 'วันที่'],
  ['P', 'แต้มงาน'],
  ['Space', 'ใส่หรือเอาตัวเองออกจากการ์ด'],
  ['X', 'ติ๊กเสร็จ'],
  ['S', 'ติดตามการ์ด'],
  [', และ .', 'ย้ายไปคอลัมน์ซ้าย / ขวา'],
  ['C', 'เก็บเข้าคลัง หรือเอาการ์ดเงาออก'],
  ['Z', 'เลิกทำสิ่งที่เพิ่งทำกับการ์ด'],
  ['Shift + Z', 'ทำสิ่งที่เลิกทำอีกครั้ง'],
  ['Q', 'ดูเฉพาะงานของฉัน'],
  ['F', 'เปิดตัวกรอง'],
  ['Shift + X', 'ล้างตัวกรอง'],
  ['/', 'ค้นทุกบอร์ด'],
  ['?', 'หน้านี้'],
];

export function KeysHelp() {
  return (
    <Sheet title="ปุ่มลัดแป้นพิมพ์" sub="ชี้เมาส์ที่การ์ด แล้วกดปุ่ม" icon="grid" onClose={() => (ui.dialog.value = null)}>
      <dl class="tk-keys">
        {HELP.map(([k, t]) => (
          <div key={k}>
            <dt>
              <kbd>{k}</kbd>
            </dt>
            <dd>{t}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}

const DID: Record<UndoKind, string> = {
  move: 'ย้ายการ์ด',
  archive: 'เก็บเข้าคลัง',
  mirror: 'เอาการ์ดเงาออก',
  title: 'เปลี่ยนชื่อ',
  desc: 'แก้รายละเอียด',
  done: 'ติ๊กเสร็จ',
  who: 'เปลี่ยนคนรับผิดชอบ',
  lbs: 'เปลี่ยนป้าย',
  dates: 'เปลี่ยนวันที่',
  pts: 'เปลี่ยนแต้ม',
  sprint: 'เปลี่ยน Sprint',
  cover: 'เปลี่ยนหน้าปก',
};
/** Take back the last thing I did to a card, or do it once more, and say what it was. */
function undo(again: boolean) {
  const step = again ? tk().undos.redo() : tk().undos.undo();
  if (step) say(`${again ? 'ทำอีกครั้งแล้ว' : 'เลิกทำแล้ว'}: ${DID[step.kind]} “${step.title}”`);
  else say(again ? 'ไม่มีอะไรให้ทำอีกครั้ง' : 'ไม่มีอะไรให้เลิกทำ');
}

const cardAt = (el: Element | null | undefined) => el?.closest<HTMLElement>('[data-card]')?.dataset.card;
const focusCard = (id: string | undefined) => {
  if (!id) return;
  const el = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"] .tk-open`);
  el?.focus();
  el?.closest('[data-card]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
};
/** The cards on screen, column by column, as they stand. */
const rows = () =>
  [...document.querySelectorAll<HTMLElement>('.tk-cols [data-col]')].map((c) =>
    [...c.querySelectorAll<HTMLElement>('[data-card]')].map((k) => k.dataset.card as string),
  );

export function useKeys(b: Board | undefined) {
  useEffect(() => {
    if (!b) return;
    const onKey = (e: KeyboardEvent) => {
      // Z also with Ctrl or Cmd, as everywhere else
      if (((e.ctrlKey || e.metaKey) && e.code !== 'KeyZ') || e.altKey || e.isComposing || e.defaultPrevented) return;
      if (ui.open.peek() || ui.dialog.peek() || ui.quick.peek() || ui.pick.peek() || ui.editing.peek()) return;
      const on = document.activeElement;
      if (on?.matches('input, textarea, select, [contenteditable]')) return;
      // another window of the house is on top of the board
      const top = [...document.querySelectorAll('[role="dialog"]')].at(-1);
      if (top && !top.querySelector('.tk')) return;
      const edit = canEdit(b);
      const id = cardAt(document.querySelector('.tk-kc:hover, .tk-line:hover')) ?? cardAt(on);
      const k = b.cards.find((x) => x.id === id);
      const f = ui.f.peek();
      const set = (p: Partial<Filter>) => (ui.f.value = { ...f, ...p });
      const n = k ? Number(k.id) : 0;
      const change = (p: Record<string, unknown>) => tk().editCard(n, p);
      // what a mirror says is changed in the window of the card it shows
      const inside = (run: () => unknown) => k && (k.mirror ? () => (ui.open.value = k.id) : run);
      const quick = (at: QuickStep) => edit && k && inside(() => openQuick(k.id, at));
      const steer = (dx: number, dy: number) => {
        const all = rows();
        const from = cardAt(on) ?? id;
        const col = all.findIndex((r) => from !== undefined && r.includes(from));
        if (col < 0) return focusCard(all.find((r) => r.length)?.[0]);
        const row = all[col]!.indexOf(from as string);
        if (dy) return focusCard(all[col]![row + dy]);
        for (let c = col + dx; all[c]; c += dx)
          if (all[c]!.length) return focusCard(all[c]![Math.min(row, all[c]!.length - 1)]);
      };
      const keys: Record<string, (() => unknown) | false | undefined> = {
        ArrowLeft: () => steer(-1, 0),
        ArrowRight: () => steer(1, 0),
        ArrowUp: () => steer(0, -1),
        ArrowDown: () => steer(0, 1),
        KeyQ: () => set({ who: f.who.length === 1 && f.who[0] === ME ? [] : [ME] }),
        KeyF: () => (ui.filterOpen.value = !ui.filterOpen.peek()),
        Slash: () => {
          if (e.shiftKey) ui.dialog.value = { kind: 'keys' };
          else document.querySelector<HTMLElement>('.tk-search input')?.focus();
        },
        KeyX: e.shiftKey
          ? () => (ui.f.value = { ...NO_FILTER, mode: f.mode })
          : k && mayEditCard(b, k) && (() => change({ done: !k.done })),
        KeyN:
          edit &&
          (() => {
            const col = k?.col ?? b.cols.find((c) => !c.collapsed)?.id;
            if (col) ui.adding.value = { col, top: false };
          }),
        KeyO: k && (() => (ui.open.value = k.id)),
        KeyE: edit && k && (() => openQuick(k.id)),
        KeyT: quick('title'),
        KeyL: quick('lbs'),
        KeyM: quick('who'),
        KeyD: quick('dates'),
        KeyP: quick('pts'),
        KeyC: edit && k && (() => archive(k)),
        KeyZ: edit && (() => undo(e.shiftKey)),
        KeyS: k && inside(() => tk().watchCard(n, !k.watch)),
        Space:
          edit &&
          k &&
          inside(() => change({ who: k.who.includes(ME) ? k.who.filter((w) => w !== ME) : [...k.who, ME] })),
        Comma: edit && k && (() => step(-1)),
        Period: edit && k && (() => step(1)),
      };
      const step = (by: 1 | -1) => {
        const to = k && b.cols[b.cols.findIndex((c) => c.id === k.col) + by];
        if (k && to) toColumn(b, k, to.id);
      };
      const run = keys[e.code];
      if (!run || (e.shiftKey && !['KeyX', 'KeyZ', 'Slash', 'Comma', 'Period'].includes(e.code))) return;
      // a button reached with the keyboard keeps its own Space; one that the mouse left behind does not
      if (e.code === 'Space' && on?.matches('button:focus-visible:not(.tk-open)')) return;
      e.preventDefault();
      e.stopPropagation();
      run();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [b, b && sprintNow(b)?.id]);
}

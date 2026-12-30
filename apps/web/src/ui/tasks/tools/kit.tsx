import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Icon, Modal } from '../../common';
import { type Board, COLORS, canAdmin, canEdit } from '../data';
import { type Dialog, ui } from '../parts';
import { Scene } from '../Scene';

/* What the windows of the boards' tools are made of. */

export const n = (id: string) => Number(id);
export const close = () => (ui.dialog.value = null);

/** What I may change of a board. Nobody changes a closed one, and the server checks all of it again. */
export const edits = (b: Board) => canEdit(b) && !b.closed;
export const manages = (b: Board) => canAdmin(b) && !b.closed;

/** Windows opened from the board's settings: they have an arrow back to them. */
const inside = new WeakSet<Dialog>();
/** Open a tool from another one. */
export function go(d: Dialog) {
  inside.add(d);
  ui.dialog.value = d;
}

const buttons = (row: Element) => [...row.querySelectorAll<HTMLButtonElement>('button:enabled')];
/**
 * A pressed button can go away with its menu, its question or its row. The focus stays near then: on the button of the
 * menu, or on the same button of the row that is at that place now, and else in the window; never on the page behind.
 */
function useKeepFocus() {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    let was: { el: Element; menu: Element | null; list: Element | null; row: number; at: number } | null = null;
    const note = (e: Event) => {
      const at = e.target as HTMLButtonElement;
      const row = at.closest('li');
      const list = row?.parentElement ?? null;
      const menu = at.closest('.tk-pmenu')?.parentElement ?? null;
      was = {
        el: at,
        menu,
        list,
        row: list ? [...list.children].indexOf(row!) : 0,
        // a menu and a question belong to the last button of their row
        at: row && !menu && !at.closest('[role="alertdialog"]') ? buttons(row).indexOf(at) : 99,
      };
    };
    // whoever leaves by themselves (a phone's keyboard that is put away) is not called back
    const left = () =>
      setTimeout(() => {
        if (was?.el.isConnected && !el.contains(document.activeElement)) was = null;
      });
    const gone = new MutationObserver(() => {
      if (!was || was.el.isConnected || document.activeElement !== document.body) return;
      const rows = was.list?.isConnected ? [...was.list.children].slice(0, was.row + 1).reverse() : [];
      const near = rows.map(buttons).find((x) => x.length);
      const next =
        (was.menu?.isConnected && was.menu.querySelector<HTMLElement>('button:enabled')) ||
        near?.[Math.min(was.at, near.length - 1)] ||
        el.closest<HTMLElement>('.modal');
      next?.focus({ preventScroll: true });
    });
    el.addEventListener('focusin', note);
    el.addEventListener('focusout', left);
    gone.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener('focusin', note);
      el.removeEventListener('focusout', left);
      gone.disconnect();
    };
  }, []);
  return box;
}

/** A tool's window: the house's own dialog, with the buttons at its foot always in reach. */
export function Tool(props: {
  title: string;
  sub?: string | undefined;
  icon: string;
  size?: 'sm' | 'md';
  /** One step back inside this tool (an editor to its list). */
  back?: (() => void) | undefined;
  children: ComponentChildren;
  /** Instead of the one button that closes. */
  foot?: ComponentChildren;
}) {
  const box = useKeepFocus();
  const d = ui.dialog.value;
  const back = props.back ?? (d && inside.has(d) ? () => (ui.dialog.value = { kind: 'settings' }) : undefined);
  return (
    <Modal
      open
      onClose={close}
      icon={props.icon}
      title={props.title}
      sub={props.sub}
      size={props.size ?? 'sm'}
      back={back}
    >
      <div class="tk-sheet tkt" ref={box}>
        {props.children}
      </div>
      <div class="modal-foot">
        {props.foot ?? (
          <button type="button" class="btn primary" onClick={close}>
            เสร็จ
          </button>
        )}
      </div>
    </Modal>
  );
}

/** A part of a window under a small heading. */
export const Part = (p: { title: string; more?: ComponentChildren; children: ComponentChildren }) => (
  <section class="tkt-part">
    <h3>
      {p.title}
      {p.more}
    </h3>
    {p.children}
  </section>
);

/** A field with its name above it. */
export const Named = (p: { label: string; children: ComponentChildren }) => (
  // biome-ignore lint/a11y/noLabelWithoutControl: the input is in the children
  <label class="tk-field">
    {p.label}
    {p.children}
  </label>
);

/** The first thing to type in a window has the focus, except on a phone: its keyboard would cover the list. */
export const first = () => (matchMedia('(pointer: coarse)').matches ? {} : { 'data-initial-focus': true });

/** A box to find something in the list below it. */
export const Find = (p: { label: string; value: string; onInput: (v: string) => void }) => (
  <label class="tk-search tkt-find">
    <Icon name="search" />
    <input
      {...first()}
      type="search"
      placeholder={p.label}
      aria-label={p.label}
      value={p.value}
      onInput={(e) => p.onInput(e.currentTarget.value)}
    />
  </label>
);

/** Switches under each other (`SwitchRow`). */
export const Switches = (p: { label: string; children: ComponentChildren }) => (
  <fieldset class="tkt-switches" aria-label={p.label}>
    {p.children}
  </fieldset>
);

/** As a `ref`: what has just appeared is in sight as a whole, and its first control has the focus. */
export const appear = (el: HTMLElement | null) => {
  el?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: 'nearest' });
};

/** The question before something that cannot be taken back; it has the focus, on the way out. */
export const Ask = (p: { text: ComponentChildren; yes: string; onYes: () => void; onNo: () => void }) => (
  <div class="tk-confirm tkt-ask" role="alertdialog" aria-label={p.yes} ref={appear}>
    <span>{p.text}</span>
    <button type="button" class="btn sm" onClick={p.onNo}>
      ยกเลิก
    </button>
    <button type="button" class="btn sm danger" onClick={p.onYes}>
      {p.yes}
    </button>
  </div>
);
/** An icon that is a button. */
export const IconButton = (p: {
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) => (
  <button
    type="button"
    class={`tk-ib tkt-ib${p.danger ? ' danger' : ''}`}
    aria-label={p.label}
    title={p.label}
    disabled={p.disabled}
    onClick={p.onClick}
  >
    <Icon name={p.icon} />
  </button>
);

export type Option = { v: string; t: string; group?: string };
/** One of several: the system's own list, which is never cut off by a window that scrolls. */
export function Pick(p: {
  label: string;
  value: string;
  options: Option[];
  onPick: (v: string) => void;
  disabled?: boolean;
  /** Shown while nothing is picked. */
  none?: string;
}) {
  const groups = [...new Set(p.options.map((o) => o.group ?? ''))];
  const row = (o: Option) => (
    <option key={o.v} value={o.v}>
      {o.t}
    </option>
  );
  return (
    <select
      class="tk-in tkt-pick"
      aria-label={p.label}
      value={p.value}
      disabled={p.disabled}
      onChange={(e) => p.onPick(e.currentTarget.value)}
    >
      {p.none !== undefined && !p.options.some((o) => o.v === p.value) && (
        <option value={p.value} disabled>
          {p.none}
        </option>
      )}
      {groups.map((g) => {
        const rows = p.options.filter((o) => (o.group ?? '') === g).map(row);
        return g ? (
          <optgroup key={g} label={g}>
            {rows}
          </optgroup>
        ) : (
          rows
        );
      })}
    </select>
  );
}

const HUE_NAMES = ['ฟ้า', 'ม่วง', 'แดง', 'เหลืองทอง', 'เขียว', 'ส้มอิฐ', 'เทา', 'ชมพู', 'เขียวน้ำทะเล'];
/**
 * Backgrounds of a board and a project: calm colours that carry white text, some that change across, and the view that
 * a board gets with each (art/board-view.ts).
 */
export const GROUNDS = [
  ['#2f6f5e', 'เขียวใบไม้', 'นาขั้นบันได'],
  ['#3f6fb5', 'น้ำเงิน', 'ทะเลกับเกาะ'],
  ['#a5483c', 'แดงดินเผา', 'วัดยามเย็น'],
  ['#7a5aa8', 'ม่วง', 'คืนลอยโคม'],
  ['#b0762a', 'ทอง', 'ทุ่งตาล'],
  ['#3b7f8c', 'เขียวน้ำทะเล', 'ทะเลสาบ'],
  ['#5d6470', 'เทา', 'ในเมือง'],
  ['linear-gradient(135deg,#e9a23b,#e0745a)', 'เหลืองไปส้ม', 'ทุ่งตาลตอนเย็น'],
  ['linear-gradient(135deg,#3a8fd8,#9a62d6)', 'ฟ้าไปม่วง', 'ทะเลตอนค่ำ'],
  ['linear-gradient(135deg,#2c9d6a,#14a3a3)', 'เขียวไปน้ำทะเล', 'นาหน้าฝน'],
  ['linear-gradient(135deg,#d6458f,#9a62d6)', 'ชมพูไปม่วง', 'ดงดอกไม้'],
  ['linear-gradient(135deg,#5b6472,#3a8fd8)', 'เทาไปฟ้า', 'เมืองตอนเช้า'],
] as const;

/** Colours to pick one of. With the number of a board: the view it would have in each. */
export const Hues = (p: {
  label: string;
  value: string;
  grounds?: boolean;
  view?: string;
  onPick: (color: string) => void;
}) => (
  <fieldset class={`tk-swatches tkt-hues${p.view ? ' views' : ''}`} aria-label={p.label}>
    {(p.grounds || p.view ? GROUNDS : COLORS.map((c, i) => [c, HUE_NAMES[i] ?? c, ''] as const)).map(
      ([c, hue, place]) => (
        <button
          key={c}
          type="button"
          class={`tk-sw${p.value === c ? ' on' : ''}`}
          style={{ background: c }}
          aria-label={p.view ? `${place} ${hue}` : hue}
          title={p.view ? place : hue}
          aria-pressed={p.value === c}
          onClick={() => p.onPick(c)}
        >
          {p.view && <Scene color={c} seed={p.view} px={1.5} />}
          {p.value === c && <Icon name="check" />}
        </button>
      ),
    )}
  </fieldset>
);

/** Some choices side by side, one of them on. */
export function Seg<T extends string>(p: {
  label: string;
  value: T;
  options: readonly (readonly [T, ComponentChildren])[];
  onPick: (v: T) => void;
}) {
  return (
    <fieldset class="tk-seg tkt-seg" aria-label={p.label}>
      {p.options.map(([v, t]) => (
        <button key={v} type="button" aria-pressed={p.value === v} onClick={() => p.onPick(v)}>
          {t}
        </button>
      ))}
    </fieldset>
  );
}

/** Nothing here yet, and what could be. */
export const Empty = (p: { icon: string; children: ComponentChildren }) => (
  <div class="tkt-empty">
    <Icon name={p.icon} />
    <p>{p.children}</p>
  </div>
);

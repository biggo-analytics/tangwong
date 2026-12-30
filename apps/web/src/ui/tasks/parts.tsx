import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { UndoStep } from '../../lib/task-undo';
import { Icon, Modal } from '../common';
import { type Board, type Filter, isHelper, labelStyle, NO_FILTER, nameOf, tk, whoColor } from './data';
import type { QuickStep } from './Quick';

/** The window over the boards. */
export type Dialog =
  /** A new board, in a project when one is given; the keyboard help. */
  | { kind: 'new'; project?: number }
  | { kind: 'keys' }
  /** In TaskTools.tsx: about the board on screen… */
  | { kind: 'settings' | 'members' | 'archive' | 'fields' | 'labels' | 'rules' | 'activity' }
  /** …import and export (on the list of boards: import), and a project to make or change. */
  | { kind: 'io' }
  | { kind: 'project'; id?: number }
  /** In TaskViews.tsx: plan or finish a sprint. */
  | { kind: 'sprint'; id: number; step: 'plan' | 'end' };

/** Keep a board open beside the one on screen, for as long as something on the screen needs it. */
export function useAside(id: string | undefined) {
  const t = tk();
  useEffect(() => {
    if (!id) return;
    t.openBoard(Number(id));
    // a moment later: it may be the board that comes on screen next, and is not loaded twice then
    return () => void setTimeout(() => t.leaveBoard(Number(id)));
  }, [t, id]);
}

/** What the screens share: where I am, what is open and the filter. */
export const ui = {
  board: signal<string | null>(null),
  open: signal<string | null>(null),
  gq: signal(''),
  filterOpen: signal(false),
  f: signal<Filter>({ ...NO_FILTER }),
  /** The filter of the global search, and the board it is limited to ('' = every board). */
  sf: signal<Filter>({ ...NO_FILTER }),
  sboard: signal(''),
  sfOpen: signal(false),
  /** The panel of checklist items given to me, on the list of boards. */
  myItems: signal(false),
  dialog: signal<Dialog | null>(null),
  editing: signal<string | null>(null),
  toast: signal<Toast | null>(null),
  /** The quick menu of a card on the board, and where it opens. */
  quick: signal<{ id: string; step: QuickStep; x: number; y: number; from?: 'menu' } | null>(null),
  /** The column whose add-card box is open, and whether the card goes on top. */
  adding: signal<{ col: string; top: boolean } | null>(null),
  /** The inline picker open inside the card detail. */
  pick: signal<string | null>(null),
  /** The custom field row being edited inline. */
  field: signal<string | null>(null),
};
/** A message at the bottom of the screen, with one thing to do about it. */
export interface Toast {
  text: string;
  act?: { label: string; run: () => void };
}
export const say = (text: string, act?: Toast['act']) => {
  ui.toast.value = text ? { text, ...(act ? { act } : {}) } : null;
};
/** The button of a message that takes back what the message says. */
export const wayBack = (step: UndoStep | undefined, first?: () => void): Toast['act'] =>
  step && {
    label: 'เลิกทำ',
    run: () => {
      first?.();
      tk().undos.undo(step);
    },
  };

/** A person's round avatar, from the uid (the name comes from the house roster). */
export function Av({ name, size }: { name: string; size?: 'sm' }) {
  const n = nameOf(name);
  // something the house did by itself
  if (isHelper(name))
    return (
      <span class={`tk-av bot${size ? ` ${size}` : ''}`} title={n}>
        <Icon name="sparkle" />
      </span>
    );
  return (
    <span class={`tk-av${size ? ` ${size}` : ''}`} style={{ background: whoColor(name) }} title={n}>
      {n.slice(0, 1)}
    </span>
  );
}
/** A few people side by side; with `max`, the rest are a number. */
export const Avs = ({ names, max = 99 }: { names: string[]; max?: number }) => {
  const rest = names.length - max;
  return (
    <span class="tk-avs">
      {names.slice(0, rest > 0 ? max - 1 : max).map((n) => (
        <Av key={n} name={n} size="sm" />
      ))}
      {rest > 0 && (
        <span
          class="tk-av sm more"
          title={names
            .slice(max - 1)
            .map(nameOf)
            .join(', ')}
        >
          +{rest + 1}
        </span>
      )}
    </span>
  );
};

export const Lb = ({ name, color }: { name: string; color: string }) => (
  <span class="tk-lb" style={labelStyle(color)}>
    {name || '\u00a0'}
  </span>
);

/** Text that turns into an input on a click: Enter or leaving saves, Esc cancels. */
/**
 * Text that is saved when the person leaves the box, presses Enter in a one-line one, or the box goes away. Not with
 * `onChange`: preact/compat turns it into one event per key, and every save redraws the board.
 */
export function SavedText(props: {
  value: string;
  onSave: (v: string) => void;
  label: string;
  multi?: boolean;
  type?: 'text' | 'number' | 'date';
  placeholder?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const sent = useRef<string | null>(null);
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const save = useRef(() => {});
  save.current = () => {
    if (draft === null || draft === props.value || draft === sent.current) return;
    sent.current = draft;
    props.onSave(draft);
  };
  useEffect(() => () => save.current(), []);
  // what the server says replaces the text, unless the person is in the box
  useEffect(() => {
    sent.current = null;
    if (document.activeElement !== box.current) setDraft(null);
  }, [props.value]);
  const shared = {
    ref: box,
    class: 'tk-in',
    'aria-label': props.label,
    placeholder: props.placeholder,
    disabled: props.disabled,
    value: draft ?? props.value,
    onInput: (e: { currentTarget: { value: string } }) => setDraft(e.currentTarget.value),
    onBlur: () => save.current(),
  };
  return props.multi ? (
    <textarea rows={3} {...shared} />
  ) : (
    <input type={(props.type ?? 'text') as 'text'} onKeyDown={(e) => e.key === 'Enter' && save.current()} {...shared} />
  );
}

export function Inline(props: {
  id: string;
  value: string;
  onSave: (v: string) => void;
  class?: string;
  tag?: 'h3' | 'b' | 'span' | 'h4';
}) {
  const on = ui.editing.value === props.id;
  const ref = useRef<HTMLInputElement>(null);
  // it replaces the text that was just pressed
  useLayoutEffect(() => {
    if (!on) return;
    ref.current?.focus();
    ref.current?.select();
  }, [on]);
  if (on) {
    const done = (save: boolean) => {
      const v = ref.current?.value.trim();
      if (save && v) props.onSave(v);
      ui.editing.value = null;
    };
    return (
      <input
        ref={ref}
        class={`tk-inl ${props.class ?? ''}`}
        value={props.value}
        aria-label="เปลี่ยนชื่อ"
        onKeyDown={(e) => {
          if (e.key === 'Enter') done(true);
          if (e.key !== 'Escape') return;
          e.preventDefault(); // it leaves the box, and not the window around it
          done(false);
        }}
        onBlur={() => done(true)}
      />
    );
  }
  const T = props.tag ?? 'span';
  return (
    <T class={`tk-edit ${props.class ?? ''}`}>
      <button type="button" title="กดเพื่อเปลี่ยนชื่อ" onClick={() => (ui.editing.value = props.id)}>
        {props.value}
      </button>
    </T>
  );
}

/** A box of the boards (settings, people, archive, …): the house's own dialog, over the board. */
export function Sheet(props: {
  title: string;
  /** The board or the column it is about, under the title. */
  sub?: string;
  icon: string;
  size?: 'sm' | 'md' | '';
  onClose: () => void;
  children: ComponentChildren;
  foot?: ComponentChildren;
}) {
  return (
    <Modal open onClose={props.onClose} icon={props.icon} title={props.title} sub={props.sub} size={props.size ?? 'sm'}>
      <div class="tk-sheet">{props.children}</div>
      {props.foot && <div class="modal-foot">{props.foot}</div>}
    </Modal>
  );
}

/** Keeps an open popover in the pane it is in (a card's column, or the window): moved sideways, or over its button. */
function useInside(open: boolean) {
  const pop = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = pop.current;
    // on a phone it is a sheet at the bottom of the screen, which has its place already
    if (!open || !el || matchMedia('(max-width: 720px)').matches) return;
    const pane = el.closest('.tk-card-l, .tk-card-r, .tk-table-w')?.getBoundingClientRect();
    const left = Math.max(pane?.left ?? 0, 0) + 8;
    const right = Math.min(pane?.right ?? innerWidth, innerWidth) - 8;
    const box = el.getBoundingClientRect();
    const move = box.right > right ? Math.max(right - box.right, left - box.left) : Math.max(left - box.left, 0);
    if (move) el.style.translate = `${Math.round(move)}px`;
    const above = (el.parentElement as HTMLElement).getBoundingClientRect().top - Math.max(pane?.top ?? 0, 0);
    if (box.bottom > Math.min(pane?.bottom ?? innerHeight, innerHeight) - 8 && above > box.height + 12) {
      el.style.top = 'auto';
      el.style.bottom = 'calc(100% + 4px)';
    }
  }, [open]);
  return pop;
}

/** A searchable list of rows with a tick; `on` rows are ticked. */
export function PickList<T>(props: {
  items: T[];
  label: (x: T) => string;
  on: (x: T) => boolean;
  lead?: (x: T) => ComponentChildren;
  tail?: (x: T) => ComponentChildren;
  onPick: (x: T) => void;
  placeholder: string;
}) {
  const [q, setQ] = useState('');
  return (
    <>
      <input
        class="tk-in"
        placeholder={props.placeholder}
        value={q}
        onInput={(e) => setQ(e.currentTarget.value)}
        aria-label={props.placeholder}
      />
      <div class="tk-plist">
        {props.items
          .filter((x) => props.label(x).includes(q))
          .map((x) => (
            <div key={props.label(x)} class={`tk-pitem${props.on(x) ? ' on' : ''}`}>
              <button type="button" class="tk-pmain" aria-pressed={props.on(x)} onClick={() => props.onPick(x)}>
                {props.lead?.(x)}
                <span class="tk-t2">{props.label(x)}</span>
                {props.on(x) && <Icon name="check" />}
              </button>
              {props.tail?.(x)}
            </div>
          ))}
      </div>
    </>
  );
}

/** A small menu that opens under its button, closes on an outside press (used in table cells). */
export function Drop(props: { label: ComponentChildren; title: string; children: ComponentChildren; class?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [open]);
  const pop = useInside(open);
  return (
    <div class={`tk-drop ${props.class ?? ''}`} ref={box}>
      <button type="button" class="tk-cell" aria-expanded={open} title={props.title} onClick={() => setOpen(!open)}>
        {props.label}
      </button>
      {open && (
        <div class="tk-menu" ref={pop}>
          {props.children}
        </div>
      )}
    </div>
  );
}

export const Check = (p: {
  label: ComponentChildren;
  on: boolean;
  set: (v: boolean) => void;
  type?: 'radio' | 'checkbox';
  name?: string;
}) => (
  <label class="tk-fopt">
    <input type={p.type ?? 'checkbox'} name={p.name} checked={p.on} onChange={(e) => p.set(e.currentTarget.checked)} />
    {p.label}
  </label>
);

/**
 * A button with a popover menu under it: an outside press or Esc closes it. `keep` lets a menu stay open while rows
 * are ticked; `keepFocus` leaves the focus where it was (the buttons of a text box's toolbar).
 */
export function Menu(props: {
  label: ComponentChildren;
  title: string;
  class?: string;
  right?: boolean;
  keepFocus?: boolean;
  /** Controlled by the parent when given. */
  open?: boolean;
  onOpen?: (open: boolean) => void;
  disabled?: boolean;
  role?: 'menu' | 'listbox' | 'dialog';
  children: (close: () => void) => ComponentChildren;
}) {
  const [own, setOwn] = useState(false);
  const open = props.open ?? own;
  const set = (v: boolean) => {
    setOwn(v);
    props.onOpen?.(v);
  };
  const box = useRef<HTMLSpanElement>(null);
  /** Closed from inside: its button has the focus again, and a dialog that a row opens gives it back there. */
  const shut = () => {
    set(false);
    if (!props.keepFocus) box.current?.querySelector('button')?.focus({ preventScroll: true });
  };
  // before the paint: a key pressed right after it opened is for it already
  useLayoutEffect(() => {
    if (!open) return;
    const down = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) set(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      shut();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  const pop = useInside(open);
  const hold = props.keepFocus ? (e: Event) => e.preventDefault() : undefined;
  return (
    <span class="tk-pm" ref={box}>
      <button
        type="button"
        class={props.class ?? 'tk-ib'}
        aria-label={props.title}
        title={props.title}
        aria-haspopup={props.role === 'dialog' ? 'dialog' : props.role === 'listbox' ? 'listbox' : 'menu'}
        aria-expanded={open}
        disabled={props.disabled}
        onMouseDown={hold}
        onClick={() => set(!open)}
      >
        {props.label}
      </button>
      {open && (
        // biome-ignore lint/a11y/noStaticElementInteractions: it only keeps the text box's focus while a row is pressed
        // biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is a prop
        <div
          ref={pop}
          class={`tk-pmenu${props.right ? ' right' : ''}`}
          role={props.role ?? 'menu'}
          aria-label={props.title}
          onMouseDown={hold}
        >
          {props.children(shut)}
        </div>
      )}
    </span>
  );
}

/** One row of a {@link Menu}; a tick shows at its end when `checked` is true or false (left out = no tick column). */
export function MenuItem(props: {
  children: ComponentChildren;
  onPick: () => void;
  icon?: ComponentChildren;
  checked?: boolean;
  /** A small on/off switch at the end instead of a tick. */
  on?: boolean;
  danger?: boolean;
  disabled?: boolean;
  role?: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio' | 'option';
  tail?: ComponentChildren;
}) {
  const ticks = props.checked !== undefined;
  const sw = props.on !== undefined;
  return (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is a prop
    <button
      type="button"
      class={`tk-pitem2${props.danger ? ' danger' : ''}`}
      role={props.role ?? (sw ? 'menuitemcheckbox' : ticks ? 'menuitemradio' : 'menuitem')}
      aria-checked={sw ? props.on : ticks ? props.checked : undefined}
      disabled={props.disabled}
      onClick={props.onPick}
    >
      {props.icon}
      <span class="tk-pt">{props.children}</span>
      {props.tail}
      {sw && <span class={`tk-mini${props.on ? ' on' : ''}`} aria-hidden="true" />}
      {ticks && <span class="tk-pck">{props.checked && <Icon name="check" />}</span>}
    </button>
  );
}

/** A dropdown that picks one of some options, a tick on the current one (replaces a native select). */
export function Dropdown(props: {
  label: string;
  value: string;
  options: { v: string; t: string; group?: string; disabled?: boolean }[];
  onPick: (v: string) => void;
  icon?: ComponentChildren;
  disabled?: boolean;
  class?: string;
}) {
  const cur = props.options.find((o) => o.v === props.value);
  return (
    <Menu
      label={
        <>
          {props.icon}
          <span class="tk-selv">{cur?.t ?? '—'}</span>
          <span class="tk-selc">
            <Icon name="chev" />
          </span>
        </>
      }
      title={props.label}
      class={props.class ?? 'tk-select'}
      role="listbox"
      disabled={props.disabled}
    >
      {(close) =>
        props.options.map((o, i) => (
          <div key={o.v}>
            {o.group && o.group !== props.options[i - 1]?.group && <div class="tk-pgrp">{o.group}</div>}
            <MenuItem
              role="option"
              checked={o.v === props.value}
              disabled={o.disabled}
              onPick={() => {
                props.onPick(o.v);
                close();
              }}
            >
              {o.t}
            </MenuItem>
          </div>
        ))
      }
    </Menu>
  );
}

export const Select = (props: { label: string; value: string; options: string[]; onPick: (v: string) => void }) => (
  <Dropdown {...props} options={props.options.map((v) => ({ v, t: v }))} />
);

/** A row with an icon, a name and a switch (a copy window's "what comes along"). */
export function SwitchRow(props: {
  icon: string;
  label: string;
  sub?: string;
  on: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div class={`tk-swrow${props.disabled ? ' off' : ''}`}>
      <Icon name={props.icon} />
      <span class="tk-swt">
        {props.label}
        {props.sub && <small>{props.sub}</small>}
      </span>
      <button
        type="button"
        class="tk-sx"
        role="switch"
        aria-checked={props.on}
        aria-label={props.label}
        disabled={props.disabled}
        onClick={() => props.onChange(!props.on)}
      />
    </div>
  );
}

export const boardOf = (id: string, list: Board[]) => list.find((b) => b.id === id);

/** Brings a column into view. A swipe that is still rolling wins over it, so it is asked for once more after that. */
export function showColumn(id: string) {
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  const go = () =>
    document
      .querySelector(`[data-col="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior });
  go();
  setTimeout(go, 450);
}

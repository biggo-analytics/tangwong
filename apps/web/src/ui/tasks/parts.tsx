import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../common';
import { type Board, type Filter, LIMITS, NO_FILTER, ownerAlert, storage, whoColor } from './data';

/** What the preview screens share: where I am, what is open and the filter (kept like the real one will be). */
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
  dialog: signal<{ kind: 'new' | 'members' | 'archive' | 'col' | 'fields' | 'tpl'; col?: string } | null>(null),
  editing: signal<string | null>(null),
  toast: signal(''),
  /** The inline picker open inside the card detail. */
  pick: signal<string | null>(null),
  /** The custom field the fields panel should focus when it opens. */
  field: signal<string | null>(null),
};
export const say = (t: string) => {
  ui.toast.value = t;
};

export function Av({ name, size }: { name: string; size?: 'sm' }) {
  return (
    <span class={`tk-av${size ? ` ${size}` : ''}`} style={{ background: whoColor(name) }} title={name}>
      {name.slice(0, 1)}
    </span>
  );
}
export const Avs = ({ names }: { names: string[] }) => (
  <span class="tk-avs">
    {names.map((n) => (
      <Av key={n} name={n} size="sm" />
    ))}
  </span>
);

export const Lb = ({ name, color }: { name: string; color: string }) => (
  <span class="tk-lb" style={{ background: color }}>
    {name || '\u00a0'}
  </span>
);

/** Text that turns into an input on a click: Enter or leaving saves, Esc cancels. */
export function Inline(props: {
  id: string;
  value: string;
  onSave: (v: string) => void;
  class?: string;
  tag?: 'h3' | 'b' | 'span' | 'h4';
}) {
  const on = ui.editing.value === props.id;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (on) ref.current?.select();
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
        // biome-ignore lint/a11y/noAutofocus: it replaces the text just clicked
        autoFocus
        aria-label="เปลี่ยนชื่อ"
        onKeyDown={(e) => {
          if (e.key === 'Enter') done(true);
          if (e.key === 'Escape') done(false);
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

/** A picker that opens in place (not a popup), with a title and a close button. */
export function Sheet(props: {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
  foot?: ComponentChildren;
}) {
  return (
    <section class="tk-sheet">
      <div class="tk-sheet-h">
        <b>{props.title}</b>
        <button type="button" class="icon-btn" aria-label="ปิด" onClick={props.onClose}>
          <Icon name="close" />
        </button>
      </div>
      {props.children}
      {props.foot && <div class="tk-foot">{props.foot}</div>}
    </section>
  );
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
  return (
    <div class={`tk-drop ${props.class ?? ''}`} ref={box}>
      <button type="button" class="tk-cell" aria-expanded={open} title={props.title} onClick={() => setOpen(!open)}>
        {props.label}
      </button>
      {open && <div class="tk-menu">{props.children}</div>}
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

export const boardOf = (id: string, list: Board[]) => list.find((b) => b.id === id);

/** The house file storage: a bar, "ใช้ไป 0.4 / 2 GB", and a notice for the admin from 90% on. */
export function StorageBar({ admin }: { admin?: boolean }) {
  const { usedMB } = storage.value;
  const g = ownerAlert();
  const pct = Math.min(100, Math.round((usedMB / LIMITS.houseMB) * 100));
  const gb = (mb: number) => (mb / 1024).toFixed(mb >= 10240 ? 0 : 1);
  return (
    <div class="tk-store">
      <div class="tk-row tk-between">
        <span>
          ใช้ไป {gb(usedMB)} / {gb(LIMITS.houseMB)} GB
        </span>
        <small>{pct}%</small>
      </div>
      <div class={`tk-pbar${pct >= 90 ? ' warn' : ''}`} role="img" aria-label={`ใช้ที่เก็บไฟล์ของบ้านไป ${pct}%`}>
        <i style={{ width: `${pct}%` }} />
      </div>
      {pct >= 90 && admin && <p class="tk-warn">ที่เก็บไฟล์ของบ้านใกล้เต็ม ลบไฟล์เก่าที่ไม่ใช้แล้วเพื่อให้ทุกคนแนบไฟล์ต่อได้</p>}
      {admin && g.level > 0 && (
        <div class={g.level === 90 ? 'tk-error' : 'tk-warn'} role="status">
          <Icon name="bell" /> แจ้งเจ้าของระบบ ({g.level}%): {g.text}
          <small> · ส่งเป็นรายการในกระดิ่ง (อีเมลเตือนเพิ่มได้ตอนทำจริง)</small>
        </div>
      )}
      {storage.value.globalMB >= LIMITS.stopMB && <p class="tk-error">ระบบหยุดรับไฟล์ใหม่แล้ว (ถึง 9.5 GB) ไฟล์เดิมยังเปิดได้</p>}
      <p class="tk-hint">
        รูปและเอกสารไฟล์ละไม่เกิน {LIMITS.fileMB} MB (รูปถูกย่อในเบราว์เซอร์ก่อนอัปโหลด) · วิดีโอไม่เกิน {LIMITS.videoMB} MB · บ้านละ{' '}
        {gb(LIMITS.houseMB)} GB
      </p>
    </div>
  );
}

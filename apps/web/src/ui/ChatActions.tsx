import type { Pin, QuotedMsg, Reactions } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { plain } from '../lib/markdown';
import { storeGet, storeSet } from '../lib/util';
import { Icon } from './common';
import { emojiCatalog, loadEmoji, pushRecent, QUICK, searchEmoji } from './emoji-data';

/** Small stroke icons for the message menu. */
const PATHS: Record<string, string> = {
  'bell-off':
    '<path d="M13.7 21a2 2 0 0 1-3.4 0M18.6 14.6C18 13.2 18 10.5 18 8a6 6 0 0 0-9.3-5M6.3 6.3A6 6 0 0 0 6 8c0 7-3 9-3 9h13M2 2l20 20"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
  forward: '<path d="M14 5l6 6-6 6M20 11H9a5 5 0 0 0-5 5v2"/>',
  unread: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  bookmark: '<path d="M6 4h12v17l-6-4.5L6 21z"/>',
  bookmarkOn: '<path d="M6 4h12v17l-6-4.5L6 21z" fill="currentColor"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5v-3a1.5 1.5 0 0 0-1.5-1.5H5.5A1.5 1.5 0 0 0 4 5.500V14a1.5 1.5 0 0 0 1.5 1.5h3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  ol: '<path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v4M3.5 11h3l-3 3h3M3.5 17h3v2h-2.5M3.5 19h3"/>',
  ul: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="3"/>',
  quote: '<path d="M5 6v12M9 8h10M9 12h10M9 16h6"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
  codeblock:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 9.5L7 12l2.5 2.5M14.5 9.5L17 12l-2.5 2.5"/>',
  thread: '<path d="M20.5 12a8.5 8.5 0 0 1-12.4 7.5L3.5 20.5l1.2-4.1A8.5 8.5 0 1 1 20.5 12zM8.5 10h7M8.5 13.5h4"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>',
  bellOff: '<path d="M6 16v-5a6 6 0 0 1 9.3-5M18 11v5l1.5 2H8M10 21h4M4 4l16 16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
};
export function Ico({ n }: { n: string }) {
  return (
    <svg
      class="cico"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[n] ?? '' }}
    />
  );
}

/** A floating layer that closes on Escape or a click outside. */
function Float(props: {
  within?: DOMRect | null;
  x: number;
  y: number;
  label: string;
  onClose: () => void;
  children: ComponentChildren;
  cls: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  // Escape must work from the first frame the menu is visible.
  useLayoutEffect(() => {
    const down = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) props.onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        props.onClose();
      }
    };
    // a tick later, so the click that opened it does not close it
    const t = setTimeout(() => document.addEventListener('pointerdown', down, true), 0);
    document.addEventListener('keydown', key, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, []);
  return (
    <div
      ref={box}
      class={`cfloat ${props.cls}`}
      role="dialog"
      aria-label={props.label}
      style={{
        '--x': `${props.x - (props.within?.left ?? 0) - 8}px`,
        '--y': `${props.y - (props.within?.top ?? 0) - 8}px`,
      }}
    >
      {props.children}
    </div>
  );
}

export function recentKey(uid: string) {
  return `tw.emoji.recent.${uid}`;
}

/** The full emoji picker: quick row, recents, search (English or Thai) and categories. */
export function EmojiPicker(props: {
  within?: DOMRect | null;
  x: number;
  y: number;
  uid: string;
  onPick: (e: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string>();
  const cats = emojiCatalog.value;
  useEffect(() => {
    void loadEmoji();
  }, []);
  const cat = selected ?? cats?.[0]?.id;
  const current = cats?.find((c) => c.id === cat);
  const [recent, setRecent] = useState<string[]>(() => storeGet<string[]>(recentKey(props.uid), []));
  const found = cats && q.trim() ? searchEmoji(cats, q) : null;
  const pick = (e: string) => {
    const next = pushRecent(recent, e);
    setRecent(next);
    storeSet(recentKey(props.uid), next);
    props.onPick(e);
  };
  const grid = (list: string[]) => (
    <div class="egrid">
      {list.map((e) => (
        <button type="button" key={e} class="eb" aria-label={e} onClick={() => pick(e)}>
          {e}
        </button>
      ))}
    </div>
  );
  return (
    <Float {...props} label="เลือกอีโมจิ" cls="epicker">
      <div class="eq">
        <Ico n="search" />
        <input
          // biome-ignore lint/a11y/noAutofocus: opens on demand, the search box is what you want
          autoFocus
          aria-label="ค้นหาอีโมจิ"
          placeholder="ค้นหา เช่น ขอบคุณ, mango, ❤"
          value={q}
          autoComplete="off"
          onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        />
      </div>
      {found ? (
        <div class="escroll">{found.length ? grid(found) : <p class="cnone">ไม่พบอีโมจิที่ตรงกับ “{q}”</p>}</div>
      ) : (
        <>
          <fieldset class="eqk" aria-label="ที่ใช้บ่อย">
            {QUICK.map((e) => (
              <button type="button" key={e} class="eb" aria-label={e} onClick={() => pick(e)}>
                {e}
              </button>
            ))}
          </fieldset>
          <div class="etabs" role="tablist">
            {recent.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={cat === 'recent'}
                aria-label="ใช้ล่าสุด"
                onClick={() => setSelected('recent')}
              >
                <Icon name="clock" />
              </button>
            )}
            {cats?.map((c) => (
              <button
                type="button"
                role="tab"
                key={c.id}
                aria-selected={cat === c.id}
                aria-label={c.label}
                title={c.label}
                onClick={() => setSelected(c.id)}
              >
                {c.icon}
              </button>
            ))}
          </div>
          <div class="escroll">
            {cats === null ? (
              <button class="btn sm" type="button" onClick={() => void loadEmoji()}>
                โหลดอีโมจิไม่สำเร็จ ลองอีกครั้ง
              </button>
            ) : (
              !cats && <p role="status">กำลังโหลดอีโมจิ…</p>
            )}
            <p class="ecat">{cat === 'recent' ? 'ใช้ล่าสุด' : current?.label}</p>
            {grid(cat === 'recent' ? recent : (current?.items.map(([e]) => e) ?? []))}
          </div>
        </>
      )}
    </Float>
  );
}

export interface MenuItem {
  id: string;
  label: string;
  icon: string;
  danger?: boolean;
  /** Needs a second click ("ลบเลย?"). */
  confirm?: string;
  run: () => void;
}

/** The message menu: who and when at the top, then the things you can do. */
export function MessageMenu(props: {
  within?: DOMRect | null;
  x: number;
  y: number;
  head: string;
  items: MenuItem[];
  onClose: () => void;
}) {
  const [sure, setSure] = useState('');
  const sepBefore = new Set(['pin', 'del']);
  return (
    <Float {...props} label="เมนูข้อความ" cls="cmenu">
      <p class="mh">{props.head}</p>
      {props.items.map((it) => (
        <div key={it.id}>
          {sepBefore.has(it.id) && <hr />}
          <button
            type="button"
            class={`mi${it.danger ? ' danger' : ''}`}
            onClick={() => {
              if (it.confirm && sure !== it.id) return setSure(it.id);
              props.onClose();
              it.run();
            }}
          >
            <Ico n={it.icon} />
            {sure === it.id ? it.confirm : it.label}
          </button>
        </div>
      ))}
    </Float>
  );
}

/** Reaction chips under a message: a count each, who in the tooltip, a click toggles yours. */
export function ReactionBar(props: {
  rx: Reactions | undefined;
  self: string;
  nameOf: (uid: string) => string;
  onToggle: (emoji: string, on: boolean) => void;
  onAdd: (x: number, y: number) => void;
}) {
  const entries = Object.entries(props.rx ?? {});
  if (!entries.length) return null;
  return (
    <div class="rxbar">
      {entries.map(([emoji, uids]) => {
        const mine = uids.includes(props.self);
        const names = uids.map((u) => (u === props.self ? 'คุณ' : props.nameOf(u)));
        const shown = names.slice(0, 8).join(', ') + (names.length > 8 ? ` และอีก ${names.length - 8} คน` : '');
        return (
          <button
            type="button"
            key={emoji}
            class="rx"
            aria-pressed={mine}
            title={`${shown} ตอบ ${emoji}`}
            aria-label={`${emoji} ${uids.length} คน: ${shown}`}
            onClick={() => props.onToggle(emoji, !mine)}
          >
            <span>{emoji}</span>
            <b>{uids.length}</b>
          </button>
        );
      })}
      <button
        type="button"
        class="rx add"
        aria-label="เพิ่มรีแอ็กชัน"
        onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          props.onAdd(r.left, r.bottom + 4);
        }}
      >
        <Ico n="smile" />
      </button>
    </div>
  );
}

/** A short line for a message in a pin or saved list. */
export const quote = (m: QuotedMsg) => (m.file ? `แนบไฟล์ ${m.text}` : plain(m.text));

/** The pinned bar under the room header: the newest pin, and a list of all of them. */
export function PinBar(props: {
  pins: Pin[];
  nameOf: (uid: string) => string;
  canUnpin: (p: Pin) => boolean;
  onJump: (id: number) => void;
  onUnpin: (p: Pin) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!props.pins.length) return null;
  const top = props.pins[0]!;
  return (
    <div class="pinbar">
      <div class="pinrow">
        <Ico n="pin" />
        <button type="button" class="pintxt" onClick={() => props.onJump(top.msg.id)} title="ไปที่ข้อความที่ปักหมุด">
          <b>{top.msg.name || props.nameOf(top.msg.uid)}</b> {quote(top.msg)}
        </button>
        <button type="button" class="pinall" aria-expanded={open} onClick={() => setOpen(!open)}>
          ปักหมุด {props.pins.length} รายการ · {open ? 'ซ่อน' : 'ดูทั้งหมด'}
        </button>
      </div>
      {open && (
        <ul class="pinlist">
          {props.pins.map((p) => (
            <li key={p.msg.id}>
              <button type="button" class="pintxt" onClick={() => props.onJump(p.msg.id)}>
                <b>{p.msg.name || props.nameOf(p.msg.uid)}</b> {quote(p.msg)}
                <small>ปักหมุดโดย {props.nameOf(p.by)}</small>
              </button>
              {props.canUnpin(p) && (
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="เลิกปักหมุด"
                  title="เลิกปักหมุด"
                  onClick={() => props.onUnpin(p)}
                >
                  <Ico n="close" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

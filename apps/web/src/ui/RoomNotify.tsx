import type { NotifyMode } from '@tangwong/protocol';
import { createPortal } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import '../styles/room-notify.css';
import { Ico } from './ChatActions';
import { useOutsideClose } from './common';

const HOUR = 3600_000;

/** The next 8:00 in the morning of the person's own clock (tomorrow's, when it is already past). */
export function nextMorning(now: Date): number {
  const d = new Date(now);
  d.setHours(8, 0, 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

const clock = (t: number) => new Date(t).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

/** What the setting reads as, for the button and the menu. */
export function notifyText(mode: NotifyMode | undefined, until?: number): string {
  if (mode === 'mute') return until ? `ปิดเสียงถึง ${clock(until)}` : 'ปิดเสียง';
  if (mode === 'mentions') return until ? `เฉพาะเมื่อถูกแท็กถึง ${clock(until)}` : 'เฉพาะเมื่อถูกแท็ก';
  if (mode === 'all') return 'ทุกข้อความ';
  return 'ตามค่าเริ่มต้น';
}

type Choice = { label: string; on: boolean; run: () => void };

/**
 * The menu of a notification bell. It is drawn into the app root (not inside the chat header, whose panel clips what
 * overflows it), fixed to the viewport under its button, and flips above or scrolls when there is no room below.
 */
function NotifyMenu(props: {
  anchor: HTMLElement | null;
  label: string;
  now: string;
  items: Choice[];
  onClose: () => void;
}) {
  const { anchor, label, now, items, onClose } = props;
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number } | null>(null);
  const place = () => {
    const m = menu.current;
    if (!anchor || !m) return;
    const a = anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const w = m.offsetWidth;
    const h = m.scrollHeight;
    const below = vh - a.bottom - 12;
    const above = a.top - 12;
    const up = h > below && above > below;
    const maxH = Math.max(120, up ? above : below);
    const top = up ? Math.max(8, a.top - 4 - Math.min(h, maxH)) : a.bottom + 4;
    setPos({ left: Math.max(8, Math.min(a.right - w, vw - w - 8)), top, maxH });
  };
  useLayoutEffect(place, [anchor, items.length]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('resize', place);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('keydown', key);
    };
  }, [anchor]);
  const root = anchor?.closest('.app') ?? document.body;
  return createPortal(
    <div
      class="rn-menu"
      role="menu"
      aria-label={label}
      ref={menu}
      style={
        pos ? { left: `${pos.left}px`, top: `${pos.top}px`, maxHeight: `${pos.maxH}px` } : { visibility: 'hidden' }
      }
    >
      <small>ตอนนี้: {now}</small>
      {items.map((i) => (
        <button type="button" role="menuitemradio" aria-checked={i.on} key={i.label} onClick={i.run}>
          {i.label}
        </button>
      ))}
    </div>,
    root,
  );
}

/** The bell of a private chat: every message, or muted (a private message always counts as tagging you). */
export function DmNotifyMenu(props: { house: HouseSession; peer: string }) {
  const { house, peer } = props;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useOutsideClose(open, () => setOpen(false), '.rnotify, .rn-menu');
  const entry = house.roomNotify.value.find((e) => e.dm === peer);
  const mode = house.dmMode(peer);
  const set = (m: 'all' | 'mute' | 'default', until?: number) => {
    house.setDmNotify(peer, m, until);
    setOpen(false);
  };
  const items: Choice[] = [
    { label: 'แจ้งทุกข้อความ', on: mode === 'all', run: () => set('all') },
    { label: 'ปิดเสียง', on: mode === 'mute' && entry?.until === undefined, run: () => set('mute') },
    { label: 'ปิดเสียง 1 ชั่วโมง', on: false, run: () => set('mute', Date.now() + HOUR) },
    { label: 'ปิดเสียงถึงพรุ่งนี้เช้า', on: false, run: () => set('mute', nextMorning(new Date())) },
    { label: 'ตามค่าเริ่มต้น', on: mode === undefined, run: () => set('default') },
  ];
  return (
    <div class="rnotify" ref={box}>
      <button
        ref={btn}
        type="button"
        class={`icon-btn${mode === 'mute' ? ' rn-off' : ''}`}
        aria-label="การแจ้งเตือนของแชทนี้"
        aria-haspopup="menu"
        aria-expanded={open}
        title={notifyText(mode, entry?.until)}
        onClick={() => setOpen(!open)}
      >
        <Ico n={mode === 'mute' ? 'bell-off' : 'bell'} />
      </button>
      {open && (
        <NotifyMenu
          anchor={btn.current}
          label="การแจ้งเตือนของแชทนี้"
          now={notifyText(mode, entry?.until)}
          items={items}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** A bell in a chat room's header: how loud this room is for me (every message, only when tagged, muted). */
export function RoomNotifyMenu(props: { house: HouseSession; ch: number }) {
  const { house, ch } = props;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useOutsideClose(open, () => setOpen(false), '.rnotify, .rn-menu');
  const entry = house.roomNotify.value.find((e) => e.dm === undefined && e.ch === ch);
  const mode = house.roomMode(ch);
  const set = (m: NotifyMode | 'default', until?: number) => {
    house.setRoomNotify(ch, m, until);
    setOpen(false);
  };
  const items: Choice[] = [
    { label: 'ทุกข้อความ', on: mode === 'all', run: () => set('all') },
    {
      label: 'เฉพาะเมื่อถูกแท็ก (รวม @ทุกคน)',
      on: mode === 'mentions' && entry?.until === undefined,
      run: () => set('mentions'),
    },
    { label: 'ปิดเสียง', on: mode === 'mute' && entry?.until === undefined, run: () => set('mute') },
    { label: 'ปิดเสียง 1 ชั่วโมง', on: false, run: () => set('mute', Date.now() + HOUR) },
    { label: 'ปิดเสียงถึงพรุ่งนี้เช้า', on: false, run: () => set('mute', nextMorning(new Date())) },
    { label: 'ตามค่าเริ่มต้น', on: mode === undefined, run: () => set('default') },
  ];
  return (
    <div class="rnotify" ref={box}>
      <button
        ref={btn}
        type="button"
        class={`icon-btn${mode === 'mute' ? ' rn-off' : ''}`}
        aria-label="การแจ้งเตือนของห้องนี้"
        aria-haspopup="menu"
        aria-expanded={open}
        title={notifyText(mode, entry?.until)}
        onClick={() => setOpen(!open)}
      >
        <Ico n={mode === 'mute' ? 'bell-off' : 'bell'} />
      </button>
      {open && (
        <NotifyMenu
          anchor={btn.current}
          label="การแจ้งเตือนของห้องนี้"
          now={notifyText(mode, entry?.until)}
          items={items}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

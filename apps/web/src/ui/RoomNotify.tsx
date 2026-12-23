import type { NotifyMode } from '@tangwong/protocol';
import { useRef, useState } from 'preact/hooks';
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

/** The bell of a private chat: every message, or muted (a private message always counts as tagging you). */
export function DmNotifyMenu(props: { house: HouseSession; peer: string }) {
  const { house, peer } = props;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  const entry = house.roomNotify.value.find((e) => e.dm === peer);
  const mode = house.dmMode(peer);
  const set = (m: 'all' | 'mute' | 'default', until?: number) => {
    house.setDmNotify(peer, m, until);
    setOpen(false);
  };
  const items: { label: string; on: boolean; run: () => void }[] = [
    { label: 'แจ้งทุกข้อความ', on: mode === 'all', run: () => set('all') },
    { label: 'ปิดเสียง', on: mode === 'mute' && entry?.until === undefined, run: () => set('mute') },
    { label: 'ปิดเสียง 1 ชั่วโมง', on: false, run: () => set('mute', Date.now() + HOUR) },
    { label: 'ปิดเสียงถึงพรุ่งนี้เช้า', on: false, run: () => set('mute', nextMorning(new Date())) },
    { label: 'ตามค่าเริ่มต้น', on: mode === undefined, run: () => set('default') },
  ];
  return (
    <div class="rnotify" ref={box}>
      <button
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
        <div class="rn-menu" role="menu" aria-label="การแจ้งเตือนของแชทนี้">
          <small>ตอนนี้: {notifyText(mode, entry?.until)}</small>
          {items.map((i) => (
            <button type="button" role="menuitemradio" aria-checked={i.on} key={i.label} onClick={i.run}>
              {i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A bell in a chat room's header: how loud this room is for me (every message, only when tagged, muted). */
export function RoomNotifyMenu(props: { house: HouseSession; ch: number }) {
  const { house, ch } = props;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  const entry = house.roomNotify.value.find((e) => e.dm === undefined && e.ch === ch);
  const mode = house.roomMode(ch);
  const set = (m: NotifyMode | 'default', until?: number) => {
    house.setRoomNotify(ch, m, until);
    setOpen(false);
  };
  const items: { label: string; on: boolean; run: () => void }[] = [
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
        <div class="rn-menu" role="menu" aria-label="การแจ้งเตือนของห้องนี้">
          <small>ตอนนี้: {notifyText(mode, entry?.until)}</small>
          {items.map((i) => (
            <button type="button" role="menuitemradio" aria-checked={i.on} key={i.label} onClick={i.run}>
              {i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

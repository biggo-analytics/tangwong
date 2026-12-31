import { LV_DAY_MINS, type LvAction } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import '../styles/leave.css';
import { Icon, useOutsideClose } from './common';

// The small parts the leave windows share (ADR 0043): rows, pick lists, a date grid, steppers, switches, and the
// button that says what a save did.

export const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
/** "29–30 ธ.ค.", or "30 ธ.ค.–2 ม.ค." from one month into another. */
export const range = (a: string, b: string) =>
  a === b ? day(a) : `${a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) : day(a)}–${day(b)}`;
/** Working minutes as days, or hours when it is less than half a day apart from whole hours. */
export const length = (mins: number) =>
  mins % (LV_DAY_MINS / 2) === 0 ? `${mins / LV_DAY_MINS} วัน` : `${Math.round((mins / 60) * 10) / 10} ชม.`;
export const days = (mins: number) => Math.round((mins / LV_DAY_MINS) * 100) / 100;

/** Opens upward when there is too little room under the button and more above it. */
export function useUp(open: boolean, box: { current: HTMLElement | null }) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setUp(window.innerHeight - r.bottom < 330 && r.top > window.innerHeight - r.bottom);
  }, [open, box]);
  return up;
}

/** Escape puts an open list away, and leaves the window behind it as it is. */
function useEscape(open: boolean, box: { current: HTMLElement | null }, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      close();
      box.current?.querySelector<HTMLElement>('.lvdd')?.focus();
    };
    // while the key travels down, so before the window hears it
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [open]);
}

/** A row that opens a popover list under it (not a native select). `search` adds a find box; `multi` keeps it open. */
export function Pick(props: {
  label: string;
  value: string;
  items: { id: string; text: string; hint?: string; on: boolean }[];
  onPick: (id: string) => void;
  empty?: string;
  up?: boolean;
  multi?: boolean;
  search?: boolean;
  /** The mark after the value (a down arrow when not given). */
  icon?: string;
  /** A line at the foot of the list: why it may be short, and where to change that. */
  foot?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  useEscape(open, box, () => setOpen(false));
  const flip = useUp(open, box);
  // a long list opens at what is picked
  useEffect(() => {
    const on = open ? box.current?.querySelector<HTMLElement>('[role="option"].on') : null;
    const list = on?.closest<HTMLElement>('.lvpop');
    if (on && list) list.scrollTop = on.offsetTop - list.clientHeight / 2;
  }, [open]);
  const shown = props.items.filter((i) => i.text.includes(q));
  return (
    <div class="lvpick" ref={box}>
      <button
        type="button"
        class="lvdd"
        aria-label={props.label}
        aria-description={props.value}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setQ('');
        }}
      >
        <b>{props.value}</b>
        <Icon name={props.icon ?? 'down'} />
      </button>
      {open && (
        <div class={props.up || flip ? 'lvpop up' : 'lvpop'}>
          {props.search && (
            <input
              class="lvfind"
              aria-label={`ค้นหา ${props.label}`}
              placeholder="ค้นหา"
              value={q}
              onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            />
          )}
          <div role="listbox" aria-label={props.label} aria-multiselectable={props.multi || undefined}>
            {!shown.length && <p class="muted">{props.empty ?? 'ไม่มีรายการ'}</p>}
            {shown.map((i) => (
              <button
                type="button"
                role="option"
                aria-selected={i.on}
                class={i.on ? 'on' : ''}
                key={i.id}
                onClick={() => {
                  props.onPick(i.id);
                  if (!props.multi) setOpen(false);
                }}
              >
                <span>
                  {i.text}
                  {i.hint && <small>{i.hint}</small>}
                </span>
                {i.on && <Icon name="check" />}
              </button>
            ))}
          </div>
          {props.foot && <p class="lvfoot">{props.foot}</p>}
        </div>
      )}
    </div>
  );
}

export const pad = (n: number) => String(n).padStart(2, '0');
export const WEEK = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
export const dayText = (d: string) => `${day(d)} ${Number(d.slice(0, 4)) + 543}`;

/** A date row: opens a month grid (the app has no other date picker; the browser's own is not used). */
export function DatePick(props: {
  label: string;
  /** "YYYY-MM-DD", or "" for none (only with `empty`). */
  value: string;
  onPick: (d: string) => void;
  up?: boolean;
  /** The date may be left out: what the button says then, and the popover can clear it. */
  empty?: string;
  /** Holidays by their day: marked in the grid, with their names. */
  off?: ReadonlyMap<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const at = () => props.value || new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const [yr, setYr] = useState(() => Number(at().slice(0, 4)));
  const [mo, setMo] = useState(() => Number(at().slice(5, 7)) - 1);
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  useEscape(open, box, () => setOpen(false));
  const flip = useUp(open, box);
  const lead = new Date(Date.UTC(yr, mo, 1)).getUTCDay();
  const count = new Date(Date.UTC(yr, mo + 1, 0)).getUTCDate();
  const move = (by: number) => {
    const d = new Date(Date.UTC(yr, mo + by, 1));
    setYr(d.getUTCFullYear());
    setMo(d.getUTCMonth());
  };
  return (
    <div class="lvpick" ref={box}>
      <button
        type="button"
        class="lvdd"
        aria-label={props.label}
        aria-description={props.value ? dayText(props.value) : props.empty}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setYr(Number(at().slice(0, 4)));
          setMo(Number(at().slice(5, 7)) - 1);
          setOpen(!open);
        }}
      >
        <b>{props.value ? (props.empty ? day(props.value) : dayText(props.value)) : props.empty}</b>
        <Icon name="calendar" />
      </button>
      {open && (
        <div
          class={props.up || flip ? 'lvpop lvcal up' : 'lvpop lvcal'}
          role="dialog"
          aria-label={`เลือก${props.label}`}
        >
          <div class="lvcalh">
            <button type="button" class="lvx flip" aria-label="เดือนก่อน" onClick={() => move(-1)}>
              <Icon name="chev" />
            </button>
            <b>
              {MONTHS[mo]} {yr + 543}
            </b>
            <button type="button" class="lvx" aria-label="เดือนถัดไป" onClick={() => move(1)}>
              <Icon name="chev" />
            </button>
          </div>
          <div class="lvgridc">
            {WEEK.map((w) => (
              <i key={w}>{w}</i>
            ))}
            {Array.from({ length: lead }, (_, k) => (
              <span key={`b${k}`} />
            ))}
            {Array.from({ length: count }, (_, k) => {
              const iso = `${yr}-${pad(mo + 1)}-${pad(k + 1)}`;
              const wk = (lead + k) % 7 === 0 || (lead + k) % 7 === 6;
              const off = props.off?.get(iso);
              return (
                <button
                  type="button"
                  key={iso}
                  class={`${iso === props.value ? 'on' : ''}${wk ? ' wk' : ''}${off ? ' hol' : ''}`}
                  title={off}
                  aria-pressed={iso === props.value}
                  aria-label={off ? `${dayText(iso)} ${off}` : dayText(iso)}
                  onClick={() => {
                    props.onPick(iso);
                    setOpen(false);
                  }}
                >
                  {k + 1}
                </button>
              );
            })}
          </div>
          {props.off && (
            <p class="lvfoot">
              {[...props.off]
                .filter(([d]) => d.startsWith(`${yr}-${pad(mo + 1)}`))
                .map(([d, name]) => `${Number(d.slice(8))} ${name}`)
                .join(' · ')}
            </p>
          )}
          {props.empty && props.value && (
            <button
              type="button"
              class="lvdel"
              onClick={() => {
                props.onPick('');
                setOpen(false);
              }}
            >
              ไม่ระบุวันที่
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Send a leave action and say what came of it: the button shows `busy` and is shut until the Worker answers, a new
 * state means it worked (`done` text goes to the app's toast), an error shows its own toast (see `LeaveForms`).
 */
export function useAct(house: HouseSession) {
  const [busy, setBusy] = useState(false);
  const wait = useRef<{ text: string; then?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const st = house.lv.value;
  const err = house.lvError.value;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return;
    const w = wait.current;
    if (!w) return;
    wait.current = null;
    clearTimeout(timer.current);
    setBusy(false);
    toast(w.text);
    w.then?.();
  }, [st]);
  useEffect(() => {
    if (first.current) return;
    if (!wait.current) return;
    wait.current = null;
    clearTimeout(timer.current);
    setBusy(false);
  }, [err]);
  useEffect(() => {
    first.current = false;
    return () => clearTimeout(timer.current);
  }, []);
  const act = (action: LvAction, done: string, then?: () => void) => {
    if (wait.current) return;
    wait.current = { text: done, then };
    setBusy(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!wait.current) return;
      wait.current = null;
      setBusy(false);
      toast('ยังไม่ได้รับคำตอบจากบ้าน ลองใหม่อีกครั้ง', 3500);
    }, 10000);
    house.send({ t: 'lv', action });
  };
  return { busy, act };
}
export const SLOTS = Array.from({ length: 21 }, (_, k) => `${pad(8 + Math.floor(k / 2))}:${k % 2 ? '30' : '00'}`);

/** One row of a settings card: a label, an optional line under it, and the value at the end. */
export function Row(props: { label: string; hint?: string; icon?: string; children: ComponentChildren }) {
  return (
    <div class={`lvrow${props.icon ? ' withic' : ''}`}>
      {props.icon && (
        <span class="lvic">
          <Icon name={props.icon} />
        </span>
      )}
      <span class="lvl">
        <b>{props.label}</b>
        {props.hint && <small>{props.hint}</small>}
      </span>
      <div class="lvv">{props.children}</div>
    </div>
  );
}

export function Stepper(props: {
  label: string;
  value: number;
  min?: number;
  max: number;
  onChange: (n: number) => void;
  show?: (n: number) => string;
}) {
  return (
    <div class="lvstep2">
      <button
        type="button"
        aria-label={`ลด${props.label}`}
        disabled={props.value <= (props.min ?? 0)}
        onClick={() => props.onChange(props.value - 1)}
      >
        −
      </button>
      <output>{props.show ? props.show(props.value) : props.value}</output>
      <button
        type="button"
        aria-label={`เพิ่ม${props.label}`}
        disabled={props.value >= props.max}
        onClick={() => props.onChange(props.value + 1)}
      >
        +
      </button>
    </div>
  );
}

/** A round letter of a name, in the colour the app gives that name. */
const hue = (s: string) => {
  let h = 0;
  for (const c of s) h = (h * 31 + (c.codePointAt(0) as number)) % 360;
  return h;
};
export function Avatar({ name }: { name: string }) {
  return (
    <span class="lvav" aria-hidden="true" style={{ background: `hsl(${hue(name)} 55% 52%)` }}>
      {[...name][0] ?? '?'}
    </span>
  );
}

export function Card2(props: { title?: string; children: ComponentChildren }) {
  return (
    <section class="nsgrp">
      {props.title && <h6>{props.title}</h6>}
      <div class="nscard">{props.children}</div>
    </section>
  );
}

/** A switch row in the house settings style. */
export function Switch(props: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="nsrow">
      <span class="bp-t">
        <b>{props.label}</b>
        <small>{props.hint}</small>
      </span>
      <input
        type="checkbox"
        class="tg"
        aria-label={props.label}
        checked={props.on}
        onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)}
      />
    </label>
  );
}

import { parseCode } from '@tangwong/games';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { cardURL } from '../art/cards.js';

/** Pixel/stroke icon from the art module (static, trusted SVG markup). */
export function Icon({ name }: { name: string }) {
  return <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: A.icon(name) }} />;
}

/** A character portrait canvas (the sprite must already be registered). */
export function Portrait({ pid, class: cls }: { pid: string; class?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // layered sprites load late: redraw this portrait when its person's parts arrive
  const [ver, setVer] = useState(0);
  useEffect(() => A.onLz((p) => p === pid && setVer((n) => n + 1)), [pid]);
  const lz = A.lzReady(pid);
  useEffect(() => {
    const host = ref.current;
    if (!host || !A.PEOPLE[pid]) return;
    const c = A.portrait(pid);
    host.replaceChildren(c);
  }, [pid, A.PEOPLE[pid]?.shirt, A.PEOPLE[pid]?.hairStyle, A.PEOPLE[pid]?.skin, A.PEOPLE[pid]?.hair, lz, ver]);
  return <span ref={ref} class={`por ${cls ?? ''}`} style={{ '--pbg': A.PEOPLE[pid]?.bg ?? '#3B5BB5' }} />;
}

export function Modal(props: {
  open: boolean;
  onClose: () => void;
  icon: string;
  title: string;
  sub?: string;
  size?: 'sm' | 'md' | '';
  /** On phones the dialog rises from the bottom edge like a sheet. */
  sheet?: boolean;
  children: ComponentChildren;
  label?: string;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  // Layout effect: the Escape handler must exist as soon as the dialog is on screen (rAF can be throttled).
  useLayoutEffect(() => {
    if (!props.open) return;
    const back = document.activeElement as HTMLElement | null;
    dialog.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
    };
    addEventListener('keydown', esc);
    return () => {
      removeEventListener('keydown', esc);
      back?.focus?.({ preventScroll: true });
    };
  }, [props.open]);
  if (!props.open) return null;
  return (
    // Clicking the dimmed backdrop closes the dialog; Escape does the same for keyboard users (see effect above).
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop is not a control
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape handler covers keyboard users
    <div
      class={`modal-wrap ${props.sheet ? 'sheet' : ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        class={`modal px ${props.size ?? ''} ${props.sheet ? 'sheet' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={props.label ?? props.title}
      >
        <header class="m-head">
          <span class="m-ico">
            <Icon name={props.icon} />
          </span>
          <div>
            <h2>{props.title}</h2>
            {props.sub && <p>{props.sub}</p>}
          </div>
          <button type="button" class="icon-btn" aria-label="ปิด" onClick={props.onClose}>
            <Icon name="close" />
          </button>
        </header>
        {props.children}
      </div>
    </div>
  );
}

const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUIT_NAMES = ['โพดำ', 'โพแดง', 'ข้าวหลามตัด', 'ดอกจิก'];

/** A playing card. `code` null = face down. */
export function Card({ code, class: cls }: { code: string | null; class?: string }) {
  // the pixel picture rides along as --px; tables that use the pixel look (ป๊อกเด้ง) paint with it
  if (!code)
    return (
      <div class={`card back ${cls ?? ''}`} role="img" aria-label="ไพ่คว่ำ" style={{ '--px': `url(${cardURL(0, 0)})` }} />
    );
  const c = parseCode(code);
  const face = c.r >= 11;
  const sv = A.SV[c.s] ?? '';
  const rank = RANKS[c.r];
  return (
    <div
      class={`card${c.s === 1 || c.s === 2 ? ' red' : ''}${face ? ' face' : ''} ${cls ?? ''}`}
      aria-label={`${rank}${SUIT_NAMES[c.s]}`}
      role="img"
      style={{ '--px': `url(${cardURL(c.r, c.s)})` }}
    >
      <span class="ix">
        <b>{rank}</b>
        <span dangerouslySetInnerHTML={{ __html: sv }} />
      </span>
      <span class="mid">
        {face && <b>{rank}</b>}
        <span dangerouslySetInnerHTML={{ __html: sv }} />
      </span>
      <span class="ix bot">
        <b>{rank}</b>
        <span dangerouslySetInnerHTML={{ __html: sv }} />
      </span>
    </div>
  );
}

export function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label class="sw">
      {props.label}
      <input
        type="checkbox"
        class="tg"
        disabled={props.disabled}
        checked={props.checked}
        onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)}
      />
    </label>
  );
}

/** Two-step button instead of a blocking confirm() dialog: the first press arms it for a few seconds. */
export function ConfirmButton(props: {
  label: string;
  confirm: string;
  class?: string;
  /** Spoken name while the visible label is short (the confirm text names itself once armed). */
  aria?: string;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      class={`${props.class ?? 'btn sm'} ${armed ? 'armed' : ''}`}
      aria-label={armed ? undefined : props.aria}
      onClick={() => {
        if (armed) {
          setArmed(false);
          props.onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? props.confirm : props.label}
    </button>
  );
}

export function Video({
  stream,
  muted = true,
  class: cls,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  class?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (v.srcObject !== stream) v.srcObject = stream;
    if (stream) void v.play().catch(() => undefined);
  }, [stream]);
  return <video ref={ref} class={cls} muted={muted} playsInline autoPlay />;
}

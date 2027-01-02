import { parseCode } from '@tangwong/games';
import { type ComponentChildren, createContext } from 'preact';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { cardURL } from '../art/cards.js';
import type { HouseSession } from '../lib/house';
import { language, t } from '../lib/i18n';
import { openManual } from '../lib/manual';
import { mode } from '../lib/store';

/** Pixel/stroke icon from the art module (static, trusted SVG markup). */
export function Icon({ name }: { name: string }) {
  return <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: A.icon(name) }} />;
}

/** The "?" in the head of a window: the manual at the card about it. */
export function HelpButton({ at }: { at: string }) {
  const name = t('คู่มือเรื่องนี้', 'Manual for this');
  return (
    <button type="button" class="icon-btn" aria-label={name} title={name} onClick={() => openManual(at)}>
      <Icon name="help" />
    </button>
  );
}

/** Beside what is said of somebody who is on leave today (ui/OffDays.tsx, ADR 0058). */
export function OffMark({ house, uid }: { house: HouseSession; uid: string | undefined }) {
  const text = house.off.value.who.get(uid ?? '');
  return text ? <em class="offm">{text}</em> : null;
}

/** The `ref` of a box somebody has just asked for. Safari heeds `autofocus` only for what a page opens with. */
export const focusNow = (el: HTMLElement | null) => el?.focus();

/**
 * Call `onClose` on a press outside `keep` (a ref'd element, or a selector for several) while `active`.
 * Registered a tick later so the press that opened the popup does not close it.
 */
export function useOutsideClose(active: boolean, onClose: () => void, keep: { current: Element | null } | string) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!active) return;
    const down = (e: Event) => {
      const el = e.target as Element | null;
      const inside = typeof keep === 'string' ? !!el?.closest?.(keep) : !!keep.current?.contains(el);
      if (!inside) close.current();
    };
    const t = setTimeout(() => document.addEventListener('pointerdown', down, true), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', down, true);
    };
  }, [active]);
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

const openDialogs: HTMLElement[] = [];

export function trapTab(el: HTMLElement, e: KeyboardEvent) {
  const controls = Array.from(
    el.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex], [contenteditable]'),
  ).filter(
    (c) =>
      c.tabIndex >= 0 &&
      !c.matches(':disabled, [type="hidden"]') &&
      !c.closest('[hidden], [inert]') &&
      (c.checkVisibility?.({ visibilityProperty: true }) ?? true),
  );
  const active = document.activeElement;
  const first = controls[0];
  const last = controls.at(-1);
  if (!first || active === el || !el.contains(active) || active === (e.shiftKey ? first : last)) {
    e.preventDefault();
    ((e.shiftKey ? last : first) ?? el).focus();
  }
}

/** The full-screen frame of a house nav group: one slim bar (group name, section switch, close) over the section. */
export type Panel = {
  title: string;
  tabs: { id: string; label: string; icon: string; badge?: number; ok?: boolean }[];
  tab: string;
  pick: (id: string) => void;
  /** True after the switch was used, so focus stays on it in the next section. */
  switched: boolean;
};
export const PanelContext = createContext<Panel | null>(null);

const count = (tab: Panel['tabs'][number]) => !!tab.badge && <i class={`nbadge${tab.ok ? ' ok' : ''}`}>{tab.badge}</i>;

/** A segmented switch; on a phone it folds into one button with a popover. */
function PanelSwitch({ panel }: { panel: Panel }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  const now = panel.tabs.find((tab) => tab.id === panel.tab)!;
  return (
    <>
      <div class="tabs p-seg" role="tablist" aria-label={panel.title}>
        {panel.tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            tabIndex={tab === now ? 0 : -1}
            aria-selected={tab === now}
            data-initial-focus={(panel.switched && tab === now) || undefined}
            onClick={() => panel.pick(tab.id)}
          >
            {tab.label}
            {count(tab)}
          </button>
        ))}
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: only catches Escape from the menu inside */}
      <div
        class="p-pop"
        ref={box}
        onKeyDown={(e) => {
          if (!open || e.key !== 'Escape') return;
          e.preventDefault();
          setOpen(false);
        }}
      >
        <button type="button" class="btn sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          {now.label}
          <span aria-hidden="true">▾</span>
        </button>
        {open && (
          <div class="prow-menu" role="menu">
            {panel.tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                class="pm-it"
                role="menuitemradio"
                aria-checked={tab === now}
                onClick={() => {
                  setOpen(false);
                  if (tab !== now) panel.pick(tab.id);
                }}
              >
                <Icon name={tab.icon} />
                <span>{tab.label}</span>
                {count(tab)}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/** What every dialog does: it takes the focus, keeps Tab inside, closes on Escape and gives the focus back. */
export function useDialog(dialog: { current: HTMLElement | null }, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  // Only the topmost dialog handles keys. Restore the previous dialog's focus on return.
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!open || !el) return;
    const back = document.activeElement as HTMLElement | null;
    openDialogs.push(el);
    (el.querySelector<HTMLElement>('[data-initial-focus]') ?? el).focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || openDialogs.at(-1) !== el) return;
      if (e.key === 'Tab') trapTab(el, e);
      const active = document.activeElement;
      if (!e.altKey && !e.ctrlKey && !e.metaKey && active?.matches('[role="tab"]') && el.contains(active)) {
        const tabs = Array.from(active.parentElement!.querySelectorAll<HTMLElement>(':scope > [role="tab"]:enabled'));
        const i = tabs.indexOf(active as HTMLElement);
        const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (i >= 0 && next !== undefined) {
          e.preventDefault();
          const tab = tabs[(next + tabs.length) % tabs.length]!;
          tab.focus();
          tab.click();
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      }
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      const top = openDialogs.at(-1) === el;
      openDialogs.splice(openDialogs.indexOf(el), 1);
      if (top && back?.isConnected) back.focus?.({ preventScroll: true });
    };
  }, [open]);
}

export function Modal(props: {
  open: boolean;
  onClose: () => void;
  /** The tile before the title. Left out, the header is the title over the picture. */
  icon?: string;
  /** A back arrow before the tile: the step before this one (a dialog that is one step of several). */
  back?: () => void;
  title: string;
  sub?: string;
  size?: 'sm' | 'md' | '';
  /** On phones the dialog rises from the bottom edge like a sheet. */
  sheet?: boolean;
  children: ComponentChildren;
  label?: string;
  /** A section of a nav group: full screen under the group's bar when a PanelContext is around. */
  panel?: boolean;
  /** Extra controls in the panel's bar: after the switch, and before the close button. */
  barStart?: ComponentChildren;
  barEnd?: ComponentChildren;
  /** The manual card about this window: a "?" beside the close button. */
  help?: string;
}) {
  const group = useContext(PanelContext);
  const panel = props.panel ? group : null;
  const dialog = useRef<HTMLDivElement>(null);
  useDialog(dialog, props.open, props.onClose);
  if (!props.open) return null;
  return (
    // Clicking the dimmed backdrop closes the dialog; Escape does the same for keyboard users (see effect above).
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop is not a control
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape handler covers keyboard users
    <div
      class={`modal-wrap ${panel ? 'full' : props.sheet ? 'sheet' : ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        class={`modal px ${props.size ? `modal-${props.size}` : ''} ${!panel && props.sheet ? 'sheet' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={props.label ?? props.title}
      >
        {panel ? (
          <header class="p-bar">
            <h2>{panel.title}</h2>
            {panel.tabs.length > 1 ? <PanelSwitch panel={panel} /> : <p>{props.sub}</p>}
            {props.barStart}
            <span class="p-gap" />
            {props.barEnd}
            {props.help && <HelpButton at={props.help} />}
            <button
              type="button"
              class="icon-btn p-close"
              lang={language.value}
              aria-label={t('ปิด', 'Close')}
              onClick={props.onClose}
            >
              <Icon name="close" />
            </button>
          </header>
        ) : (
          <header class="m-head">
            <img
              class="m-scene"
              src={mode.value === 'night' ? '/icons/welcome-night.png' : '/icons/welcome-garden.png'}
              width={800}
              height={220}
              alt=""
            />
            {props.back && (
              <button
                type="button"
                class="icon-btn m-back"
                lang={language.value}
                aria-label={t('ย้อนกลับ', 'Back')}
                onClick={props.back}
              >
                <Icon name="back" />
              </button>
            )}
            {props.icon && (
              <span class="m-ico">
                <Icon name={props.icon} />
              </span>
            )}
            <div>
              <h2>{props.title}</h2>
              {props.sub && <p>{props.sub}</p>}
            </div>
            {props.help && <HelpButton at={props.help} />}
            <button
              type="button"
              class="icon-btn"
              lang={language.value}
              aria-label={t('ปิด', 'Close')}
              onClick={props.onClose}
            >
              <Icon name="close" />
            </button>
          </header>
        )}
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
  disabled?: boolean;
  class?: string;
  /** Spoken name while the visible label is short (the confirm text names itself once armed). */
  aria?: string;
  icon?: string;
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
      disabled={props.disabled}
      aria-label={armed ? undefined : props.aria}
      onClick={() => {
        if (armed) {
          setArmed(false);
          props.onConfirm();
        } else setArmed(true);
      }}
    >
      {!armed && props.icon && <Icon name={props.icon} />}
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
    if (!stream) return;
    const play = () => void v.play().catch(() => undefined);
    play();

    // WebKit may pause autoplay while the tab is hidden or the first camera frame is still pending.
    const doc = v.ownerDocument;
    const tracks = stream.getVideoTracks();
    const resume = () => {
      if (doc.visibilityState !== 'visible' || !v.isConnected || v.srcObject !== stream) return;
      if (v.autoplay && v.muted && v.paused && stream.active) play();
    };
    doc.addEventListener('visibilitychange', resume);
    for (const track of tracks) track.addEventListener('unmute', resume);
    return () => {
      doc.removeEventListener('visibilitychange', resume);
      for (const track of tracks) track.removeEventListener('unmute', resume);
    };
  }, [stream]);
  return <video ref={ref} class={cls} muted={muted} playsInline autoPlay />;
}

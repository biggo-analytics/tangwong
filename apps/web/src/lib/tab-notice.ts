import { type CallWhat, callKey, callText, callWaits, PUSH_MUTE } from '@tangwong/protocol';
import { plain } from './markdown';
import { type CallKind, tellNativeCall } from './native-call';
import { pushAsked, pushMuted } from './push';
import { isNativeApp } from './standalone';

/*
 * A system notification from the page itself. The house sends a Web Push only while its person has no open socket, so a
 * tab left open behind another tab or app would otherwise only make a sound. Title, text, tag and address are the ones
 * the push for the same message would carry (ADR 0019): a repeat, or a real push, replaces it.
 */

export type HeardChat = {
  uid: string;
  name: string;
  text: string;
  parent?: number;
  /** A picture or a file has no words of its own: its text is the file name, which the notice does not show. */
  file?: { type: string };
} & ({ kind: 'dm' } | { kind: 'room'; ch: number; room: string; group: boolean; mention: boolean });

/** Somebody wants me now: a call, a knock or an invitation (it names the person and what they did, no text). */
export interface HeardCall {
  kind: 'call';
  what: CallWhat;
  uid: string;
  name: string;
}

export const callClock = (at: number) =>
  new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });

export const callTag = (house: string, what: CallWhat, uid: string) => `${house}:${callKey(what, uid)}`;

export interface NoticeState {
  /** The page is on screen and has the keyboard focus. */
  focused: boolean;
  permission: NotificationPermission;
  /** Notifications are turned on for this house on this browser. */
  on: boolean;
  /** The PUSH_MUTE bits this browser chose for this house. */
  muted: number;
  /** Do not disturb, or focus mode: the message makes no sound. */
  quiet: boolean;
}

export interface TabNotice {
  title: string;
  body: string;
  tag: string;
  url: string;
  /** A call that is still waiting: ring again for a repeat, and stay on a desktop's screen until touched. */
  waits?: boolean;
}

/** The same length as the server's message preview. */
const PREVIEW = 80;
/** What a notice says for a message: its words, or for a shared picture or file just that. */
function said(m: HeardChat): string {
  if (m.file) return m.file.type.startsWith('image/') ? 'ส่งรูป' : 'ส่งไฟล์';
  return preview(m.text);
}
function preview(text: string): string {
  const chars = [...plain(text).replace(/\s+/g, ' ').trim()];
  return chars.length > PREVIEW ? `${chars.slice(0, PREVIEW - 1).join('')}…` : chars.join('');
}

export function tabNotice(
  house: { id: string; name: string },
  m: HeardChat | HeardCall,
  s: NoticeState,
): TabNotice | null {
  if (s.focused || s.quiet || !s.on || s.permission !== 'granted') return null;
  let key: string;
  let bit: number;
  let body: string;
  let query = '';
  let title = house.name;
  let waits = false;
  if (m.kind === 'call') {
    const invite = m.what === 'game' || m.what === 'group';
    key = callKey(m.what, m.uid);
    bit = invite ? PUSH_MUTE.invites : PUSH_MUTE.calls;
    [title, body] = callText(m.what, m.name, house.name, callClock(Date.now()));
    waits = callWaits(m.what);
  } else if (m.kind === 'dm') {
    key = `d:${m.uid}`;
    bit = PUSH_MUTE.direct;
    body = m.file
      ? `${m.name} ${m.file.type.startsWith('image/') ? 'ส่งรูปส่วนตัว' : 'ส่งไฟล์ส่วนตัว'}`
      : `${m.name} ส่งข้อความส่วนตัว: ${preview(m.text)}`;
  } else if (m.mention) {
    key = m.parent ? `t:${m.parent}` : `m:${m.ch}:${m.uid}`;
    bit = PUSH_MUTE.activity;
    body = `${m.name} กล่าวถึงคุณ: ${said(m)}`;
  } else if (m.group) {
    key = `g:${m.ch}`;
    bit = PUSH_MUTE.direct;
    body = `${m.name}: ${said(m)}`;
    query = `?ch=${m.ch}`;
  } else {
    key = `r:${m.ch}`;
    bit = PUSH_MUTE.rooms;
    body = `ห้อง ${m.room} · ${m.name}: ${said(m)}`;
    query = `?ch=${m.ch}`;
  }
  if (s.muted & bit) return null;
  const hidden = (s.muted & PUSH_MUTE.preview) !== 0;
  return {
    title: hidden ? 'ตั้งวง' : title,
    body: hidden ? 'มีการแจ้งเตือนใหม่' : body,
    tag: `${house.id}:${key}`,
    url: `/h/${house.id}${query}`,
    ...(waits && { waits }),
  };
}

// 'answered' only travels as a push: there is nothing to tell the app then
const NATIVE_KIND: Partial<Record<HeardCall['what'], CallKind>> = {
  talk: 'call',
  poke: 'poke',
  knock: 'knock',
  'room-knock': 'knock',
  'meet-knock': 'knock',
  missed: 'missed',
  game: 'invite',
  group: 'invite',
};

const pageFocused = () => document.visibilityState === 'visible' && document.hasFocus();

/** The Mac and Windows apps have no Web Push: a call behind another window is handed to the app itself. */
function tellApp(house: { id: string }, m: HeardCall, quiet: boolean): void {
  const invite = m.what === 'game' || m.what === 'group';
  const muted = pushMuted(house.id);
  if (quiet || pageFocused() || muted & (invite ? PUSH_MUTE.invites : PUSH_MUTE.calls)) return;
  const kind = NATIVE_KIND[m.what];
  if (kind) tellNativeCall({ kind, who: muted & PUSH_MUTE.preview ? 'ตั้งวง' : m.name, at: Date.now() });
}

/** Show it through the service worker, whose click handler brings the house forward. Never throws. */
export function showTabNotice(house: { id: string; name: string }, m: HeardChat | HeardCall, quiet: boolean): void {
  if (isNativeApp()) {
    if (m.kind === 'call') tellApp(house, m, quiet);
    return;
  }
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) return;
  const notice = tabNotice(house, m, {
    focused: pageFocused(),
    permission: Notification.permission,
    on: pushAsked(house.id),
    muted: pushMuted(house.id),
    quiet,
  });
  if (!notice) return;
  const { title, body, tag, url, waits } = notice;
  // renotify is in browsers but not in the DOM typings: a later message under the same tag alerts again
  const data = { url, ...(waits && { wait: true }) };
  const options = { body, tag, renotify: true, lang: 'th', icon: '/icons/icon-192.png', data };
  const extra = waits ? { requireInteraction: !!globalThis.matchMedia?.('(pointer: fine)').matches } : {};
  void navigator.serviceWorker.ready
    .then((reg) => reg.showNotification(title, { ...options, ...extra } as NotificationOptions))
    .catch(() => undefined);
}

/** The call or invitation was answered here: take its notification away. Never throws. */
export function closeTabNotice(tag: string): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.ready
    .then(async (reg) => {
      for (const n of (await reg.getNotifications?.({ tag })) ?? []) n.close();
    })
    .catch(() => undefined);
}

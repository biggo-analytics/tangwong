/**
 * "ระหว่างที่คุณไม่อยู่": what happened in a house since this device last saw it, built only from what the house already
 * sends on welcome plus a tiny snapshot kept on this device (comment counts of my notes and which notes were pinned).
 * Nothing about it is sent anywhere, and no one else's visit time is read: it is my own last-seen time.
 */

import { signal } from '@preact/signals';
import type { ActItem, HouseEvent, Note, VoteView } from '@tangwong/protocol';
import type { NoticeTarget } from './notices';
import { storeGet, storeSet } from './util';

/** Away for longer than this and the card shows (when something happened). */
export const AWAY_MIN_MS = 3 * 3_600_000;
/** Events that start within this long from now are "upcoming". */
export const AWAY_SOON_MS = 48 * 3_600_000;

export type AwayTarget = NoticeTarget | { k: 'tab'; tab: string };
export interface AwayRow {
  key: string;
  /** Icon name and tile tone (the same tones as the bell). */
  icon: string;
  tone: 'sky' | 'lav' | 'peach' | 'mint';
  title: string;
  sub: string;
  /** Where a tap goes (none: a plain line). */
  target?: AwayTarget;
  /** About me (a mention, a comment on my note): these come first. */
  mine: boolean;
}

/** What this device remembers when it leaves: comment counts of my notes, and the notes that were pinned. */
export interface AwaySnap {
  comments: Record<number, number>;
  pinned: number[];
}

export const snapKey = (uid: string, house: string) => `tw-away-snap-${uid}-${house}`;
export const readSnap = (uid: string, house: string): AwaySnap | null => {
  const s = storeGet<Partial<AwaySnap> | null>(snapKey(uid, house), null);
  return s && typeof s === 'object' && s.comments && Array.isArray(s.pinned) ? (s as AwaySnap) : null;
};
export const snapOf = (uid: string, notes: readonly Note[]): AwaySnap => ({
  comments: Object.fromEntries(notes.filter((n) => n.uid === uid).map((n) => [n.id, n.comments ?? 0])),
  pinned: notes.filter((n) => n.pinned).map((n) => n.id),
});
export const writeSnap = (uid: string, house: string, notes: readonly Note[]) =>
  storeSet(snapKey(uid, house), snapOf(uid, notes));

export interface AwayInput {
  uid: string;
  now: number;
  since: number;
  act: readonly ActItem[];
  notes: readonly Note[];
  votes: readonly VoteView[];
  events: readonly HouseEvent[];
  snap: AwaySnap | null;
  /** Formats a time for a row ("พรุ่งนี้ 12:00"). */
  when: (at: number) => string;
}

const names = (list: string[], max = 2) => {
  const uniq = [...new Set(list.filter(Boolean))];
  return uniq.length > max ? `${uniq.slice(0, max).join(' ')} และอีก ${uniq.length - max} คน` : uniq.join(' ');
};
const short = (s: string, n = 28) => (s.length > n ? `${s.slice(0, n)}…` : s);
const convTarget = (a: ActItem): NoticeTarget => ({
  k: 'conv',
  ...(a.with !== undefined ? { dm: a.with } : { ch: a.ch ?? 0 }),
  id: a.msg.id,
});

/** The rows of the card, my own first. Empty when nothing happened (then no card is shown). */
export function awayRows(i: AwayInput): AwayRow[] {
  const rows: AwayRow[] = [];
  const mentions = i.act.filter((a) => a.type === 'mention' && !a.read && a.at > i.since);
  const first = mentions[0];
  if (first)
    rows.push({
      key: 'mention',
      icon: 'at',
      tone: 'lav',
      mine: true,
      title: `มีคน @ ถึงคุณ ${mentions.length} ครั้ง`,
      sub: names(mentions.map((a) => (a.msg.uid === a.actor ? a.msg.name : ''))),
      target: convTarget(first),
    });
  const replies = i.act.filter((a) => a.type === 'reply' && !a.read && a.at > i.since);
  const reply = replies[0];
  if (reply)
    rows.push({
      key: 'reply',
      icon: 'reply',
      tone: 'lav',
      mine: true,
      title: `ตอบในเธรดที่คุณติดตาม ${replies.length}`,
      sub: names(replies.map((a) => (a.msg.uid === a.actor ? a.msg.name : ''))),
      target: convTarget(reply),
    });
  // comments on my notes: how many more than when this device left (unknown on the first visit after this feature)
  if (i.snap) {
    const grown = i.notes
      .filter((n) => n.uid === i.uid && (n.comments ?? 0) > (i.snap?.comments[n.id] ?? 0))
      .map((n) => ({ n, more: (n.comments ?? 0) - (i.snap?.comments[n.id] ?? 0) }));
    const top = grown[0];
    if (top)
      rows.push({
        key: 'comments',
        icon: 'chat',
        tone: 'peach',
        mine: true,
        title: `ความคิดเห็นในโน้ตของคุณ ${grown.reduce((s, g) => s + g.more, 0)}`,
        sub: `"${short(top.n.text)}"`,
        target: { k: 'note', id: top.n.id },
      });
  }
  const open = i.votes.filter((v) => v.closedAt === undefined && v.closeAt > i.now && !voted(v));
  const soonest = [...open].sort((a, b) => a.closeAt - b.closeAt)[0];
  if (soonest)
    rows.push({
      key: 'votes',
      icon: 'poll',
      tone: 'sky',
      mine: false,
      title: `รอคุณโหวต ${open.length} รายการ`,
      sub: `"${short(soonest.title)}" · ปิด ${i.when(soonest.closeAt)}`,
      target: { k: 'tab', tab: 'poll' },
    });
  const soon = i.events
    .filter((e) => e.at > i.now && e.at <= i.now + AWAY_SOON_MS && e.rsvp[i.uid] !== 'no')
    .sort((a, b) => a.at - b.at);
  const ev = soon[0];
  if (ev)
    rows.push({
      key: 'events',
      icon: 'calendar',
      tone: 'mint',
      mine: false,
      title: soon.length > 1 ? `นัดวงใน 2 วันนี้ ${soon.length} นัด` : `นัดวง ${i.when(ev.at)}`,
      sub: `"${short(ev.note || 'นัดวง')}" · ไป ${Object.values(ev.rsvp).filter((r) => r === 'yes').length} คน`,
      target: { k: 'events', id: ev.id },
    });
  const fresh = i.notes.filter((n) => n.uid !== i.uid && n.at > i.since);
  const pinned = i.snap ? i.notes.filter((n) => n.pinned && !i.snap?.pinned.includes(n.id)) : [];
  const newest = fresh[0] ?? pinned[0];
  if (newest) {
    const pics = fresh.filter((n) => n.pics?.length).length;
    const parts = [
      pics ? `มีรูป ${pics}` : '',
      pinned.length ? `ปักหมุดใหม่ ${pinned.length}` : '',
      fresh.length === 1 ? `"${short(newest.text)}"` : '',
    ].filter(Boolean);
    rows.push({
      key: 'notes',
      icon: 'note',
      tone: 'peach',
      mine: false,
      title: fresh.length ? `โน้ตใหม่บนบอร์ด ${fresh.length}` : `ปักหมุดใหม่บนบอร์ด ${pinned.length}`,
      sub: parts.join(' · '),
      target: { k: 'note', id: newest.id },
    });
  }
  return rows;
}

/** Whether I have already answered a vote (picked an option, or signed up); a question box has nothing to answer. */
function voted(v: VoteView): boolean {
  if (v.type === 'choice') return v.options.some((o) => o.voted);
  if (v.type === 'signup') return v.joined;
  return true;
}

/** Show the card now? Only after a real absence on a device that has been here before. */
export const awayDue = (since: number, now: number) => since > 0 && now - since > AWAY_MIN_MS;

/** The last card built for this visit, so the bell can open it again. */
export const awayCard = signal<{ house: string; since: number; rows: AwayRow[] } | null>(null);
/** Whether the card is on screen. */
export const awayOpen = signal(false);

const DAY = 86_400_000;
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
/** "วันนี้ 12:00", "พรุ่งนี้ 20:00", "เมื่อวาน 18:20" or the date, in this device's time. */
export function whenText(at: number, now: number): string {
  const diff = Math.round((startOfDay(at) - startOfDay(now)) / DAY);
  const clock = new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
  const day =
    diff === 0
      ? 'วันนี้'
      : diff === 1
        ? 'พรุ่งนี้'
        : diff === -1
          ? 'เมื่อวาน'
          : new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
  return `${day} ${clock}`;
}

/** "เมื่อวาน 18:20 · 14 ชั่วโมงก่อน" */
export function awaySince(since: number, now: number): string {
  const h = Math.floor((now - since) / 3_600_000);
  const away = h >= 48 ? `${Math.floor(h / 24)} วันก่อน` : `${h} ชั่วโมงก่อน`;
  return `${whenText(since, now)} · ${away}`;
}

/**
 * Task notices in the bell (ADR 0038). The server keeps them (`tk_notice`) and sends ids, never names or titles,
 * so this turns one into the bold name and the line under it, using the house's member names and the board's name
 * when the screen knows them.
 */
import { TK_MEET_UID, TK_RULE_UID, type TkNotice, type TkNoticeKind } from '@tangwong/protocol';
import type { NoticeTarget } from './notices';

/** What did something without a person: its name in the history, the comments and the bell. */
export const TASK_HELPERS: Record<string, string> = { [TK_MEET_UID]: 'ผู้ช่วยประชุม', [TK_RULE_UID]: 'ระบบอัตโนมัติ' };

/** The icon and the tile colour of each kind, in the bell's vocabulary. */
export const TASK_LOOK: Record<TkNoticeKind, [icon: string, tone: string]> = {
  assign: ['check', 'mint'],
  mention: ['at', 'lav'],
  due: ['clock', 'peach'],
  update: ['note', 'sky'],
};

/** What each kind is called in the settings, with a line saying when it comes. */
export const TASK_KINDS: readonly [kind: TkNoticeKind, label: string, hint: string][] = [
  ['assign', 'มอบหมายงานให้ฉัน', 'มีคนมอบหมายการ์ดหรือรายการเช็กลิสต์ให้คุณ'],
  ['mention', 'กล่าวถึงฉันในงาน', 'มีคนพิมพ์ @ชื่อคุณในความคิดเห็นของการ์ด'],
  ['due', 'งานใกล้ครบกำหนด', 'การ์ดหรือรายการของคุณจะครบกำหนดภายใน 24 ชั่วโมง'],
  ['update', 'การ์ดที่ติดตามมีความเคลื่อนไหว', 'มีคนแก้ไข ย้าย หรือแสดงความคิดเห็นในการ์ดที่คุณติดตาม'],
];

const WHAT: Record<TkNoticeKind, string> = {
  assign: 'มอบหมายงานให้คุณ',
  mention: 'กล่าวถึงคุณในความคิดเห็น',
  due: 'งานของคุณใกล้ครบกำหนด',
  update: 'อัปเดตการ์ดที่คุณติดตาม',
};

/**
 * Bold line first, then the line under it. A notice with a known person or helper starts with the name; the board's
 * name (when known) ends the second line. A checklist item says so.
 */
export function taskNoticeLines(n: TkNotice, who: string | undefined, board: string | undefined): [string, string] {
  const rest = n.kind === 'assign' && n.item !== undefined ? 'มอบหมายรายการเช็กลิสต์ให้คุณ' : WHAT[n.kind];
  // a due notice is the system's, not a person's: one bold line
  if (n.kind === 'due') return [rest, board ?? ''];
  const name = who ?? TASK_HELPERS[n.actor] ?? 'มีคน';
  return [name, board ? `${rest} · ${board}` : rest];
}

/** Where a click goes: the board and the card. */
export const taskNoticeTarget = (n: TkNotice): NoticeTarget => ({ k: 'task', board: n.board, card: n.card });

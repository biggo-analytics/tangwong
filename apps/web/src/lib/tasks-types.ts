/* Mirror of the server-to-client task types in packages/protocol/src/tasks.ts (feat/tasks-server, ADR 0038).
 * When that lands on main, delete this file and import from '@tangwong/protocol' instead. */
export type TkFieldValue = string | number | boolean;
export type TkRole = 'admin' | 'member';

/** A board as listed: enough to draw the picker. */
export interface TkBoardSummary {
  id: number;
  name: string;
  color: string;
  vis: 'members' | 'house';
  tpl: boolean;
  /** My role, or null when I can see it (house board) but have not joined. */
  role: TkRole | null;
  members: number;
  cards: number;
  watch: boolean;
}
export type TkMember = {
  uid: string;
  role: TkRole;
};
export interface TkList {
  id: number;
  board: number;
  name: string;
  pos: string;
  /** Set (time) while archived. */
  arch?: number;
}
export type TkLabel = {
  id: number;
  board: number;
  name: string;
  color: string;
};
export interface TkField {
  id: number;
  board: number;
  name: string;
  type: TkFieldType;
  opts: string[];
  front: boolean;
  pos: string;
}
/** A card as drawn on a board (its face): everything but the long parts. */
export interface TkCard {
  id: number;
  board: number;
  list: number;
  title: string;
  pos: string;
  who: string[];
  lbs: number[];
  start: string;
  due: string;
  dueTime?: string;
  rem?: string;
  rep?: string;
  done: boolean;
  hasDesc: boolean;
  /** Checklist items done and in all. */
  ck: [number, number];
  com: number;
  att: string[];
  cover: { type: 'img' | 'color'; val: string; size: 'half' | 'full' } | null;
  tpl: boolean;
  /** Set (time) while archived. */
  arch?: number;
  by?: string;
  created: number;
  active: number;
  vals: Record<string, TkFieldValue>;
}
export interface TkItem {
  id: number;
  check: number;
  text: string;
  done: boolean;
  who?: string;
  due?: string;
  pos: string;
}
export type TkChecklist = {
  id: number;
  card: number;
  title: string;
  pos: string;
};
export interface TkComment {
  id: number;
  card: number;
  /** Empty when the author has gone. */
  uid: string;
  text: string;
  att: string[];
  at: number;
  edited?: boolean;
  rx: Record<string, string[]>;
}
/** One line of history: the actor and what happened, as ids and values, never names. */
export interface TkLogEntry {
  id: number;
  board: number;
  card?: number;
  uid: string;
  kind: string;
  data: Record<string, unknown>;
  at: number;
}
export type TkNoticeKind = 'assign' | 'mention' | 'due' | 'update';
export interface TkNotice {
  id: number;
  kind: TkNoticeKind;
  board: number;
  card: number;
  /** For `assign`: 'item' when it was a checklist item. */
  item?: number;
  actor: string;
  at: number;
  read: boolean;
}

/** SpaceDO to client. */
export type TaskServerMsg =
  | { v: 1; t: 'tk.boards'; boards: TkBoardSummary[] }
  | {
      v: 1;
      t: 'tk.board';
      board: TkBoardSummary;
      members: TkMember[];
      lists: TkList[];
      cards: TkCard[];
      labels: TkLabel[];
      fields: TkField[];
      /** Card ids I watch on this board. */
      watching: number[];
      /** Templates on this board (cards with `tpl`), kept apart from the lists. */
      templates: TkCard[];
    }
  | { v: 1; t: 'tk.members'; board: number; members: TkMember[] }
  | { v: 1; t: 'tk.list'; list: TkList }
  | { v: 1; t: 'tk.card'; card: TkCard }
  | { v: 1; t: 'tk.label'; label: TkLabel }
  | { v: 1; t: 'tk.field'; field: TkField }
  | { v: 1; t: 'tk.gone'; kind: 'board' | 'list' | 'card' | 'label' | 'field'; id: number; board?: number }
  | {
      v: 1;
      t: 'tk.detail';
      card: number;
      desc: string;
      checks: TkChecklist[];
      items: TkItem[];
      comments: TkComment[];
      comTotal: number;
      log: TkLogEntry[];
      watching: boolean;
    }
  | { v: 1; t: 'tk.archived'; board: number; lists: TkList[]; cards: TkCard[] }
  | { v: 1; t: 'tk.found'; q: string; hits: TkCard[] }
  | { v: 1; t: 'tk.notices'; items: TkNotice[]; unread: number; fresh?: TkNotice[]; off: TkNoticeKind[] };

export type TkFieldType = 'text' | 'number' | 'date' | 'check' | 'drop';

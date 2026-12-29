/**
 * Task boards: the view-model the screens draw, built from the server's data in `TaskStore` (ADR 0038). The shapes
 * are the ones the screens grew up with (string ids, `col` for a list, names for people are resolved from the
 * house roster); every change goes out as a `tk.*` message and comes back through the store, never edited in place.
 */
import { computed, effect, signal } from '@preact/signals';
import {
  TK_ATT_ID,
  type TkBoardSummary,
  type TkCard,
  type TkComment,
  type TkField,
  type TkFile,
  type TkLogEntry,
} from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api } from '../../lib/api';
import type { TaskStore, TkBoardState, TkDetail } from '../../lib/tasks';
import { byPos } from '../../lib/tasks';

export const DAY = 86_400_000;
export const COLORS = [
  '#3a8fd8',
  '#9a62d6',
  '#e5484d',
  '#e9a23b',
  '#2c9d6a',
  '#e0745a',
  '#5b6472',
  '#d6458f',
  '#14a3a3',
];
/** The colours of people's initials: each carries white text at 4.5:1 or more. */
const PALETTE = ['#4a4fe0', '#b4503a', '#1f7f54', '#8a52c8', '#2f6fc4', '#c23038', '#0d7d7d', '#c23580'];

// ---- the connection to the house ----
let S: TaskStore | null = null;
/** The store in use, as a signal so what is derived from it follows a change of store. */
const current = signal<TaskStore | null>(null);
/** My uid. */
export let ME = '';
/** The people of the house (uid and name), for names and pickers. */
export const roster = signal<{ uid: string; name: string }[]>([]);
export function bind(store: TaskStore, uid: string, people: { uid: string; name: string }[]) {
  S = store;
  if (current.peek() !== store) current.value = store;
  ME = uid;
  roster.value = people;
}
export const tk = (): TaskStore => S as TaskStore;
/** Names of people who left the house but whose words stay in the open card (`tk.detail.former`). */
const former = computed(() => current.value?.detail.value?.former ?? null);
export function nameOf(uid: string): string {
  const n = roster.value.find((p) => p.uid === uid)?.name;
  if (n) return n;
  const f = former.value;
  if (!f) return 'อดีตสมาชิก';
  // in the open card: a name here means they left; no name means their data was erased
  return (uid && f[uid]) || 'ลบข้อมูลแล้ว';
}
export const people = () => roster.value.map((p) => p.uid);
const lum = (c: readonly number[]) => {
  const [r = 0, g = 0, b = 0] = c.map((v) => (v <= 10 ? v / 3294 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const chips = new Map<string, { background: string; color: string }>();
/**
 * The colours of a label or a board with text on it. A person may pick any colour, so the text is dark where dark reads
 * at 4.5:1; anywhere else it is white and the colour is deepened until white does.
 */
export const chipStyle = (color: string) => {
  let s = chips.get(color);
  if (!s) {
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
    s = { background: color, color: '#fff' };
    if (hex) {
      const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
      let rgb = [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
      const dark = [30, 33, 54];
      if ((lum(rgb) + 0.05) / (lum(dark) + 0.05) >= 4.5) s.color = '#1e2136';
      else {
        while (1.05 / (lum(rgb) + 0.05) < 4.5) rgb = rgb.map((v) => v * 0.96);
        s.background = `rgb(${rgb.map(Math.round).join(' ')})`;
      }
    }
    chips.set(color, s);
  }
  return s;
};
export const whoColor = (uid: string) => {
  let h = 0;
  for (const c of uid) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length] ?? '#5b6472';
};

/** Attachments (ADR 0041) live in the house's file store; the bytes are at `/api/houses/:id/task-files/:fid`. */
export const houseId = () => location.pathname.split('/')[2] ?? '';
export const fileUrl = (id: string | undefined) => (id ? api.taskFileUrl(houseId(), id) : '');
/** Only a picture of the card's files or a plain hex colour is drawn; whatever else is stored is left out. */
const safeCover = (c: TkCard['cover']): Cover | null =>
  c && ((c.type === 'img' && TK_ATT_ID.test(c.val)) || (c.type === 'color' && /^#[0-9a-fA-F]{3,8}$/.test(c.val)))
    ? c
    : null;
export const coverUrl = (c: { type: string; val: string }) => (c.type === 'img' ? fileUrl(c.val) : '');
/** Files I just uploaded and have not named in a card or comment yet (the open card's detail knows the others). */
export const uploaded = signal<Record<string, TkFile>>({});
/** What is known about a file: from my uploads or from the files the open card names. */
export const fileInfo = (id: string): TkFile | undefined =>
  current.value?.detail.value?.files.find((f) => f.id === id) ?? uploaded.value[id];
export const isImage = (f: { type: string } | undefined) => !!f?.type.startsWith('image/');
export type Cover = { type: 'img' | 'color'; val: string; size: 'half' | 'full' };
export type Item = { id: string; t: string; d: boolean; who?: string; due?: string; pos: string };
export type Reaction = { uid: string; emoji: string };
export type Comment = {
  id: string;
  by: string;
  t: string;
  att?: string;
  at: number;
  editedAt?: number;
  rx: Reaction[];
};
export type LogEntry = { by: string; kind: string; data?: Record<string, unknown>; at: number };
export type Field = {
  id: string;
  name: string;
  type: 'text' | 'number' | 'date' | 'check' | 'drop';
  opts: string[];
  front: boolean;
  pos: string;
};
export type FieldValue = string | number | boolean;
export type Card = {
  id: string;
  /** The list it is in. */
  col: string;
  title: string;
  pos: string;
  who: string[];
  lbs: string[];
  start: string;
  due: string;
  dueTime?: string;
  rem?: string;
  rep?: string;
  done: boolean;
  hasDesc: boolean;
  /** Checklist items done and in all, and the number of comments (the card face; the lists come with the detail). */
  ckN: [number, number];
  comN: number;
  /** The first checklist item not done yet (the card face shows it). */
  next?: { t: string; due: string };
  /** Only the card that is open has these. */
  desc: string;
  ck: Item[];
  /** The id of the card's one checklist, when it has one. */
  check?: string;
  com: Comment[];
  log: LogEntry[];
  att: string[];
  cover: Cover | null;
  createdBy: string;
  createdAt: number;
  activeAt: number;
  archivedAt?: number;
  tpl?: boolean;
  watch?: boolean;
  fields: Record<string, FieldValue>;
};
export type Label = { id: string; name: string; color: string };
export type Col = { id: string; name: string; pos: string; archivedAt?: number; collapsed?: boolean };
export type Role = 'admin' | 'member';
export type Member = { uid: string; role: Role };
export type Board = {
  id: string;
  name: string;
  color: string;
  members: Member[];
  /** My role, or null when I can see the board (a house board) but am not in it: then it is read-only. */
  role: Role | null;
  tpl: boolean;
  labels: Label[];
  cols: Col[];
  cards: Card[];
  templates: Card[];
  fields: Field[];
  view: 'board' | 'table';
  vis: 'members' | 'house';
  /** The board's content has arrived (a board in the list is only a summary until it is opened). */
  loaded: boolean;
  count: number;
  /** How many people are in the board (the list itself comes when it is opened). */
  nMembers: number;
  watch: boolean;
  archive?: { cols: Col[]; cards: Card[] };
};
export type Filter = {
  q: string;
  who: string[];
  noWho: boolean;
  lbs: string[];
  noLb: boolean;
  due: string[];
  status: '' | 'done' | 'open';
  act: '' | 'w1' | 'w2' | 'w4' | 'idle';
  mode: 'any' | 'all';
};
export const NO_FILTER: Filter = {
  q: '',
  who: [],
  noWho: false,
  lbs: [],
  noLb: false,
  due: [],
  status: '',
  act: '',
  mode: 'any',
};

// ---- mapping ----
const sid = (n: number) => String(n);
function mapCard(c: TkCard, st: TkBoardState | undefined): Card {
  return {
    id: sid(c.id),
    col: sid(c.list),
    title: c.title,
    pos: c.pos,
    who: c.who,
    lbs: c.lbs.map(sid),
    start: c.start,
    due: c.due,
    ...(c.dueTime ? { dueTime: c.dueTime } : {}),
    ...(c.rem ? { rem: c.rem } : {}),
    ...(c.rep ? { rep: c.rep } : {}),
    done: c.done,
    hasDesc: c.hasDesc,
    ckN: c.ck,
    comN: c.com,
    ...(c.next ? { next: c.next } : {}),
    desc: '',
    ck: [],
    com: [],
    log: [],
    att: c.att,
    cover: safeCover(c.cover),
    createdBy: c.by ?? '',
    createdAt: c.created,
    activeAt: c.active,
    ...(c.arch ? { archivedAt: c.arch } : {}),
    ...(c.tpl ? { tpl: true } : {}),
    watch: !!st?.watching.includes(c.id),
    fields: c.vals,
  };
}
const mapField = (f: TkField): Field => ({
  id: sid(f.id),
  name: f.name,
  type: f.type,
  opts: f.opts,
  front: f.front,
  pos: f.pos,
});
const mapList = (l: { id: number; name: string; pos: string; arch?: number }): Col => ({
  id: sid(l.id),
  name: l.name,
  pos: l.pos,
  ...(l.arch ? { archivedAt: l.arch } : {}),
});
/** Screen-only choices, not kept on the server: the table view and folded columns. */
export const views = signal<Record<string, 'board' | 'table'>>({});
export const folded = signal<Set<string>>(new Set());

function mapBoard(sum: TkBoardSummary, st: TkBoardState | undefined): Board {
  return {
    id: sid(sum.id),
    name: sum.name,
    color: sum.color || 'linear-gradient(135deg,#e9a23b,#e0745a)',
    members: st?.members ?? [],
    role: sum.role,
    tpl: sum.tpl,
    labels: (st?.labels ?? []).map((l) => ({ id: sid(l.id), name: l.name, color: l.color })),
    cols: byPos(st?.lists ?? []).map((l) => ({
      ...mapList(l),
      ...(folded.value.has(sid(l.id)) ? { collapsed: true } : {}),
    })),
    cards: byPos(st?.cards ?? []).map((c) => mapCard(c, st)),
    templates: (st?.templates ?? []).map((c) => mapCard(c, st)),
    fields: byPos(st?.fields ?? []).map(mapField),
    view: views.value[sid(sum.id)] ?? 'board',
    vis: sum.vis,
    loaded: !!st,
    count: sum.cards,
    nMembers: sum.members,
    watch: sum.watch,
    ...(st?.archived
      ? { archive: { cols: st.archived.lists.map(mapList), cards: st.archived.cards.map((c) => mapCard(c, st)) } }
      : {}),
  };
}
export const boards = computed<Board[]>(() => {
  const t = current.value;
  if (!t) return [];
  const open = t.open.value;
  return (t.boards.value ?? []).map((s) => mapBoard(open[s.id]?.summary ?? s, open[s.id]));
});
/** Redraw a screen when the store changes (a component that reads signals skips a redraw on equal props). */
export function useRev(): number {
  const [n, set] = useState(0);
  useEffect(() => {
    let first = true;
    return effect(() => {
      const t = tk();
      void [t.boards.value, t.open.value, t.detail.value, t.found.value, views.value, folded.value, roster.value];
      if (first) first = false;
      else set((x) => x + 1);
    });
  }, []);
  return n;
}

export const findBoard = (id: string | null) => boards.value.find((b) => b.id === id);
export const labelOf = (b: Board, id: string) => b.labels.find((l) => l.id === id);
export const colName = (b: Board, id: string) => b.cols.find((c) => c.id === id)?.name ?? '';
export const memberIds = (b: Board) => b.members.map((m) => m.uid);
export const isMember = (b: Board, uid: string) => b.members.some((m) => m.uid === uid);
export const isAdmin = (b: Board, uid: string) => b.members.some((m) => m.uid === uid && m.role === 'admin');
/** Who may change what (the server checks again): members edit, admins also manage the board itself. */
export const canEdit = (b: Board) => b.role !== null;
export const canAdmin = (b: Board) => b.role === 'admin';
export const canDelete = (b: Board, k: Card) => canAdmin(b) || k.createdBy === ME;

/** The card with what only the open card has: its description, checklist, comments and history. */
export function withDetail(k: Card, d: TkDetail | null): Card {
  if (!d || sid(d.card) !== k.id) return k;
  const check = byPos(d.checks)[0];
  const items = byPos(d.items.filter((i) => !check || i.check === check.id));
  const com = (c: TkComment): Comment => ({
    id: sid(c.id),
    by: c.uid,
    t: c.text,
    ...(c.att[0] ? { att: c.att[0] } : {}),
    at: c.at,
    ...(c.edited ? { editedAt: c.at } : {}),
    rx: Object.entries(c.rx).flatMap(([emoji, uids]) => uids.map((uid) => ({ uid, emoji }))),
  });
  const lg = (e: TkLogEntry): LogEntry => ({ by: e.uid, kind: e.kind, data: e.data, at: e.at });
  return {
    ...k,
    desc: d.desc,
    ...(check ? { check: sid(check.id) } : {}),
    ck: items.map((i) => ({
      id: sid(i.id),
      t: i.text,
      d: i.done,
      ...(i.who ? { who: i.who } : {}),
      ...(i.due ? { due: i.due } : {}),
      pos: i.pos,
    })),
    com: d.comments.map(com),
    log: d.log.map(lg),
    watch: d.watching,
  };
}

/** "2 hours ago" for a time in ms. */
export function since(ms: number): string {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (m < 2) return 'เมื่อกี้';
  if (m < 60) return `${m} นาทีที่แล้ว`;
  if (m < 1440) return `${Math.round(m / 60)} ชม.ที่แล้ว`;
  if (m < 2880) return 'เมื่อวาน';
  return fmtTs(ms);
}

/** The sentence for a history row, built from its kind and values. */
export function logText(b: Board | undefined, e: LogEntry): string {
  const d = e.data ?? {};
  const col = (id: unknown) => (b ? colName(b, String(id)) : '') || '…';
  switch (e.kind) {
    case 'card.add':
      return d.from ? 'สร้างการ์ดจากเทมเพลตหรือสำเนา' : 'สร้างการ์ด';
    case 'card.move':
      return `ย้ายจาก ${col(d.from)} ไป ${col(d.to)}`;
    case 'card.field':
      return `ตั้ง ${b?.fields.find((f) => f.id === String(d.field))?.name ?? 'ฟิลด์'}`;
    case 'card.who':
      return 'เปลี่ยนคนรับผิดชอบ';
    case 'card.due':
      return `ตั้งวันครบกำหนด ${d.due ? fmt(String(d.due)) : '-'}`;
    case 'card.done':
      return 'ทำเครื่องหมายว่าเสร็จ';
    case 'card.undone':
      return 'เปิดงานใหม่';
    case 'card.rename':
      return 'เปลี่ยนชื่อการ์ด';
    case 'card.desc':
      return 'แก้รายละเอียด';
    case 'card.archive':
      return 'เก็บเข้าคลัง';
    case 'card.restore':
      return 'นำกลับจากคลัง';
    case 'check.add':
      return 'เพิ่มเช็กลิสต์';
    case 'check.del':
      return 'ลบเช็กลิสต์';
    case 'item.done':
      return 'ติ๊กรายการเช็กลิสต์';
    case 'item.undone':
      return 'เอาติ๊กรายการเช็กลิสต์ออก';
    case 'file.rename':
      return `เปลี่ยนชื่อไฟล์เป็น ${d.name ?? ''}`;
    case 'comment.add':
      return 'แสดงความคิดเห็น';
    case 'comment.del':
      return 'ลบความคิดเห็น';
    default:
      return e.kind;
  }
}

/** A person's run of the same kind of change, a few minutes apart, as one line ("แก้รายละเอียด 5 ครั้ง"). */
export interface LogGroup {
  entry: LogEntry;
  /** How many entries it stands for, and when each happened (newest first). */
  n: number;
  times: number[];
}
export function groupLog(entries: LogEntry[], gapMs = 5 * 60_000): LogGroup[] {
  const out: LogGroup[] = [];
  for (const e of [...entries].sort((a, z) => z.at - a.at)) {
    const last = out[out.length - 1];
    const prev = last?.times[last.times.length - 1];
    if (last && prev !== undefined && last.entry.by === e.by && last.entry.kind === e.kind && prev - e.at <= gapMs) {
      last.n += 1;
      last.times.push(e.at);
    } else out.push({ entry: e, n: 1, times: [e.at] });
  }
  return out;
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const fmt = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const fmtTs = (ms: number) => {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
const dueAt = (iso: string) => Date.parse(`${iso}T18:00:00`) - Date.now();
export type DueState = '' | 'done' | 'late' | 'soon';
export function dueState(k: { due: string; done: boolean }): DueState {
  if (!k.due) return '';
  if (k.done) return 'done';
  const t = dueAt(k.due);
  return t < 0 ? 'late' : t < DAY ? 'soon' : '';
}
export const itemDue = (i: Item): DueState =>
  i.due && !i.d ? (dueAt(i.due) < 0 ? 'late' : dueAt(i.due) < DAY ? 'soon' : '') : '';
/** A card is "mine" when I am on it. */
export const isMine = (k: Card) => k.who.includes(ME);

export function filterCount(f: Filter): number {
  return (
    (f.q ? 1 : 0) +
    f.who.length +
    (f.noWho ? 1 : 0) +
    f.lbs.length +
    (f.noLb ? 1 : 0) +
    f.due.length +
    (f.status ? 1 : 0) +
    (f.act ? 1 : 0)
  );
}

/** The 6 categories of the filter: words, people, labels, due date, status, activity; "any" or "all" matching. */
export function visible(k: Card, f: Filter): boolean {
  const all = f.mode === 'all';
  const pass = (hits: boolean[]) => (all ? hits.every(Boolean) : hits.some(Boolean));
  if (f.q) {
    const ws = f.q.split(/\s+/).filter(Boolean);
    if (!ws.some((w) => k.title.includes(w))) return false;
  }
  if (f.who.length || f.noWho) {
    const hits = f.who.map((w) => k.who.includes(w));
    if (f.noWho) hits.push(!k.who.length);
    if (!pass(hits)) return false;
  }
  if (f.lbs.length || f.noLb) {
    const hits = f.lbs.map((l) => k.lbs.includes(l));
    if (f.noLb) hits.push(!k.lbs.length);
    if (!pass(hits)) return false;
  }
  if (f.due.length) {
    const t = k.due ? dueAt(k.due) : null;
    const m: Record<string, boolean> = {
      late: t !== null && t < 0 && !k.done,
      day: t !== null && t >= 0 && t < DAY,
      week: t !== null && t >= 0 && t < 7 * DAY,
      month: t !== null && t >= 0 && t < 31 * DAY,
      none: !k.due,
    };
    if (!pass(f.due.map((x) => !!m[x]))) return false;
  }
  if (f.status === 'done' && !k.done) return false;
  if (f.status === 'open' && k.done) return false;
  if (f.act) {
    const age = Date.now() - k.activeAt;
    if (f.act === 'w1' && age > 7 * DAY) return false;
    if (f.act === 'w2' && age > 14 * DAY) return false;
    if (f.act === 'w4' && age > 28 * DAY) return false;
    if (f.act === 'idle' && age <= 28 * DAY) return false;
  }
  return true;
}

export type Hit = { bb: Board; c: Card };
/** The cards the server found for the last search, with the board each belongs to. */
export function hits(): Hit[] {
  const f = tk().found.value;
  if (!f) return [];
  const bs = boards.value;
  return f.hits.flatMap((c) => {
    const bb = bs.find((x) => x.id === sid(c.board));
    return bb ? [{ bb, c: mapCard(c, tk().open.value[c.board]) }] : [];
  });
}

/** A list of new cards is told where to land by the neighbour before it (null = first, left out = last). */
export function afterOf(
  cards: Card[],
  dragged: string,
  target: string | null,
  after: boolean,
): string | null | undefined {
  const rest = cards.filter((c) => c.id !== dragged);
  if (!target) return rest.length ? (rest.at(-1) as Card).id : null;
  const i = rest.findIndex((c) => c.id === target);
  if (i < 0) return undefined;
  const at = after ? i : i - 1;
  return at < 0 ? null : (rest[at] as Card).id;
}
/** Move a card to a list, after the card `after` (null = top of the list). */
export function placeCard(b: Board, id: string, col: string, target: string | null, after: boolean) {
  if (id === target) return;
  const inCol = b.cards.filter((c) => c.col === col);
  const a = afterOf(inCol, id, target, after);
  tk().send({
    t: 'tk.card.move',
    id: Number(id),
    list: Number(col),
    ...(a === undefined ? {} : { after: a === null ? null : Number(a) }),
  });
}

/** The first lists a new board starts with. */
export const BOARD_SETS: Record<string, string[]> = {
  s0: ['รอทำ', 'กำลังทำ', 'รอตรวจ', 'เสร็จแล้ว'],
  s1: ['ไอเดีย', 'กำลังทำ', 'เสร็จแล้ว'],
  s2: [],
};

/** A mention is `<@uid>` on the wire and `@name` on the screen. */
export const toWire = (text: string) =>
  [...roster.value]
    .sort((a, b) => b.name.length - a.name.length)
    .reduce((t, p) => t.split(`@${p.name}`).join(`<@${p.uid}>`), text);
export const fromWire = (text: string) => text.replace(/<@([A-Za-z0-9_]{1,64})>/g, (_, u: string) => `@${nameOf(u)}`);

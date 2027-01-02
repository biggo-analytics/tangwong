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
  type TkLabel,
  type TkLink,
  type TkList,
  type TkLogEntry,
  type TkMirror,
  type TkProject,
  type TkRule,
  type TkSprint,
  type TkStage,
} from '@tangwong/protocol';
import { dayOf, daysBetween, dueAt, stageOf, TK_REPEATS } from '@tangwong/protocol/task-logic';
import { useEffect, useState } from 'preact/hooks';
import { api } from '../../lib/api';
import type { HouseSession } from '../../lib/house';
import { TASK_HELPERS } from '../../lib/task-notices';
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
let H: HouseSession | undefined;
export function bind(store: TaskStore, uid: string, people: { uid: string; name: string }[], house?: HouseSession) {
  S = store;
  H = house;
  if (current.peek() !== store) current.value = store;
  ME = uid;
  roster.value = people;
}
export const tk = (): TaskStore => S as TaskStore;
/** The house that the boards are in, for what its calendar knows. */
export const home = (): HouseSession => H as HouseSession;
/** Names of people who left the house but whose words stay in the open card or in the board's history. */
const former = computed(() => {
  const t = current.value;
  const card = t?.detail.value?.former;
  const board = t?.activity.value?.former;
  return card || board ? { ...board, ...card } : null;
});
export const isHelper = (uid: string) => Object.hasOwn(TASK_HELPERS, uid);
export function nameOf(uid: string): string {
  const n = roster.value.find((p) => p.uid === uid)?.name ?? TASK_HELPERS[uid];
  if (n) return n;
  const f = former.value;
  if (!f) return 'อดีตสมาชิก';
  // in the open card and the history: a name here means they left; no name means their data was erased
  return (uid && f[uid]) || 'ลบข้อมูลแล้ว';
}
export const people = () => roster.value.map((p) => p.uid);
const lum = (c: readonly number[]) => {
  const [r = 0, g = 0, b = 0] = c.map((v) => (v <= 10 ? v / 3294 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: readonly number[], b: readonly number[]) => {
  const [x, y] = [lum(a) + 0.05, lum(b) + 0.05];
  return Math.max(x, y) / Math.min(x, y);
};
const toward = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v + ((b[i] ?? 0) - v) * t);
const css = (c: readonly number[]) => `rgb(${c.map(Math.round).join(' ')})`;
const hexOf = (color: string) => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  const full = hex?.length === 3 ? hex.replace(/./g, '$&$&') : hex;
  return full ? [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16)) : null;
};
const once = <T>(make: (color: string) => T) => {
  const all = new Map<string, T>();
  return (color: string): T => {
    if (!all.has(color)) all.set(color, make(color));
    return all.get(color) as T;
  };
};
/**
 * The colours of a spot of a label's or a board's colour with something on it. A person may pick any colour, so the sign
 * is dark where dark reads at 4.5:1; anywhere else it is white and the colour is deepened until white does.
 */
export const chipStyle = once((color) => {
  let rgb = hexOf(color);
  if (!rgb) return { background: color, color: '#fff' };
  if (contrast(rgb, [30, 33, 54]) >= 4.5) return { background: color, color: '#1e2136' };
  while (contrast(rgb, [255, 255, 255]) < 4.5) rgb = rgb.map((v) => v * 0.96);
  return { background: css(rgb), color: '#fff' };
});
/**
 * A label: a wash of its colour with its name in the same colour, which is mixed with the ink until it reads at 4.5:1.
 * By night both are other colours; the styles take the pair they need.
 */
export const labelStyle = once((color) => {
  const rgb = hexOf(color) ?? [91, 100, 114];
  const pair = (paper: number[], ink: number[], wash: number) => {
    const ground = toward(paper, rgb, wash);
    let text: number[] = rgb;
    while (contrast(text, ground) < 4.6) text = toward(text, ink, 0.08);
    return [css(ground), css(text)];
  };
  const [day, dayInk] = pair([255, 255, 255], [30, 33, 54], 0.17);
  const [night, nightInk] = pair([28, 30, 44], [255, 255, 255], 0.3);
  return { '--lb': color, '--lb-day': day, '--lb-ink': dayInk, '--lb-night': night, '--lb-lit': nightInk };
});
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
export type CheckList = { id: string; title: string; pos: string; items: Item[] };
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
/** What makes a card a mirror (ADR 0052): the card it shows, and where that one is. */
export type Mirror = {
  /** '' when I may not see it. */
  card: string;
  board: string;
  /** The names of that board and of its column. */
  on: string;
  in: string;
  /** Its labels and the fields on its face, when they are another board's. */
  labels?: Label[];
  fields?: Field[];
  /** It is in the archive. */
  arch: boolean;
};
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
  /** Story points, the sprint it is in (the server's id) and when it was finished. */
  pts?: number;
  sprint?: number;
  doneAt?: number;
  voteN: number;
  linkN: number;
  /** Only the card that is open has these. */
  desc: string;
  checks: CheckList[];
  com: Comment[];
  /** How many comments there are in all: the newest are sent. */
  comTotal: number;
  log: LogEntry[];
  links: TkLink[];
  voters: string[];
  att: string[];
  cover: Cover | null;
  createdBy: string;
  createdAt: number;
  activeAt: number;
  archivedAt?: number;
  tpl?: boolean;
  watch?: boolean;
  fields: Record<string, FieldValue>;
  mirror?: Mirror;
};
export type Label = { id: string; name: string; color: string };
export type Col = {
  id: string;
  name: string;
  pos: string;
  archivedAt?: number;
  collapsed?: boolean;
  /** '#rrggbb' or ''. */
  color: string;
  /** The most cards it should hold; 0 = any number. */
  lim: number;
  /** What its owner said it is for, and what it is for as far as anyone can tell. */
  stage: TkStage;
  kind: TkStage;
  watch: boolean;
};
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
  /** Cards whose column is in the archive: no view shows them, but a link still opens one. */
  away: Card[];
  templates: Card[];
  fields: Field[];
  view: View;
  vis: 'members' | 'house';
  desc: string;
  closed: boolean;
  star: boolean;
  /** The project it belongs to. */
  project?: number;
  /** It works in sprints. */
  agile: boolean;
  sprints: TkSprint[];
  rules: TkRule[];
  /** The board's content has arrived (a board in the list is only a summary until it is opened). */
  loaded: boolean;
  count: number;
  /** How many of them are finished. */
  doneN: number;
  /** How many people are in the board (the list itself comes when it is opened). */
  nMembers: number;
  watch: boolean;
  archive?: { cols: Col[]; cards: Card[] };
};
export type View = 'board' | 'table' | 'calendar' | 'timeline' | 'dash';
export type Filter = {
  q: string;
  who: string[];
  noWho: boolean;
  lbs: string[];
  noLb: boolean;
  due: string[];
  status: '' | 'done' | 'open';
  act: '' | 'w1' | 'w2' | 'w4' | 'idle';
  /** '' = every card, 'in' = the sprint on the board's bar, 'out' = in no sprint. */
  sprint: '' | 'in' | 'out';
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
  sprint: '',
  mode: 'any',
};

// ---- mapping ----
const sid = (n: number) => String(n);
const mapLabel = (l: TkLabel): Label => ({ id: sid(l.id), name: l.name, color: l.color });
const mapMirror = (m: TkMirror): Mirror => ({
  card: m.card ? sid(m.card) : '',
  board: m.board ? sid(m.board) : '',
  on: m.on ?? '',
  in: m.in ?? '',
  ...(m.labels ? { labels: m.labels.map(mapLabel) } : {}),
  ...(m.fields ? { fields: byPos(m.fields).map(mapField) } : {}),
  arch: !!m.arch,
});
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
    // the first choice of the list is "does not repeat": nothing to say on a card
    ...(c.rep && c.rep !== TK_REPEATS[0] ? { rep: c.rep } : {}),
    done: c.done,
    hasDesc: c.hasDesc,
    ckN: c.ck,
    comN: c.com,
    ...(c.next ? { next: c.next } : {}),
    ...(c.pts === undefined ? {} : { pts: c.pts }),
    ...(c.sprint === undefined ? {} : { sprint: c.sprint }),
    ...(c.doneAt ? { doneAt: c.doneAt } : {}),
    voteN: c.votes ?? 0,
    linkN: c.links ?? 0,
    desc: '',
    checks: [],
    com: [],
    comTotal: c.com,
    log: [],
    links: [],
    voters: [],
    att: c.att,
    cover: safeCover(c.cover),
    createdBy: c.by ?? '',
    createdAt: c.created,
    activeAt: c.active,
    ...(c.arch ? { archivedAt: c.arch } : {}),
    ...(c.tpl ? { tpl: true } : {}),
    watch: !!st?.watching.includes(c.mirror?.card ?? c.id),
    fields: c.vals,
    ...(c.mirror ? { mirror: mapMirror(c.mirror) } : {}),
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
const mapList = (l: TkList, st?: TkBoardState): Col => ({
  id: sid(l.id),
  name: l.name,
  pos: l.pos,
  color: l.color ?? '',
  lim: l.lim ?? 0,
  stage: l.stage ?? '',
  kind: stageOf(l),
  watch: !!st?.listWatch.includes(l.id),
  ...(l.arch ? { archivedAt: l.arch } : {}),
});
/** A choice about how I look at the boards, kept on this device and not on the server. */
function kept<T>(key: string, start: T, ok: (v: unknown) => v is T) {
  let v = start;
  try {
    const was: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (ok(was)) v = was;
  } catch {
    // storage may be off: the choice lasts until the page closes
  }
  const s = signal(v);
  return [
    s,
    (next: T) => {
      s.value = next;
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // as above
      }
    },
  ] as const;
}
const VIEWS: readonly string[] = ['board', 'table', 'calendar', 'timeline', 'dash'] satisfies View[];
/** The view of each board, and the folded columns. */
export const [views, setViews] = kept<Record<string, View>>(
  'tk-views',
  {},
  (v): v is Record<string, View> => !!v && typeof v === 'object' && Object.values(v).every((x) => VIEWS.includes(x)),
);
export const setView = (board: string, view: View) => setViews({ ...views.value, [board]: view });
export const [folded, setFolded] = kept<string[]>(
  'tk-folded',
  [],
  (v): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string'),
);
/** Whether the labels on the cards of a board show their names, or are small bars of colour. */
export const [labelNames, setLabelNames] = kept('tk-label-names', true, (v): v is boolean => typeof v === 'boolean');
export const fold = (col: string) =>
  setFolded(folded.value.includes(col) ? folded.value.filter((x) => x !== col) : [...folded.value, col].slice(-200));

function mapBoard(sum: TkBoardSummary, st: TkBoardState | undefined): Board {
  const here = new Set(st?.lists.map((l) => sid(l.id)));
  const cards = byPos(st?.cards ?? []).map((c) => mapCard(c, st));
  return {
    id: sid(sum.id),
    name: sum.name,
    color: sum.color || 'linear-gradient(135deg,#e9a23b,#e0745a)',
    members: st?.members ?? [],
    role: sum.role,
    tpl: sum.tpl,
    labels: (st?.labels ?? []).map(mapLabel),
    cols: byPos(st?.lists ?? []).map((l) => ({
      ...mapList(l, st),
      ...(folded.value.includes(sid(l.id)) ? { collapsed: true } : {}),
    })),
    cards: cards.filter((c) => here.has(c.col)),
    away: cards.filter((c) => !here.has(c.col)),
    templates: (st?.templates ?? []).map((c) => mapCard(c, st)),
    fields: byPos(st?.fields ?? []).map(mapField),
    view: views.value[sid(sum.id)] ?? 'board',
    vis: sum.vis,
    desc: sum.desc ?? '',
    closed: !!sum.closed,
    star: !!sum.star,
    ...(sum.project ? { project: sum.project } : {}),
    agile: !!sum.agile,
    sprints: st?.sprints ?? [],
    rules: st?.rules ?? [],
    loaded: !!st,
    count: sum.cards,
    doneN: sum.done ?? 0,
    nMembers: sum.members,
    watch: sum.watch,
    ...(st?.archived
      ? {
          archive: {
            cols: st.archived.lists.map((l) => mapList(l)),
            cards: st.archived.cards.map((c) => mapCard(c, st)),
          },
        }
      : {}),
  };
}
export const boards = computed<Board[]>(() => {
  const t = current.value;
  if (!t) return [];
  const open = t.open.value;
  return (t.boards.value ?? []).map((s) => mapBoard(s, open[s.id]));
});
export const projects = computed<TkProject[]>(() => current.value?.projects.value ?? []);
const STAGE_COLOR = {
  '': '#5b6472',
  backlog: '#5b6472',
  todo: '#3a8fd8',
  doing: '#e9a23b',
  review: '#9a62d6',
  done: '#2c9d6a',
};
/** The colour that stands for a column on every screen: its own, or the one of its stage. */
export const colColor = (c: Col | undefined) => c?.color || STAGE_COLOR[c?.kind ?? ''];
/** The sprint on a board's bar: the one that runs, or else the next one planned. */
export const sprintNow = (b: Board): TkSprint | undefined =>
  b.sprints.find((s) => s.state === 'on') ??
  b.sprints.filter((s) => s.state === 'plan').sort((x, y) => (x.start < y.start ? -1 : 1))[0];
/** Redraw a screen when the store changes (a component that reads signals skips a redraw on equal props). */
export function useRev(): number {
  const [n, set] = useState(0);
  useEffect(() => {
    let first = true;
    return effect(() => {
      const t = tk();
      void [t.boards.value, t.projects.value, t.open.value, t.detail.value, t.found.value];
      void [views.value, folded.value, labelNames.value, roster.value];
      if (first) first = false;
      else set((x) => x + 1);
    });
  }, []);
  return n;
}

/** The cards that count in a sprint: the ones on the board, and finished ones whose column was put away since. */
export const inSprint = (b: Board, id: number): Card[] =>
  [...b.cards, ...b.away.filter((k) => k.done)].filter((k) => k.sprint === id);
export const findBoard = (id: string | null) => boards.value.find((b) => b.id === id);
/** A card of a board by its id, wherever it is kept. */
export const findCard = (b: Board | undefined, id: string | null): Card | undefined =>
  b && [b.cards, b.templates, b.away].flatMap((xs) => xs.find((k) => k.id === id) ?? [])[0];
export const labelOf = (b: Board, id: string) => b.labels.find((l) => l.id === id);
/** The labels of a card and the fields its face shows. A mirror brings the ones of another board along. */
export const labelsOf = (b: Board, k: Card): Label[] => k.mirror?.labels ?? k.lbs.flatMap((id) => labelOf(b, id) ?? []);
export const frontOf = (b: Board, k: Card): Field[] => (k.mirror?.fields ?? b.fields).filter((f) => f.front);
/** A mirror of a card that I may not see. */
export const isLocked = (k: Card) => !!k.mirror && !k.mirror.card;
/** Why the card of a mirror cannot be opened; '' when it can. */
export const whyShut = (k: Card) =>
  isLocked(k)
    ? 'การ์ดนี้อยู่ในบอร์ดที่คุณยังไม่ได้เข้า ให้คนในบอร์ดนั้นเชิญคุณก่อนจึงจะเปิดได้'
    : k.mirror?.arch
      ? `การ์ดต้นทางอยู่ในคลังของบอร์ด “${k.mirror.on}” นำกลับมาก่อนจึงจะเปิดได้`
      : '';
/** The cards of the board itself: its numbers are about these, and not about what it only shows. */
export const ownCards = (b: Board) => b.cards.filter((k) => !k.mirror);
export const colName = (b: Board, id: string) => b.cols.find((c) => c.id === id)?.name ?? '';
export const memberIds = (b: Board) => b.members.map((m) => m.uid);
export const isMember = (b: Board, uid: string) => b.members.some((m) => m.uid === uid);
export const isAdmin = (b: Board, uid: string) => b.members.some((m) => m.uid === uid && m.role === 'admin');
/** Who may change what (the server checks again): members edit, admins also manage the board itself. */
export const canEdit = (b: Board) => b.role !== null && !b.closed;
/** What a card says is changed by the people of its own board, wherever it is shown. */
export const mayEditCard = (b: Board, k: Card) => {
  const home = k.mirror ? findBoard(k.mirror.board) : b;
  return !!home && canEdit(home);
};
export const canAdmin = (b: Board) => b.role === 'admin';
export const canDelete = (b: Board, k: Card) => canAdmin(b) || k.createdBy === ME;

/** The card with what only the open card has: its description, checklists, links, votes, comments and history. */
export function withDetail(k: Card, d: TkDetail | null): Card {
  if (!d || sid(d.card) !== k.id) return k;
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
    checks: byPos(d.checks).map((c) => ({
      id: sid(c.id),
      title: c.title,
      pos: c.pos,
      items: byPos(d.items.filter((i) => i.check === c.id)).map((i) => ({
        id: sid(i.id),
        t: i.text,
        d: i.done,
        ...(i.who ? { who: i.who } : {}),
        ...(i.due ? { due: i.due } : {}),
        pos: i.pos,
      })),
    })),
    com: d.comments.map(com),
    comTotal: d.comTotal,
    log: d.log.map(lg),
    links: d.links,
    voters: d.votes,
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
  const sprint = (id: unknown) => b?.sprints.find((s) => s.id === id)?.name ?? 'Sprint';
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
    case 'card.again':
      return `ทำเสร็จแล้ว สร้างใบถัดไปครบ ${d.due ? fmt(String(d.due)) : '-'}`;
    case 'card.pts':
      return d.pts == null ? 'เอาแต้มงานออก' : `ให้ ${d.pts} แต้ม`;
    case 'card.sprint':
      return d.sprint ? `ใส่ใน ${sprint(d.sprint)}` : 'เอาออกจาก Sprint';
    case 'link.add':
      return 'แนบลิงก์';
    case 'link.del':
      return 'ลบลิงก์';
    case 'rule.run':
      return `สั่งงาน “${d.name ?? ''}”`;
    case 'board.add':
      return d.from
        ? `นำเข้าบอร์ด ${d.cards ?? 0} การ์ด จาก${{ trello: ' Trello', csv: 'ตาราง CSV' }[String(d.from)] ?? 'ไฟล์ของตั้งวง'}`
        : 'สร้างบอร์ด';
    case 'board.copy':
      return 'สร้างบอร์ดจากสำเนา';
    case 'board.edit':
      return d.name ? `เปลี่ยนชื่อบอร์ดเป็น “${d.name}”` : 'แก้การตั้งค่าบอร์ด';
    case 'mirror.add':
      return `แสดงการ์ดเงาในคอลัมน์ ${col(d.list)}`;
    case 'card.out':
      return `ย้ายการ์ด${d.title ? ` “${d.title}”` : ''} ไปบอร์ดอื่น`;
    case 'board.close':
      return 'ปิดบอร์ด';
    case 'board.open':
      return 'เปิดบอร์ดอีกครั้ง';
    case 'member.join':
      return 'เข้าร่วมบอร์ด';
    case 'member.leave':
      return 'ออกจากบอร์ด';
    case 'member.add':
      return `เชิญ ${nameOf(String(d.uid ?? ''))} เข้าบอร์ด`;
    case 'member.remove':
      return `เอา ${nameOf(String(d.uid ?? ''))} ออกจากบอร์ด`;
    case 'member.role':
      return `เปลี่ยนสิทธิ์ของ ${nameOf(String(d.uid ?? ''))}`;
    case 'list.add':
      return `เพิ่มคอลัมน์ ${col(d.list)}`;
    case 'list.rename':
      return `เปลี่ยนชื่อคอลัมน์เป็น “${d.name ?? ''}”`;
    case 'list.sort':
      return `เรียงการ์ดในคอลัมน์ ${col(d.list)}`;
    case 'list.archive':
      return `เก็บคอลัมน์ ${col(d.list)} เข้าคลัง`;
    case 'list.restore':
      return `นำคอลัมน์ ${col(d.list)} กลับจากคลัง`;
    case 'list.del':
      return 'ลบคอลัมน์ถาวร';
    case 'list.out':
      return `ย้ายคอลัมน์ “${d.name ?? ''}” ไปบอร์ดอื่น`;
    case 'sprint.add':
      return `วางแผน ${sprint(d.sprint)}`;
    case 'sprint.start':
      return `เริ่ม ${sprint(d.sprint)}`;
    case 'sprint.end':
      return `จบ ${sprint(d.sprint)} เสร็จ ${d.done ?? 0} จาก ${d.cards ?? 0} การ์ด`;
    case 'sprint.del':
      return `ลบ ${d.name ?? 'Sprint'}`;
    case 'rule.add':
      return `สร้างคำสั่งอัตโนมัติ “${d.name ?? ''}”`;
    case 'rule.del':
      return `ลบคำสั่งอัตโนมัติ “${d.name ?? ''}”`;
    default:
      return 'แก้ไขบอร์ด';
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
/** "today", "tomorrow", a weekday or the date, with the time when the card has one. */
export function dueText(due: string, time = ''): string {
  const n = daysBetween(dayOf(Date.now()), due);
  const day = n === 0 ? 'วันนี้' : n === 1 ? 'พรุ่งนี้' : n === -1 ? 'เมื่อวาน' : fmt(due);
  return time ? `${day} ${time}` : day;
}
/** How long until a due day and time, in ms (below 0 = past); a day alone lasts until midnight in Bangkok. */
const until = (due: string, time?: string) => (dueAt(due, time) ?? 0) - Date.now();
export type DueState = '' | 'done' | 'late' | 'soon';
export function dueState(k: { due: string; dueTime?: string | undefined; done: boolean }): DueState {
  if (!k.due) return '';
  if (k.done) return 'done';
  const t = until(k.due, k.dueTime);
  return t < 0 ? 'late' : t < DAY ? 'soon' : '';
}
export const itemDue = (i: Item): DueState => (i.due ? dueState({ due: i.due, done: i.d }) : '');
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
    (f.act ? 1 : 0) +
    (f.sprint ? 1 : 0)
  );
}

/** The 6 categories of the filter: words, people, labels, due date, status, activity; "any" or "all" matching. */
export function visible(k: Card, f: Filter, sprint?: number): boolean {
  // nothing is known of a card that I may not see: it is no answer to any question
  if (isLocked(k)) return !filterCount(f);
  const all = f.mode === 'all';
  const pass = (hits: boolean[]) => (all ? hits.every(Boolean) : hits.some(Boolean));
  // every word typed narrows it further, whichever way the letters are written
  if (f.q) {
    const title = k.title.toLowerCase();
    const words = f.q.toLowerCase().split(/\s+/);
    if (!words.every((w) => title.includes(w))) return false;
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
    const t = k.due ? until(k.due, k.dueTime) : null;
    const m: Record<string, boolean> = {
      late: t !== null && t < 0 && !k.done,
      day: t !== null && t >= 0 && t < DAY,
      week: t !== null && t >= 0 && t < 7 * DAY,
      month: t !== null && t >= 0 && t < 31 * DAY,
      none: !k.due,
    };
    if (!pass(f.due.map((x) => !!m[x]))) return false;
  }
  // a mirror is planned on its card's own board: here it is work to look at, and none to put in a sprint
  if (f.sprint === 'in' && !k.mirror && (sprint === undefined || k.sprint !== sprint)) return false;
  if (f.sprint === 'out' && (k.mirror || k.sprint !== undefined)) return false;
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

/** Whether a card passes the board's filter; with only me picked it is my cards, whichever way the rest matches. */
export const shown = (b: Board, k: Card, f: Filter) =>
  visible(k, f, f.sprint ? sprintNow(b)?.id : undefined) && (f.who.length !== 1 || f.who[0] !== ME || isMine(k));

export type Hit = { bb: Board; c: Card };
/**
 * The cards the server found for the last search, with the board each belongs to. Of a board that is not open here,
 * only the columns and labels that came with the answer are known.
 */
export function hits(): Hit[] {
  const f = tk().found.value;
  if (!f) return [];
  const bs = new Map(
    boards.value.map((b) => {
      if (b.loaded) return [b.id, b];
      const mine = (x: { board: number }) => sid(x.board) === b.id;
      const cols = f.lists.filter(mine).map((l) => mapList(l));
      return [b.id, { ...b, cols, labels: f.labels.filter(mine).map(mapLabel) }];
    }),
  );
  return f.hits.flatMap((c) => {
    const bb = bs.get(sid(c.board));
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
  tk().moveCard(Number(id), Number(col), typeof a === 'string' ? Number(a) : a);
}

/** A mention is `<@uid>` on the wire and `@name` on the screen. */
export const toWire = (text: string) =>
  [...roster.value]
    .sort((a, b) => b.name.length - a.name.length)
    .reduce((t, p) => t.split(`@${p.name}`).join(`<@${p.uid}>`), text);
export const fromWire = (text: string) => text.replace(/<@([A-Za-z0-9_]{1,64})>/g, (_, u: string) => `@${nameOf(u)}`);

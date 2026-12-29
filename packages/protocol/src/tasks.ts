/*
 * Task boards (ADR 0038): a Trello-style board with lists, cards, checklists, comments and custom fields, kept in the
 * house. Every message here is new and additive; old clients ignore a `t` they do not know. Server messages are types
 * only, client messages have Valibot schemas.
 */
import * as v from 'valibot';
import { isEmoji } from './index';

/** Limits (per house unless noted). The Worker enforces them; the UI reads them to disable buttons early. */
export const TK_MAX_BOARDS = 30;
export const TK_MAX_BOARDS_PER_PERSON = 10;
export const TK_MAX_CARDS_ACTIVE = 2000;
export const TK_MAX_CARDS_HOUSE = 20_000;
export const TK_MAX_LISTS = 50;
export const TK_MAX_LABELS = 50;
export const TK_MAX_FIELDS = 50;
export const TK_MAX_OPTIONS = 50;
export const TK_MAX_CHECKS = 20;
export const TK_MAX_ITEMS = 100;
export const TK_MAX_COMMENTS = 500;
export const TK_COMMENT_MAX = 4000;
export const TK_DESC_MAX = 4000;
export const TK_TITLE_MAX = 200;
export const TK_NAME_MAX = 100;
export const TK_VALUE_MAX = 500;
export const TK_ATT_MAX = 20;
/** Comments sent with a card's detail (the newest); `comTotal` says how many there are. */
export const TK_DETAIL_COMMENTS = 100;
/** How many boards one socket may keep open at once. */
export const TK_MAX_OPEN = 5;

export const TK_FIELD_TYPES = ['text', 'number', 'date', 'check', 'drop'] as const;
export type TkFieldType = (typeof TK_FIELD_TYPES)[number];

const V = v.literal(1);
const id = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));
/** A neighbour to place after: an id, or null for "first". Left out means "last". */
const after = v.optional(v.nullable(id));
const text = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const body = (max: number) => v.pipe(v.string(), v.maxLength(max), v.regex(/^(?:[^\p{Cc}]|[\n\r\t])*$/u));
const uid = v.pipe(v.string(), v.minLength(1), v.maxLength(64));
const colour = v.pipe(v.string(), v.maxLength(120), v.regex(/^[#a-zA-Z0-9(),.%\s-]*$/));
const day = v.pipe(v.string(), v.regex(/^(?:\d{4}-\d\d-\d\d)?$/));
const clock = v.pipe(v.string(), v.regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d)?$/));
/** An attachment id, made by the upload endpoint (`POST /api/houses/:id/task-files`, ADR 0041). */
export const TK_ATT_ID = /^[a-z0-9_-]{8,64}$/;
/** Images and documents up to {@link MAX_FILE_BYTES}; MP4 and WebM video up to this. */
export const TK_VIDEO_BYTES = 25 * 1024 * 1024;
export const TK_VIDEO_TYPES: readonly string[] = ['video/mp4', 'video/webm'];
/** Attachments of one house (chat files have their own quota). */
export const TK_HOUSE_QUOTA = 2_000_000_000;
/** Chat files and attachments of every house together: uploads stop here, the operator is warned before (ADR 0041). */
export const SITE_FILE_STOP = 4_000_000_000;
export const SITE_FILE_WARN: readonly [number, number] = [2_800_000_000, 3_600_000_000];

/** An uploaded attachment: its bytes are at `/api/houses/:id/task-files/:id`. */
export interface TkFile {
  id: string;
  uid: string;
  name: string;
  type: string;
  size: number;
  at: number;
}

/** An attachment's name: what the upload route accepts (the same rules as the chat files' names). */
const fileName = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(120),
  v.regex(/^[^\p{Cc}/\\]*$/u),
  v.check((n) => !/^\.{1,2}$|\p{Bidi_Control}/u.test(n)),
);
const att = v.pipe(v.array(v.pipe(v.string(), v.regex(TK_ATT_ID))), v.maxLength(TK_ATT_MAX));
const size = v.picklist(['half', 'full']);
/** A cover is a picture (the id of one of the card's files) or a plain hex colour: never free CSS. */
const cover = v.nullable(
  v.variant('type', [
    v.object({ type: v.literal('img'), val: v.pipe(v.string(), v.regex(TK_ATT_ID)), size }),
    v.object({ type: v.literal('color'), val: v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{3,8}$/)), size }),
  ]),
);
const emoji = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(16),
  v.check((s) => isEmoji(s), 'not an emoji'),
);
const value = v.nullable(v.union([v.pipe(v.string(), v.maxLength(TK_VALUE_MAX)), v.number(), v.boolean()]));
const vis = v.picklist(['members', 'house']);
export const TK_SEARCH_MAX = 100;
const searchKeys = {
  who: v.optional(v.pipe(v.array(uid), v.maxLength(20))),
  label: v.optional(v.pipe(v.array(id), v.maxLength(20))),
  board: v.optional(v.pipe(v.array(id), v.maxLength(20))),
  list: v.optional(v.pipe(v.array(id), v.maxLength(20))),
  has: v.optional(
    v.pipe(v.array(v.picklist(['due', 'desc', 'att', 'check', 'who', 'label', 'comment', 'cover'])), v.maxLength(8)),
  ),
  is: v.optional(v.pipe(v.array(v.picklist(['done', 'open', 'overdue', 'archived', 'tpl'])), v.maxLength(5))),
};
const searchFilter = v.object({
  ...searchKeys,
  /** Due date range, inclusive, "YYYY-MM-DD". */
  from: v.optional(day),
  to: v.optional(day),
  not: v.optional(v.object(searchKeys)),
});

/**
 * Client to SpaceDO. One nested variant, not an array to spread: a spread is kept by the bundler even when
 * `SpaceClientSchema` is unused, which would put every task schema into the player bundle.
 */
export const TaskClientSchema = v.variant('t', [
  v.object({ v: V, t: v.literal('tk.boards') }),
  v.object({ v: V, t: v.literal('tk.open'), board: id }),
  v.object({ v: V, t: v.literal('tk.close'), board: id }),
  v.object({ v: V, t: v.literal('tk.card.open'), id }),
  v.object({ v: V, t: v.literal('tk.card.close') }),
  v.object({ v: V, t: v.literal('tk.archive'), board: id }),
  // Search: text and/or filters. Everything is "any of" inside one list and "all" across lists; `not` turns a filter round.
  v.object({
    v: V,
    t: v.literal('tk.search'),
    q: v.optional(text(100)),
    f: v.optional(searchFilter),
    /** 'active' (latest change first, the default), 'due' (cards with no date last), 'title' or 'created'. */
    sort: v.optional(v.picklist(['active', 'due', 'title', 'created'])),
    dir: v.optional(v.picklist([1, -1])),
    limit: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(TK_SEARCH_MAX))),
  }),
  v.object({ v: V, t: v.literal('tk.notices') }),
  /** The checklist items given to me that are not done, across every board I am on. Answered by `tk.myitems`. */
  v.object({ v: V, t: v.literal('tk.items.mine') }),
  v.object({
    v: V,
    t: v.literal('tk.notify'),
    kind: v.picklist(['assign', 'mention', 'due', 'update']),
    on: v.boolean(),
  }),
  v.object({ v: V, t: v.literal('tk.notice.read'), ids: v.optional(v.pipe(v.array(id), v.maxLength(100))) }),
  // boards
  v.object({
    v: V,
    t: v.literal('tk.board.add'),
    name: text(TK_NAME_MAX),
    color: v.optional(colour),
    vis: v.optional(vis),
    members: v.optional(v.pipe(v.array(uid), v.maxLength(200))),
    /** Optional starting columns from the board picker, committed together with the board. */
    initialLists: v.optional(v.pipe(v.array(text(TK_NAME_MAX)), v.maxLength(4))),
    /** Echoed back in `tk.board.created` so the screen can tell which board is the new one. */
    ref: v.optional(text(40)),
  }),
  v.object({
    v: V,
    t: v.literal('tk.board.edit'),
    board: id,
    name: v.optional(text(TK_NAME_MAX)),
    color: v.optional(colour),
    vis: v.optional(vis),
    tpl: v.optional(v.boolean()),
  }),
  v.object({ v: V, t: v.literal('tk.board.del'), board: id }),
  v.object({
    v: V,
    t: v.literal('tk.board.copy'),
    from: id,
    name: text(TK_NAME_MAX),
    cards: v.optional(v.boolean()),
    ref: v.optional(text(40)),
  }),
  v.object({ v: V, t: v.literal('tk.board.join'), board: id }),
  v.object({ v: V, t: v.literal('tk.board.leave'), board: id }),
  v.object({
    v: V,
    t: v.literal('tk.board.member'),
    board: id,
    uid,
    role: v.picklist(['admin', 'member', 'none']),
  }),
  v.object({ v: V, t: v.literal('tk.board.watch'), board: id, on: v.boolean() }),
  // lists
  v.object({ v: V, t: v.literal('tk.list.add'), board: id, name: text(TK_NAME_MAX), after }),
  v.object({ v: V, t: v.literal('tk.list.edit'), id, name: text(TK_NAME_MAX) }),
  v.object({ v: V, t: v.literal('tk.list.move'), id, after }),
  /** A copy of a list with its live cards (not the archived ones), placed after `after` (default: right after the original). */
  v.object({ v: V, t: v.literal('tk.list.copy'), id, name: v.optional(text(TK_NAME_MAX)), after }),
  /** Put the live cards of a list in order, once: by title or due date (cards with no date last), `dir` -1 reverses. */
  v.object({
    v: V,
    t: v.literal('tk.list.sort'),
    id,
    by: v.picklist(['title', 'due']),
    dir: v.optional(v.picklist([1, -1])),
  }),
  /** Every live card of a list at once: to the end of `to` (a list of the same board, in the same order), or to the archive. */
  v.object({ v: V, t: v.literal('tk.list.clear'), id, to: v.optional(id) }),
  v.object({ v: V, t: v.literal('tk.list.archive'), id }),
  v.object({ v: V, t: v.literal('tk.list.restore'), id }),
  v.object({ v: V, t: v.literal('tk.list.del'), id }),
  // cards
  v.object({
    v: V,
    t: v.literal('tk.card.add'),
    list: id,
    title: text(TK_TITLE_MAX),
    after,
    /** A template card to copy (title above is used when it is left out of the copy). */
    from: v.optional(id),
    /** Set with the card in one step (so splitting a checklist item into a card is atomic). People must be on the board. */
    who: v.optional(v.pipe(v.array(uid), v.maxLength(50))),
    due: v.optional(day),
    dueTime: v.optional(clock),
  }),
  v.object({
    v: V,
    t: v.literal('tk.card.edit'),
    id,
    title: v.optional(text(TK_TITLE_MAX)),
    desc: v.optional(body(TK_DESC_MAX)),
    start: v.optional(day),
    due: v.optional(day),
    dueTime: v.optional(clock),
    rem: v.optional(v.pipe(v.string(), v.maxLength(20))),
    rep: v.optional(v.pipe(v.string(), v.maxLength(20))),
    done: v.optional(v.boolean()),
    cover: v.optional(cover),
    att: v.optional(att),
    tpl: v.optional(v.boolean()),
    who: v.optional(v.pipe(v.array(uid), v.maxLength(50))),
    lbs: v.optional(v.pipe(v.array(id), v.maxLength(TK_MAX_LABELS))),
  }),
  v.object({ v: V, t: v.literal('tk.card.move'), id, list: id, after }),
  v.object({
    v: V,
    t: v.literal('tk.card.copy'),
    id,
    list: v.optional(id),
    title: v.optional(text(TK_TITLE_MAX)),
    /**
     * What comes along. Left out = as before (description, checklists, labels, fields and cover, no files or people).
     * Given, only the parts set to true come: a picture cover needs `files`, a colour cover only `cover`.
     */
    with: v.optional(
      v.object({
        desc: v.optional(v.boolean()),
        checks: v.optional(v.boolean()),
        labels: v.optional(v.boolean()),
        who: v.optional(v.boolean()),
        dates: v.optional(v.boolean()),
        files: v.optional(v.boolean()),
        cover: v.optional(v.boolean()),
      }),
    ),
  }),
  /** Rename an attachment (its extension stays). */
  v.object({ v: V, t: v.literal('tk.file.rename'), id: v.pipe(v.string(), v.regex(TK_ATT_ID)), name: fileName }),
  v.object({ v: V, t: v.literal('tk.card.archive'), id }),
  v.object({ v: V, t: v.literal('tk.card.restore'), id }),
  v.object({ v: V, t: v.literal('tk.card.del'), id }),
  // labels
  v.object({
    v: V,
    t: v.literal('tk.label.add'),
    board: id,
    name: v.pipe(v.string(), v.trim(), v.maxLength(TK_NAME_MAX)),
    color: colour,
  }),
  v.object({
    v: V,
    t: v.literal('tk.label.edit'),
    id,
    name: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(TK_NAME_MAX))),
    color: v.optional(colour),
  }),
  v.object({ v: V, t: v.literal('tk.label.del'), id }),
  // checklists
  v.object({ v: V, t: v.literal('tk.check.add'), card: id, title: text(TK_NAME_MAX) }),
  v.object({ v: V, t: v.literal('tk.check.edit'), id, title: text(TK_NAME_MAX) }),
  v.object({ v: V, t: v.literal('tk.check.del'), id }),
  v.object({
    v: V,
    t: v.literal('tk.item.add'),
    check: id,
    text: text(TK_TITLE_MAX),
    after,
    /** The lines under it when several are pasted at once: one item each, in this order. */
    more: v.optional(v.pipe(v.array(text(TK_TITLE_MAX)), v.maxLength(TK_MAX_ITEMS - 1))),
  }),
  v.object({
    v: V,
    t: v.literal('tk.item.edit'),
    id,
    text: v.optional(text(TK_TITLE_MAX)),
    done: v.optional(v.boolean()),
    who: v.optional(v.nullable(uid)),
    due: v.optional(v.nullable(day)),
  }),
  v.object({ v: V, t: v.literal('tk.item.move'), id, check: v.optional(id), after }),
  v.object({ v: V, t: v.literal('tk.item.del'), id }),
  // comments
  v.object({
    v: V,
    t: v.literal('tk.com.add'),
    card: id,
    text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(TK_COMMENT_MAX)),
    att: v.optional(att),
  }),
  v.object({
    v: V,
    t: v.literal('tk.com.edit'),
    id,
    text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(TK_COMMENT_MAX)),
  }),
  v.object({ v: V, t: v.literal('tk.com.del'), id }),
  v.object({ v: V, t: v.literal('tk.com.react'), id, emoji }),
  // custom fields
  v.object({
    v: V,
    t: v.literal('tk.field.add'),
    board: id,
    name: text(TK_NAME_MAX),
    type: v.picklist(TK_FIELD_TYPES),
    opts: v.optional(v.pipe(v.array(text(TK_NAME_MAX)), v.maxLength(TK_MAX_OPTIONS))),
    front: v.optional(v.boolean()),
  }),
  v.object({
    v: V,
    t: v.literal('tk.field.edit'),
    id,
    name: v.optional(text(TK_NAME_MAX)),
    opts: v.optional(v.pipe(v.array(text(TK_NAME_MAX)), v.maxLength(TK_MAX_OPTIONS))),
    front: v.optional(v.boolean()),
  }),
  v.object({ v: V, t: v.literal('tk.field.del'), id }),
  v.object({ v: V, t: v.literal('tk.val.set'), card: id, field: id, value }),
  v.object({ v: V, t: v.literal('tk.watch'), card: id, on: v.boolean() }),
]);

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
  /** The first checklist item not done yet (its text and due date, '' when none), left out when there is none. */
  next?: { t: string; due: string };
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
  /** To the person who made a board (`tk.board.add` or `tk.board.copy`) alone: its id, with their `ref` when they sent one. */
  | { v: 1; t: 'tk.board.created'; board: number; ref?: string; listsCreated?: boolean }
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
  | { v: 1; t: 'tk.file'; card: number; file: TkFile }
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
      /** Names of people who have left, for the ids above that are no longer members. */
      former?: Record<string, string>;
      /** The files the card and its comments name. */
      files?: TkFile[];
      watching: boolean;
    }
  | { v: 1; t: 'tk.archived'; board: number; lists: TkList[]; cards: TkCard[] }
  | { v: 1; t: 'tk.found'; q: string; hits: TkCard[] }
  | {
      v: 1;
      t: 'tk.myitems';
      items: { board: number; card: number; check: number; item: number; text: string; due: string; done: boolean }[];
    }
  | { v: 1; t: 'tk.notices'; items: TkNotice[]; unread: number; fresh?: TkNotice[]; off: TkNoticeKind[] };

/** The error codes the task handlers send (`{ t: 'error', code }`). */
export const TK_MYITEMS_MAX = 200;

export const TK_ERRORS = [
  'tk_not_found',
  'tk_not_allowed',
  'tk_limit',
  'tk_bad_target',
  'tk_not_member',
  'tk_bad_field',
] as const;

/*
 * Task boards (ADR 0038): a Trello-style board with lists, cards, checklists, comments and custom fields, kept in the
 * house. Projects, sprints, automation, votes, links and views came with ADR 0050. Every message here is new and
 * additive; old clients ignore a `t` they do not know. Server messages are types only, client messages have Valibot
 * schemas.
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
/** Closed boards do not count against {@link TK_MAX_BOARDS}, but there is an end to them too (open and closed together). */
export const TK_MAX_BOARDS_ALL = 80;
export const TK_MAX_PROJECTS = 30;
export const TK_MAX_PROJECTS_PER_PERSON = 20;
/** Per board. */
export const TK_MAX_SPRINTS = 100;
/** The days of one sprint, the first and the last counted: its chart has a point and a row for each of them. */
export const TK_SPRINT_DAYS = 366;
export const TK_MAX_RULES = 40;
/** What one rule or button does, in order. */
export const TK_MAX_ACTS = 8;
/** Per card. */
export const TK_MAX_LINKS = 20;
/** Every change to a card goes to each place that shows it, so there is an end to them. */
export const TK_MAX_MIRRORS = 20;
export const TK_URL_MAX = 2000;
/** A board's or project's own description, and a sprint's goal. */
export const TK_ABOUT_MAX = 2000;
export const TK_GOAL_MAX = 300;
/** Titles sent with one `tk.card.add` (several pasted lines become several cards). */
export const TK_MORE_CARDS = 50;
export const TK_PTS_MAX = 100;
export const TK_ACTIVITY_PAGE = 50;
/** Who did something for a meeting or a schedule: never the id of a member (their ids have no colon). */
export const TK_MEET_UID = 'sys:meet';
export const TK_RULE_UID = 'sys:rule';

/**
 * What a column is for. The owner says it in the column's menu (templates come with it); '' = not said. A card that
 * enters a `done` column is done, one that goes back is not; on a board with sprints a card that leaves the `backlog`
 * joins the sprint.
 */
export const TK_STAGES = ['', 'backlog', 'todo', 'doing', 'review', 'done'] as const;
export type TkStage = (typeof TK_STAGES)[number];

/** Ready-made boards for `tk.board.add` (the Worker holds what is in them); the first one is what a new board starts from. */
export const TK_KITS = ['agile', 'kanban', 'bugs', 'retro', 'roadmap', 'event', 'week', 'blank'] as const;
export type TkKit = (typeof TK_KITS)[number];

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
/** A day of the calendar: 31 February is read as one of March, so it has to come back as it went in. */
export const isTkDay = (s: string) => {
  const at = /^\d{4}-\d\d-\d\d$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : Number.NaN;
  return Number.isFinite(at) && new Date(at).toISOString().startsWith(s);
};
/** A day, or '' for none. */
const day = v.pipe(
  v.string(),
  v.check((s) => !s || isTkDay(s)),
);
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
const listColour = v.pipe(v.string(), v.regex(/^(?:#[0-9a-fA-F]{6})?$/));
const stage = v.picklist(TK_STAGES);
/** Story points: whole or half, null = none. */
const pts = v.nullable(v.pipe(v.number(), v.minValue(0), v.maxValue(TK_PTS_MAX), v.multipleOf(0.5)));
/** A web address a card points at. Only http and https: the screen makes it a link. */
const link = v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(TK_URL_MAX),
  v.regex(/^https?:\/\/[^\s\p{Cc}]+$/iu),
  v.check((s) => URL.canParse(s)),
);
/** Who an automatic step is about: a member, or 'me' for the person whose action started it. */
const ruleWho = v.union([v.literal('me'), uid]);
/** When a rule runs. `button` is on every card, `board` in the board's own menu; the others run by themselves. */
const trigger = v.variant('on', [
  v.object({ on: v.literal('button') }),
  v.object({ on: v.literal('board') }),
  v.object({ on: v.literal('add'), list: v.optional(id) }),
  v.object({ on: v.literal('move'), list: v.optional(id) }),
  v.object({ on: v.literal('done') }),
  v.object({ on: v.literal('undone') }),
  v.object({ on: v.literal('label'), label: id }),
  v.object({ on: v.literal('who') }),
  /** Every checklist item of the card is ticked. */
  v.object({ on: v.literal('checks') }),
  /** Minutes before the due time (0 = when it is due, below 0 = that long after). */
  v.object({ on: v.literal('due'), mins: v.pipe(v.number(), v.integer(), v.minValue(-43_200), v.maxValue(43_200)) }),
  /** On a clock, Bangkok time: these weekdays (0 = Sunday), or a day of the month. */
  v.object({
    on: v.literal('time'),
    time: v.pipe(v.string(), v.regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)),
    wd: v.optional(
      v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(6))), v.minLength(1), v.maxLength(7)),
    ),
    md: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(31))),
  }),
]);
/** What a rule does to the card (or, for `add`, `sort` and `clear`, on the board). */
const act = v.variant('do', [
  v.object({ do: v.literal('move'), list: id, top: v.optional(v.boolean()) }),
  v.object({ do: v.literal('done'), on: v.boolean() }),
  v.object({ do: v.literal('label'), label: id, on: v.boolean() }),
  v.object({ do: v.literal('who'), uid: ruleWho, on: v.boolean() }),
  /** Due this many days from today, or no due date. */
  v.object({
    do: v.literal('due'),
    days: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(365))),
  }),
  v.object({
    do: v.literal('check'),
    title: text(TK_NAME_MAX),
    items: v.pipe(v.array(text(TK_TITLE_MAX)), v.maxLength(20)),
  }),
  v.object({ do: v.literal('comment'), text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(500)) }),
  v.object({ do: v.literal('archive') }),
  v.object({ do: v.literal('add'), list: id, title: text(TK_TITLE_MAX) }),
  v.object({ do: v.literal('sort'), list: id, by: v.picklist(['title', 'due']) }),
  /** Every card of a list: to another list, or to the archive. */
  v.object({ do: v.literal('clear'), list: id, to: v.optional(id) }),
]);
const acts = v.pipe(v.array(act), v.minLength(1), v.maxLength(TK_MAX_ACTS));
export type TkTrigger = v.InferOutput<typeof trigger>;
export type TkAct = v.InferOutput<typeof act>;
export const TK_SEARCH_MAX = 100;
const searchKeys = {
  who: v.optional(v.pipe(v.array(uid), v.maxLength(20))),
  label: v.optional(v.pipe(v.array(id), v.maxLength(20))),
  board: v.optional(v.pipe(v.array(id), v.maxLength(20))),
  list: v.optional(v.pipe(v.array(id), v.maxLength(20))),
  /** Columns and labels by a part of their name, on every board: a page knows the ids only of the boards it has open. */
  listName: v.optional(v.pipe(v.array(text(TK_NAME_MAX)), v.maxLength(5))),
  labelName: v.optional(v.pipe(v.array(text(TK_NAME_MAX)), v.maxLength(5))),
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
    /** A ready-made board: columns, labels, fields, template cards, rules and a first sprint. Wins over `initialLists`. */
    kit: v.optional(v.picklist(TK_KITS)),
    /** The project it belongs to. */
    project: v.optional(id),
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
    desc: v.optional(body(TK_ABOUT_MAX)),
    project: v.optional(v.nullable(id)),
    /** Work in sprints: the sprint bar, the backlog and the burndown. */
    agile: v.optional(v.boolean()),
  }),
  /** Close a board (it leaves the list and cannot be changed) or open it again. */
  v.object({ v: V, t: v.literal('tk.board.close'), board: id, on: v.boolean() }),
  v.object({ v: V, t: v.literal('tk.board.star'), board: id, on: v.boolean() }),
  v.object({ v: V, t: v.literal('tk.board.del'), board: id }),
  v.object({
    v: V,
    t: v.literal('tk.board.copy'),
    from: id,
    name: text(TK_NAME_MAX),
    cards: v.optional(v.boolean()),
    project: v.optional(id),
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
  /** What happened on a board, newest first; `before` is the oldest entry already shown. */
  v.object({ v: V, t: v.literal('tk.activity'), board: id, before: v.optional(id) }),
  // projects: boards kept together, with dates and progress
  v.object({
    v: V,
    t: v.literal('tk.project.add'),
    name: text(TK_NAME_MAX),
    desc: v.optional(body(TK_ABOUT_MAX)),
    color: v.optional(colour),
    start: v.optional(day),
    due: v.optional(day),
    ref: v.optional(text(40)),
  }),
  v.object({
    v: V,
    t: v.literal('tk.project.edit'),
    id,
    name: v.optional(text(TK_NAME_MAX)),
    desc: v.optional(body(TK_ABOUT_MAX)),
    color: v.optional(colour),
    start: v.optional(day),
    due: v.optional(day),
    closed: v.optional(v.boolean()),
  }),
  /** Its boards stay, without a project. */
  v.object({ v: V, t: v.literal('tk.project.del'), id }),
  // sprints
  v.object({
    v: V,
    t: v.literal('tk.sprint.add'),
    board: id,
    name: v.optional(text(TK_NAME_MAX)),
    goal: v.optional(body(TK_GOAL_MAX)),
    start: v.optional(day),
    end: v.optional(day),
  }),
  v.object({
    v: V,
    t: v.literal('tk.sprint.edit'),
    id,
    name: v.optional(text(TK_NAME_MAX)),
    goal: v.optional(body(TK_GOAL_MAX)),
    start: v.optional(day),
    end: v.optional(day),
  }),
  /** Start it with these cards added to it (cards from the backlog go to the first working column). */
  v.object({
    v: V,
    t: v.literal('tk.sprint.start'),
    id,
    cards: v.optional(v.pipe(v.array(id), v.maxLength(200))),
  }),
  /** Finish it: what is not done goes to the next sprint (made when there is none) or back to the backlog. */
  v.object({
    v: V,
    t: v.literal('tk.sprint.end'),
    id,
    rest: v.picklist(['next', 'backlog']),
    /** Put the finished cards in the archive. */
    archive: v.optional(v.boolean()),
  }),
  v.object({ v: V, t: v.literal('tk.sprint.del'), id }),
  // rules and buttons
  v.object({ v: V, t: v.literal('tk.rule.add'), board: id, name: text(TK_NAME_MAX), trig: trigger, acts }),
  v.object({
    v: V,
    t: v.literal('tk.rule.edit'),
    id,
    name: v.optional(text(TK_NAME_MAX)),
    trig: v.optional(trigger),
    acts: v.optional(acts),
    off: v.optional(v.boolean()),
  }),
  v.object({ v: V, t: v.literal('tk.rule.del'), id }),
  /** Press a button: on a card, or on the board. */
  v.object({ v: V, t: v.literal('tk.rule.run'), id, card: v.optional(id) }),
  // lists
  v.object({ v: V, t: v.literal('tk.list.add'), board: id, name: text(TK_NAME_MAX), after }),
  v.object({
    v: V,
    t: v.literal('tk.list.edit'),
    id,
    name: v.optional(text(TK_NAME_MAX)),
    color: v.optional(listColour),
    /** The most cards that should be in it (0 = no limit). Passing it only shows: nothing is refused. */
    lim: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(999))),
    stage: v.optional(stage),
  }),
  v.object({ v: V, t: v.literal('tk.list.watch'), id, on: v.boolean() }),
  /** The list with its cards to another board I am on (its end). Labels and fields go by name. */
  v.object({ v: V, t: v.literal('tk.list.send'), id, board: id }),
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
    lbs: v.optional(v.pipe(v.array(id), v.maxLength(TK_MAX_LABELS))),
    pts: v.optional(pts),
    /** The other lines of a paste: one card each, under this one. Never with `from`. */
    more: v.optional(v.pipe(v.array(text(TK_TITLE_MAX)), v.maxLength(TK_MORE_CARDS - 1))),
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
    pts: v.optional(pts),
    sprint: v.optional(v.nullable(id)),
  }),
  v.object({ v: V, t: v.literal('tk.card.vote'), id, on: v.boolean() }),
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
  /**
   * Show the card in one more place (ADR 0052): a list of its own board or of another one. `move`, `archive`, `restore`
   * and `del` with the id of that mirror are about the place alone; anything else is done to the card it shows.
   */
  v.object({ v: V, t: v.literal('tk.card.mirror'), id, list: id, after }),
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
  v.object({ v: V, t: v.literal('tk.check.move'), id, after }),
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
  // links on a card
  v.object({ v: V, t: v.literal('tk.link.add'), card: id, url: link, name: v.optional(text(TK_TITLE_MAX)) }),
  v.object({ v: V, t: v.literal('tk.link.edit'), id, name: text(TK_TITLE_MAX) }),
  v.object({ v: V, t: v.literal('tk.link.del'), id }),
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
  /** Cards done, of `cards`. */
  done?: number;
  desc?: string;
  /** Closed (time): off the list, and nothing on it can be changed. */
  closed?: number;
  project?: number;
  agile?: boolean;
  star?: boolean;
}
/** A project as one person sees it: its numbers count only the boards they may see. */
export interface TkProject {
  id: number;
  name: string;
  desc: string;
  color: string;
  start: string;
  due: string;
  closed?: number;
  /** I may change it: I made it, or I run the house or one of its boards. */
  mine: boolean;
}
export type TkSprintState = 'plan' | 'on' | 'done';
export interface TkSprint {
  id: number;
  board: number;
  name: string;
  goal: string;
  start: string;
  end: string;
  state: TkSprintState;
  /** When it was finished, and how it went. */
  ended?: number;
  stat?: TkSprintStat;
  /** The running one: finished cards of it that are in the archive already, [points, finished at] each. */
  past?: [number, number][];
}
/** Numbers kept when a sprint is finished, so they stay true when its cards move on or are archived. */
export interface TkSprintStat {
  cards: number;
  done: number;
  pts: number;
  donePts: number;
  /** Left at the end of each day: [day, points, cards]. */
  days: [string, number, number][];
}
export interface TkRule {
  id: number;
  board: number;
  name: string;
  trig: TkTrigger;
  acts: TkAct[];
  off?: boolean;
}
export interface TkLink {
  id: number;
  url: string;
  name: string;
  uid: string;
  at: number;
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
  color?: string;
  /** The most cards it should hold. */
  lim?: number;
  stage?: TkStage;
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
/**
 * What makes a card a mirror (ADR 0052): its id and its place are its own, the rest of its face is the card it shows.
 * Empty for somebody who may not see the board of that card; the rest of the face is empty then too.
 */
export interface TkMirror {
  card?: number;
  board?: number;
  /** The list it is in there, and the names of that board and of that list. */
  list?: number;
  on?: string;
  in?: string;
  /** Its labels and the fields it shows, which are the other board's (left out on the board that has them). */
  labels?: TkLabel[];
  fields?: TkField[];
  /** The card is in the archive of its board. */
  arch?: boolean;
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
  /** Story points. */
  pts?: number;
  sprint?: number;
  doneAt?: number;
  /** How many people voted for it, and how many links it has. */
  votes?: number;
  links?: number;
  mirror?: TkMirror;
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
  /** What happened, for `update` and for what a meeting did: 'new', 'move', 'comment', 'due', 'done', 'meet'. */
  ev?: string;
}

/** SpaceDO to client. */
export type TaskServerMsg =
  | { v: 1; t: 'tk.boards'; boards: TkBoardSummary[]; projects?: TkProject[] }
  /** To the person who made a project alone. */
  | { v: 1; t: 'tk.project.created'; id: number; ref?: string }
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
      sprints?: TkSprint[];
      rules?: TkRule[];
      /** List ids I watch on this board. */
      listWatch?: number[];
    }
  | { v: 1; t: 'tk.sprint'; sprint: TkSprint }
  | { v: 1; t: 'tk.sprint.gone'; board: number; id: number }
  | { v: 1; t: 'tk.rule'; rule: TkRule }
  | { v: 1; t: 'tk.rule.gone'; board: number; id: number }
  /** To who made the change: it set off more than rules may do at once, and they did not get to this many cards. */
  | { v: 1; t: 'tk.rule.left'; board: number; cards: number }
  | { v: 1; t: 'tk.list.watching'; board: number; ids: number[] }
  | {
      v: 1;
      t: 'tk.activity';
      board: number;
      log: TkLogEntry[];
      /** The titles of the cards named in `log` that are still there. */
      cards: Record<string, string>;
      former?: Record<string, string>;
      /** Older entries follow. */
      more: boolean;
      /** This answers a request with `before`: add it under what is shown. */
      older?: boolean;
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
      links?: TkLink[];
      /** Who voted for it. */
      votes?: string[];
      watching: boolean;
    }
  | { v: 1; t: 'tk.archived'; board: number; lists: TkList[]; cards: TkCard[] }
  /** `lists` and `labels`: the columns the hits are in and the labels on them, for the boards that are not open. */
  | { v: 1; t: 'tk.found'; q: string; hits: TkCard[]; lists?: TkList[]; labels?: TkLabel[] }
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
  'tk_closed',
] as const;

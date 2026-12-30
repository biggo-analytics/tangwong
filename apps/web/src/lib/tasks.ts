/*
 * Client store for the task boards (ADR 0038, 0050): holds what the server sent as signals and turns UI actions into
 * `tk.*` messages. It knows nothing about the socket: `HouseSession` hands every `tk.*` server message to `handle()`
 * and gives the store a `send`. Updates are applied from the server's replies only (no optimistic state), so the
 * screen always shows what the server accepted.
 */
import { signal } from '@preact/signals';
import type {
  TaskServerMsg,
  TkBoardSummary,
  TkCard,
  TkChecklist,
  TkComment,
  TkField,
  TkFile,
  TkItem,
  TkKit,
  TkLabel,
  TkLink,
  TkList,
  TkLogEntry,
  TkMember,
  TkNotice,
  TkNoticeKind,
  TkProject,
  TkRule,
  TkSprint,
} from '@tangwong/protocol';
import { TK_MAX_ITEMS } from '@tangwong/protocol';
import type { TaskInbox } from './task-inbox';
import { UndoStack, type UndoStep, undoing } from './task-undo';

/** Characters of checklist text in one message: well under what the server takes (MAX_SPACE_MESSAGE_BYTES), escapes included. */
const ITEMS_PER_MESSAGE = 7000;

/** What a card copy takes along (`tk.card.copy` with). */
export type TkCopyWith = Partial<Record<'desc' | 'checks' | 'labels' | 'who' | 'dates' | 'files' | 'cover', boolean>>;
export type TkMyItem = Extract<TaskServerMsg, { t: 'tk.myitems' }>['items'][number];
type SearchKeys = {
  who?: string[];
  label?: number[];
  board?: number[];
  list?: number[];
  /** By a part of the name: the ids are known only for the boards that are open here. */
  listName?: string[];
  labelName?: string[];
  has?: ('due' | 'desc' | 'att' | 'check' | 'who' | 'label' | 'comment' | 'cover')[];
  is?: ('done' | 'open' | 'overdue' | 'archived' | 'tpl')[];
};
/** The filter of `tk.search`: any-of inside one key, all-of across keys, `not` turns it round. */
export type TkSearchFilter = SearchKeys & { from?: string; to?: string; not?: SearchKeys };

export type TkSend = (msg: { t: string; [k: string]: unknown }) => void;

export interface TkBoardState {
  members: TkMember[];
  lists: TkList[];
  cards: TkCard[];
  templates: TkCard[];
  labels: TkLabel[];
  fields: TkField[];
  watching: number[];
  sprints: TkSprint[];
  rules: TkRule[];
  /** The columns I watch. */
  listWatch: number[];
  archived?: { lists: TkList[]; cards: TkCard[] };
}
export interface TkDetail {
  card: number;
  desc: string;
  checks: TkChecklist[];
  items: TkItem[];
  comments: TkComment[];
  comTotal: number;
  log: TkLogEntry[];
  watching: boolean;
  /** Names of people who left the house but whose comments and history stay. */
  former: Record<string, string>;
  files: TkFile[];
  links: TkLink[];
  /** Who voted for it. */
  votes: string[];
}
/** What happened on a board, newest first, as far as it was asked for. */
export interface TkActivity {
  board: number;
  log: TkLogEntry[];
  /** The titles of the cards the entries are about. */
  cards: Record<string, string>;
  former: Record<string, string>;
  /** There are older entries to ask for. */
  more: boolean;
}

/** Order by the fractional `pos` (plain string compare, as the server makes them). */
export const byPos = <T extends { pos: string }>(xs: T[]) =>
  [...xs].sort((a, b) => (a.pos < b.pos ? -1 : a.pos > b.pos ? 1 : 0));

const put = <T extends { id: number }>(xs: T[], x: T): T[] => {
  const i = xs.findIndex((y) => y.id === x.id);
  return i < 0 ? [...xs, x] : xs.map((y, j) => (j === i ? x : y));
};

/** The card without the sprint that is gone. */
const outOf = (c: TkCard, sprint: number): TkCard => {
  if (c.sprint !== sprint) return c;
  const { sprint: _, ...rest } = c;
  return rest;
};

export class TaskStore {
  readonly boards = signal<TkBoardSummary[] | null>(null);
  readonly projects = signal<TkProject[]>([]);
  /** A project I just made: its id and the `ref` I sent, so a dialog can go on with it. */
  readonly projectMade = signal<{ id: number; ref: string } | null>(null);
  readonly activity = signal<TkActivity | null>(null);
  /** Boards I have open, by id. */
  readonly open = signal<Record<number, TkBoardState>>({});
  readonly detail = signal<TkDetail | null>(null);
  readonly found = signal<{ q: string; hits: TkCard[]; lists: TkList[]; labels: TkLabel[] } | null>(null);
  readonly notices = signal<{ items: TkNotice[]; unread: number; off: TkNoticeKind[] }>({
    items: [],
    unread: 0,
    off: [],
  });
  /** A board I just made or copied (the server lists it; this opens it and tells the screen once). */
  readonly created = signal<number | null>(null);
  /** Where the screen should go next (a bell notice was clicked): the board and the card. */
  readonly goto = signal<{ board: number; card: number } | null>(null);
  /** The newest `tk_*` error code, for a toast. */
  readonly error = signal<string | null>(null);
  /** The rules of the board did not get to this many cards of my last change, for a toast. */
  readonly unruled = signal(0);
  /** What I did to the cards of the open board, and the way back. */
  readonly undos = new UndoStack();

  /** Boards I asked for, by the `ref` the server echoes in `tk.board.created`. */
  private wantNew = new Set<string>();
  /** The checklist items given to me, across boards (`tk.items.mine`). */
  readonly myItems = signal<TkMyItem[] | null>(null);
  /** Checklist items waiting for the card's checklist to exist (one checklist per card in the screen for now). */
  private pendingItems = new Map<number, string[]>();
  /**
   * What the screen has open: the boards, with how many parts of the screen need each, and the card. A question asked
   * without a connection is lost, so `reset` goes by this.
   */
  private shown: { boards: Map<number, number>; card: number | null } = { boards: new Map(), card: null };
  private readonly out: TkSend;

  constructor(out: TkSend, inbox?: TaskInbox) {
    this.out = out;
    if (inbox) {
      this.boards = inbox.boards;
      this.notices = inbox.notices;
      this.goto = inbox.goto;
      this.error = inbox.error;
    }
  }

  /** Send any `tk.*` message (the UI builds the rest of them: labels, fields, checks, members, archive). */
  send(msg: { t: string; [k: string]: unknown }) {
    this.out(msg);
  }

  goTo(board: number, card: number) {
    this.goto.value = { board, card };
  }

  /** Drop everything and ask again for what is on screen: the socket connected, perhaps after the screen opened. */
  reset() {
    const had = Object.entries(this.open.value);
    const ids = new Set([...had.map(([b]) => Number(b)), ...this.shown.boards.keys()]);
    const archives = had.filter(([, s]) => s.archived).map(([b]) => Number(b));
    const card = this.shown.card ?? this.detail.value?.card;
    this.wantNew.clear();
    this.pendingItems.clear();
    this.open.value = {};
    this.detail.value = null;
    this.send({ t: 'tk.boards' });
    for (const b of ids) this.send({ t: 'tk.open', board: b });
    for (const b of archives) this.loadArchive(b);
    if (card) this.send({ t: 'tk.card.open', id: card });
  }

  private patch(board: number, f: (s: TkBoardState) => TkBoardState) {
    const s = this.open.value[board];
    if (s) this.open.value = { ...this.open.value, [board]: f(s) };
  }
  private boardOf(msg: { board: number }) {
    return msg.board;
  }

  /** A server message. Returns true when it was a task message. */
  handle(m: { t: string }): boolean {
    if (m.t === 'error') {
      const code = (m as unknown as { code?: string }).code;
      if (code?.startsWith('tk_')) {
        this.wantNew.clear(); // what I asked for was refused
        this.error.value = code;
        return true;
      }
      return false;
    }
    if (!m.t.startsWith('tk.')) return false;
    const msg = m as TaskServerMsg;
    switch (msg.t) {
      case 'tk.boards':
        this.boards.value = msg.boards;
        this.projects.value = msg.projects ?? [];
        break;
      case 'tk.project.created':
        if (msg.ref) this.projectMade.value = { id: msg.id, ref: msg.ref };
        break;
      case 'tk.sprint':
        this.patch(msg.sprint.board, (s) => ({ ...s, sprints: put(s.sprints, msg.sprint) }));
        break;
      case 'tk.sprint.gone':
        // its cards go back to being in no sprint
        this.patch(msg.board, (s) => ({
          ...s,
          sprints: s.sprints.filter((x) => x.id !== msg.id),
          cards: s.cards.map((c) => outOf(c, msg.id)),
          templates: s.templates.map((c) => outOf(c, msg.id)),
        }));
        break;
      case 'tk.rule':
        this.patch(msg.rule.board, (s) => ({ ...s, rules: put(s.rules, msg.rule) }));
        break;
      case 'tk.rule.gone':
        this.patch(msg.board, (s) => ({ ...s, rules: s.rules.filter((x) => x.id !== msg.id) }));
        break;
      case 'tk.rule.left':
        this.unruled.value = msg.cards;
        break;
      case 'tk.list.watching':
        this.patch(msg.board, (s) => ({ ...s, listWatch: msg.ids }));
        break;
      case 'tk.activity': {
        // an older page goes under what is shown; anything else starts again from the top
        const was = msg.older ? this.activity.value : null;
        const under = was?.board === msg.board ? was : null;
        this.activity.value = {
          board: msg.board,
          log: [...(under?.log ?? []), ...msg.log],
          cards: { ...under?.cards, ...msg.cards },
          former: { ...under?.former, ...msg.former },
          more: msg.more,
        };
        break;
      }
      case 'tk.board.created': {
        // only a board I asked for (my own `ref`) is opened: a broadcast of someone else's board never is
        if (msg.ref && this.wantNew.delete(msg.ref)) this.created.value = msg.board;
        break;
      }
      case 'tk.myitems':
        this.myItems.value = msg.items;
        break;
      case 'tk.board':
        // the list holds the only copy of a board's own line (its name, my role, my star): this one is the newest
        if (this.boards.value)
          this.boards.value = this.boards.value.map((b) => (b.id === msg.board.id ? msg.board : b));
        this.open.value = {
          ...this.open.value,
          [msg.board.id]: {
            members: msg.members,
            lists: msg.lists,
            cards: msg.cards,
            templates: msg.templates,
            labels: msg.labels,
            fields: msg.fields,
            watching: msg.watching,
            sprints: msg.sprints ?? [],
            rules: msg.rules ?? [],
            listWatch: msg.listWatch ?? [],
          },
        };
        break;
      case 'tk.members':
        this.patch(this.boardOf(msg), (s) => ({ ...s, members: msg.members }));
        break;
      case 'tk.list':
        // one that somebody renamed while it was being put away stays in the archive
        this.patch(msg.list.board, (s) => {
          const l = msg.list;
          const keep = (xs: TkList[], here: boolean) => (here ? put(xs, l) : xs.filter((x) => x.id !== l.id));
          return {
            ...s,
            lists: keep(s.lists, !l.arch),
            archived: s.archived && { ...s.archived, lists: keep(s.archived.lists, !!l.arch) },
          };
        });
        break;
      case 'tk.card': {
        // in one of three places: on the board, among the templates or in the archive
        const c = msg.card;
        const keep = (xs: TkCard[], here: boolean) => (here ? put(xs, c) : xs.filter((x) => x.id !== c.id));
        this.patch(c.board, (s) => ({
          ...s,
          cards: keep(s.cards, !c.arch && !c.tpl),
          templates: keep(s.templates, !c.arch && c.tpl),
          archived: s.archived && { ...s.archived, cards: keep(s.archived.cards, !!c.arch) },
        }));
        break;
      }
      case 'tk.label':
        this.patch(msg.label.board, (s) => ({ ...s, labels: put(s.labels, msg.label) }));
        break;
      case 'tk.field':
        this.patch(msg.field.board, (s) => ({ ...s, fields: put(s.fields, msg.field) }));
        break;
      case 'tk.gone':
        this.gone(msg.kind, msg.id, msg.board);
        break;
      case 'tk.detail': {
        const waiting = this.pendingItems.get(msg.card);
        const first = byPos(msg.checks)[0];
        if (waiting && first) {
          this.pendingItems.delete(msg.card);
          this.sendItems(first.id, waiting);
        }
        this.detail.value = {
          card: msg.card,
          desc: msg.desc,
          checks: msg.checks,
          items: msg.items,
          comments: msg.comments,
          comTotal: msg.comTotal,
          log: msg.log,
          watching: msg.watching,
          former: msg.former ?? {},
          files: msg.files ?? [],
          links: msg.links ?? [],
          votes: msg.votes ?? [],
        };
        this.mark(msg.card, msg.watching);
        break;
      }
      case 'tk.file': {
        // a file was renamed: the open card's list shows it under its new name
        const d = this.detail.value;
        if (d && d.card === msg.card)
          this.detail.value = { ...d, files: d.files.map((f) => (f.id === msg.file.id ? msg.file : f)) };
        break;
      }
      case 'tk.archived':
        this.patch(msg.board, (s) => ({ ...s, archived: { lists: msg.lists, cards: msg.cards } }));
        break;
      case 'tk.found':
        this.found.value = { q: msg.q, hits: msg.hits, lists: msg.lists ?? [], labels: msg.labels ?? [] };
        break;
      case 'tk.notices':
        this.notices.value = { items: msg.items, unread: msg.unread, off: msg.off };
        break;
    }
    return true;
  }

  /** My "watching" mark on a card's face: the server sends it with the board and with an open card only. */
  private mark(card: number, on: boolean) {
    for (const [board, s] of Object.entries(this.open.value))
      if (s.watching.includes(card) !== on && [...s.cards, ...s.templates].some((c) => c.id === card))
        this.patch(Number(board), (x) => ({
          ...x,
          watching: on ? [...x.watching, card] : x.watching.filter((c) => c !== card),
        }));
  }

  private gone(kind: string, id: number, board?: number) {
    if (kind === 'board') {
      this.shown.boards.delete(id);
      const { [id]: _, ...rest } = this.open.value;
      this.open.value = rest;
      if (this.boards.value) this.boards.value = this.boards.value.filter((b) => b.id !== id);
      return;
    }
    const drop = (s: TkBoardState): TkBoardState => {
      // A column that was on the board went to the archive: somebody may have one of its cards open, so they stay (no view
      // shows them). One that was not on it any more was deleted, with its cards.
      const deleted = kind === 'list' && !s.lists.some((x) => x.id === id);
      const stays = (c: TkCard) => !(kind === 'card' && c.id === id) && !(deleted && c.list === id);
      return {
        ...s,
        lists: kind === 'list' ? s.lists.filter((x) => x.id !== id) : s.lists,
        cards: s.cards.filter(stays),
        templates: s.templates.filter(stays),
        labels: kind === 'label' ? s.labels.filter((x) => x.id !== id) : s.labels,
        fields: kind === 'field' ? s.fields.filter((x) => x.id !== id) : s.fields,
        archived: s.archived && {
          lists: kind === 'list' ? s.archived.lists.filter((x) => x.id !== id) : s.archived.lists,
          cards: s.archived.cards.filter(stays),
        },
      };
    };
    if (board !== undefined) this.patch(board, drop);
    else for (const b of Object.keys(this.open.value)) this.patch(Number(b), drop);
    if (kind === 'card' && this.detail.value?.card === id) this.detail.value = null;
  }

  // ---- reads ----
  private card(id: number): TkCard | undefined {
    for (const s of Object.values(this.open.value)) {
      const c = s.cards.find((x) => x.id === id);
      if (c) return c;
    }
    return undefined;
  }
  lists(board: number) {
    const s = this.open.value[board];
    return s ? byPos(s.lists.filter((l) => !l.arch)) : [];
  }
  cards(board: number, list: number) {
    const s = this.open.value[board];
    return s ? byPos(s.cards.filter((c) => c.list === list && !c.arch)) : [];
  }

  // ---- actions (each one is one message; the reply updates the signals) ----
  loadBoards() {
    this.send({ t: 'tk.boards' });
  }
  openBoard(board: number) {
    const parts = this.shown.boards.get(board) ?? 0;
    this.shown.boards.set(board, parts + 1);
    if (!parts || !this.open.value[board]) this.send({ t: 'tk.open', board });
  }
  /** The board on screen is closed: nobody sees any more what would be taken back. */
  closeBoard(board: number) {
    this.undos.clear();
    this.leaveBoard(board);
  }
  /** One part of the screen does not need this board any more. The last one closes it. */
  leaveBoard(board: number) {
    const parts = (this.shown.boards.get(board) ?? 1) - 1;
    if (parts > 0) {
      this.shown.boards.set(board, parts);
      return;
    }
    this.shown.boards.delete(board);
    const { [board]: _, ...rest } = this.open.value;
    this.open.value = rest;
    this.send({ t: 'tk.close', board });
  }
  loadArchive(board: number) {
    this.send({ t: 'tk.archive', board });
  }
  /** Follow a card. The server answers only while the card is open, so its face gets the mark here. */
  watchCard(id: number, on: boolean) {
    this.send({ t: 'tk.watch', card: id, on });
    this.mark(id, on);
  }
  openCard(id: number) {
    this.shown.card = id;
    this.send({ t: 'tk.card.open', id });
  }
  closeCard() {
    this.shown.card = null;
    this.detail.value = null;
    this.send({ t: 'tk.card.close' });
  }
  /** Text and/or filters; the server looks across every board I can see. */
  search(q: string, f?: TkSearchFilter, sort?: 'active' | 'due' | 'title' | 'created', dir?: 1 | -1) {
    this.send({
      t: 'tk.search',
      ...(q ? { q } : {}),
      ...(f ? { f } : {}),
      ...(sort ? { sort } : {}),
      ...(dir ? { dir } : {}),
    });
  }
  loadMyItems() {
    this.send({ t: 'tk.items.mine' });
  }
  /** Copy a card with the chosen parts (to another list when `list` is given); the copy arrives as `tk.card`. */
  copyCard(id: number, o: { list?: number; title?: string; with: TkCopyWith }) {
    this.send({
      t: 'tk.card.copy',
      id,
      ...(o.list ? { list: o.list } : {}),
      ...(o.title ? { title: o.title } : {}),
      with: o.with,
    });
  }
  renameFile(id: string, name: string) {
    this.send({ t: 'tk.file.rename', id, name });
  }
  copyList(id: number, name?: string) {
    this.send({ t: 'tk.list.copy', id, ...(name ? { name } : {}) });
  }
  sortList(id: number, by: 'title' | 'due', dir?: 1 | -1) {
    this.send({ t: 'tk.list.sort', id, by, ...(dir ? { dir } : {}) });
  }
  /** Every card of a list at once: to another list of the board, or (with no `to`) to the archive. */
  clearList(id: number, to?: number) {
    this.send({ t: 'tk.list.clear', id, ...(to === undefined ? {} : { to }) });
  }
  /** A new board from a ready-made one; the server fills it in the same step. */
  addBoard(
    name: string,
    extra: { kit?: TkKit; color?: string; vis?: 'members' | 'house'; members?: string[]; project?: number } = {},
  ) {
    const ref = this.ref();
    this.wantNew.add(ref);
    this.send({ t: 'tk.board.add', name, ref, ...extra });
  }
  copyBoard(from: number, name: string, cards?: boolean, project?: number) {
    const ref = this.ref();
    this.wantNew.add(ref);
    this.send({
      t: 'tk.board.copy',
      from,
      name,
      ref,
      ...(cards === undefined ? {} : { cards }),
      ...(project === undefined ? {} : { project }),
    });
  }
  /** Returns the `ref` that comes back in `projectMade`. */
  addProject(p: { name: string; desc?: string; color?: string; start?: string; due?: string }): string {
    const ref = this.ref();
    this.send({ t: 'tk.project.add', ref, ...p });
    return ref;
  }
  /** The newest entries of a board's history, or the ones before `before`. */
  loadActivity(board: number, before?: number) {
    if (this.activity.value?.board !== board) this.activity.value = null;
    this.send({ t: 'tk.activity', board, ...(before === undefined ? {} : { before }) });
  }
  private refN = 0;
  private ref() {
    return `r${Date.now().toString(36)}${(this.refN++).toString(36)}`;
  }
  addList(board: number, name: string, after?: number | null) {
    this.send({ t: 'tk.list.add', board, name, ...(after === undefined ? {} : { after }) });
  }
  moveList(id: number, after: number | null) {
    this.send({ t: 'tk.list.move', id, after });
  }
  addCard(
    list: number,
    title: string,
    after?: number | null,
    from?: number,
    extra: { who?: string[]; due?: string; dueTime?: string; lbs?: number[]; pts?: number; more?: string[] } = {},
  ) {
    this.send({
      t: 'tk.card.add',
      list,
      title,
      ...(after === undefined ? {} : { after }),
      ...(from ? { from } : {}),
      ...extra,
    });
  }
  /**
   * Change fields of a card. Returns the way back, when there is one. `had` is what a change that is taken back now had
   * put there, for what a card does not say of itself.
   */
  editCard(id: number, fields: Record<string, unknown>, had?: Record<string, unknown>): UndoStep | undefined {
    const c = this.card(id);
    const m = c?.mirror;
    // through a mirror the card itself is changed: with its own board open too, all there is to give back is known
    if (m?.card && this.card(m.card)) return this.editCard(m.card, fields, had);
    const open = this.detail.value;
    const desc = open?.card === id ? open.desc : (had?.desc as string | undefined);
    const x = c && undoing({ ...c, desc }, fields);
    const above = c && this.above(c);
    this.send({ t: 'tk.card.edit', id, ...fields });
    if (!x) return;
    const back = () => {
      const now = this.card(id);
      const at = now?.list;
      this.editCard(id, this.still(m?.board ?? c.board, x.was), fields);
      // the tick had sent it to the column for finished work: open again, it goes back to where it lay
      const over = this.open.value[c.board]?.lists.find((l) => l.id === at)?.stage === 'done';
      if (x.was.done !== false) return;
      if (m?.card && m.list && now?.mirror?.list !== m.list) this.send({ t: 'tk.card.move', id: m.card, list: m.list });
      else if (!m && at !== c.list && over) this.send({ t: 'tk.card.move', id, list: c.list, after: above });
    };
    return this.undos.add({ kind: x.kind, title: c.title, back });
  }
  /** Without the people, the labels and the sprint that left the board since: the server would refuse all of it. */
  private still(board: number, was: Record<string, unknown>) {
    const s = this.open.value[board];
    if (!s) return was;
    const next = { ...was };
    if (Array.isArray(was.who)) next.who = was.who.filter((u) => s.members.some((m) => m.uid === u));
    if (Array.isArray(was.lbs)) next.lbs = was.lbs.filter((l) => s.labels.some((x) => x.id === l));
    if (was.sprint && !s.sprints.some((x) => x.id === was.sprint)) next.sprint = null;
    return next;
  }
  /** The card above this one in its column, or null for the first. */
  private above(c: TkCard): number | null {
    const col = this.cards(c.board, c.list);
    return col[col.findIndex((x) => x.id === c.id) - 1]?.id ?? null;
  }
  /** Put a card into a list, after another card of it (null = first, left out = last). */
  moveCard(id: number, list: number, after?: number | null): UndoStep | undefined {
    const c = this.card(id);
    const above = c ? this.above(c) : null;
    this.send({ t: 'tk.card.move', id, list, ...(after === undefined ? {} : { after }) });
    // (let go where it was picked up)
    if (!c || (list === c.list && after === above)) return;
    return this.undos.add({ kind: 'move', title: c.title, back: () => this.moveCard(id, c.list, above) });
  }
  /** Off the board and into the archive, or back again. A mirror only goes: the card it shows is not touched. */
  archiveCard(id: number, title: string, on = true, kind: 'archive' | 'mirror' = 'archive'): UndoStep {
    this.send({ t: on ? 'tk.card.archive' : 'tk.card.restore', id });
    return this.undos.add({ kind, title, back: () => this.archiveCard(id, title, !on, kind) });
  }
  /** Show a card in one more place: in this list, on top or at the end. */
  mirrorCard(id: number, list: number, top = false) {
    this.send({ t: 'tk.card.mirror', id, list, ...(top ? { after: null } : {}) });
  }
  setValue(card: number, field: number, value: string | number | boolean | null) {
    this.send({ t: 'tk.val.set', card, field, value });
  }
  /** Add checklist items: the card's one checklist is made first when there is none. */
  addItems(card: number, texts: string[], check?: number) {
    if (check) return this.sendItems(check, texts);
    this.pendingItems.set(card, [...(this.pendingItems.get(card) ?? []), ...texts]);
    this.send({ t: 'tk.check.add', card, title: 'เช็กลิสต์' });
  }
  /** Lines pasted together go in as few messages as fit: one message a line is faster than the server lets through. */
  private sendItems(check: number, texts: string[]) {
    const groups: string[][] = [];
    let room = 0;
    for (const text of texts) {
      if (room < text.length || groups.at(-1)!.length >= TK_MAX_ITEMS) {
        groups.push([]);
        room = ITEMS_PER_MESSAGE;
      }
      groups.at(-1)!.push(text);
      room -= text.length + 4;
    }
    for (const [text, ...more] of groups)
      this.send({ t: 'tk.item.add', check, text, ...(more.length ? { more } : {}) });
  }
  addComment(card: number, text: string, att?: string[]) {
    this.send({ t: 'tk.com.add', card, text, ...(att?.length ? { att } : {}) });
  }
  react(id: number, emoji: string) {
    this.send({ t: 'tk.com.react', id, emoji });
  }
  /** Ask for my notices (the answer fills `notices`). */
  loadNotices() {
    this.send({ t: 'tk.notices' });
  }
  /** Switch one kind of notice (and its push) on or off for me; the server answers with the new `off` list. */
  setNotify(kind: TkNoticeKind, on: boolean) {
    this.send({ t: 'tk.notify', kind, on });
  }
  markRead(ids?: number[]) {
    this.send({ t: 'tk.notice.read', ...(ids ? { ids } : {}) });
  }
}

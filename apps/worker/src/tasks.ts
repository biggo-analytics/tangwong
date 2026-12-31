import {
  isTkDay,
  type MeetLink,
  type MeetTarget,
  type SpaceClientMsg,
  type SpaceServerMsg,
  TK_ATT_MAX,
  TK_DETAIL_COMMENTS,
  TK_HOUSE_QUOTA,
  TK_MAX_BOARDS,
  TK_MAX_BOARDS_ALL,
  TK_MAX_BOARDS_PER_PERSON,
  TK_MAX_CARDS_ACTIVE,
  TK_MAX_CARDS_HOUSE,
  TK_MAX_CHECKS,
  TK_MAX_COMMENTS,
  TK_MAX_FIELDS,
  TK_MAX_ITEMS,
  TK_MAX_LABELS,
  TK_MAX_LISTS,
  TK_MAX_OPEN,
  TK_MAX_OPTIONS,
  TK_MYITEMS_MAX,
  TK_NAME_MAX,
  type TkBoardSummary,
  type TkCard,
  type TkChecklist,
  type TkComment,
  type TkField,
  type TkFieldValue,
  type TkFile,
  type TkItem,
  type TkLabel,
  type TkLink,
  type TkList,
  type TkLogEntry,
  type TkMember,
  type TkNotice,
  type TkNoticeKind,
  type TkRole,
  type TkRule,
  type TkStage,
} from '@tangwong/protocol';
import { dueAt, reminderMinutes, TK_KIT_INFO } from '@tangwong/protocol/task-logic';
import { BANGKOK } from './bangkok';
import { contains } from './sql-text';
import { activity, dropWatches, linkMsg, listWatch, star, vote, watchedLists } from './task-extra';
import { buildKit } from './task-kits';
import { addMirror, mirrorFaces, mirrorsOf, placeMirror, putMirror, veiled } from './task-mirror';
import {
  addCard,
  addComment,
  archiveCard,
  type Batch,
  clearList,
  entered,
  joinSprint,
  moveCard,
  newBatch,
  roomFor,
  setDone,
  setDue,
} from './task-ops';
import { between, POS_REBALANCE, spread } from './task-pos';
import { dropLostProjects, projectMsg, projectsFor, seesProject } from './task-projects';
import { copyRules, forgetInRules, rearm, ruleMsg, rulesOf, runRules, timedRules } from './task-rules';
import { ensureSprint, sendSprint, sprintMsg, sprintsOf } from './task-sprints';

export { dueAt } from '@tangwong/protocol/task-logic';
export { between, POS_REBALANCE, spread } from './task-pos';

/*
 * Task boards (ADR 0038). Boards, lists, cards, checklists, comments, custom fields and an activity log in SpaceDO's
 * SQLite, with the handlers here and only a thin host interface into SpaceDO. Broadcast goes by board membership
 * (a socket that opened a board AND may see it), never by proximity. ADR 0050 put projects, sprints, rules, links and
 * votes beside it in files of their own (`task-*.ts`); what can happen to a card is in `task-ops.ts`. Those files use
 * the members of this class that take rows and ids without checking who asks: their callers have checked.
 *
 * Two decisions are isolated on purpose, so the user can change them with a small follow-up:
 *  - `mayCreateBoard`: who may start a board (today: every house member).
 *  - `leave` and `erase`: leaving or removal keeps what a person wrote (with their name); forgetting erases it.
 */

export type TaskMsg = Extract<SpaceClientMsg, { t: `tk.${string}` }>;
type Msg = TaskMsg;
type Sql = SqlStorage;
type Row<T> = { [K in keyof T]: T[K] };

// ── what SpaceDO gives this module ──────────────────────────────────────────────────────────────────────────────────

export interface TaskPeer {
  ws: WebSocket;
  uid: string;
  /** Boards this socket opened, and the card whose detail it shows. */
  tkb: number[];
  tkc?: number;
}

export interface TaskHost {
  sql: Sql;
  tx<T>(fn: () => T): T;
  now(): number;
  /** An active member of the house (not banned, not gone). */
  isMember(uid: string): boolean;
  /** The house owner or a co-owner. */
  isHouseAdmin(uid: string): boolean;
  peers(): TaskPeer[];
  setOpen(ws: WebSocket, open: { tkb: number[]; tkc?: number }): void;
  /** Send a message, and charge its length to whoever's message is being handled (`spend`). */
  send(ws: WebSocket, msg: SpaceServerMsg): void;
  /** A push to people who are not in the house right now. Titles are short. */
  push(uids: string[], actor: string, key: string, body: string): void;
  /** Something to do at a time (a due-soon check); the host folds it into the house alarm. */
  wake(): void;
  /** Files left the boards (they are in `tk_filegone`): the host removes their bytes. */
  filesGone(): void;
  /** Copies of files were asked for (they are in `tk_filecopy`): the host makes them. */
  filesCopied(): void;
}

const DAY_MS = 86_400_000;
/** An upload nothing names is dropped after this. */
const FILE_PENDING_MS = DAY_MS;
/** What a card without a reminder of its own gets, in minutes before it is due. */
const DUE_AHEAD = 1440;
const LOG_PER_CARD = 100;
/** Up to this many cards changed at once are pushed one by one; more become one push that says how many. */
const PUSH_EACH = 3;
const LOG_PER_BOARD = 1000;
/** A history is cut every so many lines, not on each one: cutting reads all of it. */
const LOG_CUT = 16;
const NOTICE_KEEP = 200;
const SENT_KEEP_MS = 60 * DAY_MS;
/** The work of one member, in cards changed: this many at once, and then as many a second (`workLeft`). */
const WORK_BURST = 6000;
const WORK_PER_SECOND = 400;
/** The longest anybody waits after something very large, in work they still owe. */
const WORK_OWED = 12_000;
/** Checklist lines one copy of a column or a board may bring along: with these it still takes well under a second. */
const COPY_ITEMS = 50_000;
/** With more dates and rules than this to go through, an edit leaves them to the alarm, which comes at the latest this soon. */
const LOOK_NOW = 5000;
const LOOK_LATER_MS = 30_000;
/** What a rule did at a due date is remembered longer: it must not run again on a card left overdue. */
const SENT_RULE_KEEP_MS = 400 * DAY_MS;
const MENTION = /<@([A-Za-z0-9_]{1,64})>/g;
const VAR_CHUNK = 80;

export type BoardRow = {
  id: number;
  name: string;
  color: string;
  vis: 'members' | 'house';
  tpl: number;
  by: string;
  descr: string;
  /** When it was closed: off the list, and nothing on it changes. */
  closed: number | null;
  project: number | null;
  agile: number;
};
export type ListRow = {
  id: number;
  board: number;
  name: string;
  pos: string;
  arch: number | null;
  color: string;
  lim: number;
  stage: TkStage;
};
export type SprintRow = {
  id: number;
  board: number;
  name: string;
  goal: string;
  start: string;
  fin: string;
  state: 'plan' | 'on' | 'done';
  began: number | null;
  ended: number | null;
  stat: string;
};
export type CardRow = {
  id: number;
  board: number;
  list: number;
  title: string;
  descr: string;
  pos: string;
  start: string;
  due: string;
  due_time: string;
  rem: string;
  rep: string;
  done: number;
  cover: string;
  tpl: number;
  arch: number | null;
  att: string;
  by: string;
  created: number;
  active: number;
  pts: number | null;
  sprint: number | null;
  done_at: number | null;
  /** The card this one only shows (ADR 0052): then it has a place of its own and no content. */
  mirror: number | null;
};

/** What a card's face is made from: whether there is a description, and not the text (a full board has megabytes of it). */
export type FaceRow = Omit<CardRow, 'descr'> & { described: number };
const FACE_COLUMNS = `id, board, list, title, descr != '' AS described, pos, start, due, due_time, rem, rep, done, cover, tpl, arch,
  att, by, created, active, pts, sprint, done_at, mirror`;

/** Which parts of a card a copy takes (`tk.card.copy` with). */
type CopyWith = NonNullable<Extract<Msg, { t: 'tk.card.copy' }>['with']>;

/** A new attachment id (the same shape the upload route makes). */
const fileId = () => {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return `t${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
};

export const parse = <T>(s: string, fallback: T): T => {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

/** A board with its numbers: people, and cards (done ones too) in columns that are not archived. */
const COUNTED = `SELECT b.id, b.name, b.color, b.vis, b.tpl, substr(b.descr, 1, 160) AS descr, b.closed, b.project, b.agile,
    (SELECT COUNT(*) FROM tk_members WHERE board = b.id) AS members, COALESCE(c.n, 0) AS cards, COALESCE(c.d, 0) AS done
  FROM tk_boards b LEFT JOIN (SELECT board, COUNT(*) AS n, SUM(done) AS d FROM tk_cards WHERE arch IS NULL AND tpl = 0
    AND mirror IS NULL AND list NOT IN (SELECT id FROM tk_lists WHERE arch IS NOT NULL) GROUP BY board) c ON c.board = b.id`;
type Counts = Omit<BoardRow, 'by'> & { members: number; cards: number; done: number };

const boardFace = (b: Counts, role: TkRole | null, watch: boolean, starred: boolean): TkBoardSummary => ({
  id: b.id,
  name: b.name,
  color: b.color,
  vis: b.vis,
  tpl: !!b.tpl,
  role,
  members: b.members,
  cards: b.cards,
  watch,
  ...(b.done ? { done: b.done } : {}),
  ...(b.descr ? { desc: b.descr } : {}),
  ...(b.closed ? { closed: b.closed } : {}),
  ...(b.project ? { project: b.project } : {}),
  ...(b.agile ? { agile: true } : {}),
  ...(starred ? { star: true } : {}),
});

export class TaskBoards {
  constructor(readonly h: TaskHost) {}

  get sql() {
    return this.h.sql;
  }

  // ── the two decisions kept in one place each ──────────────────────────────────────────────────────────────────

  /** Who may start a board. ADR 0038: every house member (no extra permission); change here if that changes. */
  mayCreateBoard(uid: string): boolean {
    return this.h.isMember(uid);
  }

  /**
   * A person leaves or is removed (ADR 0038 "Privacy"): they leave every board and every assignee and watch list and
   * lose their notices and switches. What they wrote stays, as chat keeps a former member's messages: comments,
   * reactions, the history and the cards they made, with their name kept in `tk_former` so it can still be shown.
   * `name` is the name they had; forgetting is `erase`, which runs first and leaves nothing to show it beside.
   */
  leave(uid: string, name: string) {
    const boards = this.sql
      .exec<{ board: number }>('SELECT board FROM tk_members WHERE uid = ?', uid)
      .toArray()
      .map((r) => r.board);
    const cards = this.cardsWith(uid);
    const rules = new Map(boards.map((b) => [b, rulesOf(this, b)]));
    const touched = new Set<number>(boards);
    this.h.tx(() => {
      for (const board of boards) this.dropMember(board, uid);
      this.sql.exec('DELETE FROM tk_card_members WHERE uid = ?', uid);
      this.sql.exec("UPDATE tk_items SET who = '' WHERE who = ?", uid);
      this.sql.exec('DELETE FROM tk_watch WHERE uid = ?', uid);
      for (const t of ['tk_list_watch', 'tk_stars', 'tk_votes']) this.sql.exec(`DELETE FROM ${t} WHERE uid = ?`, uid);
      this.sql.exec('DELETE FROM tk_notice WHERE uid = ?', uid);
      // an upload nothing names yet is nobody's but theirs
      this.releaseAttachments(this.fileIds('uid = ? AND card IS NULL', uid));
      this.sql.exec('DELETE FROM tk_sent WHERE substr(key, 1, ?) = ?', uid.length + 1, `${uid}:`);
      this.sql.exec('DELETE FROM kv WHERE k = ?', `tkn:${uid}`);
      // keep the name only while something they wrote is left to show it beside
      const wrote =
        this.sql.exec('SELECT 1 FROM tk_comments WHERE uid = ? LIMIT 1', uid).toArray().length +
        this.sql.exec('SELECT 1 FROM tk_reacts WHERE uid = ? LIMIT 1', uid).toArray().length +
        this.sql
          .exec('SELECT 1 FROM tk_log WHERE uid = ? OR instr(data, ?) > 0 LIMIT 1', uid, JSON.stringify(uid))
          .toArray().length +
        this.sql.exec('SELECT 1 FROM tk_cards WHERE by = ? LIMIT 1', uid).toArray().length +
        this.sql.exec('SELECT 1 FROM tk_links WHERE uid = ? LIMIT 1', uid).toArray().length +
        this.sql.exec('SELECT 1 FROM tk_files WHERE uid = ? LIMIT 1', uid).toArray().length;
      if (wrote) this.sql.exec('INSERT OR REPLACE INTO tk_former(uid, name) VALUES (?, ?)', uid, name);
    });
    for (const c of cards) {
      const row = this.sql.exec<{ board: number }>('SELECT board FROM tk_cards WHERE id = ?', c).toArray()[0];
      if (row) touched.add(row.board);
    }
    // a board nobody belongs to any more goes with its cards
    for (const board of boards)
      if (this.board(board) && this.count('SELECT COUNT(*) AS n FROM tk_members WHERE board = ?', board) === 0) {
        this.deleteBoard(board);
        touched.delete(board);
      }
    dropLostProjects(this);
    // the screens still showing what is gone
    for (const board of touched) {
      if (!this.board(board)) continue;
      const there = cards.filter((id) => this.cardBoard(id) === board);
      this.tellWithout(board, there, rules.get(board) ?? []);
    }
    // boards that went with their last member may have held the last of what this person wrote
    this.pruneFormer();
    this.refreshLists();
    this.h.wake();
  }

  /** Drop the kept names of people who are members again or have nothing left that they wrote. */
  pruneFormer() {
    for (const r of this.sql.exec<{ uid: string }>('SELECT uid FROM tk_former').toArray()) {
      const left =
        !this.h.isMember(r.uid) &&
        this.sql
          .exec(
            `SELECT 1 FROM tk_comments WHERE uid = ?1 UNION ALL SELECT 1 FROM tk_reacts WHERE uid = ?1
             UNION ALL SELECT 1 FROM tk_cards WHERE by = ?1 UNION ALL SELECT 1 FROM tk_links WHERE uid = ?1
             UNION ALL SELECT 1 FROM tk_log WHERE uid = ?1 OR instr(data, ?2) > 0 LIMIT 1`,
            r.uid,
            JSON.stringify(r.uid),
          )
          .toArray().length > 0;
      if (!left) this.sql.exec('DELETE FROM tk_former WHERE uid = ?', r.uid);
    }
  }

  /**
   * A person forgets themselves (PDPA erasure, the same flow that erases their chat): their comments, reactions and
   * history go, the cards and boards they made lose their name, and so do the notices that name them. Boards and
   * assignments are `leave`'s. Safe to run for someone who has already gone (the operator's erasure of a removed
   * member).
   */
  erase(uid: string) {
    this.eraseFiles(uid);
    const cards = this.sql
      .exec<{ card: number }>(
        `SELECT card FROM tk_comments WHERE uid = ?1 UNION SELECT card FROM tk_log WHERE uid = ?1 AND card IS NOT NULL
         UNION SELECT card FROM tk_links WHERE uid = ?1 UNION SELECT card FROM tk_votes WHERE uid = ?1`,
        uid,
      )
      .toArray()
      .map((r) => r.card);
    this.h.tx(() => {
      this.sql.exec(
        'DELETE FROM tk_reacts WHERE uid = ? OR comment IN (SELECT id FROM tk_comments WHERE uid = ?)',
        uid,
        uid,
      );
      this.sql.exec('DELETE FROM tk_comments WHERE uid = ?', uid);
      // the history keeps no trace of the person: their own entries go, and so do those that name them as the target
      this.sql.exec('DELETE FROM tk_log WHERE uid = ? OR instr(data, ?) > 0', uid, JSON.stringify(uid));
      this.sql.exec('DELETE FROM tk_notice WHERE uid = ? OR actor = ?', uid, uid);
      this.sql.exec("UPDATE tk_cards SET by = '' WHERE by = ?", uid);
      for (const t of ['tk_boards', 'tk_projects', 'tk_rules'])
        this.sql.exec(`UPDATE ${t} SET by = '' WHERE by = ?`, uid);
      // a link stays with the card like the rest of its content, without who put it there
      this.sql.exec("UPDATE tk_links SET uid = '' WHERE uid = ?", uid);
      for (const t of ['tk_list_watch', 'tk_stars', 'tk_votes']) this.sql.exec(`DELETE FROM ${t} WHERE uid = ?`, uid);
      this.sql.exec('DELETE FROM tk_former WHERE uid = ?', uid);
    });
    this.eraseMeetingNames(uid);
    const touched = new Set<number>();
    for (const c of cards) {
      const row = this.sql.exec<{ board: number }>('SELECT board FROM tk_cards WHERE id = ?', c).toArray()[0];
      if (row) touched.add(row.board);
    }
    for (const board of touched) {
      const ids = cards.filter(
        (id) => this.sql.exec('SELECT 1 FROM tk_cards WHERE id = ? AND board = ?', id, board).toArray().length,
      );
      this.tellCards(ids);
      for (const id of ids) this.tellDetail(id);
    }
    this.refreshLists();
  }

  // ── attachments (ADR 0041): rows here say who may see a file, FileDO holds its bytes ─────────────────────────

  /** Rename an attachment: members of its board, on a card that has it (an unused upload has no card to rename on). */
  renameFile(ws: WebSocket, uid: string, m: Extract<Msg, { t: 'tk.file.rename' }>) {
    const f = this.sql
      .exec<{ card: number | null; name: string; uid: string }>(
        'SELECT card, name, uid FROM tk_files WHERE id = ?',
        m.id,
      )
      .toArray()[0];
    const c = f?.card ? this.cardRow(f.card) : undefined;
    if (!f || !c) return this.err(ws, 'tk_not_found');
    const b = this.need(ws, uid, c.board);
    if (!b) return;
    // the person who put it there, or an admin of the board
    if (f.uid !== uid && this.role(c.board, uid) !== 'admin') return this.err(ws, 'tk_not_allowed');
    // the extension stays: the name changes, the kind of file does not
    const ext = f.name.match(/\.[^./\\]{1,16}$/)?.[0] ?? '';
    const stem = ext && m.name.toLowerCase().endsWith(ext.toLowerCase()) ? m.name.slice(0, -ext.length) : m.name;
    const name = `${stem.slice(0, 120 - ext.length)}${ext}`;
    if (name !== f.name) {
      this.h.tx(() => {
        this.sql.exec('UPDATE tk_files SET name = ? WHERE id = ?', name, m.id);
        this.touch(c.id);
        this.log(c.board, c.id, uid, 'file.rename', { file: m.id, name });
      });
    }
    const file = this.sql
      .exec<Row<TkFile>>('SELECT id, uid, name, type, size, at FROM tk_files WHERE id = ?', m.id)
      .one();
    this.tell(c.board, { v: 1, t: 'tk.file', card: c.id, file });
  }

  /** Every delete path ends here: forget the rows now, and leave the bytes for the host to remove. */
  releaseAttachments(ids: string[]) {
    let gone = false;
    for (const id of ids)
      for (const r of this.sql.exec<{ id: string }>('DELETE FROM tk_files WHERE id = ? RETURNING id', id).toArray()) {
        this.sql.exec('DELETE FROM tk_filecopy WHERE id = ?', r.id);
        this.sql.exec('INSERT OR IGNORE INTO tk_filegone(id) VALUES (?)', r.id);
        gone = true;
      }
    if (gone) this.h.filesGone();
  }

  fileIds(where: string, ...p: (string | number)[]): string[] {
    return this.sql
      .exec<{ id: string }>(`SELECT id FROM tk_files WHERE ${where}`, ...p)
      .toArray()
      .map((r) => r.id);
  }

  /** May this upload be named by card `card`: it is there, on this board, and either new and theirs or already its. */
  mayAttach(id: string, uid: string, board: number, card: number | null): boolean {
    const f = this.sql
      .exec<{ board: number; card: number | null; uid: string }>(
        'SELECT board, card, uid FROM tk_files WHERE id = ?',
        id,
      )
      .toArray()[0];
    if (!f || f.board !== board) return false;
    return f.card === null ? f.uid === uid : f.card === card;
  }

  /**
   * Hold a place for an upload: the person must be a member of the board and the house within its attachment quota.
   * The row is written first, so two uploads at once cannot both take the last space.
   */
  reserveFile(uid: string, f: Omit<TkFile, 'uid' | 'at'> & { board: number }) {
    const b = this.board(f.board);
    if (!b || !this.sees(b, uid)) return { ok: false, code: 'tk_not_found' } as const;
    if (!this.role(b.id, uid)) return { ok: false, code: 'tk_not_member' } as const;
    if (b.closed) return { ok: false, code: 'tk_closed' } as const;
    const used = this.filesUsed();
    if (used + f.size > TK_HOUSE_QUOTA) return { ok: false, code: 'tk_quota_full' } as const;
    this.sql.exec(
      'INSERT INTO tk_files(id, board, uid, name, type, size, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      f.id,
      f.board,
      uid,
      f.name,
      f.type,
      f.size,
      this.h.now(),
    );
    return { ok: true, used: used + f.size, before: used } as const;
  }

  /** The upload did not happen: drop the row (and whatever bytes may have arrived). */
  cancelFile(id: string) {
    this.h.tx(() => this.releaseAttachments([id]));
  }

  filesUsed(): number {
    return this.sql.exec<{ n: number }>('SELECT COALESCE(SUM(size), 0) AS n FROM tk_files').one().n;
  }

  /** The file, if this person may see it now: an unused upload is its uploader's alone, a used one the board's. */
  fileFor(uid: string, id: string): TkFile | null {
    const f = this.sql
      .exec<Row<TkFile> & { card: number | null }>(
        'SELECT id, uid, name, type, size, at, card FROM tk_files WHERE id = ?',
        id,
      )
      .toArray()[0];
    if (!f || !this.h.isMember(uid)) return null;
    const { card, ...file } = f;
    if (card === null) return file.uid === uid ? file : null;
    const c = this.cardRow(card);
    const b = c && this.board(c.board);
    return b && this.sees(b, uid) ? file : null;
  }

  /** Forget-me: every file this person uploaded leaves the cards and comments that name it. */
  eraseFiles(uid: string) {
    const ids = this.fileIds('uid = ?', uid);
    const gone = new Set(ids);
    const strip = (table: 'tk_cards' | 'tk_comments', row: { id: number; att: string }) => {
      const att = parse<string[]>(row.att, []);
      const kept = att.filter((a) => !gone.has(a));
      if (kept.length !== att.length)
        this.sql.exec(`UPDATE ${table} SET att = ? WHERE id = ?`, JSON.stringify(kept), row.id);
    };
    this.h.tx(() => {
      for (const table of ['tk_cards', 'tk_comments'] as const)
        for (const row of this.sql
          .exec<{ id: number; att: string }>(`SELECT id, att FROM ${table} WHERE att != '[]'`)
          .toArray())
          strip(table, row);
      this.releaseAttachments(ids);
    });
  }

  /** Drop uploads that nothing named within a day; returns when the next one is due. */
  sweepFiles(): number | null {
    const now = this.h.now();
    this.h.tx(() => this.releaseAttachments(this.fileIds('card IS NULL AND at <= ?', now - FILE_PENDING_MS)));
    const at = this.sql.exec<{ at: number | null }>('SELECT MIN(at) AS at FROM tk_files WHERE card IS NULL').one().at;
    return at === null ? null : at + FILE_PENDING_MS;
  }

  // ── reading ──────────────────────────────────────────────────────────────────────────────────────────────────

  board(id: number): BoardRow | undefined {
    return this.sql.exec<BoardRow>('SELECT * FROM tk_boards WHERE id = ?', id).toArray()[0];
  }

  list(id: number): ListRow | undefined {
    return this.sql.exec<ListRow>('SELECT * FROM tk_lists WHERE id = ?', id).toArray()[0];
  }

  /** The columns of a board in order, without the archived ones. */
  lists(board: number): ListRow[] {
    return this.sql
      .exec<ListRow>('SELECT * FROM tk_lists WHERE board = ? AND arch IS NULL ORDER BY pos', board)
      .toArray();
  }

  sprintRow(id: number): SprintRow | undefined {
    return this.sql.exec<SprintRow>('SELECT * FROM tk_sprints WHERE id = ?', id).toArray()[0];
  }

  /** The sprint a card joins when work on it begins: the running one, else the next planned one. */
  currentSprint(board: number): number | null {
    return (
      this.sql
        .exec<{ id: number }>(
          "SELECT id FROM tk_sprints WHERE board = ? AND state != 'done' ORDER BY state = 'plan', start = '', start, id LIMIT 1",
          board,
        )
        .toArray()[0]?.id ?? null
    );
  }

  role(board: number, uid: string): TkRole | null {
    const r = this.sql
      .exec<{ role: TkRole }>('SELECT role FROM tk_members WHERE board = ? AND uid = ?', board, uid)
      .toArray()[0];
    return r?.role ?? null;
  }

  /** May this person see the board: a member of it, or it is a house board and they are in the house. */
  sees(b: BoardRow, uid: string): boolean {
    if (!this.h.isMember(uid)) return false;
    return b.vis === 'house' || this.role(b.id, uid) !== null;
  }

  members(board: number): TkMember[] {
    return this.sql
      .exec<TkMember>('SELECT uid, role FROM tk_members WHERE board = ? ORDER BY at, uid', board)
      .toArray();
  }

  summary(b: BoardRow, uid: string): TkBoardSummary {
    const counts = this.sql.exec<Counts>(`${COUNTED} WHERE b.id = ?`, b.id).one();
    const mine = this.sql
      .exec<{ role: TkRole; watch: number }>(
        'SELECT role, watch FROM tk_members WHERE board = ? AND uid = ?',
        b.id,
        uid,
      )
      .toArray()[0];
    const starred = this.sql.exec('SELECT 1 FROM tk_stars WHERE uid = ? AND board = ?', uid, b.id).toArray().length > 0;
    return boardFace({ ...counts, descr: b.descr }, mine?.role ?? null, !!mine?.watch, starred);
  }

  /** One synchronous snapshot. A removed or banned member gets an empty list even with a stale board role. */
  boardLists(uids: string[]) {
    type Membership = { uid: string; board: number | null; role: TkRole | null; watch: number | null; star: number };
    const roles = new Map<string, Map<number, Membership>>();
    const stars = new Set<string>();
    for (let i = 0; i < uids.length; i += VAR_CHUNK) {
      const ids = uids.slice(i, i + VAR_CHUNK);
      const marks = ids.map((_, n) => `?${n + 1}`).join(',');
      // The same live house membership check as the task host's isMember. Keep non-joined house viewers in the result.
      for (const row of this.sql.exec<Membership>(
        `SELECT m.uid, t.board, t.role, t.watch, 0 AS star FROM members m LEFT JOIN tk_members t ON t.uid = m.uid
         WHERE m.banned = 0 AND m.uid IN (${marks})
         UNION ALL SELECT uid, board, NULL, 0, 1 FROM tk_stars WHERE uid IN (${marks})`,
        ...ids,
      )) {
        if (row.star) {
          stars.add(`${row.uid} ${row.board}`);
          continue;
        }
        let mine = roles.get(row.uid);
        if (!mine) {
          mine = new Map();
          roles.set(row.uid, mine);
        }
        if (row.board !== null) mine.set(row.board, row);
      }
    }

    // Count each board only once. Never include a member id, another viewer's watch flag or a board creator in a view.
    const lists = new Map<string, TkBoardSummary[]>();
    if (!roles.size) return lists;
    const boards = this.sql.exec<Counts>(`${COUNTED} ORDER BY b.id`).toArray();
    // counting reads every open card of the house
    this.spend((boards.reduce((n, b) => n + b.cards, 0) + boards.length * roles.size) / 80);
    for (const [uid, mine] of roles) {
      const visible: TkBoardSummary[] = [];
      for (const board of boards) {
        const detail = mine.get(board.id);
        // a closed board waits on the lists of its own people alone
        if (detail?.role || (board.vis === 'house' && !board.closed))
          visible.push(boardFace(board, detail?.role ?? null, !!detail?.watch, stars.has(`${uid} ${board.id}`)));
      }
      lists.set(uid, visible);
    }
    return lists;
  }

  /** The list of boards (and the projects they are in) as this person sees it. */
  boardsMsg(uid: string, lists = this.boardLists([uid]), projects = projectsFor(this, lists)): SpaceServerMsg {
    const mine = projects.get(uid) ?? [];
    return { v: 1, t: 'tk.boards', boards: lists.get(uid) ?? [], ...(mine.length ? { projects: mine } : {}) };
  }

  /** To every screen of one person: their list again when what changed is theirs alone (a star, a watch), or `msg`. */
  tellMine(uid: string, msg = this.boardsMsg(uid)) {
    for (const p of this.h.peers()) if (p.uid === uid) this.h.send(p.ws, msg);
  }

  listRow(r: ListRow): TkList {
    return {
      id: r.id,
      board: r.board,
      name: r.name,
      pos: r.pos,
      ...(r.arch ? { arch: r.arch } : {}),
      ...(r.color ? { color: r.color } : {}),
      ...(r.lim ? { lim: r.lim } : {}),
      ...(r.stage ? { stage: r.stage } : {}),
    };
  }

  /** Card faces for some cards, in the order asked for (the whole board's join rows are never read for one card). */
  faces(ids: number[]): TkCard[] {
    const out: TkCard[] = [];
    for (let i = 0; i < ids.length; i += VAR_CHUNK) {
      const part = ids.slice(i, i + VAR_CHUNK);
      out.push(...this.readFaces(part.map((_, n) => `?${n + 1}`).join(','), part));
    }
    const order = new Map(ids.map((id, i) => [id, i]));
    return out.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  }

  /** Every card on a board that is not archived, templates too, by column and place. */
  boardFaces(board: number): TkCard[] {
    return this.readFaces('SELECT id FROM tk_cards WHERE board = ?1 AND arch IS NULL', [board]);
  }

  /** `scope` is the inside of `IN (…)`: marks for a few ids, or a query for a whole board. */
  private readFaces(scope: string, args: number[]): TkCard[] {
    const group = <T extends { card: number }>(query: string) => {
      const by = new Map<number, T[]>();
      for (const r of this.sql.exec<T & Record<string, SqlStorageValue>>(query, ...args)) {
        const had = by.get(r.card);
        if (had) had.push(r);
        else by.set(r.card, [r]);
      }
      return by;
    };
    const who = group<{ card: number; uid: string }>(`SELECT card, uid FROM tk_card_members WHERE card IN (${scope})`);
    const lbs = group<{ card: number; label: number }>(
      `SELECT card, label FROM tk_card_labels WHERE card IN (${scope})`,
    );
    const items = group<{ card: number; text: string; due: string; done: number }>(
      `SELECT i.card, i.text, i.due, i.done FROM tk_items i JOIN tk_checks k ON k.id = i.chk
       WHERE i.card IN (${scope}) ORDER BY i.card, k.pos, i.pos`,
    );
    const vals = group<{ card: number; field: number; val: string }>(
      `SELECT card, field, val FROM tk_values WHERE card IN (${scope})`,
    );
    // how many comments, votes and links: one pass over each index
    const n = group<{ card: number; k: 'com' | 'votes' | 'links'; n: number }>(
      `SELECT 'com' AS k, card, COUNT(*) AS n FROM tk_comments WHERE card IN (${scope}) GROUP BY card
       UNION ALL SELECT 'votes', card, COUNT(*) FROM tk_votes WHERE card IN (${scope}) GROUP BY card
       UNION ALL SELECT 'links', card, COUNT(*) FROM tk_links WHERE card IN (${scope}) GROUP BY card`,
    );
    const rows = this.sql
      .exec<FaceRow>(`SELECT ${FACE_COLUMNS} FROM tk_cards WHERE id IN (${scope}) ORDER BY list, pos`, ...args)
      .toArray();
    this.spend(rows.length / 5);
    const mirrors = rows.filter((r) => r.mirror);
    const shown = mirrors.length ? mirrorFaces(this, mirrors) : undefined;
    return rows
      .filter((r) => !r.mirror || shown?.has(r.id))
      .map((r) => {
        const mirror = shown?.get(r.id);
        if (mirror) return mirror;
        const todo = items.get(r.id) ?? [];
        const next = todo.find((i) => !i.done);
        const values: Record<string, TkFieldValue> = {};
        for (const { field, val } of vals.get(r.id) ?? []) {
          const v = parse<TkFieldValue | null>(val, null);
          if (v !== null) values[String(field)] = v;
        }
        const counts = Object.fromEntries((n.get(r.id) ?? []).map((x) => [x.k, x.n]));
        return {
          id: r.id,
          board: r.board,
          list: r.list,
          title: r.title,
          pos: r.pos,
          who: (who.get(r.id) ?? []).map((x) => x.uid),
          lbs: (lbs.get(r.id) ?? []).map((x) => x.label),
          start: r.start,
          due: r.due,
          ...(r.due_time ? { dueTime: r.due_time } : {}),
          ...(r.rem ? { rem: r.rem } : {}),
          ...(r.rep ? { rep: r.rep } : {}),
          done: !!r.done,
          hasDesc: !!r.described,
          ck: [todo.filter((i) => i.done).length, todo.length],
          com: counts.com ?? 0,
          ...(next ? { next: { t: next.text, due: next.due } } : {}),
          att: parse<string[]>(r.att, []),
          cover: r.cover ? parse(r.cover, null) : null,
          tpl: !!r.tpl,
          ...(r.arch ? { arch: r.arch } : {}),
          ...(r.by ? { by: r.by } : {}),
          created: r.created,
          active: r.active,
          vals: values,
          ...(r.pts === null ? {} : { pts: r.pts }),
          ...(r.sprint ? { sprint: r.sprint } : {}),
          ...(r.done && r.done_at ? { doneAt: r.done_at } : {}),
          ...(counts.votes ? { votes: counts.votes } : {}),
          ...(counts.links ? { links: counts.links } : {}),
        };
      });
  }

  face(id: number): TkCard | undefined {
    return this.faces([id])[0];
  }

  cardRow(id: number): CardRow | undefined {
    return this.sql.exec<CardRow>('SELECT * FROM tk_cards WHERE id = ?', id).toArray()[0];
  }

  /** The card an id is about: for a mirror the one it shows. */
  cardOf(id: number): CardRow | undefined {
    const c = this.cardRow(id);
    return c?.mirror ? this.cardRow(c.mirror) : c;
  }

  labels(board: number): TkLabel[] {
    return this.sql
      .exec<TkLabel>('SELECT id, board, name, color FROM tk_labels WHERE board = ? ORDER BY id', board)
      .toArray();
  }

  fields(board: number): TkField[] {
    return this.sql
      .exec<Parameters<TaskBoards['fieldRow']>[0]>('SELECT * FROM tk_fields WHERE board = ? ORDER BY pos', board)
      .toArray()
      .map((r) => this.fieldRow(r));
  }

  fieldRow(r: {
    id: number;
    board: number;
    name: string;
    type: TkField['type'];
    opts: string;
    front: number;
    pos: string;
  }): TkField {
    return {
      id: r.id,
      board: r.board,
      name: r.name,
      type: r.type,
      opts: parse<string[]>(r.opts, []),
      front: !!r.front,
      pos: r.pos,
    };
  }

  snapshot(b: BoardRow, uid: string, faces = this.boardFaces(b.id)): SpaceServerMsg {
    const may = new Map<number, boolean>();
    const cards = faces.map((c) => this.asSeen(c, uid, may));
    const sprints = sprintsOf(this, b.id);
    const rules = rulesOf(this, b.id);
    const listWatch = watchedLists(this, b.id, uid);
    return {
      v: 1,
      t: 'tk.board',
      board: this.summary(b, uid),
      members: this.members(b.id),
      lists: this.lists(b.id).map((r) => this.listRow(r)),
      cards: cards.filter((c) => !c.tpl),
      templates: cards.filter((c) => c.tpl),
      labels: this.labels(b.id),
      fields: this.fields(b.id),
      watching: this.sql
        .exec<{ card: number }>(
          'SELECT w.card FROM tk_watch w JOIN tk_cards c ON c.id = w.card WHERE w.uid = ? AND c.board = ?',
          uid,
          b.id,
        )
        .toArray()
        .map((r) => r.card),
      ...(sprints.length ? { sprints } : {}),
      ...(rules.length ? { rules } : {}),
      ...(listWatch.length ? { listWatch } : {}),
    };
  }

  detail(card: CardRow, uid: string, as = card.id): SpaceServerMsg {
    const checks = this.sql
      .exec<TkChecklist>('SELECT id, card, title, pos FROM tk_checks WHERE card = ? ORDER BY pos', card.id)
      .toArray();
    const items = this.sql
      .exec<{ id: number; chk: number; text: string; done: number; who: string; due: string; pos: string }>(
        'SELECT id, chk, text, done, who, due, pos FROM tk_items WHERE card = ? ORDER BY pos',
        card.id,
      )
      .toArray()
      .map<TkItem>((r) => ({
        id: r.id,
        check: r.chk,
        text: r.text,
        done: !!r.done,
        ...(r.who ? { who: r.who } : {}),
        ...(r.due ? { due: r.due } : {}),
        pos: r.pos,
      }));
    const total = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM tk_comments WHERE card = ?', card.id).one().n;
    const rows = this.sql
      .exec<{ id: number; uid: string; text: string; att: string; at: number; edited: number }>(
        'SELECT id, uid, text, att, at, edited FROM tk_comments WHERE card = ? ORDER BY id DESC LIMIT ?',
        card.id,
        TK_DETAIL_COMMENTS,
      )
      .toArray()
      .reverse();
    const rx = new Map<number, Map<string, string[]>>();
    if (rows.length) {
      const q = rows.map(() => '?').join(',');
      for (const r of this.sql
        .exec<{ comment: number; uid: string; emoji: string }>(
          `SELECT comment, uid, emoji FROM tk_reacts WHERE comment IN (${q})`,
          ...rows.map((c) => c.id),
        )
        .toArray()) {
        // a plain object would treat an emoji named like an inherited key (`__proto__`) as that key
        const m = rx.get(r.comment) ?? new Map<string, string[]>();
        rx.set(r.comment, m);
        const list = m.get(r.emoji) ?? [];
        list.push(r.uid);
        m.set(r.emoji, list);
      }
    }
    const comments = rows.map<TkComment>((r) => ({
      id: r.id,
      card: card.id,
      uid: r.uid,
      text: r.text,
      att: parse<string[]>(r.att, []),
      at: r.at,
      ...(r.edited ? { edited: true } : {}),
      rx: Object.fromEntries(rx.get(r.id) ?? []),
    }));
    const log = this.sql
      .exec<{ id: number; board: number; card: number; uid: string; kind: string; data: string; at: number }>(
        'SELECT id, board, card, uid, kind, data, at FROM tk_log WHERE card = ? ORDER BY id DESC LIMIT ?',
        card.id,
        LOG_PER_CARD,
      )
      .toArray()
      .map<TkLogEntry>((r) => ({ ...r, data: parse(r.data, {}) }));
    const links = this.sql
      .exec<Row<TkLink>>('SELECT id, url, name, uid, at FROM tk_links WHERE card = ? ORDER BY id', card.id)
      .toArray();
    const votes = this.sql
      .exec<{ uid: string }>('SELECT uid FROM tk_votes WHERE card = ?', card.id)
      .toArray()
      .map((r) => r.uid);
    return {
      v: 1,
      t: 'tk.detail',
      card: as,
      desc: card.descr,
      checks,
      items,
      comments,
      comTotal: total,
      log,
      files: this.sql
        .exec<Row<TkFile>>('SELECT id, uid, name, type, size, at FROM tk_files WHERE card = ? ORDER BY at, id', card.id)
        .toArray(),
      ...(links.length ? { links } : {}),
      ...(votes.length ? { votes } : {}),
      ...this.former([
        ...comments.flatMap((c) => [c.uid, ...Object.values(c.rx).flat()]),
        ...log.map((l) => l.uid),
        ...links.map((l) => l.uid),
      ]),
      watching: this.sql.exec('SELECT 1 FROM tk_watch WHERE card = ? AND uid = ?', card.id, uid).toArray().length > 0,
    };
  }

  /** The names of people who have left, for the ones among these ids (`former` is left out when there are none). */
  former(uids: string[]): { former?: Record<string, string> } {
    const ids = [...new Set(uids.filter(Boolean))];
    const out: Record<string, string> = {};
    for (let i = 0; i < ids.length; i += VAR_CHUNK) {
      const part = ids.slice(i, i + VAR_CHUNK);
      for (const r of this.sql
        .exec<{ uid: string; name: string }>(
          `SELECT uid, name FROM tk_former WHERE uid IN (${part.map(() => '?').join(',')})`,
          ...part,
        )
        .toArray())
        out[r.uid] = r.name;
    }
    return Object.keys(out).length ? { former: out } : {};
  }

  // ── telling people ──────────────────────────────────────────────────────────────────────────────────────────

  /** Everyone with this board open who may still see it. */
  /** To the screens that have a board open. `veiled` = false: a mirror only to who may see the card it shows. */
  tell(board: number, msg: SpaceServerMsg, veiled = true) {
    const b = this.board(board);
    if (!b) return;
    const made = new Map<string, SpaceServerMsg | null>();
    for (const p of this.h.peers()) {
      if (!p.tkb.includes(board)) continue;
      let mine = made.get(p.uid);
      if (mine === undefined) {
        mine = this.sees(b, p.uid) ? msg : null;
        if (mine?.t === 'tk.card') {
          const card = this.asSeen(mine.card, p.uid);
          if (card !== mine.card) mine = veiled ? { ...mine, card } : null;
        }
        made.set(p.uid, mine);
      }
      if (mine) this.h.send(p.ws, mine);
    }
  }

  /** A card as this person may see it: a mirror of a card on a board that is closed to them says nothing about it. */
  private asSeen(card: TkCard, uid: string, may = new Map<number, boolean>()): TkCard {
    const from = card.mirror?.board;
    if (from === undefined || from === card.board) return card;
    let ok = may.get(from);
    if (ok === undefined) {
      const b = this.board(from);
      ok = !!b && this.sees(b, uid);
      may.set(from, ok);
    }
    return ok ? card : veiled(card);
  }

  /**
   * Cards as they are now, wherever they are shown; and the mirrors of cards that left their board for the archive.
   * Who sees only a lock is told of what happens to the lock, and not that the card behind it changed.
   */
  tellCards(ids: Iterable<number>, gone: Iterable<number> = []) {
    const own = new Set(ids);
    const all = new Set([...own, ...mirrorsOf(this, [...own, ...gone]).map((m) => m.id)]);
    for (const card of this.faces([...all])) this.tell(card.board, { v: 1, t: 'tk.card', card }, own.has(card.id));
  }

  /** The name of something on a board changed, or (`rights`) who may see it: what shows its cards elsewhere hears of it. */
  tellMirrors(board: number, rights = false) {
    const ids = this.sql
      .exec<{ id: number }>(
        `SELECT m.id FROM tk_cards m JOIN tk_cards c ON c.id = m.mirror
         WHERE m.mirror IS NOT NULL AND m.arch IS NULL AND c.board = ?`,
        board,
      )
      .toArray();
    for (const card of this.faces(ids.map((r) => r.id))) this.tell(card.board, { v: 1, t: 'tk.card', card }, rights);
  }

  /** Delete cards for good (`run`, one transaction), and take them off the other boards that show them. */
  dropCards(ids: number[], run: () => void) {
    const shown = mirrorsOf(this, ids);
    this.h.tx(run);
    for (const { id, board } of shown) this.tell(board, { v: 1, t: 'tk.gone', kind: 'card', id, board });
  }

  /** The open card's detail again, for every screen that shows it. */
  tellDetail(card: number) {
    const row = this.cardRow(card);
    if (!row) return;
    const b = this.board(row.board);
    if (!b) return;
    for (const p of this.h.peers()) {
      if (p.tkc !== card || !p.tkb.includes(row.board) || !this.sees(b, p.uid)) continue;
      this.h.send(p.ws, this.detail(row, p.uid));
    }
  }

  /** Every tab gets its member's own list, including an empty list if access was revoked. */
  refreshLists() {
    const peers = this.h.peers();
    const lists = this.boardLists([...new Set(peers.map((p) => p.uid))]);
    const projects = projectsFor(this, lists);
    const made = new Map<string, SpaceServerMsg>();
    for (const p of peers) {
      let msg = made.get(p.uid);
      if (!msg) {
        msg = this.boardsMsg(p.uid, lists, projects);
        made.set(p.uid, msg);
      }
      this.h.send(p.ws, msg);
    }
  }

  // ── the work of one member ───────────────────────────────────────────────────────────────────────────────────

  /**
   * What the messages of one member cost the house, in cards changed (about a twelfth of a millisecond each, of the one
   * thread everybody shares). Twenty messages a second is fine for a page, and far too much when each of them moves two
   * thousand cards or has them all read again, so the work has a budget as well. It is charged after the work: one large
   * change always fits, and the next one waits.
   */
  private readonly work = new Map<string, { at: number; left: number }>();
  /** Whose message is being handled: what is read, copied and sent because of it is their work. */
  private acting = '';

  private workLeft(uid: string): number {
    const w = this.work.get(uid);
    if (!w) return WORK_BURST;
    const left = Math.min(WORK_BURST, w.left + ((this.h.now() - w.at) / 1000) * WORK_PER_SECOND);
    if (left >= WORK_BURST) this.work.delete(uid);
    return left;
  }

  private charge(uid: string, n: number) {
    if (n > 0) this.work.set(uid, { at: this.h.now(), left: Math.max(-WORK_OWED, this.workLeft(uid) - n) });
  }

  /** Charge whoever's message is being handled, if any: the alarm works for nobody in particular. */
  spend(n: number) {
    if (this.acting) this.charge(this.acting, n);
  }

  /**
   * One change to a board: the change itself, the rules it sets off (all in one transaction), then the notices and the
   * messages. `actor` is who did it. Whoever calls this has checked that they may.
   */
  act(board: number, actor: string, change: (o: Batch) => void): Batch {
    const o = newBatch(board, actor);
    const had = this.pendingNotices.length;
    try {
      this.h.tx(() => {
        change(o);
        runRules(this, o);
      });
    } catch (e) {
      // rolled back: nobody hears of it
      this.pendingNotices.length = had;
      throw e;
    }
    this.charge(actor, o.cards.size + o.gone.size + o.spent);
    this.publish(o);
    // whoever set the rules off has to know that they did not get to every card
    if (o.left.size) this.tellMine(actor, { v: 1, t: 'tk.rule.left', board, cards: o.left.size });
    return o;
  }

  /** Tell everyone what a change did, after its transaction. */
  publish(o: Batch) {
    this.flushNotices();
    for (const id of o.gone) this.tell(o.board, { v: 1, t: 'tk.gone', kind: 'card', id, board: o.board });
    const cards = new Set(o.cards);
    for (const list of o.crowded) {
      this.h.tx(() => this.respread('tk_cards', 'list', list));
      for (const r of this.sql.exec<{ id: number }>('SELECT id FROM tk_cards WHERE list = ? AND arch IS NULL', list))
        cards.add(r.id);
    }
    for (const id of o.gone) cards.delete(id);
    this.tellCards(cards, o.gone);
    const shown = new Set(this.h.peers().map((p) => p.tkc));
    for (const id of o.cards) if (shown.has(id) && !o.gone.has(id)) this.tellDetail(id);
    for (const id of o.sprints) sendSprint(this, id);
    if (o.lists) this.refreshLists();
    if (o.wake) this.h.wake();
  }

  /** Tell the person who made a board which one it is (the list goes to everyone, this to them alone). */
  created(ws: WebSocket, board: number, ref: string | undefined, listsCreated = false) {
    this.h.send(ws, {
      v: 1,
      t: 'tk.board.created',
      board,
      ...(listsCreated ? { listsCreated: true } : {}),
      ...(ref === undefined ? {} : { ref }),
    });
  }

  /** My open checklist items on the boards I am a member of (not archived cards, not templates), soonest due first. */
  myItems(ws: WebSocket, uid: string) {
    const items = this.sql
      .exec<{ board: number; card: number; check: number; item: number; text: string; due: string }>(
        `SELECT c.board AS board, i.card AS card, i.chk AS "check", i.id AS item, i.text AS text, i.due AS due
         FROM tk_items i JOIN tk_cards c ON c.id = i.card JOIN tk_members m ON m.board = c.board AND m.uid = ?1
         JOIN tk_boards b ON b.id = c.board AND b.closed IS NULL
         WHERE i.who = ?1 AND i.done = 0 AND c.arch IS NULL AND c.tpl = 0
         ORDER BY i.due = '', i.due, i.id LIMIT ?2`,
        uid,
        TK_MYITEMS_MAX,
      )
      .toArray();
    this.h.send(ws, { v: 1, t: 'tk.myitems', items: items.map((r) => ({ ...r, done: false })) });
  }

  err(ws: WebSocket, code: string) {
    this.h.send(ws, { v: 1, t: 'error', code });
  }

  // ── history and notices ──────────────────────────────────────────────────────────────────────────────────────

  log(board: number, card: number | null, uid: string, kind: string, data: Record<string, unknown> = {}) {
    this.logCards(board, [card], uid, kind, data);
  }

  /** The same change to several cards: one line in each card's history. A long history is cut now and then. */
  logCards(board: number, cards: (number | null)[], uid: string, kind: string, data: Record<string, unknown> = {}) {
    const now = this.h.now();
    const text = JSON.stringify(data);
    const cut = (col: 'card' | 'board', of: number, keep: number) =>
      this.sql.exec(
        `DELETE FROM tk_log WHERE ${col} = ?1 AND id <= (SELECT id FROM tk_log WHERE ${col} = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)`,
        of,
        keep,
      );
    let long = false;
    for (const card of cards) {
      const id = this.sql
        .exec<{ id: number }>(
          'INSERT INTO tk_log(board, card, uid, kind, data, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
          board,
          card,
          uid,
          kind,
          text,
          now,
        )
        .one().id;
      if (id % LOG_CUT) continue;
      long = true;
      if (card !== null) cut('card', card, LOG_PER_CARD);
    }
    if (long) cut('board', board, LOG_PER_BOARD);
  }

  prefs(uid: string): Set<TkNoticeKind> {
    const raw = this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', `tkn:${uid}`).toArray()[0]?.v;
    return new Set(parse<TkNoticeKind[]>(raw ?? '[]', []));
  }

  setPref(uid: string, kind: TkNoticeKind, on: boolean) {
    const off = this.prefs(uid);
    if (on) off.delete(kind);
    else off.add(kind);
    if (off.size)
      this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', `tkn:${uid}`, JSON.stringify([...off]));
    else this.sql.exec('DELETE FROM kv WHERE k = ?', `tkn:${uid}`);
  }

  /** One notice to one person: not for their own doing, only if they may see the board and have not switched it off. */
  notice(
    uid: string,
    kind: TkNoticeKind,
    card: Pick<CardRow, 'board' | 'id' | 'title'>,
    actor: string,
    /** A checklist item it is about, a key that lets it be sent once only, and what happened. */
    { item = 0, key = '', ev = '' }: { item?: number; key?: string; ev?: string } = {},
  ) {
    if (uid === actor || !uid) return;
    const b = this.board(card.board);
    if (!b || !this.sees(b, uid) || this.prefs(uid).has(kind)) return;
    const now = this.h.now();
    if (key) {
      if (this.sql.exec('SELECT 1 FROM tk_sent WHERE key = ?', `${uid}:${key}`).toArray().length) return;
      this.sql.exec('INSERT INTO tk_sent(key, at) VALUES (?, ?)', `${uid}:${key}`, now);
    }
    const id = this.sql
      .exec<{ id: number }>(
        'INSERT INTO tk_notice(uid, kind, board, card, item, actor, at, ev) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
        uid,
        kind,
        card.board,
        card.id,
        item,
        actor,
        now,
        ev,
      )
      .one().id;
    this.sql.exec(
      'DELETE FROM tk_notice WHERE uid = ? AND id NOT IN (SELECT id FROM tk_notice WHERE uid = ? ORDER BY id DESC LIMIT ?)',
      uid,
      uid,
      NOTICE_KEEP,
    );
    const fresh: TkNotice = {
      id,
      kind,
      board: card.board,
      card: card.id,
      ...(item ? { item } : {}),
      actor,
      at: now,
      read: false,
      ...(ev ? { ev } : {}),
    };
    this.pendingNotices.push({ uid, fresh, title: card.title, kind, actor });
  }

  pendingNotices: { uid: string; fresh: TkNotice; title: string; kind: TkNoticeKind; actor: string }[] = [];

  /** Send what `notice` collected (after the transaction), as screen updates and as pushes. */
  flushNotices() {
    const list = this.pendingNotices.splice(0);
    const byUser = new Map<string, TkNotice[]>();
    for (const n of list) (byUser.get(n.uid) ?? byUser.set(n.uid, []).get(n.uid)!).push(n.fresh);
    for (const [uid, fresh] of byUser) {
      const msg = { ...this.noticesOf(uid), fresh };
      for (const p of this.h.peers()) if (p.uid === uid) this.h.send(p.ws, msg);
    }
    const words: Record<TkNoticeKind, string> = {
      assign: 'มอบหมายงานให้คุณ',
      mention: 'เอ่ยถึงคุณ',
      due: 'ใกล้ครบกำหนด',
      update: 'มีการเปลี่ยนแปลง',
    };
    const events: Record<string, string> = {
      new: 'การ์ดใหม่',
      move: 'ย้ายคอลัมน์',
      comment: 'ความเห็นใหม่',
      due: 'เปลี่ยนวันครบกำหนด',
      done: 'ทำเสร็จแล้ว',
      over: 'ถึงกำหนดแล้ว',
    };
    // a whole column moved at once is one push to a person, not one for each card (the bell still lists them all)
    const pushes = new Map<string, typeof list>();
    for (const n of list) {
      const key = `${n.uid} ${n.kind} ${n.fresh.ev ?? ''}`;
      (pushes.get(key) ?? pushes.set(key, []).get(key)!).push(n);
    }
    for (const same of pushes.values()) {
      const few = same.length <= PUSH_EACH ? same : same.slice(0, 1);
      for (const n of few) {
        const rest = same.length > PUSH_EACH ? ` และอีก ${same.length - 1} การ์ด` : '';
        this.h.push(
          [n.uid],
          n.actor,
          `tk:${n.fresh.card}`,
          `${events[n.fresh.ev ?? ''] ?? words[n.kind]}: ${n.title.slice(0, 60)}${rest}`,
        );
      }
    }
  }

  noticesOf(uid: string): Extract<SpaceServerMsg, { t: 'tk.notices' }> {
    const items = this.sql
      .exec<{
        id: number;
        kind: TkNoticeKind;
        board: number;
        card: number;
        item: number;
        actor: string;
        at: number;
        read: number;
        ev: string;
      }>(
        'SELECT id, kind, board, card, item, actor, at, read, ev FROM tk_notice WHERE uid = ? ORDER BY id DESC LIMIT 100',
        uid,
      )
      .toArray()
      .map<TkNotice>((r) => ({
        id: r.id,
        kind: r.kind,
        board: r.board,
        card: r.card,
        ...(r.item ? { item: r.item } : {}),
        actor: r.actor,
        at: r.at,
        read: !!r.read,
        ...(r.ev ? { ev: r.ev } : {}),
      }));
    return { v: 1, t: 'tk.notices', items, unread: items.filter((i) => !i.read).length, off: [...this.prefs(uid)] };
  }

  /** People who watch a card, its column (or `also`, the one it came from) or its whole board. */
  watchers(card: Pick<CardRow, 'board' | 'id' | 'list'>, also = 0): string[] {
    return this.sql
      .exec<{ uid: string }>(
        `SELECT uid FROM tk_watch WHERE card = ? UNION SELECT uid FROM tk_members WHERE board = ? AND watch = 1
         UNION SELECT uid FROM tk_list_watch WHERE list IN (?, ?)`,
        card.id,
        card.board,
        card.list,
        also,
      )
      .toArray()
      .map((r) => r.uid);
  }

  tellWatchers(card: CardRow, actor: string, skip: Iterable<string> = [], ev = '', also = 0) {
    const skipped = new Set(skip);
    for (const uid of this.watchers(card, also))
      if (!skipped.has(uid)) this.notice(uid, 'update', card, actor, ev ? { ev } : {});
  }

  mentions(text: string): Set<string> {
    const out = new Set<string>();
    for (const m of text.matchAll(MENTION)) out.add(m[1]!);
    return out;
  }

  // ── due dates ────────────────────────────────────────────────────────────────────────────────────────────────

  /** Tell people about what is due soon or late, once per card or item and due value, and run the rules of the clock. */
  scanDue() {
    this.pendingNotices.length = 0;
    this.pruneFormer();
    const ran = this.h.tx(() => {
      const ran = timedRules(this, true).ran;
      this.checkDeadlines(true);
      const now = this.h.now();
      this.sql.exec("DELETE FROM tk_sent WHERE at < ? AND key NOT LIKE 'sys:rule:%'", now - SENT_KEEP_MS);
      this.sql.exec('DELETE FROM tk_sent WHERE at < ?', now - SENT_RULE_KEEP_MS);
      return ran;
    });
    this.flushNotices();
    for (const o of ran) this.publish(o);
  }

  /**
   * Ordinary edits reschedule the alarm without sending any notices. Where that means going through very many dates and
   * rules, the alarm comes soon instead, and does it once for every edit until then.
   */
  refreshWake() {
    const dates =
      this.count("SELECT COUNT(*) AS n FROM tk_cards WHERE due != ''") +
      this.count("SELECT COUNT(*) AS n FROM tk_items WHERE due != '' AND done = 0 AND who != ''");
    const rules = this.count(
      `SELECT COUNT(*) AS n FROM tk_rules WHERE off = 0 AND next IS NULL AND instr(trig, '"on":"due"') > 0`,
    );
    const looks = dates * (1 + rules);
    if (looks <= LOOK_NOW) {
      this.spend(looks / 80);
      return this.checkDeadlines(false);
    }
    this.sql.exec(
      `INSERT INTO kv(k, v) VALUES ('tk:wake', ?1)
       ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE CAST(v AS INTEGER) > ?2`,
      String(this.h.now() + LOOK_LATER_MS),
      this.h.now() + LOOK_LATER_MS,
    );
  }

  /** Stream each deadline once. A due scan also computes the next wake from the very same rows. */
  checkDeadlines(notify: boolean) {
    const now = this.h.now();
    let next: number | null = null;
    const due = (day: string, time: string, ahead: number): 'soon' | 'over' | null => {
      const at = dueAt(day, time);
      if (at === null) return null;
      const wake = at - ahead * 60_000;
      if (wake <= now) {
        // A new or edited task can already be inside the reminder window.
        // Request one immediate alarm on edit only. A scan consumes it without rearming.
        if (!notify) next = now;
        return notify ? (at <= now ? 'over' : 'soon') : null;
      }
      if (next === null || wake < next) next = wake;
      return null;
    };
    // a closed board and an archived column are out of sight: nothing on them is due
    const seen = `c.arch IS NULL AND c.tpl = 0 AND c.done = 0
       AND c.board NOT IN (SELECT id FROM tk_boards WHERE closed IS NOT NULL)
       AND c.list NOT IN (SELECT id FROM tk_lists WHERE arch IS NOT NULL)`;
    type DueCard = Pick<CardRow, 'id' | 'board' | 'list' | 'title' | 'due' | 'due_time' | 'rem'>;
    for (const c of this.sql.exec<DueCard>(
      `SELECT c.id, c.board, c.list, c.title, c.due, c.due_time, c.rem FROM tk_cards c WHERE c.due != '' AND ${seen}`,
    )) {
      const ahead = reminderMinutes(c.rem);
      const when = ahead === null ? null : due(c.due, c.due_time, ahead);
      if (!when) continue;
      const to = new Set([
        ...this.sql
          .exec<{ uid: string }>('SELECT uid FROM tk_card_members WHERE card = ?', c.id)
          .toArray()
          .map((r) => r.uid),
        ...this.watchers(c),
      ]);
      // the key names the reminder only when it is not the usual one, so nobody hears twice of what was sent before
      const key = `due:c:${c.id}:${c.due}${c.due_time}${ahead === DUE_AHEAD ? '' : `:${ahead}`}`;
      for (const uid of to) this.notice(uid, 'due', c, '', { key, ...(when === 'over' ? { ev: when } : {}) });
    }
    for (const i of this.sql.exec<{ id: number; board: number; title: string; item: number; who: string; due: string }>(
      `SELECT c.id, c.board, c.title, i.id AS item, i.who, i.due FROM tk_items i JOIN tk_cards c ON c.id = i.card
       WHERE i.due != '' AND i.done = 0 AND i.who != '' AND ${seen}`,
    )) {
      const when = due(i.due, '', DUE_AHEAD);
      if (when)
        this.notice(i.who, 'due', i, '', {
          item: i.item,
          key: `due:i:${i.item}:${i.due}`,
          ...(when === 'over' ? { ev: when } : {}),
        });
    }
    const rule = timedRules(this, false).next;
    if (rule !== null && (next === null || rule < next)) next = rule;
    if (next === null) this.sql.exec("DELETE FROM kv WHERE k = 'tk:wake'");
    else this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('tk:wake', ?)", String(next));
  }

  // ── limits ───────────────────────────────────────────────────────────────────────────────────────────────────

  count(sql: string, ...p: (string | number)[]): number {
    return this.sql.exec<{ n: number }>(sql, ...p).one().n;
  }

  // ── fractional positions ────────────────────────────────────────────────────────────────────────────────────

  /**
   * A key for "after `afterId`" (null = first, undefined = last) in a set of rows: `table` rows where `col = scope`
   * (and not archived when `live`), excluding `skip` (the row being moved).
   */
  place(
    table: 'tk_lists' | 'tk_cards' | 'tk_checks' | 'tk_items' | 'tk_fields',
    col: string,
    scope: number,
    afterId: number | null | undefined,
    skip = 0,
    live = true,
  ): string {
    const where = `${col} = ? AND id != ?${live && (table === 'tk_lists' || table === 'tk_cards') ? ' AND arch IS NULL' : ''}`;
    // one row from the index on each side, however long the list is
    const key = (more: string, order: 'ASC' | 'DESC', ...p: (string | number)[]) =>
      this.sql
        .exec<{ pos: string }>(
          `SELECT pos FROM ${table} WHERE ${where}${more} ORDER BY pos ${order} LIMIT 1`,
          scope,
          skip,
          ...p,
        )
        .toArray()[0]?.pos;
    if (afterId === null) return between('', key('', 'ASC') ?? null);
    const prev = afterId === undefined ? undefined : key(' AND id = ?', 'ASC', afterId);
    if (prev === undefined) return between(key('', 'DESC') ?? '', null);
    return between(prev, key(' AND pos > ?', 'ASC', prev) ?? null);
  }

  /** Spread a crowded set of keys again; returns the ids whose keys changed. */
  respread(
    table: 'tk_lists' | 'tk_cards' | 'tk_checks' | 'tk_items' | 'tk_fields',
    col: string,
    scope: number,
  ): number[] {
    const rows = this.sql
      .exec<{ id: number }>(`SELECT id FROM ${table} WHERE ${col} = ? ORDER BY pos`, scope)
      .toArray();
    const keys = spread(rows.length);
    for (const [i, r] of rows.entries()) this.sql.exec(`UPDATE ${table} SET pos = ? WHERE id = ?`, keys[i]!, r.id);
    return rows.map((r) => r.id);
  }

  // ── the handlers ────────────────────────────────────────────────────────────────────────────────────────────

  handle(ws: WebSocket, uid: string, m: Msg) {
    // left by a change that failed half way: it was rolled back, so nobody hears of it
    this.pendingNotices.length = 0;
    if (!this.h.isMember(uid)) return this.err(ws, 'tk_not_allowed');
    // (closing something only makes less work)
    if (this.workLeft(uid) <= 0 && m.t !== 'tk.close' && m.t !== 'tk.card.close') return this.err(ws, 'rate_limited');
    this.acting = uid;
    try {
      this.answer(ws, uid, m);
    } finally {
      this.acting = '';
    }
  }

  private answer(ws: WebSocket, uid: string, m: Msg) {
    switch (m.t) {
      case 'tk.boards':
        return this.h.send(ws, this.boardsMsg(uid));
      case 'tk.notices':
        return this.h.send(ws, this.noticesOf(uid));
      case 'tk.notice.read':
        if (m.ids?.length)
          this.sql.exec(
            'UPDATE tk_notice SET read = 1 WHERE uid = ? AND id IN (SELECT value FROM json_each(?))',
            uid,
            JSON.stringify(m.ids),
          );
        else this.sql.exec('UPDATE tk_notice SET read = 1 WHERE uid = ?', uid);
        return this.h.send(ws, this.noticesOf(uid));
      case 'tk.notify':
        this.setPref(uid, m.kind, m.on);
        return this.h.send(ws, this.noticesOf(uid));
      case 'tk.open': {
        const b = this.board(m.board);
        if (!b || !this.sees(b, uid)) return this.err(ws, 'tk_not_found');
        const mine = this.h.peers().find((p) => p.ws === ws);
        const open = [...(mine?.tkb ?? []).filter((id) => id !== m.board), m.board].slice(-TK_MAX_OPEN);
        this.h.setOpen(ws, {
          tkb: open,
          ...(mine?.tkc !== undefined && open.includes(this.cardBoard(mine.tkc)) ? { tkc: mine.tkc } : {}),
        });
        return this.h.send(ws, this.snapshot(b, uid));
      }
      case 'tk.close': {
        const mine = this.h.peers().find((p) => p.ws === ws);
        const open = (mine?.tkb ?? []).filter((id) => id !== m.board);
        return this.h.setOpen(ws, {
          tkb: open,
          ...(mine?.tkc !== undefined && open.includes(this.cardBoard(mine.tkc)) ? { tkc: mine.tkc } : {}),
        });
      }
      case 'tk.card.open': {
        const card = this.cardOf(m.id);
        const b = card && this.board(card.board);
        if (!card || !b || !this.sees(b, uid)) return this.err(ws, 'tk_not_found');
        const mine = this.h.peers().find((p) => p.ws === ws);
        const open = mine?.tkb.includes(card.board) ? mine.tkb : [...(mine?.tkb ?? []), card.board].slice(-TK_MAX_OPEN);
        this.h.setOpen(ws, { tkb: open, tkc: card.id });
        // (a page from before there were mirrors opens one by its own id, and waits for an answer about that id)
        return this.h.send(ws, this.detail(card, uid, m.id));
      }
      case 'tk.card.close': {
        const mine = this.h.peers().find((p) => p.ws === ws);
        return this.h.setOpen(ws, { tkb: mine?.tkb ?? [] });
      }
      case 'tk.archive':
        return this.archived(ws, uid, m.board);
      case 'tk.search':
        return this.search(ws, uid, m);
      case 'tk.items.mine':
        return this.myItems(ws, uid);
      case 'tk.activity':
        return activity(this, ws, uid, m);
      default:
        break;
    }
    if (m.t.startsWith('tk.board.')) return this.boardMsg(ws, uid, m as Parameters<TaskBoards['boardMsg']>[2]);
    if (m.t.startsWith('tk.list.')) return this.listMsg(ws, uid, m as Parameters<TaskBoards['listMsg']>[2]);
    if (m.t.startsWith('tk.card.') || m.t === 'tk.watch' || m.t === 'tk.val.set')
      return this.cardMsg(ws, uid, m as Parameters<TaskBoards['cardMsg']>[2]);
    if (m.t === 'tk.file.rename') return this.renameFile(ws, uid, m);
    if (m.t.startsWith('tk.project.')) return projectMsg(this, ws, uid, m as Parameters<typeof projectMsg>[3]);
    if (m.t.startsWith('tk.sprint.')) return sprintMsg(this, ws, uid, m as Parameters<typeof sprintMsg>[3]);
    if (m.t.startsWith('tk.rule.')) return ruleMsg(this, ws, uid, m as Parameters<typeof ruleMsg>[3]);
    if (m.t.startsWith('tk.link.')) return linkMsg(this, ws, uid, m as Parameters<typeof linkMsg>[3]);
    if (m.t.startsWith('tk.label.') || m.t.startsWith('tk.field.'))
      return this.defMsg(ws, uid, m as Parameters<TaskBoards['defMsg']>[2]);
    return this.detailMsg(ws, uid, m);
  }

  cardBoard(card: number): number {
    return this.cardRow(card)?.board ?? 0;
  }

  /** The board and the person's role on it, or an error to the socket (members only; `admin` asks for an admin). */
  need(ws: WebSocket, uid: string, board: number, admin = false): BoardRow | null {
    const b = this.board(board);
    if (!b || !this.sees(b, uid)) {
      this.err(ws, 'tk_not_found');
      return null;
    }
    const role = this.role(board, uid);
    if (!role || (admin && role !== 'admin')) {
      this.err(ws, role ? 'tk_not_allowed' : 'tk_not_member');
      return null;
    }
    // everything that changes a board comes through here: a closed one only opens again, or goes
    if (b.closed) {
      this.err(ws, 'tk_closed');
      return null;
    }
    return b;
  }

  needCard(ws: WebSocket, uid: string, id: number, admin = false): { b: BoardRow; c: CardRow } | null {
    const c = this.cardOf(id);
    if (!c) {
      this.err(ws, 'tk_not_found');
      return null;
    }
    const b = this.need(ws, uid, c.board, admin);
    return b ? { b, c } : null;
  }

  // boards

  /** Why this person cannot have one more board, or null when they can. A closed board does not take up a place. */
  private noBoardRoom(uid: string): 'tk_not_allowed' | 'tk_limit' | null {
    if (!this.mayCreateBoard(uid)) return 'tk_not_allowed';
    const open = 'SELECT COUNT(*) AS n FROM tk_boards WHERE closed IS NULL';
    return this.count(open) >= TK_MAX_BOARDS ||
      this.count(`${open} AND by = ?`, uid) >= TK_MAX_BOARDS_PER_PERSON ||
      this.count('SELECT COUNT(*) AS n FROM tk_boards WHERE by = ?', uid) >= 2 * TK_MAX_BOARDS_PER_PERSON ||
      this.count('SELECT COUNT(*) AS n FROM tk_boards') >= TK_MAX_BOARDS_ALL
      ? 'tk_limit'
      : null;
  }

  /** The board again, whole, to everyone who has it open (its settings changed). */
  resend(board: number) {
    const b = this.board(board);
    if (!b) return;
    const made = new Map<string, SpaceServerMsg>();
    let faces: TkCard[] | undefined;
    for (const p of this.h.peers()) {
      if (!p.tkb.includes(board) || !this.sees(b, p.uid)) continue;
      faces ??= this.boardFaces(board);
      const msg = made.get(p.uid) ?? this.snapshot(b, p.uid, faces);
      made.set(p.uid, msg);
      this.h.send(p.ws, msg);
    }
  }

  /** The admins of a board, and the owner or a co-owner of the house for a house board: they may close or delete it. */
  private mayEnd(b: BoardRow, uid: string): boolean {
    return this.role(b.id, uid) === 'admin' || (b.vis === 'house' && this.h.isHouseAdmin(uid));
  }

  /** @internal */
  boardMsg(ws: WebSocket, uid: string, m: Extract<Msg, { t: `tk.board.${string}` }>) {
    switch (m.t) {
      case 'tk.board.add': {
        const full = this.noBoardRoom(uid);
        if (full) return this.err(ws, full);
        if (m.project !== undefined && !seesProject(this, uid, m.project)) return this.err(ws, 'tk_bad_target');
        const people = [...new Set((m.members ?? []).filter((u) => u !== uid && this.h.isMember(u)))];
        const id = this.h.tx(() => {
          const id = this.sql
            .exec<{ id: number }>(
              'INSERT INTO tk_boards(name, color, vis, project, by, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
              m.name,
              m.color ?? (m.kit ? TK_KIT_INFO[m.kit].color : ''),
              m.vis ?? 'members',
              m.project ?? null,
              uid,
              this.h.now(),
            )
            .one().id;
          this.sql.exec(
            "INSERT INTO tk_members(board, uid, role, at) VALUES (?, ?, 'admin', ?)",
            id,
            uid,
            this.h.now(),
          );
          for (const u of people)
            this.sql.exec(
              "INSERT INTO tk_members(board, uid, role, at) VALUES (?, ?, 'member', ?)",
              id,
              u,
              this.h.now(),
            );
          this.log(id, null, uid, 'board.add');
          // One transaction and one acknowledgement. Old clients still add their own lists.
          if (m.kit) buildKit(this, id, uid, m.kit);
          else if (m.initialLists) {
            const keys = spread(m.initialLists.length);
            for (const [i, name] of m.initialLists.entries()) {
              const list = this.sql
                .exec<{ id: number }>(
                  'INSERT INTO tk_lists(board, name, pos) VALUES (?, ?, ?) RETURNING id',
                  id,
                  name,
                  keys[i]!,
                )
                .one().id;
              this.log(id, null, uid, 'list.add', { list });
            }
          }
          return id;
        });
        this.refreshLists();
        return this.created(ws, id, m.ref, m.kit !== undefined || m.initialLists !== undefined);
      }
      case 'tk.board.edit': {
        const b = this.need(ws, uid, m.board, true);
        if (!b) return;
        if (m.project && !seesProject(this, uid, m.project)) return this.err(ws, 'tk_bad_target');
        this.h.tx(() => {
          const set = (col: string, value: string | number | null | undefined) =>
            value !== undefined && this.sql.exec(`UPDATE tk_boards SET ${col} = ? WHERE id = ?`, value, b.id);
          set('name', m.name);
          set('color', m.color);
          set('vis', m.vis);
          set('tpl', m.tpl === undefined ? undefined : +m.tpl);
          set('descr', m.desc);
          set('project', m.project);
          set('agile', m.agile === undefined ? undefined : +m.agile);
          if (m.agile) ensureSprint(this, b.id);
          this.log(b.id, null, uid, 'board.edit', {
            ...(m.name !== undefined ? { name: m.name } : {}),
            ...(m.vis ? { vis: m.vis } : {}),
          });
        });
        // a board that turned private drops the screens of people who are no longer allowed to see it
        const after = this.board(b.id)!;
        for (const p of this.h.peers()) if (p.tkb.includes(b.id) && !this.sees(after, p.uid)) this.dropOpen(p, b.id);
        this.refreshLists();
        this.resend(b.id);
        return this.tellMirrors(b.id, true);
      }
      case 'tk.board.close': {
        const b = this.board(m.board);
        if (!b || !this.sees(b, uid)) return this.err(ws, 'tk_not_found');
        if (!this.mayEnd(b, uid)) return this.err(ws, 'tk_not_allowed');
        if (!!b.closed === m.on) return;
        const open = 'SELECT COUNT(*) AS n FROM tk_boards WHERE closed IS NULL';
        if (
          !m.on &&
          (this.count(open) >= TK_MAX_BOARDS || this.count(`${open} AND by = ?`, b.by) >= TK_MAX_BOARDS_PER_PERSON)
        )
          return this.err(ws, 'tk_limit');
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_boards SET closed = ? WHERE id = ?', m.on ? this.h.now() : null, b.id);
          this.log(b.id, null, uid, m.on ? 'board.close' : 'board.open');
          if (!m.on) rearm(this, b.id);
        });
        this.refreshLists();
        this.resend(b.id);
        return this.h.wake();
      }
      case 'tk.board.star':
        return star(this, ws, uid, m);
      case 'tk.board.del': {
        const b = this.board(m.board);
        if (!b || !this.sees(b, uid)) return this.err(ws, 'tk_not_found');
        if (!this.mayEnd(b, uid)) return this.err(ws, 'tk_not_allowed');
        const peers = this.h.peers().filter((p) => p.tkb.includes(b.id));
        this.deleteBoard(b.id);
        for (const p of peers) {
          this.dropOpen(p, b.id);
          this.h.send(p.ws, { v: 1, t: 'tk.gone', kind: 'board', id: b.id });
        }
        this.refreshLists();
        this.h.wake();
        return;
      }
      case 'tk.board.copy': {
        const from = this.board(m.from);
        if (!from || !this.sees(from, uid)) return this.err(ws, 'tk_not_found');
        const full = this.noBoardRoom(uid);
        if (full) return this.err(ws, full);
        if (m.project !== undefined && !seesProject(this, uid, m.project)) return this.err(ws, 'tk_bad_target');
        const which = m.cards ? '' : 'AND tpl = 1';
        const wanted = this.count(
          `SELECT COUNT(*) AS n FROM tk_cards WHERE board = ? AND arch IS NULL ${which}`,
          from.id,
        );
        if (
          this.count('SELECT COUNT(*) AS n FROM tk_cards') + wanted > TK_MAX_CARDS_HOUSE ||
          this.itemsIn('board', from.id, which) > COPY_ITEMS
        )
          return this.err(ws, 'tk_limit');
        const id = this.h.tx(() => this.copyBoard(from, uid, m.name, !!m.cards, m.project));
        this.refreshLists();
        return this.created(ws, id, m.ref);
      }
      case 'tk.board.join': {
        const b = this.board(m.board);
        if (b?.vis !== 'house' || !this.h.isMember(uid)) return this.err(ws, 'tk_not_found');
        if (this.role(b.id, uid)) return;
        this.h.tx(() => {
          this.sql.exec(
            "INSERT INTO tk_members(board, uid, role, at) VALUES (?, ?, 'member', ?)",
            b.id,
            uid,
            this.h.now(),
          );
          this.log(b.id, null, uid, 'member.join');
        });
        this.tell(b.id, { v: 1, t: 'tk.members', board: b.id, members: this.members(b.id) });
        this.refreshLists();
        return;
      }
      case 'tk.board.leave': {
        const b = this.board(m.board);
        if (!b || !this.role(b.id, uid)) return this.err(ws, 'tk_not_found');
        this.leaveBoard(b.id, uid);
        return;
      }
      case 'tk.board.member': {
        const b = this.need(ws, uid, m.board, true);
        if (!b) return;
        if (m.role === 'none') {
          if (!this.role(b.id, m.uid)) return;
          this.leaveBoard(b.id, m.uid, uid);
          return;
        }
        if (!this.h.isMember(m.uid)) return this.err(ws, 'tk_bad_target');
        const had = this.role(b.id, m.uid);
        // the last admin stays an admin
        if (
          had === 'admin' &&
          m.role !== 'admin' &&
          this.count("SELECT COUNT(*) AS n FROM tk_members WHERE board = ? AND role = 'admin'", b.id) < 2
        )
          return this.err(ws, 'tk_not_allowed');
        this.h.tx(() => {
          if (had) this.sql.exec('UPDATE tk_members SET role = ? WHERE board = ? AND uid = ?', m.role, b.id, m.uid);
          else
            this.sql.exec(
              'INSERT INTO tk_members(board, uid, role, at) VALUES (?, ?, ?, ?)',
              b.id,
              m.uid,
              m.role,
              this.h.now(),
            );
          this.log(b.id, null, uid, had ? 'member.role' : 'member.add', { uid: m.uid, role: m.role });
        });
        this.tell(b.id, { v: 1, t: 'tk.members', board: b.id, members: this.members(b.id) });
        this.refreshLists();
        if (!had) this.tellMirrors(b.id, true);
        return;
      }
      case 'tk.board.watch': {
        const b = this.need(ws, uid, m.board);
        if (!b) return;
        this.sql.exec('UPDATE tk_members SET watch = ? WHERE board = ? AND uid = ?', m.on ? 1 : 0, b.id, uid);
        // Watching is personal, but it applies to all of this member's tabs.
        return this.tellMine(uid);
      }
    }
  }

  dropOpen(p: TaskPeer, board: number) {
    const tkb = p.tkb.filter((id) => id !== board);
    this.h.setOpen(p.ws, { tkb, ...(p.tkc !== undefined && this.cardBoard(p.tkc) !== board ? { tkc: p.tkc } : {}) });
  }

  /** `uid` goes from the board (alone, or removed by an admin). The board goes when nobody is left. */
  leaveBoard(board: number, uid: string, by = uid) {
    const open = this.h.peers().filter((p) => p.uid === uid && p.tkb.includes(board));
    const cards = this.cardsWith(uid, board);
    const rules = rulesOf(this, board);
    const empty = this.h.tx(() => {
      this.dropMember(board, uid);
      this.log(board, null, by, by === uid ? 'member.leave' : 'member.remove', by === uid ? {} : { uid });
      return this.count('SELECT COUNT(*) AS n FROM tk_members WHERE board = ?', board) === 0;
    });
    if (empty) {
      const peers = this.h.peers().filter((p) => p.tkb.includes(board));
      this.deleteBoard(board);
      for (const p of peers) {
        this.dropOpen(p, board);
        this.h.send(p.ws, { v: 1, t: 'tk.gone', kind: 'board', id: board });
      }
    } else {
      const b = this.board(board)!;
      // a member-only board is gone for the person who left; a house board stays on their list
      if (b.vis === 'members') for (const p of open) this.dropOpen(p, board);
      for (const p of open)
        if (b.vis === 'members') this.h.send(p.ws, { v: 1, t: 'tk.gone', kind: 'board', id: board });
      this.tellWithout(board, cards, rules);
      this.tellMirrors(board, true);
    }
    this.refreshLists();
  }

  /** The cards that show a person: on the card, on an item of it, watching it or with their vote. */
  cardsWith(uid: string, board?: number): number[] {
    const on = board === undefined ? '' : ' AND card IN (SELECT id FROM tk_cards WHERE board = ?2)';
    return this.sql
      .exec<{ card: number }>(
        `SELECT card FROM tk_card_members WHERE uid = ?1${on} UNION SELECT card FROM tk_items WHERE who = ?1${on}
         UNION SELECT card FROM tk_watch WHERE uid = ?1${on} UNION SELECT card FROM tk_votes WHERE uid = ?1${on}`,
        uid,
        ...(board === undefined ? [] : [board]),
      )
      .toArray()
      .map((r) => r.card);
  }

  /** The screens that still show somebody who left the board: its people, their cards and, as they were, its rules. */
  tellWithout(board: number, cards: number[], rules: TkRule[]) {
    this.tell(board, { v: 1, t: 'tk.members', board, members: this.members(board) });
    this.tellCards(cards.filter((id) => !this.cardRow(id)?.arch));
    for (const id of cards) this.tellDetail(id);
    const left = new Map(rulesOf(this, board).map((r) => [r.id, r]));
    for (const { id, acts } of rules) {
      const rule = left.get(id);
      if (!rule) this.tell(board, { v: 1, t: 'tk.rule.gone', board, id });
      else if (rule.acts.length < acts.length) this.tell(board, { v: 1, t: 'tk.rule', rule });
    }
  }

  /** The person's place on the board and on its cards (assignments, watch). The last admin's role passes on. */
  dropMember(board: number, uid: string) {
    const was = this.role(board, uid);
    this.sql.exec('DELETE FROM tk_members WHERE board = ? AND uid = ?', board, uid);
    this.sql.exec(
      'DELETE FROM tk_card_members WHERE uid = ? AND card IN (SELECT id FROM tk_cards WHERE board = ?)',
      uid,
      board,
    );
    this.sql.exec(
      'DELETE FROM tk_watch WHERE uid = ? AND card IN (SELECT id FROM tk_cards WHERE board = ?)',
      uid,
      board,
    );
    this.sql.exec(
      "UPDATE tk_items SET who = '' WHERE who = ? AND card IN (SELECT id FROM tk_cards WHERE board = ?)",
      uid,
      board,
    );
    dropWatches(this, board, uid);
    forgetInRules(this, board, uid);
    if (
      was === 'admin' &&
      this.count("SELECT COUNT(*) AS n FROM tk_members WHERE board = ? AND role = 'admin'", board) === 0
    )
      this.sql.exec(
        "UPDATE tk_members SET role = 'admin' WHERE board = ? AND uid = (SELECT uid FROM tk_members WHERE board = ? ORDER BY at, uid LIMIT 1)",
        board,
        board,
      );
  }

  deleteBoard(board: number) {
    const cards = this.sql
      .exec<{ id: number }>('SELECT id FROM tk_cards WHERE board = ?', board)
      .toArray()
      .map((r) => r.id);
    this.dropCards(cards, () => {
      for (const id of cards) this.deleteCardRows(id);
      // files on cards went with their cards; what is left here are uploads nothing named
      this.releaseAttachments(this.fileIds('board = ? AND card IS NULL', board));
      this.sql.exec('DELETE FROM tk_list_watch WHERE list IN (SELECT id FROM tk_lists WHERE board = ?)', board);
      for (const t of [
        'tk_lists',
        'tk_labels',
        'tk_fields',
        'tk_log',
        'tk_members',
        'tk_notice',
        'tk_sprints',
        'tk_rules',
        'tk_stars',
      ])
        this.sql.exec(`DELETE FROM ${t} WHERE board = ?`, board);
      this.sql.exec('DELETE FROM tk_boards WHERE id = ?', board);
    });
  }

  /** A card, everything under it and its mirrors (the attachment hook is told which ids go). */
  deleteCardRows(id: number) {
    this.spend(1);
    const card = this.cardRow(id);
    if (card) this.releaseAttachments(parse<string[]>(card.att, []));
    for (const r of this.sql.exec<{ att: string }>('SELECT att FROM tk_comments WHERE card = ?', id).toArray())
      this.releaseAttachments(parse<string[]>(r.att, []));
    this.sql.exec('DELETE FROM tk_reacts WHERE comment IN (SELECT id FROM tk_comments WHERE card = ?)', id);
    for (const t of [
      'tk_comments',
      'tk_items',
      'tk_checks',
      'tk_card_members',
      'tk_card_labels',
      'tk_values',
      'tk_watch',
      'tk_votes',
      'tk_links',
      'tk_meet_names',
    ])
      this.sql.exec(`DELETE FROM ${t} WHERE card = ?`, id);
    this.sql.exec('DELETE FROM tk_log WHERE card = ?', id);
    this.sql.exec('DELETE FROM tk_notice WHERE card = ?', id);
    this.sql.exec('DELETE FROM tk_cards WHERE id = ?1 OR mirror = ?1', id);
  }

  copyBoard(from: BoardRow, uid: string, name: string, withCards: boolean, project?: number): number {
    const now = this.h.now();
    const id = this.sql
      .exec<{ id: number }>(
        `INSERT INTO tk_boards(name, color, vis, descr, project, agile, by, at)
         VALUES (?, ?, 'members', ?, ?, ?, ?, ?) RETURNING id`,
        name,
        from.color,
        from.descr,
        project ?? null,
        from.agile,
        uid,
        now,
      )
      .one().id;
    this.sql.exec("INSERT INTO tk_members(board, uid, role, at) VALUES (?, ?, 'admin', ?)", id, uid, now);
    const listMap = new Map<number, number>();
    for (const l of this.lists(from.id)) listMap.set(l.id, this.addList(id, l.name, l.pos, l));
    const labelMap = new Map<number, number>();
    for (const l of this.sql
      .exec<TkLabel>('SELECT id, board, name, color FROM tk_labels WHERE board = ? ORDER BY id', from.id)
      .toArray())
      labelMap.set(
        l.id,
        this.sql
          .exec<{ id: number }>(
            'INSERT INTO tk_labels(board, name, color) VALUES (?, ?, ?) RETURNING id',
            id,
            l.name,
            l.color,
          )
          .one().id,
      );
    const fieldMap = new Map<number, number>();
    for (const f of this.sql
      .exec<{ id: number; name: string; type: string; opts: string; front: number; pos: string }>(
        'SELECT id, name, type, opts, front, pos FROM tk_fields WHERE board = ? ORDER BY pos',
        from.id,
      )
      .toArray())
      fieldMap.set(
        f.id,
        this.sql
          .exec<{ id: number }>(
            'INSERT INTO tk_fields(board, name, type, opts, front, pos) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
            id,
            f.name,
            f.type,
            f.opts,
            f.front,
            f.pos,
          )
          .one().id,
      );
    const cards = this.sql
      .exec<CardRow>(
        `SELECT * FROM tk_cards WHERE board = ? AND arch IS NULL ${withCards ? '' : 'AND tpl = 1'} ORDER BY list, pos`,
        from.id,
      )
      .toArray();
    // mirrors last: where the board shows a card of its own twice, the copy shows its own copy twice
    const made = new Map<number, number>();
    for (const c of [...cards.filter((x) => !x.mirror), ...cards.filter((x) => x.mirror)]) {
      const list = listMap.get(c.list);
      if (list === undefined) continue;
      const to = { board: id, list, pos: c.pos, uid, title: c.title, keepTpl: true, labelMap, fieldMap };
      const mirror = c.mirror && (made.get(c.mirror) ?? c.mirror);
      made.set(c.id, this.copyCardInto({ ...c, mirror }, to));
    }
    this.finishIn(listMap.values());
    copyRules(this, from.id, id, uid, listMap, labelMap);
    if (from.agile) {
      ensureSprint(this, id);
      joinSprint(this, id, listMap.values());
    }
    this.log(id, null, uid, 'board.copy', { from: from.id });
    return id;
  }

  /** The cards of these columns are finished where the column is for finished work (new copies start as not done). */
  finishIn(lists: Iterable<number>) {
    for (const list of lists)
      if (this.list(list)?.stage === 'done')
        this.sql.exec(
          `UPDATE tk_cards SET done = 1, done_at = active
           WHERE list = ? AND done = 0 AND tpl = 0 AND arch IS NULL AND mirror IS NULL`,
          list,
        );
  }

  /** A column, with the look and the purpose of another one when it is a copy. */
  addList(board: number, name: string, pos: string, like: Partial<Pick<ListRow, 'color' | 'lim' | 'stage'>> = {}) {
    return this.sql
      .exec<{ id: number }>(
        'INSERT INTO tk_lists(board, name, pos, color, lim, stage) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
        board,
        name,
        pos,
        like.color ?? '',
        like.lim ?? 0,
        like.stage ?? '',
      )
      .one().id;
  }

  /** Checklist lines on the cards of a column or a board that are not archived (or only on `which` of them). */
  private itemsIn(where: 'list' | 'board', id: number, which = ''): number {
    return this.count(
      `SELECT COUNT(*) AS n FROM tk_items
       WHERE card IN (SELECT id FROM tk_cards WHERE ${where} = ? AND arch IS NULL ${which})`,
      id,
    );
  }

  /** A copy of a card's content (labels, checklists as not done, field values), without people, dates or comments. */
  copyCardInto(
    c: CardRow,
    to: {
      board: number;
      list: number;
      pos: string;
      uid: string;
      title: string;
      keepTpl?: boolean;
      labelMap?: Map<number, number>;
      fieldMap?: Map<number, number>;
      /** What comes along (a card copy the person chose parts of); left out = the older fixed set. */
      with?: CopyWith;
    },
  ): number {
    this.spend(1);
    // the copy of a mirror shows the same card
    if (c.mirror) return putMirror(this, c.mirror, to);
    const now = this.h.now();
    const w = to.with;
    // files: a new row each, named by the new card; the bytes are copied after (`tk_filecopy`)
    const files = w?.files ? this.cardFiles(c) : [];
    const renamed = new Map(files.map((f) => [f.id, fileId()]));
    let descr = w ? (w.desc ? c.descr : '') : c.descr;
    for (const [from, next] of renamed) descr = descr.split(from).join(next);
    const cover = this.copiedCover(c.cover, w, renamed);
    const id = this.sql
      .exec<{ id: number }>(
        `INSERT INTO tk_cards(board, list, title, descr, pos, cover, tpl, att, by, created, active, pts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        to.board,
        to.list,
        to.title,
        descr,
        to.pos,
        cover,
        to.keepTpl ? c.tpl : 0,
        JSON.stringify([...renamed.values()]),
        to.uid,
        now,
        now,
        c.pts,
      )
      .one().id;
    // a copied description still names people: the copy is remembered for their erasure like the original
    if (descr)
      this.sql.exec(
        'INSERT INTO tk_meet_names(card, uid, line) SELECT ?, uid, line FROM tk_meet_names WHERE card = ?',
        id,
        c.id,
      );
    for (const f of files) this.copyFileRow(f, renamed.get(f.id) as string, to.board, id, now);
    if (w?.dates)
      this.sql.exec(
        'UPDATE tk_cards SET start = ?, due = ?, due_time = ?, rem = ?, rep = ? WHERE id = ?',
        c.start,
        c.due,
        c.due_time,
        c.rem,
        c.rep,
        id,
      );
    if (w?.who)
      for (const m of this.sql.exec<{ uid: string }>('SELECT uid FROM tk_card_members WHERE card = ?', c.id).toArray())
        if (this.role(to.board, m.uid) !== null)
          this.sql.exec('INSERT OR IGNORE INTO tk_card_members(card, uid) VALUES (?, ?)', id, m.uid);
    for (const l of w && !w.labels
      ? []
      : this.sql.exec<{ label: number }>('SELECT label FROM tk_card_labels WHERE card = ?', c.id).toArray()) {
      const label = to.labelMap ? to.labelMap.get(l.label) : l.label;
      if (label !== undefined)
        this.sql.exec('INSERT OR IGNORE INTO tk_card_labels(card, label) VALUES (?, ?)', id, label);
    }
    for (const k of w && !w.checks
      ? []
      : this.sql
          .exec<{ id: number; title: string; pos: string }>(
            'SELECT id, title, pos FROM tk_checks WHERE card = ? ORDER BY pos',
            c.id,
          )
          .toArray()) {
      const nk = this.sql
        .exec<{ id: number }>(
          'INSERT INTO tk_checks(card, title, pos) VALUES (?, ?, ?) RETURNING id',
          id,
          k.title,
          k.pos,
        )
        .one().id;
      const { rowsWritten } = this.sql.exec(
        'INSERT INTO tk_items(chk, card, text, pos) SELECT ?, ?, text, pos FROM tk_items WHERE chk = ? ORDER BY pos',
        nk,
        id,
        k.id,
      );
      this.spend(rowsWritten / 100);
    }
    for (const v of this.sql
      .exec<{ field: number; val: string }>('SELECT field, val FROM tk_values WHERE card = ?', c.id)
      .toArray()) {
      const field = to.fieldMap ? to.fieldMap.get(v.field) : v.field;
      if (field !== undefined)
        this.sql.exec('INSERT OR IGNORE INTO tk_values(card, field, val) VALUES (?, ?, ?)', id, field, v.val);
    }
    // a link is an attachment too, but has nothing to copy beside its row
    if (!w || w.files)
      this.sql.exec(
        'INSERT INTO tk_links(card, url, name, uid, at) SELECT ?, url, name, ?, ? FROM tk_links WHERE card = ? ORDER BY id',
        id,
        to.uid,
        now,
        c.id,
      );
    if (files.length) this.h.filesCopied();
    return id;
  }

  /** The files a card names itself (not the ones of its comments), at most as many as a card may hold. */
  cardFiles(c: CardRow): { id: string; uid: string; name: string; type: string; size: number }[] {
    const ids = new Set(parse<string[]>(c.att, []).slice(0, TK_ATT_MAX));
    return this.sql
      .exec<{ id: string; uid: string; name: string; type: string; size: number }>(
        'SELECT id, uid, name, type, size FROM tk_files WHERE card = ? ORDER BY at, id',
        c.id,
      )
      .toArray()
      .filter((f) => ids.has(f.id));
  }

  /** A copy of a file could not be made (its source went, or the site has no room): take it off its card. */
  dropCopy(id: string) {
    const row = this.sql.exec<{ card: number | null }>('SELECT card FROM tk_files WHERE id = ?', id).toArray()[0];
    this.h.tx(() => this.releaseAttachments([id]));
    const c = row?.card ? this.cardRow(row.card) : undefined;
    if (!c) return;
    const att = parse<string[]>(c.att, []).filter((a) => a !== id);
    const cover = parse<{ val?: string }>(c.cover, {});
    this.sql.exec(
      'UPDATE tk_cards SET att = ?, cover = ? WHERE id = ?',
      JSON.stringify(att),
      cover.val === id ? '' : c.cover,
      c.id,
    );
    this.sendCard(c.id);
  }

  /** A cover on a copy: a colour comes with `cover`; a picture needs `cover` and the files, and names the file's copy. */
  copiedCover(cover: string, w: CopyWith | undefined, renamed: Map<string, string>): string {
    if (!w) return cover;
    if (!w.cover || !cover) return '';
    const c = parse<{ type?: string; val?: string }>(cover, {});
    if (c.type !== 'img') return cover;
    const next = c.val ? renamed.get(c.val) : undefined;
    return next ? JSON.stringify({ ...c, val: next }) : '';
  }

  copyFileRow(
    f: { id: string; uid: string; name: string; type: string; size: number },
    id: string,
    board: number,
    card: number,
    at: number,
  ) {
    this.sql.exec(
      'INSERT INTO tk_files(id, board, card, uid, name, type, size, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      board,
      card,
      f.uid,
      f.name,
      f.type,
      f.size,
      at,
    );
    this.sql.exec('INSERT INTO tk_filecopy(id, src) VALUES (?, ?)', id, f.id);
  }

  // lists

  /** @internal */
  listMsg(ws: WebSocket, uid: string, m: Extract<Msg, { t: `tk.list.${string}` }>) {
    if (m.t === 'tk.list.add') {
      const b = this.need(ws, uid, m.board);
      if (!b) return;
      if (this.count('SELECT COUNT(*) AS n FROM tk_lists WHERE board = ?', b.id) >= TK_MAX_LISTS)
        return this.err(ws, 'tk_limit');
      const pos = this.place('tk_lists', 'board', b.id, m.after);
      const id = this.h.tx(() => {
        const id = this.addList(b.id, m.name, pos);
        this.log(b.id, null, uid, 'list.add', { list: id });
        return id;
      });
      return this.sendList(id, b.id, pos.length > POS_REBALANCE);
    }
    const row = this.list(m.id);
    if (!row) return this.err(ws, 'tk_not_found');
    if (m.t === 'tk.list.watch') return listWatch(this, ws, uid, row, m.on);
    const b = this.need(ws, uid, row.board);
    if (!b) return;
    switch (m.t) {
      case 'tk.list.edit': {
        const stage = m.stage ?? row.stage;
        this.h.tx(() => {
          this.sql.exec(
            'UPDATE tk_lists SET name = ?, color = ?, lim = ?, stage = ? WHERE id = ?',
            m.name ?? row.name,
            m.color ?? row.color,
            m.lim ?? row.lim,
            stage,
            row.id,
          );
          if (m.name !== undefined && m.name !== row.name)
            this.log(b.id, null, uid, 'list.rename', { list: row.id, name: m.name });
          // the cards already in a column that is now for finished work are finished
          if (stage !== row.stage) this.finishIn([row.id]);
        });
        this.sendList(row.id, b.id);
        if (stage === 'done' && row.stage !== 'done') {
          this.tellCards(this.cardIds(row.id));
          this.refreshLists();
        } else if (m.name !== undefined && m.name !== row.name) this.tellMirrors(b.id);
        return;
      }
      case 'tk.list.move': {
        const pos = this.place('tk_lists', 'board', b.id, m.after, row.id);
        this.h.tx(() => this.sql.exec('UPDATE tk_lists SET pos = ? WHERE id = ?', pos, row.id));
        return this.sendList(row.id, b.id, pos.length > POS_REBALANCE);
      }
      case 'tk.list.copy': {
        if (this.count('SELECT COUNT(*) AS n FROM tk_lists WHERE board = ?', b.id) >= TK_MAX_LISTS)
          return this.err(ws, 'tk_limit');
        const src = this.sql
          .exec<CardRow>('SELECT * FROM tk_cards WHERE list = ? AND arch IS NULL ORDER BY pos', row.id)
          .toArray();
        const live = this.count(
          'SELECT COUNT(*) AS n FROM tk_cards WHERE board = ? AND arch IS NULL AND tpl = 0',
          b.id,
        );
        const mine = src.filter((c) => !c.tpl).length;
        if (
          live + mine > TK_MAX_CARDS_ACTIVE ||
          this.count('SELECT COUNT(*) AS n FROM tk_cards') + src.length > TK_MAX_CARDS_HOUSE ||
          this.itemsIn('list', row.id) > COPY_ITEMS
        )
          return this.err(ws, 'tk_limit');
        const pos = this.place('tk_lists', 'board', b.id, m.after === undefined ? row.id : m.after);
        const name = m.name ?? `${row.name} (สำเนา)`.slice(0, TK_NAME_MAX);
        const made = this.h.tx(() => {
          const id = this.addList(b.id, name, pos, row);
          const ids = src.map((c) =>
            this.copyCardInto(c, { board: b.id, list: id, pos: c.pos, uid, title: c.title, keepTpl: true }),
          );
          this.finishIn([id]);
          joinSprint(this, b.id, [id]);
          this.log(b.id, null, uid, 'list.add', { list: id, from: row.id });
          return { id, ids };
        });
        this.sendList(made.id, b.id, pos.length > POS_REBALANCE);
        if (mine) this.refreshLists();
        this.tellCards(made.ids);
        return;
      }
      case 'tk.list.sort': {
        const dir = m.dir ?? 1;
        const ids = this.h.tx(() => {
          this.log(b.id, null, uid, 'list.sort', { list: row.id, by: m.by, dir });
          return this.sortList(row.id, m.by, uid, dir);
        });
        this.tellCards(ids);
        return;
      }
      case 'tk.list.clear': {
        const to = m.to === undefined ? null : this.list(m.to);
        if (row.arch || to === undefined || (to && (to.id === row.id || to.board !== b.id || to.arch)))
          return this.err(ws, 'tk_bad_target');
        this.act(b.id, uid, (o) => clearList(this, o, row, to));
        return;
      }
      case 'tk.list.send':
        return this.sendAcross(ws, uid, b, row, m.board);
      case 'tk.list.archive':
        if (row.arch) return;
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_lists SET arch = ? WHERE id = ?', this.h.now(), row.id);
          this.log(b.id, null, uid, 'list.archive', { list: row.id });
        });
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'list', id: row.id, board: b.id });
        this.tellMirrors(b.id);
        this.refreshLists();
        this.h.wake();
        return;
      case 'tk.list.restore': {
        if (!row.arch) return;
        const pos = this.place('tk_lists', 'board', b.id, undefined, row.id);
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_lists SET arch = NULL, pos = ? WHERE id = ?', pos, row.id);
          this.log(b.id, null, uid, 'list.restore', { list: row.id });
        });
        this.sendList(row.id, b.id);
        // its cards come back with it
        this.tellCards(this.cardIds(row.id));
        this.refreshLists();
        this.h.wake();
        return;
      }
      case 'tk.list.del': {
        // permanent delete: only from the archive, by an admin
        if (!row.arch) return this.err(ws, 'tk_bad_target');
        if (this.role(b.id, uid) !== 'admin') return this.err(ws, 'tk_not_allowed');
        // only the board's own: an archived card stays on its board when its column is sent to this one
        const cards = this.sql
          .exec<{ id: number }>('SELECT id FROM tk_cards WHERE list = ? AND board = ?', row.id, b.id)
          .toArray()
          .map((r) => r.id);
        this.dropCards(cards, () => {
          for (const id of cards) this.deleteCardRows(id);
          this.sql.exec('DELETE FROM tk_list_watch WHERE list = ?', row.id);
          this.sql.exec('DELETE FROM tk_lists WHERE id = ?', row.id);
          this.log(b.id, null, uid, 'list.del');
        });
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'list', id: row.id, board: b.id });
        this.refreshLists();
        return;
      }
    }
  }

  /** The cards of a column that are not archived (templates too). */
  cardIds(list: number): number[] {
    return this.sql
      .exec<{ id: number }>('SELECT id FROM tk_cards WHERE list = ? AND arch IS NULL', list)
      .toArray()
      .map((r) => r.id);
  }

  /**
   * Put the cards of a column in order of title or due date; returns their ids, or none when they are in order already
   * (a rule sorts after every card that comes in). A card with no date goes last.
   */
  sortList(list: number, by: 'title' | 'due', uid: string, dir: 1 | -1 = 1): number[] {
    type Row = Pick<CardRow, 'id' | 'mirror' | 'title' | 'due' | 'due_time'>;
    const key = (row: Row) => {
      const shown = row.mirror ? this.cardRow(row.mirror) : undefined;
      const from = shown && this.board(shown.board);
      // where a card may not be seen its mirror goes last: its place among the others would say what is on it
      if (row.mirror && !(from && this.sees(from, uid))) return null;
      const c = shown ?? row;
      return by === 'title' ? c.title : dueAt(c.due, c.due_time);
    };
    const rows = this.sql
      .exec<Row>(
        'SELECT id, mirror, title, due, due_time FROM tk_cards WHERE list = ? AND arch IS NULL ORDER BY pos, id',
        list,
      )
      .toArray();
    this.spend(rows.length / 10);
    const sorted = rows
      .map((c, i) => ({ c, i, key: key(c) }))
      .sort((x, y) => {
        const a = x.key;
        const z = y.key;
        if (a === null || z === null) return a === z ? x.i - y.i : a === null ? 1 : -1;
        return a === z ? x.i - y.i : (a < z ? -1 : 1) * dir;
      });
    if (sorted.every((x, i) => x.i === i)) return [];
    const ids = sorted.map((x) => x.c.id);
    for (const [i, key] of spread(ids.length).entries())
      this.sql.exec('UPDATE tk_cards SET pos = ? WHERE id = ?', key, ids[i]!);
    return ids;
  }

  /** A list to the board's screens. A crowded key space is spread first and then every list goes out again. */
  sendList(id: number, board: number, crowded = false) {
    if (crowded) {
      this.h.tx(() => this.respread('tk_lists', 'board', board));
      for (const l of this.lists(board)) this.tell(board, { v: 1, t: 'tk.list', list: this.listRow(l) });
      return;
    }
    const r = this.list(id);
    if (r) this.tell(board, { v: 1, t: 'tk.list', list: this.listRow(r) });
  }

  /** A column with its cards to the end of another board. Taking cards off a board is an admin's job there. */
  sendAcross(ws: WebSocket, uid: string, from: BoardRow, row: ListRow, board: number) {
    if (row.arch || board === from.id) return this.err(ws, 'tk_bad_target');
    const to = this.need(ws, uid, board);
    if (!to) return;
    if (this.role(from.id, uid) !== 'admin') return this.err(ws, 'tk_not_allowed');
    const cards = this.sql.exec<CardRow>('SELECT * FROM tk_cards WHERE list = ? AND arch IS NULL', row.id).toArray();
    if (
      this.count('SELECT COUNT(*) AS n FROM tk_lists WHERE board = ?', to.id) >= TK_MAX_LISTS ||
      !roomFor(this, to.id, cards.filter((c) => !c.tpl).length)
    )
      return this.err(ws, 'tk_limit');
    const pos = this.place('tk_lists', 'board', to.id, undefined);
    const newest = this.count('SELECT COALESCE(MAX(id), 0) AS n FROM tk_labels');
    this.tell(from.id, { v: 1, t: 'tk.gone', kind: 'list', id: row.id, board: from.id });
    for (const { id } of cards) this.tell(from.id, { v: 1, t: 'tk.gone', kind: 'card', id, board: from.id });
    const o = newBatch(to.id, uid);
    this.h.tx(() => {
      this.sql.exec('UPDATE tk_lists SET board = ?, pos = ? WHERE id = ?', to.id, pos, row.id);
      this.sql.exec(
        'DELETE FROM tk_list_watch WHERE list = ? AND uid NOT IN (SELECT uid FROM tk_members WHERE board = ?)',
        row.id,
        to.id,
      );
      // archived cards of the column stay behind on their own board, where its people can find them
      const home = this.lists(from.id)[0]?.id;
      if (home !== undefined)
        this.sql.exec('UPDATE tk_cards SET list = ? WHERE list = ? AND arch IS NOT NULL', home, row.id);
      for (const c of cards) {
        this.changeBoard(c, to, true);
        o.cards.add(c.id);
      }
      joinSprint(this, to.id, [row.id]);
      this.log(to.id, null, uid, 'list.add', { list: row.id, board: from.id });
      this.log(from.id, null, uid, 'list.out', { name: row.name, to: to.id });
    });
    o.lists = true;
    o.wake = true;
    // the column and the labels that came with it before the cards, so that a screen has somewhere to put them
    this.sendList(row.id, to.id, pos.length > POS_REBALANCE);
    const made = this.sql
      .exec<{ id: number }>('SELECT id FROM tk_labels WHERE board = ? AND id > ? ORDER BY id', to.id, newest)
      .toArray();
    for (const l of made) this.sendLabel(l.id);
    this.publish(o);
  }

  // cards

  sendCard(id: number) {
    this.tellCards([id]);
    this.tellDetail(id);
  }

  /** @internal */
  cardMsg(
    ws: WebSocket,
    uid: string,
    m: Exclude<
      Extract<Msg, { t: `tk.card.${string}` | 'tk.watch' | 'tk.val.set' }>,
      { t: 'tk.card.open' | 'tk.card.close' }
    >,
  ) {
    if (m.t === 'tk.card.add') {
      const list = this.list(m.list);
      if (!list || list.arch) return this.err(ws, 'tk_not_found');
      const b = this.need(ws, uid, list.board);
      if (!b) return;
      // a paste of several lines makes all of its cards or none
      const titles = [m.title, ...(m.more ?? [])];
      if (!roomFor(this, b.id, titles.length)) return this.err(ws, 'tk_limit');
      if (m.who && !m.who.every((u) => this.role(b.id, u) !== null)) return this.err(ws, 'tk_bad_target');
      if (m.lbs && !m.lbs.every((l) => this.hasLabel(b.id, l))) return this.err(ws, 'tk_bad_target');
      const from = m.from === undefined ? undefined : this.cardRow(m.from);
      if (m.from !== undefined && (!from || from.board !== b.id || !from.tpl || titles.length > 1))
        return this.err(ws, 'tk_bad_target');
      this.act(b.id, uid, (o) => {
        let after = m.after;
        for (const title of titles) {
          const { who, due, dueTime, lbs, pts } = m;
          const id = addCard(this, o, list, { title, after, from, who, due, dueTime, lbs, pts });
          // the next line goes right under this one
          if (after !== undefined) after = id;
        }
      });
      return;
    }
    if (m.t === 'tk.watch') {
      const r = this.needCard(ws, uid, m.card);
      if (!r) return;
      if (m.on) this.sql.exec('INSERT OR IGNORE INTO tk_watch(card, uid) VALUES (?, ?)', r.c.id, uid);
      else this.sql.exec('DELETE FROM tk_watch WHERE card = ? AND uid = ?', r.c.id, uid);
      const mine = this.h.peers().filter((p) => p.uid === uid);
      for (const p of mine) if (p.tkc === r.c.id) this.h.send(p.ws, this.detail(r.c, uid));
      return;
    }
    if (m.t === 'tk.val.set') {
      const r = this.needCard(ws, uid, m.card);
      if (!r) return;
      const f = this.sql
        .exec<{ id: number; board: number; type: TkField['type']; opts: string }>(
          'SELECT id, board, type, opts FROM tk_fields WHERE id = ?',
          m.field,
        )
        .toArray()[0];
      if (!f || f.board !== r.b.id) return this.err(ws, 'tk_bad_field');
      const val = m.value;
      const ok =
        val === null ||
        (f.type === 'text' && typeof val === 'string') ||
        (f.type === 'number' && typeof val === 'number' && Number.isFinite(val)) ||
        (f.type === 'check' && typeof val === 'boolean') ||
        (f.type === 'date' && typeof val === 'string' && isTkDay(val)) ||
        (f.type === 'drop' && typeof val === 'string' && parse<string[]>(f.opts, []).includes(val));
      if (!ok) return this.err(ws, 'tk_bad_field');
      this.h.tx(() => {
        if (val === null) this.sql.exec('DELETE FROM tk_values WHERE card = ? AND field = ?', r.c.id, f.id);
        else
          this.sql.exec(
            'INSERT OR REPLACE INTO tk_values(card, field, val) VALUES (?, ?, ?)',
            r.c.id,
            f.id,
            JSON.stringify(val),
          );
        this.touch(r.c.id);
        this.log(r.b.id, r.c.id, uid, 'card.field', { field: f.id });
      });
      return this.sendCard(r.c.id);
    }
    if (m.t === 'tk.card.mirror') return addMirror(this, ws, uid, m);
    if (m.t === 'tk.card.move' || m.t === 'tk.card.archive' || m.t === 'tk.card.restore' || m.t === 'tk.card.del') {
      const own = this.cardRow(m.id);
      if (own?.mirror) return placeMirror(this, ws, uid, own, m);
    }
    const r = this.needCard(ws, uid, m.id);
    if (!r) return;
    const { b, c } = r;
    switch (m.t) {
      case 'tk.card.edit':
        return this.editCard(ws, uid, b, c, m);
      case 'tk.card.vote':
        return vote(this, uid, c, m.on);
      case 'tk.card.move': {
        const list = this.list(m.list);
        if (!list || list.arch) return this.err(ws, 'tk_bad_target');
        if (list.board !== b.id) return this.moveAcross(ws, uid, b, c, list, m.after);
        this.act(b.id, uid, (o) => moveCard(this, o, c.id, list, m.after));
        return;
      }
      case 'tk.card.copy': {
        if (!this.cardRoom(ws, b.id)) return;
        const list = m.list ?? c.list;
        const target = this.list(list);
        if (!target || target.arch) return this.err(ws, 'tk_bad_target');
        // a copy may go to another board the person is a member of
        if (target.board !== b.id && !this.need(ws, uid, target.board)) return;
        if (target.board !== b.id && !this.cardRoom(ws, target.board)) return;
        const pos = this.place('tk_cards', 'list', target.id, target.id === c.list ? c.id : undefined);
        // the copies of the files take space at once: the house may not have it
        if (m.with?.files) {
          const size = this.cardFiles(c).reduce((n, f) => n + f.size, 0);
          if (this.filesUsed() + size > TK_HOUSE_QUOTA) return this.err(ws, 'tk_limit');
        }
        this.act(target.board, uid, (o) => {
          const id = this.copyCardInto(c, {
            ...(m.with ? { with: m.with } : {}),
            board: target.board,
            list: target.id,
            pos,
            uid,
            title: m.title ?? c.title,
            // labels and fields belong to a board: a copy on another board starts without them
            ...(target.board === b.id
              ? {}
              : { labelMap: new Map<number, number>(), fieldMap: new Map<number, number>() }),
          });
          this.log(target.board, id, uid, 'card.add', { from: c.id });
          entered(this, o, this.cardRow(id)!, '', target);
          o.cards.add(id);
          o.lists = true;
          if (m.with?.dates && c.due) o.wake = true;
          if (pos.length > POS_REBALANCE) o.crowded.add(target.id);
        });
        return;
      }
      case 'tk.card.archive':
        this.act(b.id, uid, (o) => archiveCard(this, o, c.id));
        return;
      case 'tk.card.restore': {
        if (!c.arch) return;
        if (
          this.count('SELECT COUNT(*) AS n FROM tk_cards WHERE board = ? AND arch IS NULL AND tpl = 0', b.id) >=
          TK_MAX_CARDS_ACTIVE
        )
          return this.err(ws, 'tk_limit');
        // back in its old list, or the first list when that one is gone
        let list = this.sql
          .exec<{ id: number }>('SELECT id FROM tk_lists WHERE id = ? AND board = ? AND arch IS NULL', c.list, b.id)
          .toArray()[0]?.id;
        list ??= this.sql
          .exec<{ id: number }>('SELECT id FROM tk_lists WHERE board = ? AND arch IS NULL ORDER BY pos LIMIT 1', b.id)
          .toArray()[0]?.id;
        if (list === undefined) return this.err(ws, 'tk_bad_target');
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_cards SET arch = NULL, list = ?, active = ? WHERE id = ?', list, this.h.now(), c.id);
          this.log(b.id, c.id, uid, 'card.restore');
        });
        this.h.wake();
        this.sendCard(c.id);
        if (c.sprint) sendSprint(this, c.sprint);
        if (!c.tpl) this.refreshLists();
        return;
      }
      case 'tk.card.del': {
        // permanent: from the archive, by an admin or the person who made the card
        if (!c.arch) return this.err(ws, 'tk_bad_target');
        if (this.role(b.id, uid) !== 'admin' && c.by !== uid) return this.err(ws, 'tk_not_allowed');
        this.dropCards([c.id], () => this.deleteCardRows(c.id));
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'card', id: c.id, board: b.id });
        if (c.sprint) sendSprint(this, c.sprint);
        this.refreshLists();
        this.h.wake();
        return;
      }
    }
  }

  /**
   * `tk.card.move` into a list of another board the person is on. Labels and fields belong to a board: a label or a
   * value stays when the new board has one of the same name (and colour, or type), the others come off. People who are
   * not on the new board come off the card (assignees, checklist items, watchers, votes). The old board is told the card
   * is gone; the new one gets it. The person who moved it always gets the card (and its detail when open) even when they
   * do not have the new board open.
   */
  moveAcross(ws: WebSocket, uid: string, from: BoardRow, c: CardRow, list: ListRow, after: number | null | undefined) {
    const to = this.need(ws, uid, list.board);
    if (!to) return;
    // taking a card off a board is like deleting it from there: its maker or a board admin only
    if (this.role(from.id, uid) !== 'admin' && c.by !== uid) return this.err(ws, 'tk_not_allowed');
    if (!this.cardRoom(ws, to.id)) return;
    const pos = this.place('tk_cards', 'list', list.id, after, c.id);
    // the old board's audience, before the card changes hands
    this.tell(from.id, { v: 1, t: 'tk.gone', kind: 'card', id: c.id, board: from.id });
    this.act(to.id, uid, (o) => {
      this.sql.exec('UPDATE tk_cards SET list = ?, pos = ?, active = ? WHERE id = ?', list.id, pos, this.h.now(), c.id);
      this.changeBoard(c, to);
      this.log(to.id, c.id, uid, 'card.move', { from: c.list, to: list.id, board: from.id });
      // the old board keeps a record that a card left
      this.log(from.id, null, uid, 'card.out', { card: c.id, to: to.id });
      this.tellWatchers({ ...c, board: to.id, list: list.id }, uid, [uid], 'move');
      entered(this, o, this.cardRow(c.id)!, this.list(c.list)?.stage ?? '', list);
      o.events.push({ on: 'add', card: c.id, list: list.id });
      o.cards.add(c.id);
      if (!c.tpl && c.arch === null) o.lists = true;
      if (pos.length > POS_REBALANCE) o.crowded.add(list.id);
    });
    // the mover sees the result wherever they are looking
    const me = this.h.peers().find((p) => p.ws === ws);
    if (me && !me.tkb.includes(to.id)) {
      const card = this.face(c.id);
      if (card) this.h.send(ws, { v: 1, t: 'tk.card', card });
      const row = this.cardRow(c.id);
      if (row && me.tkc === c.id) this.h.send(ws, this.detail(row, uid));
    }
  }

  /**
   * What a card keeps on another board, inside the caller's transaction. With `make`, labels the other board lacks are
   * made there (a whole column brings its labels); without it they come off.
   */
  changeBoard(c: CardRow, to: BoardRow, make = false) {
    this.sql.exec('UPDATE tk_cards SET board = ?, sprint = NULL WHERE id = ?', to.id, c.id);
    const labels = this.sql
      .exec<{ name: string; color: string; there: number | null }>(
        `SELECT l.name, l.color, (SELECT MIN(id) FROM tk_labels t WHERE t.board = ? AND t.name = l.name AND t.color = l.color) AS there
         FROM tk_card_labels x JOIN tk_labels l ON l.id = x.label WHERE x.card = ? ORDER BY l.id`,
        to.id,
        c.id,
      )
      .toArray();
    this.sql.exec('DELETE FROM tk_card_labels WHERE card = ?', c.id);
    for (const l of labels) {
      let there = l.there;
      if (
        there === null &&
        make &&
        this.count('SELECT COUNT(*) AS n FROM tk_labels WHERE board = ?', to.id) < TK_MAX_LABELS
      )
        there = this.addLabel(to.id, l.name, l.color);
      if (there !== null) this.sql.exec('INSERT OR IGNORE INTO tk_card_labels(card, label) VALUES (?, ?)', c.id, there);
    }
    const values = this.sql
      .exec<{ val: string; there: number | null; type: string; opts: string | null }>(
        `SELECT v.val, t.id AS there, f.type, t.opts FROM tk_values v JOIN tk_fields f ON f.id = v.field
         LEFT JOIN tk_fields t ON t.id = (SELECT MIN(id) FROM tk_fields WHERE board = ? AND name = f.name AND type = f.type)
         WHERE v.card = ?`,
        to.id,
        c.id,
      )
      .toArray();
    this.sql.exec('DELETE FROM tk_values WHERE card = ?', c.id);
    // a dropdown's value has to be one of the choices on the new board
    for (const v of values)
      if (
        v.there !== null &&
        (v.type !== 'drop' || parse<string[]>(v.opts ?? '', []).includes(parse<string>(v.val, '')))
      )
        this.sql.exec('INSERT OR IGNORE INTO tk_values(card, field, val) VALUES (?, ?, ?)', c.id, v.there, v.val);
    const onTo = 'SELECT uid FROM tk_members WHERE board = ?';
    for (const t of ['tk_card_members', 'tk_votes'])
      this.sql.exec(`DELETE FROM ${t} WHERE card = ? AND uid NOT IN (${onTo})`, c.id, to.id);
    this.sql.exec(`UPDATE tk_items SET who = '' WHERE card = ? AND who != '' AND who NOT IN (${onTo})`, c.id, to.id);
    for (const w of this.sql.exec<{ uid: string }>('SELECT uid FROM tk_watch WHERE card = ?', c.id).toArray())
      if (!this.sees(to, w.uid)) this.sql.exec('DELETE FROM tk_watch WHERE card = ? AND uid = ?', c.id, w.uid);
    this.sql.exec('UPDATE tk_log SET board = ? WHERE card = ?', to.id, c.id);
    this.sql.exec('UPDATE tk_files SET board = ? WHERE card = ?', to.id, c.id);
    this.sql.exec('UPDATE tk_notice SET board = ? WHERE card = ?', to.id, c.id);
  }

  // ── from the meeting room ─────────────────────────────────────────────────────────────────────────────────

  /** The boards (with their lists and people) this person may send action items to: the ones they are a member of. */
  meetingTargets(uid: string): MeetTarget[] {
    if (!this.h.isMember(uid)) return [];
    return this.sql
      .exec<{ id: number; name: string }>(
        `SELECT b.id, b.name FROM tk_boards b JOIN tk_members t ON t.board = b.id AND t.uid = ?
         WHERE b.tpl = 0 AND b.closed IS NULL ORDER BY b.id`,
        uid,
      )
      .toArray()
      .map((b) => ({
        id: b.id,
        name: b.name,
        lists: this.sql
          .exec<{ id: number; name: string }>(
            'SELECT id, name FROM tk_lists WHERE board = ? AND arch IS NULL ORDER BY pos',
            b.id,
          )
          .toArray(),
        members: this.sql
          .exec<{ uid: string; name: string }>(
            `SELECT t.uid, m.name FROM tk_members t JOIN members m ON m.uid = t.uid
             WHERE t.board = ? AND m.banned = 0 ORDER BY t.at, t.uid`,
            b.id,
          )
          .toArray(),
      }));
  }

  /** Where linked cards are, for the boards `uid` is a member of; `gone` are cards that no longer exist at all. */
  meetingLinks(uid: string, linked: { item: number; card: number }[]): { links: MeetLink[]; gone: number[] } {
    const links: MeetLink[] = [];
    const gone: number[] = [];
    for (const { item, card } of linked) {
      const c = this.cardRow(card);
      if (!c) {
        gone.push(card);
        continue;
      }
      const b = this.board(c.board);
      if (!b || !this.h.isMember(uid) || !this.role(b.id, uid)) continue;
      const list = this.sql
        .exec<{ name: string }>('SELECT name FROM tk_lists WHERE id = ? AND arch IS NULL', c.list)
        .toArray()[0];
      links.push({ item, card, board: b.id, boardName: b.name, listName: c.arch ? '' : (list?.name ?? '') });
    }
    return { links, gone };
  }

  hasCard(id: number): boolean {
    return !!this.cardRow(id);
  }

  /**
   * One card per action item at the end of a list, all in one transaction with `mark` (which records the links), so
   * an item cannot end up with two cards. False, with the error sent, when nothing was made.
   */
  cardsFromMeeting(
    ws: WebSocket,
    uid: string,
    listId: number,
    rows: {
      title: string;
      due: string;
      /** Who gets the card, its description, and a line in it that names a person (and every member it may mean). */
      who: (members: MeetTarget['members']) => [string | null, string, { uids: string[]; line: string }?];
    }[],
    mark: (cards: number[]) => void,
  ): boolean {
    const list = this.list(listId);
    if (!list || list.arch) {
      this.err(ws, 'tk_not_found');
      return false;
    }
    const b = this.need(ws, uid, list.board);
    if (!b) return false;
    if (!roomFor(this, b.id, rows.length)) {
      this.err(ws, 'tk_limit');
      return false;
    }
    const members = this.meetingTargets(uid).find((x) => x.id === b.id)?.members ?? [];
    this.act(b.id, uid, (o) => {
      mark(
        rows.map((r) => {
          const [who, desc, named] = r.who(members);
          const id = addCard(this, o, list, { title: r.title, desc, due: r.due, who: who ? [who] : [] });
          for (const u of named?.uids ?? [])
            this.sql.exec('INSERT INTO tk_meet_names(card, uid, line) VALUES (?, ?, ?)', id, u, named!.line);
          return id;
        }),
      );
    });
    return true;
  }

  /** Takes the lines that name `uid` out of the cards recorded as naming them (copies carry the record). */
  eraseMeetingNames(uid: string) {
    const rows = this.sql
      .exec<{ id: number; descr: string; line: string }>(
        'SELECT c.id, c.descr, n.line FROM tk_meet_names n JOIN tk_cards c ON c.id = n.card WHERE n.uid = ?',
        uid,
      )
      .toArray();
    const touched: number[] = [];
    this.h.tx(() => {
      for (const c of rows) {
        const next = c.descr
          .split('\n')
          .filter((l) => l !== c.line)
          .join('\n');
        if (next === c.descr) continue;
        this.sql.exec('UPDATE tk_cards SET descr = ? WHERE id = ?', next, c.id);
        touched.push(c.id);
      }
      this.sql.exec('DELETE FROM tk_meet_names WHERE uid = ?', uid);
    });
    for (const id of touched) this.sendCard(id);
  }

  cardRoom(ws: WebSocket, board: number): boolean {
    if (roomFor(this, board)) return true;
    this.err(ws, 'tk_limit');
    return false;
  }

  hasLabel(board: number, label: number): boolean {
    return this.sql.exec('SELECT 1 FROM tk_labels WHERE id = ? AND board = ?', label, board).toArray().length > 0;
  }

  addLabel(board: number, name: string, color: string): number {
    return this.sql
      .exec<{ id: number }>(
        'INSERT INTO tk_labels(board, name, color) VALUES (?, ?, ?) RETURNING id',
        board,
        name,
        color,
      )
      .one().id;
  }

  touch(card: number) {
    this.sql.exec('UPDATE tk_cards SET active = ? WHERE id = ?', this.h.now(), card);
  }

  editCard(ws: WebSocket, uid: string, b: BoardRow, c: CardRow, m: Extract<Msg, { t: 'tk.card.edit' }>) {
    // people on a card are board members; labels and sprints belong to this board
    if (m.who && !m.who.every((u) => this.role(b.id, u) !== null)) return this.err(ws, 'tk_bad_target');
    if (m.lbs && !m.lbs.every((l) => this.hasLabel(b.id, l))) return this.err(ws, 'tk_bad_target');
    if (m.sprint && this.sprintRow(m.sprint)?.board !== b.id) return this.err(ws, 'tk_bad_target');
    const had = parse<string[]>(c.att, []);
    const added = m.att?.filter((a) => !had.includes(a)) ?? [];
    if (!added.every((a) => this.mayAttach(a, uid, b.id, null))) return this.err(ws, 'tk_bad_target');
    // a template takes up none of the board's places until it is a card
    if (m.tpl === false && c.tpl && c.arch === null && !this.cardRoom(ws, b.id)) return;
    const col = <T>(sql: string) =>
      this.sql
        .exec<{ x: SqlStorageValue }>(sql, c.id)
        .toArray()
        .map((r) => r.x as T);
    const people = col<string>('SELECT uid AS x FROM tk_card_members WHERE card = ?');
    const labels = col<number>('SELECT label AS x FROM tk_card_labels WHERE card = ?');
    this.act(b.id, uid, (o) => {
      o.cards.add(c.id);
      const set = (col: string, value: string | number | null) =>
        this.sql.exec(`UPDATE tk_cards SET ${col} = ? WHERE id = ?`, value, c.id);
      if (m.title !== undefined && m.title !== c.title) {
        set('title', m.title);
        this.log(b.id, c.id, uid, 'card.rename');
      }
      if (m.desc !== undefined && m.desc !== c.descr) {
        set('descr', m.desc);
        const old = this.mentions(c.descr);
        for (const u of this.mentions(m.desc)) if (!old.has(u)) this.notice(u, 'mention', c, uid);
        this.log(b.id, c.id, uid, 'card.desc');
      }
      if (m.start !== undefined) set('start', m.start);
      if (m.rem !== undefined && m.rem !== c.rem) {
        set('rem', m.rem);
        o.wake = true;
      }
      if (m.rep !== undefined) set('rep', m.rep);
      if (m.due !== undefined && m.due !== c.due) setDue(this, o, c.id, m.due, m.dueTime);
      else if (m.dueTime !== undefined && m.dueTime !== c.due_time) {
        set('due_time', m.dueTime);
        o.wake = true;
      }
      if (m.cover !== undefined) set('cover', m.cover ? JSON.stringify(m.cover) : '');
      if (m.att !== undefined) {
        const next = [...new Set(m.att)].slice(0, TK_ATT_MAX);
        set('att', JSON.stringify(next));
        for (const a of added) this.sql.exec('UPDATE tk_files SET card = ? WHERE id = ?', c.id, a);
        this.releaseAttachments(had.filter((a) => !next.includes(a)));
      }
      if (m.tpl !== undefined && m.tpl !== !!c.tpl) {
        set('tpl', m.tpl ? 1 : 0);
        if (c.arch === null) o.lists = true;
        o.wake = true;
      }
      if (m.pts !== undefined && m.pts !== c.pts) {
        set('pts', m.pts);
        this.log(b.id, c.id, uid, 'card.pts', { pts: m.pts });
      }
      if (m.sprint !== undefined && m.sprint !== c.sprint) {
        set('sprint', m.sprint);
        this.log(b.id, c.id, uid, 'card.sprint', { sprint: m.sprint });
      }
      if (m.who) {
        const who = [...new Set(m.who)];
        this.sql.exec('DELETE FROM tk_card_members WHERE card = ?', c.id);
        for (const u of who) this.sql.exec('INSERT INTO tk_card_members(card, uid) VALUES (?, ?)', c.id, u);
        const fresh = who.filter((u) => !people.includes(u));
        for (const u of fresh) this.notice(u, 'assign', c, uid);
        this.log(b.id, c.id, uid, 'card.who', { who });
        if (fresh.length) o.events.push({ on: 'who', card: c.id });
        if (c.due) o.wake = true;
      }
      if (m.lbs) {
        this.sql.exec('DELETE FROM tk_card_labels WHERE card = ?', c.id);
        for (const l of new Set(m.lbs)) {
          this.sql.exec('INSERT INTO tk_card_labels(card, label) VALUES (?, ?)', c.id, l);
          if (!labels.includes(l)) o.events.push({ on: 'label', card: c.id, label: l });
        }
      }
      this.touch(c.id);
      // last, so that a repeating card's next one has what this same change set
      if (m.done !== undefined) setDone(this, o, c.id, m.done);
    });
  }

  // labels and custom fields (definitions)

  /** @internal */
  defMsg(ws: WebSocket, uid: string, m: Extract<Msg, { t: `tk.label.${string}` | `tk.field.${string}` }>) {
    switch (m.t) {
      case 'tk.label.add': {
        const b = this.need(ws, uid, m.board);
        if (!b) return;
        if (this.count('SELECT COUNT(*) AS n FROM tk_labels WHERE board = ?', b.id) >= TK_MAX_LABELS)
          return this.err(ws, 'tk_limit');
        return this.sendLabel(this.addLabel(b.id, m.name, m.color));
      }
      case 'tk.label.edit':
      case 'tk.label.del': {
        const l = this.sql
          .exec<TkLabel>('SELECT id, board, name, color FROM tk_labels WHERE id = ?', m.id)
          .toArray()[0];
        if (!l) return this.err(ws, 'tk_not_found');
        const b = this.need(ws, uid, l.board);
        if (!b) return;
        if (m.t === 'tk.label.edit') {
          this.sql.exec(
            'UPDATE tk_labels SET name = ?, color = ? WHERE id = ?',
            m.name ?? l.name,
            m.color ?? l.color,
            l.id,
          );
          this.sendLabel(l.id);
          return this.tellMirrors(b.id);
        }
        const cards = this.sql
          .exec<{ card: number }>(
            'SELECT cl.card FROM tk_card_labels cl JOIN tk_cards c ON c.id = cl.card WHERE cl.label = ? AND c.board = ?',
            l.id,
            b.id,
          )
          .toArray()
          .map((r) => r.card);
        this.h.tx(() => {
          this.sql.exec('DELETE FROM tk_card_labels WHERE label = ?', l.id);
          this.sql.exec('DELETE FROM tk_labels WHERE id = ?', l.id);
        });
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'label', id: l.id, board: b.id });
        this.tellCards(cards);
        return;
      }
      case 'tk.field.add': {
        // field definitions are an admin's job
        const b = this.need(ws, uid, m.board, true);
        if (!b) return;
        if (this.count('SELECT COUNT(*) AS n FROM tk_fields WHERE board = ?', b.id) >= TK_MAX_FIELDS)
          return this.err(ws, 'tk_limit');
        const opts = m.type === 'drop' ? [...new Set(m.opts ?? [])].slice(0, TK_MAX_OPTIONS) : [];
        const pos = this.place('tk_fields', 'board', b.id, undefined);
        const id = this.sql
          .exec<{ id: number }>(
            'INSERT INTO tk_fields(board, name, type, opts, front, pos) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
            b.id,
            m.name,
            m.type,
            JSON.stringify(opts),
            m.front ? 1 : 0,
            pos,
          )
          .one().id;
        return this.sendField(id);
      }
      case 'tk.field.edit':
      case 'tk.field.del': {
        const f = this.sql
          .exec<{
            id: number;
            board: number;
            name: string;
            type: TkField['type'];
            opts: string;
            front: number;
            pos: string;
          }>('SELECT * FROM tk_fields WHERE id = ?', m.id)
          .toArray()[0];
        if (!f) return this.err(ws, 'tk_not_found');
        const b = this.need(ws, uid, f.board, true);
        if (!b) return;
        if (m.t === 'tk.field.edit') {
          const opts =
            f.type === 'drop' && m.opts ? [...new Set(m.opts)].slice(0, TK_MAX_OPTIONS) : parse<string[]>(f.opts, []);
          this.h.tx(() => {
            this.sql.exec(
              'UPDATE tk_fields SET name = ?, opts = ?, front = ? WHERE id = ?',
              m.name ?? f.name,
              JSON.stringify(opts),
              (m.front ?? !!f.front) ? 1 : 0,
              f.id,
            );
            // a value whose option was removed is cleared
            if (f.type === 'drop' && m.opts)
              for (const r of this.sql
                .exec<{ card: number; val: string }>('SELECT card, val FROM tk_values WHERE field = ?', f.id)
                .toArray())
                if (!opts.includes(parse<string>(r.val, '')))
                  this.sql.exec('DELETE FROM tk_values WHERE card = ? AND field = ?', r.card, f.id);
          });
          this.sendField(f.id);
          if (f.type === 'drop' && m.opts) this.resendCards(b.id);
          else this.tellMirrors(b.id);
          return;
        }
        this.h.tx(() => {
          this.sql.exec('DELETE FROM tk_values WHERE field = ?', f.id);
          this.sql.exec('DELETE FROM tk_fields WHERE id = ?', f.id);
        });
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'field', id: f.id, board: b.id });
        this.resendCards(b.id);
        return;
      }
    }
  }

  resendCards(board: number) {
    const ids = this.sql.exec<{ id: number }>('SELECT id FROM tk_cards WHERE board = ? AND arch IS NULL', board);
    this.tellCards([...ids].map((r) => r.id));
  }

  sendLabel(id: number) {
    const l = this.sql.exec<TkLabel>('SELECT id, board, name, color FROM tk_labels WHERE id = ?', id).toArray()[0];
    if (l) this.tell(l.board, { v: 1, t: 'tk.label', label: l });
  }

  sendField(id: number) {
    const f = this.sql
      .exec<{
        id: number;
        board: number;
        name: string;
        type: TkField['type'];
        opts: string;
        front: number;
        pos: string;
      }>('SELECT * FROM tk_fields WHERE id = ?', id)
      .toArray()[0];
    if (f) this.tell(f.board, { v: 1, t: 'tk.field', field: this.fieldRow(f) });
  }

  // checklists, items, comments

  detailMsg(ws: WebSocket, uid: string, m: Msg) {
    switch (m.t) {
      case 'tk.check.add': {
        const r = this.needCard(ws, uid, m.card);
        if (!r) return;
        if (this.count('SELECT COUNT(*) AS n FROM tk_checks WHERE card = ?', r.c.id) >= TK_MAX_CHECKS)
          return this.err(ws, 'tk_limit');
        const pos = this.place('tk_checks', 'card', r.c.id, undefined);
        this.h.tx(() => {
          this.sql.exec('INSERT INTO tk_checks(card, title, pos) VALUES (?, ?, ?)', r.c.id, m.title, pos);
          this.touch(r.c.id);
          this.log(r.b.id, r.c.id, uid, 'check.add');
        });
        return this.sendCard(r.c.id);
      }
      case 'tk.check.edit':
      case 'tk.check.del': {
        const k = this.sql
          .exec<{ id: number; card: number }>('SELECT id, card FROM tk_checks WHERE id = ?', m.id)
          .toArray()[0];
        const r = k && this.needCard(ws, uid, k.card);
        if (!k || !r) return k ? undefined : this.err(ws, 'tk_not_found');
        this.h.tx(() => {
          if (m.t === 'tk.check.edit') this.sql.exec('UPDATE tk_checks SET title = ? WHERE id = ?', m.title, k.id);
          else {
            this.sql.exec('DELETE FROM tk_items WHERE chk = ?', k.id);
            this.sql.exec('DELETE FROM tk_checks WHERE id = ?', k.id);
            this.log(r.b.id, r.c.id, uid, 'check.del');
          }
          this.touch(r.c.id);
        });
        return this.sendCard(r.c.id);
      }
      case 'tk.check.move': {
        const k = this.sql
          .exec<{ id: number; card: number }>('SELECT id, card FROM tk_checks WHERE id = ?', m.id)
          .toArray()[0];
        const r = k && this.needCard(ws, uid, k.card);
        if (!k || !r) return k ? undefined : this.err(ws, 'tk_not_found');
        const pos = this.place('tk_checks', 'card', k.card, m.after, k.id);
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_checks SET pos = ? WHERE id = ?', pos, k.id);
          if (pos.length > POS_REBALANCE) this.respread('tk_checks', 'card', k.card);
        });
        return this.sendCard(k.card);
      }
      case 'tk.item.add': {
        const k = this.sql
          .exec<{ id: number; card: number }>('SELECT id, card FROM tk_checks WHERE id = ?', m.check)
          .toArray()[0];
        const r = k && this.needCard(ws, uid, k.card);
        if (!k || !r) return k ? undefined : this.err(ws, 'tk_not_found');
        const room = TK_MAX_ITEMS - this.count('SELECT COUNT(*) AS n FROM tk_items WHERE chk = ?', k.id);
        if (room <= 0) return this.err(ws, 'tk_limit');
        const lines = [m.text, ...(m.more ?? [])];
        this.h.tx(() => {
          let after = m.after;
          let longest = 0;
          for (const line of lines.slice(0, room)) {
            const pos = this.place('tk_items', 'chk', k.id, after);
            const made = this.sql
              .exec<{ id: number }>(
                'INSERT INTO tk_items(chk, card, text, pos) VALUES (?, ?, ?, ?) RETURNING id',
                k.id,
                r.c.id,
                line,
                pos,
              )
              .one().id;
            // the next line goes right under this one
            if (after !== undefined) after = made;
            longest = Math.max(longest, pos.length);
          }
          if (longest > POS_REBALANCE) this.respread('tk_items', 'chk', k.id);
          this.touch(r.c.id);
        });
        this.spend(Math.min(lines.length, room) / 10);
        // what fitted is kept, and the person hears that the rest did not
        if (lines.length > room) this.err(ws, 'tk_limit');
        return this.sendCard(r.c.id);
      }
      case 'tk.item.edit':
      case 'tk.item.move':
      case 'tk.item.del': {
        const it = this.sql
          .exec<{ id: number; chk: number; card: number; who: string; due: string; done: number; text: string }>(
            'SELECT id, chk, card, who, due, done, text FROM tk_items WHERE id = ?',
            m.id,
          )
          .toArray()[0];
        const r = it && this.needCard(ws, uid, it.card);
        if (!it || !r) return it ? undefined : this.err(ws, 'tk_not_found');
        if (m.t === 'tk.item.edit') {
          if (m.who && this.role(r.b.id, m.who) === null) return this.err(ws, 'tk_bad_target');
          this.act(r.b.id, uid, (o) => {
            o.cards.add(r.c.id);
            if (m.text !== undefined) this.sql.exec('UPDATE tk_items SET text = ? WHERE id = ?', m.text, it.id);
            if (m.done !== undefined && m.done !== !!it.done) {
              this.sql.exec('UPDATE tk_items SET done = ? WHERE id = ?', m.done ? 1 : 0, it.id);
              this.log(r.b.id, r.c.id, uid, m.done ? 'item.done' : 'item.undone');
              // the last open item of the card was ticked
              if (m.done && !this.count('SELECT COUNT(*) AS n FROM tk_items WHERE card = ? AND done = 0', r.c.id))
                o.events.push({ on: 'checks', card: r.c.id });
            }
            if (m.who !== undefined) {
              this.sql.exec('UPDATE tk_items SET who = ? WHERE id = ?', m.who ?? '', it.id);
              if (m.who && m.who !== it.who) this.notice(m.who, 'assign', r.c, uid, { item: it.id });
            }
            if (m.due !== undefined) this.sql.exec('UPDATE tk_items SET due = ? WHERE id = ?', m.due ?? '', it.id);
            this.touch(r.c.id);
            o.wake = true;
          });
          return;
        }
        if (m.t === 'tk.item.del') {
          this.h.tx(() => {
            this.sql.exec('DELETE FROM tk_items WHERE id = ?', it.id);
            this.touch(r.c.id);
          });
          return this.sendCard(r.c.id);
        }
        // move: inside the checklist, or to another checklist of the same card
        const to = m.check ?? it.chk;
        const k = this.sql
          .exec<{ id: number; card: number }>('SELECT id, card FROM tk_checks WHERE id = ?', to)
          .toArray()[0];
        if (!k || k.card !== it.card) return this.err(ws, 'tk_bad_target');
        const pos = this.place('tk_items', 'chk', to, m.after, it.id);
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_items SET chk = ?, pos = ? WHERE id = ?', to, pos, it.id);
          if (pos.length > POS_REBALANCE) this.respread('tk_items', 'chk', to);
          this.touch(r.c.id);
        });
        return this.sendCard(r.c.id);
      }
      case 'tk.com.add': {
        const r = this.needCard(ws, uid, m.card);
        if (!r) return;
        if (this.count('SELECT COUNT(*) AS n FROM tk_comments WHERE card = ?', r.c.id) >= TK_MAX_COMMENTS)
          return this.err(ws, 'tk_limit');
        const attach = (m.att ?? []).slice(0, 1);
        if (!attach.every((a) => this.mayAttach(a, uid, r.b.id, null))) return this.err(ws, 'tk_bad_target');
        this.act(r.b.id, uid, (o) => void addComment(this, o, r.c.id, m.text, attach));
        return;
      }
      case 'tk.com.edit':
      case 'tk.com.del':
      case 'tk.com.react': {
        const cm = this.sql
          .exec<{ id: number; card: number; uid: string; att: string }>(
            'SELECT id, card, uid, att FROM tk_comments WHERE id = ?',
            m.id,
          )
          .toArray()[0];
        const r = cm && this.needCard(ws, uid, cm.card);
        if (!cm || !r) return cm ? undefined : this.err(ws, 'tk_not_found');
        if (m.t === 'tk.com.react') {
          const had =
            this.sql
              .exec('SELECT 1 FROM tk_reacts WHERE comment = ? AND uid = ? AND emoji = ?', cm.id, uid, m.emoji)
              .toArray().length > 0;
          if (had)
            this.sql.exec('DELETE FROM tk_reacts WHERE comment = ? AND uid = ? AND emoji = ?', cm.id, uid, m.emoji);
          else {
            // up to 20 different emoji on one comment, as on chat messages
            const kinds = this.count('SELECT COUNT(DISTINCT emoji) AS n FROM tk_reacts WHERE comment = ?', cm.id);
            if (
              kinds >= 20 &&
              !this.sql.exec('SELECT 1 FROM tk_reacts WHERE comment = ? AND emoji = ?', cm.id, m.emoji).toArray().length
            )
              return this.err(ws, 'tk_limit');
            this.sql.exec('INSERT INTO tk_reacts(comment, uid, emoji) VALUES (?, ?, ?)', cm.id, uid, m.emoji);
          }
          return this.tellDetail(r.c.id);
        }
        // edit is the author's; delete is the author's or a board admin's
        if (m.t === 'tk.com.edit') {
          if (cm.uid !== uid) return this.err(ws, 'tk_not_allowed');
          this.sql.exec('UPDATE tk_comments SET text = ?, edited = 1 WHERE id = ?', m.text, cm.id);
          return this.tellDetail(r.c.id);
        }
        if (cm.uid !== uid && this.role(r.b.id, uid) !== 'admin') return this.err(ws, 'tk_not_allowed');
        this.h.tx(() => {
          this.releaseAttachments(parse<string[]>(cm.att, []));
          this.sql.exec('DELETE FROM tk_reacts WHERE comment = ?', cm.id);
          this.sql.exec('DELETE FROM tk_comments WHERE id = ?', cm.id);
          this.log(r.b.id, r.c.id, uid, 'comment.del');
        });
        return this.sendCard(r.c.id);
      }
      default:
        return this.err(ws, 'bad_message');
    }
  }

  // archive and search

  archived(ws: WebSocket, uid: string, board: number) {
    const b = this.board(board);
    if (!b || !this.sees(b, uid)) return this.err(ws, 'tk_not_found');
    const lists = this.sql
      .exec<ListRow>('SELECT * FROM tk_lists WHERE board = ? AND arch IS NOT NULL ORDER BY arch DESC', board)
      .toArray()
      .map((r) => this.listRow(r));
    const ids = this.sql
      .exec<{ id: number }>(
        'SELECT id FROM tk_cards WHERE board = ? AND arch IS NOT NULL AND mirror IS NULL ORDER BY arch DESC LIMIT 500',
        board,
      )
      .toArray()
      .map((r) => r.id);
    this.h.send(ws, { v: 1, t: 'tk.archived', board, lists, cards: this.faces(ids) });
  }

  /**
   * Search over every board the person can see (not only the open ones): optional text, filters and an order. Inside
   * one list a card matches any value, across lists all of them; `not` negates a list. Archived cards and templates
   * are left out unless `is` asks for them.
   */
  search(ws: WebSocket, uid: string, m: Extract<Msg, { t: 'tk.search' }>) {
    const args: (string | number)[] = [];
    const where: string[] = ['c.mirror IS NULL'];
    const marks = (xs: readonly unknown[]) => xs.map(() => '?').join(',');
    // one parameter for a whole list: a query may have a hundred of them, and all the filters together have more
    const among = (col: string, xs: readonly unknown[]) => {
      args.push(JSON.stringify(xs));
      return `${col} IN (SELECT value FROM json_each(?))`;
    };
    const today = new Date(this.h.now() + BANGKOK).toISOString().slice(0, 10);
    // the boards I can see, decided in one query: members, or a house board
    if (!this.h.isMember(uid)) return this.h.send(ws, { v: 1, t: 'tk.found', q: m.q ?? '', hits: [] });
    where.push(
      "c.board IN (SELECT id FROM tk_boards WHERE closed IS NULL AND (vis = 'house' OR id IN (SELECT board FROM tk_members WHERE uid = ?)))",
    );
    args.push(uid);
    const named = (col: string, xs: readonly string[]) =>
      xs
        .map((x) => {
          const { where, arg } = contains(col, x);
          args.push(arg);
          return where;
        })
        .join(' OR ');
    if (m.q) {
      where.push(
        `(${named('c.title', [m.q])} OR ${named('c.descr', [m.q])} OR EXISTS (SELECT 1 FROM tk_card_labels cl JOIN tk_labels l ON l.id = cl.label WHERE cl.card = c.id AND ${named('l.name', [m.q])}))`,
      );
    }
    // it goes through every card of the house, and with words through everything written on them too
    const { cards, bytes } = this.sql
      .exec<{ cards: number; bytes: number }>(
        `SELECT COUNT(*) AS cards, ${m.q ? 'COALESCE(SUM(octet_length(descr)), 0)' : '0'} AS bytes FROM tk_cards`,
      )
      .one();
    this.spend(cards / 80 + bytes / 50_000);
    type Keys = NonNullable<Extract<Msg, { t: 'tk.search' }>['f']>['not'];
    const keyed = (k: NonNullable<Keys>, not: boolean) => {
      const wrap = (pred: string) => where.push(not ? `NOT (${pred})` : pred);
      if (k.who?.length)
        wrap(`EXISTS (SELECT 1 FROM tk_card_members x WHERE x.card = c.id AND ${among('x.uid', k.who)})`);
      if (k.label?.length)
        wrap(`EXISTS (SELECT 1 FROM tk_card_labels x WHERE x.card = c.id AND ${among('x.label', k.label)})`);
      if (k.board?.length) wrap(among('c.board', k.board));
      if (k.list?.length) wrap(among('c.list', k.list));
      if (k.listName?.length) wrap(`c.list IN (SELECT id FROM tk_lists WHERE ${named('name', k.listName)})`);
      if (k.labelName?.length)
        wrap(
          `EXISTS (SELECT 1 FROM tk_card_labels x JOIN tk_labels l ON l.id = x.label WHERE x.card = c.id AND (${named('l.name', k.labelName)}))`,
        );
      // each `has` and `is` value is its own condition: a card must have all of them (or, negated, none of them)
      for (const h of k.has ?? [])
        wrap(
          {
            due: "c.due != ''",
            desc: "c.descr != ''",
            att: "c.att NOT IN ('', '[]')",
            check: 'EXISTS (SELECT 1 FROM tk_items x WHERE x.card = c.id)',
            who: 'EXISTS (SELECT 1 FROM tk_card_members x WHERE x.card = c.id)',
            label: 'EXISTS (SELECT 1 FROM tk_card_labels x WHERE x.card = c.id)',
            comment: 'EXISTS (SELECT 1 FROM tk_comments x WHERE x.card = c.id)',
            cover: "c.cover NOT IN ('', 'null')",
          }[h],
        );
      for (const i of k.is ?? []) {
        if (i === 'overdue') {
          wrap("c.due != '' AND c.done = 0 AND c.due < ?");
          args.push(today);
        } else
          wrap(
            { done: 'c.done = 1', open: 'c.done = 0', archived: 'c.arch IS NOT NULL', tpl: 'c.tpl = 1', overdue: '' }[
              i
            ],
          );
      }
    };
    const f = m.f ?? {};
    keyed(f, false);
    if (f.not) keyed(f.not, true);
    if (f.from) {
      where.push("c.due != '' AND c.due >= ?");
      args.push(f.from);
    }
    if (f.to) {
      where.push("c.due != '' AND c.due <= ?");
      args.push(f.to);
    }
    const wanted = new Set(f.is ?? []);
    if (!wanted.has('archived') && !f.not?.is?.includes('archived')) where.push('c.arch IS NULL');
    if (!wanted.has('tpl') && !f.not?.is?.includes('tpl')) where.push('c.tpl = 0');
    const dir =
      (m.dir ?? (m.sort === undefined || m.sort === 'active' || m.sort === 'created' ? -1 : 1)) === 1 ? 'ASC' : 'DESC';
    const order = {
      active: `c.active ${dir}`,
      created: `c.created ${dir}`,
      title: `c.title ${dir}`,
      due: `(c.due = '') ASC, c.due ${dir}`,
    }[m.sort ?? 'active'];
    const ids = this.sql
      .exec<{ id: number }>(
        `SELECT c.id FROM tk_cards c WHERE ${where.join(' AND ')} ORDER BY ${order}, c.id DESC LIMIT ?`,
        ...args,
        m.limit ?? 50,
      )
      .toArray()
      .map((r) => r.id);
    const rank = new Map(ids.map((id, i) => [id, i]));
    const hits = this.faces(ids).sort((x, y) => rank.get(x.id)! - rank.get(y.id)!);
    // what the page needs to name them: most of these boards are not open there
    const inLists = [...new Set(hits.map((h) => h.list))];
    const lists = this.sql
      .exec<ListRow>(`SELECT * FROM tk_lists WHERE id IN (${marks(inLists)})`, ...inLists)
      .toArray()
      .map((r) => this.listRow(r));
    const labels = this.sql
      .exec<TkLabel>(
        `SELECT id, board, name, color FROM tk_labels WHERE id IN (SELECT label FROM tk_card_labels WHERE card IN (${marks(ids)}))`,
        ...ids,
      )
      .toArray();
    this.h.send(ws, { v: 1, t: 'tk.found', q: m.q ?? '', hits, lists, labels });
  }
}

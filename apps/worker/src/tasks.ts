import {
  type MeetLink,
  type MeetTarget,
  type SpaceClientMsg,
  type SpaceServerMsg,
  TK_ATT_MAX,
  TK_DETAIL_COMMENTS,
  TK_HOUSE_QUOTA,
  TK_MAX_BOARDS,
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
  type TkList,
  type TkLogEntry,
  type TkMember,
  type TkNotice,
  type TkNoticeKind,
  type TkRole,
} from '@tangwong/protocol';
import { BANGKOK } from './bangkok';

/*
 * Task boards (ADR 0038). Boards, lists, cards, checklists, comments, custom fields and an activity log in SpaceDO's
 * SQLite, with the handlers here and only a thin host interface into SpaceDO. Broadcast goes by board membership
 * (a socket that opened a board AND may see it), never by proximity.
 *
 * Two decisions are isolated on purpose, so the user can change them with a small follow-up:
 *  - `mayCreateBoard`: who may start a board (today: every house member).
 *  - `leave` and `erase`: leaving or removal keeps what a person wrote (with their name); forgetting erases it.
 */

export type TaskMsg = Extract<SpaceClientMsg, { t: `tk.${string}` }>;
type Msg = TaskMsg;
type Sql = SqlStorage;
type Row<T> = { [K in keyof T]: T[K] };

// ── fractional index (base 62, sorts as plain text, so SQLite's BINARY order is the order) ──────────────────────────

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** A key longer than this is spread out again (one list, one transaction). */
export const POS_REBALANCE = 48;

/** A key strictly between `a` ('' = before everything) and `b` (null = after everything). Keys never end in '0'. */
export function between(a: string, b: string | null): string {
  if (b !== null && a >= b) throw new Error('between: a must sort before b');
  if (b) {
    let n = 0;
    while ((a[n] ?? '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + between(a.slice(n), b.slice(n));
  }
  const da = a ? DIGITS.indexOf(a[0]!) : 0;
  const db = b ? DIGITS.indexOf(b[0]!) : DIGITS.length;
  if (db - da > 1) return DIGITS[Math.round(0.5 * (da + db))]!;
  if (b && b.length > 1) return b.slice(0, 1);
  return DIGITS[da]! + between(a.slice(1), null);
}

/** `n` evenly spread keys of one width (used to spread a crowded list again). */
export function spread(n: number): string[] {
  const width = 3;
  const space = 62 ** width;
  const step = Math.max(2, Math.floor(space / (n + 1)));
  return Array.from({ length: n }, (_, i) => {
    let value = (i + 1) * step;
    if (value % 62 === 0) value += 1;
    let s = '';
    for (let w = 0; w < width; w++) {
      s = DIGITS[value % 62]! + s;
      value = Math.floor(value / 62);
    }
    return s;
  });
}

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
const DUE_AHEAD_MS = DAY_MS;
const LOG_PER_CARD = 100;
/** Up to this many cards changed at once are pushed one by one; more become one push that says how many. */
const PUSH_EACH = 3;
const LOG_PER_BOARD = 1000;
const NOTICE_KEEP = 200;
const SENT_KEEP_MS = 60 * DAY_MS;
const MENTION = /<@([A-Za-z0-9_]{1,64})>/g;
const VAR_CHUNK = 80;

type BoardRow = {
  id: number;
  name: string;
  color: string;
  vis: 'members' | 'house';
  tpl: number;
  by: string;
};
type CardRow = {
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
};

/** "2026-12-31" (+ "HH:MM") in Bangkok time as a timestamp; a card with only a day is due at the end of it. */
export function dueAt(day: string, time = ''): number | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return null;
  const ms = Date.parse(`${day}T${time || '23:59'}:00Z`);
  return Number.isFinite(ms) ? ms - BANGKOK : null;
}

/** Which parts of a card a copy takes (`tk.card.copy` with). */
type CopyWith = NonNullable<Extract<Msg, { t: 'tk.card.copy' }>['with']>;

/** A new attachment id (the same shape the upload route makes). */
const fileId = () => {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return `t${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
};

const parse = <T>(s: string, fallback: T): T => {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

export class TaskBoards {
  constructor(private readonly h: TaskHost) {}

  private get sql() {
    return this.h.sql;
  }

  // ── the two decisions kept in one place each ──────────────────────────────────────────────────────────────────

  /** Who may start a board. ADR 0038: every house member (no extra permission); change here if that changes. */
  private mayCreateBoard(uid: string): boolean {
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
    const cards = this.sql
      .exec<{ card: number }>(
        `SELECT card FROM tk_card_members WHERE uid = ? UNION SELECT card FROM tk_items WHERE who = ?
         UNION SELECT card FROM tk_watch WHERE uid = ?`,
        uid,
        uid,
        uid,
      )
      .toArray()
      .map((r) => r.card);
    const touched = new Set<number>(boards);
    this.h.tx(() => {
      for (const board of boards) this.dropMember(board, uid);
      this.sql.exec('DELETE FROM tk_card_members WHERE uid = ?', uid);
      this.sql.exec("UPDATE tk_items SET who = '' WHERE who = ?", uid);
      this.sql.exec('DELETE FROM tk_watch WHERE uid = ?', uid);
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
    // the screens still showing what is gone
    for (const board of touched) {
      if (!this.board(board)) continue;
      this.tell(board, { v: 1, t: 'tk.members', board, members: this.members(board) });
      const ids = cards.filter(
        (id) => this.sql.exec('SELECT 1 FROM tk_cards WHERE id = ? AND board = ?', id, board).toArray().length,
      );
      for (const card of this.faces(ids)) this.tell(board, { v: 1, t: 'tk.card', card });
      for (const id of ids) this.tellDetail(id);
    }
    // boards that went with their last member may have held the last of what this person wrote
    this.pruneFormer();
    this.refreshLists();
    this.h.wake();
  }

  /** Drop the kept names of people who are members again or have nothing left that they wrote. */
  private pruneFormer() {
    for (const r of this.sql.exec<{ uid: string }>('SELECT uid FROM tk_former').toArray()) {
      const left =
        !this.h.isMember(r.uid) &&
        this.sql
          .exec(
            `SELECT 1 FROM tk_comments WHERE uid = ?1 UNION ALL SELECT 1 FROM tk_reacts WHERE uid = ?1
             UNION ALL SELECT 1 FROM tk_cards WHERE by = ?1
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
        'SELECT card FROM tk_comments WHERE uid = ? UNION SELECT card FROM tk_log WHERE uid = ? AND card IS NOT NULL',
        uid,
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
      this.sql.exec("UPDATE tk_boards SET by = '' WHERE by = ?", uid);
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
      for (const card of this.faces(ids)) this.tell(board, { v: 1, t: 'tk.card', card });
      for (const id of ids) this.tellDetail(id);
    }
    this.refreshLists();
  }

  // ── attachments (ADR 0041): rows here say who may see a file, FileDO holds its bytes ─────────────────────────

  /** Rename an attachment: members of its board, on a card that has it (an unused upload has no card to rename on). */
  private renameFile(ws: WebSocket, uid: string, m: Extract<Msg, { t: 'tk.file.rename' }>) {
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
  private releaseAttachments(ids: string[]) {
    let gone = false;
    for (const id of ids)
      for (const r of this.sql.exec<{ id: string }>('DELETE FROM tk_files WHERE id = ? RETURNING id', id).toArray()) {
        this.sql.exec('DELETE FROM tk_filecopy WHERE id = ?', r.id);
        this.sql.exec('INSERT OR IGNORE INTO tk_filegone(id) VALUES (?)', r.id);
        gone = true;
      }
    if (gone) this.h.filesGone();
  }

  private fileIds(where: string, ...p: (string | number)[]): string[] {
    return this.sql
      .exec<{ id: string }>(`SELECT id FROM tk_files WHERE ${where}`, ...p)
      .toArray()
      .map((r) => r.id);
  }

  /** May this upload be named by card `card`: it is there, on this board, and either new and theirs or already its. */
  private mayAttach(id: string, uid: string, board: number, card: number | null): boolean {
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

  private board(id: number): BoardRow | undefined {
    return this.sql.exec<BoardRow>('SELECT id, name, color, vis, tpl, by FROM tk_boards WHERE id = ?', id).toArray()[0];
  }

  private role(board: number, uid: string): TkRole | null {
    const r = this.sql
      .exec<{ role: TkRole }>('SELECT role FROM tk_members WHERE board = ? AND uid = ?', board, uid)
      .toArray()[0];
    return r?.role ?? null;
  }

  /** May this person see the board: a member of it, or it is a house board and they are in the house. */
  private sees(b: BoardRow, uid: string): boolean {
    if (!this.h.isMember(uid)) return false;
    return b.vis === 'house' || this.role(b.id, uid) !== null;
  }

  private members(board: number): TkMember[] {
    return this.sql
      .exec<TkMember>('SELECT uid, role FROM tk_members WHERE board = ? ORDER BY at, uid', board)
      .toArray();
  }

  private summary(b: BoardRow, uid: string): TkBoardSummary {
    const counts = this.sql
      .exec<{ m: number; c: number }>(
        `SELECT (SELECT COUNT(*) FROM tk_members WHERE board = ?1) AS m,
                (SELECT COUNT(*) FROM tk_cards WHERE board = ?1 AND arch IS NULL AND tpl = 0) AS c`,
        b.id,
      )
      .one();
    const mine = this.sql
      .exec<{ role: TkRole; watch: number }>(
        'SELECT role, watch FROM tk_members WHERE board = ? AND uid = ?',
        b.id,
        uid,
      )
      .toArray()[0];
    return {
      id: b.id,
      name: b.name,
      color: b.color,
      vis: b.vis,
      tpl: !!b.tpl,
      role: mine?.role ?? null,
      members: counts.m,
      cards: counts.c,
      watch: !!mine?.watch,
    };
  }

  /** One synchronous snapshot. A removed or banned member gets an empty list even with a stale board role. */
  private boardLists(uids: string[]) {
    type Membership = { uid: string; board: number | null; role: TkRole | null; watch: number | null };
    const roles = new Map<string, Map<number, Membership>>();
    for (let i = 0; i < uids.length; i += VAR_CHUNK) {
      const ids = uids.slice(i, i + VAR_CHUNK);
      // The same live house membership check as the task host's isMember. Keep non-joined house viewers in the result.
      for (const row of this.sql.exec<Membership>(
        `SELECT m.uid, t.board, t.role, t.watch FROM members m LEFT JOIN tk_members t ON t.uid = m.uid
         WHERE m.banned = 0 AND m.uid IN (${ids.map(() => '?').join(',')})`,
        ...ids,
      )) {
        let mine = roles.get(row.uid);
        if (!mine) {
          mine = new Map();
          roles.set(row.uid, mine);
        }
        if (row.board !== null) mine.set(row.board, row);
      }
    }

    // Count each board only once. Never include a member id, another viewer's watch flag or a board creator in a view.
    type Common = Omit<BoardRow, 'by'> & { members: number; cards: number };
    const lists = new Map<string, TkBoardSummary[]>();
    if (!roles.size) return lists;
    const boards = this.sql
      .exec<Common>(
        `SELECT id, name, color, vis, tpl,
              (SELECT COUNT(*) FROM tk_members WHERE board = b.id) AS members,
              (SELECT COUNT(*) FROM tk_cards WHERE board = b.id AND arch IS NULL AND tpl = 0) AS cards
       FROM tk_boards b ORDER BY id`,
      )
      .toArray();
    for (const [uid, mine] of roles) {
      const visible: TkBoardSummary[] = [];
      for (const board of boards) {
        const detail = mine.get(board.id);
        if (board.vis === 'house' || detail?.role)
          visible.push({ ...board, tpl: !!board.tpl, role: detail?.role ?? null, watch: !!detail?.watch });
      }
      lists.set(uid, visible);
    }
    return lists;
  }

  private listsFor(uid: string): TkBoardSummary[] {
    return this.boardLists([uid]).get(uid) ?? [];
  }

  private listRow(r: { id: number; board: number; name: string; pos: string; arch: number | null }): TkList {
    return { id: r.id, board: r.board, name: r.name, pos: r.pos, ...(r.arch ? { arch: r.arch } : {}) };
  }

  /** Card faces for some cards (the whole board's join rows are never read for one card). */
  private faces(ids: number[]): TkCard[] {
    const out: TkCard[] = [];
    for (let i = 0; i < ids.length; i += VAR_CHUNK) {
      const part = ids.slice(i, i + VAR_CHUNK);
      const q = part.map(() => '?').join(',');
      const rows = this.sql.exec<CardRow>(`SELECT * FROM tk_cards WHERE id IN (${q})`, ...part).toArray();
      const who = new Map<number, string[]>();
      for (const r of this.sql
        .exec<{ card: number; uid: string }>(`SELECT card, uid FROM tk_card_members WHERE card IN (${q})`, ...part)
        .toArray())
        (who.get(r.card) ?? who.set(r.card, []).get(r.card)!).push(r.uid);
      const lbs = new Map<number, number[]>();
      for (const r of this.sql
        .exec<{ card: number; label: number }>(`SELECT card, label FROM tk_card_labels WHERE card IN (${q})`, ...part)
        .toArray())
        (lbs.get(r.card) ?? lbs.set(r.card, []).get(r.card)!).push(r.label);
      const ck = new Map<number, [number, number]>();
      for (const r of this.sql
        .exec<{ card: number; d: number; n: number }>(
          `SELECT card, SUM(done) AS d, COUNT(*) AS n FROM tk_items WHERE card IN (${q}) GROUP BY card`,
          ...part,
        )
        .toArray())
        ck.set(r.card, [r.d, r.n]);
      const next = new Map<number, { t: string; due: string }>();
      for (const r of this.sql
        .exec<{ card: number; text: string; due: string }>(
          `SELECT i.card, i.text, i.due FROM tk_items i JOIN tk_checks k ON k.id = i.chk
           WHERE i.card IN (${q}) AND i.done = 0 ORDER BY i.card, k.pos, i.pos`,
          ...part,
        )
        .toArray())
        if (!next.has(r.card)) next.set(r.card, { t: r.text, due: r.due });
      const com = new Map<number, number>();
      for (const r of this.sql
        .exec<{ card: number; n: number }>(
          `SELECT card, COUNT(*) AS n FROM tk_comments WHERE card IN (${q}) GROUP BY card`,
          ...part,
        )
        .toArray())
        com.set(r.card, r.n);
      const vals = new Map<number, Record<string, TkFieldValue>>();
      for (const r of this.sql
        .exec<{ card: number; field: number; val: string }>(
          `SELECT card, field, val FROM tk_values WHERE card IN (${q})`,
          ...part,
        )
        .toArray()) {
        const v = parse<TkFieldValue | null>(r.val, null);
        if (v !== null) (vals.get(r.card) ?? vals.set(r.card, {}).get(r.card)!)[String(r.field)] = v;
      }
      for (const r of rows)
        out.push({
          id: r.id,
          board: r.board,
          list: r.list,
          title: r.title,
          pos: r.pos,
          who: who.get(r.id) ?? [],
          lbs: lbs.get(r.id) ?? [],
          start: r.start,
          due: r.due,
          ...(r.due_time ? { dueTime: r.due_time } : {}),
          ...(r.rem ? { rem: r.rem } : {}),
          ...(r.rep ? { rep: r.rep } : {}),
          done: !!r.done,
          hasDesc: r.descr !== '',
          ck: ck.get(r.id) ?? [0, 0],
          com: com.get(r.id) ?? 0,
          ...(next.has(r.id) ? { next: next.get(r.id)! } : {}),
          att: parse<string[]>(r.att, []),
          cover: r.cover ? parse(r.cover, null) : null,
          tpl: !!r.tpl,
          ...(r.arch ? { arch: r.arch } : {}),
          ...(r.by ? { by: r.by } : {}),
          created: r.created,
          active: r.active,
          vals: vals.get(r.id) ?? {},
        });
    }
    const order = new Map(ids.map((id, i) => [id, i]));
    return out.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  }

  private face(id: number): TkCard | undefined {
    return this.faces([id])[0];
  }

  private cardRow(id: number): CardRow | undefined {
    return this.sql.exec<CardRow>('SELECT * FROM tk_cards WHERE id = ?', id).toArray()[0];
  }

  private fieldRow(r: {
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

  private snapshot(b: BoardRow, uid: string): SpaceServerMsg {
    const ids = this.sql
      .exec<{ id: number }>('SELECT id FROM tk_cards WHERE board = ? AND arch IS NULL ORDER BY list, pos', b.id)
      .toArray()
      .map((r) => r.id);
    const cards = this.faces(ids);
    return {
      v: 1,
      t: 'tk.board',
      board: this.summary(b, uid),
      members: this.members(b.id),
      lists: this.sql
        .exec<{ id: number; board: number; name: string; pos: string; arch: number | null }>(
          'SELECT * FROM tk_lists WHERE board = ? AND arch IS NULL ORDER BY pos',
          b.id,
        )
        .toArray()
        .map((r) => this.listRow(r)),
      cards: cards.filter((c) => !c.tpl),
      templates: cards.filter((c) => c.tpl),
      labels: this.sql
        .exec<TkLabel>('SELECT id, board, name, color FROM tk_labels WHERE board = ? ORDER BY id', b.id)
        .toArray(),
      fields: this.sql
        .exec<{
          id: number;
          board: number;
          name: string;
          type: TkField['type'];
          opts: string;
          front: number;
          pos: string;
        }>('SELECT * FROM tk_fields WHERE board = ? ORDER BY pos', b.id)
        .toArray()
        .map((r) => this.fieldRow(r)),
      watching: this.sql
        .exec<{ card: number }>(
          'SELECT w.card FROM tk_watch w JOIN tk_cards c ON c.id = w.card WHERE w.uid = ? AND c.board = ?',
          uid,
          b.id,
        )
        .toArray()
        .map((r) => r.card),
    };
  }

  private detail(card: CardRow, uid: string): SpaceServerMsg {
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
    return {
      v: 1,
      t: 'tk.detail',
      card: card.id,
      desc: card.descr,
      checks,
      items,
      comments,
      comTotal: total,
      log,
      files: this.sql
        .exec<Row<TkFile>>('SELECT id, uid, name, type, size, at FROM tk_files WHERE card = ? ORDER BY at, id', card.id)
        .toArray(),
      ...this.former([...comments.flatMap((c) => [c.uid, ...Object.values(c.rx).flat()]), ...log.map((l) => l.uid)]),
      watching: this.sql.exec('SELECT 1 FROM tk_watch WHERE card = ? AND uid = ?', card.id, uid).toArray().length > 0,
    };
  }

  /** The names of people who have left, for the ones among these ids (`former` is left out when there are none). */
  private former(uids: string[]): { former?: Record<string, string> } {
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
  private tell(board: number, msg: SpaceServerMsg) {
    const b = this.board(board);
    if (!b) return;
    const text = new Map<string, boolean>();
    for (const p of this.h.peers()) {
      if (!p.tkb.includes(board)) continue;
      let ok = text.get(p.uid);
      if (ok === undefined) {
        ok = this.sees(b, p.uid);
        text.set(p.uid, ok);
      }
      if (ok) this.h.send(p.ws, msg);
    }
  }

  /** The open card's detail again, for every screen that shows it. */
  private tellDetail(card: number) {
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
  private refreshLists() {
    const peers = this.h.peers();
    const lists = this.boardLists([...new Set(peers.map((p) => p.uid))]);
    for (const p of peers) this.h.send(p.ws, { v: 1, t: 'tk.boards', boards: lists.get(p.uid) ?? [] });
  }

  /** Tell the person who made a board which one it is (the list goes to everyone, this to them alone). */
  private created(ws: WebSocket, board: number, ref: string | undefined, listsCreated = false) {
    this.h.send(ws, {
      v: 1,
      t: 'tk.board.created',
      board,
      ...(listsCreated ? { listsCreated: true } : {}),
      ...(ref === undefined ? {} : { ref }),
    });
  }

  /** My open checklist items on the boards I am a member of (not archived cards, not templates), soonest due first. */
  private myItems(ws: WebSocket, uid: string) {
    const items = this.sql
      .exec<{ board: number; card: number; check: number; item: number; text: string; due: string }>(
        `SELECT c.board AS board, i.card AS card, i.chk AS "check", i.id AS item, i.text AS text, i.due AS due
         FROM tk_items i JOIN tk_cards c ON c.id = i.card JOIN tk_members m ON m.board = c.board AND m.uid = ?1
         WHERE i.who = ?1 AND i.done = 0 AND c.arch IS NULL AND c.tpl = 0
         ORDER BY i.due = '', i.due, i.id LIMIT ?2`,
        uid,
        TK_MYITEMS_MAX,
      )
      .toArray();
    this.h.send(ws, { v: 1, t: 'tk.myitems', items: items.map((r) => ({ ...r, done: false })) });
  }

  private err(ws: WebSocket, code: string) {
    this.h.send(ws, { v: 1, t: 'error', code });
  }

  // ── history and notices ──────────────────────────────────────────────────────────────────────────────────────

  private log(board: number, card: number | null, uid: string, kind: string, data: Record<string, unknown> = {}) {
    this.logCards(board, [card], uid, kind, data);
  }

  /** The same change to several cards: one line in each card's history, and the board's own history is cut once. */
  private logCards(
    board: number,
    cards: (number | null)[],
    uid: string,
    kind: string,
    data: Record<string, unknown> = {},
  ) {
    const now = this.h.now();
    const text = JSON.stringify(data);
    for (const card of cards) {
      this.sql.exec(
        'INSERT INTO tk_log(board, card, uid, kind, data, at) VALUES (?, ?, ?, ?, ?, ?)',
        board,
        card,
        uid,
        kind,
        text,
        now,
      );
      if (card !== null)
        this.sql.exec(
          'DELETE FROM tk_log WHERE card = ? AND id NOT IN (SELECT id FROM tk_log WHERE card = ? ORDER BY id DESC LIMIT ?)',
          card,
          card,
          LOG_PER_CARD,
        );
    }
    this.sql.exec(
      'DELETE FROM tk_log WHERE board = ? AND id NOT IN (SELECT id FROM tk_log WHERE board = ? ORDER BY id DESC LIMIT ?)',
      board,
      board,
      LOG_PER_BOARD,
    );
  }

  private prefs(uid: string): Set<TkNoticeKind> {
    const raw = this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', `tkn:${uid}`).toArray()[0]?.v;
    return new Set(parse<TkNoticeKind[]>(raw ?? '[]', []));
  }

  private setPref(uid: string, kind: TkNoticeKind, on: boolean) {
    const off = this.prefs(uid);
    if (on) off.delete(kind);
    else off.add(kind);
    if (off.size)
      this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', `tkn:${uid}`, JSON.stringify([...off]));
    else this.sql.exec('DELETE FROM kv WHERE k = ?', `tkn:${uid}`);
  }

  /** One notice to one person: not for their own doing, only if they may see the board and have not switched it off. */
  private notice(
    uid: string,
    kind: TkNoticeKind,
    card: Pick<CardRow, 'board' | 'id' | 'title'>,
    actor: string,
    item = 0,
    key?: string,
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
        'INSERT INTO tk_notice(uid, kind, board, card, item, actor, at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
        uid,
        kind,
        card.board,
        card.id,
        item,
        actor,
        now,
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
    };
    this.pendingNotices.push({ uid, fresh, title: card.title, kind, actor });
  }

  private pendingNotices: { uid: string; fresh: TkNotice; title: string; kind: TkNoticeKind; actor: string }[] = [];

  /** Send what `notice` collected (after the transaction), as screen updates and as pushes. */
  private flushNotices() {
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
    // a whole column moved at once is one push to a person, not one for each card (the bell still lists them all)
    const pushes = new Map<string, typeof list>();
    for (const n of list) {
      const key = `${n.uid} ${n.kind}`;
      (pushes.get(key) ?? pushes.set(key, []).get(key)!).push(n);
    }
    for (const same of pushes.values()) {
      const few = same.length <= PUSH_EACH ? same : same.slice(0, 1);
      for (const n of few) {
        const rest = same.length > PUSH_EACH ? ` และอีก ${same.length - 1} การ์ด` : '';
        this.h.push([n.uid], n.actor, `tk:${n.fresh.card}`, `${words[n.kind]}: ${n.title.slice(0, 60)}${rest}`);
      }
    }
  }

  private noticesOf(uid: string): Extract<SpaceServerMsg, { t: 'tk.notices' }> {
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
      }>(
        'SELECT id, kind, board, card, item, actor, at, read FROM tk_notice WHERE uid = ? ORDER BY id DESC LIMIT 100',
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
      }));
    return { v: 1, t: 'tk.notices', items, unread: items.filter((i) => !i.read).length, off: [...this.prefs(uid)] };
  }

  /** People who watch a card (or its whole board). */
  private watchers(card: Pick<CardRow, 'board' | 'id'>): string[] {
    return this.sql
      .exec<{ uid: string }>(
        `SELECT uid FROM tk_watch WHERE card = ? UNION SELECT uid FROM tk_members WHERE board = ? AND watch = 1`,
        card.id,
        card.board,
      )
      .toArray()
      .map((r) => r.uid);
  }

  private tellWatchers(card: CardRow, actor: string, skip: Iterable<string> = []) {
    const skipped = new Set(skip);
    for (const uid of this.watchers(card)) if (!skipped.has(uid)) this.notice(uid, 'update', card, actor);
  }

  private mentions(text: string): Set<string> {
    const out = new Set<string>();
    for (const m of text.matchAll(MENTION)) out.add(m[1]!);
    return out;
  }

  // ── due dates ────────────────────────────────────────────────────────────────────────────────────────────────

  /** Tell people about what is due within a day or late, once per card or item and due value. */
  scanDue() {
    this.pruneFormer();
    this.h.tx(() => {
      this.checkDeadlines(true);
      this.sql.exec('DELETE FROM tk_sent WHERE at < ?', this.h.now() - SENT_KEEP_MS);
    });
    this.flushNotices();
  }

  /** Ordinary edits reschedule the alarm without sending any notices. */
  refreshWake() {
    this.checkDeadlines(false);
  }

  /** Stream each deadline once. A due scan also computes the next wake from the very same rows. */
  private checkDeadlines(notify: boolean) {
    const now = this.h.now();
    let next: number | null = null;
    const due = (day: string, time?: string) => {
      const at = dueAt(day, time);
      if (at === null) return false;
      const wake = at - DUE_AHEAD_MS;
      if (wake <= now) {
        // A new or edited task can already be inside the reminder window.
        // Request one immediate alarm on edit only. A scan consumes it without rearming.
        if (!notify) next = now;
        return notify;
      }
      if (next === null || wake < next) next = wake;
      return false;
    };
    type DueCard = Pick<CardRow, 'id' | 'board' | 'title' | 'due' | 'due_time'>;
    for (const c of this.sql.exec<DueCard>(
      "SELECT id, board, title, due, due_time FROM tk_cards WHERE due != '' AND done = 0 AND arch IS NULL AND tpl = 0",
    )) {
      if (!due(c.due, c.due_time)) continue;
      const to = new Set([
        ...this.sql
          .exec<{ uid: string }>('SELECT uid FROM tk_card_members WHERE card = ?', c.id)
          .toArray()
          .map((r) => r.uid),
        ...this.watchers(c),
      ]);
      for (const uid of to) this.notice(uid, 'due', c, '', 0, `due:c:${c.id}:${c.due}${c.due_time}`);
    }
    for (const i of this.sql.exec<{ id: number; board: number; title: string; item: number; who: string; due: string }>(
      `SELECT c.id, c.board, c.title, i.id AS item, i.who, i.due FROM tk_items i JOIN tk_cards c ON c.id = i.card
       WHERE i.due != '' AND i.done = 0 AND i.who != '' AND c.arch IS NULL AND c.tpl = 0 AND c.done = 0`,
    )) {
      if (due(i.due)) this.notice(i.who, 'due', i, '', i.item, `due:i:${i.item}:${i.due}`);
    }
    if (next === null) this.sql.exec("DELETE FROM kv WHERE k = 'tk:wake'");
    else this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('tk:wake', ?)", String(next));
  }

  // ── limits ───────────────────────────────────────────────────────────────────────────────────────────────────

  private count(sql: string, ...p: (string | number)[]): number {
    return this.sql.exec<{ n: number }>(sql, ...p).one().n;
  }

  // ── fractional positions ────────────────────────────────────────────────────────────────────────────────────

  /**
   * A key for "after `afterId`" (null = first, undefined = last) in a set of rows: `table` rows where `col = scope`
   * (and not archived when `live`), excluding `skip` (the row being moved).
   */
  private place(
    table: 'tk_lists' | 'tk_cards' | 'tk_checks' | 'tk_items' | 'tk_fields',
    col: string,
    scope: number,
    afterId: number | null | undefined,
    skip = 0,
    live = true,
  ): string {
    const where = `${col} = ? AND id != ?${live && (table === 'tk_lists' || table === 'tk_cards') ? ' AND arch IS NULL' : ''}`;
    const rows = this.sql
      .exec<{ id: number; pos: string }>(`SELECT id, pos FROM ${table} WHERE ${where} ORDER BY pos`, scope, skip)
      .toArray();
    let prev = '';
    let next: string | null = null;
    if (afterId === undefined) prev = rows.at(-1)?.pos ?? '';
    else if (afterId === null) next = rows[0]?.pos ?? null;
    else {
      const i = rows.findIndex((r) => r.id === afterId);
      if (i < 0) prev = rows.at(-1)?.pos ?? '';
      else {
        prev = rows[i]!.pos;
        next = rows[i + 1]?.pos ?? null;
      }
    }
    return between(prev, next);
  }

  /** Spread a crowded set of keys again; returns the ids whose keys changed. */
  private respread(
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
    if (!this.h.isMember(uid)) return this.err(ws, 'tk_not_allowed');
    switch (m.t) {
      case 'tk.boards':
        return this.h.send(ws, { v: 1, t: 'tk.boards', boards: this.listsFor(uid) });
      case 'tk.notices':
        return this.h.send(ws, this.noticesOf(uid));
      case 'tk.notice.read':
        this.sql.exec(
          m.ids?.length
            ? `UPDATE tk_notice SET read = 1 WHERE uid = ? AND id IN (${m.ids.map(() => '?').join(',')})`
            : 'UPDATE tk_notice SET read = 1 WHERE uid = ?',
          uid,
          ...(m.ids ?? []),
        );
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
        const card = this.cardRow(m.id);
        const b = card && this.board(card.board);
        if (!card || !b || !this.sees(b, uid)) return this.err(ws, 'tk_not_found');
        const mine = this.h.peers().find((p) => p.ws === ws);
        const open = mine?.tkb.includes(card.board) ? mine.tkb : [...(mine?.tkb ?? []), card.board].slice(-TK_MAX_OPEN);
        this.h.setOpen(ws, { tkb: open, tkc: card.id });
        return this.h.send(ws, this.detail(card, uid));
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
      default:
        break;
    }
    if (m.t.startsWith('tk.board.')) return this.boardMsg(ws, uid, m as Parameters<TaskBoards['boardMsg']>[2]);
    if (m.t.startsWith('tk.list.')) return this.listMsg(ws, uid, m as Parameters<TaskBoards['listMsg']>[2]);
    if (m.t.startsWith('tk.card.') || m.t === 'tk.watch' || m.t === 'tk.val.set')
      return this.cardMsg(ws, uid, m as Parameters<TaskBoards['cardMsg']>[2]);
    if (m.t === 'tk.file.rename') return this.renameFile(ws, uid, m);
    if (m.t.startsWith('tk.label.') || m.t.startsWith('tk.field.'))
      return this.defMsg(ws, uid, m as Parameters<TaskBoards['defMsg']>[2]);
    return this.detailMsg(ws, uid, m);
  }

  private cardBoard(card: number): number {
    return this.cardRow(card)?.board ?? 0;
  }

  /** The board and the person's role on it, or an error to the socket (members only; `admin` asks for an admin). */
  private need(ws: WebSocket, uid: string, board: number, admin = false): BoardRow | null {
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
    return b;
  }

  private needCard(ws: WebSocket, uid: string, id: number, admin = false): { b: BoardRow; c: CardRow } | null {
    const c = this.cardRow(id);
    if (!c) {
      this.err(ws, 'tk_not_found');
      return null;
    }
    const b = this.need(ws, uid, c.board, admin);
    return b ? { b, c } : null;
  }

  // boards

  /** @internal */
  boardMsg(ws: WebSocket, uid: string, m: Extract<Msg, { t: `tk.board.${string}` }>) {
    switch (m.t) {
      case 'tk.board.add': {
        if (!this.mayCreateBoard(uid)) return this.err(ws, 'tk_not_allowed');
        if (this.count('SELECT COUNT(*) AS n FROM tk_boards') >= TK_MAX_BOARDS) return this.err(ws, 'tk_limit');
        if (this.count('SELECT COUNT(*) AS n FROM tk_boards WHERE by = ?', uid) >= TK_MAX_BOARDS_PER_PERSON)
          return this.err(ws, 'tk_limit');
        const people = [...new Set((m.members ?? []).filter((u) => u !== uid && this.h.isMember(u)))];
        const id = this.h.tx(() => {
          const id = this.sql
            .exec<{ id: number }>(
              'INSERT INTO tk_boards(name, color, vis, by, at) VALUES (?, ?, ?, ?, ?) RETURNING id',
              m.name,
              m.color ?? '',
              m.vis ?? 'members',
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
          if (m.initialLists) {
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
        return this.created(ws, id, m.ref, m.initialLists !== undefined);
      }
      case 'tk.board.edit': {
        const b = this.need(ws, uid, m.board, true);
        if (!b) return;
        this.h.tx(() => {
          if (m.name !== undefined) this.sql.exec('UPDATE tk_boards SET name = ? WHERE id = ?', m.name, b.id);
          if (m.color !== undefined) this.sql.exec('UPDATE tk_boards SET color = ? WHERE id = ?', m.color, b.id);
          if (m.vis !== undefined) this.sql.exec('UPDATE tk_boards SET vis = ? WHERE id = ?', m.vis, b.id);
          if (m.tpl !== undefined) this.sql.exec('UPDATE tk_boards SET tpl = ? WHERE id = ?', m.tpl ? 1 : 0, b.id);
          this.log(b.id, null, uid, 'board.edit', {
            ...(m.name !== undefined ? { name: m.name } : {}),
            ...(m.vis ? { vis: m.vis } : {}),
          });
        });
        // a board that turned private drops the screens of people who are no longer allowed to see it
        const after = this.board(b.id)!;
        for (const p of this.h.peers()) if (p.tkb.includes(b.id) && !this.sees(after, p.uid)) this.dropOpen(p, b.id);
        this.refreshLists();
        const snap = (u: string) => this.snapshot(after, u);
        for (const p of this.h.peers())
          if (p.tkb.includes(b.id) && this.sees(after, p.uid)) this.h.send(p.ws, snap(p.uid));
        return;
      }
      case 'tk.board.del': {
        const b = this.board(m.board);
        if (!b || !this.sees(b, uid)) return this.err(ws, 'tk_not_found');
        // admins of the board, and the house owner or a co-owner for a house board
        const allowed = this.role(b.id, uid) === 'admin' || (b.vis === 'house' && this.h.isHouseAdmin(uid));
        if (!allowed) return this.err(ws, 'tk_not_allowed');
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
        if (!this.mayCreateBoard(uid)) return this.err(ws, 'tk_not_allowed');
        if (this.count('SELECT COUNT(*) AS n FROM tk_boards') >= TK_MAX_BOARDS) return this.err(ws, 'tk_limit');
        if (this.count('SELECT COUNT(*) AS n FROM tk_boards WHERE by = ?', uid) >= TK_MAX_BOARDS_PER_PERSON)
          return this.err(ws, 'tk_limit');
        const wanted = m.cards
          ? this.count('SELECT COUNT(*) AS n FROM tk_cards WHERE board = ? AND arch IS NULL', from.id)
          : 0;
        if (this.count('SELECT COUNT(*) AS n FROM tk_cards') + wanted > TK_MAX_CARDS_HOUSE)
          return this.err(ws, 'tk_limit');
        const id = this.h.tx(() => this.copyBoard(from, uid, m.name, !!m.cards));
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
        return;
      }
      case 'tk.board.watch': {
        const b = this.need(ws, uid, m.board);
        if (!b) return;
        this.sql.exec('UPDATE tk_members SET watch = ? WHERE board = ? AND uid = ?', m.on ? 1 : 0, b.id, uid);
        // Watching is personal, but it applies to all of this member's tabs.
        const msg: SpaceServerMsg = { v: 1, t: 'tk.boards', boards: this.listsFor(uid) };
        for (const p of this.h.peers()) if (p.uid === uid) this.h.send(p.ws, msg);
        return;
      }
    }
  }

  private dropOpen(p: TaskPeer, board: number) {
    const tkb = p.tkb.filter((id) => id !== board);
    this.h.setOpen(p.ws, { tkb, ...(p.tkc !== undefined && this.cardBoard(p.tkc) !== board ? { tkc: p.tkc } : {}) });
  }

  /** `uid` goes from the board (alone, or removed by an admin). The board goes when nobody is left. */
  private leaveBoard(board: number, uid: string, by = uid) {
    const open = this.h.peers().filter((p) => p.uid === uid && p.tkb.includes(board));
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
      this.tell(board, { v: 1, t: 'tk.members', board, members: this.members(board) });
    }
    this.refreshLists();
  }

  /** The person's place on the board and on its cards (assignments, watch). The last admin's role passes on. */
  private dropMember(board: number, uid: string) {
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

  private deleteBoard(board: number) {
    this.h.tx(() => {
      const cards = this.sql
        .exec<{ id: number }>('SELECT id FROM tk_cards WHERE board = ?', board)
        .toArray()
        .map((r) => r.id);
      for (const id of cards) this.deleteCardRows(id);
      // files on cards went with their cards; what is left here are uploads nothing named
      this.releaseAttachments(this.fileIds('board = ? AND card IS NULL', board));
      for (const t of ['tk_lists', 'tk_labels', 'tk_fields', 'tk_log', 'tk_members'])
        this.sql.exec(`DELETE FROM ${t} WHERE board = ?`, board);
      this.sql.exec('DELETE FROM tk_notice WHERE board = ?', board);
      this.sql.exec('DELETE FROM tk_boards WHERE id = ?', board);
    });
  }

  /** A card and everything under it (the attachment hook is told which ids go). */
  private deleteCardRows(id: number) {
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
      'tk_meet_names',
    ])
      this.sql.exec(`DELETE FROM ${t} WHERE card = ?`, id);
    this.sql.exec('DELETE FROM tk_log WHERE card = ?', id);
    this.sql.exec('DELETE FROM tk_notice WHERE card = ?', id);
    this.sql.exec('DELETE FROM tk_cards WHERE id = ?', id);
  }

  private copyBoard(from: BoardRow, uid: string, name: string, withCards: boolean): number {
    const now = this.h.now();
    const id = this.sql
      .exec<{ id: number }>(
        "INSERT INTO tk_boards(name, color, vis, by, at) VALUES (?, ?, 'members', ?, ?) RETURNING id",
        name,
        from.color,
        uid,
        now,
      )
      .one().id;
    this.sql.exec("INSERT INTO tk_members(board, uid, role, at) VALUES (?, ?, 'admin', ?)", id, uid, now);
    const listMap = new Map<number, number>();
    for (const l of this.sql
      .exec<{ id: number; name: string; pos: string }>(
        'SELECT id, name, pos FROM tk_lists WHERE board = ? AND arch IS NULL ORDER BY pos',
        from.id,
      )
      .toArray())
      listMap.set(
        l.id,
        this.sql
          .exec<{ id: number }>(
            'INSERT INTO tk_lists(board, name, pos) VALUES (?, ?, ?) RETURNING id',
            id,
            l.name,
            l.pos,
          )
          .one().id,
      );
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
    for (const c of cards) {
      const list = listMap.get(c.list);
      if (list === undefined) continue;
      this.copyCardInto(c, { board: id, list, pos: c.pos, uid, title: c.title, keepTpl: true, labelMap, fieldMap });
    }
    this.log(id, null, uid, 'board.copy', { from: from.id });
    return id;
  }

  /** A copy of a card's content (labels, checklists as not done, field values), without people, dates or comments. */
  private copyCardInto(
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
        `INSERT INTO tk_cards(board, list, title, descr, pos, cover, tpl, att, by, created, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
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
      for (const i of this.sql
        .exec<{ text: string; pos: string }>('SELECT text, pos FROM tk_items WHERE chk = ? ORDER BY pos', k.id)
        .toArray())
        this.sql.exec('INSERT INTO tk_items(chk, card, text, pos) VALUES (?, ?, ?, ?)', nk, id, i.text, i.pos);
    }
    for (const v of this.sql
      .exec<{ field: number; val: string }>('SELECT field, val FROM tk_values WHERE card = ?', c.id)
      .toArray()) {
      const field = to.fieldMap ? to.fieldMap.get(v.field) : v.field;
      if (field !== undefined)
        this.sql.exec('INSERT OR IGNORE INTO tk_values(card, field, val) VALUES (?, ?, ?)', id, field, v.val);
    }
    if (files.length) this.h.filesCopied();
    return id;
  }

  /** The files a card names itself (not the ones of its comments), at most as many as a card may hold. */
  private cardFiles(c: CardRow): { id: string; uid: string; name: string; type: string; size: number }[] {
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
  private copiedCover(cover: string, w: CopyWith | undefined, renamed: Map<string, string>): string {
    if (!w) return cover;
    if (!w.cover || !cover) return '';
    const c = parse<{ type?: string; val?: string }>(cover, {});
    if (c.type !== 'img') return cover;
    const next = c.val ? renamed.get(c.val) : undefined;
    return next ? JSON.stringify({ ...c, val: next }) : '';
  }

  private copyFileRow(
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
        const id = this.sql
          .exec<{ id: number }>(
            'INSERT INTO tk_lists(board, name, pos) VALUES (?, ?, ?) RETURNING id',
            b.id,
            m.name,
            pos,
          )
          .one().id;
        this.log(b.id, null, uid, 'list.add', { list: id });
        return id;
      });
      return this.sendList(id, b.id, pos.length > POS_REBALANCE);
    }
    const row = this.sql
      .exec<{ id: number; board: number; name: string; pos: string; arch: number | null }>(
        'SELECT * FROM tk_lists WHERE id = ?',
        m.id,
      )
      .toArray()[0];
    if (!row) return this.err(ws, 'tk_not_found');
    const b = this.need(ws, uid, row.board);
    if (!b) return;
    switch (m.t) {
      case 'tk.list.edit':
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_lists SET name = ? WHERE id = ?', m.name, row.id);
          this.log(b.id, null, uid, 'list.rename', { list: row.id, name: m.name });
        });
        return this.sendList(row.id, b.id);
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
          this.count('SELECT COUNT(*) AS n FROM tk_cards') + src.length > TK_MAX_CARDS_HOUSE
        )
          return this.err(ws, 'tk_limit');
        const pos = this.place('tk_lists', 'board', b.id, m.after === undefined ? row.id : m.after);
        const name = m.name ?? `${row.name} (สำเนา)`.slice(0, TK_NAME_MAX);
        const made = this.h.tx(() => {
          const id = this.sql
            .exec<{ id: number }>(
              'INSERT INTO tk_lists(board, name, pos) VALUES (?, ?, ?) RETURNING id',
              b.id,
              name,
              pos,
            )
            .one().id;
          const ids = src.map((c) =>
            this.copyCardInto(c, { board: b.id, list: id, pos: c.pos, uid, title: c.title, keepTpl: true }),
          );
          this.log(b.id, null, uid, 'list.add', { list: id, from: row.id });
          return { id, ids };
        });
        this.sendList(made.id, b.id, pos.length > POS_REBALANCE);
        if (mine) this.refreshLists();
        for (const card of this.faces(made.ids)) this.tell(b.id, { v: 1, t: 'tk.card', card });
        return;
      }
      case 'tk.list.sort': {
        const cards = this.sql
          .exec<CardRow>('SELECT * FROM tk_cards WHERE list = ? AND arch IS NULL ORDER BY pos, id', row.id)
          .toArray();
        const dir = m.dir ?? 1;
        // a card with no date goes last whichever way the dates run
        const key = (c: CardRow) => (m.by === 'title' ? c.title : dueAt(c.due, c.due_time));
        const order = cards
          .map((c, i) => ({ c, i }))
          .sort((x, y) => {
            const a = key(x.c);
            const z = key(y.c);
            if (a === null || z === null) return a === z ? x.i - y.i : a === null ? 1 : -1;
            return a === z ? x.i - y.i : (a < z ? -1 : 1) * dir;
          })
          .map((x) => x.c);
        const keys = spread(order.length);
        this.h.tx(() => {
          for (const [i, c] of order.entries())
            this.sql.exec('UPDATE tk_cards SET pos = ? WHERE id = ?', keys[i]!, c.id);
          this.log(b.id, null, uid, 'list.sort', { list: row.id, by: m.by, dir });
        });
        for (const card of this.faces(order.map((c) => c.id))) this.tell(b.id, { v: 1, t: 'tk.card', card });
        return;
      }
      case 'tk.list.clear': {
        const to = m.to === undefined ? null : m.to;
        const target =
          to !== null &&
          this.sql
            .exec<{ id: number }>('SELECT id FROM tk_lists WHERE id = ? AND board = ? AND arch IS NULL', to, b.id)
            .toArray()[0];
        if (row.arch || to === row.id || (to !== null && !target)) return this.err(ws, 'tk_bad_target');
        const cards = this.sql
          .exec<CardRow>('SELECT * FROM tk_cards WHERE list = ? AND arch IS NULL AND tpl = 0 ORDER BY pos, id', row.id)
          .toArray();
        if (!cards.length) return;
        const now = this.h.now();
        const ids = cards.map((c) => c.id);
        const spreadAll = this.h.tx(() => {
          if (to === null) {
            for (const id of ids) this.sql.exec('UPDATE tk_cards SET arch = ? WHERE id = ?', now, id);
            this.logCards(b.id, ids, uid, 'card.archive');
            return false;
          }
          // keys under the last card of the target: every new key starts with that card's own key
          const last =
            this.sql
              .exec<{ pos: string }>(
                'SELECT pos FROM tk_cards WHERE list = ? AND arch IS NULL ORDER BY pos DESC LIMIT 1',
                to,
              )
              .toArray()[0]?.pos ?? '';
          for (const [i, key] of spread(ids.length).entries())
            this.sql.exec(
              'UPDATE tk_cards SET list = ?, pos = ?, active = ? WHERE id = ?',
              to,
              last + key,
              now,
              ids[i]!,
            );
          this.logCards(b.id, ids, uid, 'card.move', { from: row.id, to });
          for (const c of cards) this.tellWatchers(c, uid);
          const crowded = last.length + 3 > POS_REBALANCE;
          if (crowded) this.respread('tk_cards', 'list', to);
          return crowded;
        });
        if (to === null) {
          for (const c of cards) this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'card', id: c.id, board: b.id });
          this.refreshLists();
          this.h.wake();
          return;
        }
        this.flushNotices();
        const changed = spreadAll
          ? this.sql
              .exec<{ id: number }>('SELECT id FROM tk_cards WHERE list = ? AND arch IS NULL', to)
              .toArray()
              .map((r) => r.id)
          : ids;
        for (const card of this.faces(changed)) this.tell(b.id, { v: 1, t: 'tk.card', card });
        return;
      }
      case 'tk.list.archive':
        if (row.arch) return;
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_lists SET arch = ? WHERE id = ?', this.h.now(), row.id);
          this.log(b.id, null, uid, 'list.archive', { list: row.id });
        });
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'list', id: row.id, board: b.id });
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
        const ids = this.sql
          .exec<{ id: number }>('SELECT id FROM tk_cards WHERE list = ? AND arch IS NULL', row.id)
          .toArray()
          .map((r) => r.id);
        for (const card of this.faces(ids)) this.tell(b.id, { v: 1, t: 'tk.card', card });
        return;
      }
      case 'tk.list.del': {
        // permanent delete: only from the archive, by an admin
        if (!row.arch) return this.err(ws, 'tk_bad_target');
        if (this.role(b.id, uid) !== 'admin') return this.err(ws, 'tk_not_allowed');
        this.h.tx(() => {
          for (const r of this.sql.exec<{ id: number }>('SELECT id FROM tk_cards WHERE list = ?', row.id).toArray())
            this.deleteCardRows(r.id);
          this.sql.exec('DELETE FROM tk_lists WHERE id = ?', row.id);
          this.log(b.id, null, uid, 'list.del');
        });
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'list', id: row.id, board: b.id });
        this.refreshLists();
        return;
      }
    }
  }

  /** A list to the board's screens. A crowded key space is spread first and then every list goes out again. */
  private sendList(id: number, board: number, crowded = false) {
    if (crowded) {
      this.h.tx(() => this.respread('tk_lists', 'board', board));
      for (const l of this.sql
        .exec<{ id: number; board: number; name: string; pos: string; arch: number | null }>(
          'SELECT * FROM tk_lists WHERE board = ? AND arch IS NULL',
          board,
        )
        .toArray())
        this.tell(board, { v: 1, t: 'tk.list', list: this.listRow(l) });
      return;
    }
    const r = this.sql
      .exec<{ id: number; board: number; name: string; pos: string; arch: number | null }>(
        'SELECT * FROM tk_lists WHERE id = ?',
        id,
      )
      .toArray()[0];
    if (r) this.tell(board, { v: 1, t: 'tk.list', list: this.listRow(r) });
  }

  // cards

  private sendCard(id: number, crowdedList = 0) {
    const c = this.cardRow(id);
    if (!c) return;
    if (crowdedList) {
      this.h.tx(() => this.respread('tk_cards', 'list', crowdedList));
      const ids = this.sql
        .exec<{ id: number }>('SELECT id FROM tk_cards WHERE list = ? AND arch IS NULL', crowdedList)
        .toArray()
        .map((r) => r.id);
      for (const card of this.faces(ids)) this.tell(c.board, { v: 1, t: 'tk.card', card });
    } else {
      const card = this.face(id);
      if (card) this.tell(c.board, { v: 1, t: 'tk.card', card });
    }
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
      const list = this.sql
        .exec<{ id: number; board: number; arch: number | null }>(
          'SELECT id, board, arch FROM tk_lists WHERE id = ?',
          m.list,
        )
        .toArray()[0];
      if (!list || list.arch) return this.err(ws, 'tk_not_found');
      const b = this.need(ws, uid, list.board);
      if (!b) return;
      if (!this.cardRoom(ws, b.id)) return;
      if (m.who && !m.who.every((u) => this.role(b.id, u) !== null)) return this.err(ws, 'tk_bad_target');
      const tpl = m.from === undefined ? undefined : this.cardRow(m.from);
      if (m.from !== undefined && (!tpl || tpl.board !== b.id || !tpl.tpl)) return this.err(ws, 'tk_bad_target');
      const pos = this.place('tk_cards', 'list', list.id, m.after);
      const id = this.h.tx(() => {
        const now = this.h.now();
        const id = tpl
          ? this.copyCardInto(tpl, { board: b.id, list: list.id, pos, uid, title: m.title })
          : this.sql
              .exec<{ id: number }>(
                'INSERT INTO tk_cards(board, list, title, pos, by, created, active) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
                b.id,
                list.id,
                m.title,
                pos,
                uid,
                now,
                now,
              )
              .one().id;
        if (m.due !== undefined)
          this.sql.exec('UPDATE tk_cards SET due = ?, due_time = ? WHERE id = ?', m.due, m.dueTime ?? '', id);
        const row = this.cardRow(id);
        if (m.who?.length && row) {
          for (const u of new Set(m.who))
            this.sql.exec('INSERT OR IGNORE INTO tk_card_members(card, uid) VALUES (?, ?)', id, u);
          for (const u of new Set(m.who)) this.notice(u, 'assign', row, uid);
          this.log(b.id, id, uid, 'card.who', { who: m.who });
        }
        this.log(b.id, id, uid, 'card.add', { list: list.id });
        return id;
      });
      this.flushNotices();
      this.sendCard(id, pos.length > POS_REBALANCE ? list.id : 0);
      this.refreshLists();
      if (m.due) this.h.wake();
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
        (f.type === 'date' && typeof val === 'string' && /^\d{4}-\d\d-\d\d$/.test(val)) ||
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
    const r = this.needCard(ws, uid, m.id);
    if (!r) return;
    const { b, c } = r;
    switch (m.t) {
      case 'tk.card.edit':
        return this.editCard(ws, uid, b, c, m);
      case 'tk.card.move': {
        const list = this.sql
          .exec<{ id: number; board: number; arch: number | null }>(
            'SELECT id, board, arch FROM tk_lists WHERE id = ?',
            m.list,
          )
          .toArray()[0];
        if (!list || list.arch) return this.err(ws, 'tk_bad_target');
        if (list.board !== b.id) return this.moveAcross(ws, uid, b, c, list, m.after);
        const pos = this.place('tk_cards', 'list', list.id, m.after, c.id);
        this.h.tx(() => {
          this.sql.exec(
            'UPDATE tk_cards SET list = ?, pos = ?, active = ? WHERE id = ?',
            list.id,
            pos,
            this.h.now(),
            c.id,
          );
          if (list.id !== c.list) this.log(b.id, c.id, uid, 'card.move', { from: c.list, to: list.id });
          if (list.id !== c.list) this.tellWatchers(c, uid);
        });
        this.flushNotices();
        return this.sendCard(c.id, pos.length > POS_REBALANCE ? list.id : 0);
      }
      case 'tk.card.copy': {
        if (!this.cardRoom(ws, b.id)) return;
        const list = m.list ?? c.list;
        const target = this.sql
          .exec<{ id: number; board: number; arch: number | null }>(
            'SELECT id, board, arch FROM tk_lists WHERE id = ?',
            list,
          )
          .toArray()[0];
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
        const id = this.h.tx(() => {
          const id = this.copyCardInto(c, {
            ...(m.with ? { with: m.with } : {}),
            board: target.board,
            list: target.id,
            pos,
            uid,
            title: m.title ?? `${c.title}`,
            // labels and fields belong to a board: a copy on another board starts without them
            ...(target.board === b.id
              ? {}
              : { labelMap: new Map<number, number>(), fieldMap: new Map<number, number>() }),
          });
          this.log(target.board, id, uid, 'card.add', { from: c.id });
          return id;
        });
        this.sendCard(id);
        return this.refreshLists();
      }
      case 'tk.card.archive':
        if (c.arch) return;
        this.h.tx(() => {
          this.sql.exec('UPDATE tk_cards SET arch = ? WHERE id = ?', this.h.now(), c.id);
          this.log(b.id, c.id, uid, 'card.archive');
        });
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'card', id: c.id, board: b.id });
        if (!c.tpl) this.refreshLists();
        this.h.wake();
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
          .exec<{ id: number }>('SELECT id FROM tk_lists WHERE id = ? AND arch IS NULL', c.list)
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
        if (!c.tpl) this.refreshLists();
        return;
      }
      case 'tk.card.del': {
        // permanent: from the archive, by an admin or the person who made the card
        if (!c.arch) return this.err(ws, 'tk_bad_target');
        if (this.role(b.id, uid) !== 'admin' && c.by !== uid) return this.err(ws, 'tk_not_allowed');
        this.h.tx(() => this.deleteCardRows(c.id));
        this.tell(b.id, { v: 1, t: 'tk.gone', kind: 'card', id: c.id, board: b.id });
        this.refreshLists();
        this.h.wake();
        return;
      }
    }
  }

  /**
   * `tk.card.move` into a list of another board the person is on. Labels and field values belong to a board, so they
   * are dropped (as in a copy to another board); people who are not on the new board come off the card (assignees,
   * checklist items, watchers). The old board is told the card is gone; the new one gets it. The person who moved it
   * always gets the card (and its detail when open) even when they do not have the new board open.
   */
  private moveAcross(
    ws: WebSocket,
    uid: string,
    from: BoardRow,
    c: CardRow,
    list: { id: number; board: number },
    after: number | null | undefined,
  ) {
    const to = this.need(ws, uid, list.board);
    if (!to) return;
    // taking a card off a board is like deleting it from there: its maker or a board admin only
    if (this.role(from.id, uid) !== 'admin' && c.by !== uid) return this.err(ws, 'tk_not_allowed');
    if (!this.cardRoom(ws, to.id)) return;
    const pos = this.place('tk_cards', 'list', list.id, after, c.id);
    // the old board's audience, before the card changes hands
    this.tell(from.id, { v: 1, t: 'tk.gone', kind: 'card', id: c.id, board: from.id });
    const watchers = this.sql.exec<{ uid: string }>('SELECT uid FROM tk_watch WHERE card = ?', c.id).toArray();
    this.h.tx(() => {
      this.sql.exec(
        'UPDATE tk_cards SET board = ?, list = ?, pos = ?, active = ? WHERE id = ?',
        to.id,
        list.id,
        pos,
        this.h.now(),
        c.id,
      );
      this.sql.exec('DELETE FROM tk_card_labels WHERE card = ?', c.id);
      this.sql.exec('DELETE FROM tk_values WHERE card = ?', c.id);
      const onTo = 'SELECT uid FROM tk_members WHERE board = ?';
      this.sql.exec(`DELETE FROM tk_card_members WHERE card = ? AND uid NOT IN (${onTo})`, c.id, to.id);
      this.sql.exec(`UPDATE tk_items SET who = '' WHERE card = ? AND who != '' AND who NOT IN (${onTo})`, c.id, to.id);
      for (const w of watchers)
        if (!this.sees(to, w.uid)) this.sql.exec('DELETE FROM tk_watch WHERE card = ? AND uid = ?', c.id, w.uid);
      this.sql.exec('UPDATE tk_log SET board = ? WHERE card = ?', to.id, c.id);
      this.sql.exec('UPDATE tk_files SET board = ? WHERE card = ?', to.id, c.id);
      this.log(to.id, c.id, uid, 'card.move', { from: c.list, to: list.id, board: from.id });
      // the old board keeps a record that a card left
      this.log(from.id, null, uid, 'card.out', { card: c.id, to: to.id });
      this.tellWatchers(c, uid);
    });
    this.flushNotices();
    this.sendCard(c.id, pos.length > POS_REBALANCE ? list.id : 0);
    if (!c.tpl && c.arch === null) this.refreshLists();
    // the mover sees the result wherever they are looking
    const me = this.h.peers().find((p) => p.ws === ws);
    if (me && !me.tkb.includes(to.id)) {
      const card = this.face(c.id);
      if (card) this.h.send(ws, { v: 1, t: 'tk.card', card });
      const row = this.cardRow(c.id);
      if (row && me.tkc === c.id) this.h.send(ws, this.detail(row, uid));
    }
  }

  // ── from the meeting room ─────────────────────────────────────────────────────────────────────────────────

  /** The boards (with their lists and people) this person may send action items to: the ones they are a member of. */
  meetingTargets(uid: string): MeetTarget[] {
    if (!this.h.isMember(uid)) return [];
    return this.sql
      .exec<{ id: number; name: string }>(
        `SELECT b.id, b.name FROM tk_boards b JOIN tk_members t ON t.board = b.id AND t.uid = ?
         WHERE b.tpl = 0 ORDER BY b.id`,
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
    const list = this.sql
      .exec<{ id: number; board: number; arch: number | null }>(
        'SELECT id, board, arch FROM tk_lists WHERE id = ?',
        listId,
      )
      .toArray()[0];
    if (!list || list.arch) {
      this.err(ws, 'tk_not_found');
      return false;
    }
    const b = this.need(ws, uid, list.board);
    if (!b) return false;
    const live = this.count('SELECT COUNT(*) AS n FROM tk_cards WHERE board = ? AND arch IS NULL AND tpl = 0', b.id);
    if (
      live + rows.length > TK_MAX_CARDS_ACTIVE ||
      this.count('SELECT COUNT(*) AS n FROM tk_cards') + rows.length > TK_MAX_CARDS_HOUSE
    ) {
      this.err(ws, 'tk_limit');
      return false;
    }
    const members = this.meetingTargets(uid).find((x) => x.id === b.id)?.members ?? [];
    let crowded = false;
    const ids = this.h.tx(() => {
      const made = rows.map((r) => {
        const now = this.h.now();
        const pos = this.place('tk_cards', 'list', list.id, undefined);
        crowded ||= pos.length > POS_REBALANCE;
        const [who, desc, named] = r.who(members);
        const id = this.sql
          .exec<{ id: number }>(
            `INSERT INTO tk_cards(board, list, title, descr, due, pos, by, created, active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
            b.id,
            list.id,
            r.title,
            desc,
            r.due,
            pos,
            uid,
            now,
            now,
          )
          .one().id;
        for (const u of named?.uids ?? [])
          this.sql.exec('INSERT INTO tk_meet_names(card, uid, line) VALUES (?, ?, ?)', id, u, named!.line);
        const row = this.cardRow(id);
        if (who && row) {
          this.sql.exec('INSERT INTO tk_card_members(card, uid) VALUES (?, ?)', id, who);
          this.notice(who, 'assign', row, uid);
          this.log(b.id, id, uid, 'card.who', { who: [who] });
        }
        this.log(b.id, id, uid, 'card.add', { list: list.id });
        return id;
      });
      mark(made);
      return made;
    });
    this.flushNotices();
    if (crowded) this.sendCard(ids[0]!, list.id);
    else for (const id of ids) this.sendCard(id);
    this.refreshLists();
    if (rows.some((r) => r.due)) this.h.wake();
    return true;
  }

  /** Takes the lines that name `uid` out of the cards recorded as naming them (copies carry the record). */
  private eraseMeetingNames(uid: string) {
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

  private cardRoom(ws: WebSocket, board: number): boolean {
    if (
      this.count('SELECT COUNT(*) AS n FROM tk_cards WHERE board = ? AND arch IS NULL AND tpl = 0', board) >=
        TK_MAX_CARDS_ACTIVE ||
      this.count('SELECT COUNT(*) AS n FROM tk_cards') >= TK_MAX_CARDS_HOUSE
    ) {
      this.err(ws, 'tk_limit');
      return false;
    }
    return true;
  }

  private touch(card: number) {
    this.sql.exec('UPDATE tk_cards SET active = ? WHERE id = ?', this.h.now(), card);
  }

  private editCard(ws: WebSocket, uid: string, b: BoardRow, c: CardRow, m: Extract<Msg, { t: 'tk.card.edit' }>) {
    // people on a card are board members; labels belong to this board
    if (m.who && !m.who.every((u) => this.role(b.id, u) !== null)) return this.err(ws, 'tk_bad_target');
    if (
      m.lbs &&
      !m.lbs.every((l) => this.sql.exec('SELECT 1 FROM tk_labels WHERE id = ? AND board = ?', l, b.id).toArray().length)
    )
      return this.err(ws, 'tk_bad_target');
    const had = parse<string[]>(c.att, []);
    const added = m.att?.filter((a) => !had.includes(a)) ?? [];
    if (!added.every((a) => this.mayAttach(a, uid, b.id, null))) return this.err(ws, 'tk_bad_target');
    const before = this.sql
      .exec<{ uid: string }>('SELECT uid FROM tk_card_members WHERE card = ?', c.id)
      .toArray()
      .map((r) => r.uid);
    this.h.tx(() => {
      const set = (col: string, value: string | number) =>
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
      if (m.due !== undefined && m.due !== c.due) {
        set('due', m.due);
        this.log(b.id, c.id, uid, 'card.due', { due: m.due });
        this.tellWatchers(c, uid);
      }
      if (m.dueTime !== undefined) set('due_time', m.dueTime);
      if (m.rem !== undefined) set('rem', m.rem);
      if (m.rep !== undefined) set('rep', m.rep);
      if (m.done !== undefined && m.done !== !!c.done) {
        set('done', m.done ? 1 : 0);
        this.log(b.id, c.id, uid, m.done ? 'card.done' : 'card.undone');
      }
      if (m.cover !== undefined) set('cover', m.cover ? JSON.stringify(m.cover) : '');
      if (m.att !== undefined) {
        const next = [...new Set(m.att)].slice(0, TK_ATT_MAX);
        set('att', JSON.stringify(next));
        for (const a of added) this.sql.exec('UPDATE tk_files SET card = ? WHERE id = ?', c.id, a);
        this.releaseAttachments(had.filter((a) => !next.includes(a)));
      }
      if (m.tpl !== undefined) set('tpl', m.tpl ? 1 : 0);
      if (m.who) {
        this.sql.exec('DELETE FROM tk_card_members WHERE card = ?', c.id);
        for (const u of new Set(m.who)) this.sql.exec('INSERT INTO tk_card_members(card, uid) VALUES (?, ?)', c.id, u);
        for (const u of new Set(m.who)) if (!before.includes(u)) this.notice(u, 'assign', c, uid);
        this.log(b.id, c.id, uid, 'card.who', { who: m.who });
      }
      if (m.lbs) {
        this.sql.exec('DELETE FROM tk_card_labels WHERE card = ?', c.id);
        for (const l of new Set(m.lbs)) this.sql.exec('INSERT INTO tk_card_labels(card, label) VALUES (?, ?)', c.id, l);
      }
      this.touch(c.id);
    });
    this.flushNotices();
    this.sendCard(c.id);
    if (m.tpl !== undefined && m.tpl !== !!c.tpl && c.arch === null) this.refreshLists();
    if (
      m.due !== undefined ||
      m.dueTime !== undefined ||
      m.done !== undefined ||
      m.tpl !== undefined ||
      (c.due && m.who)
    )
      this.h.wake();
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
        const id = this.sql
          .exec<{ id: number }>(
            'INSERT INTO tk_labels(board, name, color) VALUES (?, ?, ?) RETURNING id',
            b.id,
            m.name,
            m.color,
          )
          .one().id;
        return this.sendLabel(id);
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
          return this.sendLabel(l.id);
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
        for (const card of this.faces(cards)) this.tell(b.id, { v: 1, t: 'tk.card', card });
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

  private resendCards(board: number) {
    const ids = this.sql
      .exec<{ id: number }>('SELECT id FROM tk_cards WHERE board = ? AND arch IS NULL', board)
      .toArray()
      .map((r) => r.id);
    for (const card of this.faces(ids)) this.tell(board, { v: 1, t: 'tk.card', card });
  }

  private sendLabel(id: number) {
    const l = this.sql.exec<TkLabel>('SELECT id, board, name, color FROM tk_labels WHERE id = ?', id).toArray()[0];
    if (l) this.tell(l.board, { v: 1, t: 'tk.label', label: l });
  }

  private sendField(id: number) {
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

  private detailMsg(ws: WebSocket, uid: string, m: Msg) {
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
          this.h.tx(() => {
            if (m.text !== undefined) this.sql.exec('UPDATE tk_items SET text = ? WHERE id = ?', m.text, it.id);
            if (m.done !== undefined) {
              this.sql.exec('UPDATE tk_items SET done = ? WHERE id = ?', m.done ? 1 : 0, it.id);
              if (m.done !== !!it.done) this.log(r.b.id, r.c.id, uid, m.done ? 'item.done' : 'item.undone');
            }
            if (m.who !== undefined) {
              this.sql.exec('UPDATE tk_items SET who = ? WHERE id = ?', m.who ?? '', it.id);
              if (m.who && m.who !== it.who) this.notice(m.who, 'assign', r.c, uid, it.id);
            }
            if (m.due !== undefined) this.sql.exec('UPDATE tk_items SET due = ? WHERE id = ?', m.due ?? '', it.id);
            this.touch(r.c.id);
          });
          this.flushNotices();
          this.h.wake();
          return this.sendCard(r.c.id);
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
        this.h.tx(() => {
          this.sql.exec(
            'INSERT INTO tk_comments(card, uid, text, att, at) VALUES (?, ?, ?, ?, ?)',
            r.c.id,
            uid,
            m.text,
            JSON.stringify(attach),
            this.h.now(),
          );
          for (const a of attach) this.sql.exec('UPDATE tk_files SET card = ? WHERE id = ?', r.c.id, a);
          this.touch(r.c.id);
          this.log(r.b.id, r.c.id, uid, 'comment.add');
          const told = new Set<string>();
          for (const u of this.mentions(m.text)) {
            told.add(u);
            this.notice(u, 'mention', r.c, uid);
          }
          this.tellWatchers(r.c, uid, told);
        });
        this.flushNotices();
        return this.sendCard(r.c.id);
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

  private archived(ws: WebSocket, uid: string, board: number) {
    const b = this.board(board);
    if (!b || !this.sees(b, uid)) return this.err(ws, 'tk_not_found');
    const lists = this.sql
      .exec<{ id: number; board: number; name: string; pos: string; arch: number | null }>(
        'SELECT * FROM tk_lists WHERE board = ? AND arch IS NOT NULL ORDER BY arch DESC',
        board,
      )
      .toArray()
      .map((r) => this.listRow(r));
    const ids = this.sql
      .exec<{ id: number }>(
        'SELECT id FROM tk_cards WHERE board = ? AND arch IS NOT NULL ORDER BY arch DESC LIMIT 500',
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
  private search(ws: WebSocket, uid: string, m: Extract<Msg, { t: 'tk.search' }>) {
    const args: (string | number)[] = [];
    const where: string[] = [];
    const marks = (xs: readonly unknown[]) => xs.map(() => '?').join(',');
    const today = new Date(this.h.now() + BANGKOK).toISOString().slice(0, 10);
    // the boards I can see, decided in one query: members, or a house board
    if (!this.h.isMember(uid)) return this.h.send(ws, { v: 1, t: 'tk.found', q: m.q ?? '', hits: [] });
    where.push(
      "c.board IN (SELECT id FROM tk_boards WHERE vis = 'house' OR id IN (SELECT board FROM tk_members WHERE uid = ?))",
    );
    args.push(uid);
    if (m.q) {
      const like = `%${m.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(
        `(c.title LIKE ? ESCAPE '\\' OR c.descr LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM tk_card_labels cl JOIN tk_labels l ON l.id = cl.label WHERE cl.card = c.id AND l.name LIKE ? ESCAPE '\\'))`,
      );
      args.push(like, like, like);
    }
    type Keys = NonNullable<Extract<Msg, { t: 'tk.search' }>['f']>['not'];
    const keyed = (k: NonNullable<Keys>, not: boolean) => {
      const wrap = (pred: string) => where.push(not ? `NOT (${pred})` : pred);
      if (k.who?.length) {
        wrap(`EXISTS (SELECT 1 FROM tk_card_members x WHERE x.card = c.id AND x.uid IN (${marks(k.who)}))`);
        args.push(...k.who);
      }
      if (k.label?.length) {
        wrap(`EXISTS (SELECT 1 FROM tk_card_labels x WHERE x.card = c.id AND x.label IN (${marks(k.label)}))`);
        args.push(...k.label);
      }
      if (k.board?.length) {
        wrap(`c.board IN (${marks(k.board)})`);
        args.push(...k.board);
      }
      if (k.list?.length) {
        wrap(`c.list IN (${marks(k.list)})`);
        args.push(...k.list);
      }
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
    this.h.send(ws, { v: 1, t: 'tk.found', q: m.q ?? '', hits });
  }
}

import { bangkokClock, dayKey, thaiDay } from '@tangwong/meeting';
import { TK_MEET_UID, type TkStage } from '@tangwong/protocol';
import {
  MEET_PLAN_ITEMS,
  MEET_PLAN_KEEP_MS,
  type MeetCardLine,
  type MeetChoice,
  type MeetMode,
  type MeetPlan,
  type MeetPlanError,
  type MeetPlanHead,
  type MeetPlanInfo,
  type MeetPlanItem,
  type MeetPlanRequest,
  type MeetPlanState,
} from '@tangwong/protocol/meet-plan';
import { dayOf, stageOf } from '@tangwong/protocol/task-logic';
import { type Line, putLine, takeBack, type Undo } from './meet-plan-apply';
import { agree, type Found, gather, judge, known, type PlanCard, type PlanPerson } from './meet-plan-check';
import { ask, batchOf, type Clip, MAX_CARDS, passagesOf, pickCards, pickPeople } from './meet-plan-run';
import { doneReading } from './meet-plan-words';
import { roomFor } from './task-ops';
import { type BoardRow, parse, type TaskBoards } from './tasks';

/*
 * From a meeting to the task board (ADR 0051). A meeting room is linked to one board. When a stand-up round ends, when
 * the room becomes empty, or when somebody asks, the speech since the last time is read by the assistant and becomes a
 * plan: changes to cards, each with the words behind it. Certain ones go to the board by themselves when the link says
 * so; the rest waits for a person. Everything can be taken back.
 *
 * Nothing here runs on a timer of its own: `deadline()` joins the house's one alarm, and `tick()` is called by it. The
 * assistant is asked in the background; every step is stored, so a house that sleeps in between carries on.
 */

export interface PlanHost {
  sql: SqlStorage;
  tx<T>(fn: () => T): T;
  now(): number;
  /** The assistant, or nothing where it is not set up. */
  service(): Pick<Fetcher, 'fetch'> | undefined;
  boards(): TaskBoards;
  people(): { uid: string; name: string }[];
  isRoom(room: string): boolean;
  roomName(room: string): string;
  /** Who is in a meeting room now, and whether this connection is one of them. */
  inRoom(room: string): string[];
  isHere(room: string, uid: string, sid: number): boolean;
  /** One summary at a time in a house: a function that gives the turn back, or null while somebody else has it. */
  turn(): (() => void) | null;
  later(work: Promise<void>): void;
  wake(): void;
  /** Tell these people that something about this room's plans changed. */
  tell(room: string, uids: string[]): void;
  push(uids: string[], plan: number, body: string): void;
  /** Cards moved: links from a meeting's action items may be out of date. */
  moved(): void;
}

type LinkRow = {
  room: string;
  board: number;
  mode: MeetMode;
  by: string;
  at: number;
  upto: number;
  due: number;
  seen: string;
};
type PlanRow = {
  id: number;
  room: string;
  board: number;
  mode: MeetMode;
  state: MeetPlanState;
  first: number;
  last: number;
  since: number;
  until: number;
  at: number;
  pos: number;
  tries: number;
  next: number;
  partial: number;
  people: string;
  items: string;
};
/** A line as it is stored. */
interface Item extends Found {
  n: number;
  state: MeetPlanItem['state'];
  undo?: Undo;
  kept?: boolean;
  /** Where its card was before the line went to the board. */
  was?: NonNullable<MeetPlanItem['from']>;
}

/** Clips arrive some seconds after they were spoken. */
export const AFTER_ROUND_MS = 45_000;
export const AFTER_EMPTY_MS = 120_000;
/** A step that takes longer than this was lost with the house's memory; the alarm starts it again. */
const LEASE_MS = 150_000;
const RETRY_MS = [30_000, 60_000, 180_000, 600_000, 1_800_000];
const WINDOW_MS = 4 * 3_600_000;
/** Half an hour of silence separates two meetings. */
const SILENCE_MS = 1_800_000;
const MAX_CLIPS = 12_000;
/** The most requests one plan may cost: four hours in which somebody else speaks every four seconds. */
const MAX_PARTS = 80;
/** The whole site shares the assistant: after so many parts a plan rests, for longer than a waiting house asks again. */
const PARTS_A_TURN = 10;
const REST_MS = 30_000;
/** How long a plan stays on the strip of its room. */
const STRIP_MS = 14 * 86_400_000;

export class MeetPlans {
  constructor(private readonly h: PlanHost) {}
  private get sql() {
    return this.h.sql;
  }

  // ── what wakes it ────────────────────────────────────────────────────────────────────────────────────────────

  /** A meeting to read, a step to go on with or try again, or a plan that has been kept long enough. */
  deadline(): number | null {
    return this.sql
      .exec<{ at: number | null }>(
        `SELECT MIN(at) AS at FROM (SELECT MIN(due) AS at FROM meet_links WHERE due > 0
         UNION ALL SELECT MIN(next) FROM meet_plans WHERE state IN ('wait', 'run')
         UNION ALL SELECT MIN(at) + ? FROM meet_plans)`,
        MEET_PLAN_KEEP_MS,
      )
      .one().at;
  }

  /** From the house's alarm. */
  tick(now: number) {
    try {
      this.due(now);
    } catch {
      // whatever is wrong with a meeting must not silence the rest of the house: it is looked at again in a while
      console.error(JSON.stringify({ msg: 'meet_plan_tick_failed' }));
      const later = now + 600_000;
      this.sql.exec("UPDATE meet_plans SET next = ? WHERE state IN ('wait', 'run') AND next <= ?", later, now);
      this.sql.exec('UPDATE meet_links SET due = ? WHERE due > 0 AND due <= ?', later, now);
    }
  }

  private due(now: number) {
    this.sql.exec('DELETE FROM meet_plans WHERE at <= ?', now - MEET_PLAN_KEEP_MS);
    for (const l of this.sql.exec<LinkRow>('SELECT * FROM meet_links WHERE due > 0 AND due <= ?', now).toArray())
      this.start(l);
    const plan = this.sql
      .exec<{ id: number }>(
        "SELECT id FROM meet_plans WHERE state IN ('wait', 'run') AND next <= ? ORDER BY id LIMIT 1",
        this.h.now(),
      )
      .toArray()[0];
    if (plan) this.go(plan.id);
  }

  /** A stand-up round ended in this room. */
  roundEnded(room: string) {
    this.soon(room, AFTER_ROUND_MS);
  }

  /** Somebody left the room; `empty` when nobody is in it any more. */
  left(room: string, uid: string, empty: boolean) {
    const l = this.link(room);
    // nobody spoke since the last plan: whoever was here then has no part in the next meeting
    if (!l || !this.unread(l).n) return;
    const seen = parse<string[]>(l.seen, []);
    // somebody who leaves the house, or asked to be forgotten, leaves the room last: they are not written down again
    if (!seen.includes(uid) && this.h.people().some((x) => x.uid === uid))
      this.sql.exec('UPDATE meet_links SET seen = ? WHERE room = ?', JSON.stringify([...seen, uid].slice(-64)), room);
    if (empty) this.soon(room, AFTER_EMPTY_MS);
  }

  private soon(room: string, wait: number) {
    const l = this.link(room);
    if (!l || !this.unread(l).n) return;
    const due = this.h.now() + wait;
    if (l.due && l.due <= due) return;
    this.sql.exec('UPDATE meet_links SET due = ? WHERE room = ?', due, room);
    this.h.wake();
  }

  // ── links ────────────────────────────────────────────────────────────────────────────────────────────────────

  /** The link of a room, as long as its board is there and open. */
  private link(room: string): LinkRow | undefined {
    const l = this.sql.exec<LinkRow>('SELECT * FROM meet_links WHERE room = ?', room).toArray()[0];
    if (!l) return;
    const b = this.h.boards().board(l.board);
    if (!b) this.dropBoard(l.board);
    return b && !b.closed ? l : undefined;
  }

  private dropBoard(board: number) {
    this.sql.exec('DELETE FROM meet_links WHERE board = ?', board);
    this.sql.exec('DELETE FROM meet_plans WHERE board = ?', board);
  }

  /** Speech of this room nobody made a plan of yet. */
  private unread(l: LinkRow) {
    return this.sql
      .exec<{ n: number; first: number | null; last: number | null; since: number | null; until: number | null }>(
        `SELECT COUNT(*) AS n, MIN(id) AS first, MAX(id) AS last, MIN(at) AS since, MAX(at) AS until
         FROM meeting_speech WHERE room = ? AND id > ? AND at > ?`,
        l.room,
        l.upto,
        this.h.now() - WINDOW_MS,
      )
      .one();
  }

  /**
   * The last clip before the meeting that is going on: a new link reads this meeting, not last week's. One that ended a
   * while ago counts only for somebody who spoke in it.
   */
  private before(room: string, uid: string): number {
    const now = this.h.now();
    const rows = this.sql
      .exec<{ id: number; uid: string; at: number }>(
        'SELECT id, uid, at FROM meeting_speech WHERE room = ? AND at > ? ORDER BY at DESC, id DESC LIMIT ?',
        room,
        now - WINDOW_MS,
        MAX_CLIPS,
      )
      .toArray();
    const last = rows.findIndex((r, i) => i > 0 && rows[i - 1]!.at - r.at > SILENCE_MS);
    const meeting = last < 0 ? rows : rows.slice(0, last);
    if (meeting.length && (now - meeting[0]!.at <= SILENCE_MS || meeting.some((r) => r.uid === uid)))
      return Math.min(...meeting.map((r) => r.id)) - 1;
    return this.sql.exec<{ n: number }>('SELECT COALESCE(MAX(id), 0) AS n FROM meeting_speech').one().n;
  }

  // ── making a plan ────────────────────────────────────────────────────────────────────────────────────────────

  /** A plan of the speech since the last one. Null when nothing new was said and nothing is left to try again. */
  private start(l: LinkRow): number | null {
    const now = this.h.now();
    this.sql.exec("UPDATE meet_links SET due = 0, seen = '[]' WHERE room = ?", l.room);
    const b = this.h.boards().board(l.board);
    if (!b || b.closed) return null;
    const mode = this.modeOf(l, b);
    // what the assistant could not read comes first, each as the plan it was: other people may have been there
    const again = this.sql
      .exec<{ id: number }>(
        "SELECT id FROM meet_plans WHERE room = ? AND board = ? AND state = 'fail' AND until > ? ORDER BY id",
        l.room,
        l.board,
        now - WINDOW_MS,
      )
      .toArray()
      .map((r) => r.id);
    for (const id of again) {
      this.sql.exec(
        `UPDATE meet_plans SET state = 'wait', mode = ?, items = '[]', pos = 0, tries = 0, partial = 0, at = ?, next = ?
         WHERE id = ?`,
        mode,
        now,
        now,
        id,
      );
      this.changed(this.row(id)!);
    }
    const u = this.unread(l);
    if (!u.n) return again[0] ?? null;
    const speakers = this.sql
      .exec<{ uid: string }>(
        'SELECT DISTINCT uid FROM meeting_speech WHERE room = ? AND id > ? AND at > ?',
        l.room,
        l.upto,
        now - WINDOW_MS,
      )
      .toArray()
      .map((r) => r.uid);
    const people = [...new Set([...parse<string[]>(l.seen, []), ...speakers, ...this.h.inRoom(l.room)])];
    const id = this.h.tx(() => {
      const made = this.sql
        .exec<{ id: number }>(
          `INSERT INTO meet_plans(room, board, mode, state, first, last, since, until, at, next, people)
           VALUES (?, ?, ?, 'wait', ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
          l.room,
          l.board,
          mode,
          u.first!,
          u.last!,
          u.since!,
          u.until!,
          now,
          now,
          JSON.stringify(people),
        )
        .one().id;
      this.sql.exec('UPDATE meet_links SET upto = MAX(upto, ?) WHERE room = ?', u.last!, l.room);
      return made;
    });
    this.changed(this.row(id)!);
    return again[0] ?? id;
  }

  /** By itself only while the person who asked for it still runs the board. */
  private modeOf(l: LinkRow, b: BoardRow): MeetMode {
    if (l.mode === 'auto' && this.h.boards().role(b.id, l.by) !== 'admin') {
      this.sql.exec("UPDATE meet_links SET mode = 'ask' WHERE room = ?", l.room);
      return 'ask';
    }
    return l.mode;
  }

  private row(id: number): PlanRow | undefined {
    return this.sql.exec<PlanRow>('SELECT * FROM meet_plans WHERE id = ?', id).toArray()[0];
  }

  private running = false;
  /** Goes up whenever somebody leaves the house or asks to be forgotten. */
  private partings = 0;

  /** Read on in the background. */
  private go(id: number) {
    const now = this.h.now();
    const free = this.running ? null : this.h.turn();
    if (!free) {
      this.sql.exec("UPDATE meet_plans SET next = ? WHERE id = ? AND state IN ('wait', 'run')", now + 20_000, id);
      return this.h.wake();
    }
    if (this.row(id)?.state === 'run') {
      // its last step was lost with the house's memory. That counts as a try: one that never survives must end too
      free();
      this.again(id);
      return this.h.wake();
    }
    this.running = true;
    this.sql.exec("UPDATE meet_plans SET state = 'run', next = ? WHERE id = ?", now + LEASE_MS, id);
    this.changed(this.row(id)!);
    this.h.wake();
    this.h.later(
      this.read(id)
        .catch(() => this.again(id))
        .finally(() => {
          this.running = false;
          doneReading();
          free();
          this.h.wake();
        }),
    );
  }

  private async read(id: number) {
    for (let parts = 1; ; parts++) {
      const p = this.row(id);
      const b = p && this.h.boards().board(p.board);
      if (p?.state !== 'run') return;
      if (!b || b.closed) {
        this.sql.exec("UPDATE meet_plans SET state = 'fail' WHERE id = ?", id);
        return this.changed(p);
      }
      const clips = this.sql
        .exec<Clip>(
          'SELECT id, uid, text, at FROM meeting_speech WHERE room = ? AND id >= ? AND id <= ? AND at >= ? ORDER BY at, id LIMIT ?',
          p.room,
          p.first,
          p.last,
          p.until - WINDOW_MS,
          MAX_CLIPS + 1,
        )
        .toArray();
      const cut = clips.length > MAX_CLIPS;
      const batch = batchOf(passagesOf(clips.slice(0, MAX_CLIPS)), p.pos);
      if (batch && p.pos >= MAX_PARTS) {
        this.sql.exec('UPDATE meet_plans SET partial = 1 WHERE id = ?', id);
        return this.finish(this.row(id)!);
      }
      if (!batch) return this.finish(p);
      const items = parse<Found[]>(p.items, []);
      const all = this.cards(p.board);
      const fresh: PlanCard[] = items.flatMap((f, i) =>
        f.op === 'new' && f.stage !== 'done'
          ? [{ id: -i - 1, title: f.title, who: f.who, stage: f.stage ?? 'todo', due: f.due ?? '' }]
          : [],
      );
      const cards = [
        ...pickCards(all, batch.clips, this.h.now()).slice(0, MAX_CARDS - Math.min(20, fresh.length)),
        ...fresh.slice(-20),
      ];
      const members = new Set(
        this.h
          .boards()
          .members(p.board)
          .map((m) => m.uid),
      );
      const took = new Set(parse<string[]>(p.people, []));
      const everyone: PlanPerson[] = this.h
        .people()
        .filter((x) => members.has(x.uid) || took.has(x.uid) || batch.clips.some((c) => c.uid === x.uid))
        .map((x) => ({ ...x, member: members.has(x.uid) }));
      // somebody who has left since keeps their words, without a name
      for (const c of batch.clips)
        if (!everyone.some((x) => x.uid === c.uid)) everyone.push({ uid: c.uid, name: 'คนที่ออกไปแล้ว', member: false });
      const people = pickPeople(everyone, batch.clips, cards);
      const heard = { clips: batch.clips, cards, people };
      const service = this.h.service();
      const partings = this.partings;
      const reply = service ? await ask(service, batch.clips, people, cards, dayOf(p.until)) : 'down';
      // the house went on while the assistant was reading
      const now = this.row(id);
      if (now?.state !== 'run') return;
      if (partings !== this.partings) {
        // the answer may be about somebody who is gone, or in their words: this part is read again without them
        this.sql.exec('UPDATE meet_plans SET next = ? WHERE id = ?', this.h.now() + LEASE_MS, id);
        continue;
      }
      if (typeof reply === 'string') return this.again(id, reply === 'busy');
      const list = parse<Found[]>(now.items, []);
      for (const proposal of reply.tasks) {
        const f = judge(proposal, heard);
        const line = f && (f.card < 0 ? f : known(f, all));
        if (line && (list.length < MEET_PLAN_ITEMS || line.card < 0)) gather(list, line);
      }
      this.sql.exec(
        'UPDATE meet_plans SET pos = pos + 1, tries = 0, next = ?, partial = MAX(partial, ?), items = ? WHERE id = ?',
        this.h.now() + LEASE_MS,
        reply.partial || cut ? 1 : 0,
        JSON.stringify(list),
        id,
      );
      if (!batch.more) return this.finish(this.row(id)!);
      if (parts >= PARTS_A_TURN) {
        // the plans of this house's other rooms rest with it
        this.sql.exec("UPDATE meet_plans SET state = 'wait' WHERE id = ?", id);
        this.sql.exec("UPDATE meet_plans SET next = MAX(next, ?) WHERE state = 'wait'", this.h.now() + REST_MS);
        return;
      }
    }
  }

  /** The assistant is busy or away: try later, and in the end say so. What it already read is kept. */
  private again(id: number, busy = false) {
    const p = this.row(id);
    if (p?.state !== 'run') return;
    const wait = RETRY_MS[p.tries];
    if (wait === undefined) {
      if (parse<Item[]>(p.items, []).length) {
        this.sql.exec('UPDATE meet_plans SET partial = 1 WHERE id = ?', id);
        return this.finish(this.row(id)!);
      }
      this.sql.exec("UPDATE meet_plans SET state = 'fail', items = '[]', pos = 0, tries = 0 WHERE id = ?", id);
    } else {
      // somebody else's turn is not a failure, but it ends too: then it waits as long as after one
      const turn = busy && p.tries === 0 && this.h.now() - p.at < 600_000;
      this.sql.exec(
        "UPDATE meet_plans SET state = 'wait', tries = tries + ?, next = ? WHERE id = ?",
        turn ? 0 : 1,
        this.h.now() + (turn ? 20_000 : wait),
        id,
      );
    }
    this.changed(this.row(id)!);
  }

  /** Everything was read: put it together, and on the board when the room says so. */
  private finish(p: PlanRow) {
    const items = agree(parse<Found[]>(p.items, []))
      .sort((a, b) => a.at - b.at)
      .map((f, i): Item => ({ ...f, n: i + 1, state: 'open' }));
    this.sql.exec(
      'UPDATE meet_plans SET state = ?, items = ?, at = ? WHERE id = ?',
      items.length ? 'ready' : 'empty',
      JSON.stringify(items),
      this.h.now(),
      p.id,
    );
    const now = this.row(p.id)!;
    const l = this.sql
      .exec<LinkRow>('SELECT * FROM meet_links WHERE room = ? AND board = ?', p.room, p.board)
      .toArray()[0];
    const b = this.h.boards().board(p.board);
    if (p.mode === 'auto' && l && b && !b.closed && this.modeOf(l, b) === 'auto') {
      const sure = items.filter((i) => !i.why.length).map((i): MeetChoice => ({ n: i.n, on: true }));
      try {
        if (sure.length) this.apply(now, sure, '');
      } catch {
        // the board is as it was: the whole plan waits for a person, who hears of it below
        console.error(JSON.stringify({ msg: 'meet_plan_apply_failed' }));
      }
    }
    const after = this.row(p.id)!;
    const lines = parse<Item[]>(after.items, []);
    const open = lines.filter((i) => i.state === 'open').length;
    const on = lines.filter((i) => i.state === 'on').length;
    this.changed(after);
    if (!items.length) return;
    // whoever linked the room, and the people of the meeting who run the board
    const boards = this.h.boards();
    const took = parse<string[]>(p.people, []);
    const tell = [...new Set([l?.by ?? '', ...took.filter((u) => boards.role(p.board, u) === 'admin')])].filter(
      (u) => took.includes(u) && boards.role(p.board, u),
    );
    const words = on
      ? `ผู้ช่วยประชุมลงบอร์ดให้แล้ว ${on} รายการ${open ? ` เหลือ ${open} รายการให้คุณตรวจ` : ''}`
      : `ผู้ช่วยประชุมสรุปงานจากประชุมแล้ว ${open} รายการ รอคุณตรวจ`;
    this.h.push(tell, p.id, words);
  }

  /** Every open card of a board, and those finished lately, as the assistant gets them. */
  private cards(board: number): (PlanCard & { active: number })[] {
    const lists = new Map(
      this.h
        .boards()
        .lists(board)
        .map((l) => [l.id, stageOf(l)]),
    );
    const who = new Map<number, string[]>();
    for (const r of this.sql.exec<{ card: number; uid: string }>(
      'SELECT m.card, m.uid FROM tk_card_members m JOIN tk_cards c ON c.id = m.card WHERE c.board = ? AND c.arch IS NULL',
      board,
    ))
      (who.get(r.card) ?? who.set(r.card, []).get(r.card)!).push(r.uid);
    return this.sql
      .exec<{ id: number; list: number; title: string; due: string; done: number; active: number }>(
        `SELECT id, list, title, due, done, active FROM tk_cards
         WHERE board = ? AND arch IS NULL AND tpl = 0 AND mirror IS NULL AND (done = 0 OR active > ?)
         ORDER BY active DESC LIMIT 600`,
        board,
        this.h.now() - 45 * 86_400_000,
      )
      .toArray()
      .filter((c) => lists.has(c.list))
      .map((c) => ({
        id: c.id,
        title: c.title,
        who: who.get(c.id) ?? [],
        stage: c.done ? 'done' : (lists.get(c.list) ?? ''),
        due: c.due,
        active: c.active,
      }));
  }

  // ── who may see and do what ──────────────────────────────────────────────────────────────────────────────────

  /** People of the board who were in the meeting, or are in its room now. */
  private mayOpen(p: PlanRow, uid: string): boolean {
    return (
      !!this.h.boards().role(p.board, uid) &&
      (parse<string[]>(p.people, []).includes(uid) || this.h.inRoom(p.room).includes(uid))
    );
  }

  private changed(p: PlanRow) {
    const took = parse<string[]>(p.people, []).filter((u) => this.h.boards().role(p.board, u));
    this.h.tell(p.room, [...new Set([...this.h.inRoom(p.room), ...took])]);
  }

  handle(uid: string, m: MeetPlanRequest): MeetPlanInfo | MeetPlan | MeetPlanError {
    if (m.action === 'get' || m.action === 'apply' || m.action === 'undo') {
      const p = this.row(m.plan);
      const b = p && this.h.boards().board(p.board);
      if (!p || !b || !this.mayOpen(p, uid)) return 'no_plan';
      if (m.action === 'get') return this.view(p, b);
      if (p.state !== 'ready' && p.state !== 'done') return 'plan_busy';
      if (b.closed) return 'board_closed';
      const error = m.action === 'apply' ? this.apply(p, m.items, uid) : this.undo(p, m.n, uid);
      if (typeof error === 'string') return error;
      const now = this.row(p.id)!;
      this.changed(now);
      return this.view(now, b);
    }
    if (!this.h.isRoom(m.room)) return 'not_allowed';
    if (m.action === 'info') return this.info(m.room, uid, m.who);
    if (!this.h.isHere(m.room, uid, m.sid)) return 'not_in_room';
    const boards = this.h.boards();
    const old = this.sql.exec<LinkRow>('SELECT * FROM meet_links WHERE room = ?', m.room).toArray()[0];
    // somebody else's link is theirs to change, as long as its board is in use
    const linked = old && boards.board(old.board);
    if (linked && !linked.closed && !boards.role(linked.id, uid)) return 'not_board_member';
    if (m.action === 'unlink') {
      if (!old) return 'no_link';
      this.sql.exec('DELETE FROM meet_links WHERE room = ?', m.room);
    } else if (m.action === 'link') {
      const b = boards.board(m.board);
      const role = b ? boards.role(b.id, uid) : null;
      if (!b || !role || b.tpl) return 'not_board_member';
      if (b.closed) return 'board_closed';
      if (m.mode === 'auto' && role !== 'admin') return 'not_board_admin';
      this.sql.exec(
        `INSERT INTO meet_links(room, board, mode, by, at, upto) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(room) DO UPDATE SET board = excluded.board, mode = excluded.mode, by = excluded.by, at = excluded.at,
           upto = MAX(upto, excluded.upto)`,
        m.room,
        m.board,
        m.mode,
        uid,
        this.h.now(),
        // a room that was linked before does not hear the same meeting twice on the same board
        Math.max(
          old ? 0 : this.before(m.room, uid),
          this.sql
            .exec<{ n: number }>(
              "SELECT COALESCE(MAX(last), 0) AS n FROM meet_plans WHERE room = ? AND board = ? AND state != 'fail'",
              m.room,
              m.board,
            )
            .one().n,
        ),
      );
    } else {
      const l = this.link(m.room);
      if (!l) return 'no_link';
      if (
        this.sql
          .exec("SELECT 1 FROM meet_plans WHERE room = ? AND state IN ('wait', 'run') AND tries = 0", m.room)
          .toArray().length
      )
        return 'plan_busy';
      const waiting = this.sql
        .exec<{ id: number }>("SELECT id FROM meet_plans WHERE room = ? AND state = 'wait' LIMIT 1", m.room)
        .toArray()[0];
      const id = waiting?.id ?? this.start(l);
      if (!id) return 'no_speech';
      this.go(id);
    }
    this.h.tell(m.room, this.h.inRoom(m.room));
    return this.info(m.room, uid);
  }

  private info(room: string, uid: string, who?: string): MeetPlanInfo {
    const boards = this.h.boards();
    const l = this.link(room);
    const b = l && boards.board(l.board);
    const role = b ? boards.role(b.id, uid) : null;
    const now = this.h.now();
    return {
      on: !!this.h.service(),
      link:
        l && b
          ? {
              mode: this.modeOf(l, b),
              ...(boards.sees(b, uid) ? { board: { id: b.id, name: b.name, color: b.color } } : {}),
              mine: !!role,
            }
          : null,
      boards: boards.meetingTargets(uid).map(({ id, name }) => ({
        id,
        name,
        color: boards.board(id)?.color ?? '',
        admin: boards.role(id, uid) === 'admin',
      })),
      plans: this.sql
        .exec<PlanRow>(
          'SELECT * FROM meet_plans WHERE room = ? AND at > ? ORDER BY id DESC LIMIT 12',
          room,
          now - STRIP_MS,
        )
        .toArray()
        .filter((p) => this.mayOpen(p, uid))
        .slice(0, 5)
        .map((p) => this.head(p)),
      ...(who && b && boards.sees(b, uid) ? { cards: this.cardsOf(b.id, who) } : {}),
    };
  }

  /** The open cards of the person who is speaking. */
  private cardsOf(board: number, uid: string): MeetCardLine[] {
    const lists = new Map(
      this.h
        .boards()
        .lists(board)
        .map((l) => [l.id, l]),
    );
    const order: TkStage[] = ['doing', 'review', 'todo', '', 'backlog'];
    return this.sql
      .exec<{ id: number; title: string; list: number; due: string }>(
        `SELECT c.id, c.title, c.list, c.due FROM tk_cards c JOIN tk_card_members m ON m.card = c.id AND m.uid = ?
         WHERE c.board = ? AND c.arch IS NULL AND c.tpl = 0 AND c.done = 0 ORDER BY c.due = '', c.due, c.active DESC LIMIT 60`,
        uid,
        board,
      )
      .toArray()
      .flatMap((c) => {
        const list = lists.get(c.list);
        return list ? [{ id: c.id, title: c.title, stage: stageOf(list), list: list.name, due: c.due }] : [];
      })
      .filter((c) => c.stage !== 'done')
      .sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage))
      .slice(0, 8);
  }

  private head(p: PlanRow): MeetPlanHead {
    const items = parse<Item[]>(p.items, []);
    const shown = p.state === 'ready' || p.state === 'done';
    const open = shown ? items.filter((i) => i.state === 'open') : [];
    return {
      id: p.id,
      state: p.state,
      mode: p.mode,
      board: p.board,
      since: p.since,
      until: p.until,
      at: p.at,
      open: open.length,
      on: shown ? items.filter((i) => i.state === 'on').length : 0,
      check: open.filter((i) => i.why.length).length,
      ...(p.partial ? { partial: true } : {}),
      ...(p.state === 'wait' && p.tries ? { again: true } : {}),
    };
  }

  private view(p: PlanRow, b: BoardRow): MeetPlan {
    const boards = this.h.boards();
    const head = this.head(p);
    const items = head.state === 'ready' || head.state === 'done' ? parse<Item[]>(p.items, []) : [];
    const names = new Map(this.h.people().map((x) => [x.uid, x.name]));
    const ids = [...new Set(items.flatMap((i) => i.ids))];
    const clips = new Map<number, Clip>();
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      for (const c of this.sql.exec<Clip>(
        `SELECT id, uid, text, at FROM meeting_speech WHERE room = ? AND id IN (${part.map(() => '?').join(',')})`,
        p.room,
        ...part,
      ))
        clips.set(c.id, c);
    }
    return {
      ...head,
      room: p.room,
      roomName: this.h.roomName(p.room),
      boardName: b.name,
      boardColor: b.color,
      lists: boards.lists(b.id).map((l) => ({ id: l.id, name: l.name, stage: stageOf(l) })),
      members: boards.members(b.id).flatMap((x) => (names.has(x.uid) ? [{ uid: x.uid, name: names.get(x.uid)! }] : [])),
      cards: this.cards(b.id)
        .filter((c) => c.stage !== 'done')
        .slice(0, 300)
        .map(({ id, title }) => ({ id, title })),
      items: items.map((i): MeetPlanItem => {
        // a card the line itself made was nowhere before
        const from = i.op === 'new' ? undefined : (i.was ?? (i.card > 0 ? this.where(i.card, b.id) : undefined));
        const like = i.like ? boards.cardRow(i.like) : undefined;
        // a card that went to another board keeps the title it had here
        const card = i.op !== 'new' && i.card > 0 ? boards.cardRow(i.card) : undefined;
        return {
          n: i.n,
          op: i.op,
          ...(i.card > 0 && (i.op !== 'new' || i.state === 'on') ? { card: i.card } : {}),
          title: card?.board === b.id ? card.title : i.title,
          text: i.text,
          uid: i.uid,
          who: i.who,
          ...(i.call ? { call: i.call } : {}),
          ...(i.due ? { due: i.due } : {}),
          ...(i.said ? { said: i.said } : {}),
          ...(from ? { from } : {}),
          ...(i.stage ? { stage: i.stage } : {}),
          ...(like && like.board === b.id ? { like: { card: like.id, title: like.title } } : {}),
          sure: !i.why.length,
          ...(i.why.length ? { why: i.why } : {}),
          state: i.state,
          ...(i.kept ? { kept: true } : {}),
          heard: i.ids.flatMap((id) => {
            const c = clips.get(id);
            return c ? [{ at: c.at, uid: c.uid, text: c.text }] : [];
          }),
        };
      }),
    };
  }

  /** Where a card of this board is now; nothing when it was put away. */
  private where(card: number, board: number): MeetPlanItem['from'] {
    const boards = this.h.boards();
    const c = boards.cardRow(card);
    if (!c || c.arch || c.board !== board) return;
    const list = boards.list(c.list);
    return {
      stage: c.done ? 'done' : list ? stageOf(list) : '',
      list: list?.name ?? '',
      who: this.sql
        .exec<{ uid: string }>('SELECT uid FROM tk_card_members WHERE card = ?', card)
        .toArray()
        .map((r) => r.uid),
      due: c.due,
    };
  }

  // ── onto the board, and back ─────────────────────────────────────────────────────────────────────────────────

  /** Apply the chosen lines (and forget the ones left out). `by` is '' when nobody asked: the room's own setting. */
  private apply(p: PlanRow, choices: MeetChoice[], by: string): MeetPlanError | undefined {
    const boards = this.h.boards();
    const items = parse<Item[]>(p.items, []);
    const members = new Set(boards.members(p.board).map((m) => m.uid));
    const names = new Map(this.h.people().map((x) => [x.uid, x.name]));
    const lines: [Item, Line][] = [];
    const joining = new Set<string>();
    for (const c of choices) {
      const i = items.find((x) => x.n === c.n);
      if (!i || i.state === 'on' || lines.some(([x]) => x === i)) continue;
      if (!c.on) {
        if (i.state === 'open') i.state = 'off';
        continue;
      }
      const who = [...new Set(c.who ?? i.who)].filter((u) => names.has(u));
      for (const u of who) if (!members.has(u)) joining.add(u);
      // taken back, but its card stayed because somebody went on with it: the line is about that card then
      const stayed = i.op === 'new' && i.card > 0 ? boards.cardRow(i.card) : undefined;
      const here = (x: typeof stayed) => (x && !x.arch && x.board === p.board ? x : undefined);
      const target = here(c.card ? boards.cardRow(c.card) : stayed);
      if (c.card && !target) return 'no_plan';
      if (c.title && i.op === 'new') i.title = c.title;
      if (c.text) i.text = c.text;
      if (c.due !== undefined) {
        if (c.due) i.due = c.due;
        else delete i.due;
      }
      if (c.stage) i.stage = c.stage;
      i.who = who;
      if (target) {
        // "this is about that card": a new task becomes work on the card that is there
        if (i.op === 'new') {
          i.op = who.length ? 'assign' : i.due && i.due !== target.due ? 'due' : 'progress';
          if (!c.stage) delete i.stage;
        }
        i.card = target.id;
        i.title = target.title;
        delete i.drop;
        if (i.op !== 'progress' && i.op !== 'done' && i.op !== 'reopen') delete i.stage;
      }
      lines.push([i, this.line(p, i, names)]);
    }
    const admin = by && boards.role(p.board, by) === 'admin';
    if (joining.size && !admin) return 'not_board_admin';
    if (!roomFor(boards, p.board, lines.filter(([i]) => i.op === 'new').length)) return 'board_full';
    if (lines.length)
      boards.act(p.board, TK_MEET_UID, (o) => {
        for (const u of joining) {
          this.sql.exec(
            "INSERT OR IGNORE INTO tk_members(board, uid, role, at) VALUES (?, ?, 'member', ?)",
            p.board,
            u,
            this.h.now(),
          );
          boards.log(p.board, null, by, 'member.add', { uid: u, role: 'member' });
          o.lists = true;
        }
        for (const [i, line] of lines) {
          // people hear of work they were given; nobody needs a notice of what they said or approved themselves
          o.quiet = new Set([
            TK_MEET_UID,
            ...(by ? [by] : []),
            ...(line.op === 'new' || line.op === 'assign' || line.op === 'help' ? [] : [i.uid]),
          ]);
          const was = i.card > 0 ? this.where(i.card, p.board) : undefined;
          const undo = putLine(boards, o, line);
          if (!undo) {
            i.state = 'off';
            continue;
          }
          i.state = 'on';
          i.undo = undo;
          i.card = undo.card;
          delete i.kept;
          if (was) i.was = was;
        }
        this.save(p, items);
      });
    else this.save(p, items);
    if (joining.size) boards.tell(p.board, { v: 1, t: 'tk.members', board: p.board, members: boards.members(p.board) });
    if (lines.length) this.h.moved();
  }

  private line(p: PlanRow, i: Item, names: Map<string, string>): Line {
    const when = `${thaiDay(dayKey(i.at))} ${bangkokClock(i.at)} น.`;
    const place = `จากประชุม ${this.h.roomName(p.room)} · ${when}`;
    const speakers = this.sql
      .exec<{ uid: string }>(
        `SELECT DISTINCT uid FROM meeting_speech WHERE id IN (${
          i.ids
            .slice(0, 90)
            .map(() => '?')
            .join(',') || 'NULL'
        })`,
        ...i.ids.slice(0, 90),
      )
      .toArray()
      .map((r) => r.uid);
    const teller = names.get(i.uid);
    return {
      op: i.op,
      card: i.card,
      title: i.title,
      text: i.text,
      who: i.who,
      drop: i.drop ?? [],
      ...(i.due ? { due: i.due } : {}),
      ...(i.stage ? { stage: i.stage } : {}),
      source: i.op === 'new' || !teller ? place : `${place} · ${teller}`,
      names: [i.uid, ...i.who, ...speakers],
    };
  }

  private undo(p: PlanRow, n: number | undefined, by: string): MeetPlanError | undefined {
    const items = parse<Item[]>(p.items, []);
    const back = items.filter((i) => i.state === 'on' && i.undo && (n === undefined || i.n === n)).reverse();
    if (!back.length) return;
    const boards = this.h.boards();
    boards.act(p.board, TK_MEET_UID, (o) => {
      o.quiet.add(by);
      for (const i of back) {
        const undo = i.undo!;
        // taking work back is quiet for the person who had it: their card is simply gone again
        for (const u of i.who) o.quiet.add(u);
        const kept = takeBack(boards, o, undo);
        i.state = 'undone';
        if (kept) i.kept = true;
        delete i.undo;
        delete i.was;
        if (undo.made !== undefined && !kept) i.card = 0;
      }
      this.save(p, items);
    });
    this.h.moved();
  }

  private save(p: PlanRow, items: Item[]) {
    this.sql.exec(
      'UPDATE meet_plans SET items = ?, state = ? WHERE id = ?',
      JSON.stringify(items),
      items.some((i) => i.state === 'open') ? 'ready' : 'done',
      p.id,
    );
  }

  // ── forgetting ───────────────────────────────────────────────────────────────────────────────────────────────

  /** Somebody left the house: no plan proposes work for them any more. */
  gone(uid: string) {
    this.partings++;
    this.sql.exec("UPDATE meet_links SET by = '' WHERE by = ?", uid);
    this.each(uid, false, (i) => {
      if (!i.who.includes(uid)) return i;
      const who = i.who.filter((u) => u !== uid);
      return { ...i, who, why: who.length || i.why.includes('nobody') ? i.why : [...i.why, 'nobody'] };
    });
  }

  /** "Forget me": every line by or about this person, their part in the meeting, and the comments with their words. */
  forget(uid: string) {
    this.partings++;
    this.sql.exec("UPDATE meet_links SET by = '' WHERE by = ?", uid);
    for (const l of this.sql.exec<LinkRow>('SELECT * FROM meet_links WHERE seen LIKE ?', `%"${uid}"%`).toArray())
      this.sql.exec(
        'UPDATE meet_links SET seen = ? WHERE room = ?',
        JSON.stringify(parse<string[]>(l.seen, []).filter((u) => u !== uid)),
        l.room,
      );
    this.each(uid, true, (i) =>
      i.uid === uid || i.who.includes(uid) || i.drop?.includes(uid) || i.was?.who.includes(uid) ? null : i,
    );
    const boards = this.h.boards();
    const said = this.sql
      .exec<{ id: number; card: number }>(
        'SELECT c.id, c.card FROM meet_said s JOIN tk_comments c ON c.id = s.comment WHERE s.uid = ? AND c.uid = ?',
        uid,
        TK_MEET_UID,
      )
      .toArray();
    this.h.tx(() => {
      for (const c of said) {
        this.sql.exec('DELETE FROM tk_reacts WHERE comment = ?', c.id);
        this.sql.exec('DELETE FROM tk_comments WHERE id = ?', c.id);
        this.sql.exec('DELETE FROM meet_said WHERE comment = ?', c.id);
      }
      this.sql.exec('DELETE FROM meet_said WHERE uid = ?', uid);
    });
    for (const card of new Set(said.map((c) => c.card))) boards.sendCard(card);
  }

  /** `over`: their words go too, so a plan that is still being read starts at the beginning of what is left. */
  private each(uid: string, over: boolean, change: (i: Item) => Item | null) {
    for (const p of this.sql
      .exec<PlanRow>('SELECT * FROM meet_plans WHERE items LIKE ?1 OR people LIKE ?1', `%"${uid}"%`)
      .toArray()) {
      const reading = p.state === 'wait' || p.state === 'run';
      const again = reading && over;
      // a line keeps its number: whoever has the plan open chooses by it
      const items = again
        ? []
        : parse<Item[]>(p.items, [])
            .map(change)
            .filter((i) => i !== null);
      this.sql.exec(
        'UPDATE meet_plans SET items = ?, people = ?, pos = ?, state = ? WHERE id = ?',
        JSON.stringify(items),
        JSON.stringify(parse<string[]>(p.people, []).filter((u) => u !== uid)),
        again ? 0 : p.pos,
        reading || p.state === 'fail'
          ? p.state
          : !items.length
            ? 'empty'
            : items.some((i) => i.state === 'open')
              ? 'ready'
              : 'done',
        p.id,
      );
      this.changed(this.row(p.id)!);
    }
  }

  /** The room is gone for good. */
  dropRoom(room: string) {
    this.sql.exec('DELETE FROM meet_links WHERE room = ?', room);
    this.sql.exec('DELETE FROM meet_plans WHERE room = ?', room);
  }
}

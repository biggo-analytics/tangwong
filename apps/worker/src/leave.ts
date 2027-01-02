import {
  type CalLeave,
  LV_BACK_DAYS,
  LV_CSV_COLS,
  LV_DAY_MINS,
  LV_GROUPS_MAX,
  LV_HOLIDAYS_MAX,
  LV_NOTICES_KEPT,
  LV_REMIND,
  LV_REMIND_TIMES,
  LV_REQ_YEAR_MAX,
  LV_WAIT_MAX,
  LV_WEEK,
  type LvAct,
  type LvAction,
  type LvAdj,
  type LvAsk,
  type LvAway,
  type LvCard,
  type LvCfg,
  type LvCsvCol,
  type LvDetail,
  type LvFile,
  type LvGroup,
  type LvHoliday,
  type LvLog,
  type LvMate,
  type LvNotice,
  type LvNoticeKind,
  type LvNoticeMore,
  type LvPay,
  type LvPerson,
  type LvReq,
  type LvRoute,
  type LvSpan,
  type LvState,
  type LvStatus,
  type LvStep,
  type LvType,
  type LvYearStart,
  leaveView,
  lvCsvCell,
  lvDayNumber,
  lvPeriod,
  lvPeriodRange,
  type Perm,
  type SpaceClientMsg,
  type SpaceServerMsg,
} from '@tangwong/protocol';
import { TH_HOLIDAYS } from '@tangwong/protocol/holidays';
import type { HouseDraft } from './house-mail';
import { LeaveFiles } from './leave-files';
import {
  type Barrier,
  type LeaveEvent,
  type LeaveState,
  leaveBarrier,
  leaveCarry,
  leaveClash,
  leaveMinutes,
  leaveRemind,
  leaveReturn,
  leaveStep,
  type WorkDays,
  workDays,
} from './leave-rust';
import {
  type LeaveFacts,
  leaveMail,
  leaveWhat,
  noticeText,
  PAY_TEXT,
  standWords,
  waitingMail,
  waitingText,
} from './leave-words';

/*
 * Leave requests (ADR 0043, ADR 0056): types, approval steps, teams, requests and notices in SpaceDO's SQLite, with the
 * handlers here and only a small host interface into SpaceDO. Who sees a request is decided by one function,
 * `leaveView` in the protocol package, so a new rule is one more line there. Counting days, the way a request goes and
 * when somebody is reminded are computed in Rust (`leave-rust.ts`); the words are in `leave-words.ts`.
 */

export type LeaveMsg = Extract<SpaceClientMsg, { t: 'lv' }>;
type Sql = SqlStorage;

export interface LeavePeer {
  ws: WebSocket;
  uid: string;
  /** This socket asked for the leave view, so it hears about changes. */
  lv?: boolean;
}

export interface LeaveHost {
  sql: Sql;
  tx<T>(fn: () => T): T;
  now(): number;
  /** Today in Bangkok, `YYYY-MM-DD`. */
  today(): string;
  /** An active member of the house (not banned, not gone). */
  member(uid: string): { name: string } | undefined;
  members(): string[];
  ownerUid(): string;
  perms(uid: string): ReadonlySet<Perm>;
  /** The permissions of a role, or undefined when there is no such role. */
  rolePerms(id: string): readonly Perm[] | undefined;
  roleHolders(id: string): string[];
  peers(): LeavePeer[];
  subscribe(ws: WebSocket): void;
  send(ws: WebSocket, msg: SpaceServerMsg): void;
  /** A push to people who are not in the house right now. Short, with no reason in it. */
  push(uids: string[], actor: string, key: string, body: string): void;
  /** A notice by e-mail for whoever takes mail about leave. `query` is what the button opens in this house. */
  mail(uids: string[], draft: Omit<HouseDraft, 'action'>, action: { label: string; query: string }): void;
  /** The next reminder or a waiting upload may have moved: look at the alarm again. */
  wake(): void;
  /** The weekdays the house works or its holidays changed. The calendar counts by them too (ADR 0057). */
  days(): void;
  /** What the calendar shows the whole house of approved leave. */
  shown(): CalLeave;
  /** Bytes of documents have to leave FileDO. */
  filesGone(): void;
  /** A chat room that may hold cards (it exists, and is not a private group). With `uid`, that person may also read it. */
  roomOk(ch: number, uid?: string): boolean;
  /** Post (`chat` null) or change the card of a request in a room; returns the chat row id. */
  card(ch: number, chat: number | null, text: string, card: LvCard, at: number): number;
  cardGone(ch: number, chat: number): void;
}

type ReqRow = {
  id: number;
  uid: string;
  type: number;
  from_d: string;
  to_d: string;
  part: LvReq['part'];
  t1: string;
  t2: string;
  mins: number;
  reason: string;
  status: LvStatus;
  step: number;
  approvers: string;
  /** Per step: does being in it need "อนุมัติการลา" (a team head, a role or a named person), or not (the owner). */
  need: string;
  by: string;
  note: string;
  at: number;
  decided: number | null;
  auto: number;
  ch: number | null;
  chat: number | null;
  no: string;
  /** The kind of each step, beside its people. */
  kinds: string;
  filer: string;
  cover: string;
  /** Sent back, or asked to be cancelled after it began: {by, at, note} as JSON, or empty. */
  back: string;
  undo: string;
  /** Since when it waits where it stands, how often that was brought up, and when it will be again. */
  asked: number;
  nudged: number;
  remind: number | null;
};
type TypeRow = Omit<LvType, 'hourly' | 'every' | 'pay' | 'back'> & {
  hourly: number;
  every: number;
  pay: LvPay | '';
  back: number | null;
};
/** The operations on one request that is there. */
type Act = 'decide' | 'back' | 'bulk' | 'undo' | 'cancel' | 'keep' | 'edit' | 'nudge' | 'file' | 'file.del';
/** What somebody asks for: a new request, or a changed one. */
type Wish = Omit<Extract<LvAction, { op: 'edit' }>, 'op' | 'id'>;
type Asked = { by: string; at: number; note: string };
/** Leave as the calendar shows it, without its reason. */
export interface LeaveSpan {
  uid: string;
  type: string;
  from: string;
  to: string;
  part: LvReq['part'];
  t1: string;
  t2: string;
  /** The number of the request, where the one who looks may open it. */
  req?: number;
  /** Nobody has agreed to it yet. `back`: it was sent back to be changed. */
  wait?: true | 'back';
}
/** `note`: whether the one who did it left a message for them. */
type Told = { more?: LvNoticeMore; note?: string };
/** A request that somebody hears about again this morning. */
type Call = { req: number; more: LvNoticeMore };

const STATUS_TEXT: Record<LvStatus, string> = {
  wait: 'รออนุมัติ',
  ok: 'อนุมัติแล้ว',
  no: 'ไม่อนุมัติ',
  cancelled: 'ยกเลิกแล้ว',
};
/** Until this was asked for (ADR 0058), the annual leave of a new house could only be taken in days and halves. */
const WHOLE_DAYS = 'ลาพักร้อน';
/** A sick note may be asked for from the third day on. Everything here can be changed by the house. */
const DEFAULT_TYPES: readonly Omit<LvType, 'id'>[] = [
  { name: WHOLE_DAYS, days: 6, mode: 'approve', advance: 3, hourly: true, pay: 'full' },
  { name: 'ลาป่วย', days: 30, mode: 'auto', advance: 0, hourly: true, pay: 'full', doc: 3 },
  { name: 'ลากิจ', days: 3, mode: 'approve', advance: 1, hourly: true, pay: 'full' },
];
/** What an erased person is called from then on: no member has this id. */
const ERASED = '?';
/** No first day of leave to be in time for. */
const LONG_AGO = '1970-01-01';
const BARRIERS: Record<Barrier, string> = { late: 'lv_advance', past: 'lv_past', far: 'lv_far', long: 'lv_long' };
const thaiDay = (at: number) => new Date(at + 25_200_000).toISOString().slice(0, 10);

function parse<T>(json: string, fallback: T): T {
  try {
    return json ? (JSON.parse(json) as T) : fallback;
  } catch {
    return fallback;
  }
}
const stateOf = (r: ReqRow): LeaveState =>
  r.status === 'wait' && r.back ? 'back' : r.status === 'ok' && r.undo ? 'undo' : r.status;
const spanOf = (r: ReqRow): LvSpan => ({ from: r.from_d, to: r.to_d, part: r.part, t1: r.t1, t2: r.t2 });

export class LeaveForms {
  readonly files: LeaveFiles;
  constructor(private readonly h: LeaveHost) {
    this.files = new LeaveFiles(
      h.sql,
      () => h.now(),
      () => h.filesGone(),
    );
  }

  private get sql() {
    return this.h.sql;
  }
  private nameOf(uid: string): string {
    return uid ? (this.h.member(uid)?.name ?? 'อดีตสมาชิก') : '';
  }

  // ── settings ──────────────────────────────────────────────────────────────────────────────────────────────

  private kv(k: string): string | undefined {
    return this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v;
  }
  private setKv(k: string, value: string | undefined) {
    if (value === undefined) this.sql.exec('DELETE FROM kv WHERE k = ?', k);
    else this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', k, value);
  }

  private types(): LvType[] {
    return this.sql
      .exec<TypeRow>(
        'SELECT id, name, days, mode, advance, hourly, pay, doc, run, back, every FROM lv_types ORDER BY pos, id',
      )
      .toArray()
      .map(({ pay, back, ...r }) => ({
        ...r,
        hourly: !!r.hourly,
        every: !!r.every,
        back: back ?? LV_BACK_DAYS,
        ...(pay && { pay }),
      }));
  }
  private steps(): LvStep[] {
    return this.sql
      .exec<{ kind: LvStep['kind']; ref: string }>('SELECT kind, ref FROM lv_steps ORDER BY pos')
      .toArray()
      .map((r) => (r.ref ? { kind: r.kind, ref: r.ref } : { kind: r.kind }));
  }
  private cfg(): LvCfg {
    const room = Number(this.kv('lv:room'));
    const carry = Number(this.kv('lv:carry'));
    return {
      on: this.kv('lv:on') === '1',
      types: this.types(),
      steps: this.steps(),
      room: room > 0 ? room : null,
      yearStart: this.yearStart(),
      carry: carry > 0 ? carry : null,
      week: this.week(),
      remind: this.remindDays(),
      rise: this.riseDays(),
    };
  }
  /** The weekdays this house works. */
  private week(): number[] {
    const saved = [...(this.kv('lv:week') ?? '')].map(Number);
    return saved.length ? saved : [...LV_WEEK];
  }
  private remindDays(): number {
    return Number(this.kv('lv:remind') ?? LV_REMIND);
  }
  private riseDays(): number {
    return Number(this.kv('lv:rise') ?? 0);
  }
  /** The days this house works, for the rules in Rust. */
  private days(): WorkDays {
    return workDays(
      this.week(),
      this.holidays().map((h) => h.day),
    );
  }
  private yearStart(): LvYearStart {
    return this.kv('lv:ys') === '10-01' ? '10-01' : '01-01';
  }
  /** The period (year of days) a date falls in, by the house's year start. */
  private period(date: string): number {
    return lvPeriod(date, this.yearStart());
  }
  private holidays(): LvHoliday[] {
    return this.sql
      .exec<{ day: string; name: string }>('SELECT day, name FROM lv_holidays ORDER BY day')
      .toArray()
      .map((r): LvHoliday => ({ day: r.day, name: r.name }));
  }
  /**
   * A house that has set no holiday in a year gets the public ones of that year, once. Each of them can be taken out
   * again, so a house that works on such a day only has to say so.
   */
  private fillHolidays() {
    const year = Number(this.h.today().slice(0, 4));
    let added = false;
    for (const y of [year, year + 1]) {
      const list = TH_HOLIDAYS[y];
      if (!list || this.kv(`lv:hol:${y}`)) continue;
      this.h.tx(() => {
        this.setKv(`lv:hol:${y}`, '1');
        const have = this.holidays();
        if (have.some((h) => h.day.startsWith(`${y}-`)) || have.length + list.length > LV_HOLIDAYS_MAX) return;
        for (const h of list) this.sql.exec('INSERT INTO lv_holidays(day, name) VALUES (?, ?)', h.day, h.name);
        added = true;
      });
    }
    if (added) this.h.days();
  }

  /** The holidays between two days, for what only has to leave them out. */
  holidaysIn(from: string, to: string): string[] {
    this.fillHolidays();
    return this.sql
      .exec<{ day: string }>('SELECT day FROM lv_holidays WHERE day BETWEEN ? AND ? ORDER BY day', from, to)
      .toArray()
      .map((r) => r.day);
  }

  /** The weekdays the house works, and its holidays with those of a new year (for the calendar, ADR 0057). */
  workDays(): { week: number[]; holidays: LvHoliday[] } {
    this.fillHolidays();
    return { week: this.week(), holidays: this.holidays() };
  }
  /** A request as the calendar has it: who is away and when, and never why. */
  private spanRow(names: ReadonlyMap<number, string>, r: ReqRow) {
    return {
      uid: r.uid,
      type: names.get(r.type) ?? 'ลา',
      from: r.from_d,
      to: r.to_d,
      part: r.part,
      t1: r.t1,
      t2: r.t2,
    };
  }
  private typeNames(): ReadonlyMap<number, string> {
    return new Map(this.types().map((t) => [t.id, t.name]));
  }
  /**
   * Approved leave in a range of days, without its reason. With a viewer, what that person may open has its number; with
   * `only` the rest is left out.
   */
  approved(from: string, to: string, viewer?: string, only = false): LeaveSpan[] {
    const names = this.typeNames();
    const perms = viewer === undefined ? undefined : this.h.perms(viewer);
    return this.allOk(from, to).flatMap((r) => {
      const sees = viewer !== undefined && this.sees(r, viewer, perms) !== 'none';
      if (only && !sees) return [];
      const opens = sees || (viewer !== undefined && r.cover === viewer);
      return [{ ...this.spanRow(names, r), ...(opens && { req: r.id }) }];
    });
  }
  /** Leave in a range of days that nobody has agreed to yet: what this person asked for, and what waits for them. */
  asked(from: string, to: string, uid: string): LeaveSpan[] {
    if (this.kv('lv:on') !== '1') return [];
    const names = this.typeNames();
    const mine = this.sql
      .exec<ReqRow>("SELECT * FROM lv_reqs WHERE uid = ? AND status = 'wait' ORDER BY from_d, id", uid)
      .toArray();
    return [...mine, ...this.inbox(uid).wait]
      .filter((r) => r.from_d <= to && r.to_d >= from)
      .map((r) => ({ ...this.spanRow(names, r), req: r.id, wait: r.back ? ('back' as const) : true }));
  }
  private adjDays(uid: string, type: number, period: number): number {
    const r = this.sql
      .exec<{ days: number }>('SELECT days FROM lv_adj WHERE uid = ? AND type = ? AND period = ?', uid, type, period)
      .toArray()[0];
    return r?.days ?? 0;
  }
  /**
   * Minutes added to a type's days in a period: this person's adjustment, and the days left of the period before
   * that carry over (up to the limit the house set; only the one period before, never a chain).
   */
  private extra(uid: string, t: LvType, period: number): number {
    const mins = this.adjDays(uid, t.id, period) * LV_DAY_MINS;
    const carry = Number(this.kv('lv:carry'));
    if (!(carry > 0)) return mins;
    const prev = this.used(uid, period - 1)[t.id];
    return mins + leaveCarry(t.days, this.adjDays(uid, t.id, period - 1), (prev?.used ?? 0) + (prev?.wait ?? 0), carry);
  }

  /**
   * The first time anyone looks, a house that never set the form up gets the usual three types and a lead step. A house
   * from before gets leave by the hour for its annual leave as well, once: it can be switched off again.
   */
  private seed() {
    if (this.kv('lv:hours')) return;
    this.h.tx(() => {
      if (this.kv('lv:seeded')) this.sql.exec('UPDATE lv_types SET hourly = 1 WHERE name = ?', WHOLE_DAYS);
      else {
        DEFAULT_TYPES.forEach((t, i) => {
          this.addType(t, i);
        });
        this.sql.exec("INSERT INTO lv_steps(pos, kind, ref) VALUES (0, 'lead', '')");
      }
      this.setKv('lv:seeded', '1');
      this.setKv('lv:hours', '1');
    });
  }

  private addType(t: Omit<LvType, 'id'>, pos: number) {
    this.sql.exec(
      'INSERT INTO lv_types(name, days, mode, advance, hourly, pay, doc, run, back, every, pos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      t.name,
      t.days,
      t.mode,
      t.advance,
      Number(t.hourly),
      t.pay ?? '',
      t.doc ?? 0,
      t.run ?? 0,
      t.back ?? null,
      Number(t.every ?? false),
      pos,
    );
  }

  /** The heads of the team this person is in who are still members and still hold the permission (not themselves). */
  private leads(uid: string): string[] {
    return this.sql
      .exec<{ uid: string }>(
        'SELECT h.uid FROM lv_group_members m JOIN lv_heads h ON h.grp = m.grp WHERE m.uid = ? ORDER BY h.uid',
        uid,
      )
      .toArray()
      .map((r) => r.uid)
      .filter((u) => u !== uid && this.h.member(u) && this.h.perms(u).has('leave.approve'));
  }

  private groups(): LvGroup[] {
    return this.sql
      .exec<{ id: number; name: string }>('SELECT id, name FROM lv_groups ORDER BY id')
      .toArray()
      .map((g) => {
        const heads = this.sql
          .exec<{ uid: string }>('SELECT uid FROM lv_heads WHERE grp = ? ORDER BY uid', g.id)
          .toArray()
          .map((m) => m.uid);
        return { ...g, heads, head: heads[0] ?? null };
      })
      .map((g) => ({
        id: g.id,
        name: g.name,
        head: g.head,
        heads: g.heads,
        members: this.sql
          .exec<{ uid: string }>('SELECT uid FROM lv_group_members WHERE grp = ?', g.id)
          .toArray()
          .map((m) => m.uid),
      }));
  }

  // ── who approves ──────────────────────────────────────────────────────────────────────────────────────────

  /** The people of each approval step for `uid` right now; the list is stored with the request. */
  private resolve(uid: string): { lists: string[][]; need: boolean[]; kinds: LvStep['kind'][] } {
    const out: string[][] = [];
    const need: boolean[] = [];
    const kinds: LvStep['kind'][] = [];
    for (const s of this.steps()) {
      let list: string[] = [];
      if (s.kind === 'lead') {
        list = this.leads(uid);
      } else if (s.kind === 'owner') list = [this.h.ownerUid()];
      else if (s.kind === 'role')
        list = this.h.roleHolders(s.ref ?? '').filter((u) => this.h.perms(u).has('leave.approve'));
      else if (s.ref && this.h.perms(s.ref).has('leave.approve')) list = [s.ref];
      list = [...new Set(list)].filter((u) => u !== uid && this.h.member(u));
      if (list.length) {
        out.push(list);
        need.push(s.kind !== 'owner');
        kinds.push(s.kind);
      }
    }
    return { lists: out, need, kinds };
  }

  /** The owner in the place of a step that nobody is left in; nobody at all when it is their own request. */
  private owners(uid: string): { lists: string[][]; need: boolean[]; kinds: LvStep['kind'][] } {
    const owner = this.h.ownerUid();
    return uid === owner ? { lists: [], need: [], kinds: [] } : { lists: [[owner]], need: [false], kinds: ['owner'] };
  }
  /** Who hears of leave that needs nobody's word, and reads it: the heads of the person's team, else the owner. */
  private hears(uid: string) {
    const heads = this.leads(uid);
    return heads.length ? { lists: [heads], need: [true], kinds: ['lead' as const] } : this.owners(uid);
  }
  /** Where a request goes. Without a step that has anyone in it, it is the owner's to answer. */
  private destination(uid: string, type: LvType) {
    if (type.mode === 'auto') return { status: 'ok' as LvStatus, ...this.hears(uid) };
    const steps = this.resolve(uid);
    const to = steps.lists.length ? steps : this.owners(uid);
    return { status: (to.lists.length ? 'wait' : 'ok') as LvStatus, ...to };
  }

  private mayApprove(uid: string): boolean {
    return !!this.h.member(uid) && (this.h.perms(uid).has('leave.approve') || uid === this.h.ownerUid());
  }
  /** Who may file for `who`: people who manage the form, and whoever a request of theirs goes to. */
  private mayFile(uid: string, who: string): boolean {
    if (uid === who || !this.h.member(who)) return false;
    return this.h.perms(uid).has('forms') || this.resolve(who).lists.some((l) => l.includes(uid));
  }

  private stand?: { day: string; of: Map<string, string> };
  /** Who answers in whose place today: the approver, and the one who stands in. */
  private stands(): Map<string, string> {
    const day = this.h.today();
    if (this.stand?.day !== day)
      this.stand = {
        day,
        of: new Map(
          this.sql
            .exec<{ uid: string; sub: string }>(
              'SELECT uid, sub FROM lv_subs WHERE from_d <= ? AND to_d >= ? ORDER BY uid',
              day,
              day,
            )
            .toArray()
            .map((r) => [r.uid, r.sub]),
        ),
      };
    return this.stand.of;
  }
  /** These approvers, and whoever stands in for one of them today; never the person who asked. */
  private withStands(list: string[], asker: string): string[] {
    const of = this.stands();
    if (!of.size) return list;
    const more = list.flatMap((u) => of.get(u) ?? []);
    return [...list, ...new Set(more.filter((u) => u !== asker && !list.includes(u) && this.mayApprove(u)))];
  }

  // ── views ─────────────────────────────────────────────────────────────────────────────────────────────────

  private row(id: number): ReqRow | undefined {
    return this.sql.exec<ReqRow>('SELECT * FROM lv_reqs WHERE id = ?', id).toArray()[0];
  }
  private approversOf(r: ReqRow): string[][] {
    return parse<string[][]>(r.approvers, []);
  }

  /**
   * The approvers of a request as they stand now. While somebody has to answer, a person who is no longer a member, or
   * who came in through a role or by name and has lost "อนุมัติการลา", is left out: a role taken away cuts off at once.
   */
  private live(r: ReqRow): { lists: string[][]; step: number } {
    const lists = this.approversOf(r);
    const state = stateOf(r);
    if (state !== 'wait' && state !== 'undo') return { lists, step: r.step };
    const need = parse<boolean[]>(r.need, []);
    // a step that does not need the permission is the owner's: whoever owns the house now, not who did at filing.
    // A missing mark fails closed (the permission is required).
    const owner = this.h.ownerUid();
    const now = lists.map((l, i) =>
      this.withStands(
        need[i] === false ? [owner] : l.filter((u) => this.h.member(u) && this.h.perms(u).has('leave.approve')),
        r.uid,
      ),
    );
    // a step nobody is left in (a head who lost the permission or left) is passed over; after the last, the owner
    let step = r.step;
    while (step < now.length && !now[step]?.length) step++;
    if (step >= now.length) {
      now.push(this.withStands([owner], r.uid));
      step = now.length - 1;
    }
    return { lists: now, step };
  }

  /** Whoever answered or was asked later belongs to that step from then on, so they keep seeing what it was about. */
  private withApprover(r: ReqRow, step: number, uid: string): Pick<ReqRow, 'approvers' | 'need' | 'kinds'> {
    const lists = this.approversOf(r);
    const need = parse<boolean[]>(r.need, []);
    const kinds = parse<string[]>(r.kinds, []);
    const list = lists[step];
    if (!list) {
      // the owner took the place of steps that nobody was left in
      lists[step] = [uid];
      need[step] = false;
      kinds[step] = 'owner';
    } else if (!list.includes(uid)) list.push(uid);
    return { approvers: JSON.stringify(lists), need: JSON.stringify(need), kinds: JSON.stringify(kinds) };
  }

  /**
   * How much of a request this person sees. While somebody has to answer, that goes by the approvers as they stand now;
   * afterwards by everyone who was one, for as long as they may approve. So a role taken away cuts off at once, also
   * from old reasons and documents, and the owner's step is read by whoever owns the house now.
   */
  private sees(r: ReqRow, uid: string, perms = this.h.perms(uid)): ReturnType<typeof leaveView> {
    const state = stateOf(r);
    if (state === 'wait' || state === 'undo')
      return leaveView({ uid: r.uid, approvers: this.live(r).lists }, { uid, perms });
    const owner = uid === this.h.ownerUid();
    const was =
      this.approversOf(r).some((l) => l.includes(uid)) || (owner && parse<boolean[]>(r.need, []).includes(false));
    const may = was && (owner || perms.has('leave.approve'));
    return leaveView({ uid: r.uid, approvers: may ? [[uid]] : [] }, { uid, perms });
  }

  private view(r: ReqRow, uid: string): LvReq | null {
    const { lists: approvers, step } = this.live(r);
    const how = this.sees(r, uid);
    if (how === 'none') return null;
    const full = how === 'full';
    const state = stateOf(r);
    const waits = state === 'wait' || state === 'undo' ? approvers[step] : undefined;
    const ask = (json: string): LvAsk => {
      const { by, at, note } = parse<Asked>(json, { by: ERASED, at: r.at, note: '' });
      return { by: this.nameOf(by), at, ...(note && full ? { note } : {}) };
    };
    return {
      id: r.id,
      uid: r.uid,
      name: this.nameOf(r.uid),
      type: r.type,
      from: r.from_d,
      to: r.to_d,
      part: r.part,
      ...(r.t1 ? { t1: r.t1 } : {}),
      ...(r.t2 ? { t2: r.t2 } : {}),
      mins: r.mins,
      ...(full ? { reason: r.reason } : {}),
      status: r.status,
      step,
      steps: approvers.length,
      ...(r.note && full ? { [r.status === 'no' ? 'note' : 'said']: r.note } : {}),
      at: r.at,
      ...(r.decided ? { decided: r.decided } : {}),
      ...(r.by ? { by: this.nameOf(r.by) } : {}),
      ...(r.auto ? { auto: true as const } : {}),
      mine: r.uid === uid,
      can: !!waits?.includes(uid),
      ...(full && r.uid !== uid ? this.left(r) : {}),
      ...(r.no ? { no: r.no } : {}),
      ...(r.back ? { back: ask(r.back) } : {}),
      ...(r.undo ? { undo: ask(r.undo) } : {}),
      ...(waits ? { waits } : {}),
      ...(r.filer ? { filer: this.nameOf(r.filer) } : {}),
      ...(full ? { ...(r.cover ? { cover: r.cover } : {}), ...this.papers(r) } : {}),
    };
  }

  /** How many documents a request has, and whether its type asks for one that is not there. */
  private papers(r: ReqRow): Pick<LvReq, 'files' | 'needDoc'> {
    const files = this.files.count(r.id);
    if (files) return { files };
    const from = r.status === 'no' || r.status === 'cancelled' ? 0 : (this.typeOf(r.type)?.doc ?? 0);
    return from && r.mins >= from * LV_DAY_MINS ? { needDoc: true } : {};
  }
  private typeOf(id: number): LvType | undefined {
    return this.types().find((t) => t.id === id);
  }

  /** What whoever looks after the work may see: who is away and when, not what kind of leave it is (type 0). */
  private covered(r: ReqRow, uid: string): LvReq | null {
    if (r.cover !== uid || r.status === 'wait' || r.status === 'no') return null;
    return {
      id: r.id,
      uid: r.uid,
      name: this.nameOf(r.uid),
      type: 0,
      from: r.from_d,
      to: r.to_d,
      part: r.part,
      ...(r.t1 ? { t1: r.t1 } : {}),
      ...(r.t2 ? { t2: r.t2 } : {}),
      mins: r.mins,
      status: r.status,
      step: 0,
      steps: 0,
      at: r.at,
      mine: false,
      can: false,
      cover: uid,
    };
  }

  /** Everything about one request that this person may see. */
  private detail(r: ReqRow, uid: string): LvDetail | null {
    const returns = r.part === 'full' || r.part === 'pm' ? leaveReturn(r.to_d, this.days()) : r.to_d;
    const req = this.view(r, uid);
    if (!req) {
      const covered = this.covered(r, uid);
      return covered && { req: covered, log: [], way: [], files: [], ...(returns ? { returns } : {}) };
    }
    const full = req.reason !== undefined;
    const kinds = parse<LvStep['kind'][]>(r.kinds, []);
    const need = parse<boolean[]>(r.need, []);
    const answers = full && r.uid !== uid;
    return {
      req,
      log: this.history(r).map(({ note, ...l }) => (note && full ? { ...l, note } : l)),
      way: this.live(r).lists.map((uids, i) => ({
        // a request from before the kinds were kept: only the owner's step is known for certain
        kind: kinds[i] ?? (need[i] === false ? 'owner' : 'member'),
        uids,
      })),
      files: full ? this.files.of(r.id) : [],
      ...(answers || this.h.perms(uid).has('leave.all') ? { mates: this.mates(r) } : {}),
      ...(returns ? { returns } : {}),
    };
  }

  /** What happened to it. A request from before the log was kept shows what is known about it. */
  private history(r: ReqRow): LvLog[] {
    const rows = this.sql
      .exec<{ at: number; act: LvAct; who: string; step: number | null; note: string }>(
        'SELECT at, act, who, step, note FROM lv_log WHERE req = ? ORDER BY id',
        r.id,
      )
      .toArray();
    if (!rows.length || (rows[0]?.act !== 'new' && rows[0]?.act !== 'auto')) {
      const early: typeof rows = [{ at: r.at, act: r.auto ? 'auto' : 'new', who: r.uid, step: null, note: '' }];
      if (!rows.length && r.decided && !r.auto)
        early.push({
          at: r.decided,
          act: r.status === 'cancelled' ? 'cancel' : r.status === 'no' ? 'no' : 'ok',
          who: r.status === 'cancelled' ? r.uid : r.by || ERASED,
          step: r.step,
          note: r.note,
        });
      rows.unshift(...early);
    }
    return rows.map((l) => ({
      at: l.at,
      act: l.act,
      by: this.nameOf(l.who),
      ...(l.step === null ? {} : { step: l.step }),
      ...(l.note ? { note: l.note } : {}),
    }));
  }

  /** Who else is away in the same days: the asker's team, or in a house without teams everybody. Never why. */
  private mates(r: ReqRow): LvMate[] {
    const team = this.teamOf(r.uid);
    return this.sql
      .exec<{ uid: string; from_d: string; to_d: string; part: LvReq['part']; status: LvStatus }>(
        `SELECT uid, from_d, to_d, part, status FROM lv_reqs WHERE uid <> ?1 AND status IN ('ok', 'wait')
           AND from_d <= ?2 AND to_d >= ?3
           AND (?4 = 0 OR uid IN (SELECT uid FROM lv_group_members WHERE grp = ?4))
         ORDER BY from_d, id LIMIT 50`,
        r.uid,
        r.to_d,
        r.from_d,
        team?.id ?? 0,
      )
      .toArray()
      .filter((m) => this.h.member(m.uid))
      .map((m) => ({
        uid: m.uid,
        name: this.nameOf(m.uid),
        from: m.from_d,
        to: m.to_d,
        part: m.part,
        ...(m.status === 'wait' ? { wait: true as const } : {}),
      }));
  }
  private teamOf(uid: string): { id: number; name: string } | undefined {
    return this.sql
      .exec<{ id: number; name: string }>(
        'SELECT g.id, g.name FROM lv_group_members m JOIN lv_groups g ON g.id = m.grp WHERE m.uid = ?',
        uid,
      )
      .toArray()[0];
  }

  /**
   * What is left of the requester's days of this type in the period the request starts in, in minutes, with this
   * request counted: the same sum as on their own form (year start, adjustment and days carried over). Nothing for a
   * type that has been removed.
   */
  private left(r: ReqRow): { left?: number } {
    const type = this.typeOf(r.type);
    if (!type) return {};
    const period = this.period(r.from_d);
    const spent = this.used(r.uid, period)[type.id];
    const total = type.days * LV_DAY_MINS + this.extra(r.uid, type, period);
    return { left: total - (spent?.used ?? 0) - (spent?.wait ?? 0) };
  }

  /** Where a request from `uid` would go now. */
  private route(uid: string): LvRoute[] {
    const steps = this.resolve(uid);
    const { lists, kinds } = steps.lists.length ? steps : this.owners(uid);
    return lists.map((uids, i) => ({ kind: kinds[i] as LvStep['kind'], uids }));
  }
  /** Who hears of leave that nobody had to approve. A request from before they were kept with it asks again. */
  private heard(r: ReqRow): string[] {
    const kept = this.approversOf(r)
      .flat()
      .filter((u) => this.mayApprove(u));
    return kept.length ? kept : this.hears(r.uid).lists.flat();
  }

  /**
   * Every request that somebody has to answer or change: at most LV_WAIT_MAX a member, so the list is bounded by the
   * house's members.
   */
  private waiting(): ReqRow[] {
    return this.sql
      .exec<ReqRow>("SELECT * FROM lv_reqs WHERE status = 'wait' OR (status = 'ok' AND undo <> '') ORDER BY id DESC")
      .toArray();
  }
  /** What waits for this person: new requests, and leave that has begun and whose cancelling was asked for. */
  private inbox(uid: string): Record<'wait' | 'undo', ReqRow[]> {
    const out: Record<'wait' | 'undo', ReqRow[]> = { wait: [], undo: [] };
    for (const r of this.waiting()) {
      const state = stateOf(r);
      if (state !== 'wait' && state !== 'undo') continue;
      const { lists, step } = this.live(r);
      if (lists[step]?.includes(uid)) out[state].push(r);
    }
    return out;
  }

  /** `skip`: a request that is about to change, so that it does not stand in its own way. */
  private used(uid: string, period: number, skip = 0) {
    const out: LvState['used'][number] = {};
    const { from, to } = lvPeriodRange(period, this.yearStart());
    for (const r of this.sql
      .exec<{ type: number; status: string; n: number }>(
        "SELECT type, status, SUM(mins) AS n FROM lv_reqs WHERE uid = ? AND from_d >= ? AND from_d <= ? AND status IN ('ok', 'wait') AND id <> ? GROUP BY type, status",
        uid,
        from,
        to,
        skip,
      )
      .toArray()) {
      const e = out[r.type] ?? { used: 0, wait: 0 };
      out[r.type] = e;
      if (r.status === 'ok') e.used = r.n;
      else e.wait = r.n;
    }
    return out;
  }

  /** What everyone has used and has waiting in a period, per type (for the people who adjust days). */
  private usedAll(period: number): NonNullable<LvState['usedAll']> {
    const { from, to } = lvPeriodRange(period, this.yearStart());
    const out: NonNullable<LvState['usedAll']> = {};
    for (const r of this.sql
      .exec<{ uid: string; type: number; status: string; n: number }>(
        "SELECT uid, type, status, SUM(mins) AS n FROM lv_reqs WHERE from_d >= ? AND from_d <= ? AND status IN ('ok', 'wait') GROUP BY uid, type, status",
        from,
        to,
      )
      .toArray()) {
      const mine = out[r.uid] ?? {};
      out[r.uid] = mine;
      const e = mine[r.type] ?? { used: 0, wait: 0 };
      mine[r.type] = e;
      if (r.status === 'ok') e.used = r.n;
      else e.wait = r.n;
    }
    return out;
  }
  private state(uid: string): LvState {
    this.seed();
    this.fillHolidays();
    const today = this.h.today();
    const year = this.period(today);
    const perms = this.h.perms(uid);
    const types = this.types();
    const extra: Record<number, Record<number, number>> = {};
    for (const p of [year, year + 1])
      extra[p] = Object.fromEntries(types.map((t) => [t.id, this.extra(uid, t, p)]).filter(([, n]) => n));
    const mine = this.sql.exec<ReqRow>('SELECT * FROM lv_reqs WHERE uid = ? ORDER BY id DESC LIMIT 100', uid).toArray();
    const views = (rows: ReqRow[]) => rows.map((r) => this.view(r, uid)).filter((r): r is LvReq => !!r);
    const waits = this.inbox(uid);
    const forms = perms.has('forms');
    const approve = this.mayApprove(uid);
    const shown = this.h.shown();
    return {
      cfg: this.cfg(),
      route: this.route(uid),
      hears: this.hears(uid).lists.flat(),
      year,
      today,
      used: { [year]: this.used(uid, year), [year + 1]: this.used(uid, year + 1) },
      extra,
      holidays: this.holidays(),
      adjusts: this.adjusts(forms ? undefined : uid),
      // what others have used: for those who may see everyone's leave (setting the form alone shows no usage)
      ...(forms && perms.has('leave.all') ? { usedAll: this.usedAll(year) } : {}),
      mine: views(mine),
      inbox: views(waits.wait),
      ...(waits.undo.length ? { undos: views(waits.undo) } : {}),
      ...(forms ? { groups: this.groups() } : {}),
      ...(approve ? { sub: this.subOf(uid), stands: this.standsFor(uid) } : {}),
      ...(shown !== 'none' && { shown }),
      can: { forms, all: perms.has('leave.all'), approve },
    };
  }
  /** Who answers in this person's place, now or later. */
  private subOf(uid: string): LvState['sub'] {
    const row = this.sql
      .exec<{ sub: string; from_d: string; to_d: string }>('SELECT sub, from_d, to_d FROM lv_subs WHERE uid = ?', uid)
      .toArray()[0];
    return row && row.to_d >= this.h.today() ? { uid: row.sub, from: row.from_d, to: row.to_d } : null;
  }
  /** The names of those in whose place this person answers today. */
  private standsFor(uid: string): string[] {
    return [...this.stands()].filter(([, sub]) => sub === uid).map(([of]) => this.nameOf(of));
  }

  private badge(uid: string): SpaceServerMsg {
    const news = this.sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_notice WHERE uid = ? AND read = 0', uid)
      .one().n;
    const { wait, undo } = this.inbox(uid);
    return {
      v: 1,
      t: 'lv.badge',
      on: this.kv('lv:on') === '1',
      wait: wait.length,
      news,
      ...(undo.length && { undo: undo.length }),
    };
  }

  private notices(uid: string): SpaceServerMsg {
    const items: LvNotice[] = this.sql
      .exec<{ id: number; kind: LvNoticeKind; req: number; actor: string; at: number; read: number; more: string }>(
        'SELECT id, kind, req, actor, at, read, more FROM lv_notice WHERE uid = ? ORDER BY id DESC LIMIT ?',
        uid,
        LV_NOTICES_KEPT,
      )
      .toArray()
      .map((n) => {
        const r = this.row(n.req);
        const more = n.more as LvNoticeMore | '';
        const actor = this.nameOf(n.actor);
        return {
          id: n.id,
          kind: n.kind,
          req: n.req,
          actor,
          text: r ? noticeText(n.kind, more, this.facts(r), actor) : '',
          at: n.at,
          read: !!n.read,
          ...(more && { more }),
        };
      });
    return { v: 1, t: 'lv.notices', items, unread: items.filter((i) => !i.read).length };
  }

  private typeName(id: number): string {
    return this.sql.exec<{ name: string }>('SELECT name FROM lv_types WHERE id = ?', id).toArray()[0]?.name ?? 'ลา';
  }
  private facts(r: ReqRow): LeaveFacts {
    return {
      id: r.id,
      no: r.no,
      name: this.nameOf(r.uid),
      type: this.typeName(r.type),
      from: r.from_d,
      to: r.to_d,
      part: r.part,
      t1: r.t1,
      t2: r.t2,
      mins: r.mins,
    };
  }

  // ── telling people ────────────────────────────────────────────────────────────────────────────────────────

  /** Fresh state for those sockets of `uids` that asked for it, and fresh counts for all their sockets. */
  private refresh(uids: Iterable<string>) {
    const set = new Set(uids);
    for (const p of this.h.peers()) {
      if (!set.has(p.uid)) continue;
      this.h.send(p.ws, this.badge(p.uid));
      if (p.lv) this.h.send(p.ws, { v: 1, t: 'lv.state', state: this.state(p.uid) });
    }
  }
  private refreshAll() {
    this.refresh(this.h.peers().map((p) => p.uid));
  }

  /** What was done to a request, by whom (empty: the house itself) and at which step. */
  private write(req: number, act: LvAct, who: string, o: { step?: number; note?: string } = {}) {
    this.sql.exec(
      'INSERT INTO lv_log(req, at, act, who, step, note) VALUES (?, ?, ?, ?, ?, ?)',
      req,
      this.h.now(),
      act,
      who,
      o.step ?? null,
      o.note ?? '',
    );
  }

  /** Tell people about a request: in the bell, on their devices and by mail. */
  private notify(uids: Iterable<string>, kind: LvNoticeKind, req: number, actor: string, o: Told = {}) {
    const to = this.ring(uids, kind, req, actor, o.more);
    if (to.length) this.reach(to, kind, req, actor, o);
  }

  /** The bell alone. Answers who heard of it: not the one who did it, and nobody who has left. */
  private ring(uids: Iterable<string>, kind: LvNoticeKind, req: number, actor: string, more?: LvNoticeMore): string[] {
    const now = this.h.now();
    const to = [...new Set(uids)].filter((uid) => uid !== actor && this.h.member(uid));
    for (const uid of to) {
      // the second reminder of a request takes the place of the first
      if (more === 'remind')
        this.sql.exec('DELETE FROM lv_notice WHERE uid = ? AND req = ? AND more = ?', uid, req, more);
      this.sql.exec(
        'INSERT INTO lv_notice(uid, kind, req, actor, at, more) VALUES (?, ?, ?, ?, ?, ?)',
        uid,
        kind,
        req,
        actor,
        now,
        more ?? '',
      );
      this.sql.exec(
        'DELETE FROM lv_notice WHERE uid = ? AND id NOT IN (SELECT id FROM lv_notice WHERE uid = ? ORDER BY id DESC LIMIT ?)',
        uid,
        uid,
        LV_NOTICES_KEPT,
      );
      this.sendNotices(uid);
    }
    return to;
  }
  private sendNotices(uid: string) {
    const mine = this.h.peers().filter((p) => p.uid === uid);
    if (!mine.length) return;
    const msg = this.notices(uid);
    for (const p of mine) this.h.send(p.ws, msg);
  }

  /** Their devices and their mail. */
  private reach(to: string[], kind: LvNoticeKind, req: number, actor: string, o: Told) {
    const r = this.row(req);
    if (!r) return;
    const facts = this.facts(r);
    const name = this.nameOf(actor);
    const more = o.more ?? '';
    for (const uid of to) this.h.push([uid], actor, `lv:${req}`, noticeText(kind, more, facts, name));
    const { lists, step } = this.live(r);
    const returns = r.part === 'full' || r.part === 'pm' ? leaveReturn(r.to_d, this.days()) : null;
    const mail = leaveMail(kind, more, facts, {
      actor: name,
      note: !!o.note,
      ...(lists.length > 1 && { step: `${step + 1} จาก ${lists.length}` }),
      ...(returns && { returns }),
    });
    if (!mail) return;
    const { button: label, ...draft } = mail;
    // one mail for one thing that happened, and the newest of a request in place of one that has not left yet
    const { n } = this.sql.exec<{ n: number | null }>('SELECT MAX(id) AS n FROM lv_log WHERE req = ?', req).one();
    this.h.mail(
      to,
      { ...draft, id: `lv:${req}:${n ?? 0}:${more || kind}`, thread: `lv:${req}` },
      { label, query: `leave=${req}` },
    );
  }

  /** Nobody has to answer it any more, so what asked for an answer is no news now. */
  private settled(req: number) {
    this.sql.exec("UPDATE lv_notice SET read = 1 WHERE req = ? AND kind = 'wait'", req);
  }

  private cardText(r: ReqRow): string {
    const facts = this.facts(r);
    if (r.auto && r.status === 'ok') return `${facts.name} ลา${leaveWhat(facts)} (ไม่ต้องอนุมัติ)`;
    return `${facts.name} ขอ${leaveWhat(facts)} · ${STATUS_TEXT[r.status]}`;
  }

  /** Put or change the request's card in the chosen room. The text never holds the reason. */
  private showCard(id: number) {
    const r = this.row(id);
    if (!r) return;
    const room = r.ch ?? (Number(this.kv('lv:room')) || null);
    if (!room || !this.h.roomOk(room)) return;
    const chat = this.h.card(room, r.chat, this.cardText(r), { id, status: r.status }, this.h.now());
    if (chat !== r.chat) this.sql.exec('UPDATE lv_reqs SET ch = ?, chat = ? WHERE id = ?', room, chat, id);
  }

  // ── the messages ──────────────────────────────────────────────────────────────────────────────────────────

  handle(ws: WebSocket, uid: string, m: LeaveMsg) {
    if (!this.h.member(uid)) return;
    const a = m.action;
    if (a.op === 'state') {
      this.h.subscribe(ws);
      return this.h.send(ws, { v: 1, t: 'lv.state', state: this.state(uid) });
    }
    if (a.op === 'badge') {
      // the bell reads the notices too, and follows them from now on
      this.h.subscribe(ws);
      this.h.send(ws, this.badge(uid));
      return this.h.send(ws, this.notices(uid));
    }
    if (a.op === 'read') {
      this.sql.exec('UPDATE lv_notice SET read = 1 WHERE uid = ?', uid);
      this.h.send(ws, this.notices(uid));
      return this.refresh([uid]);
    }
    if (a.op === 'cfg') return this.setCfg(ws, uid, a);
    if (a.op === 'hol') return this.addHolidays(ws, uid, a);
    if (a.op === 'hol.del') return this.delHoliday(ws, uid, a.day);
    if (a.op === 'adj') return this.adjust(ws, uid, a);
    if (a.op === 'away') return this.away(ws, uid, a);
    if (a.op === 'csv') return this.csv(ws, uid, a);
    if (a.op === 'group') return this.setGroup(ws, uid, a);
    if (a.op === 'group.del') return this.delGroup(ws, uid, a.id);
    if (a.op === 'new') return this.add(ws, uid, a);
    if (a.op === 'open') return this.open(ws, uid, a.id);
    if (a.op === 'people') return this.people(ws, uid);
    if (a.op === 'sub') return this.setSub(ws, uid, a);
    const who = this.act(uid, a);
    if (typeof who === 'string') return this.err(ws, who);
    this.h.wake();
    this.refresh(who);
  }

  /** The things done to a request that is there. Answers who has to see it afresh, or what stands in the way. */
  private act(uid: string, a: Extract<LvAction, { op: Act }>): Set<string> | string {
    switch (a.op) {
      case 'decide':
        return this.answer(uid, a.id, a.ok ? 'yes' : 'no', a.note) ?? 'lv_gone';
      case 'back':
        return this.answer(uid, a.id, 'back', a.note) ?? 'lv_gone';
      case 'bulk': {
        // what somebody else has answered meanwhile is left out
        const all = [...new Set(a.ids)].map((id) => this.answer(uid, id, 'yes'));
        const done = all.filter((who) => who !== null);
        return done.length ? new Set(done.flatMap((who) => [...who])) : 'lv_gone';
      }
      case 'undo':
        return this.answerUndo(uid, a.id, a.ok, a.note) ?? 'lv_gone';
      case 'cancel':
        return this.withdraw(uid, a.id, a.note) ?? 'lv_gone';
      case 'keep':
        return this.keep(uid, a.id) ?? 'lv_gone';
      case 'edit':
        return this.edit(uid, a);
      case 'nudge':
        return this.nudge(uid, a.id);
      case 'file':
        return this.attach(uid, a.id, a.files);
      case 'file.del':
        return this.detach(uid, a.file);
    }
  }

  private err(ws: WebSocket, code: string) {
    this.h.send(ws, { v: 1, t: 'error', code });
  }

  private setCfg(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'cfg' }>) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    const names = new Set<string>();
    const before = this.types();
    const known = new Set(before.map((t) => t.id));
    for (const t of a.types) {
      const key = t.name.toLowerCase();
      if (names.has(key) || (t.id !== undefined && !known.has(t.id))) return this.err(ws, 'lv_type');
      names.add(key);
    }
    for (const s of a.steps) {
      if (s.kind === 'role') {
        if (!s.ref || !this.h.rolePerms(s.ref)?.includes('leave.approve')) return this.err(ws, 'lv_step');
      } else if (s.kind === 'member') {
        if (!s.ref || !this.h.member(s.ref) || !this.h.perms(s.ref).has('leave.approve'))
          return this.err(ws, 'lv_step');
      } else if (s.ref) return this.err(ws, 'lv_step');
    }
    // the same answer for a room that is not there and one this person cannot read
    if (a.room !== null && !this.h.roomOk(a.room, uid)) return this.err(ws, 'lv_room');
    this.h.tx(() => {
      const keep = a.types.flatMap((t) => (t.id === undefined ? [] : [t.id]));
      for (const id of known) if (!keep.includes(id)) this.sql.exec('DELETE FROM lv_types WHERE id = ?', id);
      a.types.forEach((t, i) => {
        if (t.id === undefined) {
          this.addType(t, i);
          return;
        }
        // a page from before knows only the first rules of a type: the others stay as they are
        const now = { ...before.find((x) => x.id === t.id), ...t };
        this.sql.exec(
          `UPDATE lv_types SET name = ?, days = ?, mode = ?, advance = ?, hourly = ?, pay = ?, doc = ?, run = ?, back = ?,
             every = ?, pos = ? WHERE id = ?`,
          now.name,
          now.days,
          now.mode,
          now.advance,
          Number(now.hourly),
          now.pay ?? '',
          now.doc ?? 0,
          now.run ?? 0,
          now.back ?? null,
          Number(now.every ?? false),
          i,
          t.id,
        );
      });
      this.sql.exec('DELETE FROM lv_steps');
      for (const [i, s] of a.steps.entries())
        this.sql.exec('INSERT INTO lv_steps(pos, kind, ref) VALUES (?, ?, ?)', i, s.kind, s.ref ?? '');
      // whoever saves the types has decided about the hours of each of them
      this.setKv('lv:seeded', '1');
      this.setKv('lv:hours', '1');
      this.setKv('lv:on', a.on ? '1' : undefined);
      if (a.yearStart !== undefined) this.setKv('lv:ys', a.yearStart === '10-01' ? '10-01' : undefined);
      if (a.carry !== undefined) this.setKv('lv:carry', a.carry === null ? undefined : String(a.carry));
      this.setKv('lv:room', a.room === null ? undefined : String(a.room));
      if (a.week !== undefined) this.setKv('lv:week', [...new Set(a.week)].sort().join(''));
      if (a.remind !== undefined) this.setKv('lv:remind', String(a.remind));
      if (a.rise !== undefined) this.setKv('lv:rise', String(a.rise));
      if ((a.week ?? a.remind ?? a.rise) !== undefined) this.planAll();
    });
    this.h.wake();
    this.h.days();
    this.refreshAll();
  }

  // ── holidays, adjustments, who is away, CSV ────────────────────────────────────────────────────────────────

  private addHolidays(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'hol' }>) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    const have = new Map(this.holidays().map((h) => [h.day, h.name]));
    const next = new Map<string, string>();
    for (const d of a.days) if (!next.has(d.day)) next.set(d.day, d.name);
    let total = have.size;
    for (const day of next.keys()) if (!have.has(day)) total++;
    if (total > LV_HOLIDAYS_MAX) return this.err(ws, 'lv_limit');
    this.h.tx(() => {
      for (const [day, name] of next) {
        if (!have.has(day)) this.sql.exec('INSERT INTO lv_holidays(day, name) VALUES (?, ?)', day, name);
        else if (a.mode === 'update') this.sql.exec('UPDATE lv_holidays SET name = ? WHERE day = ?', name, day);
      }
      this.planAll();
    });
    this.h.wake();
    this.h.days();
    this.refreshAll();
  }

  private delHoliday(ws: WebSocket, uid: string, day: string) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    this.h.tx(() => {
      this.sql.exec('DELETE FROM lv_holidays WHERE day = ?', day);
      this.planAll();
    });
    this.h.wake();
    this.h.days();
    this.refreshAll();
  }

  /** Adjustments: everyone's (`uid` left out) or one person's. */
  private adjusts(uid?: string): LvAdj[] {
    return this.sql
      .exec<{ uid: string; type: number; period: number; days: number; reason: string; by: string }>(
        uid === undefined
          ? 'SELECT uid, type, period, days, reason, by FROM lv_adj ORDER BY period DESC, uid'
          : 'SELECT uid, type, period, days, reason, by FROM lv_adj WHERE uid = ? ORDER BY period DESC',
        ...(uid === undefined ? [] : [uid]),
      )
      .toArray()
      .map((r) => ({ ...r, by: this.nameOf(r.by || ERASED) }));
  }

  private adjust(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'adj' }>) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    if (!this.h.member(a.uid)) return this.err(ws, 'lv_bad');
    const known = new Set(this.types().map((t) => t.id));
    if (a.items.some((i) => !known.has(i.type))) return this.err(ws, 'lv_type');
    this.h.tx(() => {
      for (const i of a.items) {
        if (i.days === 0)
          this.sql.exec('DELETE FROM lv_adj WHERE uid = ? AND type = ? AND period = ?', a.uid, i.type, a.period);
        else
          this.sql.exec(
            'INSERT OR REPLACE INTO lv_adj(uid, type, period, days, reason, by, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            a.uid,
            i.type,
            a.period,
            i.days,
            a.reason,
            uid,
            this.h.now(),
          );
      }
    });
    this.refreshAll();
  }

  /** The people who may see who is away: everyone with "ดูการลาทั้งหมด", and approvers (for their own people). */
  private mayAway(uid: string): boolean {
    return this.h.perms(uid).has('leave.all') || this.h.perms(uid).has('leave.approve') || uid === this.h.ownerUid();
  }

  /** Approved requests that touch the days from `from` to `to`. */
  private allOk(from: string, to: string, extra = '', ...args: (string | number)[]): ReqRow[] {
    return this.sql
      .exec<ReqRow>(
        `SELECT * FROM lv_reqs WHERE status = 'ok' AND from_d <= ? AND to_d >= ? ${extra} ORDER BY from_d, id LIMIT 5000`,
        to,
        from,
        ...args,
      )
      .toArray();
  }
  /** Those of them that this person may see, as dates and type only. */
  private visibleOk(uid: string, from: string, to: string, extra = '', ...args: (string | number)[]): ReqRow[] {
    const perms = this.h.perms(uid);
    return this.allOk(from, to, extra, ...args).filter((r) => this.sees(r, uid, perms) !== 'none');
  }

  private away(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'away' }>) {
    if (!this.mayAway(uid)) return this.err(ws, 'lv_forbidden');
    if (lvDayNumber(a.to) === undefined || (lvDayNumber(a.to) as number) < (lvDayNumber(a.from) as number))
      return this.err(ws, 'lv_range');
    const rows = this.visibleOk(uid, a.from, a.to);
    // balances are those of the period the asked range starts in, not today's
    const today = this.period(a.from);
    const all = this.h.perms(uid).has('leave.all');
    const types = this.types();
    const by = new Map<string, LvAway>();
    for (const r of rows) {
      let p = by.get(r.uid);
      if (!p) {
        const team = this.teamOf(r.uid)?.name;
        const spent = this.used(r.uid, today);
        p = {
          uid: r.uid,
          name: this.nameOf(r.uid),
          ...(team ? { team } : {}),
          items: [],
          // balances are for those who see everyone; an approver sees them only for the types of what they see
          bal: Object.fromEntries(
            types
              .filter(
                (t) => all || rows.some((x) => x.uid === r.uid && x.type === t.id && this.period(x.from_d) === today),
              )
              .map((t) => [
                t.id,
                { total: t.days * LV_DAY_MINS + this.extra(r.uid, t, today), used: spent[t.id]?.used ?? 0 },
              ]),
          ),
        };
        by.set(r.uid, p);
      }
      p.items.push({
        type: r.type,
        from: r.from_d,
        to: r.to_d,
        mins: r.mins,
        ...(r.auto ? { auto: true } : r.by ? { by: this.nameOf(r.by) } : {}),
      });
    }
    this.h.send(ws, { v: 1, t: 'lv.away', from: a.from, to: a.to, rows: [...by.values()] });
  }

  private csv(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'csv' }>) {
    if (!this.h.perms(uid).has('leave.all')) return this.err(ws, 'lv_forbidden');
    const { from, to } = lvPeriodRange(a.period, this.yearStart());
    const perms = this.h.perms(uid);
    const types = new Map(this.types().map((t) => [t.id, t]));
    const head: Record<LvCsvCol, string> = {
      name: 'ชื่อ',
      team: 'ทีม',
      type: 'ประเภท',
      from: 'วันเริ่ม',
      to: 'วันสิ้นสุด',
      days: 'จำนวนวัน',
      status: 'สถานะ',
      by: 'ผู้อนุมัติ',
      no: 'เลขที่',
      pay: 'ค่าจ้าง',
    };
    const lines = [a.cols.map((c) => lvCsvCell(head[c])).join(',')];
    const reqs = this.sql
      .exec<ReqRow>(
        "SELECT * FROM lv_reqs WHERE status IN ('ok', 'wait', 'no') AND from_d >= ? AND from_d <= ? ORDER BY from_d, id LIMIT 5000",
        from,
        to,
      )
      .toArray()
      .filter((r) => (a.type === undefined || r.type === a.type) && (a.uid === undefined || r.uid === a.uid))
      // the same rule as the page: what this person may see, and the reason is never a column
      .filter((r) => this.sees(r, uid, perms) !== 'none');
    const cells = (r: ReqRow): Record<LvCsvCol, string | number> => ({
      name: this.nameOf(r.uid),
      team: this.teamOf(r.uid)?.name ?? '',
      type: types.get(r.type)?.name ?? 'ประเภทที่ลบแล้ว',
      from: r.from_d,
      to: r.to_d,
      days: Math.round((r.mins / LV_DAY_MINS) * 100) / 100,
      status: r.status === 'ok' && r.auto ? 'ลาแล้ว (ไม่ต้องอนุมัติ)' : STATUS_TEXT[r.status],
      by: this.nameOf(r.by) || '-',
      no: r.no || '-',
      pay: PAY_TEXT[types.get(r.type)?.pay ?? ''],
    });
    if (a.peek) {
      // the page's preview: the first three rows with every column, no file
      return this.h.send(ws, {
        v: 1,
        t: 'lv.csvpeek',
        period: a.period,
        ...(a.type !== undefined ? { type: a.type } : {}),
        ...(a.uid !== undefined ? { uid: a.uid } : {}),
        rows: reqs.slice(0, 3).map((r) => {
          const c = cells(r);
          return LV_CSV_COLS.map((k) => String(c[k]));
        }),
      });
    }
    for (const r of reqs) {
      const cell = cells(r);
      lines.push(a.cols.map((c) => lvCsvCell(cell[c])).join(','));
    }
    // a byte order mark so a spreadsheet reads the Thai as UTF-8
    this.h.send(ws, {
      v: 1,
      t: 'lv.csv',
      name: `leave-${a.period + 543}.csv`,
      text: `\uFEFF${lines.join('\r\n')}\r\n`,
    });
  }

  private setGroup(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'group' }>) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    const people = [...new Set(a.members)];
    if (people.some((u) => !this.h.member(u))) return this.err(ws, 'lv_bad');
    // every head holds "อนุมัติการลา" (so "จัดการฟอร์ม" alone cannot make anyone a reader of the reasons)
    const heads = [...new Set(a.heads ?? (a.head ? [a.head] : []))];
    if (heads.some((u) => !this.h.member(u) || !this.h.perms(u).has('leave.approve'))) return this.err(ws, 'lv_head');
    const all = this.groups();
    if (a.id === undefined ? all.length >= LV_GROUPS_MAX : !all.some((g) => g.id === a.id))
      return this.err(ws, a.id === undefined ? 'lv_limit' : 'lv_bad');
    if (all.some((g) => g.id !== a.id && g.name.toLowerCase() === a.name.toLowerCase())) return this.err(ws, 'lv_type');
    this.h.tx(() => {
      let id = a.id;
      if (id === undefined)
        id = this.sql
          .exec<{ id: number }>("INSERT INTO lv_groups(name, head) VALUES (?, '') RETURNING id", a.name)
          .one().id;
      else this.sql.exec('UPDATE lv_groups SET name = ? WHERE id = ?', a.name, id);
      this.sql.exec('DELETE FROM lv_heads WHERE grp = ?', id);
      for (const u of heads) this.sql.exec('INSERT INTO lv_heads(grp, uid) VALUES (?, ?)', id, u);
      this.sql.exec('DELETE FROM lv_group_members WHERE grp = ?', id);
      // one team a person: being put here takes them out of another
      for (const u of people) this.sql.exec('INSERT OR REPLACE INTO lv_group_members(uid, grp) VALUES (?, ?)', u, id);
    });
    this.refreshAll();
  }

  private delGroup(ws: WebSocket, uid: string, id: number) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    this.h.tx(() => {
      this.sql.exec('DELETE FROM lv_group_members WHERE grp = ?', id);
      this.sql.exec('DELETE FROM lv_heads WHERE grp = ?', id);
      this.sql.exec('DELETE FROM lv_groups WHERE id = ?', id);
    });
    this.refreshAll();
  }

  // ── asking for leave ──────────────────────────────────────────────────────────────────────────────────────

  /**
   * Whether this may be asked for, or the code of what stands in the way. `old` is the request that it takes the place
   * of: its days are free again, and the day it was first filed still counts for a start that is not earlier.
   */
  private check(uid: string, a: Wish, old?: ReqRow): { type: LvType; mins: number } | string {
    const type = this.typeOf(a.type);
    if (!type) return 'lv_type';
    const span: LvSpan = { from: a.from, to: a.to, part: a.part, t1: a.t1, t2: a.t2 };
    const mins = leaveMinutes(span, this.days(), type.every);
    if (mins === undefined) return 'lv_range';
    if (mins === 0) return 'lv_noworkday';
    if (a.part === 'hours' && !type.hourly) return 'lv_hourly';
    const filed = old && a.from >= old.from_d ? thaiDay(old.at) : this.h.today();
    const rules = { ahead: type.advance, back: type.back ?? LV_BACK_DAYS, longest: type.run ?? 0 };
    const stuck = leaveBarrier(a.from, filed, rules, mins);
    if (stuck) return BARRIERS[stuck];
    if (a.cover !== undefined && (a.cover === uid || !this.h.member(a.cover))) return 'lv_cover';
    const skip = old?.id ?? 0;
    const { waiting, year } = this.sql
      .exec<{ waiting: number; year: number }>(
        `SELECT COUNT(CASE WHEN status = 'wait' THEN 1 END) AS waiting, COUNT(CASE WHEN from_d LIKE ? THEN 1 END) AS year
           FROM lv_reqs WHERE uid = ? AND id <> ?`,
        `${a.from.slice(0, 4)}-%`,
        uid,
        skip,
      )
      .one();
    if (waiting >= LV_WAIT_MAX || year >= LV_REQ_YEAR_MAX) return 'lv_limit';
    const others = this.sql
      .exec<ReqRow>(
        "SELECT * FROM lv_reqs WHERE uid = ? AND id <> ? AND status IN ('ok', 'wait') AND from_d <= ? AND to_d >= ? LIMIT 2000",
        uid,
        skip,
        a.to,
        a.from,
      )
      .toArray();
    if (leaveClash(span, others.map(spanOf)) >= 0) return 'lv_clash';
    return this.enough(uid, type, a.from, mins, skip) ? { type, mins } : 'lv_balance';
  }

  /** Whether there are days left for it, in its own period and in the next one that some of them carry over to. */
  private enough(uid: string, type: LvType, from: string, mins: number, skip: number): boolean {
    const sum = (u?: { used: number; wait: number }) => (u?.used ?? 0) + (u?.wait ?? 0);
    const period = this.period(from);
    const spent = sum(this.used(uid, period, skip)[type.id]) + mins;
    if (spent > type.days * LV_DAY_MINS + this.extra(uid, type, period)) return false;
    // days carried into the next period are spent there; filing here must not leave that period overdrawn
    const carry = Number(this.kv('lv:carry'));
    if (!(carry > 0)) return true;
    const next =
      (type.days + this.adjDays(uid, type.id, period + 1)) * LV_DAY_MINS +
      leaveCarry(type.days, this.adjDays(uid, type.id, period), spent, carry);
    return sum(this.used(uid, period + 1, skip)[type.id]) <= next;
  }

  /** The number on the document: the Buddhist year it was filed in, and its place in that year. Never used twice. */
  private number(): string {
    const year = Number(this.h.today().slice(0, 4)) + 543;
    const n = Number(this.kv(`lv:no:${year}`) ?? 0) + 1;
    this.setKv(`lv:no:${year}`, String(n));
    return `${year}/${String(n).padStart(4, '0')}`;
  }

  private set(id: number, values: Partial<Omit<ReqRow, 'id'>>) {
    const keys = Object.keys(values);
    this.sql.exec(
      `UPDATE lv_reqs SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
      ...Object.values(values),
      id,
    );
  }

  private add(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'new' }>) {
    if (this.kv('lv:on') !== '1') return this.err(ws, 'lv_off');
    this.seed();
    const asker = a.for ?? uid;
    if (asker !== uid && !this.mayFile(uid, asker)) return this.err(ws, 'lv_forbidden');
    const found = this.check(asker, a);
    if (typeof found === 'string') return this.err(ws, found);
    const files = a.files ?? [];
    if (!this.files.mayUse(uid, files)) return this.err(ws, 'lv_files');
    const { type, mins } = found;
    const to = this.destination(asker, type);
    const now = this.h.now();
    const id = this.h.tx(() => {
      const { id } = this.sql
        .exec<{ id: number }>(
          `INSERT INTO lv_reqs(uid, type, from_d, to_d, part, t1, t2, mins, reason, status, approvers, need, kinds, at,
             asked, decided, auto, no, filer, cover)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
          asker,
          type.id,
          a.from,
          a.to,
          a.part,
          a.t1 ?? '',
          a.t2 ?? '',
          mins,
          a.reason,
          to.status,
          JSON.stringify(to.lists),
          JSON.stringify(to.need),
          JSON.stringify(to.kinds),
          now,
          now,
          to.status === 'ok' ? now : null,
          Number(type.mode === 'auto'),
          this.number(),
          asker === uid ? '' : uid,
          a.cover ?? '',
        )
        .one();
      this.files.use(files, id);
      this.write(id, type.mode === 'auto' ? 'auto' : 'new', uid);
      this.plan(id);
      return id;
    });
    this.showCard(id);
    const who = this.announce(id, uid);
    if (asker !== uid) this.notify([asker], 'auto', id, uid, { more: 'filed' });
    this.h.wake();
    this.refresh(who.add(uid));
  }

  /** Tell the people whose turn it is, or for leave that needs nobody's word the heads and whoever takes over. */
  private announce(id: number, actor: string, more?: 'edit'): Set<string> {
    const r = this.row(id);
    if (!r) return new Set();
    const who = new Set([r.uid]);
    if (r.status === 'wait') {
      const { lists, step } = this.live(r);
      const people = lists[step] ?? [];
      this.notify(people, 'wait', id, actor, more ? { more } : {});
      for (const u of people) who.add(u);
      return who;
    }
    if (r.auto) {
      const people = this.heard(r);
      this.notify(people, 'auto', id, actor);
      for (const u of people) who.add(u);
    }
    if (r.cover) this.notify([r.cover], 'auto', id, actor, { more: 'cover' });
    return who;
  }

  /** Change a request that was sent back, or that nobody has agreed to yet. It starts again at the first step. */
  private edit(uid: string, a: Extract<LvAction, { op: 'edit' }>): Set<string> | string {
    const r = this.row(a.id);
    if (!r || r.uid !== uid || !this.next(r, 'resend')) return 'lv_gone';
    const found = this.check(uid, a, r);
    if (typeof found === 'string') return found;
    const { type, mins } = found;
    const { lists, step } = this.live(r);
    const to = this.destination(uid, type);
    const now = this.h.now();
    this.h.tx(() => {
      this.set(r.id, {
        type: type.id,
        from_d: a.from,
        to_d: a.to,
        part: a.part,
        t1: a.t1 ?? '',
        t2: a.t2 ?? '',
        mins,
        reason: a.reason,
        cover: a.cover ?? '',
        status: to.status,
        step: 0,
        approvers: JSON.stringify(to.lists),
        need: JSON.stringify(to.need),
        kinds: JSON.stringify(to.kinds),
        by: '',
        note: '',
        back: '',
        decided: to.status === 'ok' ? now : null,
        auto: Number(type.mode === 'auto'),
        asked: now,
        nudged: 0,
      });
      this.write(r.id, 'edit', uid);
      this.settled(r.id);
      this.plan(r.id);
    });
    this.showCard(r.id);
    const who = this.announce(r.id, uid, 'edit');
    for (const u of lists[step] ?? []) who.add(u);
    return who;
  }

  // ── answers ───────────────────────────────────────────────────────────────────────────────────────────────

  /** Whether an approved leave has started, so that taking it back needs somebody's word. */
  private begun(r: ReqRow): boolean {
    return !r.auto && r.from_d <= this.h.today() && this.approversOf(r).length > 0;
  }
  /** Where this would take the request, or null when it cannot be done (any more). */
  private next(r: ReqRow, event: LeaveEvent): { state: LeaveState; step: number } | null {
    const { lists, step } = this.live(r);
    return leaveStep({ state: stateOf(r), step, steps: lists.length, begun: this.begun(r) }, event);
  }

  /** One approver's answer. Null when it is not theirs to give (any more). */
  private answer(uid: string, id: number, event: 'yes' | 'no' | 'back', note = ''): Set<string> | null {
    const r = this.row(id);
    if (!r || stateOf(r) !== 'wait') return null;
    const { lists, step } = this.live(r);
    const asked = lists[step] ?? [];
    const to = asked.includes(uid) ? this.next(r, event) : null;
    if (!to) return null;
    const now = this.h.now();
    const done = to.state === 'ok' || to.state === 'no';
    this.h.tx(() => {
      this.set(id, {
        ...this.withApprover(r, step, uid),
        status: to.state === 'ok' || to.state === 'no' ? to.state : 'wait',
        step: to.step,
        back: to.state === 'back' ? JSON.stringify({ by: uid, at: now, note } satisfies Asked) : '',
        by: uid,
        note: done ? note : '',
        decided: done ? now : null,
        asked: now,
        nudged: 0,
      });
      this.write(id, event === 'yes' ? 'ok' : event, uid, { step, note });
      this.settled(id);
      this.plan(id);
    });
    this.showCard(id);
    const who = new Set([r.uid, uid, ...asked]);
    if (to.state === 'wait') {
      for (const u of this.announce(id, uid)) who.add(u);
      return who;
    }
    if (to.state === 'back') this.notify([r.uid], 'no', id, uid, { more: 'back', note });
    else this.notify([r.uid], to.state === 'ok' ? 'ok' : 'no', id, uid, { note });
    if (to.state === 'ok' && r.cover) this.notify([r.cover], 'auto', id, uid, { more: 'cover' });
    return who;
  }

  /** The person who asked takes it back: at once, or when the leave has begun by asking whoever approved it last. */
  private withdraw(uid: string, id: number, note = ''): Set<string> | null {
    const r = this.row(id);
    if (!r || r.uid !== uid || stateOf(r) === 'undo') return null;
    const to = this.next(r, 'withdraw');
    if (!to) return null;
    const { lists, step } = this.live(r);
    const now = this.h.now();
    const asks = to.state === 'undo';
    this.h.tx(() => {
      this.set(id, {
        step: to.step,
        back: '',
        undo: asks ? JSON.stringify({ by: uid, at: now, note } satisfies Asked) : '',
        asked: now,
        nudged: 0,
        ...(asks ? {} : { status: 'cancelled' as const, decided: now }),
      });
      this.write(id, asks ? 'undo' : 'cancel', uid, { note });
      this.settled(id);
      this.plan(id);
    });
    this.showCard(id);
    const who = new Set([uid]);
    let tell: string[];
    if (asks) {
      const again = this.live(this.row(id) ?? r);
      tell = again.lists[again.step] ?? [];
      this.notify(tell, 'wait', id, uid, { more: 'undo', note });
    } else {
      // whoever has it on their table, or had agreed to it
      tell = r.status === 'wait' ? (r.back ? [] : (lists[step] ?? [])) : r.auto ? this.heard(r) : this.agreed(r);
      this.notify(tell, 'cancelled', id, uid, { note });
      if (r.status === 'ok' && r.cover) this.notify([r.cover], 'cancelled', id, uid, { more: 'cover' });
    }
    for (const u of tell) who.add(u);
    return who;
  }
  /** Who said yes to it and may still approve. When none of them can, whoever hears of this person's leave now. */
  private agreed(r: ReqRow): string[] {
    const log = this.sql
      .exec<{ who: string }>("SELECT DISTINCT who FROM lv_log WHERE req = ? AND act = 'ok'", r.id)
      .toArray();
    // a request from before the log was kept knows the last one only
    const yes = (log.length ? log.map((l) => l.who) : [r.by]).filter((u) => this.mayApprove(u));
    return yes.length ? yes : this.hears(r.uid).lists.flat();
  }

  /** The answer to a wish to cancel leave that has begun. */
  private answerUndo(uid: string, id: number, ok: boolean, note = ''): Set<string> | null {
    const r = this.row(id);
    if (!r || stateOf(r) !== 'undo') return null;
    const { lists, step } = this.live(r);
    const asked = lists[step] ?? [];
    const to = asked.includes(uid) ? this.next(r, ok ? 'yes' : 'no') : null;
    if (!to) return null;
    const now = this.h.now();
    this.h.tx(() => {
      this.set(id, {
        ...this.withApprover(r, step, uid),
        undo: '',
        ...(to.state === 'cancelled' ? { status: 'cancelled' as const, decided: now, by: uid } : {}),
      });
      this.write(id, ok ? 'undone' : 'kept', uid, { step, note });
      this.settled(id);
      this.plan(id);
    });
    this.showCard(id);
    if (ok) this.notify([r.uid], 'cancelled', id, uid, { more: 'undone', note });
    else this.notify([r.uid], 'no', id, uid, { more: 'kept', note });
    if (ok && r.cover) this.notify([r.cover], 'cancelled', id, uid, { more: 'cover' });
    return new Set([r.uid, uid, ...asked]);
  }

  /** The person no longer wants to cancel. */
  private keep(uid: string, id: number): Set<string> | null {
    const r = this.row(id);
    if (!r || r.uid !== uid || stateOf(r) !== 'undo' || !this.next(r, 'withdraw')) return null;
    const { lists, step } = this.live(r);
    this.h.tx(() => {
      this.set(id, { undo: '' });
      this.write(id, 'keep', uid);
      this.settled(id);
      this.plan(id);
    });
    return new Set([uid, ...(lists[step] ?? [])]);
  }

  /** The person reminds whoever it waits for, once a day. */
  private nudge(uid: string, id: number): Set<string> | string {
    const r = this.row(id);
    const state = r && stateOf(r);
    if (!r || r.uid !== uid || (state !== 'wait' && state !== 'undo')) return 'lv_gone';
    const today = this.h.today();
    const last = this.sql
      .exec<{ at: number | null }>("SELECT MAX(at) AS at FROM lv_log WHERE req = ? AND act = 'nudge'", id)
      .one().at;
    if (last !== null && thaiDay(last) === today) return 'lv_soon';
    const { lists, step } = this.live(r);
    this.write(id, 'nudge', uid, { step });
    this.notify(lists[step] ?? [], 'wait', id, uid, { more: 'nudge' });
    return new Set([uid, ...(lists[step] ?? [])]);
  }

  // ── one request, and the people ───────────────────────────────────────────────────────────────────────────

  private open(ws: WebSocket, uid: string, id: number) {
    const r = this.row(id);
    const detail = r && this.detail(r, uid);
    if (!detail) return this.err(ws, 'lv_gone');
    this.h.subscribe(ws);
    this.h.send(ws, { v: 1, t: 'lv.req', ...detail });
    // whoever looks at it has read its news
    const news = this.sql
      .exec('UPDATE lv_notice SET read = 1 WHERE uid = ? AND req = ? AND read = 0 RETURNING id', uid, id)
      .toArray();
    if (!news.length) return;
    this.sendNotices(uid);
    for (const p of this.h.peers()) if (p.uid === uid) this.h.send(p.ws, this.badge(uid));
  }

  /** The members somebody may file for, and for those who see all leave the days each has left. */
  private people(ws: WebSocket, uid: string) {
    this.seed();
    const all = this.h.perms(uid).has('leave.all');
    const period = this.period(this.h.today());
    const types = this.types();
    const used = all ? this.usedAll(period) : {};
    const rows = this.h
      .members()
      .map((who): LvPerson => {
        const team = this.teamOf(who)?.name;
        return {
          uid: who,
          ...(team ? { team } : {}),
          ...(this.mayFile(uid, who) ? { file: true as const } : {}),
          ...(all && {
            bal: Object.fromEntries(
              types.map((t) => [
                t.id,
                {
                  total: t.days * LV_DAY_MINS + this.extra(who, t, period),
                  used: used[who]?.[t.id]?.used ?? 0,
                  wait: used[who]?.[t.id]?.wait ?? 0,
                },
              ]),
            ),
          }),
        };
      })
      .filter((p) => p.file || p.bal);
    this.h.send(ws, { v: 1, t: 'lv.people', rows });
  }

  /** Somebody else answers in this person's place for some days. */
  private setSub(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'sub' }>) {
    if (!this.mayApprove(uid)) return this.err(ws, 'lv_forbidden');
    const today = this.h.today();
    const from = a.from ?? today;
    const to = a.to ?? from;
    if (a.uid !== null) {
      if (a.uid === uid || !this.mayApprove(a.uid)) return this.err(ws, 'lv_sub');
      const days = (lvDayNumber(to) ?? 0) - (lvDayNumber(from) ?? 0);
      if (days < 0 || days > 366 || to < today) return this.err(ws, 'lv_range');
    }
    this.h.tx(() => {
      this.sql.exec('DELETE FROM lv_subs WHERE uid = ?', uid);
      if (a.uid !== null)
        this.sql.exec('INSERT INTO lv_subs(uid, sub, from_d, to_d) VALUES (?, ?, ?, ?)', uid, a.uid, from, to);
    });
    this.stand = undefined;
    if (a.uid !== null) {
      const { text, mail } = standWords(this.nameOf(uid), from, to);
      this.h.push([a.uid], uid, 'lv:inbox', text);
      const { button: label, ...draft } = mail;
      this.h.mail([a.uid], { ...draft, id: `lv:sub:${this.h.now()}` }, { label, query: 'leave=inbox' });
    }
    this.refreshAll();
  }

  // ── documents ─────────────────────────────────────────────────────────────────────────────────────────────

  /** A document for a member's own request, now or later. */
  private attach(uid: string, id: number, ids: string[]): Set<string> | string {
    const r = this.row(id);
    if (!r || r.uid !== uid || r.status === 'no' || r.status === 'cancelled') return 'lv_gone';
    if (!ids.length || !this.files.mayUse(uid, ids, id)) return 'lv_files';
    const { lists, step } = this.live(r);
    this.h.tx(() => {
      this.files.use(ids, id);
      this.write(id, 'file', uid);
    });
    const waits = stateOf(r) === 'wait' || stateOf(r) === 'undo';
    const people = waits ? (lists[step] ?? []) : r.auto ? this.heard(r) : this.agreed(r);
    // sent back: whoever sent it back hears of it when it comes again
    if (!r.back) this.notify(people, waits ? 'wait' : 'auto', id, uid, { more: 'file' });
    return new Set([uid, ...people]);
  }

  /** Take a document out: an upload that is not used yet, or one of a request that nobody has decided. */
  private detach(uid: string, file: string): Set<string> | string {
    const f = this.files.row(file);
    if (!f) return 'lv_gone';
    if (f.req === null) {
      if (f.uid !== uid) return 'lv_gone';
      this.files.drop([file]);
      return new Set();
    }
    const r = this.row(f.req);
    if (!r || r.uid !== uid || r.status !== 'wait') return 'lv_gone';
    this.h.tx(() => {
      this.files.drop([file]);
      this.write(r.id, 'unfile', uid);
    });
    const { lists, step } = this.live(r);
    return new Set([uid, ...(lists[step] ?? [])]);
  }

  /** The document, if this person may open it now: an unused upload is its uploader's alone. */
  fileFor(uid: string, id: string): LvFile | null {
    const f = this.files.row(id);
    if (!f || !this.h.member(uid)) return null;
    const { req, uid: by, ...file } = f;
    if (req === null) return by === uid ? file : null;
    const r = this.row(req);
    // with the reason, or not at all: a sick note says more than the reason does
    return r && this.view(r, uid)?.reason !== undefined ? file : null;
  }

  // ── reminders ─────────────────────────────────────────────────────────────────────────────────────────────

  /** Whether the owner is still to be asked as well when nobody answers for the days the house has set. */
  private mayRise(r: ReqRow): boolean {
    const state = stateOf(r);
    if (!this.riseDays() || (state !== 'wait' && state !== 'undo')) return false;
    const owner = this.h.ownerUid();
    const { lists, step } = this.live(r);
    return r.uid !== owner && !lists[step]?.includes(owner);
  }

  /** The morning on which whoever it waits for hears of it again, or null when it waits for nobody. */
  private nextCall(r: ReqRow, days = this.days()): number | null {
    const state = stateOf(r);
    if (state !== 'wait' && state !== 'back' && state !== 'undo') return null;
    const now = this.h.now();
    const soon = leaveRemind(now, 1, LONG_AGO, days);
    if (soon === null) return null;
    const turns: (number | null)[] = [];
    const every = this.remindDays();
    if (every && r.nudged < LV_REMIND_TIMES)
      turns.push(r.nudged ? soon : leaveRemind(r.asked, every, state === 'undo' ? LONG_AGO : r.from_d, days));
    if (this.mayRise(r)) turns.push(leaveRemind(r.asked, this.riseDays(), LONG_AGO, days));
    // a morning that has passed, because the house changed its rules since, is made up for on the next one
    const at = turns.filter((t) => t !== null).map((t) => (t > now ? t : soon));
    return at.length ? Math.min(...at) : null;
  }
  private plan(id: number, days?: WorkDays) {
    const r = this.row(id);
    if (r) this.set(id, { remind: this.nextCall(r, days) });
  }
  private planAll() {
    const days = this.days();
    for (const r of this.waiting()) this.set(r.id, { remind: this.nextCall(r, days) });
  }

  /** The house's alarm: bring up what waits, and let go of uploads that nothing used. */
  tick() {
    const now = this.h.now();
    this.files.sweep();
    const due = this.sql.exec<ReqRow>('SELECT * FROM lv_reqs WHERE remind <= ? ORDER BY id LIMIT 500', now).toArray();
    if (!due.length) return;
    const days = this.days();
    /** What each approver hears about this morning. */
    const calls = new Map<string, Call[]>();
    const touched = new Set<string>();
    for (const r of due)
      this.h.tx(() => {
        for (const [uid, call] of this.bringUp(r, now, days)) {
          calls.set(uid, [...(calls.get(uid) ?? []), call]);
          touched.add(uid);
        }
        touched.add(r.uid);
      });
    for (const [uid, list] of calls) {
      const [first] = list;
      if (!first) continue;
      if (list.length === 1) {
        this.reach([uid], 'wait', first.req, '', { more: first.more });
        continue;
      }
      // several at once are one push and one mail
      this.h.push([uid], '', 'lv:inbox', waitingText(list.length));
      const rows = list.flatMap(({ req }) => this.row(req) ?? []);
      const { button: label, ...draft } = waitingMail(rows.map((r) => this.facts(r)));
      this.h.mail(
        [uid],
        { ...draft, id: `lv:wait:${this.h.today()}`, thread: 'lv:wait' },
        { label, query: 'leave=inbox' },
      );
    }
    this.refresh(touched);
  }

  /** One request that has waited until this morning: who has to hear of it, and as what. */
  private bringUp(r: ReqRow, now: number, days: WorkDays): [string, Call][] {
    const state = stateOf(r);
    if (!r.asked) {
      // from before anybody was reminded: it takes its turn from here on
      this.set(r.id, { asked: r.at });
      this.plan(r.id, days);
      return [];
    }
    const out: [string, Call][] = [];
    const passed = (n: number, first: string) => {
      const at = leaveRemind(r.asked, n, first, days);
      return at !== null && at <= now;
    };
    const { lists, step } = this.live(r);
    const every = this.remindDays();
    if (this.mayRise(r) && passed(this.riseDays(), LONG_AGO)) {
      const owner = this.h.ownerUid();
      this.set(r.id, this.withApprover(r, step, owner));
      this.write(r.id, 'rise', '', { step });
      this.ring([owner], 'wait', r.id, '', 'rise');
      out.push([owner, { req: r.id, more: 'rise' }]);
    }
    const first = state === 'undo' ? LONG_AGO : r.from_d;
    if (every && r.nudged < LV_REMIND_TIMES && (r.nudged || passed(every, first))) {
      this.set(r.id, { nudged: r.nudged + 1 });
      this.write(r.id, 'remind', '', { step });
      if (state === 'back') this.notify([r.uid], 'no', r.id, '', { more: 'back' });
      else
        for (const uid of this.ring(lists[step] ?? [], 'wait', r.id, '', 'remind'))
          out.push([uid, { req: r.id, more: 'remind' }]);
    }
    this.plan(r.id, days);
    return out;
  }

  /** When the house has to look here again. */
  deadline(): number | null {
    const { at } = this.sql
      .exec<{ at: number | null }>('SELECT MIN(remind) AS at FROM lv_reqs WHERE remind IS NOT NULL')
      .one();
    const times = [at, this.files.deadline()].filter((t) => t !== null);
    return times.length ? Math.min(...times) : null;
  }

  // ── people who leave ──────────────────────────────────────────────────────────────────────────────────────

  /** Someone left, was removed or asked to be forgotten: their requests, notices and team place go, cards too. */
  gone(uid: string) {
    const touched = new Set<string>();
    const cards: { ch: number; chat: number }[] = [];
    this.h.tx(() => {
      for (const r of this.sql.exec<ReqRow>('SELECT * FROM lv_reqs WHERE uid = ?', uid).toArray()) {
        if (r.ch && r.chat) cards.push({ ch: r.ch, chat: r.chat });
        for (const step of this.approversOf(r)) for (const u of step) touched.add(u);
        if (r.cover) touched.add(r.cover);
        this.files.dropOf(r.id);
        this.sql.exec('DELETE FROM lv_log WHERE req = ?', r.id);
        // nobody else's notice may point at it either
        this.sql.exec('DELETE FROM lv_notice WHERE req = ?', r.id);
      }
      this.sql.exec('DELETE FROM lv_reqs WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM lv_notice WHERE uid = ? OR actor = ?', uid, uid);
      this.sql.exec('DELETE FROM lv_group_members WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM lv_heads WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM lv_adj WHERE uid = ?', uid);
      this.sql.exec("UPDATE lv_adj SET by = '' WHERE by = ?", uid);
      this.sql.exec('DELETE FROM lv_subs WHERE uid = ?1 OR sub = ?1', uid);
      this.stand = undefined;
      this.files.forget(uid);
      // what they did to somebody else's request stays in its history, without their name or their words
      this.sql.exec("UPDATE lv_log SET who = ?, note = '' WHERE who = ?", ERASED, uid);
      this.sql.exec("UPDATE lv_reqs SET by = ?, note = '' WHERE by = ?", ERASED, uid);
      this.sql.exec("UPDATE lv_reqs SET filer = '' WHERE filer = ?", uid);
      this.sql.exec("UPDATE lv_reqs SET cover = '' WHERE cover = ?", uid);
      for (const r of this.sql.exec<ReqRow>("SELECT * FROM lv_reqs WHERE back <> ''").toArray())
        if (parse<Partial<Asked>>(r.back, {}).by === uid)
          this.set(r.id, { back: JSON.stringify({ by: ERASED, at: r.asked, note: '' } satisfies Asked) });
      // a person who can no longer approve is dropped from what still waits; a step left empty is dropped too,
      // and a request left with none goes to the owner
      for (const r of this.waiting()) {
        const lists = this.approversOf(r);
        if (!lists.some((l) => l.includes(uid))) continue;
        const need = parse<boolean[]>(r.need, []);
        const kinds = parse<string[]>(r.kinds, []);
        const steps = lists
          .map((l, i) => ({
            list: l.filter((u) => u !== uid),
            need: need[i] ?? false,
            kind: kinds[i] ?? (need[i] === false ? 'owner' : 'member'),
          }))
          .filter((s, i) => i < r.step || s.list.length > 0);
        if (steps.length <= r.step) steps.push({ list: [this.h.ownerUid()], need: false, kind: 'owner' });
        this.set(r.id, {
          approvers: JSON.stringify(steps.map((s) => s.list)),
          need: JSON.stringify(steps.map((s) => s.need)),
          kinds: JSON.stringify(steps.map((s) => s.kind)),
        });
        touched.add(r.uid);
        const now = this.row(r.id);
        if (!now || r.back) continue;
        const { lists: left, step } = this.live(now);
        for (const u of left[step] ?? []) touched.add(u);
        this.notify(left[step] ?? [], 'wait', r.id, '', r.undo ? { more: 'undo' } : {});
      }
      // what is decided keeps its steps, and the place of this person in them without saying who it was
      this.sql.exec(
        'UPDATE lv_reqs SET approvers = replace(approvers, ?1, ?2) WHERE instr(approvers, ?1) > 0',
        JSON.stringify(uid),
        JSON.stringify(ERASED),
      );
    });
    for (const c of cards) this.h.cardGone(c.ch, c.chat);
    touched.delete(uid);
    this.refresh(touched);
  }
}

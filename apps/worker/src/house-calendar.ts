import {
  CAL_AHEAD_DAYS,
  CAL_ALSO,
  CAL_BACK_DAYS,
  CAL_FREE_DAYS,
  CAL_ITEMS_MAX,
  CAL_LEAVE,
  CAL_MINE_MAX,
  CAL_MOVES_MAX,
  CAL_NOTICES_KEPT,
  CAL_ROWS_MAX,
  CAL_VIEW_DAYS,
  CAL_VIEWS,
  CAL_WHOLE_DAY_START,
  type CalAction,
  type CalAlso,
  type CalAnswer,
  type CalBusy,
  type CalCfg,
  type CalDraft,
  type CalEntry,
  type CalItem,
  type CalLeave,
  type CalMe,
  type CalNo,
  type CalNotice,
  type CalNoticeKind,
  type CalReply,
  type CalRule,
  type CalTime,
  GAME_LABELS,
  type HouseEvent,
  type LvHoliday,
  type OfficeBooking,
  type Perm,
  type SpaceClientMsg,
  type SpaceServerMsg,
} from '@tangwong/protocol';
import { thHolidayShort } from '@tangwong/protocol/holidays';
import { clockSpan, type OffRow, offDays, offUntil } from './calendar-off';
import {
  calClash,
  calDates,
  calFree,
  calIcs,
  DAY_MINS,
  dateOf,
  dayNr,
  type IcsEntry,
  msOf,
  type Span,
  thaiMinutes,
} from './calendar-rust';
import { taskEntries } from './calendar-tasks';
import {
  openTo,
  type TeamBusy,
  type TeamRoom,
  type TeamScope,
  teamBusy,
  teamEntries,
  teamRooms,
} from './calendar-team';
import { type CalFacts, calMail, calText, isDue, morning } from './calendar-words';
import type { HouseDraft } from './house-mail';
import type { LeaveSpan } from './leave';
import { type WorkDays, workDays } from './leave-rust';
import { WorkBudget } from './space-rate';

/*
 * The calendar of a house (ADR 0057): its appointments and important dates in SpaceDO's SQLite, and one view of
 * everything in the house that has a date, with only a small host interface into SpaceDO. Nothing is copied into the
 * calendar: standups, booked rooms, plans, cards, leave, holidays and what the team rooms have (ADR 0058) are read where
 * they live, with their own rules about who may see them. The days of a repeating item, free times and clashes are
 * computed in Rust (`calendar-rust.ts`); the words are in `calendar-words.ts`.
 */

export type CalendarMsg = Extract<SpaceClientMsg, { t: 'cal' }>;

export interface CalendarHost {
  sql: SqlStorage;
  tx<T>(fn: () => T): T;
  now(): number;
  /** An active member of the house (not banned, not gone). */
  member(uid: string): { name: string } | undefined;
  members(): string[];
  perms(uid: string): ReadonlySet<Perm>;
  /** False while this person asks too much at once: looking through a whole house costs more than an ordinary message. */
  mayLook(uid: string): boolean;
  peers(): { ws: WebSocket; uid: string }[];
  /** This socket shows the calendar. It hears of the next change to it, once, and then asks again. */
  subscribe(ws: WebSocket): void;
  /** Something that the calendar shows changed: tell those sockets. */
  moved(): void;
  send(ws: WebSocket, msg: SpaceServerMsg): void;
  /** A push to people who are not in the house right now, or with `here` to everybody. */
  push(uids: string[], actor: string, key: string, body: string, here?: boolean): void;
  mail(uids: string[], draft: Omit<HouseDraft, 'action'>, action: { label: string; query: string }): void;
  /** The next reminder may have moved: look at the alarm again. */
  wake(): void;
  /** The meeting rooms, with the time and weekdays of their daily standup ('' for none). */
  rooms(): { zone: string; name: string; daily: string; days: readonly number[] }[];
  bookings(): readonly OfficeBooking[];
  /** Plans to play or meet that begin from one time up to another. */
  plans(from: number, to: number): readonly HouseEvent[];
  /** The weekdays the house works, and its holidays in order. */
  days(): { week: number[]; holidays: LvHoliday[] };
  /**
   * Approved leave in a range of days. What the viewer may open has its number, and with `only` the rest is left out.
   */
  leave(from: string, to: string, viewer?: string, only?: boolean): LeaveSpan[];
  /** Leave that nobody has agreed to yet: what this person asked for, and what waits for their answer. */
  asked(from: string, to: string, uid: string): LeaveSpan[];
  teams(): TeamScope;
  /** This person looks at the calendar: the Trello boards it shows are read again when that was a while ago. */
  boards(uid: string): void;
  /** The address of somebody's calendar for other programs, or its path below that of the site. */
  feed(secret: string): string;
}

type Row = {
  id: number;
  uid: string;
  name: string;
  kind: 'meet' | 'day';
  title: string;
  day: string;
  days: number;
  t1: number | null;
  mins: number;
  place: string;
  zone: string;
  note: string;
  vis: 'house' | 'guests';
  everyone: number;
  rule: string;
  last: string;
  remind: number | null;
  at: number;
  changed: number;
  seq: number;
  next: number | null;
};
type GuestRow = { item: number; uid: string; own: string; invited: number; answer: CalReply | '' };
type MoveRow = { item: number; own: string; gone: number; day: string; data: string };
/** One time of an item. `own` is the rule's day for it, or simply its day when it does not repeat. */
type Time = CalTime & { own: string; moved?: boolean };
/** What was done to single times of an item, by their own day: moved there, or taken out (null). */
type Moves = ReadonlyMap<string, CalTime | null>;
type People = { invited: string[]; answers: Map<string, CalReply | ''> };
type Edit = Extract<CalAction, { op: 'edit' }>;
type No = { is: 'no'; no: CalNo; day?: string; what?: string };

const THAI = 7 * 3_600_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** What has no end. */
const FOREVER = '9999-12-31';
/** How far to look for the next time of something that repeats every few years. */
const HORIZON = 6 * 366;
/** A holiday can move a time by this many days (`SHIFT` in the kernel). */
const SHIFT = 31;
/** A plan to play has no end. This long is what the calendar draws for it. */
const PLAN_MINS = 60;
const DAILY_MINS = 15;
/** Names shown on one entry. */
const WHO_MAX = 40;
/** A reminder that is later than this helps nobody any more. */
const LATE = HOUR;
/** Half past seven, when the list of the day goes out. */
const MORNING_MINS = 450;
/** Something that is over stays for two years. */
const KEEP_DAYS = 731;
/** The time that a room is checked for: bookings reach half a year, appointments go on. */
const ROOM_DAYS = 366;
/** The holidays that a form is told: those of the coming year and a bit. */
const DAYS_AHEAD = 400;
const FEED_BACK = 31;
const FEED_AHEAD = 366;
const SLOTS = 12;
/** What one member may put into the bells of others: this much at once, and then so much a second. */
const BELLS_BURST = 2000;
const BELLS_PER_SECOND = 20;
const NO_MOVES: Moves = new Map();
const NOBODY: People = { invited: [], answers: new Map() };
/** For the list of the day and other calendars: everything but leave that nobody has agreed to. */
const SETTLED: ReadonlySet<CalAlso> = new Set(CAL_ALSO.filter((kind) => kind !== 'ask'));

const no = (code: CalNo, more: { day?: string; what?: string } = {}): No => ({ is: 'no', no: code, ...more });
const thaiDate = (at: number) => new Date(at + THAI).toISOString().slice(0, 10);
const clockMins = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

function spanOf(t: CalTime): Span {
  const start = dayNr(t.day) * DAY_MINS;
  if (t.t1 === undefined) return [start, start + (t.days ?? 1) * DAY_MINS];
  return [start + t.t1, start + t.t1 + Math.max(1, t.mins ?? 0)];
}
/** The last day that it touches. */
const lastDay = (t: CalTime) => dateOf(Math.floor((spanOf(t)[1] - 1) / DAY_MINS));
const startOf = (t: CalTime) => msOf(t.day, t.t1 ?? CAL_WHOLE_DAY_START);
const sameTime = (a: CalTime, b: CalTime) =>
  a.day === b.day && a.t1 === b.t1 && (a.days ?? 1) === (b.days ?? 1) && (a.mins ?? 0) === (b.mins ?? 0);
/** Who may know of leave in this room. */
const roomKey = (room: TeamRoom) => [[...room.people], [...room.admins]];

export class HouseCalendar {
  /** One change to an appointment of the whole house rings the bell of every member, so bells are counted, not messages. */
  private readonly bells = new WorkBudget(BELLS_BURST, BELLS_PER_SECOND);

  constructor(private readonly h: CalendarHost) {}

  private get sql() {
    return this.h.sql;
  }
  private nameOf(uid: string): string {
    return this.h.member(uid)?.name ?? 'อดีตสมาชิก';
  }
  private today(): string {
    return thaiDate(this.h.now());
  }

  // ── settings ──────────────────────────────────────────────────────────────────────────────────────────────

  private kv(k: string): string | undefined {
    return this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v;
  }
  private setKv(k: string, value: string | null) {
    if (value === null) this.sql.exec('DELETE FROM kv WHERE k = ?', k);
    else this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', k, value);
  }
  private cfg(): CalCfg {
    const saved = JSON.parse(this.kv('cal:cfg') ?? '{}') as Partial<CalCfg>;
    return { leave: CAL_LEAVE[1], open: 540, close: 1080, view: CAL_VIEWS[0], ...saved };
  }
  /** For the leave form, which says so before anything is sent. */
  leaveShown(): CalLeave {
    return this.cfg().leave;
  }
  private work(): WorkDays {
    const { week, holidays } = this.h.days();
    return workDays(
      week,
      holidays.map((h) => h.day),
    );
  }

  /** The working days for a loop over items: read when the first of them needs them, and only once. */
  private lazyWork(): () => WorkDays {
    let days: WorkDays | undefined;
    return () => {
      days ??= this.work();
      return days;
    };
  }

  // ── items ─────────────────────────────────────────────────────────────────────────────────────────────────

  private row(id: number): Row | undefined {
    return this.sql.exec<Row>('SELECT * FROM cal_items WHERE id = ?', id).toArray()[0];
  }
  private timeOf(r: Row): CalTime {
    return {
      title: r.title,
      day: r.day,
      ...(r.t1 === null ? r.days > 1 && { days: r.days } : { t1: r.t1, mins: r.mins }),
      ...(r.place && { place: r.place }),
      ...(r.zone && { zone: r.zone }),
      ...(r.note && { note: r.note }),
    };
  }
  private ruleOf(r: Row): CalRule | undefined {
    return r.rule ? (JSON.parse(r.rule) as CalRule) : undefined;
  }

  private movesOf(ids: readonly number[]): Map<number, Map<string, CalTime | null>> {
    const out = new Map<number, Map<string, CalTime | null>>();
    if (!ids.length) return out;
    for (const m of this.sql.exec<MoveRow>(
      'SELECT * FROM cal_moves WHERE item IN (SELECT value FROM json_each(?))',
      JSON.stringify(ids),
    )) {
      let of = out.get(m.item);
      if (!of) {
        of = new Map();
        out.set(m.item, of);
      }
      of.set(m.own, m.gone ? null : (JSON.parse(m.data) as CalTime));
    }
    return out;
  }

  private peopleOf(ids: readonly number[]): Map<number, People> {
    const out = new Map<number, People>();
    if (!ids.length) return out;
    for (const g of this.sql.exec<GuestRow>(
      'SELECT item, uid, own, invited, answer FROM cal_guests WHERE item IN (SELECT value FROM json_each(?)) ORDER BY at, uid',
      JSON.stringify(ids),
    )) {
      let of = out.get(g.item);
      if (!of) {
        of = { invited: [], answers: new Map() };
        out.set(g.item, of);
      }
      if (g.invited && !g.own) of.invited.push(g.uid);
      of.answers.set(g.own ? `${g.uid} ${g.own}` : g.uid, g.answer);
    }
    return out;
  }
  /** What somebody answered: for this one time, or else for all of it. */
  private answer(p: People, uid: string, own: string): CalReply | '' {
    return p.answers.get(`${uid} ${own}`) || p.answers.get(uid) || '';
  }
  private invites(r: Row, p: People, uid: string): boolean {
    return uid !== r.uid && (r.everyone ? !!this.h.member(uid) : p.invited.includes(uid));
  }

  /** Everybody it is for. An important date that the house sees is for the whole house. */
  private audience(r: Row, p: People, own: string): string[] {
    const all = r.everyone || (r.kind === 'day' && r.vis === 'house');
    const uids = all ? this.h.members() : [r.uid, ...p.invited].filter((uid) => this.h.member(uid));
    return uids.filter((uid) => this.answer(p, uid, own) !== 'no');
  }

  private sees(r: Row, p: People, uid: string): boolean {
    return r.vis === 'house' || r.uid === uid || this.invites(r, p, uid);
  }
  private mayChange(r: Row, uid: string): boolean {
    return r.uid === uid || this.h.perms(uid).has('board');
  }

  /** The times of an item that touch the days from `from` to `to`, with those that were moved in from elsewhere. */
  private times(r: Row, from: string, to: string, moves: Moves, work: () => WorkDays): Time[] {
    const base = this.timeOf(r);
    const rule = this.ruleOf(r);
    if (!rule) {
      const inside = base.day <= to && lastDay(base) >= from;
      return inside ? [{ ...base, own: r.day }] : [];
    }
    const out: Time[] = [];
    // an entry of several days, or one that goes on past midnight, may have begun before
    const reach = r.t1 === null ? r.days - 1 : 1;
    for (const [own, shown] of calDates(dayNr(r.day), rule, work(), dayNr(from) - reach, dayNr(to))) {
      const name = dateOf(own);
      if (moves.has(name)) continue;
      const time = { ...base, day: dateOf(shown), own: name };
      if (lastDay(time) >= from) out.push(time);
    }
    for (const [own, time] of moves)
      if (time && time.day <= to && lastDay(time) >= from) out.push({ ...time, own, moved: true });
    return out;
  }

  /** Items that may touch a range of days, with what was done to their single times and who is in them. */
  private near(from: string, to: string, where = '', ...args: (string | number)[]) {
    const rows = this.sql
      .exec<Row>(
        // a holiday can bring a time forward, so the first day of a repeating item is not a hard limit
        `SELECT * FROM cal_items WHERE last >= ? AND (day <= ? OR rule <> '') ${where} ORDER BY day, id`,
        from,
        to,
        ...args,
      )
      .toArray();
    const ids = rows.map((r) => r.id);
    return { rows, moves: this.movesOf(ids), people: this.peopleOf(ids) };
  }

  // ── the view ──────────────────────────────────────────────────────────────────────────────────────────────

  /** Rooms by zone, once for each question. */
  private rooms(): Map<string, string> {
    return new Map(this.h.rooms().map((room) => [room.zone, room.name]));
  }

  private itemEntries(uid: string, from: string, to: string): CalEntry[] {
    const work = this.lazyWork();
    const { rows, moves, people } = this.near(from, to);
    const out: CalEntry[] = [];
    for (const r of rows) {
      const p = people.get(r.id) ?? NOBODY;
      const seen = this.sees(r, p, uid);
      // who may not see it still sees that the room is taken
      if (!seen && !r.zone && !moves.has(r.id)) continue;
      const invited = this.invites(r, p, uid);
      for (const t of this.times(r, from, to, moves.get(r.id) ?? NO_MOVES, work)) {
        const when = {
          day: t.day,
          ...(t.days && { days: t.days }),
          ...(t.t1 !== undefined && { t1: t.t1, mins: t.mins ?? 0 }),
          ...(t.zone && { zone: t.zone }),
        };
        if (!seen) {
          if (t.zone) out.push({ k: 'room', id: `x${r.id}`, own: t.own, title: 'มีคนใช้ห้อง', busy: true, ...when });
          continue;
        }
        const mine = invited ? this.answer(p, uid, t.own) : '';
        const who = r.everyone ? [] : [r.uid, ...p.invited.filter((guest) => this.answer(p, guest, t.own) !== 'no')];
        out.push({
          k: r.kind,
          id: String(r.id),
          title: t.title,
          ...when,
          ...(r.rule && { own: t.own }),
          uid: r.uid,
          ...(r.kind === 'meet' && !r.everyone && who.length > 1 && { who: who.slice(0, WHO_MAX) }),
          ...(r.everyone && { all: true }),
          ...((r.uid === uid || (invited && mine !== 'no')) && { mine: true }),
          ...(invited && { my: mine || 'ask' }),
          ...(t.place && { place: t.place }),
          ...(r.vis === 'guests' && { closed: true }),
        });
      }
    }
    return out;
  }

  private dailyEntries(from: string, to: string, off: ReadonlySet<string>): CalEntry[] {
    const out: CalEntry[] = [];
    const rooms = this.h.rooms();
    for (const room of rooms) {
      if (!room.daily) continue;
      for (let nr = dayNr(from); nr <= dayNr(to); nr++) {
        const day = dateOf(nr);
        if (!room.days.includes((nr + 4) % 7) || off.has(day)) continue;
        out.push({
          k: 'daily',
          id: room.zone,
          title: rooms.length > 1 ? `สแตนด์อัป · ${room.name}` : 'สแตนด์อัป',
          day,
          t1: clockMins(room.daily),
          mins: DAILY_MINS,
          zone: room.zone,
        });
      }
    }
    return out;
  }

  private bookingEntries(uid: string, from: string, to: string): CalEntry[] {
    return this.h.bookings().flatMap((b): CalEntry[] => {
      const start = thaiMinutes(b.start);
      const day = dateOf(Math.floor(start / DAY_MINS));
      if (day < from || day > to) return [];
      return [
        {
          k: 'room',
          id: String(b.id),
          title: b.title,
          day,
          t1: start % DAY_MINS,
          mins: Math.round((b.end - b.start) / MINUTE),
          uid: b.uid,
          who: b.attendees.slice(0, WHO_MAX),
          zone: b.zone,
          ...(b.attendees.includes(uid) && { mine: true }),
        },
      ];
    });
  }

  private planEntries(uid: string, from: string, to: string): CalEntry[] {
    return this.h.plans(msOf(from, 0), msOf(to, DAY_MINS) - 1).map((e): CalEntry => {
      const start = thaiMinutes(e.at);
      // a plan is open to all and asks nobody, so there is no answer to wait for
      const my = e.waiting?.includes(uid) ? 'maybe' : e.rsvp[uid];
      const who = Object.keys(e.rsvp).filter((guest) => e.rsvp[guest] !== 'no');
      return {
        k: 'event',
        id: String(e.id),
        title: `นัดวง${GAME_LABELS[e.game]}${e.note ? ` · ${e.note}` : ''}`,
        day: dateOf(Math.floor(start / DAY_MINS)),
        t1: start % DAY_MINS,
        mins: PLAN_MINS,
        uid: e.uid,
        who: who.slice(0, WHO_MAX),
        ...(my && { my }),
        ...((my === 'yes' || my === 'maybe') && { mine: true }),
      };
    });
  }

  private leaveEntries(uid: string, from: string, to: string, show: CalLeave, asked: boolean): CalEntry[] {
    const rows = [
      // a house that keeps leave out of the calendar still shows it to those who read it anyway
      ...this.h.leave(from, to, uid, show === 'none'),
      ...(asked ? this.h.asked(from, to, uid) : []),
    ];
    return rows.map((l): CalEntry => {
      const own = l.uid === uid;
      // whoever has to answer a request reads in it what it is for
      const what = show === 'type' || own || l.wait ? l.type : 'ลา';
      const half = l.from === l.to ? { full: '', hours: '', am: ' ครึ่งเช้า', pm: ' ครึ่งบ่าย' }[l.part] : '';
      // somebody can leave twice on one day
      const again = { full: '', am: '', pm: ' pm', hours: ` ${l.t1}` }[l.part];
      return {
        k: 'leave',
        id: `${l.uid} ${l.from}${again}`,
        title: `${this.nameOf(l.uid)} ${l.wait ? 'ขอ' : ''}${what}${half}`,
        day: l.from,
        ...(l.part === 'hours'
          ? { t1: clockMins(l.t1), mins: clockMins(l.t2) - clockMins(l.t1) }
          : l.from !== l.to && { days: dayNr(l.to) - dayNr(l.from) + 1 }),
        uid: l.uid,
        ...(own && { mine: true }),
        ...(l.req !== undefined && { req: l.req }),
        ...(l.wait && { wait: l.wait }),
      };
    });
  }

  /** What the team rooms have, with the cards of their Trello boards (ADR 0058). */
  private teamEntries(uid: string, from: string, to: string, show: CalLeave, also: ReadonlySet<CalAlso>): CalEntry[] {
    const teams = this.h.teams();
    const now = this.h.now();
    const rooms = openTo(teamRooms(this.sql, teams, now), uid, teams);
    if (!rooms.length) return [];
    const name = (who: string) => this.h.member(who)?.name;
    return teamEntries(this.sql, rooms, teams.stamp, {
      ...{ uid, from, to, show, also, now, name },
      limit: CAL_ROWS_MAX,
    });
  }

  private holidayEntries(from: string, to: string, holidays: readonly LvHoliday[]): CalEntry[] {
    return holidays
      .filter((h) => h.day >= from && h.day <= to)
      .map((h) => ({ k: 'holiday', id: h.day, title: thHolidayShort(h.day, h.name), day: h.day }));
  }

  /**
   * Everything that one person sees between two days, in the order of the clock. `also`: what the page can show of the
   * kinds that came later. `mine`: of the boards only their own.
   */
  private entries(
    uid: string,
    from: string,
    to: string,
    leave: CalLeave,
    also: ReadonlySet<CalAlso>,
    mine = false,
  ): CalEntry[] {
    const { holidays } = this.h.days();
    const off = new Set(holidays.map((h) => h.day));
    const rows = [
      ...this.holidayEntries(from, to, holidays),
      ...this.itemEntries(uid, from, to),
      ...this.leaveEntries(uid, from, to, leave, also.has('ask')),
      ...this.teamEntries(uid, from, to, leave, also),
      ...this.dailyEntries(from, to, off),
      ...this.bookingEntries(uid, from, to),
      ...this.planEntries(uid, from, to),
      ...taskEntries(this.sql, uid, from, to, { limit: CAL_ROWS_MAX, mine }),
    ];
    // whole days first, then by the clock; what is longer comes before what is shorter
    return rows.sort(
      (a, b) =>
        (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) ||
        (a.t1 ?? -1) - (b.t1 ?? -1) ||
        (b.days ?? 1) - (a.days ?? 1) ||
        (b.mins ?? 0) - (a.mins ?? 0),
    );
  }

  private view(uid: string, { from, to, also = [] }: Extract<CalAction, { op: 'view' }>): CalAnswer {
    if (to < from || dayNr(to) - dayNr(from) >= CAL_VIEW_DAYS) return no('bad');
    const cfg = this.cfg();
    const rows = this.entries(uid, from, to, cfg.leave, new Set(CAL_ALSO.filter((kind) => also.includes(kind))));
    const cut = rows.length > CAL_ROWS_MAX;
    return {
      is: 'view',
      view: { from, to, rows: rows.slice(0, CAL_ROWS_MAX), ...(cut && { cut }), cfg, week: this.h.days().week },
    };
  }

  private open(uid: string, id: number, own?: string): CalAnswer {
    const r = this.row(id);
    const p = this.peopleOf([id]).get(id) ?? NOBODY;
    if (!r || !this.sees(r, p, uid)) return no('gone');
    const rule = this.ruleOf(r);
    let one: CalItem['one'];
    if (rule) {
      const moves = this.movesOf([id]).get(id) ?? NO_MOVES;
      // the time that was asked for, or else the next one, or the last there was
      const time = own ? this.timeAt(r, own, moves) : this.around(r, moves);
      if (!time) return no('gone');
      one = time;
    }
    const invited = this.invites(r, p, uid);
    const at = one?.own ?? r.day;
    const uids = r.everyone ? [...new Set([...p.answers.keys()].map((key) => key.split(' ')[0]!))] : p.invited;
    const item: CalItem = {
      ...this.timeOf(r),
      id: r.id,
      kind: r.kind,
      uid: r.uid,
      name: this.h.member(r.uid)?.name ?? r.name,
      vis: r.vis,
      ...(r.everyone && { all: true }),
      guests: uids
        .filter((guest) => guest !== r.uid)
        .map((guest) => {
          const answer = this.answer(p, guest, at);
          return { uid: guest, name: this.nameOf(guest), ...(answer && { answer }) };
        }),
      ...(rule && { rule }),
      ...(r.remind !== null && { remind: r.remind }),
      ...(one && { one }),
      ...(invited && { my: this.answer(p, uid, at) || 'ask' }),
      can: this.mayChange(r, uid),
      changed: r.changed,
    };
    return { is: 'item', item };
  }

  /** One time of a repeating item by its own day, if there is such a time. */
  private timeAt(r: Row, own: string, moves: Moves): Time | null {
    const moved = moves.get(own);
    if (moved === null) return null;
    if (moved) return { ...moved, own, moved: true };
    const nr = dayNr(own);
    const turn = calDates(dayNr(r.day), this.ruleOf(r)!, this.work(), nr - SHIFT, nr + SHIFT).find((t) => t[0] === nr);
    return turn ? { ...this.timeOf(r), day: dateOf(turn[1]), own } : null;
  }

  /** The time of a repeating item that is on now or comes next, or the last one it had. */
  private around(r: Row, moves: Moves): Time | null {
    const today = this.today();
    const work = this.lazyWork();
    const next = this.times(r, today, dateOf(dayNr(today) + HORIZON), moves, work).sort((a, b) =>
      a.day < b.day ? -1 : 1,
    )[0];
    return next ?? this.times(r, r.day, today, moves, work).at(-1) ?? null;
  }

  // ── making and changing ───────────────────────────────────────────────────────────────────────────────────

  /** A draft with what does not belong together taken out, and its first day where the rule really begins. */
  private tidy(uid: string, a: CalDraft): CalDraft | No {
    const today = dayNr(this.today());
    const start = dayNr(a.day);
    if (start < today - CAL_BACK_DAYS || start > today + CAL_AHEAD_DAYS) return no('far');
    const timed = a.t1 !== undefined;
    const invites = a.kind === 'meet';
    const out: CalDraft = {
      kind: a.kind,
      title: a.title,
      day: a.day,
      ...(timed ? { t1: a.t1, mins: a.mins ?? 60 } : (a.days ?? 1) > 1 && { days: a.days }),
      ...(a.place && { place: a.place }),
      ...(a.zone && invites && { zone: a.zone }),
      ...(a.note && { note: a.note }),
      vis: a.vis ?? 'house',
      ...(invites && a.all && { all: true }),
      guests:
        invites && !a.all ? [...new Set(a.guests ?? [])].filter((guest) => guest !== uid && this.h.member(guest)) : [],
      // whole days are brought up in the morning, some days before
      ...(a.remind !== undefined && { remind: timed ? a.remind : a.remind - (a.remind % DAY_MINS) }),
    } as CalDraft;
    if (out.zone && !this.rooms().has(out.zone)) return no('bad');
    if (!a.rule) return out;
    const { until, count, ...rest } = a.rule;
    const rule: CalRule = { ...rest, ...(until ? { until } : count && { count }) };
    const first = calDates(start, rule, this.work(), start - SHIFT, start + HORIZON, 1)[0];
    if (!first) return no('never');
    return { ...out, day: dateOf(first[0]), rule };
  }

  /** The last day that any time of it touches. */
  private lastOf(r: Pick<Row, 'day' | 'days' | 't1' | 'mins'>, rule: CalRule | undefined, moves: Moves): string {
    const reach = (day: string) =>
      lastDay({ title: '', day, ...(r.t1 === null ? { days: r.days } : { t1: r.t1, mins: r.mins }) });
    let last = reach(r.day);
    if (rule) {
      if (!rule.until && !rule.count) return FOREVER;
      const start = dayNr(r.day);
      const turns = calDates(start, rule, this.work(), start - SHIFT, start + 40 * 366);
      const end = turns.reduce((max, turn) => Math.max(max, turn[1]), start);
      // the answer has room for this many. A longer one ends somewhere behind them
      last = turns.length < 7000 ? reach(dateOf(end)) : FOREVER;
    }
    for (const time of moves.values()) if (time && lastDay(time) > last) last = lastDay(time);
    return last;
  }

  /** Whether something else has the room at one of these times. Whoever may not see it only learns that it is taken. */
  private taken(uid: string, zone: string, mine: readonly Time[], skip: number): No | null {
    if (!mine.length) return null;
    const days = mine.map((t) => t.day).sort();
    const [from, to] = [days[0]!, dateOf(dayNr(days.at(-1)!) + 2)];
    const others: { span: Span; day: string; title: string }[] = this.h
      .bookings()
      .filter((b) => b.zone === zone)
      .map((b) => ({ span: [thaiMinutes(b.start), thaiMinutes(b.end)], day: thaiDate(b.start), title: b.title }));
    const { rows, moves, people } = this.near(from, to, 'AND id <> ?', skip);
    const work = this.lazyWork();
    for (const r of rows) {
      const own = moves.get(r.id) ?? NO_MOVES;
      if (r.zone !== zone && ![...own.values()].some((t) => t?.zone === zone)) continue;
      const seen = this.sees(r, people.get(r.id) ?? NOBODY, uid);
      for (const t of this.times(r, from, to, own, work))
        if (t.zone === zone) others.push({ span: spanOf(t), day: t.day, title: seen ? t.title : '' });
    }
    const hit = calClash(
      mine.map(spanOf),
      others.map((o) => o.span),
    );
    if (!hit) return null;
    const what = others[hit.other]!.title;
    return no('room', { day: mine[hit.mine]!.day, ...(what && { what }) });
  }
  /** The times of a draft for which its room must be free: those of the coming year. */
  private roomTimes(d: CalDraft): Time[] {
    const from = [d.day, this.today()].sort()[1]!;
    const row = { ...this.columns(d), rule: d.rule ? JSON.stringify(d.rule) : '' } as Row;
    return this.times(row, from, dateOf(dayNr(from) + ROOM_DAYS), NO_MOVES, this.lazyWork());
  }

  /** For the bookings of the office (`office.book`): whether an appointment has the room then. */
  roomTaken(zone: string, from: number, to: number): boolean {
    const time = {
      title: '',
      day: thaiDate(from),
      t1: thaiMinutes(from) % DAY_MINS,
      mins: Math.ceil((to - from) / MINUTE),
    };
    const [first, last] = [time.day, lastDay(time)];
    const { rows, moves } = this.near(first, last);
    const work = this.lazyWork();
    const spans = rows.flatMap((r) =>
      this.times(r, first, last, moves.get(r.id) ?? NO_MOVES, work)
        .filter((t) => t.zone === zone)
        .map(spanOf),
    );
    return calClash([spanOf(time)], spans) !== null;
  }

  private columns(d: CalDraft) {
    return {
      title: d.title,
      day: d.day,
      days: d.days ?? 1,
      t1: d.t1 ?? null,
      mins: d.t1 === undefined ? 0 : (d.mins ?? 60),
      place: d.place ?? '',
      zone: d.zone ?? '',
      note: d.note ?? '',
    };
  }

  private invite(id: number, uids: Iterable<string>) {
    const now = this.h.now();
    for (const uid of uids)
      this.sql.exec(
        "INSERT OR IGNORE INTO cal_guests(item, uid, own, invited, answer, at) VALUES (?, ?, '', 1, '', ?)",
        id,
        uid,
        now,
      );
  }

  private insert(uid: string, d: CalDraft): number {
    const now = this.h.now();
    const c = this.columns(d);
    const { id } = this.sql
      .exec<{ id: number }>(
        `INSERT INTO cal_items(uid, name, kind, title, day, days, t1, mins, place, zone, note, vis, everyone, rule, last, remind, at, changed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        uid,
        this.nameOf(uid),
        d.kind,
        c.title,
        c.day,
        c.days,
        c.t1,
        c.mins,
        c.place,
        c.zone,
        c.note,
        d.vis ?? 'house',
        d.all ? 1 : 0,
        d.rule ? JSON.stringify(d.rule) : '',
        this.lastOf(c, d.rule, NO_MOVES),
        d.remind ?? null,
        now,
        now,
      )
      .one();
    this.invite(id, d.guests ?? []);
    this.plan(id);
    return id;
  }

  private add(uid: string, a: CalDraft): CalAnswer {
    const d = this.tidy(uid, a);
    if ('is' in d) return d;
    this.sql.exec('DELETE FROM cal_items WHERE last < ?', dateOf(dayNr(this.today()) - KEEP_DAYS));
    this.sweep();
    const full = this.full(uid);
    if (full) return full;
    const taken = d.zone && this.taken(uid, d.zone, this.roomTimes(d), 0);
    if (taken) return taken;
    const id = this.h.tx(() => this.insert(uid, d));
    this.tell(this.guestsOf(id), 'new', id, uid);
    this.h.moved();
    return { is: 'done', id, day: d.day };
  }

  /** Why no other item of this person fits, if so. What is over does not count. */
  private full(uid: string): No | null {
    const { all, mine } = this.sql
      .exec<{ all: number; mine: number }>(
        'SELECT COUNT(*) AS "all", COUNT(CASE WHEN uid = ? THEN 1 END) AS mine FROM cal_items WHERE last >= ?',
        uid,
        this.today(),
      )
      .one();
    return all >= CAL_ITEMS_MAX ? no('full') : mine >= CAL_MINE_MAX ? no('mine') : null;
  }

  private guestsOf(id: number): string[] {
    const r = this.row(id);
    if (!r) return [];
    const p = this.peopleOf([id]).get(id) ?? NOBODY;
    return r.everyone ? this.h.members() : p.invited;
  }

  private change(uid: string, a: Edit): CalAnswer {
    const r = this.row(a.id);
    const p = this.peopleOf([a.id]).get(a.id) ?? NOBODY;
    if (!r || !this.sees(r, p, uid)) return no('gone');
    if (!this.mayChange(r, uid)) return no('denied');
    const { op: _op, id: _id, scope, own, ...draft } = a;
    const rule = this.ruleOf(r);
    if (!rule || scope === 'all') return this.changeAll(uid, r, p, draft);
    const moves = this.movesOf([r.id]).get(r.id) ?? NO_MOVES;
    const time = own ? this.timeAt(r, own, moves) : null;
    if (!own || !time) return no('gone');
    if (scope === 'one') return this.changeOne(uid, r, p, draft, time, moves);
    // from the first time on it is all of it
    return this.before(r, own) ? this.split(uid, r, p, draft, own) : this.changeAll(uid, r, p, draft);
  }

  /** How many times of a rule come before `own`. */
  private before(r: Row, own: string): number {
    const start = dayNr(r.day);
    const turns = calDates(start, this.ruleOf(r)!, this.work(), start - SHIFT, dayNr(own) + SHIFT);
    return turns.filter((turn) => turn[0] < dayNr(own)).length;
  }

  private changeAll(uid: string, r: Row, p: People, a: CalDraft): CalAnswer {
    // the maker of an item is no guest of it, whoever changes it
    const d = this.tidy(r.uid, { ...a, kind: r.kind });
    if ('is' in d) return d;
    const taken = d.zone && this.taken(uid, d.zone, this.roomTimes(d), r.id);
    if (taken) return taken;
    const c = this.columns(d);
    const rule = d.rule ? JSON.stringify(d.rule) : '';
    const old = this.timeOf(r);
    const time = { ...old, ...this.asTime(d) };
    const when = !sameTime(old, time) || r.rule !== rule;
    const where = r.place !== c.place || r.zone !== c.zone;
    const was = r.everyone ? this.h.members() : p.invited;
    this.h.tx(() => {
      // single times that were changed hang on the days of the rule, so they go with it
      if (r.day !== c.day || r.rule !== rule) this.sql.exec('DELETE FROM cal_moves WHERE item = ?', r.id);
      const moves = this.movesOf([r.id]).get(r.id) ?? NO_MOVES;
      this.sql.exec(
        `UPDATE cal_items SET title = ?, day = ?, days = ?, t1 = ?, mins = ?, place = ?, zone = ?, note = ?, vis = ?,
           everyone = ?, rule = ?, last = ?, remind = ?, changed = ?, seq = seq + 1 WHERE id = ?`,
        c.title,
        c.day,
        c.days,
        c.t1,
        c.mins,
        c.place,
        c.zone,
        c.note,
        d.vis ?? 'house',
        d.all ? 1 : 0,
        rule,
        this.lastOf(c, d.rule, moves),
        d.remind ?? null,
        this.h.now(),
        r.id,
      );
      const guests = new Set(d.guests);
      if (!d.all)
        for (const guest of new Set([...p.invited, ...[...p.answers.keys()].map((key) => key.split(' ')[0]!)]))
          if (!guests.has(guest)) this.sql.exec('DELETE FROM cal_guests WHERE item = ? AND uid = ?', r.id, guest);
      if (!d.all) this.invite(r.id, guests);
      // another time is another question
      if (when) {
        this.sql.exec("DELETE FROM cal_guests WHERE item = ? AND own <> ''", r.id);
        this.sql.exec("UPDATE cal_guests SET answer = '' WHERE item = ?", r.id);
      }
      this.plan(r.id);
    });
    const now = this.guestsOf(r.id);
    const [before, after] = [new Set(was), new Set(now)];
    this.tell(
      now.filter((guest) => !before.has(guest)),
      'new',
      r.id,
      uid,
    );
    if (when || where) this.tell([...now.filter((guest) => before.has(guest)), r.uid], 'edit', r.id, uid);
    const out = was.filter((guest) => !after.has(guest));
    this.settle(r.id, out);
    this.tellGone(
      r,
      old,
      out.filter((guest) => this.answer(p, guest, '') !== 'no'),
      uid,
    );
    this.h.moved();
    return { is: 'done', id: r.id, day: c.day };
  }

  private asTime(d: CalDraft): CalTime {
    const { title, day, days, t1, mins, place, zone, note } = d;
    return { title, day, days, t1, mins, place, zone, note };
  }

  private changeOne(uid: string, r: Row, p: People, a: CalDraft, old: Time, moves: Moves): CalAnswer {
    if (!moves.has(old.own) && moves.size >= CAL_MOVES_MAX) return no('moves');
    const { rule: _rule, ...single } = a;
    const d = this.tidy(r.uid, { ...single, kind: r.kind });
    if ('is' in d) return d;
    const time = JSON.parse(JSON.stringify(this.asTime(d))) as CalTime;
    const taken = time.zone && this.taken(uid, time.zone, [{ ...time, own: old.own }], r.id);
    if (taken) return taken;
    const when = !sameTime(old, time);
    this.h.tx(() => {
      this.sql.exec(
        'INSERT OR REPLACE INTO cal_moves(item, own, gone, day, data) VALUES (?, ?, 0, ?, ?)',
        r.id,
        old.own,
        time.day,
        JSON.stringify(time),
      );
      if (when) this.sql.exec('DELETE FROM cal_guests WHERE item = ? AND own = ?', r.id, old.own);
      this.touched(r);
    });
    if (when || old.place !== time.place || old.zone !== time.zone)
      this.tell([...this.audience(r, p, old.own), r.uid], 'edit', r.id, uid, { ...time, own: old.own });
    this.h.moved();
    return { is: 'done', id: r.id, day: time.day };
  }

  /** From `own` on it is an item of its own, with the people of the one it came from. */
  private split(uid: string, r: Row, p: People, a: CalDraft, own: string): CalAnswer {
    const rule = this.ruleOf(r)!;
    const before = this.before(r, own);
    const next = a.rule?.count && a.rule.count === rule.count ? { ...a.rule, count: rule.count - before } : a.rule;
    if (next?.count !== undefined && next.count < 1) return no('gone');
    const d = this.tidy(r.uid, { ...a, kind: r.kind, ...(next && { rule: next }) });
    if ('is' in d) return d;
    const full = this.full(r.uid);
    if (full) return full;
    const taken = d.zone && this.taken(uid, d.zone, this.roomTimes(d), r.id);
    if (taken) return taken;
    const changed = !sameTime({ ...this.timeOf(r), day: d.day }, this.asTime(d)) || d.day !== own;
    const id = this.h.tx(() => {
      this.endBefore(r, own);
      const made = this.insert(r.uid, d);
      // the name of whoever made the first one stays with it
      this.sql.exec('UPDATE cal_items SET name = ? WHERE id = ?', r.name, made);
      if (!changed)
        for (const [guest, answer] of p.answers)
          if (answer && !guest.includes(' '))
            this.sql.exec(
              `INSERT INTO cal_guests(item, uid, own, invited, answer, at) VALUES (?, ?, '', 1, ?, ?)
               ON CONFLICT(item, uid, own) DO UPDATE SET answer = excluded.answer`,
              made,
              guest,
              answer,
              this.h.now(),
            );
      return made;
    });
    const was = new Set(r.everyone ? this.h.members() : p.invited);
    const now = this.guestsOf(id);
    this.tell(
      now.filter((guest) => !was.has(guest)),
      'new',
      id,
      uid,
    );
    this.tell([...now.filter((guest) => was.has(guest)), r.uid], 'edit', id, uid);
    this.h.moved();
    return { is: 'done', id, day: d.day };
  }

  /** A repeating item ends before one of its days. */
  private endBefore(r: Row, own: string) {
    const { count: _count, ...rest } = this.ruleOf(r)!;
    const rule: CalRule = { ...rest, until: dateOf(dayNr(own) - 1) };
    this.sql.exec('DELETE FROM cal_moves WHERE item = ? AND own >= ?', r.id, own);
    this.sql.exec('DELETE FROM cal_guests WHERE item = ? AND own >= ?', r.id, own);
    this.sql.exec('UPDATE cal_items SET rule = ? WHERE id = ?', JSON.stringify(rule), r.id);
    this.touched(this.row(r.id)!);
  }

  /** Something about an item changed: when it ends, when it is brought up, and that programs outside should look again. */
  private touched(r: Row) {
    const moves = this.movesOf([r.id]).get(r.id) ?? NO_MOVES;
    this.sql.exec(
      'UPDATE cal_items SET last = ?, changed = ?, seq = seq + 1 WHERE id = ?',
      this.lastOf(r, this.ruleOf(r), moves),
      this.h.now(),
      r.id,
    );
    this.plan(r.id);
  }

  private remove(uid: string, a: Extract<CalAction, { op: 'del' }>): CalAnswer {
    const r = this.row(a.id);
    const p = this.peopleOf([a.id]).get(a.id) ?? NOBODY;
    if (!r || !this.sees(r, p, uid)) return no('gone');
    if (!this.mayChange(r, uid)) return no('denied');
    const people = [...this.audience(r, p, a.own ?? ''), r.uid];
    if (!r.rule || a.scope === 'all' || (a.scope === 'next' && a.own && !this.before(r, a.own))) {
      const moves = this.movesOf([r.id]).get(r.id) ?? NO_MOVES;
      const time = r.rule ? this.around(r, moves) : this.timeOf(r);
      this.h.tx(() => {
        this.sql.exec('DELETE FROM cal_items WHERE id = ?', r.id);
        this.sweep();
      });
      this.settle(r.id);
      this.tellGone(r, time ?? this.timeOf(r), people, uid);
    } else {
      const moves = this.movesOf([r.id]).get(r.id) ?? NO_MOVES;
      const time = a.own ? this.timeAt(r, a.own, moves) : null;
      if (!a.own || !time) return no('gone');
      const own = a.own;
      if (a.scope === 'one' && !moves.has(own) && moves.size >= CAL_MOVES_MAX) return no('moves');
      this.h.tx(() => {
        if (a.scope === 'next') return this.endBefore(r, own);
        this.sql.exec('INSERT OR REPLACE INTO cal_moves(item, own, gone) VALUES (?, ?, 1)', r.id, own);
        this.sql.exec('DELETE FROM cal_guests WHERE item = ? AND own = ?', r.id, own);
        this.touched(r);
      });
      this.tellGone(r, time, people, uid);
    }
    this.h.wake();
    this.h.moved();
    return { is: 'done', id: r.id };
  }

  /** What belonged to items that are gone. */
  private sweep() {
    for (const table of ['cal_guests', 'cal_moves'])
      this.sql.exec(`DELETE FROM ${table} WHERE item NOT IN (SELECT id FROM cal_items)`);
  }

  private reply(uid: string, a: Extract<CalAction, { op: 'answer' }>): CalAnswer {
    const r = this.row(a.id);
    const p = this.peopleOf([a.id]).get(a.id) ?? NOBODY;
    if (!r || !this.invites(r, p, uid)) return no('gone');
    const own = r.rule ? (a.own ?? '') : '';
    const moves = this.movesOf([r.id]).get(r.id) ?? NO_MOVES;
    const time = own ? this.timeAt(r, own, moves) : this.timeOf(r);
    if (!time) return no('gone');
    const same = this.answer(p, uid, own) === a.answer;
    this.h.tx(() => {
      // an answer for all of it takes the place of those for single times
      if (!own) this.sql.exec("DELETE FROM cal_guests WHERE item = ? AND uid = ? AND own <> ''", r.id, uid);
      this.sql.exec(
        `INSERT INTO cal_guests(item, uid, own, invited, answer, at) VALUES (?, ?, ?, 1, ?, ?)
         ON CONFLICT(item, uid, own) DO UPDATE SET answer = excluded.answer`,
        r.id,
        uid,
        own,
        a.answer,
        this.h.now(),
      );
    });
    // whoever asks the whole house reads the answers in the list, not one by one in the bell
    if (!same && !r.everyone)
      this.ring([r.uid], a.answer, r.id, own, uid, calText(a.answer, this.facts(r, time), this.nameOf(uid)));
    this.settle(r.id, [uid]);
    this.h.moved();
    return this.open(uid, a.id, a.own);
  }

  // ── when people have time ─────────────────────────────────────────────────────────────────────────────────

  private free(uid: string, a: Extract<CalAction, { op: 'free' }>): CalAnswer {
    const first = [a.from, this.today()].sort()[1]!;
    const base = dayNr(first);
    const length = dayNr(a.to) - base + 1;
    if (length < 1 || length > CAL_FREE_DAYS) return no('bad');
    const uids = [...new Set(a.uids)].filter((who) => this.h.member(who));
    if (!uids.length) return no('bad');
    const cfg = this.cfg();
    const work = this.work();
    const place = new Map(uids.map((who, i) => [who, i]));
    const midnight = base * DAY_MINS;
    type Busy = { who: number; span: Span; title?: string; leave?: boolean };
    const busy: Busy[] = [];
    const rooms: Span[] = [];
    const put = (who: string, span: Span, more: { title?: string; leave?: boolean } = {}) => {
      const at = place.get(who);
      if (at !== undefined) busy.push({ who: at, span: [span[0] - midnight, span[1] - midnight], ...more });
    };
    const { rows, moves, people } = this.near(first, a.to, 'AND id <> ? AND kind = ?', a.skip ?? 0, 'meet');
    for (const r of rows) {
      const p = people.get(r.id) ?? NOBODY;
      const seen = this.sees(r, p, uid);
      for (const t of this.times(r, first, a.to, moves.get(r.id) ?? NO_MOVES, () => work)) {
        if (a.zone && t.zone === a.zone) rooms.push(spanOf(t));
        // whoever has not answered yet is counted as busy, as it was them who were asked first
        for (const who of new Set([r.uid, ...(r.everyone ? this.h.members() : p.invited)]))
          if (this.answer(p, who, t.own) !== 'no') put(who, spanOf(t), seen ? { title: t.title } : {});
      }
    }
    for (const b of this.h.bookings()) {
      const span: Span = [thaiMinutes(b.start), thaiMinutes(b.end)];
      if (b.zone === a.zone) rooms.push(span);
      for (const who of b.attendees) put(who, span, { title: b.title });
    }
    for (const e of this.h.plans(msOf(first, 0), msOf(a.to, DAY_MINS))) {
      const start = thaiMinutes(e.at);
      for (const [who, answer] of Object.entries(e.rsvp))
        if (answer === 'yes') put(who, [start, start + PLAN_MINS], { title: `นัดวง${GAME_LABELS[e.game]}` });
    }
    for (const l of this.h.leave(first, a.to)) {
      const [from, to] = [dayNr(l.from) * DAY_MINS, dayNr(l.to) * DAY_MINS];
      const span: Span =
        l.part === 'hours'
          ? [from + clockMins(l.t1), from + clockMins(l.t2)]
          : [from + (l.part === 'pm' ? 780 : 0), to + (l.part === 'am' ? 720 : DAY_MINS)];
      put(l.uid, span, cfg.leave === 'none' && l.uid !== uid ? {} : { leave: true });
    }
    const teams = this.h.teams();
    const theirs = teamRooms(this.sql, teams, this.h.now());
    const open = new Set(openTo(theirs, uid, teams));
    for (const t of teamBusy(this.sql, theirs, first, a.to)) {
      const span: Span = [thaiMinutes(t.start), thaiMinutes(t.end)];
      const title = open.has(t.room) && t.title;
      for (const who of t.uids)
        put(who, span, title ? { title } : this.knowsLeave(t, uid, cfg.leave) ? { leave: true } : {});
    }
    const all = Array.from({ length }, (_, i) => i);
    const off = new Set(work.holidays);
    const working = all.filter((i) => work.week & (1 << ((base + i + 4) % 7)) && !off.has(base + i));
    // a taken room keeps everybody out
    const blocked = rooms.flatMap(([from, to]) => uids.map((_, who) => [who, from - midnight, to - midnight] as const));
    const found = calFree({
      busy: [...blocked, ...busy.map((b) => [b.who, ...b.span] as const)],
      people: uids.length,
      mins: a.mins,
      open: cfg.open,
      close: cfg.close,
      days: working.length ? working : all,
      now: thaiMinutes(this.h.now()) - midnight,
      limit: SLOTS,
    });
    return {
      is: 'free',
      slots: found.map(({ from }) => ({
        day: dateOf(base + Math.floor(from / DAY_MINS)),
        t1: from % DAY_MINS,
        away: uids.filter((_, i) => busy.some((b) => b.who === i && b.span[0] < from + a.mins && from < b.span[1])),
      })),
      busy: busy
        .filter((b) => b.span[1] > 0 && b.span[0] < length * DAY_MINS)
        .map((b): CalBusy => {
          const from = Math.max(0, b.span[0]);
          return {
            uid: uids[b.who]!,
            day: dateOf(base + Math.floor(from / DAY_MINS)),
            t1: from % DAY_MINS,
            mins: Math.min(length * DAY_MINS, b.span[1]) - from,
            ...(b.title && { title: b.title }),
            ...(b.leave && { leave: true }),
          };
        }),
      days: working.map((i) => dateOf(base + i)),
    };
  }

  // ── who is away ───────────────────────────────────────────────────────────────────────────────────────────

  /** Whether this person may know of leave that was agreed to in a team room. */
  private knowsLeave({ room, uids, title }: TeamBusy, uid: string, show: CalLeave): boolean {
    if (title !== undefined) return false;
    return uids.includes(uid) || room.admins.has(uid) || (show !== 'none' && room.people.has(uid));
  }

  /** What people are told of the days off, from the same look at the house for all of them. */
  private offTeller(): { key: string; tell: (uid: string) => SpaceServerMsg } {
    const today = this.today();
    const last = offUntil(today);
    const { leave: show } = this.cfg();
    const { week, holidays } = this.h.days();
    const near = holidays.filter((h) => h.day >= today && h.day <= last);
    const all = show === 'none' ? [] : this.h.leave(today, last);
    const teams = this.h.teams();
    const rooms = teamRooms(this.sql, teams, this.h.now());
    const theirs = teamBusy(this.sql, rooms, today, last).filter((t) => t.title === undefined);
    const work = workDays(
      week,
      near.map((h) => h.day),
    );
    const row = (l: LeaveSpan, uid: string): OffRow => ({
      uid: l.uid,
      span: l,
      ...((show === 'type' || l.uid === uid) && { type: l.type }),
    });
    return {
      key: JSON.stringify([today, show, week, near, all, theirs.map((t) => [t.uids, t.start, t.end, roomKey(t.room)])]),
      tell: (uid) => {
        const rows = [
          ...(show === 'none' ? this.h.leave(today, last, uid, true) : all).map((l) => row(l, uid)),
          ...theirs
            .filter((t) => this.knowsLeave(t, uid, show))
            .flatMap((t) => t.uids.map((who): OffRow => ({ uid: who, span: clockSpan(t.start, t.end) }))),
        ].filter((r) => this.h.member(r.uid));
        return { v: 1, t: 'cal.off', days: offDays(rows, today, work, near) };
      },
    };
  }
  /** What everybody was told last, so that nobody hears the same again. */
  private told?: string;
  /** Leave, a holiday or who may see them may have changed: tell the open pages when it did. */
  offChanged() {
    const peers = this.h.peers();
    if (!peers.length) return;
    const { key, tell } = this.offTeller();
    // where leave is kept to those who may read it, that depends on more than what is in the key
    if (key === this.told && this.cfg().leave !== 'none') return;
    this.told = key;
    const said = new Map<string, SpaceServerMsg>();
    for (const { ws, uid } of peers) {
      const msg = said.get(uid) ?? tell(uid);
      said.set(uid, msg);
      this.h.send(ws, msg);
    }
  }

  // ── telling people ────────────────────────────────────────────────────────────────────────────────────────

  private facts(r: Row, time: CalTime): CalFacts {
    const rule = this.ruleOf(r);
    return {
      id: r.id,
      kind: r.kind,
      time,
      where: time.place || (time.zone ? (this.rooms().get(time.zone) ?? '') : ''),
      ...(rule && { rule }),
      first: r.day,
    };
  }

  /** Tell people about an item that is there: in the bell, on their devices and by mail. */
  private tell(uids: string[], kind: 'new' | 'edit', id: number, actor: string, one?: Time) {
    this.h.wake();
    const r = this.row(id);
    if (!r) return;
    const time = one ?? (r.rule ? (this.around(r, NO_MOVES) ?? this.timeOf(r)) : this.timeOf(r));
    // what is over already is put down without calling anybody
    if (startOf(time) < this.h.now() - HOUR) return;
    const { rule: _rule, ...single } = this.facts(r, time);
    this.reach(uids, kind, r, one ? single : this.facts(r, time), actor, one?.own ?? '');
  }
  /** What the bell says about an item is dealt with: for everybody once it is gone, or for these people. */
  private settle(item: number, uids?: readonly string[]) {
    const rows = this.sql.exec<{ uid: string }>(
      `UPDATE cal_notice SET read = 1 WHERE item = ? AND read = 0 AND kind <> 'gone'
         ${uids ? 'AND uid IN (SELECT value FROM json_each(?))' : ''} RETURNING uid`,
      item,
      ...(uids ? [JSON.stringify(uids)] : []),
    );
    for (const uid of new Set(rows.toArray().map((row) => row.uid))) this.sendNotices(uid);
  }
  private tellGone(r: Row, time: CalTime, uids: string[], actor: string) {
    if (startOf(time) < this.h.now() - HOUR || r.kind === 'day') return;
    const { rule: _rule, ...facts } = this.facts(r, time);
    this.reach(uids, 'gone', r, facts, actor, '');
  }
  private reach(uids: string[], kind: CalNoticeKind, r: Row, facts: CalFacts, actor: string, own: string) {
    const name = this.nameOf(actor);
    const text = calText(kind, facts, name);
    const to = this.ring(uids, kind, r.id, own, actor, text);
    if (!to.length) return;
    this.h.push(to, actor, kind === 'gone' ? 'cal' : `cal:${r.id}`, text);
    const mail = calMail(kind, facts, name);
    if (!mail) return;
    const { button: label, ...draft } = mail;
    this.h.mail(
      to,
      { ...draft, id: `cal:${r.id}:${this.h.now()}:${kind}`, thread: `cal:${r.id}` },
      { label, query: kind === 'gone' ? 'cal=today' : `cal=${r.id}` },
    );
  }

  /** The bell alone. Answers who heard of it: not the one who did it, and nobody who has left. */
  private ring(uids: string[], kind: CalNoticeKind, item: number, own: string, actor: string, text: string): string[] {
    const to = [...new Set(uids)].filter((uid) => uid !== actor && this.h.member(uid));
    if (actor) this.bells.charge(actor, to.length, this.h.now());
    for (const uid of to) {
      // the newest reminder of an item takes the place of the one before
      if (kind === 'soon')
        this.sql.exec("DELETE FROM cal_notice WHERE uid = ? AND item = ? AND kind = 'soon'", uid, item);
      this.sql.exec(
        'INSERT INTO cal_notice(uid, kind, item, own, actor, text, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        uid,
        kind,
        item,
        own,
        actor,
        text,
        this.h.now(),
      );
      this.sql.exec(
        'DELETE FROM cal_notice WHERE uid = ? AND id NOT IN (SELECT id FROM cal_notice WHERE uid = ? ORDER BY id DESC LIMIT ?)',
        uid,
        uid,
        CAL_NOTICES_KEPT,
      );
      this.sendNotices(uid);
    }
    return to;
  }
  private notices(uid: string): SpaceServerMsg {
    const items = this.sql
      .exec<{ id: number; kind: CalNoticeKind; item: number; own: string; text: string; at: number; read: number }>(
        'SELECT id, kind, item, own, text, at, read FROM cal_notice WHERE uid = ? ORDER BY id DESC',
        uid,
      )
      .toArray()
      .map(({ own, read, ...n }): CalNotice => ({ ...n, ...(own && { own }), read: !!read }));
    return { v: 1, t: 'cal.notices', items, unread: items.filter((n) => !n.read).length };
  }
  private sendNotices(uid: string) {
    const mine = this.h.peers().filter((p) => p.uid === uid);
    if (!mine.length) return;
    const msg = this.notices(uid);
    for (const p of mine) this.h.send(p.ws, msg);
  }

  // ── the messages ──────────────────────────────────────────────────────────────────────────────────────────

  handle(ws: WebSocket, uid: string, m: CalendarMsg) {
    if (!this.h.member(uid)) return;
    const a = m.action;
    if (a.op === 'notices') {
      // every page asks for these first of all, and it shows who is away without opening the calendar
      this.h.send(ws, this.notices(uid));
      return this.h.send(ws, this.offTeller().tell(uid));
    }
    if (a.op === 'read') {
      this.sql.exec('UPDATE cal_notice SET read = 1 WHERE uid = ?', uid);
      return this.sendNotices(uid);
    }
    const saves = a.op === 'new' || a.op === 'edit';
    // when people have time, and who has a room, is looked for in the whole calendar like the days of a month
    const wide = a.op === 'view' || a.op === 'free' || (saves && !!a.zone);
    const rings = saves || a.op === 'del' || a.op === 'answer';
    if ((wide && !this.h.mayLook(uid)) || (rings && this.bells.left(uid, this.h.now()) <= 0))
      return this.h.send(ws, { v: 1, t: 'cal', req: m.req, ...no('busy') });
    // an open item too: it is asked for before the days are, and a change between the two must not be missed
    if (a.op === 'view' || a.op === 'open') this.h.subscribe(ws);
    this.h.send(ws, { v: 1, t: 'cal', req: m.req, ...this.run(uid, a) });
    if (a.op === 'view' && a.also?.includes('trello')) this.h.boards(uid);
  }

  private run(uid: string, a: Exclude<CalAction, { op: 'notices' | 'read' }>): CalAnswer {
    switch (a.op) {
      case 'view':
        return this.view(uid, a);
      case 'open':
        return this.open(uid, a.id, a.own);
      case 'new': {
        const { op: _op, ...draft } = a;
        return this.add(uid, draft);
      }
      case 'edit':
        return this.change(uid, a);
      case 'del':
        return this.remove(uid, a);
      case 'answer':
        return this.reply(uid, a);
      case 'free':
        return this.free(uid, a);
      case 'cfg':
        return this.setCfg(uid, a);
      case 'me':
        return this.setMe(uid, a);
    }
  }

  private setCfg(uid: string, a: Extract<CalAction, { op: 'cfg' }>): CalAnswer {
    if (!this.h.perms(uid).has('forms')) return no('denied');
    if (a.close - a.open < 60) return no('bad');
    const { op: _op, ...cfg } = a;
    this.setKv('cal:cfg', JSON.stringify(cfg satisfies CalCfg));
    this.h.moved();
    this.offChanged();
    return this.me(uid);
  }

  private me(uid: string): CalAnswer {
    const secret = this.sql
      .exec<{ secret: string }>('SELECT secret FROM cal_feeds WHERE uid = ?', uid)
      .toArray()[0]?.secret;
    const me: CalMe = {
      morning: this.sql.exec('SELECT 1 FROM cal_mornings WHERE uid = ?', uid).toArray().length > 0,
      ...(secret && { feed: this.h.feed(secret) }),
      manage: this.h.perms(uid).has('forms'),
    };
    const today = dayNr(this.today());
    const [from, to] = [dateOf(today - SHIFT), dateOf(today + DAYS_AHEAD)];
    const { week, holidays } = this.h.days();
    return {
      is: 'me',
      me,
      cfg: this.cfg(),
      days: {
        week,
        holidays: holidays
          .filter((h) => h.day >= from && h.day <= to)
          .map((h) => ({ day: h.day, name: thHolidayShort(h.day, h.name) })),
      },
    };
  }

  private setMe(uid: string, a: Extract<CalAction, { op: 'me' }>): CalAnswer {
    if (a.morning === false) this.sql.exec('DELETE FROM cal_mornings WHERE uid = ?', uid);
    if (a.morning) {
      this.sql.exec('INSERT OR IGNORE INTO cal_mornings(uid) VALUES (?)', uid);
      if (!this.kv('cal:morning')) this.setKv('cal:morning', String(this.nextMorning()));
      this.h.wake();
    }
    if (a.feed) {
      this.sql.exec('DELETE FROM cal_feeds WHERE uid = ?', uid);
      if (a.feed === 'new') {
        const secret = [...crypto.getRandomValues(new Uint8Array(24))]
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('');
        this.sql.exec('INSERT INTO cal_feeds(uid, secret, at) VALUES (?, ?, ?)', uid, secret, this.h.now());
      }
    }
    return this.me(uid);
  }

  // ── reminders ─────────────────────────────────────────────────────────────────────────────────────────────

  /** The first time of an item whose reminder comes after `after`, and when that is. */
  private upcoming(r: Row, after: number, work = this.work()): { at: number; time: Time } | null {
    if (r.remind === null) return null;
    const lead = r.remind * MINUTE;
    let best: { at: number; time: Time } | null = null;
    const take = (time: Time) => {
      const at = startOf(time) - lead;
      if (at <= after) return false;
      if (!best || at < best.at) best = { at, time };
      return true;
    };
    const base = this.timeOf(r);
    const rule = this.ruleOf(r);
    if (!rule) take({ ...base, own: r.day });
    else {
      const moves = this.movesOf([r.id]).get(r.id) ?? NO_MOVES;
      for (const [own, time] of moves) if (time) take({ ...time, own, moved: true });
      const from = dayNr(thaiDate(after + lead));
      // today's may be over, and any that were changed alone are not among these
      for (const [own, shown] of calDates(dayNr(r.day), rule, work, from, from + HORIZON, moves.size + 2)) {
        const name = dateOf(own);
        if (!moves.has(name) && take({ ...base, day: dateOf(shown), own: name })) break;
      }
    }
    return best;
  }
  private plan(id: number, after = this.h.now(), work?: WorkDays) {
    const r = this.row(id);
    if (r) this.sql.exec('UPDATE cal_items SET next = ? WHERE id = ?', this.upcoming(r, after, work)?.at ?? null, id);
  }

  /** The working days of the house changed, and with them the days of whatever keeps out of their way. */
  daysChanged() {
    const work = this.work();
    this.h.tx(() => {
      for (const r of this.sql
        .exec<Row>("SELECT * FROM cal_items WHERE rule <> '' AND last >= ?", this.today())
        .toArray()) {
        if (!this.ruleOf(r)!.off) continue;
        const moves = this.movesOf([r.id]).get(r.id) ?? NO_MOVES;
        this.sql.exec('UPDATE cal_items SET last = ? WHERE id = ?', this.lastOf(r, this.ruleOf(r), moves), r.id);
        this.plan(r.id, this.h.now(), work);
      }
    });
    this.h.wake();
    this.h.moved();
    this.offChanged();
  }

  /** Half past seven in the morning of the next day the house works. */
  private nextMorning(): number {
    const now = this.h.now();
    const day = dayNr(thaiDate(now));
    const from = now < msOf(dateOf(day), MORNING_MINS) ? day : day + 1;
    const daily: CalRule = { unit: 'day', every: 1, off: 'skip' };
    const next = calDates(from, daily, this.work(), from, from + 60, 1)[0];
    return msOf(dateOf(next ? next[0] : from + 60), MORNING_MINS);
  }

  /** Whose list of the day goes out with the next `tick`: what it reads elsewhere can be fetched before. */
  morningFor(now: number): string[] {
    const at = Number(this.kv('cal:morning') ?? 0);
    if (!at || at > now) return [];
    return this.sql
      .exec<{ uid: string }>('SELECT uid FROM cal_mornings')
      .toArray()
      .map((row) => row.uid);
  }

  tick() {
    const now = this.h.now();
    // every alarm of the house comes by here, and most of them have nothing for the calendar
    const work = this.lazyWork();
    for (const r of this.sql.exec<Row>('SELECT * FROM cal_items WHERE next <= ?', now).toArray()) {
      // first of all: whatever goes wrong with one item must not wake the house for it again and again
      this.sql.exec('UPDATE cal_items SET next = NULL WHERE id = ?', r.id);
      const due = this.upcoming(r, r.next! - 1, work());
      this.plan(r.id, now, work());
      if (!due || due.at > now || now - due.at > LATE) continue;
      const p = this.peopleOf([r.id]).get(r.id) ?? NOBODY;
      const left = Math.round((startOf(due.time) - now) / MINUTE);
      const text = calText('soon', this.facts(r, due.time), '', left);
      const to = this.ring(this.audience(r, p, due.time.own), 'soon', r.id, r.rule ? due.time.own : '', '', text);
      this.h.push(to, '', `cal:${r.id}`, text, true);
    }
    const at = Number(this.kv('cal:morning') ?? 0);
    if (!at || at > now) return;
    const uids = this.sql.exec<{ uid: string }>('SELECT uid FROM cal_mornings').toArray();
    this.setKv('cal:morning', uids.length ? String(this.nextMorning()) : null);
    if (now - at > 3 * HOUR) return;
    const today = this.today();
    const { leave } = this.cfg();
    for (const { uid } of uids) {
      if (!this.h.member(uid)) continue;
      const all = this.entries(uid, today, today, leave, SETTLED, true);
      const list = morning(
        all.filter((e) => e.mine || e.k === 'day' || (e.k === 'meet' && e.my === 'ask')),
        today,
        all.filter((e) => e.k === 'leave' && !e.mine).map((e) => this.nameOf(e.uid!)),
      );
      if (!list) continue;
      this.h.push([uid], '', 'cal', list.text, true);
      const { button: label, ...draft } = list.mail;
      this.h.mail(
        [uid],
        { ...draft, id: `cal:day:${today}`, thread: 'cal:day', until: msOf(today, DAY_MINS), rank: 2 },
        { label, query: 'cal=today' },
      );
    }
  }

  /** When the house has to look here again. */
  deadline(): number | null {
    const { at } = this.sql
      .exec<{ at: number | null }>('SELECT MIN(next) AS at FROM cal_items WHERE next IS NOT NULL')
      .one();
    const times = [at, Number(this.kv('cal:morning') ?? 0) || null].filter((t) => t !== null);
    return times.length ? Math.min(...times) : null;
  }

  // ── other calendars ───────────────────────────────────────────────────────────────────────────────────────

  private ics(e: CalEntry, site: string, house: string, rooms: ReadonlyMap<string, string>): IcsEntry {
    const item = e.k === 'meet' || e.k === 'day';
    const place = e.place || (e.zone && rooms.get(e.zone));
    const query = item ? `cal=${e.id}` : { event: `event=${e.id}`, card: `task=${e.id}` }[e.k as string];
    return {
      id: `${house}.${e.k}-${e.id.replaceAll(/[^a-zA-Z0-9.-]/g, '-')}${e.own ? `-${e.own}` : ''}`,
      day: e.day,
      ...(e.days && { days: e.days }),
      // a task is due at a time, it does not take any
      ...(e.t1 !== undefined && { t1: e.t1, mins: e.mins || DAILY_MINS }),
      // these programs only ask for the newest, so one moment for all of them is enough
      changed: this.h.now(),
      title: e.my === 'ask' ? `${e.title} (ยังไม่ตอบ)` : e.title,
      ...(place && { place }),
      ...(e.board && { about: `บอร์ด ${e.board}${e.list ? ` · ${e.list}` : ''}` }),
      ...(e.k === 'team' && e.url && { about: e.url }),
      url: e.k === 'trello' && e.url ? e.url : `${site}/h/${house}?${query ?? 'cal=today'}`,
      ...((e.k === 'holiday' || e.k === 'day' || isDue(e)) && { free: true }),
    };
  }
  /** Who knows this secret address, if it is one. */
  feedOf(secret: string): string | undefined {
    const uid = this.sql.exec<{ uid: string }>('SELECT uid FROM cal_feeds WHERE secret = ?', secret).toArray()[0]?.uid;
    return uid && this.h.member(uid) ? uid : undefined;
  }

  /** What one person has to do with, for the program that knows their secret address. Nobody else's leave is in it. */
  feed(secret: string, site: string, house: { id: string; name: string }): string | null {
    const uid = this.feedOf(secret);
    if (!uid) return null;
    const today = dayNr(this.today());
    const rooms = this.rooms();
    const [from, to] = [dateOf(today - FEED_BACK), dateOf(today + FEED_AHEAD)];
    const rows = this.entries(uid, from, to, 'none', SETTLED, true).filter((e) =>
      e.k === 'leave' ? e.uid === uid : e.k === 'holiday' || e.k === 'day' || e.mine || e.my === 'ask',
    );
    return calIcs(
      house.name,
      rows.slice(0, CAL_ROWS_MAX).map((e) => this.ics(e, site, house.id, rooms)),
    );
  }

  /** One appointment as a file, with every time it still has in the coming year. */
  file(
    uid: string,
    id: number,
    own: string | undefined,
    site: string,
    house: { id: string; name: string },
  ): string | null {
    const r = this.row(id);
    const p = this.peopleOf([id]).get(id) ?? NOBODY;
    if (!r || !this.sees(r, p, uid)) return null;
    const moves = this.movesOf([id]).get(id) ?? NO_MOVES;
    const today = this.today();
    const from = r.rule && r.day < today ? today : r.day;
    const times = own
      ? [this.timeAt(r, own, moves)].filter((t) => t !== null)
      : this.times(r, from, dateOf(dayNr(from) + FEED_AHEAD), moves, this.lazyWork());
    if (!times.length) return null;
    const rooms = this.rooms();
    return calIcs(
      r.title,
      times.map(
        (t): IcsEntry => ({
          id: `${house.id}.${r.kind}-${r.id}${r.rule ? `-${t.own}` : ''}`,
          day: t.day,
          ...(t.t1 === undefined ? t.days && { days: t.days } : { t1: t.t1, mins: t.mins || DAILY_MINS }),
          changed: r.changed,
          title: t.title,
          place: t.place || (t.zone ? (rooms.get(t.zone) ?? '') : ''),
          ...(t.note && { about: t.note }),
          url: `${site}/h/${house.id}?cal=${r.id}`,
          ...(r.kind === 'day' && { free: true }),
        }),
      ),
    );
  }

  // ── people who leave ──────────────────────────────────────────────────────────────────────────────────────

  /**
   * Someone left or was removed: their answers, notices and settings go, and what they made for the house stays with it.
   * With `erase` that goes as well, with every notice that names it: the words in it are theirs.
   */
  gone(uid: string, erase = false) {
    const mine = this.sql.exec<Row>('SELECT * FROM cal_items WHERE uid = ?', uid).toArray();
    const people = this.peopleOf(mine.map((r) => r.id));
    // nobody is left who sees it
    const lost = mine.filter((r) => erase || (r.vis === 'guests' && !r.everyone && !people.get(r.id)?.invited.length));
    this.h.tx(() => {
      for (const r of lost) this.sql.exec('DELETE FROM cal_items WHERE id = ?', r.id);
      this.sweep();
      this.sql.exec('DELETE FROM cal_guests WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM cal_notice WHERE uid = ? OR actor = ?', uid, uid);
      this.sql.exec('DELETE FROM cal_feeds WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM cal_mornings WHERE uid = ?', uid);
      if (erase) for (const r of mine) this.sql.exec('DELETE FROM cal_notice WHERE item = ?', r.id);
    });
    if (lost.length || mine.length) this.h.wake();
    this.h.moved();
    this.offChanged();
  }
}

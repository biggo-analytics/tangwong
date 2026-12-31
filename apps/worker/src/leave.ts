import {
  LV_CSV_COLS,
  LV_DAY_MINS,
  LV_GROUPS_MAX,
  LV_HOLIDAYS_MAX,
  LV_NOTICES_KEPT,
  LV_REQ_YEAR_MAX,
  LV_WAIT_MAX,
  type LvAction,
  type LvAdj,
  type LvAway,
  type LvCard,
  type LvCfg,
  type LvCsvCol,
  type LvGroup,
  type LvHoliday,
  type LvNotice,
  type LvNoticeKind,
  type LvReq,
  type LvRoute,
  type LvState,
  type LvStatus,
  type LvStep,
  type LvType,
  type LvYearStart,
  leaveView,
  lvCsvCell,
  lvDayNumber,
  lvFiling,
  lvMinutes,
  lvPeriod,
  lvPeriodRange,
  type Perm,
  type SpaceClientMsg,
  type SpaceServerMsg,
} from '@tangwong/protocol';

/*
 * Leave requests (ADR 0043): types, approval steps, teams, requests and notices in SpaceDO's SQLite, with the
 * handlers here and only a small host interface into SpaceDO. Who sees a request is decided by one function,
 * `leaveView` in the protocol package, so a new rule is one more line there.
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
};
type TypeRow = { id: number; name: string; days: number; mode: LvType['mode']; advance: number; hourly: number };

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const range = (a: string, b: string) => (a === b ? day(a) : `${day(a)}–${day(b)}`);
const length = (mins: number) =>
  mins % (LV_DAY_MINS / 2) === 0 ? `${mins / LV_DAY_MINS} วัน` : `${Math.round((mins / 60) * 10) / 10} ชม.`;
const STATUS_TEXT: Record<LvStatus, string> = {
  wait: 'รออนุมัติ',
  ok: 'อนุมัติแล้ว',
  no: 'ไม่อนุมัติ',
  cancelled: 'ยกเลิกแล้ว',
};
const DEFAULT_TYPES = [
  { name: 'ลาพักร้อน', days: 6, mode: 'approve', advance: 3, hourly: 0 },
  { name: 'ลาป่วย', days: 30, mode: 'auto', advance: 0, hourly: 1 },
  { name: 'ลากิจ', days: 3, mode: 'approve', advance: 1, hourly: 1 },
] as const;

export class LeaveForms {
  constructor(private readonly h: LeaveHost) {}

  private get sql() {
    return this.h.sql;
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
      .exec<TypeRow>('SELECT id, name, days, mode, advance, hourly FROM lv_types ORDER BY pos, id')
      .toArray()
      .map((r) => ({ id: r.id, name: r.name, days: r.days, mode: r.mode, advance: r.advance, hourly: !!r.hourly }));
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
    };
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
  private holidaySet(): Set<string> {
    return new Set(this.holidays().map((h) => h.day));
  }
  private adjMins(uid: string, type: number, period: number): number {
    const r = this.sql
      .exec<{ days: number }>('SELECT days FROM lv_adj WHERE uid = ? AND type = ? AND period = ?', uid, type, period)
      .toArray()[0];
    return (r?.days ?? 0) * LV_DAY_MINS;
  }
  /**
   * Minutes added to a type's days in a period: this person's adjustment, and the days left of the period before
   * that carry over (up to the limit the house set; only the one period before, never a chain).
   */
  private extra(uid: string, t: LvType, period: number): number {
    let mins = this.adjMins(uid, t.id, period);
    const carry = Number(this.kv('lv:carry'));
    if (carry > 0) {
      const prev = this.used(uid, period - 1)[t.id];
      const left = t.days * LV_DAY_MINS + this.adjMins(uid, t.id, period - 1) - (prev?.used ?? 0) - (prev?.wait ?? 0);
      mins += Math.max(0, Math.min(left, carry * LV_DAY_MINS));
    }
    return mins;
  }

  /** The first time anyone looks, a house that never set the form up gets the usual three types and a lead step. */
  private seed() {
    if (this.kv('lv:seeded')) return;
    this.h.tx(() => {
      for (const [i, t] of DEFAULT_TYPES.entries())
        this.sql.exec(
          'INSERT INTO lv_types(name, days, mode, advance, hourly, pos) VALUES (?, ?, ?, ?, ?, ?)',
          t.name,
          t.days,
          t.mode,
          t.advance,
          t.hourly,
          i,
        );
      this.sql.exec("INSERT INTO lv_steps(pos, kind, ref) VALUES (0, 'lead', '')");
      this.setKv('lv:seeded', '1');
    });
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

  // ── views ─────────────────────────────────────────────────────────────────────────────────────────────────

  private approversOf(r: ReqRow): string[][] {
    try {
      return JSON.parse(r.approvers) as string[][];
    } catch {
      return [];
    }
  }

  /**
   * The approvers of a request as they stand now. While it waits, a person who is no longer a member, or who came in
   * through a role or by name and has lost "อนุมัติการลา", is left out: a role taken away cuts off at once.
   */
  private live(r: ReqRow): { lists: string[][]; step: number } {
    const lists = this.approversOf(r);
    if (r.status !== 'wait') return { lists, step: r.step };
    let need: boolean[] = [];
    try {
      need = JSON.parse(r.need) as boolean[];
    } catch {}
    // a step that does not need the permission is the owner's: whoever owns the house now, not who did at filing.
    // A missing mark fails closed (the permission is required).
    const owner = this.h.ownerUid();
    const now = lists.map((l, i) =>
      need[i] === false ? [owner] : l.filter((u) => this.h.member(u) && this.h.perms(u).has('leave.approve')),
    );
    // a step nobody is left in (a head who lost the permission or left) is passed over; after the last, the owner
    let step = r.step;
    while (step < now.length && !now[step]?.length) step++;
    if (step >= now.length) {
      now.push([this.h.ownerUid()]);
      step = now.length - 1;
    }
    return { lists: now, step };
  }

  private view(r: ReqRow, uid: string): LvReq | null {
    const { lists: approvers, step } = this.live(r);
    const how = leaveView({ uid: r.uid, approvers }, { uid, perms: this.h.perms(uid) });
    if (how === 'none') return null;
    const by = r.by ? (this.h.member(r.by)?.name ?? 'อดีตสมาชิก') : '';
    return {
      id: r.id,
      uid: r.uid,
      name: this.h.member(r.uid)?.name ?? 'อดีตสมาชิก',
      type: r.type,
      from: r.from_d,
      to: r.to_d,
      part: r.part,
      ...(r.t1 ? { t1: r.t1 } : {}),
      ...(r.t2 ? { t2: r.t2 } : {}),
      mins: r.mins,
      ...(how === 'full' ? { reason: r.reason } : {}),
      status: r.status,
      step,
      steps: approvers.length,
      ...(r.note && how === 'full' ? { note: r.note } : {}),
      at: r.at,
      ...(r.decided ? { decided: r.decided } : {}),
      ...(by ? { by } : {}),
      ...(r.auto ? { auto: true as const } : {}),
      mine: r.uid === uid,
      can: r.status === 'wait' && !!approvers[step]?.includes(uid),
      ...(how === 'full' && r.uid !== uid ? this.left(r) : {}),
    };
  }

  /**
   * What is left of the requester's days of this type in the period the request starts in, in minutes, with this
   * request counted: the same sum as on their own form (year start, adjustment and days carried over). Nothing for a
   * type that has been removed.
   */
  private left(r: ReqRow): { left?: number } {
    const type = this.types().find((t) => t.id === r.type);
    if (!type) return {};
    const period = this.period(r.from_d);
    const spent = this.used(r.uid, period)[type.id];
    const total = type.days * LV_DAY_MINS + this.extra(r.uid, type, period);
    return { left: total - (spent?.used ?? 0) - (spent?.wait ?? 0) };
  }

  /** Where a request from `uid` would go now. */
  private route(uid: string): LvRoute[] {
    const { lists, kinds } = this.resolve(uid);
    const out = lists.map((uids, i) => ({ kind: kinds[i] as LvStep['kind'], uids }));
    return out.length ? out : [{ kind: 'owner', uids: [this.h.ownerUid()] }];
  }

  /** Every waiting request: at most LV_WAIT_MAX a member, so the list is bounded by the house's members. */
  private waiting(): ReqRow[] {
    return this.sql.exec<ReqRow>("SELECT * FROM lv_reqs WHERE status = 'wait' ORDER BY id DESC").toArray();
  }
  private inbox(uid: string): ReqRow[] {
    return this.waiting().filter((r) => {
      const { lists, step } = this.live(r);
      return lists[step]?.includes(uid);
    });
  }

  private used(uid: string, period: number) {
    const out: LvState['used'][number] = {};
    const { from, to } = lvPeriodRange(period, this.yearStart());
    for (const r of this.sql
      .exec<{ type: number; status: string; n: number }>(
        "SELECT type, status, SUM(mins) AS n FROM lv_reqs WHERE uid = ? AND from_d >= ? AND from_d <= ? AND status IN ('ok', 'wait') GROUP BY type, status",
        uid,
        from,
        to,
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
    const today = this.h.today();
    const year = this.period(today);
    const perms = this.h.perms(uid);
    const types = this.types();
    const extra: Record<number, Record<number, number>> = {};
    for (const p of [year, year + 1])
      extra[p] = Object.fromEntries(types.map((t) => [t.id, this.extra(uid, t, p)]).filter(([, n]) => n));
    const mine = this.sql
      .exec<ReqRow>('SELECT * FROM lv_reqs WHERE uid = ? ORDER BY id DESC LIMIT 100', uid)
      .toArray()
      .map((r) => this.view(r, uid))
      .filter((r): r is LvReq => !!r);
    const inbox = this.inbox(uid)
      .map((r) => this.view(r, uid))
      .filter((r): r is LvReq => !!r);
    const forms = perms.has('forms');
    return {
      cfg: this.cfg(),
      route: this.route(uid),
      year,
      today,
      used: { [year]: this.used(uid, year), [year + 1]: this.used(uid, year + 1) },
      extra,
      holidays: this.holidays(),
      adjusts: this.adjusts(forms ? undefined : uid),
      // what others have used: for those who may see everyone's leave (setting the form alone shows no usage)
      ...(forms && perms.has('leave.all') ? { usedAll: this.usedAll(year) } : {}),
      mine,
      inbox,
      ...(forms ? { groups: this.groups() } : {}),
      can: {
        forms,
        all: perms.has('leave.all'),
        approve: perms.has('leave.approve') || uid === this.h.ownerUid(),
      },
    };
  }

  private badge(uid: string): SpaceServerMsg {
    const news = this.sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_notice WHERE uid = ? AND read = 0', uid)
      .one().n;
    return { v: 1, t: 'lv.badge', on: this.kv('lv:on') === '1', wait: this.inbox(uid).length, news };
  }

  private notices(uid: string): SpaceServerMsg {
    const items: LvNotice[] = this.sql
      .exec<{ id: number; kind: LvNoticeKind; req: number; actor: string; at: number; read: number }>(
        'SELECT id, kind, req, actor, at, read FROM lv_notice WHERE uid = ? ORDER BY id DESC LIMIT ?',
        uid,
        LV_NOTICES_KEPT,
      )
      .toArray()
      .map((n) => ({
        id: n.id,
        kind: n.kind,
        req: n.req,
        actor: n.actor ? (this.h.member(n.actor)?.name ?? 'อดีตสมาชิก') : '',
        text: this.noticeText(n.kind, n.req),
        at: n.at,
        read: !!n.read,
      }));
    return { v: 1, t: 'lv.notices', items, unread: items.filter((i) => !i.read).length };
  }

  /** What a notice says, with no reason in it. */
  private noticeText(kind: LvNoticeKind, req: number): string {
    const r = this.sql.exec<ReqRow>('SELECT * FROM lv_reqs WHERE id = ?', req).toArray()[0];
    if (!r) return '';
    const name = this.h.member(r.uid)?.name ?? 'อดีตสมาชิก';
    const what = `${this.typeName(r.type)} ${range(r.from_d, r.to_d)} · ${length(r.mins)}`;
    if (kind === 'wait') return `${name} ขอ${what} รอคุณอนุมัติ`;
    if (kind === 'auto') return `${name} ลา${what}`;
    if (kind === 'ok') return `อนุมัติ${what} แล้ว`;
    if (kind === 'no') return `ไม่อนุมัติ${what}`;
    return `${name} ยกเลิกคำขอ${what}`;
  }

  private typeName(id: number): string {
    return this.sql.exec<{ name: string }>('SELECT name FROM lv_types WHERE id = ?', id).toArray()[0]?.name ?? 'ลา';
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

  private notify(uids: string[], kind: LvNoticeKind, req: number, actor: string) {
    const now = this.h.now();
    for (const uid of new Set(uids)) {
      if (uid === actor || !this.h.member(uid)) continue;
      this.sql.exec(
        'INSERT INTO lv_notice(uid, kind, req, actor, at) VALUES (?, ?, ?, ?, ?)',
        uid,
        kind,
        req,
        actor,
        now,
      );
      this.sql.exec(
        'DELETE FROM lv_notice WHERE uid = ? AND id NOT IN (SELECT id FROM lv_notice WHERE uid = ? ORDER BY id DESC LIMIT ?)',
        uid,
        uid,
        LV_NOTICES_KEPT,
      );
      for (const p of this.h.peers()) if (p.uid === uid) this.h.send(p.ws, this.notices(uid));
      this.h.push([uid], actor, `lv:${req}`, this.noticeText(kind, req));
    }
  }

  private cardText(r: ReqRow): string {
    const name = this.h.member(r.uid)?.name ?? 'อดีตสมาชิก';
    const what = `${this.typeName(r.type)} ${range(r.from_d, r.to_d)} · ${length(r.mins)}`;
    if (r.auto && r.status === 'ok') return `${name} ลา${what} (ไม่ต้องอนุมัติ)`;
    return `${name} ขอ${what} · ${STATUS_TEXT[r.status]}`;
  }

  /** Put or change the request's card in the chosen room. The text never holds the reason. */
  private showCard(id: number) {
    const r = this.sql.exec<ReqRow>('SELECT * FROM lv_reqs WHERE id = ?', id).toArray()[0];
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
    if (a.op === 'cancel') return this.cancel(ws, uid, a.id);
    return this.decide(ws, uid, a);
  }

  private err(ws: WebSocket, code: string) {
    this.h.send(ws, { v: 1, t: 'error', code });
  }

  private setCfg(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'cfg' }>) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    const names = new Set<string>();
    const known = new Set(this.types().map((t) => t.id));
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
        if (t.id === undefined)
          this.sql.exec(
            'INSERT INTO lv_types(name, days, mode, advance, hourly, pos) VALUES (?, ?, ?, ?, ?, ?)',
            t.name,
            t.days,
            t.mode,
            t.advance,
            t.hourly ? 1 : 0,
            i,
          );
        else
          this.sql.exec(
            'UPDATE lv_types SET name = ?, days = ?, mode = ?, advance = ?, hourly = ?, pos = ? WHERE id = ?',
            t.name,
            t.days,
            t.mode,
            t.advance,
            t.hourly ? 1 : 0,
            i,
            t.id,
          );
      });
      this.sql.exec('DELETE FROM lv_steps');
      for (const [i, s] of a.steps.entries())
        this.sql.exec('INSERT INTO lv_steps(pos, kind, ref) VALUES (?, ?, ?)', i, s.kind, s.ref ?? '');
      this.setKv('lv:seeded', '1');
      this.setKv('lv:on', a.on ? '1' : undefined);
      if (a.yearStart !== undefined) this.setKv('lv:ys', a.yearStart === '10-01' ? '10-01' : undefined);
      if (a.carry !== undefined) this.setKv('lv:carry', a.carry === null ? undefined : String(a.carry));
      this.setKv('lv:room', a.room === null ? undefined : String(a.room));
    });
    this.refresh(this.h.peers().map((p) => p.uid));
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
    });
    this.refresh(this.h.peers().map((p) => p.uid));
  }

  private delHoliday(ws: WebSocket, uid: string, day: string) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    this.sql.exec('DELETE FROM lv_holidays WHERE day = ?', day);
    this.refresh(this.h.peers().map((p) => p.uid));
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
      .map((r) => ({ ...r, by: r.by ? (this.h.member(r.by)?.name ?? 'อดีตสมาชิก') : 'อดีตสมาชิก' }));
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
    this.refresh([...this.h.peers().map((p) => p.uid)]);
  }

  /** The people who may see who is away: everyone with "ดูการลาทั้งหมด", and approvers (for their own people). */
  private mayAway(uid: string): boolean {
    return this.h.perms(uid).has('leave.all') || this.h.perms(uid).has('leave.approve') || uid === this.h.ownerUid();
  }

  /** Approved requests starting in `[from, to]` that this person may see, as dates and type only. */
  private visibleOk(uid: string, from: string, to: string, extra = '', ...args: (string | number)[]): ReqRow[] {
    const perms = this.h.perms(uid);
    return this.sql
      .exec<ReqRow>(
        `SELECT * FROM lv_reqs WHERE status = 'ok' AND from_d <= ? AND to_d >= ? ${extra} ORDER BY from_d, id LIMIT 5000`,
        to,
        from,
        ...args,
      )
      .toArray()
      .filter((r) => leaveView({ uid: r.uid, approvers: this.approversOf(r) }, { uid, perms }) !== 'none');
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
        const team = this.sql
          .exec<{ name: string }>(
            'SELECT g.name FROM lv_group_members m JOIN lv_groups g ON g.id = m.grp WHERE m.uid = ?',
            r.uid,
          )
          .toArray()[0]?.name;
        const spent = this.used(r.uid, today);
        p = {
          uid: r.uid,
          name: this.h.member(r.uid)?.name ?? 'อดีตสมาชิก',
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
        ...(r.auto ? { auto: true } : r.by ? { by: this.h.member(r.by)?.name ?? 'อดีตสมาชิก' } : {}),
      });
    }
    this.h.send(ws, { v: 1, t: 'lv.away', from: a.from, to: a.to, rows: [...by.values()] });
  }

  private csv(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'csv' }>) {
    if (!this.h.perms(uid).has('leave.all')) return this.err(ws, 'lv_forbidden');
    const { from, to } = lvPeriodRange(a.period, this.yearStart());
    const perms = this.h.perms(uid);
    const names = new Map(this.types().map((t) => [t.id, t.name]));
    const teamOf = (u: string) =>
      this.sql
        .exec<{ name: string }>(
          'SELECT g.name FROM lv_group_members m JOIN lv_groups g ON g.id = m.grp WHERE m.uid = ?',
          u,
        )
        .toArray()[0]?.name ?? '';
    const head: Record<LvCsvCol, string> = {
      name: 'ชื่อ',
      team: 'ทีม',
      type: 'ประเภท',
      from: 'วันเริ่ม',
      to: 'วันสิ้นสุด',
      days: 'จำนวนวัน',
      status: 'สถานะ',
      by: 'ผู้อนุมัติ',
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
      .filter((r) => leaveView({ uid: r.uid, approvers: this.approversOf(r) }, { uid, perms }) !== 'none');
    const cells = (r: ReqRow): Record<LvCsvCol, string | number> => ({
      name: this.h.member(r.uid)?.name ?? 'อดีตสมาชิก',
      team: teamOf(r.uid),
      type: names.get(r.type) ?? 'ประเภทที่ลบแล้ว',
      from: r.from_d,
      to: r.to_d,
      days: Math.round((r.mins / LV_DAY_MINS) * 100) / 100,
      status: r.status === 'ok' && r.auto ? 'ลาแล้ว (ไม่ต้องอนุมัติ)' : STATUS_TEXT[r.status],
      by: r.by ? (this.h.member(r.by)?.name ?? 'อดีตสมาชิก') : '-',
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
    this.refresh(this.h.peers().map((p) => p.uid));
  }

  private delGroup(ws: WebSocket, uid: string, id: number) {
    if (!this.h.perms(uid).has('forms')) return this.err(ws, 'lv_forbidden');
    this.h.tx(() => {
      this.sql.exec('DELETE FROM lv_group_members WHERE grp = ?', id);
      this.sql.exec('DELETE FROM lv_heads WHERE grp = ?', id);
      this.sql.exec('DELETE FROM lv_groups WHERE id = ?', id);
    });
    this.refresh(this.h.peers().map((p) => p.uid));
  }

  private add(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'new' }>) {
    if (this.kv('lv:on') !== '1') return this.err(ws, 'lv_off');
    this.seed();
    const type = this.types().find((t) => t.id === a.type);
    if (!type) return this.err(ws, 'lv_type');
    const mins = lvMinutes({ from: a.from, to: a.to, part: a.part, t1: a.t1, t2: a.t2 }, this.holidaySet());
    if (mins === undefined) return this.err(ws, 'lv_range');
    if (mins === 0) return this.err(ws, 'lv_noworkday');
    if (a.part === 'hours' && !type.hourly) return this.err(ws, 'lv_hourly');
    const today = this.h.today();
    // too early for the days this type needs in advance, too far back, or past the end of next year
    if (lvFiling(type.advance, a.from, today) !== 'ok') return this.err(ws, 'lv_advance');
    const year = Number(a.from.slice(0, 4));
    const waiting = this.sql
      .exec<{ n: number }>("SELECT COUNT(*) AS n FROM lv_reqs WHERE uid = ? AND status = 'wait'", uid)
      .one().n;
    if (waiting >= LV_WAIT_MAX) return this.err(ws, 'lv_limit');
    const count = this.sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_reqs WHERE uid = ? AND from_d LIKE ?', uid, `${year}-%`)
      .one().n;
    if (count >= LV_REQ_YEAR_MAX) return this.err(ws, 'lv_limit');
    const period = this.period(a.from);
    const spent = this.used(uid, period)[type.id];
    if ((spent?.used ?? 0) + (spent?.wait ?? 0) + mins > type.days * LV_DAY_MINS + this.extra(uid, type, period))
      return this.err(ws, 'lv_balance');
    // days carried into the next period are spent there; filing here must not leave that period overdrawn
    const carry = Number(this.kv('lv:carry'));
    if (carry > 0) {
      const next = this.used(uid, period + 1)[type.id];
      const left =
        type.days * LV_DAY_MINS + this.adjMins(uid, type.id, period) - (spent?.used ?? 0) - (spent?.wait ?? 0) - mins;
      const allow =
        type.days * LV_DAY_MINS +
        this.adjMins(uid, type.id, period + 1) +
        Math.max(0, Math.min(left, carry * LV_DAY_MINS));
      if ((next?.used ?? 0) + (next?.wait ?? 0) > allow) return this.err(ws, 'lv_balance');
    }

    const auto = type.mode === 'auto';
    let approvers: string[][] = [];
    let need: boolean[] = [];
    let status: LvStatus = 'wait';
    if (auto) status = 'ok';
    else {
      ({ lists: approvers, need } = this.resolve(uid));
      if (!approvers.length) {
        // nobody is left to ask: the owner, or when it is the owner's own request, it stands
        if (uid === this.h.ownerUid()) status = 'ok';
        else {
          approvers = [[this.h.ownerUid()]];
          need = [false];
        }
      }
    }
    const id = this.sql
      .exec<{ id: number }>(
        `INSERT INTO lv_reqs(uid, type, from_d, to_d, part, t1, t2, mins, reason, status, approvers, need, at, decided, auto)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        uid,
        type.id,
        a.from,
        a.to,
        a.part,
        a.t1 ?? '',
        a.t2 ?? '',
        mins,
        a.reason,
        status,
        JSON.stringify(approvers),
        JSON.stringify(need),
        this.h.now(),
        status === 'ok' ? this.h.now() : null,
        auto ? 1 : 0,
      )
      .one().id;
    this.showCard(id);
    const who = new Set([uid]);
    if (auto) {
      const leads = this.leads(uid);
      if (leads.length) {
        this.notify(leads, 'auto', id, uid);
        for (const u of leads) who.add(u);
      }
    } else if (approvers[0]) {
      this.notify(approvers[0], 'wait', id, uid);
      for (const u of approvers[0]) who.add(u);
    }
    this.refresh(who);
  }

  private row(id: number): ReqRow | undefined {
    return this.sql.exec<ReqRow>('SELECT * FROM lv_reqs WHERE id = ?', id).toArray()[0];
  }

  private cancel(ws: WebSocket, uid: string, id: number) {
    const r = this.row(id);
    if (!r || r.uid !== uid || r.status !== 'wait') return this.err(ws, 'lv_gone');
    this.sql.exec("UPDATE lv_reqs SET status = 'cancelled', decided = ? WHERE id = ?", this.h.now(), id);
    this.showCard(id);
    const { lists, step } = this.live(r);
    const asked = lists[step] ?? [];
    this.notify(asked, 'cancelled', id, uid);
    this.refresh([uid, ...asked]);
  }

  private decide(ws: WebSocket, uid: string, a: Extract<LvAction, { op: 'decide' }>) {
    const r = this.row(a.id);
    const { lists: approvers, step: cur } = r ? this.live(r) : { lists: [] as string[][], step: 0 };
    if (r?.status !== 'wait' || !approvers[cur]?.includes(uid)) return this.err(ws, 'lv_gone');
    const now = this.h.now();
    let status: LvStatus = 'wait';
    let step = cur;
    if (!a.ok) status = 'no';
    else if (cur + 1 >= approvers.length) status = 'ok';
    else step = cur + 1;
    this.sql.exec(
      'UPDATE lv_reqs SET status = ?, step = ?, by = ?, note = ?, decided = ? WHERE id = ?',
      status,
      step,
      uid,
      a.ok ? '' : (a.note ?? ''),
      status === 'wait' ? null : now,
      r.id,
    );
    this.showCard(r.id);
    const who = new Set([r.uid, uid, ...(approvers[cur] ?? [])]);
    if (status === 'wait') {
      this.notify(approvers[step] ?? [], 'wait', r.id, uid);
      for (const u of approvers[step] ?? []) who.add(u);
    } else this.notify([r.uid], status, r.id, uid);
    this.refresh(who);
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
      }
      this.sql.exec('DELETE FROM lv_reqs WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM lv_notice WHERE uid = ? OR actor = ?', uid, uid);
      this.sql.exec('DELETE FROM lv_group_members WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM lv_heads WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM lv_adj WHERE uid = ?', uid);
      this.sql.exec("UPDATE lv_adj SET by = '' WHERE by = ?", uid);
      this.sql.exec("UPDATE lv_reqs SET by = '' WHERE by = ?", uid);
      // a person who can no longer approve is dropped from what still waits; a step left empty is dropped too,
      // and a request left with none goes to the owner
      for (const r of this.waiting()) {
        const lists = this.approversOf(r);
        if (!lists.some((l) => l.includes(uid))) continue;
        let need: boolean[] = [];
        try {
          need = JSON.parse(r.need) as boolean[];
        } catch {}
        const next = lists.map((l) => l.filter((u) => u !== uid));
        const keep = next.map((l, i) => i < r.step || l.length > 0);
        const lists2 = next.filter((_, i) => keep[i]);
        const need2 = lists.map((_, i) => need[i] ?? false).filter((_, i) => keep[i]);
        if (lists2.length <= r.step) {
          lists2.push([this.h.ownerUid()]);
          need2.push(false);
        }
        this.sql.exec(
          'UPDATE lv_reqs SET approvers = ?, need = ? WHERE id = ?',
          JSON.stringify(lists2),
          JSON.stringify(need2),
          r.id,
        );
        touched.add(r.uid);
        for (const u of lists2[r.step] ?? []) touched.add(u);
        const now = this.live({ ...r, approvers: JSON.stringify(lists2), need: JSON.stringify(need2) });
        this.notify(now.lists[now.step] ?? [], 'wait', r.id, '');
      }
    });
    for (const c of cards) this.h.cardGone(c.ch, c.chat);
    touched.delete(uid);
    this.refresh(touched);
  }
}

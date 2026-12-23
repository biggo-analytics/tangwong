import {
  INTRO_MONTHS,
  type Offer,
  type PlanDecision,
  planFeatures,
  type Quote,
  quote,
  type SubscriptionEvent,
  type SubscriptionRequest,
  type SubscriptionView,
  TRIAL_DAYS,
} from '@tangwong/protocol/plans';
import { activeProjectZones } from './team-store';
import { wasm } from './wasm';

const FREE = quote({ plan: 'free', addons: [], cycle: 'month' })!;
const LITE = quote({ plan: 'lite', addons: [], cycle: 'month' })!;
const DAY = 86_400_000;
const BANGKOK = 7 * 3600_000;
const PCM_PER_SECOND = 32_000;

interface Term {
  offer: Offer;
  trial: boolean;
  from: number;
  until: number;
  promo?: boolean;
}
interface Subscription {
  revision: number;
  history: SubscriptionEvent[];
  term?: Term;
  next?: Term;
  trialUsed?: boolean;
  introLeft?: number;
  pending?: SubscriptionView['pending'];
}

function read(sql: SqlStorage): Subscription | undefined {
  const row = sql.exec<{ v: string }>("SELECT v FROM kv WHERE k='subscription'").toArray()[0];
  if (row) return JSON.parse(row.v) as Subscription;
}

function save(sql: SqlStorage, state: Subscription, event?: SubscriptionEvent) {
  if (event) state.history = [event, ...state.history.slice(0, 35)];
  state.revision++;
  sql.exec("INSERT OR REPLACE INTO kv(k,v) VALUES('subscription',?)", JSON.stringify(state));
}

/** Only called inside the creation transaction for new houses opted into the pilot. */
export function enrollHouse(sql: SqlStorage, now = Date.now(), introductory = false) {
  if (read(sql)) return;
  save(
    sql,
    { revision: 0, history: [], introLeft: introductory ? INTRO_MONTHS : 0 },
    { at: now, kind: 'enroll', offer: FREE },
  );
}

/** Calendar periods in Bangkok, clamped at month end. Keep the original time of day. */
export function periodEnd(from: number, cycle: Offer['cycle']) {
  const d = new Date(from + BANGKOK);
  return wasm.period_end(
    d.getTime() - BANGKOK,
    d.getUTCFullYear(),
    d.getUTCMonth() + 1,
    d.getUTCDate(),
    Number(cycle === 'year'),
  );
}

function active(s: Subscription, now: number) {
  const term = s.next && s.next.from <= now ? s.next : s.term;
  return term && term.from <= now && now < term.until ? term : undefined;
}

function price(term?: Term) {
  return term ? (quote(term.offer, term.promo) ?? FREE) : FREE;
}

/** Absence is the backwards-compatible unmanaged mode. Always evaluate expiry even before the alarm runs. */
export function houseLimits(sql: SqlStorage, now = Date.now()) {
  const s = read(sql);
  if (!s) return;
  const current = price(active(s, now));
  return { ...current, features: planFeatures(current) };
}

export function memberCount(sql: SqlStorage) {
  return sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM members WHERE banned=0').one().n;
}

export function subscriptionDeadline(sql: SqlStorage) {
  return read(sql)?.term?.until;
}

function advance(s: Subscription, now: number) {
  if (!s.term || now < s.term.until) return false;
  const paid = !s.term.trial;
  s.term = active(s, now);
  s.next = undefined;
  if (!s.term && paid) s.introLeft = 0;
  return true;
}

export function expireSubscription(sql: SqlStorage, now: number) {
  const s = read(sql);
  if (!s || !advance(s, now)) return false;
  save(sql, s);
  return true;
}

export function cancelOwnerRequest(sql: SqlStorage, at = Date.now()) {
  const s = read(sql);
  if (!s?.pending) return;
  const { offer } = s.pending;
  s.pending = undefined;
  save(sql, s, { kind: 'cancel', at, offer });
}

function month(now: number) {
  return new Date(now + BANGKOK).toISOString().slice(0, 7);
}
function metered(sql: SqlStorage, key: string) {
  const row = sql.exec<{ v: string }>("SELECT v FROM kv WHERE k='plan:pcm'").toArray()[0];
  if (!row) return 0;
  const usage = JSON.parse(row.v) as { month: string; bytes: number };
  return usage.month === key ? usage.bytes : 0;
}

/** Reserve before yielding to cloud inference. Failed calls release capacity. Only the aggregate survives. */
export class SpeechMeter {
  private reserved = new Map<string, number>();
  reserve(sql: SqlStorage, now: number, bytes: number) {
    if (!bytes) return;
    const limit = houseLimits(sql, now);
    if (!limit) return;
    const key = month(now);
    const pending = this.reserved.get(key) ?? 0;
    if (wasm.speech_exceeds(metered(sql, key), pending, bytes, limit.minutes, PCM_PER_SECOND)) return false;
    this.reserved.set(key, pending + bytes);
    return (success: boolean, end: number) => {
      const left = (this.reserved.get(key) ?? 0) - bytes;
      if (left) this.reserved.set(key, left);
      else this.reserved.delete(key);
      if (success && month(end) === key)
        sql.exec(
          "INSERT OR REPLACE INTO kv(k,v) VALUES('plan:pcm',?)",
          JSON.stringify({ month: key, bytes: metered(sql, key) + bytes }),
        );
    };
  }
}

type Result =
  | { view: SubscriptionView }
  | { error: 'plan_conflict' | 'plan_pending' | 'plan_over_limit' | 'invalid_plan' | 'plan_unavailable' };
type Command = SubscriptionRequest | PlanDecision;
function fits(q: Quote, usage: SubscriptionView['usage']) {
  return !!wasm.plan_fits(usage.members, usage.rooms, usage.bytes, q.members, q.rooms, q.storageMB);
}

/** Called synchronously inside one SpaceDO transaction, after the role and wire schema checks. */
export function subscription(sql: SqlStorage, bytes: number, command?: Command, now = Date.now()): Result {
  const s = read(sql);
  const usage = {
    bytes,
    members: memberCount(sql),
    rooms: activeProjectZones(sql).length,
    seconds: Math.ceil(metered(sql, month(now)) / PCM_PER_SECOND),
  };
  if (command && command.revision !== (s?.revision ?? 0)) return { error: 'plan_conflict' };
  if (s) advance(s, now);
  // A missing row denotes permanent full access. No owner or operator request may enroll an existing house.
  if (command) {
    if (!s) return { error: 'plan_unavailable' };
    const kind = command.action;
    if (kind === 'request' || kind === 'trial') {
      if (s.pending || s.next) return { error: 'plan_pending' };
      if (kind === 'trial') {
        if (s.trialUsed || s.term) return { error: 'plan_unavailable' };
        if (!fits(LITE, usage)) return { error: 'plan_over_limit' };
        const until = now + TRIAL_DAYS * DAY;
        s.term = { offer: LITE, trial: true, from: now, until };
        s.trialUsed = true;
        save(sql, s, { at: now, kind, offer: LITE, until, pricePaid: 0 });
      } else {
        const offer = quote(command.offer, !!s.introLeft);
        if (!offer || offer.plan === 'free') return { error: 'invalid_plan' };
        if (!fits(offer, usage)) return { error: 'plan_over_limit' };
        s.pending = { id: crypto.randomUUID(), at: now, offer };
        save(sql, s, { at: now, kind, offer });
      }
    } else {
      const order = s.pending;
      if (!order || ('id' in command && command.id !== order.id)) return { error: 'plan_conflict' };
      const offer = order.offer;
      if (kind === 'approve') {
        const approved = quote(offer, command.promo);
        if (
          !approved ||
          command.amount !== approved.total ||
          approved.total !== offer.total ||
          command.promo !== offer.total < offer.regular
        )
          return { error: 'invalid_plan' };
        if (!fits(approved, usage)) return { error: 'plan_over_limit' };
        const from = s.term && !s.term.trial ? s.term.until : now;
        const until = periodEnd(from, offer.cycle);
        const term = { offer: approved, trial: false, from, until, promo: command.promo };
        if (from === now) s.term = term;
        else s.next = term;
        s.trialUsed = true;
        s.introLeft = command.promo ? Math.max(0, (s.introLeft ?? 0) - 1) : 0;
        s.pending = undefined;
        save(sql, s, { at: now, kind, offer: approved, until, pricePaid: command.amount });
      } else {
        s.pending = undefined;
        save(sql, s, { at: now, kind, offer });
      }
    }
  }
  const term = s?.term;
  return {
    view: {
      managed: !!s,
      revision: s?.revision ?? 0,
      usage,
      introLeft: s?.introLeft,
      trialAvailable: !!s && !s.trialUsed && !s.pending && !term,
      trial: !!term?.trial,
      current: price(term),
      until: term?.until,
      pending: s?.pending,
      next: s?.next && { offer: price(s.next), from: s.next.from, until: s.next.until },
      history: s?.history ?? [],
    },
  };
}

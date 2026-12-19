import { env, runInDurableObject } from 'cloudflare:test';
import type { Offer, PlanDecision, SubscriptionRequest } from '@tangwong/protocol/plans';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import {
  cancelOwnerRequest,
  enrollHouse,
  expireSubscription,
  houseLimits,
  memberCount,
  periodEnd,
  SpeechMeter,
  subscription,
  subscriptionDeadline,
} from '../src/subscriptions';

const lite: Offer = { plan: 'lite', addons: [], cycle: 'month' };
const now = Date.parse('2028-01-31T00:05:00+07:00');
const feb = Date.parse('2028-02-29T00:05:00+07:00');
const day = 86400000;
const withHouse = (run: (sql: SqlStorage) => void) =>
  runInDurableObject(env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID())), (_, state) => {
    migrateHouse(state.storage);
    run(state.storage.sql);
  });

function view(sql: SqlStorage, command?: SubscriptionRequest | PlanDecision, at = now, bytes = 0) {
  const result = subscription(sql, bytes, command, at);
  if ('error' in result) throw new Error(result.error);
  return result.view;
}
function order(sql: SqlStorage, offer: Offer, at = now) {
  const { revision, pending } = view(
    sql,
    { action: 'request', revision: view(sql, undefined, at).revision, offer },
    at,
  );
  return {
    action: 'approve' as const,
    revision,
    id: pending!.id,
    amount: pending!.offer.total,
    promo: pending!.offer.regular > pending!.offer.total,
  };
}

it('rejects every plan operation on legacy data regardless of the existing usage', () =>
  withHouse((sql) => {
    expect(houseLimits(sql, now)).toBeUndefined();
    expect(view(sql).managed).toBe(false);
    const id = crypto.randomUUID();
    const actions: (SubscriptionRequest | PlanDecision)[] = [
      { action: 'trial', revision: 0 },
      { action: 'request', revision: 0, offer: lite },
      { action: 'cancel', revision: 0 },
      { action: 'approve', id, revision: 0, amount: 249, promo: false },
      { action: 'decline', id, revision: 0 },
    ];
    for (const a of actions) expect(subscription(sql, 0, a, now)).toEqual({ error: 'plan_unavailable' });
    for (let i = 0; i < 9; i++)
      sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?, 'test','member','{}',1)", String(i));
    expect(view(sql, undefined, now, 100000001)).toMatchObject({
      managed: false,
      revision: 0,
      usage: { members: 9, bytes: 100000001 },
    });
    sql.exec("UPDATE members SET banned=1 WHERE uid='1'");
    expect(memberCount(sql)).toBe(8);
    expect(houseLimits(sql, now)).toBeUndefined();
  }));

it('keeps the original new-house enrollment when initialized twice', () =>
  withHouse((sql) => {
    enrollHouse(sql, now);
    enrollHouse(sql, now, true);
    expect(view(sql)).toMatchObject({ managed: true, revision: 1, introLeft: 0, current: { plan: 'free' } });
  }));

it('allows one Lite trial and enforces expiry before the alarm fires', () =>
  withHouse((sql) => {
    enrollHouse(sql, now);
    const trial = { action: 'trial' as const, revision: 1 };
    expect(subscription(sql, 500000001, trial, now)).toEqual({ error: 'plan_over_limit' });
    const until = now + 14 * day;
    expect(view(sql, trial)).toMatchObject({ trial: true, until, trialAvailable: false, current: { plan: 'lite' } });
    expect(subscriptionDeadline(sql)).toBe(until);
    expect(houseLimits(sql, until - 1)?.members).toBe(25);
    expect(houseLimits(sql, until)?.members).toBe(8);
    expect(expireSubscription(sql, until - 1)).toBe(false);
    expect(expireSubscription(sql, until)).toBe(true);
    expect(expireSubscription(sql, until + 1)).toBe(false);
    expect(subscriptionDeadline(sql)).toBeUndefined();
    expect(subscription(sql, 0, { ...trial, revision: 3 }, until)).toEqual({ error: 'plan_unavailable' });
  }));

it('checks plans, revisions, amount, request identity and usage at approval time', () =>
  withHouse((sql) => {
    enrollHouse(sql, now);
    const request = { action: 'request', revision: 1, offer: lite } as const;
    for (const offer of [
      { ...lite, plan: 'free' as const },
      { ...lite, addons: ['people', 'people'] as ['people', 'people'] },
    ])
      expect(subscription(sql, 0, { ...request, offer }, now)).toEqual({ error: 'invalid_plan' });
    expect(subscription(sql, 500000001, request, now)).toEqual({ error: 'plan_over_limit' });
    const decision = order(sql, lite);
    expect(houseLimits(sql, now)?.members).toBe(8);
    expect(subscription(sql, 0, request, now)).toEqual({ error: 'plan_conflict' });
    expect(subscription(sql, 0, { ...request, revision: 2 }, now)).toEqual({ error: 'plan_pending' });
    expect(subscription(sql, 0, { ...decision, id: crypto.randomUUID() }, now)).toEqual({ error: 'plan_conflict' });
    for (const bad of [{ amount: 199 }, { promo: true, amount: 199 }, { promo: true }])
      expect(subscription(sql, 0, { ...decision, ...bad }, now)).toEqual({ error: 'invalid_plan' });
    expect(subscription(sql, 500000001, decision, now)).toEqual({ error: 'plan_over_limit' });
    expect(view(sql, decision)).toMatchObject({ revision: 3, until: feb, current: { total: 249 } });
    expect(subscription(sql, 0, decision, now)).toEqual({ error: 'plan_conflict' });
    expect(view(sql).history[0]?.pricePaid).toBe(249);
  }));

it('preserves paid time, advances once and clamps dates to Bangkok calendar boundaries', () =>
  withHouse((sql) => {
    expect(periodEnd(now, 'month')).toBe(feb);
    const year = Date.parse('2029-02-28T00:05:00+07:00');
    expect(periodEnd(feb, 'year')).toBe(year);
    enrollHouse(sql, now);
    view(sql, { action: 'trial', revision: 1 });
    view(sql, order(sql, lite));
    const next = view(sql, order(sql, { plan: 'business', cycle: 'year', addons: [] }));
    expect(next.next).toMatchObject({ from: feb, until: year, offer: { total: 16900 } });
    expect(houseLimits(sql, feb - 1)?.members).toBe(25);
    expect(houseLimits(sql, feb)?.members).toBe(100);
    expect(expireSubscription(sql, feb)).toBe(true);
    expect(subscriptionDeadline(sql)).toBe(year);
    expect(houseLimits(sql, year)?.members).toBe(8);
  }));

it('applies only three introductory Lite payments, without discounting People', () =>
  withHouse((sql) => {
    enrollHouse(sql, now, true);
    let at = now;
    for (const amount of [298, 298, 298, 348]) {
      const approve = order(sql, { ...lite, addons: ['people'] }, at);
      expect(approve.amount).toBe(amount);
      const approved = view(sql, approve, at);
      at = approved.next?.from ?? at;
      expireSubscription(sql, at);
    }
    expect(view(sql, undefined, at).introLeft).toBe(0);
  }));

it('voids pending orders on owner transfer, handles decline/cancel, and bounds history', () =>
  withHouse((sql) => {
    enrollHouse(sql, now);
    cancelOwnerRequest(sql, now);
    const stale = order(sql, lite);
    cancelOwnerRequest(sql, now);
    expect(subscription(sql, 0, stale, now)).toEqual({ error: 'plan_conflict' });
    const { id, revision } = order(sql, lite);
    expect(view(sql, { action: 'decline', id, revision }).pending).toBeUndefined();
    for (let i = 0; i < 20; i++) view(sql, { action: 'cancel', revision: order(sql, lite).revision });
    expect(view(sql).history).toHaveLength(36);
    expect(view(sql).history[0]?.kind).toBe('cancel');
  }));

it('reserves concurrent PCM across members, refunds failures, and resets at Bangkok month start', () =>
  withHouse((sql) => {
    const meter = new SpeechMeter();
    expect(meter.reserve(sql, now, 1)).toBeUndefined();
    enrollHouse(sql, now);
    expect(meter.reserve(sql, now, 1)).toBe(false);
    expect(meter.reserve(sql, now, 0)).toBeUndefined();
    view(sql, order(sql, { ...lite, addons: ['voice'] }));
    const quota = 300 * 60 * 32000;
    const first = meter.reserve(sql, now, quota - 32000);
    const second = meter.reserve(sql, now, 32000);
    if (!first || !second) throw Error('reservation');
    expect(meter.reserve(sql, now, 1)).toBe(false);
    first(false, now);
    second(true, now);
    expect(view(sql).usage.seconds).toBe(1);
    const last = meter.reserve(sql, now, quota - 32000);
    if (!last) throw Error('reservation');
    last(true, now);
    expect(meter.reserve(sql, now, 1)).toBe(false);
    const midnight = Date.parse('2028-02-01T00:00:00+07:00');
    expect(view(sql, undefined, midnight - 1).usage.seconds).toBe(18000);
    expect(view(sql, undefined, midnight).usage.seconds).toBe(0);
    expect(meter.reserve(sql, midnight, quota)).toBeTypeOf('function');
  }));

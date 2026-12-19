import { expect, it } from 'vitest';
import {
  ADDON_IDS,
  addonsFor,
  type Needs,
  type Offer,
  PLAN_IDS,
  PLANS,
  planFeatures,
  quote,
  quoteOffers,
} from '../src/plans';

const lite: Offer = { plan: 'lite', addons: [], cycle: 'month' };
const needs: Needs = {
  members: 1,
  rooms: 1,
  minutes: 0,
  daily: false,
  work: false,
  connect: false,
  insights: false,
  automation: false,
  cycle: 'month',
  promo: false,
};

it('uses one per-house cap, including the owner, and returns custom-only above 100', () => {
  expect(PLAN_IDS.map((id) => PLANS[id].members)).toEqual([8, 25, 50, 100]);
  expect(PLAN_IDS.map((id) => PLANS[id].price)).toEqual([0, 249, 790, 1690]);
  expect(PLAN_IDS.map((id) => PLANS[id].annual)).toEqual([0, 2739, 7900, 16900]);
  for (const [members, plan, total] of [
    [8, 'free', 0],
    [9, 'lite', 249],
    [25, 'lite', 249],
    [26, 'lite', 348],
    [50, 'lite', 348],
    [51, 'business', 1690],
    [100, 'business', 1690],
  ]) {
    expect(quoteOffers({ ...needs, members: Number(members) })[0]).toMatchObject({ plan, total });
  }
  for (const members of [101, 0, -1, 8.4, NaN, Infinity]) expect(quoteOffers({ ...needs, members })).toEqual([]);
  for (const over of [{ rooms: 0 }, { minutes: -1 }, { rooms: 11 }, { minutes: 1201 }])
    expect(quoteOffers({ ...needs, ...over })).toEqual([]);
});

it('rejects duplicated or inapplicable add-ons, and charges extras for all twelve months', () => {
  expect(quote({ ...lite, addons: ['people', 'people'] })).toBeUndefined();
  expect(quote({ ...lite, plan: 'team', addons: ['work'] })).toBeUndefined();
  expect(quote({ ...lite, plan: 'free', addons: ['connect'] })).toBeUndefined();
  expect(quote({ ...lite, plan: 'business', addons: ['insights'] })).toBeUndefined();
  expect(quote({ ...lite, cycle: 'year', addons: ['voice', 'work'] }, true)).toMatchObject({
    total: 2739 + 298 * 12,
    rooms: 3,
    minutes: 300,
  });
  expect(quote({ ...lite, addons: ['people'] }, true)).toMatchObject({
    total: 298,
    regular: 348,
    firstYear: 348 * 12 - 150,
    members: 50,
  });
  expect(quote({ ...lite, plan: 'team' }, true)?.total).toBe(790);
  expect(addonsFor('lite')).toEqual(ADDON_IDS);
});

it('recommends the cheapest compatible combination and avoids duplicate bundled tools', () => {
  expect(quoteOffers({ ...needs, daily: true, promo: true })[0]).toMatchObject({ plan: 'lite', total: 199 });
  expect(quoteOffers({ ...needs, work: true, rooms: 2, minutes: 300 })[0]).toMatchObject({ addons: ['work', 'voice'] });
  expect(quoteOffers({ ...needs, rooms: 4, connect: true })[0]).toMatchObject({ plan: 'team', addons: [] });
  expect(quoteOffers({ ...needs, rooms: 5, insights: true })[0]).toMatchObject({ plan: 'team', addons: ['insights'] });
  expect(quoteOffers({ ...needs, automation: true })[0]).toMatchObject({
    plan: 'lite',
    addons: ['connect', 'insights'],
  });
  expect(quoteOffers({ ...needs, minutes: 301 })[0]).toMatchObject({ plan: 'business' });
  expect(quoteOffers({ ...needs, work: true, connect: true, minutes: 1, members: 40 })[0]?.plan).toBe('team');
});

it('keeps admin switches independent, with Connect required for automation', () => {
  expect(planFeatures({ ...lite, plan: 'free' })).toEqual(['work', 'meeting', 'room']);
  expect(planFeatures(lite)).toHaveLength(7);
  expect(planFeatures({ ...lite, addons: ['insights'] })).not.toContain('automation');
  expect(planFeatures({ ...lite, addons: ['connect'] })).not.toContain('automation');
  expect(planFeatures({ ...lite, addons: ['insights', 'connect'] })).toContain('automation');
  expect(planFeatures({ ...lite, plan: 'team' })).toContain('github');
  expect(planFeatures({ ...lite, plan: 'team' })).not.toContain('executive');
  expect(planFeatures({ ...lite, plan: 'business' })).toEqual(planFeatures({ ...lite, addons: ADDON_IDS }));
});

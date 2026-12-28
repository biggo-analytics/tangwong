import * as v from 'valibot';
import { expect, it } from 'vitest';
import {
  type ActivityContext,
  ARCADE_MAX,
  applyLife,
  CARE_WAIT_MS,
  DEFAULT_LOOK,
  DOG_WALK_MS,
  eraseLife,
  GARDEN_SIZE,
  GROW_MS,
  initialLife,
  type LifeAction,
  type LifeState,
  MAX_PRODUCE,
  PARTY_WAIT_MS,
  petMeter,
  plotStep,
  SpaceClientSchema,
  viewLife,
} from '../src';

const now = 1_740_000_000_000;
const ctx: ActivityContext = {
  now,
  uid: 'me',
  name: 'ฉัน',
  owner: false,
  staff: false,
  zone: 'yard',
  online: ['me', 'friend'],
  members: [],
  meetingZones: [],
  tables: [],
  looks: {},
};
function act(s: LifeState, action: LifeAction, patch: Partial<ActivityContext> = {}) {
  const parsed = v.parse(SpaceClientSchema, { v: 1, t: 'life', action });
  if (parsed.t !== 'life') throw new Error('wrong action type');
  const next = applyLife(s, parsed.action, { ...ctx, ...patch });
  if (typeof next === 'string') throw new Error(next);
  return next;
}

it('only accepts validated requests and never takes a walker or closet owner from the wire', () => {
  for (const action of [
    { kind: 'follow', on: true, uid: 'friend' },
    { kind: 'outfit', slot: 'meet', look: DEFAULT_LOOK, uid: 'friend' },
    { kind: 'outfit', slot: 'work', look: { ...DEFAULT_LOOK, shirt: 1000 } },
    { kind: 'outfit', slot: '__proto__', look: DEFAULT_LOOK },
    { kind: 'plant', plot: GARDEN_SIZE, crop: 'tomato' },
    { kind: 'water', plot: -1 },
    { kind: 'harvest', plot: 1.1 },
    { kind: 'snack', crop: 'other' },
    { kind: 'celebrate', festival: 'off' },
    { kind: 'weather', weather: 'clear', staff: true },
  ])
    expect(v.safeParse(SpaceClientSchema, { v: 1, t: 'life', action }).success).toBe(false);
});

it('shares a pet, limits repeated care and releases a walk after expiry or disconnection', () => {
  const initial = initialLife();
  expect(petMeter(0, now)).toBe(0);
  const s = act(initial, { kind: 'care', act: 'feed' });
  expect(petMeter(s.dog.feed, now)).toBe(100);
  expect(petMeter(s.dog.feed, now + 3 * 3600000)).toBe(50);
  expect(petMeter(s.dog.feed, now + 8 * 3600000)).toBe(0);
  expect(() => act(s, { kind: 'care', act: 'feed' }, { uid: 'friend' })).toThrow();
  expect(act(s, { kind: 'care', act: 'play' }, { uid: 'friend' }).dog.play).toBe(now);
  expect(act(s, { kind: 'care', act: 'feed' }, { now: now + CARE_WAIT_MS }).dog.feed).toBe(now + CARE_WAIT_MS);
  const walk = act(s, { kind: 'follow', on: true });
  expect(viewLife(walk, 'friend', now).dog.walk).toEqual({ uid: 'me', until: now + DOG_WALK_MS });
  expect(viewLife(walk, 'friend', now + DOG_WALK_MS).dog.walk).toBeNull();
  const other = { uid: 'friend' };
  expect(() => act(walk, { kind: 'follow', on: false }, other)).toThrow();
  expect(() => act(walk, { kind: 'follow', on: true }, other)).toThrow();
  expect(act(walk, { kind: 'follow', on: false }, { ...other, staff: true }).dog.walk).toBeNull();
  expect(act(walk, { kind: 'follow', on: true }, { ...other, online: ['friend'] }).dog.walk?.uid).toBe('friend');
  expect(act(walk, { kind: 'follow', on: true }, { ...other, now: now + DOG_WALK_MS }).dog.walk?.uid).toBe('friend');
  expect(act(walk, { kind: 'follow', on: false }).dog.walk).toBeNull();
  expect(eraseLife(walk, 'friend').dog.walk).toEqual(walk.dog.walk);
  expect(eraseLife(walk, 'me').dog.walk).toBeNull();
  expect(initial).toEqual(initialLife());
});

it('coordinates planting, timed watering, harvesting and taking a snack between members without double counting', () => {
  const plant = { kind: 'plant', plot: 0, crop: 'corn' } as const;
  const water = { kind: 'water', plot: 0 } as const;
  const harvest = { kind: 'harvest', plot: 0 } as const;
  const snack = { kind: 'snack', crop: 'corn' } as const;
  const start = initialLife();
  expect(() => act(start, harvest)).toThrow();
  const planted = act(start, plant);
  expect(() => act(planted, plant)).toThrow();
  expect(() => act(planted, harvest)).toThrow();
  expect(plotStep(planted.plots[0]!, now)).toBe('water');
  const wet = act(planted, water, { uid: 'friend' });
  expect(plotStep(wet.plots[0]!, now)).toBe('grow');
  expect(() => act(wet, water, { now: now + GROW_MS - 1 })).toThrow();
  const twice = act(wet, water, { now: now + GROW_MS });
  const later = { now: now + GROW_MS * 2, uid: 'friend' };
  expect(plotStep(twice.plots[0]!, later.now)).toBe('harvest');
  expect(() => act({ ...twice, produce: { ...twice.produce, corn: MAX_PRODUCE } }, harvest, later)).toThrow();
  const full = act(twice, harvest, later);
  expect(full.produce.corn).toBe(1);
  expect(() => act(full, harvest, later)).toThrow();
  const empty = act(full, snack, { now: later.now });
  expect(() => act(empty, snack)).toThrow();
  expect(empty).toEqual(initialLife());
  expect(start).toEqual(initialLife());
});

it('reserves house settings for decorators and lets members participate in the active festival', () => {
  const start = initialLife();
  const w = { kind: 'weather', weather: 'storm' } as const;
  const f = { kind: 'festival', festival: 'krathong' } as const;
  const play = { kind: 'celebrate', festival: 'krathong' } as const;
  expect(() => act(start, w)).toThrow();
  expect(() => act(start, f)).toThrow();
  expect(() => act(start, play)).toThrow();
  const weather = act(start, w, { staff: true });
  const fest = act(weather, f, { owner: true });
  expect(fest.weather).toBe('storm');
  const one = act(fest, play);
  expect(one.party.count).toEqual(1);
  expect(act(one, f, { staff: true })).toBe(one);
  expect(() => act(one, play)).toThrow();
  const two = act(one, play, { uid: 'friend', now: now + PARTY_WAIT_MS });
  expect(two.party.count).toBe(2);
  expect(act(two, { kind: 'festival', festival: 'off' }, { owner: true }).party.count).toBe(0);
});

it('never broadcasts another member’s outfits and allows deletion even at the capacity limit', () => {
  const outfit = { kind: 'outfit', slot: 'work', look: DEFAULT_LOOK } as const;
  const saved = act(initialLife(), outfit);
  const friend = { uid: 'friend' };
  expect(viewLife(saved, 'me', now).outfits.work).toEqual(DEFAULT_LOOK);
  expect(viewLife(saved, 'friend', now)).toEqual(viewLife(initialLife(), 'friend', now));
  const both = act(saved, { ...outfit, slot: 'casual' }, friend);
  expect(eraseLife(both, 'friend')).toEqual(saved);
  const without = act(both, { ...outfit, look: null });
  expect(viewLife(without, 'friend', now).outfits.casual).toEqual(DEFAULT_LOOK);
  expect(eraseLife(without, 'friend')).toEqual(initialLife());
  const large = { ...saved, closets: { ...saved.closets, ['x'.repeat(480 * 1024)]: {} } };
  expect(() => act(large, outfit, friend)).toThrow();
  expect(act(large, { ...outfit, look: null }).closets.me).toBeUndefined();
});

it('keeps the best arcade round of the house, rejects scores out of range and forgets an erased player', () => {
  const ok = (a: unknown) => v.safeParse(SpaceClientSchema, { v: 1, t: 'life', action: a }).success;
  expect(ok({ kind: 'arcade', score: 0 })).toBe(true);
  expect(ok({ kind: 'arcade', score: ARCADE_MAX })).toBe(true);
  expect(ok({ kind: 'arcade', score: ARCADE_MAX + 1 })).toBe(false);
  expect(ok({ kind: 'arcade', score: -1 })).toBe(false);
  expect(ok({ kind: 'arcade', score: 1.5 })).toBe(false);
  const first = applyLife(initialLife(), { kind: 'arcade', score: 40 }, ctx) as LifeState;
  expect(first.arcade).toEqual({ score: 40, uid: 'me', at: now });
  // a lower or equal round changes nothing; a better one from another player takes the record
  expect(applyLife(first, { kind: 'arcade', score: 40 }, { ...ctx, uid: 'amy' })).toBe(first);
  expect(applyLife(first, { kind: 'arcade', score: 12 }, ctx)).toBe(first);
  const better = applyLife(first, { kind: 'arcade', score: 41 }, { ...ctx, uid: 'amy', now: now + 5 }) as LifeState;
  expect(better.arcade).toEqual({ score: 41, uid: 'amy', at: now + 5 });
  // a house saved before the cabinet had no record
  const { arcade: _none, ...old } = initialLife();
  expect((applyLife(old as LifeState, { kind: 'arcade', score: 3 }, ctx) as LifeState).arcade?.score).toBe(3);
  expect(eraseLife(better, 'amy').arcade).toBeNull();
  expect(eraseLife(better, 'me').arcade).toEqual(better.arcade);
  expect(eraseLife(old as LifeState, 'me').arcade).toBeNull();
});

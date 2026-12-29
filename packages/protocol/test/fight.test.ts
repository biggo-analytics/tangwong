import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  FIGHT_DOWN_MS,
  FIGHT_HP,
  FIGHT_REGEN_AFTER_MS,
  FIGHT_SAFE_MS,
  facingOf,
  facingVector,
  fightFromView,
  fightPaused,
  fightView,
  fightZoneAllowed,
  freshFight,
  inFistReach,
  isDown,
  isSafe,
  settleFight,
  takeHit,
  workZones,
} from '../src/fight';
import { SpaceClientSchema } from '../src/index';

describe('facing', () => {
  it('follows the last step in eight directions and keeps none for no step', () => {
    expect(facingOf(0, 0)).toBeUndefined();
    expect(facingOf(5, 0)).toBe(0);
    expect(facingOf(3, 3)).toBe(1);
    expect(facingOf(0, 4)).toBe(2);
    expect(facingOf(-4, 0)).toBe(4);
    expect(facingOf(0, -4)).toBe(6);
    expect(facingOf(4, -4)).toBe(7);
    expect(facingVector(2)).toEqual({ x: 0, y: 1 });
  });
});

describe('fist reach', () => {
  const me = { x: 100, y: 100 };
  it('hits someone in front within range', () => {
    // next to each other (one tile apart), and a little more
    expect(inFistReach(me, 0, { x: 116, y: 100 })).toBe(true);
    expect(inFistReach(me, 0, { x: 121, y: 100 })).toBe(true);
    expect(inFistReach(me, 2, { x: 100, y: 116 })).toBe(true);
  });
  it('misses behind, to the side, and out of range', () => {
    expect(inFistReach(me, 0, { x: 84, y: 100 })).toBe(false);
    expect(inFistReach(me, 0, { x: 100, y: 116 })).toBe(false);
    // a tile and a half away is already too far
    expect(inFistReach(me, 0, { x: 124, y: 100 })).toBe(false);
    expect(inFistReach(me, 0, { x: 140, y: 100 })).toBe(false);
  });
  it('hits someone standing on the same spot', () => {
    expect(inFistReach(me, 3, me)).toBe(true);
  });
});

describe('power', () => {
  it('a hit takes power and a fall at zero lasts four seconds', () => {
    let s = freshFight();
    for (let i = 0; i < 19; i++) s = takeHit(s, 5, 1000 + i * 600).state;
    expect(s.hp).toBe(5);
    const last = takeHit(s, 5, 12_400);
    expect(last.landed).toBe(true);
    expect(last.state.hp).toBe(0);
    expect(isDown(last.state, 12_401)).toBe(true);
    expect(takeHit(last.state, 5, 13_000).landed).toBe(false);
  });
  it('gets up with full power and cannot be hit for three seconds', () => {
    const down = takeHit({ ...freshFight(), hp: 5 }, 5, 0).state;
    const up = settleFight(down, FIGHT_DOWN_MS);
    expect(up.hp).toBe(FIGHT_HP);
    expect(isSafe(up, FIGHT_DOWN_MS + 1)).toBe(true);
    expect(takeHit(up, 5, FIGHT_DOWN_MS + 100).landed).toBe(false);
    expect(takeHit(up, 5, FIGHT_DOWN_MS + FIGHT_SAFE_MS).landed).toBe(true);
  });
  it('comes back five a second, but only after eight quiet seconds', () => {
    const hurt = takeHit(freshFight(), 50, 0).state;
    expect(settleFight(hurt, FIGHT_REGEN_AFTER_MS).hp).toBe(50);
    expect(settleFight(hurt, FIGHT_REGEN_AFTER_MS + 4000).hp).toBe(70);
    expect(settleFight(hurt, FIGHT_REGEN_AFTER_MS + 60_000).hp).toBe(FIGHT_HP);
  });
});

describe('messages', () => {
  const parse = (m: object) => v.safeParse(SpaceClientSchema, { v: 1, ...m }).success;

  it('takes my own switch and a bare hit, never a target, a damage or a way to face', () => {
    expect(parse({ t: 'fight.set', on: true })).toBe(true);
    expect(parse({ t: 'fight.set', on: false })).toBe(true);
    expect(parse({ t: 'fight.hit' })).toBe(true);
    for (const bad of [
      { t: 'fight.set' },
      { t: 'fight.set', on: 'yes' },
      { t: 'fight.set', on: true, uid: 'someone' },
      { t: 'fight.hit', to: 3 },
      { t: 'fight.hit', dmg: 100 },
      { t: 'fight.hit', facing: 1 },
    ])
      expect(parse(bad)).toBe(false);
  });
});

describe('where and when', () => {
  const clear = { dnd: false, focus: false, call: false, house: undefined, place: 'other' as const };

  it('is on everywhere by default except meeting and work rooms', () => {
    expect(fightPaused(clear)).toBeNull();
    expect(fightPaused({ ...clear, place: 'meet' })).toBe('room');
    expect(fightPaused({ ...clear, place: 'work' })).toBe('room');
    expect(fightPaused({ ...clear, place: 'meet', house: { meet: true } })).toBeNull();
    expect(fightPaused({ ...clear, place: 'work', house: { work: true } })).toBeNull();
    expect(fightPaused({ ...clear, house: { off: true, meet: true } })).toBe('house');
    expect(fightPaused({ ...clear, dnd: true })).toBe('dnd');
    expect(fightPaused({ ...clear, focus: true })).toBe('focus');
    expect(fightPaused({ ...clear, call: true })).toBe('call');
    expect(fightZoneAllowed(undefined, 'other')).toBe(true);
  });

  it('calls a built room with a desk chair a work room', () => {
    const rooms = [
      { id: 1, x: 0, y: 0, w: 8, h: 8 },
      { id: 2, x: 10, y: 0, w: 8, h: 8 },
      { id: 3, x: 20, y: 0, w: 8, h: 8, meet: true },
    ];
    const chairs = [
      { x: 3 * 16, y: 5 * 16 },
      { x: 23 * 16, y: 5 * 16 },
    ];
    expect([...workZones(rooms, chairs)]).toEqual(['rm1']);
    expect(workZones(rooms, []).size).toBe(0);
  });

  it('sends power as times from now, readable on another clock', () => {
    const hurt = takeHit(freshFight(), 100, 1000).state;
    const view = fightView(hurt, 2000);
    expect(view).toEqual({ hp: 0, hurt: 1000, down: FIGHT_DOWN_MS - 1000, safe: 0 });
    expect(fightFromView(view, 50_000)).toEqual({ hp: 0, hurtAt: 49_000, downUntil: 53_000, safeUntil: 0 });
    expect(fightFromView(fightView(freshFight(), 5), 7)).toEqual(freshFight());
    // sent in the very instant of the hit: the receiver still sees the power gone, not healed
    const now = 1_000_000;
    const fresh = fightView(takeHit(freshFight(), 5, now).state, now);
    expect(settleFight(fightFromView(fresh, now), now).hp).toBe(95);
  });
});

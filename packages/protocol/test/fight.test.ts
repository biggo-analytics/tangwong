import { describe, expect, it } from 'vitest';
import {
  FIGHT_DOWN_MS,
  FIGHT_HP,
  FIGHT_REGEN_AFTER_MS,
  FIGHT_SAFE_MS,
  facingOf,
  facingVector,
  freshFight,
  inFistReach,
  isDown,
  isSafe,
  settleFight,
  takeHit,
} from '../src/fight';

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
    expect(inFistReach(me, 0, { x: 140, y: 100 })).toBe(true);
    expect(inFistReach(me, 2, { x: 100, y: 140 })).toBe(true);
  });
  it('misses behind, to the side, and out of range', () => {
    expect(inFistReach(me, 0, { x: 60, y: 100 })).toBe(false);
    expect(inFistReach(me, 0, { x: 100, y: 140 })).toBe(false);
    expect(inFistReach(me, 0, { x: 160, y: 100 })).toBe(false);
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

/**
 * Fight mode (โหมดต่อสู้): a cartoon scuffle with bare fists. No blood and no money. The house judges every hit with
 * these pure rules, and the client uses the same ones for its preview, so the two never disagree. A client only ever
 * says "I hit"; it never says who was hit, how hard, or which way it faces. The way a person faces comes from how
 * they last walked, which the house already sees in every move.
 */

import { roomFloor, roomZone, TILE, type TileRect } from './layout';

/** Full power. */
export const FIGHT_HP = 100;
/** A fall lasts this long and the person gets up where they lie. */
export const FIGHT_DOWN_MS = 4000;
/** After getting up with full power nobody can land a hit on them for this long. */
export const FIGHT_SAFE_MS = 3000;
/** Power starts to come back this long after the last hit taken. */
export const FIGHT_REGEN_AFTER_MS = 8000;
/** ...and then by this much each second. */
export const FIGHT_REGEN_PER_SEC = 5;
/** Bare hands about twice a second. Holding the button down gains nothing. */
export const FIGHT_HAND = { dmg: 5, range: 22, halfArc: Math.PI * (50 / 180), push: 80, gapMs: 500 } as const;

/** Eight directions, clockwise from "right" (screen y grows downwards). */
export const FACINGS = 8;
const STEP = (Math.PI * 2) / FACINGS;

/** The facing (0..7) of a step from one point to the next, or undefined when the person did not move. */
export function facingOf(dx: number, dy: number): number | undefined {
  if (!dx && !dy) return undefined;
  const turns = Math.round(Math.atan2(dy, dx) / STEP);
  return ((turns % FACINGS) + FACINGS) % FACINGS;
}

/** The unit vector a facing looks along. */
export const facingVector = (facing: number): { x: number; y: number } => ({
  x: Math.round(Math.cos(facing * STEP) * 1000) / 1000,
  y: Math.round(Math.sin(facing * STEP) * 1000) / 1000,
});

/** Is the target inside the fist's reach in front of the attacker? Standing with your back to them never hits. */
export function inFistReach(
  from: { x: number; y: number },
  facing: number,
  to: { x: number; y: number },
  reach: { range: number; halfArc: number } = FIGHT_HAND,
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist > reach.range) return false;
  if (dist === 0) return true;
  const off = Math.atan2(dy, dx) - facing * STEP;
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= reach.halfArc;
}

/** What the house remembers about one person in a fight, all as times so no timer is ever needed. */
export interface FightState {
  hp: number;
  /** When power was last taken (0 when never). */
  hurtAt: number;
  /** Until when they lie on the ground (0 when standing). */
  downUntil: number;
  /** Until when hits do not land on them (after getting up). */
  safeUntil: number;
}

export const freshFight = (): FightState => ({ hp: FIGHT_HP, hurtAt: 0, downUntil: 0, safeUntil: 0 });

/** The state at `now`: power that came back, and a person who has already got up. Pure; the input is not changed. */
export function settleFight(s: FightState, now: number): FightState {
  if (s.downUntil && now >= s.downUntil)
    return { hp: FIGHT_HP, hurtAt: 0, downUntil: 0, safeUntil: s.downUntil + FIGHT_SAFE_MS };
  if (s.downUntil || s.hp >= FIGHT_HP) return s;
  const since = now - s.hurtAt - FIGHT_REGEN_AFTER_MS;
  if (since <= 0) return s;
  return { ...s, hp: Math.min(FIGHT_HP, s.hp + Math.floor((since / 1000) * FIGHT_REGEN_PER_SEC)) };
}

export const isDown = (s: FightState, now: number): boolean => s.downUntil > now;
export const isSafe = (s: FightState, now: number): boolean => isDown(s, now) || s.safeUntil > now;

/** Takes `dmg` from a person who is hit at `now`. Someone on the ground or still safe is not hit and is returned as is. */
export function takeHit(s: FightState, dmg: number, now: number): { state: FightState; landed: boolean } {
  const cur = settleFight(s, now);
  if (isSafe(cur, now)) return { state: cur, landed: false };
  const hp = Math.max(0, cur.hp - dmg);
  // power regrows from this hit: the clock starts again, but what was already regrown stays
  const next: FightState = { hp, hurtAt: now, downUntil: hp === 0 ? now + FIGHT_DOWN_MS : 0, safeUntil: 0 };
  return { state: next, landed: true };
}

/** How much earlier than the gap the house still accepts a hit: two presses 500 ms apart may arrive a little closer. */
export const FIGHT_GAP_SLACK_MS = 60;

/**
 * The house's own setting, kept on the house and changed by its owner and co-owners. Every field is absent by default:
 * fighting is on in the house and off in the meeting rooms and the work rooms.
 */
export interface HouseFight {
  off?: true;
  meet?: true;
  work?: true;
}

/** What kind of place a zone is, as far as fighting goes. */
export type FightPlace = 'meet' | 'work' | 'other';

export const fightZoneAllowed = (house: HouseFight | undefined, place: FightPlace): boolean =>
  !house?.off && (place === 'meet' ? !!house?.meet : place === 'work' ? !!house?.work : true);

/**
 * The zones of the work rooms: built rooms that hold a desk chair on their floor (meeting rooms are their own kind).
 * `chairs` are the places of the house's office chairs in map px.
 */
export function workZones(
  rooms: readonly (TileRect & { id: number; meet?: boolean })[],
  chairs: readonly { x: number; y: number }[],
): Set<string> {
  const out = new Set<string>();
  for (const room of rooms) {
    if (room.meet) continue;
    const f = roomFloor(room);
    const holds = chairs.some((c) => {
      const tx = Math.floor(c.x / TILE);
      const ty = Math.floor((c.y - 1) / TILE);
      return tx >= f.x && tx < f.x + f.w && ty >= f.y && ty < f.y + f.h;
    });
    if (holds) out.add(roomZone(room.id));
  }
  return out;
}

/** Why a person can neither hit nor be hit right now: busy states first, then the place they stand in. */
export function fightPaused(p: {
  dnd: boolean;
  focus: boolean;
  call: boolean;
  house: HouseFight | undefined;
  place: FightPlace;
}): 'house' | 'dnd' | 'focus' | 'call' | 'room' | null {
  if (p.house?.off) return 'house';
  if (p.dnd) return 'dnd';
  if (p.focus) return 'focus';
  if (p.call) return 'call';
  return fightZoneAllowed(p.house, p.place) ? null : 'room';
}

/**
 * A person's power as sent over the network: times are milliseconds from the moment of sending, so the two clocks need
 * not agree. `hurt` is how long ago power was last taken (0 when never), `down` and `safe` how long still.
 */
export interface FightView {
  hp: number;
  hurt: number;
  down: number;
  safe: number;
  /** What they hold (an item id; left out for bare hands), how long they still guard and how long until they may guard again. */
  item?: string;
  guard?: number;
  rest?: number;
  /** A helmet and a shield worn (1), and how long the running shoes still last (ms). */
  hat?: 1;
  shd?: 1;
  fast?: number;
}

export function fightView(s: FightState, now: number): FightView {
  const c = settleFight(s, now);
  return {
    hp: c.hp,
    // 0 means never, so a hit of this very instant counts as 1 ms old: else the receiver would think it long healed
    hurt: c.hurtAt ? Math.max(1, now - c.hurtAt) : 0,
    down: Math.max(0, c.downUntil - now),
    safe: Math.max(0, c.safeUntil - now),
  };
}

/** The same state on the receiver's clock. */
export const fightFromView = (v: FightView, now: number): FightState => ({
  hp: v.hp,
  hurtAt: v.hurt ? now - v.hurt : 0,
  downUntil: v.down ? now + v.down : 0,
  safeUntil: v.safe ? now + v.safe : 0,
});

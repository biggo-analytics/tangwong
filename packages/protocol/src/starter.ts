import * as v from 'valibot';
import type { MapVersion } from './map';
import { type Plan, planById, planRoom } from './prefab';

/**
 * The ready-made plans a new map v2 house can start with (ADR 0047), in the order the picker shows them. One list: the picker, the
 * server's check of the request and the tests all read it, so a plan joins the choice by being added here (and given its words in
 * the web app's `lib/starters.ts`).
 */
export const STARTERS = ['compact-c', 'farmhouse', 'office-wing', 'compact-a', 'compact-b'] as const;
export type Starter = (typeof STARTERS)[number];
/** What a house gets when its creator did not choose (an older client): the plan that was the only one before the picker. */
export const DEFAULT_STARTER: Starter = 'compact-c';
export const StarterSchema = v.picklist(STARTERS);

/** The plan a starter stands for (always there: a test keeps every starter a map v2 plan). */
export const starterPlan = (id: Starter, map: MapVersion = 'v3'): Plan => planById(id, map)!;

const SEAT = /chair|stool|sofa|loveseat|bench/;
/** How many places to sit the plan's rooms have: every chair, stool, sofa and bench of their furniture. */
export function planSeats(plan: Plan): number {
  let n = 0;
  for (const r of plan.rooms) for (const q of planRoom(r)!.pieces) if (SEAT.test(q.item)) n++;
  return n;
}

/** The land of the plan, in tiles (the box round every plot it adds). */
export function planSize(plan: Plan): { w: number; h: number } {
  const x0 = Math.min(...plan.land.map((r) => r.x));
  const y0 = Math.min(...plan.land.map((r) => r.y));
  const x1 = Math.max(...plan.land.map((r) => r.x + r.w));
  const y1 = Math.max(...plan.land.map((r) => r.y + r.h));
  return { w: x1 - x0, h: y1 - y0 };
}

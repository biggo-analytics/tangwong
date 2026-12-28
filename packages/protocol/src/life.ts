import * as v from 'valibot';
import type { ActivityContext } from './activity';
import { type Look, LookSchema } from './look';

export const CROPS = ['carrot', 'corn', 'tomato'] as const;
export const WEATHERS = ['clear', 'rain', 'storm', 'wind'] as const;
export const FESTIVALS = ['off', 'songkran', 'krathong', 'newyear'] as const;
export const OUTFIT_SLOTS = ['casual', 'work', 'meet', 'games', 'party'] as const;
export const GARDEN_SIZE = 6;
export const GROW_MS = 30_000;
export const DOG_WALK_MS = 10 * 60_000;
export const CARE_WAIT_MS = 10_000;
export const PARTY_WAIT_MS = 2_000;
export const MAX_PRODUCE = 99;
/** The arcade cabinet's round (ms) and the most points one round can plausibly give (the house cannot watch the round, so it caps). */
export const ARCADE_MS = 20_000;
export const ARCADE_MAX = 100;
export type Crop = (typeof CROPS)[number];
export type Weather = (typeof WEATHERS)[number];
export type Festival = (typeof FESTIVALS)[number];
export type OutfitSlot = (typeof OUTFIT_SLOTS)[number];
const plot = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(GARDEN_SIZE - 1));
const crop = v.picklist(CROPS);

/** Each house has a single pet and garden. Member ids come only from the connected session. */
export const LifeActionSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('follow'), on: v.boolean() }),
  v.strictObject({ kind: v.literal('care'), act: v.picklist(['feed', 'play']) }),
  v.strictObject({ kind: v.literal('plant'), plot, crop }),
  v.strictObject({ kind: v.literal('water'), plot }),
  v.strictObject({ kind: v.literal('harvest'), plot }),
  v.strictObject({ kind: v.literal('snack'), crop }),
  v.strictObject({ kind: v.literal('weather'), weather: v.picklist(WEATHERS) }),
  v.strictObject({ kind: v.literal('festival'), festival: v.picklist(FESTIVALS) }),
  v.strictObject({ kind: v.literal('celebrate'), festival: v.picklist(['songkran', 'krathong', 'newyear']) }),
  v.strictObject({
    kind: v.literal('arcade'),
    score: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(ARCADE_MAX)),
  }),
  v.strictObject({ kind: v.literal('outfit'), slot: v.picklist(OUTFIT_SLOTS), look: v.nullable(LookSchema) }),
]);
export type LifeAction = v.InferOutput<typeof LifeActionSchema>;
export type GardenPlot = { crop: Crop; drops: number; ready: number };
type Outfits = Partial<Record<OutfitSlot, Look>>;
export interface LifeState {
  dog: { walk: { uid: string; until: number } | null; feed: number; play: number };
  plots: (GardenPlot | null)[];
  produce: Record<Crop, number>;
  weather: Weather;
  festival: Festival;
  party: { count: number; at: number };
  closets: Record<string, Outfits>;
  /** The cabinet's best round of the house (missing in houses made before it existed). */
  arcade?: { score: number; uid: string; at: number } | null;
}
export interface LifeView extends Omit<LifeState, 'closets'> {
  outfits: Outfits;
}

export function initialLife(): LifeState {
  return {
    dog: { walk: null, feed: 0, play: 0 },
    plots: Array(GARDEN_SIZE).fill(null),
    produce: { carrot: 0, corn: 0, tomato: 0 },
    weather: 'clear',
    festival: 'off',
    party: { count: 0, at: 0 },
    closets: {},
    arcade: null,
  };
}

/** No alarms or per-second writes. The timestamp of the last care or watering determines the next state. */
export function petMeter(at: number, now: number): number {
  return at ? Math.max(0, Math.min(100, 100 - Math.floor((now - at) / 216_000))) : 0;
}

export function plotStep(p: GardenPlot, now: number): 'grow' | 'water' | 'harvest' {
  return p.ready > now ? 'grow' : p.drops < 2 ? 'water' : 'harvest';
}

export function applyLife(state: LifeState, a: LifeAction, ctx: ActivityContext): LifeState | string {
  const { uid, now, staff, owner } = ctx;
  const { dog, produce } = state;
  switch (a.kind) {
    case 'follow': {
      const walk = dog.walk;
      if (walk && walk.until > now && walk.uid !== uid && ctx.online.includes(walk.uid) && (a.on || (!staff && !owner)))
        return 'น้องด่างกำลังเดินเล่นกับเพื่อน รออีกนิดนะ';
      return { ...state, dog: { ...dog, walk: a.on ? { uid, until: now + DOG_WALK_MS } : null } };
    }
    case 'care':
      if (dog[a.act] && now - dog[a.act] < CARE_WAIT_MS) return 'น้องด่างกำลังสนุกอยู่ รอสักครู่นะ';
      return { ...state, dog: { ...dog, [a.act]: now } };
    case 'plant':
    case 'water':
    case 'harvest': {
      const plots = state.plots.slice();
      const p = plots[a.plot];
      if (a.kind === 'plant') {
        if (p) return 'แปลงนี้มีต้นไม้อยู่แล้ว';
        plots[a.plot] = { crop: a.crop, drops: 0, ready: now };
      } else {
        if (!p) return 'ปลูกผักก่อนนะ';
        if (plotStep(p, now) !== a.kind) return 'ยังเก็บไม่ได้ ดูเวลาเก็บในสวน';
        if (a.kind === 'water') plots[a.plot] = { ...p, drops: p.drops + 1, ready: now + GROW_MS };
        else {
          if (produce[p.crop] >= MAX_PRODUCE) return 'ตู้เย็นเต็มแล้ว แวะไปหยิบผักกินก่อนนะ';
          plots[a.plot] = null;
          return { ...state, plots, produce: { ...produce, [p.crop]: produce[p.crop] + 1 } };
        }
      }
      return { ...state, plots };
    }
    case 'snack':
      if (!produce[a.crop]) return 'ผักหมดแล้ว ไปเก็บที่สวนกัน';
      return { ...state, produce: { ...produce, [a.crop]: produce[a.crop] - 1 } };
    case 'weather':
      if (!staff && !owner) return 'ต้องมีสิทธิ์แต่งบ้านจึงจะเปลี่ยนอากาศได้';
      return { ...state, weather: a.weather };
    case 'festival':
      if (!staff && !owner) return 'ต้องมีสิทธิ์แต่งบ้านจึงจะเลือกเทศกาลได้';
      return a.festival === state.festival ? state : { ...state, festival: a.festival, party: { count: 0, at: 0 } };
    case 'celebrate':
      if (state.festival !== a.festival) return 'บ้านเปลี่ยนเทศกาลแล้ว';
      if (state.party.at && now - state.party.at < PARTY_WAIT_MS) return 'รอให้เพื่อนเล่นจบก่อนนะ';
      return { ...state, party: { count: state.party.count + 1, at: now } };
    case 'arcade': {
      // only a better round counts
      const best = state.arcade;
      if (a.score <= (best?.score ?? 0)) return state;
      return { ...state, arcade: { score: a.score, uid, at: now } };
    }
    case 'outfit': {
      const closets = { ...state.closets };
      const mine = { ...closets[uid] };
      if (a.look) mine[a.slot] = a.look;
      else delete mine[a.slot];
      if (Object.keys(mine).length) closets[uid] = mine;
      else delete closets[uid];
      // Leave space for the shared state even in a very large house. Deletion is always possible.
      if (a.look && new TextEncoder().encode(JSON.stringify(closets)).length > 480 * 1024)
        return 'ที่เก็บชุดของบ้านเต็มแล้ว ลบชุดที่ไม่ใช้ก่อน';
      return { ...state, closets };
    }
  }
}

export function viewLife({ closets, ...shared }: LifeState, uid: string, now: number): LifeView {
  const { dog } = shared;
  if (dog.walk && dog.walk.until <= now) shared.dog = { ...dog, walk: null };
  return { ...shared, outfits: closets[uid] ?? {} };
}

export function eraseLife(state: LifeState, uid: string): LifeState {
  const { [uid]: _removed, ...closets } = state.closets;
  const dog = state.dog.walk?.uid === uid ? { ...state.dog, walk: null } : state.dog;
  return { ...state, dog, closets, arcade: state.arcade?.uid === uid ? null : (state.arcade ?? null) };
}

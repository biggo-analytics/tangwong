/**
 * Fight mode, part 2: the things people hit with. Every rule here is pure, so the house (which judges) and the client
 * (which only previews and draws) run the same ones. A client never says what it hit, how hard, or what it holds: it
 * says "I hit", "switch to slot n", "buy this", and the house answers with the new bag.
 *
 * Chips have no money value. Every weapon has a number of uses and is gone when they run out; there is no separate
 * switch for knives or guns.
 */
import { FIGHT_HAND, facingVector, inFistReach } from './fight';

export type FightItemId =
  | 'hand'
  | 'pillow'
  | 'mallet'
  | 'bat'
  | 'knife'
  | 'pan'
  | 'fish'
  | 'popper'
  | 'balloon'
  | 'flour'
  | 'wgun'
  | 'gun'
  | 'helmet'
  | 'shield'
  | 'potion'
  | 'speed';

/** hand: bare fists; near: hits what is in front; far: flies along the way it faces; worn: put on by itself; use: used up. */
export type FightItemKind = 'hand' | 'near' | 'far' | 'worn' | 'use';
/** Where it is listed in the shop: `only` is sold only at a shop placed in the house. */
export type FightShopCat = 'only' | 'near' | 'far' | 'safe' | 'use';

export interface FightItem {
  id: FightItemId;
  th: string;
  kind: FightItemKind;
  cat?: FightShopCat;
  /** Price in chips at the button's shop (the house's own shop is 20% cheaper). 0 for bare hands. */
  price: number;
  dmg: number;
  /** Reach in map px, and half the width of the swing (radians) for a near item or of the line (px) for a far one. */
  range: number;
  arc: number;
  /** Time between two uses in ms. */
  gapMs: number;
  /** How many uses it has (0: unlimited, for bare hands). */
  uses: number;
  /** Hits every person inside the swing instead of only the nearest. */
  many?: true;
  /** Far items that burst: everybody this close (px) to the first person hit is hit as well. */
  area?: number;
  /** Shots before a reload of FIGHT_RELOAD_MS. */
  mag?: number;
  /** Power given back (potion). */
  heal?: number;
  /** How long (ms) it makes the person run faster (running shoes). */
  boost?: number;
}

const A = Math.PI / 180;
export const FIGHT_RELOAD_MS = 3000;
/** Half the width of a far item's line, in px. */
export const FIGHT_LINE_HALF = 14;
/** The house's own shop sells this much cheaper (percent), and has the `only` items. */
export const FIGHT_STALL_OFF_PCT = 20;
/** A person must stand this close (map px) to a shop piece to buy at it. */
export const FIGHT_STALL_REACH = 56;
/** The decor pieces that are the house's shop. */
export const FIGHT_SHOP_DECOR: readonly string[] = [
  'shop-table-cream',
  'shop-table-glass',
  'shop-table-light',
  'shop-table-gold',
  'shop-table-white',
];

const near = (
  id: FightItemId,
  th: string,
  price: number,
  dmg: number,
  range: number,
  arc: number,
  gapMs: number,
  uses: number,
  more: Partial<FightItem> = {},
): FightItem => ({ id, th, kind: 'near', cat: 'near', price, dmg, range, arc: arc * A, gapMs, uses, ...more });
const far = (
  id: FightItemId,
  th: string,
  price: number,
  dmg: number,
  range: number,
  gapMs: number,
  uses: number,
  more: Partial<FightItem> = {},
): FightItem => ({ id, th, kind: 'far', cat: 'far', price, dmg, range, arc: 0, gapMs, uses, ...more });

export const FIGHT_ITEMS: Record<FightItemId, FightItem> = {
  hand: {
    id: 'hand',
    th: 'มือเปล่า',
    kind: 'hand',
    price: 0,
    dmg: FIGHT_HAND.dmg,
    range: FIGHT_HAND.range,
    arc: FIGHT_HAND.halfArc,
    gapMs: FIGHT_HAND.gapMs,
    uses: 0,
  },
  pillow: near('pillow', 'หมอน', 100, 8, 24, 70, 250, 30, { many: true }),
  mallet: near('mallet', 'ค้อนยาง', 120, 8, 24, 50, 450, 30),
  bat: near('bat', 'ไม้เบสบอล', 300, 15, 26, 60, 400, 25),
  knife: near('knife', 'มีด', 450, 20, 22, 30, 400, 20),
  pan: near('pan', 'กระทะ', 450, 18, 24, 45, 400, 25, { cat: 'only' }),
  fish: near('fish', 'ปลายักษ์', 500, 12, 26, 70, 475, 20, { cat: 'only', many: true }),
  popper: far('popper', 'ปืนพลุกระดาษ', 120, 10, 170, 1100, 4, { cat: 'only', area: 72 }),
  balloon: far('balloon', 'ลูกโป่งน้ำ', 50, 6, 180, 900, 3),
  flour: far('flour', 'ระเบิดแป้ง', 80, 12, 140, 1200, 2, { area: 62 }),
  wgun: far('wgun', 'ปืนฉีดน้ำ', 60, 6, 140, 550, 12),
  gun: far('gun', 'ปืน', 600, 10, 290, 800, 30, { mag: 6 }),
  helmet: {
    id: 'helmet',
    th: 'หมวกกันน็อก',
    kind: 'worn',
    cat: 'safe',
    price: 200,
    dmg: 0,
    range: 0,
    arc: 0,
    gapMs: 0,
    uses: 40,
  },
  shield: {
    id: 'shield',
    th: 'โล่',
    kind: 'worn',
    cat: 'safe',
    price: 350,
    dmg: 0,
    range: 0,
    arc: 0,
    gapMs: 0,
    uses: 30,
  },
  potion: {
    id: 'potion',
    th: 'ยาเพิ่มพลัง',
    kind: 'use',
    cat: 'use',
    price: 80,
    dmg: 0,
    range: 0,
    arc: 0,
    gapMs: 800,
    uses: 1,
    heal: 30,
  },
  speed: {
    id: 'speed',
    th: 'รองเท้าวิ่งเร็ว',
    kind: 'use',
    cat: 'use',
    price: 100,
    dmg: 0,
    range: 0,
    arc: 0,
    gapMs: 800,
    uses: 1,
    boost: 10_000,
  },
};

/** Running shoes: how long they last and how much faster the person runs. */
export const FIGHT_BOOST_MS = 10_000;
export const FIGHT_BOOST_X = 1.5;

export const FIGHT_ITEM_IDS = Object.keys(FIGHT_ITEMS) as FightItemId[];
export const isFightItem = (id: unknown): id is FightItemId => typeof id === 'string' && Object.hasOwn(FIGHT_ITEMS, id);
/** Helmet and shield: they are worn at once and do not take a slot. */
export const isWorn = (id: FightItemId): boolean => FIGHT_ITEMS[id].kind === 'worn';

/** Where an item is bought: `stall` is a shop placed in the house, `quick` the button next to the slots. */
export type FightShopAt = 'stall' | 'quick';

/** The price at a shop, or null when it is not sold there (bare hands, and the `only` items away from a shop piece). */
export function fightPrice(id: FightItemId, at: FightShopAt): number | null {
  const it = FIGHT_ITEMS[id];
  if (!it.cat || !it.price) return null;
  if (it.cat === 'only') return at === 'stall' ? it.price : null;
  return at === 'stall' ? Math.round((it.price * (100 - FIGHT_STALL_OFF_PCT)) / 100) : it.price;
}

// ---------- the bag ----------

/** Slot 0 is always bare hands; slots 1 and 2 hold what was bought. `left` is the uses left of every item still owned. */
export interface FightBag {
  sel: 0 | 1 | 2;
  slots: [FightItemId | null, FightItemId | null];
  left: Partial<Record<FightItemId, number>>;
}

export const freshBag = (): FightBag => ({ sel: 0, slots: [null, null], left: {} });

/** A bag with every thing the table does not know (a thing taken out of the shop since it was saved) left out. */
export function cleanBag(bag: FightBag): FightBag {
  const known = (id: unknown): id is FightItemId => isFightItem(id) && id !== 'hand';
  const left: FightBag['left'] = {};
  for (const [k, v] of Object.entries(bag.left ?? {})) if (known(k) && typeof v === 'number') left[k] = v;
  const slots = (bag.slots ?? []).slice(0, 2).map((id) => (known(id) && (left[id] ?? 0) > 0 ? id : null));
  const pair: FightBag['slots'] = [slots[0] ?? null, slots[1] ?? null];
  const sel = bag.sel === 1 || bag.sel === 2 ? (pair[bag.sel - 1] ? bag.sel : 0) : 0;
  return { sel, slots: pair, left };
}

/** What is in the hand: the selected slot, or bare hands when it is empty. */
export function heldItem(bag: FightBag): FightItemId {
  return bag.sel === 0 ? 'hand' : (bag.slots[bag.sel - 1] ?? 'hand');
}

export function selectSlot(bag: FightBag, i: number): FightBag {
  if (i !== 0 && i !== 1 && i !== 2) return bag;
  return { ...bag, sel: i };
}

/** Puts an owned item in a free slot, or in place of what is held (the held item keeps its uses). */
function seat(bag: FightBag, id: FightItemId): FightBag {
  if (bag.slots.includes(id)) return { ...bag, sel: (bag.slots.indexOf(id) + 1) as 1 | 2 };
  const free = bag.slots.indexOf(null);
  const slot = free >= 0 ? free : bag.sel === 2 ? 1 : 0;
  const slots: FightBag['slots'] = [...bag.slots];
  slots[slot] = id;
  return { ...bag, slots, sel: (slot + 1) as 1 | 2 };
}

/** The bag after buying `id`: full uses, in a slot (worn items just put on). Money is the caller's business. */
export function bagBuy(bag: FightBag, id: FightItemId): FightBag {
  const it = FIGHT_ITEMS[id];
  if (!it.cat) return bag;
  const next: FightBag = { ...bag, left: { ...bag.left, [id]: it.uses } };
  return isWorn(id) ? next : seat(next, id);
}

/** Takes an item the bag still owns (put away when another took its slot) back in a slot, at no cost. */
export function bagEquip(bag: FightBag, id: FightItemId): FightBag {
  if (!(bag.left[id]! > 0) || isWorn(id)) return bag;
  return seat(bag, id);
}

/** One use of `id`: one fewer; at none it is gone from the slot and from the bag, and the hand is bare again. */
export function bagUse(bag: FightBag, id: FightItemId): FightBag {
  const have = bag.left[id];
  if (have === undefined) return bag;
  const n = have - 1;
  const left = { ...bag.left };
  if (n > 0) {
    left[id] = n;
    return { ...bag, left };
  }
  delete left[id];
  const slots = bag.slots.map((s) => (s === id ? null : s)) as FightBag['slots'];
  const sel = bag.slots[bag.sel - 1] === id ? 0 : bag.sel;
  return { sel, slots, left };
}

/** Can the item be used up by pressing hit (it takes a slot, is not worn)? */
export const fightUsable = (id: FightItemId): boolean => !isWorn(id);

// ---------- who a hit reaches ----------

export interface Body {
  x: number;
  y: number;
}

/**
 * The people reached by one use of `item` from `from` facing `facing`, nearest first. Near items: the nearest in the
 * swing (everybody in it for `many`). Far items: the nearest on the line ahead, and for bursting ones everybody near that
 * one. Nobody in front means the use is lost (a miss).
 */
export function fightReach<T extends Body>(item: FightItem, from: Body, facing: number, candidates: readonly T[]): T[] {
  if (item.kind === 'near' || item.kind === 'hand') {
    const inside = candidates
      .filter((c) => inFistReach(from, facing, c, { range: item.range, halfArc: item.arc }))
      .sort((a, b) => dist(from, a) - dist(from, b));
    return item.many ? inside : inside.slice(0, 1);
  }
  if (item.kind !== 'far') return [];
  const v = facingVector(facing);
  const onLine = candidates
    .filter((c) => {
      const dx = c.x - from.x;
      const dy = c.y - from.y;
      const along = dx * v.x + dy * v.y;
      const across = Math.abs(dx * v.y - dy * v.x);
      return along > 0 && along <= item.range && across <= FIGHT_LINE_HALF;
    })
    .sort((a, b) => dist(from, a) - dist(from, b));
  const first = onLine[0];
  if (!first) return [];
  if (!item.area) return [first];
  const cloud = candidates.filter((c) => dist(first, c) <= item.area!);
  return [first, ...cloud.filter((c) => c !== first)];
}
const dist = (a: Body, b: Body) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- armour and guarding ----------

/** Percent of the power lost that a helmet saves (every side) and a shield saves (from the front). */
export const FIGHT_HELMET_SAVE = 20;
export const FIGHT_SHIELD_SAVE = 50;
/** A guard cuts the power lost to this percent. */
export const FIGHT_GUARD_PCT = 20;
/** A guard lasts this long at most, then there is a rest before the next. */
export const FIGHT_GUARD_MS = 3000;
export const FIGHT_GUARD_REST_MS = 2000;

/** Is the hit coming from in front of the person who faces `facing`? */
export function fromFront(victim: Body, facing: number, attacker: Body): boolean {
  const v = facingVector(facing);
  return (attacker.x - victim.x) * v.x + (attacker.y - victim.y) * v.y >= 0;
}

/** The power a hit of `dmg` really takes, with what the victim wears and whether they guard. At least 1. */
export function hitDamage(
  dmg: number,
  o: { helmet: boolean; shield: boolean; front: boolean; guard: boolean },
): number {
  let pct = 100;
  if (o.helmet) pct -= FIGHT_HELMET_SAVE;
  if (o.shield && o.front) pct -= FIGHT_SHIELD_SAVE;
  let d = (dmg * pct) / 100;
  if (o.guard) d = (d * FIGHT_GUARD_PCT) / 100;
  return Math.max(1, Math.round(d));
}

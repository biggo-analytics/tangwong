import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  bagBuy,
  bagEquip,
  bagUse,
  cleanBag,
  FIGHT_ITEM_IDS,
  FIGHT_ITEMS,
  fightPrice,
  fightReach,
  freshBag,
  fromFront,
  heldItem,
  hitDamage,
  isFightItem,
  SpaceClientSchema,
  selectSlot,
} from '../src/index';

describe('prices', () => {
  it('the house shop is 20% cheaper and has the special items; the button has neither', () => {
    expect(fightPrice('bat', 'quick')).toBe(300);
    expect(fightPrice('bat', 'stall')).toBe(240);
    expect(fightPrice('pan', 'quick')).toBeNull();
    expect(fightPrice('pan', 'stall')).toBe(450);
    expect(fightPrice('fish', 'stall')).toBe(500);
    expect(fightPrice('popper', 'stall')).toBe(120);
    expect(fightPrice('hand', 'quick')).toBeNull();
  });
  it('every item sold has uses and a price above zero', () => {
    for (const id of FIGHT_ITEM_IDS) {
      const it = FIGHT_ITEMS[id];
      if (id === 'hand') expect(it.uses).toBe(0);
      else {
        expect(it.price).toBeGreaterThan(0);
        expect(it.uses).toBeGreaterThan(0);
      }
    }
  });
});

describe('the bag', () => {
  it('starts with bare hands and fills the slots in turn; a third buy takes the place of what is held', () => {
    let b = freshBag();
    expect(heldItem(b)).toBe('hand');
    b = bagBuy(b, 'bat');
    expect(b.slots).toEqual(['bat', null]);
    expect(heldItem(b)).toBe('bat');
    b = bagBuy(b, 'knife');
    expect(b.slots).toEqual(['bat', 'knife']);
    expect(b.sel).toBe(2);
    b = bagBuy(b, 'pillow');
    // the knife was held: the pillow takes its slot and the knife keeps its uses
    expect(b.slots).toEqual(['bat', 'pillow']);
    expect(b.left.knife).toBe(20);
    b = bagEquip(b, 'knife');
    expect(b.slots).toContain('knife');
    expect(b.left.knife).toBe(20);
  });
  it('a use takes one off, and the last one makes the item vanish and the hand bare', () => {
    let b = bagBuy(freshBag(), 'balloon');
    expect(b.left.balloon).toBe(3);
    b = bagUse(b, 'balloon');
    b = bagUse(b, 'balloon');
    expect(b.left.balloon).toBe(1);
    b = bagUse(b, 'balloon');
    expect(b.left.balloon).toBeUndefined();
    expect(b.slots).toEqual([null, null]);
    expect(heldItem(b)).toBe('hand');
  });
  it('helmet and shield are worn without a slot, and equip puts back only what is still owned', () => {
    let b = bagBuy(freshBag(), 'helmet');
    expect(b.slots).toEqual([null, null]);
    expect(b.left.helmet).toBe(40);
    expect(bagEquip(freshBag(), 'bat')).toEqual(freshBag());
    b = selectSlot(b, 2);
    expect(heldItem(b)).toBe('hand');
    expect(selectSlot(b, 7)).toBe(b);
  });
});

const at = (x: number, y: number) => ({ x, y });
describe('who a use reaches', () => {
  const me = at(100, 100);
  it('a pillow hits everyone in front, a knife only the nearest, nobody behind', () => {
    const crowd = [at(114, 100), at(118, 104), at(60, 100)];
    expect(fightReach(FIGHT_ITEMS.pillow, me, 0, crowd).length).toBe(2);
    expect(fightReach(FIGHT_ITEMS.knife, me, 0, [at(116, 100), at(121, 100)])).toEqual([at(116, 100)]);
    expect(fightReach(FIGHT_ITEMS.pillow, me, 0, [at(84, 100)])).toEqual([]);
  });
  it('close things only reach people next to you: a tile and a half away is a miss for every one of them', () => {
    for (const id of ['pillow', 'mallet', 'bat', 'knife', 'pan', 'fish'] as const) {
      expect(fightReach(FIGHT_ITEMS[id], me, 0, [at(116, 100)]), id).toHaveLength(1);
      expect(fightReach(FIGHT_ITEMS[id], me, 0, [at(130, 100)]), id).toHaveLength(0);
      expect(fightReach(FIGHT_ITEMS[id], me, 2, [at(116, 100)]), id).toHaveLength(0);
    }
  });
  it('a gun flies straight along the way it faces: in line is hit, off the line is not, too far is not', () => {
    expect(fightReach(FIGHT_ITEMS.gun, me, 0, [at(350, 100)])).toHaveLength(1);
    expect(fightReach(FIGHT_ITEMS.gun, me, 0, [at(350, 140)])).toHaveLength(0);
    expect(fightReach(FIGHT_ITEMS.gun, me, 0, [at(420, 100)])).toHaveLength(0);
    expect(fightReach(FIGHT_ITEMS.gun, me, 2, [at(100, 300)])).toHaveLength(1);
  });
  it('a bursting item also hits the ones around the first', () => {
    const r = fightReach(FIGHT_ITEMS.flour, me, 0, [at(180, 100), at(200, 130), at(90, 400)]);
    expect(r).toHaveLength(2);
  });
});

describe('armour and guarding', () => {
  it('a helmet saves a fifth, a shield half from the front only, a guard leaves a fifth', () => {
    const none = { helmet: false, shield: false, front: true, guard: false };
    expect(hitDamage(20, none)).toBe(20);
    expect(hitDamage(20, { ...none, helmet: true })).toBe(16);
    expect(hitDamage(20, { ...none, shield: true })).toBe(10);
    expect(hitDamage(20, { ...none, shield: true, front: false })).toBe(20);
    expect(hitDamage(20, { ...none, guard: true })).toBe(4);
    expect(hitDamage(5, { ...none, guard: true })).toBe(1);
  });
  it('knows whether a hit comes from the front', () => {
    expect(fromFront(at(0, 0), 0, at(10, 0))).toBe(true);
    expect(fromFront(at(0, 0), 0, at(-10, 0))).toBe(false);
  });
});

describe('the new messages', () => {
  const ok = (m: object) => v.safeParse(SpaceClientSchema, { v: 1, ...m }).success;
  it('accepts slot, buy, equip and block, and nothing else in them', () => {
    expect(ok({ t: 'fight.slot', i: 2 })).toBe(true);
    expect(ok({ t: 'fight.slot', i: 3 })).toBe(false);
    expect(ok({ t: 'fight.buy', item: 'bat', at: 'stall', key: 'abcdefgh' })).toBe(true);
    expect(ok({ t: 'fight.buy', item: 'bat', at: 'stall', key: 'abcdefgh', dmg: 999 })).toBe(false);
    expect(ok({ t: 'fight.buy', item: 'rocket', at: 'quick', key: 'abcdefgh' })).toBe(false);
    expect(ok({ t: 'fight.equip', item: 'knife' })).toBe(true);
    expect(ok({ t: 'fight.block', on: true })).toBe(true);
    expect(ok({ t: 'fight.hit' })).toBe(true);
    expect(ok({ t: 'fight.hit', target: 5 })).toBe(false);
  });

  it('cleanBag drops what the table no longer knows', () => {
    const bag = cleanBag({
      sel: 1,
      slots: ['boom' as never, 'bat'],
      left: { boom: 5, bat: 3, constructor: 9 } as never,
    });
    expect(bag).toEqual({ sel: 0, slots: [null, 'bat'], left: { bat: 3 } });
    expect(isFightItem('constructor')).toBe(false);
  });
});

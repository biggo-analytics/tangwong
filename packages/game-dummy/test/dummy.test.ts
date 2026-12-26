import { parseCode, seededRng, verifyDeal } from '@tangwong/game-sdk';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyDummy,
  cardPoints,
  cards,
  cover,
  createDummy,
  type DummyAction,
  type DummyRules,
  type DummyState,
  dummyBotStep,
  findKnock,
  meldKind,
  parseDummyRules,
  pickOptions,
  restoreDummy,
  viewDummy,
} from '../src/index';

const ctx = (seed = 1, now = 1_000) => ({ rng: seededRng(seed), now });
const ok = (r: ReturnType<typeof applyDummy>): DummyState => {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.state;
};
const kind = (list: string) => meldKind(cards(list.split(' ')));

function table(n: number, bots = false): DummyState {
  let s = createDummy();
  for (let i = 0; i < n; i++)
    s = ok(applyDummy(s, { t: 'sit', seat: i, id: `p${i}`, name: `P${i}`, bot: bots ? 'hard' : null }, ctx()));
  return s;
}

/** A hand in progress with chosen cards: p0 to play, step 'take' unless given. */
function rig(o: {
  hands: string[][];
  pile: { c: string; by: number; open?: boolean; mi?: boolean }[];
  stock?: string[];
  melds?: { owner: number; cards: string[] }[];
  born?: boolean[];
  step?: DummyState['step'];
}): DummyState {
  const s = table(o.hands.length);
  return {
    ...s,
    phase: 'play',
    hand: 1,
    seats: s.seats.map((x, i) =>
      x ? { ...x, hand: o.hands[i] ?? [], born: o.born?.[i] ?? false, bornTurn: o.born?.[i] ? 0 : -1 } : x,
    ),
    pile: o.pile.map((p) => ({ open: true, mi: false, ...p })),
    stock: o.stock ?? ['2D', '3D', '4D', '5D', '6D'],
    melds: (o.melds ?? []).map((m) => ({ ...m, by: m.cards.map(() => m.owner) })),
    head: o.pile[0]?.c ?? '',
    turn: 0,
    step: o.step ?? 'take',
    turnNo: 5,
    deadline: 999_999,
  };
}
const score = (s: DummyState, seat: number) => s.result!.rows.find((r) => r.seat === seat)!.score;

describe('dummy melds and points', () => {
  it('validates sets and runs with the Ace high only', () => {
    expect(kind('7S 7H 7D')).toBe('set');
    expect(kind('7S 7H 7D 7C')).toBe('set');
    expect(kind('7S 7S 7D')).toBeNull();
    expect(kind('5H 6H 7H')).toBe('run');
    expect(kind('QH KH AH')).toBe('run');
    expect(kind('KH AH 2H')).toBeNull();
    expect(kind('AH 2H 3H')).toBeNull();
    expect(kind('5H 6H 8H')).toBeNull();
    expect(kind('5H 6D 7H')).toBeNull();
  });

  it('scores cards: 2–9 = 5, 10–K = 10, A = 15, สเปโต = 50', () => {
    expect(['5D', '10D', 'KS', 'AH', '2C', 'QS', '2S', 'QH'].map((c) => cardPoints(parseCode(c)))).toEqual([
      5, 10, 10, 15, 50, 50, 5, 10,
    ]);
  });

  it('covers a hand with melds and lay-offs, bridging runs downward', () => {
    const plan = cover(cards(['3H', '4H', '9C', '9D', '9S']), [cards(['5H', '6H', '7H'])]);
    expect(plan).not.toBeNull();
    expect(plan!.layoffs[0]!.meld).toBe(0);
    expect(plan!.melds).toHaveLength(1);
    expect(cover(cards(['3H', '9C']), [cards(['5H', '6H', '7H'])])).toBeNull();
  });
});

describe('dummy deal', () => {
  for (const [n, size, stock] of [
    [2, 11, 29],
    [3, 9, 24],
    [4, 7, 23],
  ] as const)
    it(`${n} players get ${size} cards each, a head card and ${stock} in stock`, () => {
      const s = ok(applyDummy(table(n), { t: 'start', id: 'p0' }, ctx(n)));
      for (const x of s.seats.filter(Boolean)) expect(x!.hand).toHaveLength(size);
      expect(s.stock).toHaveLength(stock);
      expect(s.pile).toEqual([{ c: s.head, by: -1, open: false, mi: false }]);
      expect(s.turn).toBe(0);
      expect(s.step).toBe('take');
      const all = [...s.seats.flatMap((x) => x?.hand ?? []), ...s.stock, s.head];
      expect(new Set(all).size).toBe(52);
      expect(verifyDeal({ commit: s.commit, preDeck: s.preDeck, salt: s.salt, cut: 0, dealt: s.preDeck })).toEqual({
        hashOk: true,
        cutOk: true,
      });
    });

  it('shows each player only their own hand and hides the deck', () => {
    const s = ok(applyDummy(table(3), { t: 'start', id: 'p0' }, ctx(9)));
    const v = viewDummy(s, 'p1');
    expect(v.myHand).toEqual(s.seats[1]!.hand);
    expect(v.seats[0]!.cards).toBe(9);
    const text = JSON.stringify(v);
    for (const c of s.seats[0]!.hand) expect(v.myHand.includes(c) || !text.includes(`"${c}"`)).toBe(true);
    expect(text).not.toContain(s.salt);
    expect(text).not.toContain(s.preDeck);
    expect(v.reveal).toBeNull();
  });
});

describe('dummy turns', () => {
  it('needs to be born before melding, and a pickup makes you born', () => {
    let s = rig({
      hands: [['7S', '7H', '7D', '9C', 'KD'], ['2D']],
      pile: [
        { c: 'JC', by: -1 },
        { c: '8C', by: 1 },
      ],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    expect(applyDummy(s, { t: 'meld', id: 'p0', cards: ['7S', '7H', '7D'] }, ctx())).toMatchObject({
      ok: false,
      code: 'not_born',
    });
    s = rig({
      hands: [['7C', '9C', 'KD', '3S'], ['2D']],
      pile: [
        { c: 'JC', by: -1 },
        { c: '8C', by: 1 },
      ],
    });
    expect(pickOptions(s, 0, 1)).toEqual([['7C', '9C']]);
    expect(applyDummy(s, { t: 'pick', id: 'p0', at: 1, with: ['KD', '3S'] }, ctx())).toMatchObject({ ok: false });
    s = ok(applyDummy(s, { t: 'pick', id: 'p0', at: 1, with: ['7C', '9C'] }, ctx()));
    expect(s.seats[0]!.born).toBe(true);
    expect(s.melds[0]).toEqual({ owner: 0, cards: ['7C', '8C', '9C'], by: [0, 0, 0] });
    expect(s.step).toBe('play');
  });

  it('picking a deeper card takes every card above it into the hand', () => {
    const s0 = rig({
      hands: [['JH', 'JD', '4S'], ['2D']],
      pile: [
        { c: 'JC', by: -1 },
        { c: '5S', by: 1 },
        { c: '9D', by: 1 },
      ],
    });
    const s = ok(applyDummy(s0, { t: 'pick', id: 'p0', at: 0, with: ['JD', 'JH'] }, ctx()));
    expect(s.pile).toHaveLength(0);
    expect(s.seats[0]!.hand.sort()).toEqual(['4S', '5S', '9D']);
    expect(s.seats[0]!.gotHead).toBe(true);
  });

  it('turn order and the take/play/discard cycle', () => {
    let s = rig({
      hands: [
        ['2S', '5H', '9C'],
        ['3D', '8S', 'KC'],
      ],
      pile: [{ c: 'JC', by: -1 }],
    });
    expect(applyDummy(s, { t: 'discard', id: 'p0', card: '2S' }, ctx())).toMatchObject({ code: 'take_first' });
    expect(applyDummy(s, { t: 'draw', id: 'p1' }, ctx())).toMatchObject({ code: 'not_your_turn' });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    expect(applyDummy(s, { t: 'draw', id: 'p0' }, ctx())).toMatchObject({ code: 'already_took' });
    s = ok(applyDummy(s, { t: 'discard', id: 'p0', card: '2S' }, ctx()));
    expect(s.turn).toBe(1);
    expect(s.pile.at(-1)).toMatchObject({ c: '2S', by: 0, open: true });
  });
});

describe('dummy knocks and scoring', () => {
  it('normal knock: melded points + 50, others lose what is left in hand', () => {
    // p0 is born already with a meld on the table; draws 5D and knocks with 5S 5H 5D, last card 9C.
    let s = rig({
      hands: [
        ['5S', '5H', '9C'],
        ['KD', 'AC', '3H'],
      ],
      pile: [{ c: 'JC', by: -1 }],
      stock: ['5D', '2H'],
      melds: [{ owner: 0, cards: ['10H', 'JH', 'QH'] }],
      born: [true, true],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    const plan = findKnock(s, 0)!;
    expect(plan.last).toBe('9C');
    s = ok(applyDummy(s, { t: 'knock', id: 'p0', ...plan }, ctx()));
    expect(s.phase).toBe('handover');
    expect(s.result).toMatchObject({ how: 'knock', knocker: 0, label: 'น็อค', mult: 1 });
    expect(score(s, 0)).toBe(30 + 15 + 50);
    expect(score(s, 1)).toBe(-(10 + 15 + 5));
    expect(s.reveal?.preDeck).toBe(s.preDeck);
  });

  it('dark knock doubles and never-born players lose double (ตกตึก)', () => {
    let s = rig({
      hands: [
        ['5S', '5H', '9C', '9D', 'KD'],
        ['KS', 'AC', '3H'],
      ],
      pile: [{ c: 'JC', by: -1 }],
      stock: ['5D', '9S'],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    expect(findKnock(s, 0)).toBeNull();
    s = rig({
      hands: [
        ['5S', '5H', '9C', '9D', 'KD'],
        ['KS', 'AC', '3H'],
      ],
      pile: [
        { c: 'JC', by: -1 },
        { c: '9H', by: 1 },
      ],
      stock: ['5D'],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'discard', id: 'p0', card: 'KD' }, ctx()));
    s = ok(applyDummy(s, { t: 'end', id: 'p1' }, ctx()));
    expect(s.result?.how).toBe('stock');

    // dark knock via pickup of the top card: 9H with 9C 9D, then 5S 5H 5D from hand, last KD
    s = rig({
      hands: [
        ['5S', '5H', '5D', '9C', '9D', 'KD'],
        ['KS', 'AC', '3H'],
      ],
      pile: [
        { c: 'JC', by: -1 },
        { c: '9H', by: 1 },
      ],
    });
    const plan = findKnock(s, 0)!;
    expect(plan.pick).toEqual({ at: 1, with: ['9D', '9C'] });
    s = ok(applyDummy(s, { t: 'knock', id: 'p0', ...plan }, ctx()));
    expect(s.result).toMatchObject({ label: 'น็อคมืด', mult: 2 });
    // (15 + 15 + 50) × 2; p1 discarded the 9H that was picked alone for the knock: ทิ้งโง่ −50
    expect(score(s, 0)).toBe(160);
    expect(score(s, 1)).toBe(-(10 + 15 + 5) * 2 - 50);
  });

  it('suit knock doubles when every card you placed is one suit', () => {
    let s = rig({
      hands: [['5H', '6H', '7H', '9C'], ['KS']],
      pile: [{ c: 'JC', by: -1 }],
      stock: ['8H'],
      melds: [{ owner: 0, cards: ['10H', 'JH', 'QH'] }],
      born: [true, false],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'knock', id: 'p0', ...findKnock(s, 0)! }, ctx()));
    expect(s.result?.label).toBe('น็อคสี');
    expect(score(s, 0)).toBe((30 + 20 + 50) * 2);
  });

  it('a สเปโต face down adds 50 for the knocker', () => {
    let s = rig({
      hands: [['5S', '5H', '2C'], ['KS']],
      pile: [{ c: 'JC', by: -1 }],
      stock: ['5D'],
      melds: [{ owner: 0, cards: ['10H', 'JH', 'QH'] }],
      born: [true, true],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    const plan = findKnock(s, 0)!;
    expect(plan.last).toBe('2C');
    s = ok(applyDummy(s, { t: 'knock', id: 'p0', ...plan }, ctx()));
    expect(score(s, 0)).toBe(30 + 15 + 50 + 50);
  });

  it('the head card adds 50 to whoever melds it', () => {
    let s = rig({ hands: [['QH', 'QD', '2C', '4S'], ['KS']], pile: [{ c: 'QC', by: -1 }], stock: ['4D'] });
    s = ok(applyDummy(s, { t: 'pick', id: 'p0', at: 0, with: ['QD', 'QH'] }, ctx()));
    expect(s.seats[0]!.gotHead).toBe(true);
    s = ok(applyDummy(s, { t: 'discard', id: 'p0', card: '4S' }, ctx()));
    s = ok(applyDummy(s, { t: 'draw', id: 'p1' }, ctx()));
    s = ok(applyDummy(s, { t: 'discard', id: 'p1', card: 'KS' }, ctx()));
    s = ok(applyDummy(s, { t: 'end', id: 'p0' }, ctx()));
    // three queens (30) + head bonus (50) − the สเปโต still in hand (50)
    expect(score(s, 0)).toBe(30);
    expect(s.result!.rows.find((r) => r.seat === 0)!.bonus).toBe(50);
  });
});

describe('dummy penalties', () => {
  it('ทิ้งเต็ม: discarding a card that melds with two pile cards costs 50 at once', () => {
    let s = rig({
      hands: [
        ['7S', '2D', '9C'],
        ['KS', 'KD'],
      ],
      pile: [
        { c: '7H', by: -1 },
        { c: '7D', by: 1 },
      ],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'discard', id: 'p0', card: '7S' }, ctx()));
    expect(s.seats[0]!.pen).toBe(1);
    expect(s.log.at(-2)).toMatchObject({ k: 'penalty', label: 'ทิ้งเต็ม', seat: 0 });
  });

  it('ทิ้งมี่: a discard that fits a table meld is charged only if picked up within the round', () => {
    let s = rig({
      hands: [
        ['4H', '2D', '9C'],
        ['KS', 'KD', 'KH', '3C'],
      ],
      pile: [{ c: 'JC', by: -1 }],
      melds: [{ owner: 1, cards: ['5H', '6H', '7H'] }],
      born: [true, true],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'discard', id: 'p0', card: '4H' }, ctx()));
    expect(s.pile.at(-1)).toMatchObject({ c: '4H', mi: true, open: true });
    const opts = pickOptions(s, 1, 1);
    expect(opts).toEqual([]); // p1 cannot meld 4H with its hand
    // p1 draws, discards; then p0's own turn starts and closes the window
    s = ok(applyDummy(s, { t: 'draw', id: 'p1' }, ctx()));
    s = ok(applyDummy(s, { t: 'discard', id: 'p1', card: '3C' }, ctx()));
    expect(s.pile.find((p) => p.c === '4H')?.open).toBe(false);
  });

  it('ทิ้งมี่ is charged when the next player picks it into a meld', () => {
    let s = rig({
      hands: [
        ['4H', '2D', '9C'],
        ['4S', '4D', 'KH', '3C'],
      ],
      pile: [{ c: 'JC', by: -1 }],
      melds: [{ owner: 1, cards: ['5H', '6H', '7H'] }],
      born: [true, true],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'discard', id: 'p0', card: '4H' }, ctx()));
    s = ok(applyDummy(s, { t: 'pick', id: 'p1', at: 1, with: ['4D', '4S'] }, ctx()));
    expect(s.seats[0]!.pen).toBe(1);
  });

  it('ถูกฝากสเปโต: the meld owner pays when someone lays a สเปโต on it', () => {
    let s = rig({
      hands: [['QS', '2D', '9C'], ['KS']],
      pile: [{ c: 'JC', by: -1 }],
      melds: [{ owner: 1, cards: ['QH', 'QD', 'QC'] }],
      born: [true, true],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'layoff', id: 'p0', meld: 0, cards: ['QS'] }, ctx()));
    expect(s.seats[1]!.pen).toBe(1);
    expect(s.melds[0]!.by).toContain(0);
  });

  it('ปี้หัว: feeding the head card is charged when it is picked up together', () => {
    let s = rig({
      hands: [
        ['8H', '2D', 'KC'],
        ['9H', 'AS', '4C'],
      ],
      pile: [{ c: '7H', by: -1 }],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'discard', id: 'p0', card: '8H' }, ctx()));
    s = ok(applyDummy(s, { t: 'pick', id: 'p1', at: 0, with: ['8H', '9H'] }, ctx()));
    expect(s.seats[0]!.pen).toBe(1);
    expect(s.log.some((e) => e.k === 'penalty' && e.label === 'ทิ้งปี้หัว')).toBe(true);
  });
});

describe('dummy end of stock and timeouts', () => {
  it('with an empty stock the next player may only knock with a pickup or end the hand', () => {
    let s = rig({
      hands: [
        ['2S', '5H'],
        ['KS', 'KD', '9C'],
      ],
      pile: [{ c: 'JC', by: -1 }],
      stock: ['8D'],
    });
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'discard', id: 'p0', card: '2S' }, ctx()));
    expect(s.step).toBe('last');
    expect(applyDummy(s, { t: 'draw', id: 'p1' }, ctx())).toMatchObject({ ok: false, code: 'stock_out' });
    expect(applyDummy(s, { t: 'pick', id: 'p1', at: 1, with: ['KS', 'KD'] }, ctx())).toMatchObject({ ok: false });
    s = ok(applyDummy(s, { t: 'end', id: 'p1' }, ctx()));
    expect(s.result?.how).toBe('stock');
    expect(score(s, 1)).toBe(-25);
  });

  it('a timeout draws and discards for the absent player', () => {
    const s = rig({ hands: [['2S', 'QS', '9C'], ['KS']], pile: [{ c: 'JC', by: -1 }] });
    const t = ok(applyDummy(s, { t: 'timeout' }, ctx(1, 1_000_000)));
    expect(t.turn).toBe(1);
    expect(t.pile.at(-1)!.c).not.toBe('QS'); // never throws away a สเปโต when it can avoid it
  });
});

describe('dummy bots and invariants', () => {
  it('a bot can only lay off after its first meld under the meldBeforeBorn variant', () => {
    const s = rig({
      hands: [['4H', 'JS', 'JH', 'JD', '2S', '7D', '9C', 'AH'], ['3S'], ['KS'], ['AD']],
      step: 'play',
      pile: [{ c: '8C', by: -1 }],
      melds: [{ owner: 1, cards: ['5H', '6H', '7H'] }],
      born: [false, true, false, false],
    });
    s.rules = { ...s.rules, meldBeforeBorn: true };
    s.seats[0]!.bot = 'hard';
    const meld = dummyBotStep(s, ctx());
    expect(meld).toEqual({ t: 'meld', id: 'p0', cards: ['JS', 'JH', 'JD'] });
    const next = ok(applyDummy(s, meld!, ctx()));
    expect(next.seats[0]!.born).toBe(true);
    const layoff = dummyBotStep(next, ctx());
    expect(layoff).toEqual({ t: 'layoff', id: 'p0', meld: 0, cards: ['4H'] });
    expect(ok(applyDummy(next, layoff!, ctx())).melds[0]!.cards).toEqual(['4H', '5H', '6H', '7H']);
  });

  it('bot-only matches always finish, conserve the 52 cards and keep scores consistent', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 2, max: 4 }), fc.integer({ min: 1, max: 1_000_000 }), (n, seed) => {
        const rng = seededRng(seed);
        let s = table(n, true);
        s = {
          ...s,
          seats: s.seats.map((x, i) => (x ? { ...x, bot: (['easy', 'bold', 'hard'] as const)[(i + seed) % 3]! } : x)),
        };
        for (let hand = 0; hand < 2; hand++) {
          s = ok(applyDummy(s, { t: 'start', id: s.seats[0]!.id }, { rng, now: 0 }));
          let steps = 0;
          while (s.phase === 'play') {
            const a = dummyBotStep(s, { rng, now: 0 }) as DummyAction;
            expect(a).not.toBeNull();
            const r = applyDummy(s, a, { rng, now: 0 });
            if (!r.ok) throw new Error(`${a.t} rejected: ${r.code} ${JSON.stringify(a)}`);
            s = r.state;
            const count =
              s.stock.length +
              s.pile.length +
              s.melds.reduce((x, m) => x + m.cards.length, 0) +
              s.seats.reduce((x, y) => x + (y?.hand.length ?? 0), 0) +
              (s.phase !== 'play' && s.result?.last ? 1 : 0);
            expect(count).toBe(52);
            expect(++steps).toBeLessThan(2000);
          }
          const rows = s.result!.rows;
          expect(rows).toHaveLength(n);
          for (const r of rows) expect(s.seats[r.seat]!.total).toBe(r.total);
          if (s.phase === 'matchover') break;
        }
      }),
      { numRuns: 40 },
    );
  });

  it('rules are validated', () => {
    expect(parseDummyRules({}).target).toBe(500);
    expect(() => parseDummyRules({ maxSeats: 6 })).toThrow();
  });
});

describe('dummy house rules set by the owner', () => {
  const rules = (patch: Partial<DummyRules>) => parseDummyRules({ ...patch });

  it('applies right away between hands', () => {
    let s = table(2);
    s = ok(applyDummy(s, { t: 'rules', rules: rules({ target: 300, turnSeconds: 90 }) }, ctx()));
    expect(s.rules).toMatchObject({ target: 300, turnSeconds: 90 });
    expect(viewDummy(s, 'p0').next).toBeNull();
  });

  it('waits for the hand to end when changed mid-hand', () => {
    let s = rig({
      hands: [
        ['5S', '5H', '9C'],
        ['KD', 'AC', '3H'],
      ],
      pile: [{ c: 'JC', by: -1 }],
      stock: ['5D', '2H'],
      melds: [{ owner: 0, cards: ['10H', 'JH', 'QH'] }],
      born: [true, true],
    });
    s = ok(applyDummy(s, { t: 'rules', rules: rules({ penalty: 20, headBonus: 100 }) }, ctx()));
    expect(s.rules.penalty).toBe(50);
    expect(viewDummy(s, 'p1').next?.penalty).toBe(20);
    s = ok(applyDummy(s, { t: 'draw', id: 'p0' }, ctx()));
    s = ok(applyDummy(s, { t: 'knock', id: 'p0', ...findKnock(s, 0)! }, ctx()));
    expect(s.phase).toBe('handover');
    expect(s.rules).toMatchObject({ penalty: 20, headBonus: 100 });
    expect(s.next).toBeNull();
  });

  it('packs players toward the front when the table shrinks, with points and the last hand following them', () => {
    let s = createDummy();
    s = ok(applyDummy(s, { t: 'sit', seat: 1, id: 'a', name: 'A' }, ctx()));
    s = ok(applyDummy(s, { t: 'sit', seat: 3, id: 'b', name: 'B' }, ctx()));
    s = {
      ...s,
      phase: 'handover',
      hand: 2,
      starter: 3,
      seats: s.seats.map((x) => (x ? { ...x, total: x.id === 'b' ? 120 : 40 } : x)),
      melds: [{ owner: 3, cards: ['2S', '3S', '4S'], by: [3, 3, 1] }],
      pile: [{ c: '9H', by: 1, open: false, mi: false }],
      result: {
        hand: 2,
        how: 'stock',
        knocker: null,
        label: 'กองจั่วหมด',
        mult: 1,
        last: null,
        winner: 3,
        rows: [
          { seat: 1, id: 'a', name: 'A', table: 0, bonus: 0, deadwood: 0, pen: 0, score: 40, total: 40, hand: [] },
          { seat: 3, id: 'b', name: 'B', table: 9, bonus: 0, deadwood: 0, pen: 0, score: 120, total: 120, hand: [] },
        ],
      },
    };
    s = ok(applyDummy(s, { t: 'rules', rules: rules({ maxSeats: 2 }) }, ctx()));
    expect(s.seats.map((x) => x?.id ?? null)).toEqual(['a', 'b']);
    expect(s.seats[1]!.total).toBe(120);
    expect(s.starter).toBe(1);
    expect(s.melds[0]).toMatchObject({ owner: 1, by: [1, 1, 0] });
    expect(s.pile[0]!.by).toBe(0);
    expect(s.result!.winner).toBe(1);
    expect(s.result!.rows.map((r) => r.seat)).toEqual([0, 1]);
    // the next hand deals to both
    s = ok(applyDummy(s, { t: 'start', id: 'a' }, ctx()));
    expect(s.seats.every((x) => x!.hand.length === 11)).toBe(true);
  });

  it('rejects a table smaller than the people sitting, and rules out of range', () => {
    const s = table(3);
    expect(applyDummy(s, { t: 'rules', rules: rules({ maxSeats: 2 }) }, ctx())).toMatchObject({
      ok: false,
      code: 'too_many_seated',
    });
    expect(applyDummy(s, { t: 'rules', rules: { ...s.rules, target: 1 } }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_rules',
    });
  });

  it('a table saved before pending rules existed loads with none', () => {
    const { next: _gone, ...old } = createDummy();
    expect(restoreDummy(old as DummyState).next).toBeNull();
  });
});

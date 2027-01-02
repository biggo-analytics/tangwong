import { code, freshDeck, parseCode, type Result, seededRng, verifyDeal } from '@tangwong/game-sdk';
import { describe, expect, it } from 'vitest';
import {
  applyPok,
  botBets,
  botStep,
  checkRules,
  createTable,
  type HouseRules,
  type PokAction,
  type PokState,
  parseRules,
  pokdeng,
  restoreTable,
  viewPok,
} from '../src/index';

const RULES = parseRules({ maxSeats: 6, rotateDealerEvery: 2, turnSeconds: 10, cutSeconds: 10 });
let now = 1_000;
const rng = seededRng(99);
const ctx = () => ({ rng, now });

function must(r: Result<PokState>): PokState {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.state;
}
const act = (s: PokState, a: PokAction) => must(applyPok(s, a, ctx()));

/** A full deck whose first cards are `prefix`, the rest in natural order. */
function craft(prefix: string[]): string {
  const rest = freshDeck()
    .map(code)
    .filter((c) => !prefix.includes(c));
  return [...prefix, ...rest].join(',');
}

function table(): PokState {
  let s = createTable(RULES);
  s = act(s, { t: 'sit', seat: 0, id: 'dealer', name: 'เจ๊หน่อย', chips: 5000 });
  s = act(s, { t: 'sit', seat: 1, id: 'a', name: 'แพรว', chips: 2000 });
  s = act(s, { t: 'sit', seat: 2, id: 'b', name: 'พี่หมู', chips: 2000, bot: 'hard' });
  s = act(s, { t: 'bet', id: 'a', amount: 100 });
  s = act(s, { t: 'bet', id: 'b', amount: 50 });
  return s;
}

/** Start a round and deal from a crafted deck (order: seat1, seat2, dealer, seat1, seat2, dealer, draws…). */
function dealt(s: PokState, prefix: string[]): PokState {
  let t = act(s, { t: 'start', id: 'a' });
  expect(t.phase).toBe('cut');
  t = { ...t, preDeck: craft(prefix) };
  return act(t, { t: 'cut', id: t.seats[t.cutter!]!.id, at: 0 });
}

const totalChips = (s: PokState) => s.seats.reduce((a, x) => a + (x?.chips ?? 0), 0);

describe('ป๊อกเด้ง round flow', () => {
  it('plays a full round: pok reveals early, draw, dealer stands, zero-sum settle', () => {
    const s0 = table();
    const before = totalChips(s0);
    // a: 5S KH (5) · b: 9S QH (pok 9) · dealer: 6C KD (6) · a draws 3D → 8 points
    let s = dealt(s0, ['5S', '9S', '6C', 'KH', 'QH', 'KD', '3D']);
    expect(s.phase).toBe('deciding');
    expect(s.seats[2]!.revealed).toBe(true);
    expect(s.turn).toBe(1);
    expect(applyPok(s, { t: 'draw', id: 'b' }, ctx())).toMatchObject({ ok: false, code: 'not_your_turn' });
    s = act(s, { t: 'draw', id: 'a' });
    expect(s.phase).toBe('dealer');
    expect(s.turn).toBe(0);
    s = act(s, { t: 'stand', id: 'dealer' });
    expect(s.phase).toBe('settled');
    expect(s.results.find((r) => r.id === 'a')).toMatchObject({ delta: 100, label: '8 แต้ม' });
    expect(s.results.find((r) => r.id === 'b')).toMatchObject({ delta: 50, label: 'ป๊อกเก้า' });
    expect(s.results.find((r) => r.id === 'dealer')!.delta).toBe(-150);
    expect(totalChips(s)).toBe(before);
    expect(pokdeng.status(s)).toMatchObject({ phase: 'settled', live: false, round: 1 });
    // the host records the round for the league: people only, bots left out
    const done = pokdeng.finished!({ ...s, phase: 'dealer' }, s, 'pok-1')!;
    expect(done.key).toBe(`pok-1:1:${s.commit.slice(0, 16)}`);
    expect(done.results.map((r) => [r.id, r.delta])).toEqual([
      ['a', 100],
      ['dealer', -150],
    ]);
    expect(pokdeng.finished!(s, s, 'pok-1')).toBeNull();
  });

  it('ends the round at once when the dealer has pok', () => {
    const s = dealt(table(), ['5S', '2S', '9S', 'KH', '4D', 'KC']);
    expect(s.phase).toBe('settled');
    expect(s.results.find((r) => r.id === 'a')!.delta).toBe(-100);
    expect(s.results.find((r) => r.id === 'b')!.delta).toBe(-50);
  });

  it('caps losses at the chips a player has and payouts at the dealer’s chips', () => {
    let s = createTable(RULES);
    s = act(s, { t: 'sit', seat: 0, id: 'dealer', name: 'd', chips: 60 });
    s = act(s, { t: 'sit', seat: 1, id: 'a', name: 'a', chips: 10 });
    s = act(s, { t: 'sit', seat: 2, id: 'b', name: 'b', chips: 500 });
    s = act(s, { t: 'bet', id: 'a', amount: 10 });
    s = act(s, { t: 'bet', id: 'b', amount: 100 });
    const before = totalChips(s);
    // a: 2C 3D (5) · b: 9D KD (pok 9, deng ×2) · dealer: 3S 3H then draws 3C → tong ×5
    s = dealt(s, ['2C', '9D', '3S', '3D', 'KD', '3H', '3C']);
    s = act(s, { t: 'stand', id: 'a' });
    s = act(s, { t: 'draw', id: 'dealer' });
    expect(s.phase).toBe('settled');
    const byId = Object.fromEntries(s.results.map((r) => [r.id, r.delta]));
    expect(byId.b).toBe(60 + 10); // dealer can pay only what it holds after collecting from a
    expect(byId.a).toBe(-10);
    expect(totalChips(s)).toBe(before);
    expect(s.seats.every((x) => !x || x.chips >= 0)).toBe(true);
  });

  /** A dealt round with chosen hands, waiting for the dealer to stand. Seat 0 deals. */
  function showdown(seats: { chips: number; bet?: number; bot?: 'easy'; hand: [string, string] }[]): PokState {
    let s = createTable(RULES);
    seats.forEach((x, seat) => {
      s = act(s, {
        t: 'sit',
        seat,
        id: `p${seat}`,
        name: `p${seat}`,
        chips: x.chips,
        ...(x.bot ? { bot: x.bot } : {}),
      });
    });
    seats.forEach((x, i) => {
      Object.assign(s.seats[i]!, { bet: x.bet ?? 0, inRound: true, hand: x.hand.map(parseCode) });
    });
    Object.assign(s, { phase: 'dealer', round: 1, dealer: 0, turn: 0 });
    return act(s, { t: 'stand', id: 'p0' });
  }
  const deltas = (s: PokState) => Object.fromEntries(s.results.map((r) => [r.id, r.delta]));
  // 7 points, 5 points and 9 points, none with a deng
  const seven: [string, string] = ['5S', '2H'];
  const five: [string, string] = ['2C', '3D'];
  const nine: [string, string] = ['4S', '5H'];

  it('lets a short-stacked dealer take no more from bots than it had at risk', () => {
    const bot = { chips: 1000, bet: 200, bot: 'easy' as const, hand: five };
    const s = showdown([{ chips: 10, hand: seven }, bot, bot, bot, bot, bot]);
    expect(deltas(s)).toEqual({ p0: 10, p1: -10, p2: 0, p3: 0, p4: 0, p5: 0 });
    expect(s.seats[0]!.chips).toBe(20);
    expect(totalChips(s)).toBe(10 + 5 * 1000);
  });

  it('counts what the dealer pays back to bots before capping what it takes from them', () => {
    const lose = { chips: 1000, bet: 50, bot: 'easy' as const, hand: five };
    const win = { chips: 1000, bet: 50, bot: 'easy' as const, hand: nine };
    const s = showdown([{ chips: 60, hand: seven }, win, lose, lose, lose]);
    // pays 50, then may take 60 + 50 back: 60 up from where the round started
    expect(deltas(s)).toEqual({ p0: 60, p1: 50, p2: -50, p3: -50, p4: -10 });
  });

  it('pays a short player no more than their stack against a bot dealer', () => {
    const deng: [string, string] = ['4S', '5S'];
    const s = showdown([
      { chips: 5000, bot: 'easy', hand: seven },
      { chips: 100, bet: 100, hand: deng },
    ]);
    expect(deltas(s)).toEqual({ p1: 100, p0: -100 });
  });

  it('leaves people against people as it was', () => {
    const deng: [string, string] = ['4S', '5S'];
    const s = showdown([
      { chips: 5000, hand: seven },
      { chips: 100, bet: 100, hand: deng },
    ]);
    expect(deltas(s)).toEqual({ p1: 200, p0: -200 });
    const dealer = showdown([
      { chips: 10, hand: seven },
      { chips: 1000, bet: 200, hand: five },
      { chips: 1000, bet: 200, hand: five },
    ]);
    expect(deltas(dealer)).toEqual({ p0: 400, p1: -200, p2: -200 });
  });

  it('times out the cut as a knock and idle turns as stand', () => {
    let s = act(table(), { t: 'start', id: 'a' });
    expect(applyPok(s, { t: 'timeout' }, ctx())).toMatchObject({ ok: false, code: 'not_due' });
    now += 11_000;
    s = act(s, { t: 'timeout' });
    expect(s.cut).toBe(0);
    expect(s.log.some((e) => e.k === 'knock')).toBe(true);
    while (s.phase === 'deciding' || s.phase === 'dealer') {
      now += 11_000;
      s = act(s, { t: 'timeout' });
    }
    expect(s.phase).toBe('settled');
    expect(applyPok(s, { t: 'timeout' }, ctx())).toMatchObject({ ok: false });
  });

  it('allows one reshuffle for the cutter and changes the commitment', () => {
    let s = act(table(), { t: 'start', id: 'a' });
    const cutter = s.seats[s.cutter!]!.id;
    const first = s.commit;
    s = act(s, { t: 'reshuffle', id: cutter });
    expect(s.commit).not.toBe(first);
    expect(applyPok(s, { t: 'reshuffle', id: cutter }, ctx())).toMatchObject({ ok: false, code: 'no_reshuffle' });
    expect(applyPok(s, { t: 'cut', id: 'dealer', at: 3 }, ctx())).toMatchObject({ ok: false, code: 'not_cutter' });
    expect(applyPok(s, { t: 'cut', id: cutter, at: 60 }, ctx())).toMatchObject({ ok: false, code: 'bad_cut' });
  });

  it('rotates the cutter and the dealer', () => {
    let s = table();
    const cutters: number[] = [];
    for (let round = 0; round < 2; round++) {
      s = act(s, { t: 'start', id: 'a' });
      cutters.push(s.cutter!);
      s = act(s, { t: 'cut', id: s.seats[s.cutter!]!.id, at: 5 });
      while (s.phase === 'deciding' || s.phase === 'dealer') s = act(s, { t: 'stand', id: s.seats[s.turn!]!.id });
    }
    expect(new Set(cutters).size).toBe(2);
    expect(s.dealer).toBe(1);
  });

  it('skips the cut when the house rule turns it off', () => {
    let s = createTable(parseRules({ cut: false }));
    s = act(s, { t: 'sit', seat: 0, id: 'd', name: 'd', chips: 500 });
    s = act(s, { t: 'sit', seat: 1, id: 'p', name: 'p', chips: 500 });
    s = act(s, { t: 'start', id: 'p' });
    expect(['deciding', 'dealer', 'settled']).toContain(s.phase);
    expect(s.cutter).toBeNull();
  });

  it('rejects invalid moves with a reason', () => {
    const s = table();
    const r = (a: PokAction) => applyPok(s, a, ctx());
    expect(r({ t: 'sit', seat: 1, id: 'z', name: 'z', chips: 1 })).toMatchObject({ code: 'seat_taken' });
    expect(r({ t: 'sit', seat: 9, id: 'z', name: 'z', chips: 1 })).toMatchObject({ code: 'bad_seat' });
    expect(r({ t: 'sit', seat: 4, id: 'a', name: 'a', chips: 1 })).toMatchObject({ code: 'already_seated' });
    expect(r({ t: 'sit', seat: 4, id: 'z', name: 'z', chips: -1 })).toMatchObject({ code: 'bad_chips' });
    expect(r({ t: 'bet', id: 'a', amount: 5 })).toMatchObject({ code: 'bet_range' });
    expect(r({ t: 'bet', id: 'dealer', amount: 50 })).toMatchObject({ code: 'dealer_no_bet' });
    expect(r({ t: 'bet', id: 'nobody', amount: 50 })).toMatchObject({ code: 'not_seated' });
    expect(r({ t: 'start', id: 'nobody' })).toMatchObject({ code: 'not_seated' });
    expect(r({ t: 'draw', id: 'a' })).toMatchObject({ code: 'not_your_turn' });
    expect(r({ t: 'leave', id: 'nobody' })).toMatchObject({ code: 'not_seated' });
    expect(r({ t: 'peek', id: 'nobody', on: true })).toMatchObject({ code: 'not_seated' });
    const noBets = act(act(s, { t: 'bet', id: 'a', amount: 0 }), { t: 'bet', id: 'b', amount: 0 });
    expect(applyPok(noBets, { t: 'start', id: 'a' }, ctx())).toMatchObject({ code: 'no_players' });
    const inRound = act(s, { t: 'start', id: 'a' });
    expect(applyPok(inRound, { t: 'leave', id: 'a' }, ctx())).toMatchObject({ code: 'in_round' });
    expect(applyPok(inRound, { t: 'bet', id: 'a', amount: 50 }, ctx())).toMatchObject({ code: 'in_round' });
    expect(applyPok(inRound, { t: 'start', id: 'a' }, ctx())).toMatchObject({ code: 'in_round' });
    expect(applyPok(inRound, { t: 'sit', seat: 4, id: 'z', name: 'z', chips: 1 }, ctx())).toMatchObject({
      code: 'in_round',
    });
  });

  it('moves the dealer chair when the dealer leaves between rounds', () => {
    const s = act(table(), { t: 'leave', id: 'dealer' });
    expect(s.dealer).toBe(1);
    expect(act(s, { t: 'leave', id: 'b' }).seats[2]).toBeNull();
  });
});

describe('เจ้ามือจับ: the dealer settles a group before drawing', () => {
  // a: 2C 4D (6) stands · b: 3C 2D draws 10C (5, three cards) · dealer: 7S KH (7) · dealer's draw: 9H
  const DECK = ['2C', '3C', '7S', '4D', '2D', 'KH', '10C', '9H'];
  const toDealer = () => {
    let s = dealt(table(), DECK);
    s = act(s, { t: 'stand', id: 'a' });
    s = act(s, { t: 'draw', id: 'b' });
    expect(s.phase).toBe('dealer');
    return s;
  };

  it('catches the three-card players at 7, then draws against the rest', () => {
    const before = totalChips(table());
    let s = toDealer();
    expect(applyPok(s, { t: 'catch', id: 'a', group: 3 }, ctx())).toMatchObject({ ok: false, code: 'not_your_turn' });
    s = act(s, { t: 'catch', id: 'dealer', group: 3 });
    expect(s.phase).toBe('dealer');
    expect(s.results).toEqual([{ seat: 2, id: 'b', label: '5 แต้ม', delta: -50 }]);
    // everyone now sees the caught hand and the dealer's two cards; a's hand stays hidden
    const va = viewPok(s, 'a');
    expect(va.seats[2]!.cards).toEqual(['3C', '2D', '10C']);
    expect(va.seats[0]!.cards).toEqual(['7S', 'KH']);
    expect(viewPok(s, 'b').seats[1]!.cards).toEqual([null, null]);
    expect(applyPok(s, { t: 'catch', id: 'dealer', group: 3 }, ctx())).toMatchObject({
      ok: false,
      code: 'nobody_to_catch',
    });
    expect(viewPok(s, 'dealer').catchable).toEqual({ 2: 1, 3: 0 });

    s = act(s, { t: 'draw', id: 'dealer' }); // 7S KH 9H → 6 points, a ties at 6
    expect(applyPok(s, { t: 'catch', id: 'dealer', group: 2 }, ctx())).toMatchObject({ ok: false });
    expect(s.phase).toBe('settled');
    const byId = Object.fromEntries(s.results.map((r) => [r.id, r.delta]));
    expect(byId).toEqual({ b: -50, a: 0, dealer: 50 });
    expect(totalChips(s)).toBe(before);
    expect(s.log.some((e) => e.k === 'catch' && e.n === 3)).toBe(true);
  });

  it('ends the round when the dealer catches every group', () => {
    let s = toDealer();
    s = act(s, { t: 'catch', id: 'dealer', group: 3 });
    s = act(s, { t: 'catch', id: 'dealer', group: 2 });
    expect(s.phase).toBe('settled');
    const byId = Object.fromEntries(s.results.map((r) => [r.id, r.delta]));
    expect(byId).toEqual({ b: -50, a: -100, dealer: 150 });
    expect(s.seats[0]!.hand).toHaveLength(2);
  });

  it('never offers a ป๊อก hand to catch, and ends the round once only ป๊อก hands are left', () => {
    // a: 9S KC (pok 9) · b: 3C 2D draws 10C (5) · dealer: 7S KH (7)
    let s = dealt(table(), ['9S', '3C', '7S', 'KC', '2D', 'KH', '10C']);
    s = act(s, { t: 'draw', id: 'b' });
    expect(s.phase).toBe('dealer');
    expect(viewPok(s, 'dealer').catchable).toEqual({ 2: 0, 3: 1 });
    expect(applyPok(s, { t: 'catch', id: 'dealer', group: 2 }, ctx())).toMatchObject({ code: 'nobody_to_catch' });
    s = act(s, { t: 'catch', id: 'dealer', group: 3 });
    expect(s.phase).toBe('settled');
    const byId = Object.fromEntries(s.results.map((r) => [r.id, r.delta]));
    expect(byId).toEqual({ b: -50, a: 100, dealer: -50 });
  });

  it('can be turned off by the house rules', () => {
    let s = createTable(parseRules({ ...RULES, dealerCatch: false }));
    s = act(s, { t: 'sit', seat: 0, id: 'dealer', name: 'd', chips: 5000 });
    s = act(s, { t: 'sit', seat: 1, id: 'a', name: 'a', chips: 2000 });
    s = act(s, { t: 'sit', seat: 2, id: 'b', name: 'b', chips: 2000 });
    s = act(s, { t: 'bet', id: 'a', amount: 100 });
    s = act(s, { t: 'bet', id: 'b', amount: 50 });
    s = dealt(s, DECK);
    s = act(s, { t: 'stand', id: 'a' });
    s = act(s, { t: 'draw', id: 'b' });
    expect(applyPok(s, { t: 'catch', id: 'dealer', group: 3 }, ctx())).toMatchObject({ ok: false, code: 'no_catch' });
  });

  it('a bot dealer with 5 or more points catches the three-card players first', () => {
    let s = toDealer();
    s = { ...s, seats: s.seats.map((x, i) => (i === 0 && x ? { ...x, bot: 'hard' as const } : x)) };
    expect(botStep(s, ctx())).toEqual({ t: 'catch', id: 'dealer', group: 3 });
    s = act(s, botStep(s, ctx())!);
    expect(botStep(s, ctx())?.t).toMatch(/draw|stand/);
  });
});

describe('saved tables', () => {
  it('a table saved before the dealer catch and ace-straight rules gets them on load', () => {
    const old = createTable(RULES) as unknown as { rules: Record<string, unknown> };
    const { aceStraight: _a, dealerCatch: _d, ...legacy } = old.rules;
    const saved = { ...old, rules: { ...legacy, allowQKA: false } } as unknown as PokState;
    const s = restoreTable(saved);
    expect(s.rules.dealerCatch).toBe(true);
    expect(s.rules.aceStraight).toBe('low');
    expect(s.rules.turnSeconds).toBe(10);
  });
});

describe('player views keep secrets', () => {
  it('shows only your own hand, hides the deck, and reveals everything after settling', () => {
    let s = table();
    s = act(s, { t: 'peek', id: 'b', on: true });
    s = act(s, { t: 'start', id: 'a' });
    s = act(s, { t: 'cut', id: s.seats[s.cutter!]!.id, at: 17 });
    const mine = viewPok(s, 'a');
    expect(mine.you).toBe(1);
    expect(mine.seats[1]!.cards.every((c) => c !== null)).toBe(true);
    if (!s.seats[0]!.revealed) expect(mine.seats[0]!.cards.every((c) => c === null)).toBe(true);
    const json = JSON.stringify(mine);
    expect(json).not.toContain(s.salt);
    expect(json).not.toContain('preDeck":"');
    const spectator = viewPok(s, null);
    expect(spectator.you).toBeNull();
    expect(spectator.seats[2]!.cards.every((c) => c !== null)).toBe(true);
    expect(spectator.seats[1]!.cards.every((c) => c === null) || s.seats[1]!.revealed).toBe(true);
    while (s.phase === 'deciding' || s.phase === 'dealer') s = act(s, { t: 'stand', id: s.seats[s.turn!]!.id });
    const after = viewPok(s, 'a');
    expect(after.seats.filter(Boolean).every((x) => x!.cards.every((c) => c !== null))).toBe(true);
    expect(verifyDeal(after.reveal!)).toEqual({ hashOk: true, cutOk: true });
    expect(after.reveal!.cut).toBe(17);
  });
});

describe('bots', () => {
  it('cut for a bot cutter, decide on bot turns, and bet between rounds', () => {
    let s = createTable(RULES);
    s = act(s, { t: 'sit', seat: 0, id: 'd', name: 'd', chips: 3000, bot: 'hard' });
    s = act(s, { t: 'sit', seat: 1, id: 'x', name: 'x', chips: 800, bot: 'bold' });
    s = act(s, { t: 'sit', seat: 2, id: 'y', name: 'y', chips: 800, bot: 'easy' });
    for (const a of botBets(s, { rng: seededRng(1), now })) s = act(s, a);
    s = act(s, { t: 'start', id: 'x' });
    let guard = 0;
    for (let a = botStep(s, ctx()); a && guard < 20; a = botStep(s, ctx()), guard++) s = act(s, a);
    expect(s.phase).toBe('settled');
    expect(botStep(s, ctx())).toBeNull();
    expect(pokdeng.bot!.step(s, ctx())).toBeNull();
    expect(botBets(act(s, { t: 'start', id: 'x' }), ctx())).toEqual([]);
  });
});

describe('house rules set by the owner', () => {
  const rules = (patch: Partial<HouseRules>): HouseRules => ({ ...RULES, ...patch });

  it('applies right away between rounds and moves bets into the new limits', () => {
    let s = table();
    s = act(s, { t: 'rules', rules: rules({ minBet: 60, maxBet: 80, buyIn: 500 }) });
    expect(s.rules).toMatchObject({ minBet: 60, maxBet: 80, buyIn: 500 });
    expect(s.next).toBeNull();
    expect(s.seats[1]!.bet).toBe(80); // was 100, above the new maximum
    expect(s.seats[2]!.bet).toBe(60); // was 50, below the new minimum
    expect(viewPok(s, 'a').rules.maxBet).toBe(80);
  });

  it('sits a player out when they cannot cover the new minimum', () => {
    let s = table();
    s = { ...s, seats: s.seats.map((x, i) => (i === 1 && x ? { ...x, chips: 40 } : x)) };
    s = act(s, { t: 'rules', rules: rules({ minBet: 50, maxBet: 50, buyIn: 500 }) });
    expect(s.seats[1]!.bet).toBe(0);
  });

  it('waits for the round to settle when changed mid-round, and everyone sees it is pending', () => {
    let s = dealt(table(), ['2S', '3S', '4S', '5H', '6H', '7H']);
    expect(s.phase).toBe('deciding');
    s = act(s, { t: 'rules', rules: rules({ turnSeconds: 30, maxBet: 300 }) });
    expect(s.rules.turnSeconds).toBe(10);
    expect(s.next).toMatchObject({ turnSeconds: 30, maxBet: 300 });
    expect(viewPok(s, null).next?.turnSeconds).toBe(30);
    while (s.phase === 'deciding' || s.phase === 'dealer') s = act(s, { t: 'stand', id: s.seats[s.turn!]!.id });
    expect(s.phase).toBe('settled');
    expect(s.rules).toMatchObject({ turnSeconds: 30, maxBet: 300 });
    expect(s.next).toBeNull();
  });

  it('setting the current rules again mid-round cancels a pending change', () => {
    let s = dealt(table(), ['2S', '3S', '4S', '5H', '6H', '7H']);
    s = act(s, { t: 'rules', rules: rules({ turnSeconds: 30 }) });
    s = act(s, { t: 'rules', rules: RULES });
    expect(s.next).toBeNull();
  });

  it('packs players toward the front when the table shrinks, keeping chips, bets and the dealer', () => {
    let s = createTable(RULES);
    s = act(s, { t: 'sit', seat: 1, id: 'dealer', name: 'd', chips: 5000 });
    s = act(s, { t: 'sit', seat: 3, id: 'a', name: 'a', chips: 1200 });
    s = act(s, { t: 'sit', seat: 5, id: 'b', name: 'b', chips: 900 });
    s = act(s, { t: 'bet', id: 'a', amount: 100 });
    s = act(s, { t: 'rules', rules: rules({ maxSeats: 3 }) });
    expect(s.seats.map((x) => x?.id ?? null)).toEqual(['dealer', 'a', 'b']);
    expect(s.dealer).toBe(0);
    expect(s.seats[1]).toMatchObject({ chips: 1200, bet: 100 });
    // a bigger table keeps everyone where they are
    s = act(s, { t: 'rules', rules: rules({ maxSeats: 8 }) });
    expect(s.seats).toHaveLength(8);
    expect(s.seats.slice(0, 3).map((x) => x?.id)).toEqual(['dealer', 'a', 'b']);
    // the new seats play a full round
    s = act(s, { t: 'sit', seat: 7, id: 'c', name: 'c', chips: 1000 });
    s = act(s, { t: 'bet', id: 'c', amount: 50 });
    const t = dealt(s, []);
    expect(t.order.length + t.seats.filter((x) => x?.done).length).toBeGreaterThan(0);
  });

  it('seats ten, and deals every one of them a hand', () => {
    let s = createTable(parseRules({ maxSeats: 10 }));
    for (let seat = 0; seat < 10; seat++) s = act(s, { t: 'sit', seat, id: `p${seat}`, name: `p${seat}`, chips: 1000 });
    for (let seat = 1; seat < 10; seat++) s = act(s, { t: 'bet', id: `p${seat}`, amount: 10 });
    expect(applyPok(s, { t: 'sit', seat: 10, id: 'z', name: 'z', chips: 1000 }, ctx())).toMatchObject({
      code: 'bad_seat',
    });
    let t = act(s, { t: 'start', id: 'p1' });
    t = act(t, { t: 'cut', id: t.seats[t.cutter!]!.id, at: 0 });
    expect(t.seats.map((x) => x?.hand.length)).toEqual(Array(10).fill(2));
  });

  it('only shrinks the table at the end of a round, with the round results following the players', () => {
    let s = createTable(RULES);
    s = act(s, { t: 'sit', seat: 0, id: 'dealer', name: 'd', chips: 5000 });
    s = act(s, { t: 'sit', seat: 4, id: 'a', name: 'a', chips: 1000 });
    s = act(s, { t: 'bet', id: 'a', amount: 100 });
    s = dealt(s, ['2S', '4H', '3D', '2C']); // a 5, dealer 6: nobody has ป๊อก
    expect(s.phase).toBe('deciding');
    s = act(s, { t: 'rules', rules: rules({ maxSeats: 2 }) });
    expect(s.seats).toHaveLength(6);
    while (s.phase === 'deciding' || s.phase === 'dealer') s = act(s, { t: 'stand', id: s.seats[s.turn!]!.id });
    expect(s.seats.map((x) => x?.id ?? null)).toEqual(['dealer', 'a']);
    expect(s.results.map((r) => [r.seat, r.id])).toEqual([
      [1, 'a'],
      [0, 'dealer'],
    ]);
  });

  it('rejects limits that cannot work and tables smaller than the people sitting', () => {
    const s = table();
    const no = (r: HouseRules) => applyPok(s, { t: 'rules', rules: r }, ctx());
    expect(no(rules({ minBet: 600, maxBet: 500 }))).toMatchObject({ ok: false, code: 'bet_order' });
    expect(no(rules({ maxBet: 2000, buyIn: 1000 }))).toMatchObject({ ok: false, code: 'bet_over_buyin' });
    expect(no(rules({ maxSeats: 2 }))).toMatchObject({ ok: false, code: 'too_many_seated' });
    expect(no({ ...RULES, maxSeats: 20 })).toMatchObject({ ok: false, code: 'bad_rules' });
    expect(checkRules(RULES)).toBeNull();
  });

  it('a table saved before pending rules existed loads with none', () => {
    const { next: _gone, ...old } = createTable(RULES);
    expect(restoreTable(old as PokState).next).toBeNull();
  });
});

describe('a table saved when six seats were the start', () => {
  const six = () => {
    const s = createTable(parseRules({ maxSeats: 6 }));
    delete s.tenSeats;
    return s;
  };
  it('opens to ten, once, and keeps everybody where they sat', () => {
    const old = six();
    old.seats[5] = { id: 'x' } as never;
    const now = restoreTable(old);
    expect(now.rules.maxSeats).toBe(10);
    expect(now.seats).toHaveLength(10);
    expect(now.seats[5]).toEqual({ id: 'x' });
    const back = restoreTable({ ...now, rules: parseRules({ maxSeats: 6 }), seats: now.seats.slice(0, 6) });
    expect(back.rules.maxSeats).toBe(6);
    expect(back.seats).toHaveLength(6);
  });
  it('leaves another number of seats alone', () => {
    const four = createTable(parseRules({ maxSeats: 4 }));
    delete four.tenSeats;
    expect(restoreTable(four).seats).toHaveLength(4);
  });
});

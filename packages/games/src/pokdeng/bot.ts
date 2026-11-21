import { type Card, code, freshDeck } from '../cards';
import type { BotStyle, GameCtx } from '../framework';
import type { Rng } from '../rng';
import { catchable, type PokAction, type PokState } from './game';
import { DEFAULT_RULES, evaluate, type HouseRules, points } from './rules';

export function botBet(style: BotStyle, chips: number, rules: HouseRules, rng: Rng): number {
  const options = style === 'bold' ? [100, 150, 200] : style === 'easy' ? [10, 20, 30] : [20, 50, 50, 100];
  const amount = Math.min(options[rng.int(options.length)]!, rules.maxBet, chips);
  return amount >= rules.minBet ? amount : 0;
}

/** Whether a bot (or a bot dealer) takes the third card. */
export function botDraw(
  cards: readonly Card[],
  style: BotStyle | 'dealer',
  rng: Rng,
  rules: HouseRules = DEFAULT_RULES,
): boolean {
  const p = points(cards);
  const deng = evaluate(cards, rules).mult > 1;
  switch (style) {
    case 'hard':
      return p <= 3 || (p === 4 && !deng) || (p === 5 && !deng && rng.int(100) < 45);
    case 'bold':
      return p <= 5 || (p === 6 && rng.int(100) < 30);
    case 'easy':
      return p <= 3 || (p <= 6 && rng.int(100) < 35);
    case 'dealer':
      return p <= 4 || (p === 5 && rng.int(2) === 0);
  }
}

/** A bot dealer catches the three-card players at 5 points or more, or at 4 with a deng (เด้ง). */
export function botCatches(cards: readonly Card[], rules: HouseRules = DEFAULT_RULES): boolean {
  if (cards.length !== 2) return false;
  const ev = evaluate(cards, rules);
  return ev.pts >= 5 || (ev.pts === 4 && ev.mult > 1);
}

/** Cut position for a bot cutter; 0 means knock. */
export function botCut(style: BotStyle, rng: Rng): number {
  if (rng.int(100) < (style === 'hard' ? 20 : 35)) return 0;
  return 8 + rng.int(37);
}

/** The next action a bot must take, or `null` when no bot is to act. */
export function botStep(s: PokState, ctx: GameCtx): PokAction | null {
  if (s.phase === 'cut' && s.cutter !== null) {
    const seat = s.seats[s.cutter];
    if (seat?.bot) return { t: 'cut', id: seat.id, at: botCut(seat.bot, ctx.rng) };
  }
  if ((s.phase === 'deciding' || s.phase === 'dealer') && s.turn !== null) {
    const seat = s.seats[s.turn];
    if (seat?.bot) {
      if (s.phase === 'dealer') {
        // a dealer with a good two-card hand settles the three-card players first, then decides on the rest
        const group = catchable(s, 3);
        if (group.length && botCatches(seat.hand, s.rules)) return { t: 'catch', id: seat.id, group: 3 };
      }
      const style = s.phase === 'dealer' ? 'dealer' : seat.bot;
      return { t: botDraw(seat.hand, style, ctx.rng, s.rules) ? 'draw' : 'stand', id: seat.id };
    }
  }
  return null;
}

/** Bet actions for bots whose current bet is missing or unaffordable (call between rounds). */
export function botBets(s: PokState, ctx: GameCtx): PokAction[] {
  if (!(s.phase === 'waiting' || s.phase === 'settled')) return [];
  const out: PokAction[] = [];
  s.seats.forEach((seat, i) => {
    if (!seat?.bot || i === s.dealer) return;
    if (seat.bet < s.rules.minBet || seat.bet > seat.chips || ctx.rng.int(3) === 0) {
      out.push({ t: 'bet', id: seat.id, amount: botBet(seat.bot, seat.chips, s.rules, ctx.rng) });
    }
  });
  return out;
}

export interface CoachAdvice {
  points: number;
  verdict: 'draw' | 'either' | 'stand';
  /** Percent chance that drawing raises the points. */
  better: number;
  /** Expected points after drawing. */
  average: number;
  /** Percent chance of a ×3-or-better hand after drawing. */
  bonus: number;
  /** Drawing gives up an existing two-card deng multiplier. */
  losesDeng: boolean;
}

/** Exact odds for a two-card hand, counting the other 50 cards as unknown. */
export function coachAdvice(cards: readonly Card[], rules: HouseRules = DEFAULT_RULES): CoachAdvice {
  if (cards.length !== 2) throw new RangeError('coach works on a two-card hand');
  const cur = evaluate(cards, rules);
  const used = new Set(cards.map(code));
  let n = 0;
  let better = 0;
  let sum = 0;
  let bonus = 0;
  for (const c of freshDeck()) {
    if (used.has(code(c))) continue;
    n++;
    const three = [...cards, c];
    const np = points(three);
    const ev = evaluate(three, rules);
    if (np > cur.pts) better++;
    sum += np;
    if (ev.cat >= 2 || ev.mult >= rules.dengThree) bonus++; // any special hand, or a three-card deng
  }
  const losesDeng = cur.mult > 1;
  let verdict: CoachAdvice['verdict'];
  if (cur.pok || (losesDeng && cur.pts >= 4) || cur.pts >= 6) verdict = 'stand';
  else if (cur.pts <= 4) verdict = 'draw';
  else verdict = 'either';
  const pct = (x: number) => Math.round((x / n) * 100);
  return {
    points: cur.pts,
    verdict,
    better: pct(better),
    average: Math.round((sum / n) * 10) / 10,
    bonus: pct(bonus),
    losesDeng,
  };
}

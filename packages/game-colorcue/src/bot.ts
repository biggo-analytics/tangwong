import type { GameCtx } from '@tangwong/game-sdk';
import { COLS, ROWS, sameCell } from './board';
import { type ColorCueAction, type ColorCueState, guessersOf, hasPinned, pinRound } from './game';

/**
 * The screen offers no bots: a game of words needs people. The host and the contract check can still seat one, so a
 * seated bot keeps the table moving: a stock clue, a random free cell, no second clue. It never reads the secret.
 */
export function colorCueBotStep(s: ColorCueState, ctx: GameCtx): ColorCueAction | null {
  const bot = (seat: number) => (s.seats[seat]?.bot ? s.seats[seat]!.id : null);
  if (s.phase === 'pick' || s.phase === 'hint2') {
    const id = bot(s.hinter);
    if (!id) return null;
    return s.phase === 'pick'
      ? { t: 'clue', id, opt: ctx.rng.int(s.options.length), text: 'ลองเดา' }
      : { t: 'more', id, skip: true };
  }
  if (s.phase !== 'guess1' && s.phase !== 'guess2') return null;
  const n = pinRound(s.phase);
  const seat = guessersOf(s).find((p) => bot(p) && !hasPinned(s.pins, p, n));
  if (seat === undefined) return null;
  let at = ctx.rng.int(COLS * ROWS);
  const cell = () => ({ c: at % COLS, r: Math.floor(at / COLS) });
  while (s.pins.some((p) => sameCell(p, cell()))) at = (at + 1) % (COLS * ROWS);
  return { t: 'pin', id: bot(seat)!, ...cell() };
}

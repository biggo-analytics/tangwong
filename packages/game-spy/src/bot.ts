import type { BotStyle, GameCtx } from '@tangwong/game-sdk';
import type { SpyAction, SpyState } from './game';

/** How often each kind of bot knows who to vote for (the others in the group "suspect" the spy this well). */
const SHARP: Record<BotStyle, number> = { easy: 0.45, bold: 0.7, hard: 0.9 };
/**
 * How often a bot agrees with an accusation. Accusation ballots are public while the vote runs, so a bot never looks
 * at who the spy is here: a ballot that followed the secret would tell the people at the table who the spy is.
 */
const AGREE: Record<BotStyle, number> = { easy: 0.5, bold: 0.65, hard: 0.4 };
/** How often a bot spy reveals themself and guesses the place when a vote opens, and how often it knows the place. */
const GUESS: Record<BotStyle, number> = { easy: 0.08, bold: 0.2, hard: 0.35 };
const KNOWS: Record<BotStyle, number> = { easy: 0.2, bold: 0.35, hard: 0.5 };

const chance = (p: number, ctx: GameCtx) => ctx.rng.int(1000) < p * 1000;

/**
 * Bots listen and vote, they do not talk: while people play, a bot waits. When a vote opens, each bot in turn votes
 * (a bot that is the spy may reveal itself and guess the place instead). Whether a bot is due depends on the state
 * alone, never on the random numbers (the host asks with a fixed seed just to know if an alarm is needed).
 */
export function spyBotStep(s: SpyState, ctx: GameCtx): SpyAction | null {
  // a caught spy that is a bot makes its last guess at once (it knows the place as often as it does when it reveals itself)
  if (s.phase === 'play' && s.caught !== null) {
    const bot = s.seats[s.caught];
    if (!bot?.bot) return null;
    const place = chance(KNOWS[bot.bot], ctx) ? s.location! : s.set[ctx.rng.int(s.set.length)]!;
    return { t: 'guess', id: bot.id, location: place };
  }
  const vote = s.vote;
  if (s.phase !== 'vote' || !vote) return null;
  const seat = s.seats.findIndex((x, i) => !!x?.bot && vote.ballots[i] === null && i !== vote.target);
  if (seat < 0) return null;
  const bot = s.seats[seat]!;
  const style = bot.bot!;
  const isSpy = seat === s.spy;
  if (isSpy && chance(GUESS[style], ctx)) {
    const place = chance(KNOWS[style], ctx) ? s.location! : s.set[ctx.rng.int(s.set.length)]!;
    return { t: 'guess', id: bot.id, location: place };
  }
  const others = s.seats.flatMap((x, i) => (x && i !== seat ? [i] : []));
  if (vote.kind === 'accuse') {
    // the same odds for the spy and the group, whoever is accused: the public ballot gives nothing away
    return { t: 'ballot', id: bot.id, yes: chance(AGREE[style], ctx) };
  }
  const pick = !isSpy && chance(SHARP[style], ctx) ? s.spy! : others[ctx.rng.int(others.length)]!;
  return { t: 'suspect', id: bot.id, target: pick };
}

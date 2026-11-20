import { defineGame } from './framework';
import { botStep } from './pokdeng/bot';
import { applyPok, createTable, type PokAction, type PokState, type PokView, viewPok } from './pokdeng/game';
import { type HouseRules, parseRules } from './pokdeng/rules';

export * from './cards';
export * from './drawguess/game';
export { DG_WORDS } from './drawguess/words';
export * from './dummy/bot';
export * from './dummy/game';
export * from './dummy/meld';
export * from './framework';
export * from './pokdeng/bot';
export * from './pokdeng/game';
export * from './pokdeng/rules';
export * from './rng';
export { sha256Hex } from './sha256';

export const pokdeng = defineGame<PokState, PokAction, PokView, HouseRules>({
  id: 'pokdeng',
  name: 'ป๊อกเด้ง',
  minPlayers: 2,
  maxPlayers: 9,
  parseRules,
  setup: createTable,
  apply: applyPok,
  playerView: viewPok,
  isRoundOver: (s) => s.phase === 'settled',
  score: (s) => s.results.map((r) => ({ playerId: r.id, delta: r.delta })),
  bot: { step: botStep },
});

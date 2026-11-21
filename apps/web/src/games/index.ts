import { type AnyGameModule, GAMES, gameOfTable } from '@tangwong/games';
import { dummyScreen } from './dummy';
import type { ClientGame } from './kit';
import { pokdengScreen } from './pokdeng';
import { xoScreen } from './xo';

/**
 * The screen half of every installed game. The rules half is the registry in @tangwong/games; a game needs
 * both to show up in the house. To install one, add its screen here (docs/games/creating-a-game.md).
 */
export const SCREENS: readonly ClientGame[] = [pokdengScreen, dummyScreen, xoScreen];

export interface InstalledGame {
  module: AnyGameModule;
  screen: ClientGame;
}

/** Games with both halves, in registry order. */
export const INSTALLED: readonly InstalledGame[] = GAMES.flatMap((module) => {
  const screen = SCREENS.find((s) => s.id === module.id);
  return screen ? [{ module, screen }] : [];
});

export const installed = (id: string): InstalledGame | null => INSTALLED.find((g) => g.module.id === id) ?? null;
export const installedForTable = (table: string): InstalledGame | null => {
  const g = gameOfTable(table);
  return g ? installed(g.id) : null;
};
/** The game whose spot on the map has this zone action (sit-pok, sit-dummy, checkers …). */
export const installedAtSpot = (act: string): InstalledGame | null =>
  INSTALLED.find((g) => g.screen.spot?.act === act) ?? null;

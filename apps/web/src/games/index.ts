import { GAME_CATALOG, type GameInfo, gameInfoOfTable } from '@tangwong/games';
import { chessScreen } from './chess';
import { colorCueScreen } from './colorcue';
import { dummyScreen } from './dummy';
import { hosScreen } from './hos';
import type { ClientGame } from './kit';
import { makrukScreen } from './makruk';
import { pokdengScreen } from './pokdeng';
import { spyScreen } from './spy';
import { stumpsScreen } from './stumps';
import { xoScreen } from './xo';

/**
 * The screen half of every installed game. The rules half is the registry in @tangwong/games; a game needs
 * both to show up in the house. To install one, add its screen here (docs/games/creating-a-game.md).
 */
export const SCREENS: readonly ClientGame[] = [
  pokdengScreen,
  dummyScreen,
  xoScreen,
  hosScreen,
  chessScreen,
  makrukScreen,
  spyScreen,
  stumpsScreen,
  colorCueScreen,
];

export interface InstalledGame {
  module: GameInfo;
  screen: ClientGame;
}

const screens = new Map(SCREENS.map((s) => [s.id, s]));

/** Games with both halves, in registry order. */
export const INSTALLED: readonly InstalledGame[] = GAME_CATALOG.flatMap((module) => {
  const screen = screens.get(module.id);
  return screen ? [{ module, screen }] : [];
});

const byId = new Map(INSTALLED.map((game) => [game.module.id, game]));
const spots = new Map<string, InstalledGame[]>();
for (const game of INSTALLED) {
  const spot = game.screen.spot;
  if (spot) spots.set(spot.act, [game]);
}
for (const game of INSTALLED) {
  const act = game.screen.shareSpot;
  if (act) spots.get(act)?.push(game);
}

export const installed = (id: string): InstalledGame | null => byId.get(id) ?? null;
export const installedForTable = (table: string): InstalledGame | null => {
  const g = gameInfoOfTable(table);
  return g ? installed(g.id) : null;
};

/** The owner supplies the seat coordinates. Other games join its menu in registry order. */
export const installedAtSpot = (act: string): InstalledGame | null => spots.get(act)?.[0] ?? null;
export const gamesAtSpot = (act: string): readonly InstalledGame[] => spots.get(act) ?? [];
export const spotActOf = (id: string): string | null => {
  const screen = installed(id)?.screen;
  return screen?.spot?.act ?? screen?.shareSpot ?? null;
};

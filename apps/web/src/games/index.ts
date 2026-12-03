import { type AnyGameModule, GAMES, gameOfTable } from '@tangwong/games';
import { chessScreen } from './chess';
import { dummyScreen } from './dummy';
import { hosScreen } from './hos';
import type { ClientGame } from './kit';
import { makrukScreen } from './makruk';
import { pokdengScreen } from './pokdeng';
import { spyScreen } from './spy';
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
];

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

/**
 * Map spots that offer more than one game: the OX spot (zone act `checkers`, ลานโอเอ็กซ์) also opens ฮอส, หมากรุกสากล and หมากรุกไทย tables.
 * The first game listed owns the spot (character position); the others are chosen from a small menu.
 */
const SHARED_SPOTS: Readonly<Record<string, readonly string[]>> = { checkers: ['xo', 'hos', 'chess', 'makruk'] };
export const gamesAtSpot = (act: string): InstalledGame[] =>
  (SHARED_SPOTS[act] ?? []).flatMap((id) => installed(id) ?? []);
/** The zone action a game is played at: its own spot, or the shared spot it is offered at. */
export const spotActOf = (id: string): string | null =>
  installed(id)?.screen.spot?.act ?? Object.keys(SHARED_SPOTS).find((a) => SHARED_SPOTS[a]?.includes(id)) ?? null;

import { chess, chessInfo } from '@tangwong/game-chess';
import { colorCue, colorCueInfo } from '@tangwong/game-colorcue';
import { dummy, dummyInfo } from '@tangwong/game-dummy';
import { hos, hosInfo } from '@tangwong/game-hos';
import { makruk, makrukInfo } from '@tangwong/game-makruk';
import { pokdeng, pokdengInfo } from '@tangwong/game-pokdeng';
import type { AnyGameModule, RulesShape } from '@tangwong/game-sdk';
import { spy, spyInfo } from '@tangwong/game-spy';
import { stumps, stumpsInfo } from '@tangwong/game-stumps';
import { xo, xoInfo } from '@tangwong/game-xo';

/**
 * The table games this build installs, in the order the house lists them.
 * To install a game, add its module and catalog entry here and its screen to apps/web/src/games/index.ts
 * (docs/games/creating-a-game.md). Never remove or rename a game whose tables exist in production
 * without a migration: its id and prefix name stored tables.
 */
export const GAMES: readonly AnyGameModule[] = [pokdeng, dummy, xo, hos, chess, makruk, spy, stumps, colorCue];

// The web only needs table metadata. Keeping the callbacks out of this list lets the client build omit the
// game engines and bots. Each module uses the same metadata, and registry.test.ts verifies order and content.
export type GameInfo = Pick<AnyGameModule, 'id' | 'name' | 'prefix' | 'maxTables' | 'economy' | 'starter'> & {
  rules: { defaults: RulesShape };
};
export const GAME_CATALOG: readonly GameInfo[] = [
  pokdengInfo,
  dummyInfo,
  xoInfo,
  hosInfo,
  chessInfo,
  makrukInfo,
  spyInfo,
  stumpsInfo,
  colorCueInfo,
];

/** Ids and prefixes must be unique; checked once when the registry loads. */
export function registryProblems(games: readonly GameInfo[] = GAME_CATALOG): string[] {
  const out: string[] = [];
  const seen = (key: (g: GameInfo) => string, what: string) => {
    const seenKeys = new Set<string>();
    for (const game of games) {
      const k = key(game);
      if (seenKeys.has(k)) out.push(`${what} "${k}" is used twice`);
      seenKeys.add(k);
    }
  };
  seen((g) => g.id, 'game id');
  seen((g) => g.prefix, 'table prefix');
  return out;
}
const problems = registryProblems(GAME_CATALOG);
if (problems.length) throw new Error(`game registry: ${problems.join('; ')}`);

const indexModules = () => new Map(GAMES.map((g) => [g.id, g]));
const byId = /* @__PURE__ */ indexModules();
const byPrefix = new Map(GAME_CATALOG.map((g) => [g.prefix, g]));
export const gameById = (id: string): AnyGameModule | null => byId.get(id) ?? null;

/** Every table id one house may use for a game: pok-1 … pok-4. */
export const tableIdsOf = (g: GameInfo): string[] =>
  Array.from({ length: g.maxTables }, (_, i) => `${g.prefix}-${i + 1}`);

const TABLE_RE = /^([a-z]{2,5})-([1-8])$/;

/** The game a table id belongs to, or null when no installed game owns it (or the number is too high). */
export function gameInfoOfTable(table: string): GameInfo | null {
  const m = TABLE_RE.exec(table);
  if (!m) return null;
  const g = byPrefix.get(m[1]!);
  return g && Number(m[2]) <= g.maxTables ? g : null;
}
export function gameOfTable(table: string): AnyGameModule | null {
  const info = gameInfoOfTable(table);
  return info ? gameById(info.id) : null;
}
export const isTableId = (table: string): boolean => gameInfoOfTable(table) !== null;

/** The name a new table gets: "วงป๊อกเด้ง", then "วงป๊อกเด้ง 2" and so on. */
export function defaultTableName(table: string): string {
  const g = gameInfoOfTable(table);
  const n = table.split('-')[1] ?? '1';
  return `วง${g?.name ?? table}${n === '1' ? '' : ` ${n}`}`;
}

/** Tables a new house opens: the first table of every starter game. */
export const STARTER_TABLES: readonly string[] = GAME_CATALOG.filter((g) => g.starter).map((g) => `${g.prefix}-1`);

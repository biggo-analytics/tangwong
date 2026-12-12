import { chess } from '@tangwong/game-chess';
import { dummy } from '@tangwong/game-dummy';
import { hos } from '@tangwong/game-hos';
import { makruk } from '@tangwong/game-makruk';
import { pokdeng } from '@tangwong/game-pokdeng';
import type { AnyGameModule } from '@tangwong/game-sdk';
import { spy } from '@tangwong/game-spy';
import { xo } from '@tangwong/game-xo';

/**
 * The table games this build installs, in the order the house lists them.
 * To install a game, add its module here and its screen to apps/web/src/games/index.ts
 * (docs/games/creating-a-game.md). Never remove or rename a game whose tables exist in production
 * without a migration: its id and prefix name stored tables.
 */
export const GAMES: readonly AnyGameModule[] = [pokdeng, dummy, xo, hos, chess, makruk, spy];

/** Ids and prefixes must be unique; checked once when the registry loads. */
export function registryProblems(games: readonly AnyGameModule[] = GAMES): string[] {
  const out: string[] = [];
  const seen = (key: (g: AnyGameModule) => string, what: string) => {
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
const problems = registryProblems();
if (problems.length) throw new Error(`game registry: ${problems.join('; ')}`);

const byId = new Map(GAMES.map((g) => [g.id, g]));
const byPrefix = new Map(GAMES.map((g) => [g.prefix, g]));
export const gameById = (id: string): AnyGameModule | null => byId.get(id) ?? null;

/** Every table id one house may use for a game: pok-1 … pok-4. */
export const tableIdsOf = (g: AnyGameModule): string[] =>
  Array.from({ length: g.maxTables }, (_, i) => `${g.prefix}-${i + 1}`);

const TABLE_RE = /^([a-z]{2,5})-([1-8])$/;

/** The game a table id belongs to, or null when no installed game owns it (or the number is too high). */
export function gameOfTable(table: string): AnyGameModule | null {
  const m = TABLE_RE.exec(table);
  if (!m) return null;
  const g = byPrefix.get(m[1]!);
  return g && Number(m[2]) <= g.maxTables ? g : null;
}
export const isTableId = (table: string): boolean => gameOfTable(table) !== null;

/** The name a new table gets: "วงป๊อกเด้ง", then "วงป๊อกเด้ง 2" and so on. */
export function defaultTableName(table: string): string {
  const g = gameOfTable(table);
  const n = table.split('-')[1] ?? '1';
  return `วง${g?.name ?? table}${n === '1' ? '' : ` ${n}`}`;
}

/** Tables a new house opens: the first table of every starter game. */
export const STARTER_TABLES: readonly string[] = GAMES.filter((g) => g.starter).map((g) => `${g.prefix}-1`);

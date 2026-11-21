import type { RulesShape } from '@tangwong/games';
import type { Dir, TableSummary } from '@tangwong/protocol';
import type { ComponentType } from 'preact';
import type { HouseSession } from '../../lib/house';

/** What the house gives every game screen. */
export interface GameTableProps {
  houseId: string;
  /** Table id, e.g. pok-2. */
  table: string;
  house: HouseSession;
  /** The table as the house lists it (name, rules, who sits), once the house has said. */
  summary: TableSummary | undefined;
  /** Leave the table screen (the screen sends `leave` first when that makes sense). */
  onClose(): void;
  /** Chips may have changed: refresh the wallet (chips games). */
  onChips(): void;
  /** Open the rules sheet (members read it, the owner and moderators edit it). */
  openRules(): void;
}

export interface RulesFormProps<R> {
  r: R;
  set(patch: Partial<R>): void;
}

/**
 * The screen half of a game module. The rules half (packages/game-*) runs on the server and here;
 * this half draws the table and the settings form. Register it in apps/web/src/games/index.ts.
 */
export interface ClientGame<R extends RulesShape = RulesShape> {
  /** Same id as the server module. */
  id: string;
  /**
   * Where the game sits on the house map: the zone action that walks you there (see ZONES in art.js)
   * and where your character sits. Null: reachable from the side panel only.
   */
  spot: { act: string; x: number; y: number; dir: Dir } | null;
  /** Side panel text for an empty table. */
  emptyText: string;
  Table: ComponentType<GameTableProps>;
  rules: {
    /** The settings form. Keep the main choice up front and fold the rest away. */
    Form: ComponentType<RulesFormProps<R>>;
    /** Every rule as [label, value], for the read-only sheet and change notices. */
    lines(r: R): [string, string][];
    /** One short line for lists, e.g. "ลง 10–500 · นั่ง 1,000 ชิป". */
    summary(r: R): string;
    /** What is wrong, in Thai, before the server says so (null when fine). */
    error?(r: R): string | null;
  };
}

/** Define the screen half with type checking for the game's own rules. */
export const defineClientGame = <R extends RulesShape>(g: ClientGame<R>): ClientGame => g as unknown as ClientGame;

import type { ReadonlySignal } from '@preact/signals';
import type { RulesShape } from '@tangwong/games';
import type { Dir, TableSummary } from '@tangwong/protocol';
import type { ComponentType } from 'preact';
import type { HouseSession } from '../../lib/house';

/**
 * Voice at the table, from the house call: who is talking or has the mic off, and my own mic. Read `stateOf` while
 * rendering (it reads signals, so the screen redraws when somebody starts or stops talking).
 */
export interface TableVoice {
  /** My mic is on. */
  mic: ReadonlySignal<boolean>;
  /** Turn my real microphone on or off (the same as the dock's mic button). */
  toggleMic(): void;
  /** 'talk': heard now; 'muted': their mic is off; 'idle': on but quiet, or nobody I can tell about (bots). */
  stateOf(uid: string): 'talk' | 'muted' | 'idle';
}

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
  /** Who is talking and my mic; absent where there is no house call (tests, stand-alone use). */
  voice?: TableVoice;
  /** Watch only ("ดูเกม"): the live game, without seats to take or bots to add. Board games. */
  spectate?: boolean;
  /**
   * Sit down at this seat as soon as the table says hello (the chair of a board-game set I sat on is that seat); if
   * it is taken, at the first free one. Board games.
   */
  autoSit?: number;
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
   * Where the game sits on the house map: the action of its game area (GAME_AREAS in art/art.js)
   * and where your character sits. Null for a shared spot or a game without a map location.
   */
  spot: { act: string; x: number; y: number; dir: Dir } | null;
  /** Join another game's spot menu by action name, e.g. checkers. */
  shareSpot?: string;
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

/**
 * The game screen kit: everything a game's screen (apps/web/src/games/<id>) should import, in one place.
 * Screens use these instead of reaching into the app, so the house can change underneath them.
 * See docs/games/ui-kit.md.
 */
import type { ComponentType } from 'preact';
import * as A from '../../art/art.js';
import { lazyScreen } from '../../lib/lazy-screen';
import { BOT_PIDS, ensurePerson, pidOf } from '../../world/people';
import type { GameTableProps } from './types';

export { api, errorText } from '../../lib/api';
export { useCountdown } from '../../lib/countdown';
export type { HouseSession } from '../../lib/house';
export { me, toast } from '../../lib/store';
export { GameConnection } from '../../lib/table';
export { clamp, fmt, signed, storeGet, storeSet } from '../../lib/util';
export { Card, ConfirmButton, Icon, Modal, Portrait, Toggle } from '../../ui/common';
export { ITEMS } from '../../world/engine';
export { Mult, NumField, Seg, Stepper } from './form';
export { secondsLeft, useRulesNotice, useTableConnection } from './hooks';
export { TableChatPanel } from './TableChat';
export { TableHeader } from './TableHeader';
export { TurnRing } from './TurnRing';
export { type ClientGame, defineClientGame, type GameTableProps, type RulesFormProps, type TableVoice } from './types';

export const lazyTable = (load: () => Promise<ComponentType<GameTableProps>>) =>
  lazyScreen('โต๊ะเกม', load, (props) => props.onClose());

/** Sound effects made in the browser with Web Audio (card, chip, flip, win, lose, splat …). */
export const sfx = A.SFX;
/** Sprite palettes by portrait id (for seat colours). */
export const people = A.PEOPLE;
export { BOT_PIDS, ensurePerson, pidOf };

/** The portrait id for someone at a table: bots have fixed faces, people their own. */
export const seatPortrait = (seat: { id: string; bot: string | null }): string =>
  seat.bot ? (BOT_PIDS[seat.bot as keyof typeof BOT_PIDS] ?? 'jam') : pidOf(seat.id);

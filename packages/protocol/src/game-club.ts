import type { HosState, XoState } from '@tangwong/games';

/** Private by invitation. No bank or live table socket is needed to finish a correspondence game. */
export interface ClubMatch {
  players: [string, string];
  state: HosState | XoState;
  /** A server-side revision rejects delayed clicks from another tab or a replayed draw. */
  revision: number;
  due: number;
  winner?: string;
  reason?: 'win' | 'resign' | 'timeout';
}

export interface ClubEvent {
  id: string;
  game: 'xo' | 'hos';
  hours: 24 | 72;
  /** The creator is first. Everyone must accept before round one starts. */
  invited: string[];
  accepted: string[];
  rounds: ClubMatch[][];
  created: number;
  finished?: number;
  champion?: string;
}

export interface ClubView {
  events: ClubEvent[];
  blocked: string[];
}

export type ClubAction =
  | { t: 'create'; game: ClubEvent['game']; hours: ClubEvent['hours']; invite: string[] }
  | { t: 'block'; uid: string; on: boolean }
  | { t: 'accept' | 'decline'; id: string }
  | { t: 'play'; id: string; round: number; revision: number; path: number[] }
  | { t: 'resign'; id: string; round: number; revision: number };

export interface TableAccess {
  /** Private tables admit only these members. Denials take precedence even on an open table. */
  private: boolean;
  allow: string[];
  deny: string[];
}

export function tableAdmits(access: TableAccess | undefined, uid: string) {
  return !access || ((!access.private || access.allow.includes(uid)) && !access.deny.includes(uid));
}

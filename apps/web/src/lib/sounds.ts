import { type Signal, signal } from '@preact/signals';
import { storeGet, storeSet } from './util';

/**
 * The sound library. One name is one sound, in every row of the mixer that offers a choice. The ids are the recipes
 * of `SFX` in art.js (`SOUND_IDS`); the Thai names are what the picker shows.
 */
export const SOUND_LIB = [
  { id: 'ring_trill', th: 'กริ่งมือถือ (สั่นรัว)', en: 'Phone ring (warble)' },
  { id: 'ring_strong', th: 'กริ่งโทรศัพท์', en: 'Telephone ring' },
  { id: 'ring_soft', th: 'กริ่งนุ่ม (เสียงเดิม)', en: 'Soft ring (the old sound)' },
  { id: 'chime_strong', th: 'ติ๊ง 3 โน้ต', en: '3-note chime' },
  { id: 'chime_high', th: 'ติ๊ง 3 โน้ต แหลม', en: '3-note chime, bright' },
  { id: 'chime_soft', th: 'ติ๊ง 3 โน้ต นุ่ม (เสียงเดิม)', en: 'Soft 3-note chime (the old sound)' },
  { id: 'pop', th: 'ป๊อป', en: 'Pop' },
  { id: 'knock', th: 'เคาะประตู', en: 'Door knock' },
] as const;
export type SoundId = (typeof SOUND_LIB)[number]['id'];
export const soundName = (id: string) => SOUND_LIB.find((x) => x.id === id)?.th ?? id;
export const isSoundId = (v: unknown): v is SoundId => SOUND_LIB.some((x) => x.id === v);

/** The rows that choose their sound, and the sound each starts with. */
export type PickRow = 'alert' | 'house' | 'ring' | 'invite';
export const DEFAULT_PICK: Record<PickRow, SoundId> = {
  alert: 'chime_strong',
  house: 'pop',
  ring: 'ring_trill',
  invite: 'ring_strong',
};

const pickKey = (row: PickRow) => `tw-snd-pick-${row}`;
const load = (row: PickRow) => {
  const saved = storeGet<unknown>(pickKey(row), null);
  return isSoundId(saved) ? saved : DEFAULT_PICK[row];
};

/** The sound each row plays, kept in this browser only. */
export const picks: Record<PickRow, Signal<SoundId>> = {
  alert: signal(load('alert')),
  house: signal(load('house')),
  ring: signal(load('ring')),
  invite: signal(load('invite')),
};
export const setPick = (row: PickRow, id: SoundId) => {
  picks[row].value = id;
  storeSet(pickKey(row), id);
};
export const resetPicks = () => {
  for (const row of Object.keys(DEFAULT_PICK) as PickRow[]) {
    picks[row].value = DEFAULT_PICK[row];
    storeSet(pickKey(row), DEFAULT_PICK[row]);
  }
};

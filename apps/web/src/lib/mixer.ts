import { effect, signal } from '@preact/signals';
import { picks, resetPicks } from './sounds';
import { storeGet, storeSet } from './util';

/**
 * The volume of every kind of sound, kept in this browser only.
 *
 * Friends' voices (all of them together, on top of how near each friend is) are a gain from 0 to 2: 1 is how it always
 * was (the slider shows it as 50%, the "ปกติ" mark). The house music keeps its own level (`MusicPlayer.volume`,
 * `tw-music-vol`, 0 to 1).
 *
 * The five sound rows (games and effects, private chat, house chat, ring, game invitation) are levels from 0 to 1 on a
 * new, much louder scale: 100% is 15 times the old top level, and a limiter in the sound engine keeps it from clipping.
 * They start at 50% and are saved under new keys, so a level chosen on the old scale never carries over.
 */
export const MAX_GAIN = 2;
const clampGain = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(MAX_GAIN, v)) : 1);
const clamp01 = (v: number, fallback: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback);

export const SOUND_DEFAULT = 0.5;
/** Saved on the old scale (gain 0 to 2): never read again, and removed. */
const OLD_KEYS = ['tw-vol-fx', 'tw-vol-alert', 'tw-vol-ring'];
for (const k of OLD_KEYS) {
  try {
    localStorage.removeItem(k);
  } catch {
    // storage disabled
  }
}

function level(key: string, clamp: (v: number) => number, start: number) {
  const saved = storeGet<number | null>(key, null);
  const value = signal(clamp(typeof saved === 'number' ? saved : start));
  if (saved === null) storeSet(key, value.value);
  return [
    value,
    (v: number) => {
      value.value = clamp(v);
      storeSet(key, value.value);
    },
  ] as const;
}
const sound = (key: string) => level(key, (v) => clamp01(v, SOUND_DEFAULT), SOUND_DEFAULT);

/** The slider position (0 to 100) of a gain: 50 is how it always was. */
export const gainToPercent = (g: number) => Math.round(clampGain(g) * (100 / MAX_GAIN));
export const percentToGain = (p: number) => clampGain(p / (100 / MAX_GAIN));

export const [friendsVolume, setFriendsVolume] = level('tw-vol-friends', clampGain, 1);
export const [effectsVolume, setEffectsVolume] = sound('tw-snd-fx');
/** Private chat: a message to me, a mention. */
export const [alertsVolume, setAlertsVolume] = sound('tw-snd-alert');
/** House chat: a new message in the house. */
export const [houseVolume, setHouseVolume] = sound('tw-snd-house');
/** The ring: a call, a poke, the bell. */
export const [ringVolume, setRingVolume] = sound('tw-snd-ring');
/** A friend inviting me to a game table. */
export const [inviteVolume, setInviteVolume] = sound('tw-snd-invite');

/** Every level and every chosen sound back to how it was. The music keeps its own, so it is reset by the caller. */
export const resetMixer = () => {
  setFriendsVolume(1);
  for (const set of [setEffectsVolume, setAlertsVolume, setHouseVolume, setRingVolume, setInviteVolume])
    set(SOUND_DEFAULT);
  resetPicks();
};

interface SfxLike {
  volume: number;
  alertVolume: number;
  houseVolume?: number;
  ringVolume: number;
  inviteVolume?: number;
  setPick?(bus: string, id: string): void;
}

/** Keep the sound engine's levels (art `SFX`) and chosen sounds at the saved ones. Returns the stop function. */
export const bindSfx = (sfx: SfxLike) =>
  effect(() => {
    sfx.volume = effectsVolume.value;
    sfx.alertVolume = alertsVolume.value;
    sfx.houseVolume = houseVolume.value;
    sfx.ringVolume = ringVolume.value;
    sfx.inviteVolume = inviteVolume.value;
    for (const row of ['alert', 'house', 'ring', 'invite'] as const) sfx.setPick?.(row, picks[row].value);
  });

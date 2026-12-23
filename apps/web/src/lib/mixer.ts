import { effect, signal } from '@preact/signals';
import { storeGet, storeSet } from './util';

/**
 * The volume of every kind of sound, kept in this browser only. Each is a gain from 0 to 2: 1 is how it always was
 * (the slider shows it as 50%, the "ปกติ" mark), 2 is twice as loud. Friends' voices (all of them together, on top of
 * how near each friend is), the games and effects, the chat alerts (a new message, a mention) and the ring (a call, a
 * poke, the bell). The house music keeps its own level (`MusicPlayer.volume`, `tw-music-vol`, 0 to 1).
 */
export const MAX_GAIN = 2;
const clampGain = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(MAX_GAIN, v)) : 1);

function level(key: string, fallback: () => number = () => 1) {
  const saved = storeGet<number | null>(key, null);
  const value = signal(clampGain(typeof saved === 'number' ? saved : fallback()));
  if (saved === null) storeSet(key, value.value);
  return [
    value,
    (v: number) => {
      value.value = clampGain(v);
      storeSet(key, value.value);
    },
  ] as const;
}

/** The slider position (0 to 100) of a gain: 50 is how it always was. */
export const gainToPercent = (g: number) => Math.round(clampGain(g) * (100 / MAX_GAIN));
export const percentToGain = (p: number) => clampGain(p / (100 / MAX_GAIN));

export const [friendsVolume, setFriendsVolume] = level('tw-vol-friends');
export const [effectsVolume, setEffectsVolume] = level('tw-vol-fx');
export const [alertsVolume, setAlertsVolume] = level('tw-vol-alert');
// the old single "alerts" level carries over to the ring the first time
export const [ringVolume, setRingVolume] = level('tw-vol-ring', () => alertsVolume.peek());

/** Every level back to how it was. The music keeps its own, so it is reset by the caller. */
export const resetMixer = () => {
  for (const set of [setFriendsVolume, setEffectsVolume, setAlertsVolume, setRingVolume]) set(1);
};

/** Keep the sound effects' master levels (art `SFX`) at the saved ones. Returns the stop function. */
export const bindSfx = (sfx: { volume: number; alertVolume: number; ringVolume: number }) =>
  effect(() => {
    sfx.volume = effectsVolume.value;
    sfx.alertVolume = alertsVolume.value;
    sfx.ringVolume = ringVolume.value;
  });

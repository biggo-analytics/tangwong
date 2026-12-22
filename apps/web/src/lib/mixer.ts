import { effect, signal } from '@preact/signals';
import { storeGet, storeSet } from './util';

/**
 * The volume of every kind of sound, kept in this browser only. Each is a level from 0 to 1 (1 is how it always was):
 * friends' voices (all of them together, on top of how near each friend is), the games and effects, and the alerts
 * (a chat sound, a poke, a ringtone). The house music keeps its own level (`MusicPlayer.volume`, `tw-music-vol`).
 */
function level(key: string) {
  const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1);
  const value = signal(clamp(storeGet<number>(key, 1)));
  return [
    value,
    (v: number) => {
      value.value = clamp(v);
      storeSet(key, value.value);
    },
  ] as const;
}

export const [friendsVolume, setFriendsVolume] = level('tw-vol-friends');
export const [effectsVolume, setEffectsVolume] = level('tw-vol-fx');
export const [alertsVolume, setAlertsVolume] = level('tw-vol-alert');

/** Every level back to how it was. The music keeps its own, so it is reset by the caller. */
export const resetMixer = () => {
  for (const set of [setFriendsVolume, setEffectsVolume, setAlertsVolume]) set(1);
};

/** Keep the sound effects' master levels (art `SFX`) at the saved ones. Returns the stop function. */
export const bindSfx = (sfx: { volume: number; alertVolume: number }) =>
  effect(() => {
    sfx.volume = effectsVolume.value;
    sfx.alertVolume = alertsVolume.value;
  });

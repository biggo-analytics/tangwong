import { storeGet, storeSet } from './util';

/** ปิด · ปกติ (the browser's own, the default) · แรง (RNNoise on this device, for a fan's hum). */
export type NoiseLevel = 'off' | 'normal' | 'strong';
export const NOISE_LEVELS: readonly NoiseLevel[] = ['off', 'normal', 'strong'];
const KEY = 'tw-ns-level';

/** The saved level. Before levels existed the choice was `tw-ns` (on or off), so `false` there means ปิด. */
export function loadNoiseLevel(): NoiseLevel {
  const saved = storeGet<unknown>(KEY, null);
  if (typeof saved === 'string' && (NOISE_LEVELS as readonly string[]).includes(saved)) return saved as NoiseLevel;
  return storeGet<unknown>('tw-ns', true) === false ? 'off' : 'normal';
}

/** Keep `tw-ns` in step (on for anything but ปิด) so an older page open in another tab agrees. */
export function saveNoiseLevel(level: NoiseLevel) {
  storeSet(KEY, level);
  storeSet('tw-ns', level !== 'off');
}

/** `voiceIsolation` is only asked for where the browser lists it. */
export function strongConstraints(): MediaTrackConstraints {
  const known = (navigator.mediaDevices?.getSupportedConstraints?.() ?? {}) as Record<string, boolean>;
  return known.voiceIsolation ? ({ voiceIsolation: true } as MediaTrackConstraints) : {};
}

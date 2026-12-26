import { signal } from '@preact/signals';
import { storeGet, storeSet } from './util';

export type Language = 'th' | 'en';
const KEY = 'tw-language';
export const language = signal<Language>(storeGet<unknown>(KEY, null) === 'en' ? 'en' : 'th');

export function setLanguage(value: Language) {
  language.value = value;
  storeSet(KEY, value);
}

/** Translate at render time so inputs and open dialogs keep their state when the language changes. */
export function t(th: string, en: string) {
  return language.value === 'en' ? en : th;
}

export const appDescription = () =>
  t(
    'ออฟฟิศพิกเซลสำหรับทีมและเพื่อน คุยเสียง เปิดกล้อง แชท ประชุม แชร์จอ หรือพักเล่นเกมด้วยกัน',
    'A pixel office for teams and friends. Chat, meet by voice or video, share your screen or play a game together.',
  );

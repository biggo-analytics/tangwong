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
    'ออฟฟิศพิกเซลน่ารักให้ทีมและเพื่อนมานั่งทำงานด้วยกัน มีห้องส่วนตัวให้เคาะประตู ห้องประชุม แชท คุยเสียง วิดีโอ แชร์จอ และมุมพักเล่นเกมกับเพื่อน',
    'A pixel office for working and playing together. Visit private rooms, chat, meet by voice or video, share your screen and have a corner to play games with friends.',
  );

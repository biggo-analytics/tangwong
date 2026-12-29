import { signal } from '@preact/signals';
import { storeGet, storeSet } from './util';

/** Set once the welcome tour was shown on this device (nothing is sent anywhere). */
export const TOUR_KEY = 'tw-tour-seen';

/** Whether the tour is on screen (the first visit starts it; the “อื่น ๆ” menu replays it). */
export const tourOpen = signal(false);

export const tourSeen = (): boolean => storeGet<boolean>(TOUR_KEY, false) === true;
export const markTourSeen = () => storeSet(TOUR_KEY, true);

/** Show the tour again, from its first step. */
export const replayTour = () => {
  tourOpen.value = true;
};

export type TourStep = {
  title: string;
  text: string;
  target: 'me' | 'rooms' | 'mic' | 'chat' | 'activities';
  /** The rooms step when its list is not on screen: a phone's ☰ opens it, or the rail's ห้อง once the panel is folded. */
  closed?: { menu: string; rail: string };
};

/** The five steps. Phones get the touch wording: a tap and a drag instead of arrow keys. */
export function tourSteps(touch: boolean): TourStep[] {
  const press = touch ? 'แตะ' : 'คลิก';
  const across = 'คอลและโต๊ะเกมคุยข้ามห้องได้';
  return [
    {
      title: 'ยินดีต้อนรับสู่บ้าน',
      text: touch ? 'แตะพื้นเพื่อเดิน หรือใช้ปุ่มวงกลมมุมซ้ายล่าง' : 'คลิกพื้นหรือกดปุ่มลูกศรเพื่อเดิน',
      target: 'me',
    },
    {
      title: 'ห้องต่าง ๆ',
      text: `ห้องในบ้านอยู่ตรงนี้ ${press}ห้องเพื่อไปที่นั่น ${across}`,
      target: 'rooms',
      closed: {
        menu: `${press} ☰ เพื่อดูห้องในบ้าน ${across}`,
        rail: `${press}ปุ่ม ห้อง เพื่อดูห้องในบ้าน ${across}`,
      },
    },
    {
      title: 'ไมค์และกล้อง',
      text: touch ? 'แตะที่นี่เพื่อเปิดไมค์คุยกับเพื่อนในระยะเสียง' : 'คลิกที่นี่เพื่อเปิดไมค์คุยกับเพื่อนในระยะเสียง',
      target: 'mic',
    },
    {
      title: 'แชทและกระดิ่ง',
      text: 'แชททั้งบ้านหรือในห้อง ดูแจ้งเตือนที่กระดิ่ง',
      target: 'chat',
    },
    {
      title: 'กิจกรรมในบ้าน',
      text: 'เปิดปุ่มนี้เพื่อเล่นเกม ดูลีก และทำกิจกรรมกับเพื่อนในบ้าน',
      target: 'activities',
    },
  ];
}

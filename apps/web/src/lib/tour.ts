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

export type TourStep = { title: string; text: string; target: 'me' | 'map' | 'mic' | 'chat' | 'activities' };

/** The five steps. Phones get the touch wording: a tap and a drag instead of arrow keys. */
export function tourSteps(touch: boolean): TourStep[] {
  return [
    {
      title: 'ยินดีต้อนรับสู่บ้าน',
      text: touch ? 'นี่คือตัวคุณ แตะที่พื้นเพื่อเดินไปตรงนั้น หรือใช้ปุ่มวงกลมมุมซ้ายล่าง' : 'นี่คือตัวคุณ คลิกที่พื้นเพื่อเดินไปตรงนั้น หรือใช้ปุ่มลูกศรก็ได้',
      target: 'me',
    },
    {
      title: 'ห้องต่าง ๆ',
      text: touch
        ? 'เดินเข้าห้องแล้วคุยกับคนในห้องได้ คนนอกห้องจะไม่ได้ยิน ลากพื้นด้วยนิ้วเดียวเพื่อมองห้องอื่น'
        : 'เดินเข้าห้องแล้วคุยกับคนในห้องได้ คนนอกห้องจะไม่ได้ยิน ลากพื้นด้วยเมาส์เพื่อมองห้องอื่น',
      target: 'map',
    },
    {
      title: 'ไมค์และกล้อง',
      text: touch ? 'แตะเปิดไมค์ตรงนี้ เพื่อนที่อยู่ใกล้หรืออยู่ห้องเดียวกันจะได้ยิน' : 'เปิดไมค์ตรงนี้ เพื่อนที่อยู่ใกล้หรืออยู่ห้องเดียวกันจะได้ยิน',
      target: 'mic',
    },
    {
      title: 'แชทและกระดิ่ง',
      text: 'พิมพ์คุยทั้งบ้านหรือในห้อง เรื่องที่ถึงคุณรวมอยู่ในกระดิ่ง',
      target: 'chat',
    },
    {
      title: 'กิจกรรมในบ้าน',
      text: 'บอร์ด โหวต นัดวง และเกม อยู่ที่ปุ่มดาว ไปลองเล่นกันได้เลย',
      target: 'activities',
    },
  ];
}

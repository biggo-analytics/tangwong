import { type Addon, type Cycle, type Offer, PLANS, quote } from '@tangwong/protocol/plans';
import { t } from '../lib/i18n';

const names: Record<Addon, string> = {
  people: 'People',
  work: 'Work',
  connect: 'Connect',
  voice: 'Voice',
  insights: 'Insights',
};
const extended = quote({ plan: 'lite', cycle: 'month', addons: ['people', 'work', 'voice'] })!;
const extraPeople = extended.members - PLANS.lite.members;
const extraRooms = extended.rooms - PLANS.lite.rooms;

export function addonName(id: Addon) {
  return names[id];
}

export function period(cycle: Cycle) {
  return cycle === 'month' ? t('เดือน', 'month') : t('ปี', 'year');
}

export function offerName(offer: Offer) {
  return [PLANS[offer.plan].name, ...offer.addons.map(addonName)].join(' + ');
}

export function addonDescription(id: Addon) {
  switch (id) {
    case 'people':
      return t(
        `เพิ่ม ${extraPeople} คน รวม ${extended.members} คนต่อบ้าน`,
        `+${extraPeople} members, ${extended.members} total per house.`,
      );
    case 'work':
      return t(
        `เพิ่ม ${extraRooms} ห้องโครงการ รวม ${extended.rooms} ห้อง พร้อมคลังความรู้ ปฏิทิน รับเรื่องและตรวจรุ่น`,
        `+${extraRooms} project rooms (${extended.rooms} total), knowledge, calendars, support and releases.`,
      );
    case 'connect':
      return t(
        'ติดตามงานจาก Trello และ GitHub ยืนยันก่อนส่งสรุปเข้า Slack หรือ LINE',
        'Track Trello and GitHub. Confirm posts to Slack or LINE.',
      );
    case 'voice':
      return t(
        `ถอดเสียงไทยบนคลาวด์ ${extended.minutes} นาที/เดือนต่อบ้าน คุยเสียงได้ทุกแพ็กเกจ`,
        `Thai cloud transcription, ${extended.minutes} min/month per house. Voice chat on all plans.`,
      );
    case 'insights':
      return t(
        'ใช้ AI ค้นความรู้ ดูภาระงาน รายงาน เวลาและงบ ต้องมี Connect เพื่อตั้งกฎแจ้งเตือน',
        'AI, search, workload, reports, time and cost. Alerts need Connect.',
      );
  }
}

export function baht(amount: number) {
  const n = amount.toLocaleString('en-US');
  return t(`${n} บาท`, `฿${n}`);
}

import type { HouseSession } from '../lib/house';
import { lastVisit } from './SocialNotices';

/** What is new for the social activities since this device last visited the house (also used by "เรื่องที่พลาด"). */
export function socialNews(house: HouseSession) {
  const since = lastVisit(house);
  const { gifts, album, capsules, polls, votes = [] } = house.social.value;
  return [
    { tab: 'gifts', title: 'ของฝากรอเปิด', count: gifts.filter((g) => g.to === house.uid && !g.read).length },
    {
      tab: 'poll',
      title: 'โหวตใหม่',
      count: polls.filter((p) => p.at > since).length + votes.filter((x) => x.at > since).length,
    },
    { tab: 'photos', title: 'รูปหมู่ใหม่', count: album.filter((p) => p.at > since).length },
    { tab: 'capsules', title: 'แคปซูลที่เปิดแล้ว', count: capsules.filter((c) => c.opened && c.opens > since).length },
  ];
}

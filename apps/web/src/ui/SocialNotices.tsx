import { seatsNeeded } from '@tangwong/protocol';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { knownHouses, me } from '../lib/store';
import { storeGet, storeSet } from '../lib/util';
import '../styles/social-notices.css';

/** One timestamp per account and house on this device. Keep the previous visit stable across panel changes. */
const visits = new WeakMap<HouseSession, number>();
export function lastVisit(house: HouseSession) {
  const previous = visits.get(house);
  if (previous !== undefined) return previous;
  const time = storeGet<number>(`tw-visit-${house.uid}-${house.id}`, 0);
  const valid = Number.isFinite(time) && time > 0 && time < house.serverNow() ? time : 0;
  visits.set(house, valid);
  return valid;
}

interface Props {
  house: HouseSession;
  openTab: (tab: string) => void;
  enterTable?: (table: string) => void;
}
export function SocialNotices({ house, openTab, enterTable }: Props) {
  const { uid } = house;
  const since = lastVisit(house);
  const view = house.social.value;
  const [seen, setSeen] = useState<number[]>([]);
  const online = house.status.value === 'open';
  // A member may leave as soon as the connected badge appears. Persist the visit
  // and register pagehide in that same render, before the browser can navigate.
  useLayoutEffect(() => {
    if (!online) return;
    const record = () => {
      if (me.peek()?.uid === uid && knownHouses.peek().some((h) => h.id === house.id)) {
        storeSet(`tw-visit-${uid}-${house.id}`, house.serverNow());
      }
    };
    record();
    window.addEventListener('pagehide', record);
    document.addEventListener('visibilitychange', record);
    return () => {
      window.removeEventListener('pagehide', record);
      document.removeEventListener('visibilitychange', record);
      record();
    };
  }, [house, uid, online]);
  const now = house.serverNow();
  const invite = view.invites.find(
    (i) =>
      i.uid !== uid &&
      !seen.includes(i.id) &&
      i.until > now &&
      house.tables.value.some(
        (t) => t.table === i.table && !t.live && !t.players.some((p) => p.uid === uid) && seatsNeeded(i, t) > 0,
      ),
  );
  const table = invite && house.tables.value.find((t) => t.table === invite.table);
  const camera =
    view.camera && !seen.includes(view.camera.id) && !view.camera.people.some((p) => p.uid === uid)
      ? view.camera
      : null;
  const gift = view.gifts.find((g) => g.to === uid && !g.read && !seen.includes(g.id));
  const capsule = view.capsules.find((c) => c.opened && c.opens > since && !seen.includes(c.id));
  const notice =
    invite && table
      ? {
          id: invite.id,
          tab: 'quick',
          text: `${invite.name} ชวนเล่น ${table.name} · ขาดอีก ${seatsNeeded(invite, table)} คน`,
        }
      : camera
        ? { id: camera.id, tab: 'photos', text: `${camera.name} ตั้งกล้องแล้ว มาเข้ากล้องกัน` }
        : gift
          ? { id: gift.id, tab: 'gifts', text: 'มีของฝากใหม่รอคุณอยู่' }
          : capsule
            ? { id: capsule.id, tab: 'capsules', text: 'ถึงเวลาเปิดแคปซูลแล้ว' }
            : null;
  const id = notice?.id;
  useEffect(() => {
    if (id === undefined || !online) return;
    const timer = setTimeout(() => setSeen((before) => [...before, id]), 18_000);
    return () => clearTimeout(timer);
  }, [id, online]);
  if (!notice || !online) return null;
  const dismiss = () => setSeen((before) => [...before, notice.id]);
  return (
    <div class="social-notice" role="status">
      <span>{notice.text}</span>
      <button
        type="button"
        class="btn sm primary"
        onClick={() => {
          dismiss();
          if (invite && enterTable) enterTable(invite.table);
          else openTab(notice.tab);
        }}
      >
        {invite && enterTable ? 'เข้าวงเลย' : 'เปิดดู'}
      </button>
      <button type="button" aria-label="ปิดการแจ้งกิจกรรม" onClick={dismiss}>
        ×
      </button>
    </div>
  );
}

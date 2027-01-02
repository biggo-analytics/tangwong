import type { EventTargetRef } from '@tangwong/protocol';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { GuestInvite } from './GuestInvite';

/** Member links describe a location. Never forward an invitation or other parameters in the current address. */
export function destinationUrl(house: string, target: EventTargetRef | { event: number }) {
  const query = new URLSearchParams();
  if ('event' in target) query.set('event', String(target.event));
  else if ('meet' in target) query.set('meet', target.meet);
  else query.set('table', target.table);
  return `${location.origin}/h/${house}?${query}`;
}

/** LINE's app scheme redirects desktop browsers to its home page. Keep the same text in its web share form. */
export function eventShare(text: string) {
  const mobile =
    /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return (
    (mobile ? 'https://line.me/R/share?text=' : 'https://social-plugins.line.me/lineit/share?url=&text=') +
    encodeURIComponent(text)
  );
}

export async function copyMemberLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast('คัดลอกลิงก์สำหรับสมาชิกแล้ว');
  } catch {
    window.prompt('คัดลอกลิงก์สำหรับสมาชิกบ้าน', url);
  }
}

export function DestinationLinks({ house, target }: { house: HouseSession; target: EventTargetRef }) {
  const url = destinationUrl(house.id, target);
  return (
    <div class="ev-acts">
      <button type="button" class="btn sm" onClick={() => void copyMemberLink(url)}>
        คัดลอกลิงก์{'meet' in target ? 'ห้อง' : 'โต๊ะ'}สำหรับสมาชิก
      </button>
      <GuestInvite house={house} target={target} />
    </div>
  );
}

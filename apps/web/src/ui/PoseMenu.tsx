// The "ท่าทาง" row under the emotions: eleven poses (phone, book, lift, pick up, gift, sleep and the five farm ones) held until you walk.
import { POSES, type Pose } from '@tangwong/protocol';
import * as A from '../art/art.js';
import { POSE_DEFS, POSE_ICONS } from '../art/poses';

/** The short Thai names under the icons (the full names are in the tooltip). */
const SHORT: Record<Pose, string> = {
  phone: 'มือถือ',
  read: 'หนังสือ',
  carry: 'ยกของ',
  pickup: 'ก้มหยิบ',
  gift: 'ของขวัญ',
  sleep: 'นอน',
  water: 'รดน้ำ',
  dig: 'ขุดดิน',
  chop: 'ฟันไม้',
  harvest: 'เก็บผัก',
  fish: 'ตกปลา',
  sip: 'กิน',
};

export function PoseRow({ cur, onPick }: { cur: '' | Pose; onPick: (p: Pose) => void }) {
  return (
    <>
      <h3 class="pose-h">ท่าทาง</h3>
      <div class="line pose-row">
        {POSES.filter((p) => !POSE_DEFS[p].farm && !POSE_DEFS[p].sip).map((p) => (
          <button
            type="button"
            key={p}
            class={cur === p ? 'cur' : ''}
            data-pose={p}
            aria-label={POSE_DEFS[p].th}
            aria-pressed={cur === p}
            title={`${POSE_DEFS[p].th} (ค้างไว้จนกว่าจะเดิน)`}
            onClick={() => onPick(p)}
          >
            <span
              class="ico"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: A.svgRows(POSE_ICONS[p].rows, POSE_ICONS[p].pal) }}
            />
            {SHORT[p]}
          </button>
        ))}
      </div>
    </>
  );
}

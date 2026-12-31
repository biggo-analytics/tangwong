import {
  type GoneRoom,
  LAYOUT_REASON_TH,
  type LayoutReason,
  MAX_DECOR,
  MAX_ROOMS,
  plateText,
  type TileRect,
} from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { builderRules } from '../world/builder-rules';
import '../styles/gone-rooms.css';

/** Where the words about building something new would mislead somebody who wants a deleted room back. */
const WHY: Partial<Record<LayoutReason, string>> = {
  overlap: 'ที่เดิมมีห้องอื่นแล้ว',
  no_land: 'ที่ดินตรงนั้นถูกลบไปแล้ว',
  has_decor: 'มีของวางอยู่ที่เดิม',
  decor_limit: `ของแต่งบ้านจะเกิน ${MAX_DECOR} ชิ้น`,
  limit: `บ้านมีครบ ${MAX_ROOMS} ห้องแล้ว`,
  missing: 'ห้องนี้กู้คืนไปแล้ว',
};
export const whyNotBack = (reason: string) =>
  WHY[reason as LayoutReason] ?? LAYOUT_REASON_TH[reason as LayoutReason] ?? 'กู้คืนห้องนี้ไม่ได้';

/** A deleted room as the list shows it. `why`: it cannot come back as things are now. */
export type GoneRow = GoneRoom & { why?: string };

/**
 * The deleted rooms that still have time, those that can come back first. Whether one can is worked out with the rule the
 * house uses itself, so it follows what is built and placed meanwhile.
 */
export function goneRows(
  house: Pick<HouseSession, 'roomsGone' | 'layout' | 'homeDecor' | 'serverNow'>,
  checkRoom = builderRules().checkRoom,
): GoneRow[] {
  const now = house.serverNow();
  const layout = house.layout.value;
  const here = house.homeDecor.value.map((d) => ({ x: d.x, y: d.y }));
  const why = (r: TileRect & { pieces: number }) => {
    const c = checkRoom(layout, r, here);
    if (!c.ok) return whyNotBack(c.reason);
    return here.length + r.pieces > MAX_DECOR ? whyNotBack('decor_limit') : undefined;
  };
  return house.roomsGone.value
    .filter((r) => r.until > now && !layout.rooms.some((q) => q.id === r.id))
    .map((r) => {
      const no = why(r);
      return no ? { ...r, why: no } : r;
    })
    .sort((a, b) => Number('why' in a) - Number('why' in b));
}

/** Hours, and minutes for the last hour and a half. */
export function timeLeft(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000));
  return min < 90 ? `${min} นาที` : `${Math.round(min / 60)} ชม.`;
}

/** The list stays short until it is asked for: taking a whole plan back deletes many rooms at once. */
const SHORT = 4;

/** The rooms deleted in the last day, in the card of the ลบ tool, each with a button that brings it back whole. */
export function GoneRooms({ house, onBack }: { house: HouseSession; onBack: (id: number) => void }) {
  const [all, setAll] = useState(false);
  // the one on its way back: whatever the house answers, a new list follows
  const [busy, setBusy] = useState(0);
  const list = house.roomsGone.value;
  useEffect(() => setBusy(0), [list]);
  // the time that is left goes on while the card stays open
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  // ลบ is the last card of the panel: opened with this list, it would stay below what can be seen
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.closest('.build-row')?.scrollIntoView?.({ block: 'nearest' }), []);
  const rows = goneRows(house);
  if (!rows.length) return null;
  return (
    <section ref={box} class="build-gone" aria-label="ห้องที่ลบไปแล้ว">
      <h3>ห้องที่ลบไปแล้ว</h3>
      <ul>
        {(all ? rows : rows.slice(0, SHORT)).map((r) => {
          const name = r.owner ? plateText(r) : r.name || `ห้อง ${r.id}`;
          return (
            <li key={r.id} data-gone={r.id}>
              <span>
                <b>{name}</b>
                <small>
                  {r.pieces > 0 && (
                    <>
                      <span>ของข้างใน {r.pieces} ชิ้น</span> ·{' '}
                    </>
                  )}
                  <span>เหลือ {timeLeft(r.until - house.serverNow())}</span>
                </small>
                {r.why && <small class="no">ตอนนี้ยังไม่ได้ {r.why}</small>}
              </span>
              <button
                type="button"
                class="btn xs"
                disabled={!!r.why || busy !== 0}
                aria-label={`กู้คืน ${name}`}
                onClick={() => {
                  setBusy(r.id);
                  onBack(r.id);
                }}
              >
                {busy === r.id ? 'กำลังกู้คืน…' : 'กู้คืน'}
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > SHORT && (
        <button type="button" class="btn xs" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'ย่อรายการ' : `ดูอีก ${rows.length - SHORT} ห้อง`}
        </button>
      )}
    </section>
  );
}

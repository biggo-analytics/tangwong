import { useState } from 'preact/hooks';
import { toast } from '../lib/store';
import type { World } from '../world/engine';
import '../styles/walkway.css';

/** "2 doors and 3 seats", in the words of the warning. */
const what = ({ doors, seats }: { doors: number; seats: number }) =>
  [doors ? `ประตู ${doors} บาน` : '', seats ? `ที่นั่ง ${seats} ที่` : ''].filter(Boolean).join(' และ ');

/** After a drop that closed a way: what can no longer be reached, and the choice to move the piece or to leave it. */
export function WalkwayCard({ world }: { world: World }) {
  const w = world.walk?.warning.value;
  const [busy, setBusy] = useState(false);
  if (!w) return null;
  const fix = async () => {
    setBusy(true);
    try {
      toast((await world.walk.moveAway()) ? 'ย้ายให้แล้ว' : 'ไม่มีที่ว่างใกล้ ๆ ลองย้ายเอง');
    } catch {
      toast('ย้ายให้ไม่ได้ ลองย้ายเอง');
    }
    setBusy(false);
  };
  return (
    <div class="walk-card" data-walk-card>
      <div class="walk-msg" role="status">
        <span class="walk-ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M12 4l9 16H3zM12 10v4.5M12 17.3h.01" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        <div>
          <b>ตรงนี้ปิดทางเดิน</b>
          <span>เดินไม่ถึง{what(w)} จะย้ายหรือปล่อยไว้ก็ได้</span>
        </div>
      </div>
      <div class="walk-buttons">
        <button type="button" class="btn primary" disabled={busy} onClick={fix}>
          ย้ายไปที่ว่างใกล้สุด
        </button>
        <button
          type="button"
          class="btn"
          onClick={() => {
            world.walk.clear();
            toast('ปล่อยไว้แบบนี้');
          }}
        >
          ปล่อยไว้
        </button>
      </div>
    </div>
  );
}

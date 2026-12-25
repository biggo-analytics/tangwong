import '../styles/away-card.css';
import type { AwayRow, AwayTarget } from '../lib/away';
import { Icon, Modal } from './common';

/** "ระหว่างที่คุณไม่อยู่": the rows of what happened since this device last left; a tap goes to the thing. */
export function AwayCard({
  rows,
  ago,
  sheet,
  onGo,
  onClose,
}: {
  rows: AwayRow[];
  /** "เมื่อวาน 18:20 · 14 ชั่วโมงก่อน" */
  ago: string;
  sheet: boolean;
  onGo: (t: AwayTarget) => void;
  onClose: () => void;
}) {
  return (
    <Modal open size="sm" sheet={sheet} icon="clock" title="ระหว่างที่คุณไม่อยู่" sub={`ตั้งแต่ ${ago}`} onClose={onClose}>
      <div class="aw">
        {rows.map((r) => {
          const body = (
            <>
              <span class={`bp-ic t-${r.tone}`}>
                <Icon name={r.icon} />
              </span>
              <span class="bp-t">
                <b>{r.title}</b>
                {r.sub && <small>{r.sub}</small>}
              </span>
              {r.target && <Icon name="chev" />}
            </>
          );
          const target = r.target;
          return target ? (
            <button
              type="button"
              key={r.key}
              class="aw-row"
              onClick={() => {
                onClose();
                onGo(target);
              }}
            >
              {body}
            </button>
          ) : (
            <div key={r.key} class="aw-row">
              {body}
            </div>
          );
        })}
        <div class="aw-foot">
          <span>ดูอีกทีได้ที่กระดิ่ง</span>
          <button type="button" class="btn primary" onClick={onClose}>
            ดูทีหลัง
          </button>
        </div>
      </div>
    </Modal>
  );
}

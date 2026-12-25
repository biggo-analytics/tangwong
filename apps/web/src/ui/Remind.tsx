import { bangkokClock, dayKey, thaiDay } from '@tangwong/meeting';
import { REMIND_MAX_AHEAD_MS, type Reminder } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { plain } from '../lib/markdown';
import { customRemind, remindChoices, thaiInput } from '../lib/remind';
import { Modal } from './common';

export const remindWhen = (at: number) => `${thaiDay(dayKey(at))} ${bangkokClock(at)} น.`;

export function RemindDialog({ onPick, onClose }: { onPick: (at: number) => void; onClose: () => void }) {
  const [now] = useState(() => Date.now());
  const [value, set] = useState('');
  const [error, fail] = useState('');
  return (
    <Modal open onClose={onClose} title="เตือนฉันทีหลัง" icon="bell" size="sm">
      <div class="fwd">
        <div class="fwd-list">
          {remindChoices(now).map((c) => (
            <button type="button" key={c.label} class="citem" onClick={() => onPick(c.at)}>
              <span class="ctx">
                <b>{c.label}</b>
                <small>{remindWhen(c.at)}</small>
              </span>
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const at = customRemind(value, Date.now());
            if (typeof at === 'string') fail(at);
            else onPick(at);
          }}
        >
          <label>
            เลือกเวลา (เวลาไทย)
            <input
              type="datetime-local"
              value={value}
              min={thaiInput(now)}
              max={thaiInput(now + REMIND_MAX_AHEAD_MS)}
              required
              onInput={(e) => {
                set((e.target as HTMLInputElement).value);
                fail('');
              }}
            />
          </label>
          <button type="submit" class="btn sm primary">
            ตั้งเตือน
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      </div>
    </Modal>
  );
}

/** The "เตือนไว้" page of the bell. */
export function RemindList({ house, onGo }: { house: HouseSession; onGo: (r: Reminder) => void }) {
  const items = house.reminds.value;
  return (
    <ul class="bp-list">
      {items.map((r) => (
        <li key={r.id} class="rm-row">
          <button type="button" class="bp-item" disabled={!r.msg} onClick={() => onGo(r)}>
            <span class="bp-t">
              <b>เตือน {remindWhen(r.at)}</b>
              <small>{r.msg ? `${r.msg.name}: ${plain(r.msg.text).slice(0, 80)}` : 'ข้อความถูกลบหรือดูไม่ได้แล้ว'}</small>
            </span>
          </button>
          <button type="button" class="btn sm" onClick={() => house.send({ t: 'remind.cancel', id: r.id })}>
            ยกเลิก
          </button>
        </li>
      ))}
      {!items.length && <li class="bp-empty">ยังไม่ได้ตั้งเตือน กดเมนูที่ข้อความแล้วเลือก "เตือนฉันทีหลัง"</li>}
    </ul>
  );
}

import { type DndChoice, dndActive, dndEnd } from '@tangwong/protocol';
import { useEffect } from 'preact/hooks';
import { dndBarText, dndClock, dndUntil } from '../lib/dnd';
import type { HouseSession } from '../lib/house';
import { t } from '../lib/i18n';
import '../styles/dnd.css';
import { Icon } from './common';

const CHOICES: [DndChoice, string, string][] = [
  ['30m', '30 นาที', '30 min'],
  ['1h', '1 ชั่วโมง', '1 hour'],
  ['morning', 'ถึงพรุ่งนี้เช้า', 'Until morning'],
  ['forever', 'จนกว่าจะปิด', 'Until I turn it off'],
];

/** Ticks once a minute while do-not-disturb is on, so the countdown and the end are noticed. */
function useDndClock() {
  const on = dndActive(dndUntil.value, dndClock.value) > 0;
  useEffect(() => {
    if (!on) return;
    dndClock.value = Date.now();
    const id = setInterval(() => (dndClock.value = Date.now()), 20_000);
    return () => clearInterval(id);
  }, [on]);
  return on;
}

/** The "ห้ามรบกวน" part of the status menu: pick how long, or turn it off. */
export function DndMenu(p: { house: HouseSession; onDone: () => void }) {
  const on = useDndClock();
  const set = (until: number) => p.house.send({ t: 'dnd', until });
  return (
    <div class="dnd-menu">
      <button
        type="button"
        class={on ? 'cur' : ''}
        aria-pressed={on}
        onClick={() => {
          if (on) {
            set(0);
            p.onDone();
          }
        }}
        aria-label={on ? t('ปิดห้ามรบกวน', 'Turn off do not disturb') : t('ห้ามรบกวน', 'Do not disturb')}
      >
        <Icon name="moon" /> <b>{t('ห้ามรบกวน', 'Do not disturb')}</b>
        {on && <Icon name="check" />}
      </button>
      <fieldset class="dnd-dur">
        <legend class="sr-only">{t('ห้ามรบกวนนานเท่าไร', 'How long')}</legend>
        {CHOICES.map(([id, th, en]) => (
          <button
            type="button"
            key={id}
            class="dnd-chip"
            onClick={() => {
              set(dndEnd(id, Date.now()));
              p.onDone();
            }}
          >
            {t(th, en)}
          </button>
        ))}
      </fieldset>
      <p class="dnd-hint">
        {t(
          'ไม่มีเสียงเรียก คำชวน และแจ้งเตือนเด้ง เรื่องใหม่ยังอยู่ในกระดิ่ง',
          'No rings, invitations or pop-up alerts. New things still wait in the bell.',
        )}
      </p>
    </div>
  );
}

/** "ห้ามรบกวน · เหลือ 52 นาที" at the top while it is on, with a button to turn it off. */
export function DndBar(p: { house: HouseSession }) {
  const on = useDndClock();
  if (!on) return null;
  return (
    <div class="dndbar" role="status">
      <Icon name="moon" />
      <span>{dndBarText(dndUntil.value, dndClock.value)}</span>
      <button type="button" onClick={() => p.house.send({ t: 'dnd', until: 0 })}>
        {t('ปิด', 'Turn off')}
      </button>
    </div>
  );
}

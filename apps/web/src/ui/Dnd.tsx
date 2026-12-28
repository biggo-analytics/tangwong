import { type DndChoice, dndActive, dndEnd, dndMinutesLeft } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { dndBarText, dndClock, dndUntil } from '../lib/dnd';
import type { HouseSession } from '../lib/house';
import { t } from '../lib/i18n';
import { storeGet, storeSet } from '../lib/util';
import '../styles/dnd.css';
import { Icon, useOutsideClose } from './common';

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

const CHOICE_KEY = 'tw-dnd-choice';
const choiceIds = CHOICES.map(([id]) => id);
/** The length picked last on this browser (the house keeps only the end time), so the list can tick it. */
const lastChoice = (): DndChoice => {
  const saved = storeGet<string>(CHOICE_KEY, '1h');
  return (choiceIds as string[]).includes(saved) ? (saved as DndChoice) : '1h';
};

/** The "ห้ามรบกวน" part of the status menu: a switch (on starts one hour), and a row to change how long. */
export function DndMenu(p: { house: HouseSession; onDone: () => void }) {
  const on = useDndClock();
  const [pick, setPick] = useState(false);
  const [choice, setChoice] = useState<DndChoice>(lastChoice);
  useOutsideClose(pick, () => setPick(false), '.sp-narrow, .sp-dur');
  const set = (until: number) => p.house.send({ t: 'dnd', until });
  const left =
    dndUntil.value >= 4_102_444_800_000
      ? t('จนกว่าจะปิด', 'Until I turn it off')
      : t(
          `เหลือ ${dndMinutesLeft(dndUntil.value, dndClock.value)} นาที`,
          `${dndMinutesLeft(dndUntil.value, dndClock.value)} min left`,
        );
  const choose = (id: DndChoice) => {
    storeSet(CHOICE_KEY, id);
    setChoice(id);
    set(dndEnd(id, Date.now()));
    setPick(false);
    p.onDone();
  };
  return (
    <div class="dnd-menu">
      <button
        type="button"
        class="sp-row"
        role="switch"
        aria-checked={on}
        aria-label={t('ห้ามรบกวน', 'Do not disturb')}
        onClick={() => {
          if (on) {
            set(0);
            setPick(false);
            p.onDone();
          } else {
            // on starts one hour at once; "นานแค่ไหน" changes it
            storeSet(CHOICE_KEY, '1h');
            setChoice('1h');
            set(dndEnd('1h', Date.now()));
          }
        }}
      >
        <span class="sp-ic">
          <Icon name="moon" />
        </span>
        <span class="sp-t">
          {t('ห้ามรบกวน', 'Do not disturb')}
          <small>
            {t(
              'งดเสียงเรียก คำชวน และป๊อปอัป ดูแจ้งเตือนได้ที่กระดิ่ง',
              'Silence calls, invitations and pop-ups. Check the bell for notifications.',
            )}
          </small>
        </span>
        <span class="sp-sw" aria-hidden="true" />
      </button>
      {on && (
        <div class="sp-anchor">
          <button
            type="button"
            class="sp-row sp-sub sp-dur"
            aria-haspopup="menu"
            aria-expanded={pick}
            onClick={() => setPick(!pick)}
          >
            <span class="sp-t">{t('นานแค่ไหน', 'How long')}</span>
            <span class="sp-end">
              {left}
              <Icon name="chev" />
            </span>
          </button>
          {pick && (
            <fieldset
              class="sp-menu sp-down sp-narrow"
              onKeyDown={(ev) => {
                if (ev.key === 'Escape') {
                  ev.stopPropagation();
                  setPick(false);
                }
              }}
            >
              <legend class="sr-only">{t('ห้ามรบกวนนานเท่าไร', 'How long')}</legend>
              {CHOICES.map(([id, th, en]) => (
                <button
                  type="button"
                  key={id}
                  class={`sp-opt dnd-chip${id === choice ? ' cur' : ''}`}
                  aria-pressed={id === choice}
                  onClick={() => choose(id)}
                >
                  {t(th, en)}
                  {id === choice && <Icon name="check" />}
                </button>
              ))}
            </fieldset>
          )}
        </div>
      )}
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

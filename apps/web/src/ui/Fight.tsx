import type { HouseFight } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { dndOn } from '../lib/dnd';
import type { HouseSession } from '../lib/house';
import { t } from '../lib/i18n';
import { toast } from '../lib/store';
import '../styles/fight.css';
import type { World } from '../world/engine';
import { Icon } from './common';

/** What the switch says under its name: where I can fight, or why it is paused. */
export function fightNote(house: HouseFight | undefined, dnd: boolean): string {
  if (dnd) return t('พักไว้จนกว่าจะปิดห้ามรบกวน', 'Paused until Do not disturb is off');
  const { meet, work } = house ?? {};
  if (meet && work) return t('ตีและโดนตีได้ทั้งบ้าน', 'Hit and be hit anywhere in the house');
  if (meet) return t('ตีและโดนตีได้ ยกเว้นห้องทำงาน', 'Hit and be hit, except in work rooms');
  if (work) return t('ตีและโดนตีได้ ยกเว้นห้องประชุม', 'Hit and be hit, except in meeting rooms');
  return t('ตีและโดนตีได้ ยกเว้นห้องประชุมและห้องทำงาน', 'Hit and be hit, except in meeting and work rooms');
}

/** My own switch in the status menu, under "ห้ามรบกวน". Gone while the house has fighting off. */
export function FightSwitch({ house }: { house: HouseSession }) {
  const rules = house.house.value?.fight;
  if (rules?.off) return null;
  const on = !!house.fightMe.value;
  return (
    <button
      type="button"
      class="sp-row"
      role="switch"
      aria-checked={on}
      aria-label={t('เปิดโหมดต่อสู้', 'Fight mode')}
      onClick={() => house.send({ t: 'fight.set', on: !on })}
    >
      <span class="sp-ic">
        <Icon name="pillow" />
      </span>
      <span class="sp-t">
        {t('เปิดโหมดต่อสู้', 'Fight mode')}
        <small>{fightNote(rules, dndOn())}</small>
      </span>
      <span class="sp-sw" aria-hidden="true" />
    </button>
  );
}

/** The hit button: there only when I can hit, and counting down while I lie on the ground. */
export function FightButton({ world }: { world: World | null }) {
  const down = world?.fightDown.value ?? 0;
  if (!world || (!down && !world.canHit.value)) return null;
  return (
    <button
      type="button"
      class="fight-hit px"
      disabled={!!down}
      // a finger hits as it lands, also while the other one holds the joystick; the keyboard comes as a click
      onPointerDown={(e) => {
        e.preventDefault();
        world.hit();
      }}
      onClick={(e) => {
        if (!e.detail) world.hit();
      }}
    >
      {down ? (
        <>
          <b>{down}</b>
          <span>{t('กำลังลุก', 'Getting up')}</span>
        </>
      ) : (
        <>
          <Icon name="hand" />
          <span>{t('ต่อย', 'Punch')}</span>
          <kbd>F</kbd>
        </>
      )}
    </button>
  );
}

/** "ต่อสู้" in the house settings, for the owner and co-owners. */
export function FightSettings(p: { rules: HouseFight | undefined; houseId: string; online: boolean }) {
  const [busy, setBusy] = useState(false);
  const set = async (change: { on?: boolean; meet?: boolean; work?: boolean }) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.setHouseFight(p.houseId, change);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const on = !p.rules?.off;
  const room = (on: boolean) =>
    on ? t('ตีกันในห้องนี้ได้', 'Fighting is allowed here') : t('ตีกันในห้องนี้ไม่ได้', 'No fighting here');
  const rows = [
    {
      key: 'on',
      name: t('ให้ตีกันเล่นในบ้านนี้', 'Allow play fighting in this house'),
      note: on
        ? t('แต่ละคนยังต้องเปิดโหมดต่อสู้ของตัวเอง', 'Each person still switches their own fight mode on')
        : t('ปิดแล้วไม่มีใครตีใครได้', 'Nobody can hit anybody'),
      checked: on,
      change: { on: !on },
      locked: false,
    },
    {
      key: 'meet',
      name: t('ห้องประชุม', 'Meeting rooms'),
      note: room(!!p.rules?.meet),
      checked: !!p.rules?.meet,
      change: { meet: !p.rules?.meet },
      locked: !on,
    },
    {
      key: 'work',
      name: t('ห้องทำงาน', 'Work rooms'),
      note: room(!!p.rules?.work),
      checked: !!p.rules?.work,
      change: { work: !p.rules?.work },
      locked: !on,
    },
  ];
  return (
    <div class="fight-set">
      <h3>{t('ต่อสู้', 'Fighting')}</h3>
      <div class="fight-rows">
        {rows.map((r) => (
          <button
            key={r.key}
            type="button"
            role="switch"
            aria-checked={r.checked}
            aria-label={r.name}
            disabled={busy || !p.online || r.locked}
            onClick={() => void set(r.change)}
          >
            <span>
              {r.name}
              <small>{r.note}</small>
            </span>
            <i aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

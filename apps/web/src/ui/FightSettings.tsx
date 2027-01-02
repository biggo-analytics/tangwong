import type { HouseFight } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { toast } from '../lib/store';
import { SettingsGroup, SwitchRow } from './HouseRows';

/** "การต่อสู้" in the house settings, for the owner and co-owners. */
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
      icon: 'hand',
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
      icon: 'chat',
      name: t('ห้องประชุม', 'Meeting rooms'),
      note: room(!!p.rules?.meet),
      checked: !!p.rules?.meet,
      change: { meet: !p.rules?.meet },
      locked: !on,
    },
    {
      key: 'work',
      icon: 'screen',
      name: t('ห้องทำงาน', 'Work rooms'),
      note: room(!!p.rules?.work),
      checked: !!p.rules?.work,
      change: { work: !p.rules?.work },
      locked: !on,
    },
  ];
  return (
    <div class="fight-set">
      <SettingsGroup title={t('การต่อสู้', 'Fighting')}>
        {rows.map((r) => (
          <SwitchRow
            key={r.key}
            icon={r.icon}
            name={r.name}
            note={r.note}
            checked={r.checked}
            disabled={busy || !p.online || r.locked}
            onClick={() => void set(r.change)}
          />
        ))}
      </SettingsGroup>
    </div>
  );
}

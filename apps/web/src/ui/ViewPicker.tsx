import { signal } from '@preact/signals';
import { t } from '../lib/i18n';
import { storeGet, storeSet } from '../lib/util';

export type HouseDisplay = 'map' | 'simple' | 'office';
const saved = storeGet<unknown>('tw-house-view', null);
export const houseDisplay = signal<HouseDisplay>(saved === 'simple' || saved === 'office' ? saved : 'map');

export function chooseDisplay(value: HouseDisplay) {
  houseDisplay.value = value;
  storeSet('tw-house-view', value);
}

export function ViewPicker({ disabled }: { disabled?: boolean }) {
  const label = t('มุมมองบ้าน', 'House view');
  return (
    <select
      class="view-picker"
      disabled={disabled}
      aria-label={label}
      title={disabled ? t('ปิดเครื่องมือแก้ไขก่อนสลับมุมมอง', 'Finish editing to switch views') : label}
      value={houseDisplay.value}
      onChange={(e) => {
        chooseDisplay(e.currentTarget.value as HouseDisplay);
        // Return movement keys to the world after a pointer selection.
        if (e.currentTarget.matches(':not(:focus-visible)')) e.currentTarget.blur();
      }}
    >
      <option value="map">{t('แผนที่ 2D', '2D map')}</option>
      <option value="simple">{t('แบบง่าย', 'Simple')}</option>
      <option value="office">{t('ออฟฟิศ 3D', '3D office')}</option>
    </select>
  );
}

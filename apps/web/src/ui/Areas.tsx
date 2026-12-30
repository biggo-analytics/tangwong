// The button of the house's areas (ADR 0053) in the top bar. Their window is AreaPanel.tsx.
import type { HouseSession } from '../lib/house';
import { Icon } from './common';
import '../styles/areas.css';

export function AreaButton(props: { house: HouseSession; owner: boolean; onOpen: () => void }) {
  const areas = props.house.areas.value;
  const here = areas.find((a) => a.id === props.house.area.value);
  // a house with no area shows the button to its owner only, who may add one: nothing to name yet, so the picture alone
  if (!areas.length && !props.owner) return null;
  const name = props.house.areaName(here ? here.id : 0);
  return (
    <button
      type="button"
      class="area-btn px"
      aria-label={areas.length ? `พื้นที่ของบ้าน ตอนนี้อยู่${name}` : 'พื้นที่ของบ้าน'}
      title={areas.length ? undefined : 'เพิ่มพื้นที่ข้างบ้าน'}
      onClick={props.onOpen}
    >
      <Icon name={here?.icon ?? 'house'} />
      {areas.length > 0 && <b>{name}</b>}
    </button>
  );
}

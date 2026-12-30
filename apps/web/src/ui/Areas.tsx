// The house's areas (ADR 0053): their button in the top bar and the fade between maps. The window is AreaPanel.tsx.
import type { AreaIcon } from '@tangwong/protocol';
import { AREA_STROKES } from '../art/area-icons';
import type { HouseSession } from '../lib/house';
import type { World } from '../world/engine';
import '../styles/areas.css';

export const AreaMark = ({ icon }: { icon: AreaIcon | 'home' }) => (
  <span class="ico" aria-hidden="true">
    <svg
      class="pxi"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={AREA_STROKES[icon]} />
    </svg>
  </span>
);

export const homeOf = (house: HouseSession) => house.homeName.value || 'ในบ้าน';

export function AreaButton(props: { house: HouseSession; owner: boolean; onOpen: () => void }) {
  const areas = props.house.areas.value;
  const here = areas.find((a) => a.id === props.house.area.value);
  // a house with no area shows the button to its owner only, who may add one: nothing to name yet, so the picture alone
  if (!areas.length && !props.owner) return null;
  const name = here?.name ?? homeOf(props.house);
  return (
    <button
      type="button"
      class="area-btn px"
      aria-label={areas.length ? `พื้นที่ของบ้าน ตอนนี้อยู่${name}` : 'พื้นที่ของบ้าน'}
      title={areas.length ? undefined : 'เพิ่มพื้นที่ข้างบ้าน'}
      onClick={props.onOpen}
    >
      <AreaMark icon={here?.icon ?? 'home'} />
      {areas.length > 0 && <b>{name}</b>}
    </button>
  );
}

export function AreaFade({ world }: { world: World | null }) {
  const fade = world?.areaFade.value;
  if (!fade) return null;
  return (
    // the key restarts the animation for the second half
    <div key={fade.going ? 'out' : 'in'} class={`area-fade ${fade.going ? 'out' : 'in'}`} role="status">
      <span>{fade.name}</span>
    </div>
  );
}

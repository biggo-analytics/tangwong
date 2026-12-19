import { houseDayStart } from '@tangwong/protocol';
import { activeFestival } from '@tangwong/protocol/festival';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { FestivalIcon, festivals } from './festival-art';
import { festivalDisplay } from './festival-state';
import { useHouseDay } from './Journal';
import '../styles/festival-layer.css';

/** Hanging ornaments sit at the edges of the map. No changes to camera, collision, decor or input. */
export function FestivalLayer({ house }: { house: HouseSession }) {
  const display = festivalDisplay.value;
  const today = useHouseDay(house, display !== 'off');
  const [hidden, hide] = useState(document.hidden);
  useEffect(() => {
    const update = () => hide(document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  const info = house.house.value;
  if (hidden || display === 'off' || !info?.festival) return null;
  const event = activeFestival(info.festival.mode, houseDayStart(today), info.created);
  if (!event) return null;
  const { id, phase, key } = event;
  const mask = info.festival.progress?.[key] ?? 0;
  const [sky, , sun, shade, trim, light] = festivals[id].colors;
  return (
    <div
      class="festival-layer"
      aria-hidden="true"
      data-theme-id={id}
      data-phase={phase}
      data-display={display}
      data-complete={mask === 7}
      style={{ '--sky': sky, '--sun': sun, '--shade': shade, '--trim': trim, '--light': light }}
    >
      {phase === 'during' && <div class="fest-lights" />}
      <div class="fest-charm">
        <FestivalIcon id={id} size={48} />
        <div class="fest-gems">
          {[1, 2, 4].map((bit) => (
            <i key={bit} class={mask & bit ? 'lit' : ''} />
          ))}
        </div>
      </div>
      {phase === 'during' && (
        <>
          <div class="fest-drift" />
          <div class="fest-drift far" />
        </>
      )}
    </div>
  );
}

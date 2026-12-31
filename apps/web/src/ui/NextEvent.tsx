import { GAME_LABELS } from '@tangwong/protocol';
import type { HouseSession } from '../lib/house';
import { clock, day, until } from '../lib/util';
import { useVisibleTick } from '../lib/visible-tick';

/** The next plan of the house on the map. Pressing it opens the window with all of them (Schedule.tsx). */
export function NextEvent({ house, onOpen }: { house: HouseSession; onOpen: () => void }) {
  const ev = house.events.value.find((e) => e.at > Date.now() - 30 * 60_000);
  useVisibleTick(ev ? 60_000 : null);
  if (!ev) return null;
  const yes = Object.values(ev.rsvp).filter((r) => r === 'yes').length;
  return (
    <button type="button" class="nextev px" onClick={onOpen}>
      <span class="ne-date">
        <small>{day(ev.at)}</small>
        <b>{clock(ev.at)}</b>
      </span>
      <span>
        <b class="ne-title">นัด{GAME_LABELS[ev.game]}</b>
        <small>
          {until(ev.at)} · มา {yes} คน
        </small>
      </span>
    </button>
  );
}

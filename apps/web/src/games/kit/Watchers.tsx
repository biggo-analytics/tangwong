import { DEFAULT_LOOK, type TableSummary } from '@tangwong/protocol';
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { me } from '../../lib/store';
import { Portrait } from '../../ui/common';
import { ensurePerson } from '../../world/people';
import type { TableVoice } from './types';

/** What the house screen gives every table header without each game passing it on: the roster (faces) and who talks. */
export const TableContext = createContext<{ house: HouseSession; voice: TableVoice } | null>(null);

/** How many faces the bar shows before it counts the rest as "+N". */
export const WATCHER_FACES = 3;

/**
 * "ดูอยู่": the people with this table open and no seat, never me. Up to three faces (a green ring while one talks)
 * and "+N" for the rest. Nothing is drawn when nobody watches.
 */
export function Watchers({ summary }: { summary: TableSummary | undefined }) {
  const ctx = useContext(TableContext);
  const self = me.value?.uid;
  const others = (summary?.watchers ?? []).filter((w) => w.uid !== self);
  if (others.length === 0) return null;
  const shown = others.slice(0, WATCHER_FACES);
  const label = `ดูอยู่ ${others.length} คน: ${others.map((w) => w.name).join(', ')}`;
  return (
    <span class="t-watch" role="img" aria-label={label} title={label}>
      {shown.map((w) => {
        const look = ctx?.house.roster.value.find((p) => p.uid === w.uid)?.look ?? DEFAULT_LOOK;
        const talking = ctx?.voice.stateOf(w.uid) === 'talk';
        return (
          <span key={w.uid} class={`t-w${talking ? ' talking' : ''}`} data-uid={w.uid}>
            <Portrait pid={ensurePerson(w.uid, w.name, look)} />
          </span>
        );
      })}
      {others.length > shown.length && <span class="t-more">+{others.length - shown.length}</span>}
    </span>
  );
}

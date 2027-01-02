import type { CalView } from '@tangwong/protocol';
import { CAL_ALSO } from '@tangwong/protocol/calendar';
import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';

/*
 * The days of the calendar as the house has them. A file of its own, because the calendar of a task board reads them too
 * (ADR 0058) and has no use for the forms and the words of the rest.
 */

/** Ranges that were loaded in this visit, so going back and forth shows them at once while they are asked for again. */
const kept = new Map<string, CalView>();
const KEPT_MAX = 12;
/** Several changes in a row are one question. */
const AFTER_CHANGE = 250;
/** So many times a second the days are asked for at once. A key that is held down goes faster: then where it stops is enough. */
const AT_ONCE = 10;
const TRY_AGAIN = 3000;
const count = (n: number) => n + 1;

/** What the house has between two days. It is asked for again when something changed, and after the line was lost. */
export function useView(house: HouseSession, from: string, to: string) {
  const key = `${house.id} ${from} ${to}`;
  const online = house.status.value === 'open';
  const moved = house.calMoved.value;
  const seen = useRef(moved);
  /** When the last of these questions came up, the newest first. */
  const steps = useRef<number[]>([]);
  const [tries, again] = useReducer(count, 0);
  const [, draw] = useReducer(count, 0);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!online) return;
    let live = true;
    const load = async () => {
      const answer = await house.ask<'cal'>({ t: 'cal', action: { op: 'view', from, to, also: [...CAL_ALSO] } });
      if (!live) return;
      if (answer?.is === 'view') {
        // the newest is last, and the oldest makes room
        kept.delete(key);
        kept.set(key, answer.view);
        for (const old of [...kept.keys()].slice(0, -KEPT_MAX)) kept.delete(old);
        setFailed('');
        draw(0);
      } else if (answer?.is === 'no' && answer.no === 'busy') timer = setTimeout(load, TRY_AGAIN);
      else setFailed(key);
    };
    const now = performance.now();
    const hurry = now - (steps.current[AT_ONCE - 1] ?? -1000) < 1000;
    steps.current = [now, ...steps.current].slice(0, AT_ONCE);
    let timer = setTimeout(load, hurry || seen.current !== moved ? AFTER_CHANGE : 0);
    seen.current = moved;
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, online, moved, tries]);
  const view = kept.get(key) ?? null;
  return { view, failed: !view && failed === key, again: () => again(0) };
}

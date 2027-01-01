import type { CalEntry } from '@tangwong/protocol';
import { calClock, calDay, calHours } from '@tangwong/protocol/calendar-words';
import { Icon } from '../common';
import { daysText, endOf, iconOf, isDue, kindName, labelOf, layerOf, openOf } from './look';
import { type Anchor, anchorOf } from './Pop';

export type OnEntry = (e: CalEntry, at: Anchor) => void;

/** How an entry stands: mine to answer, turned down, not agreed to yet, done, or somebody else's that is only "taken". */
export const stateOf = (e: CalEntry): string =>
  [e.my && `my-${e.my}`, e.wait && 'my-ask', e.done && 'done', e.busy && 'busy'].filter(Boolean).join(' ');

/** The sign before a title that says more than the colour does. */
export function Sign({ e }: { e: CalEntry }) {
  if (e.done) return <Icon name="check" />;
  if (e.closed) return <Icon name="lock" />;
  if (e.k === 'holiday' || e.k === 'leave' || e.k === 'day' || isDue(e) || e.k === 'plan' || e.k === 'sprint')
    return <Icon name={iconOf(e)} />;
  return null;
}

/** An entry as a row of a list, with its time in front, or its date where the list is not one of a day. */
export function Row({ e, day, onOpen, dated }: { e: CalEntry; day: string; onOpen: OnEntry; dated?: boolean }) {
  const due = isDue(e);
  const time = dated
    ? calDay(e.day)
    : e.t1 === undefined
      ? endOf(e) === e.day && (due ? 'สิ้นวัน' : 'ทั้งวัน')
      : `${due ? 'ก่อน ' : ''}${calClock(e.t1)}`;
  const sub = [
    e.t1 !== undefined && !due && calHours(e.t1, e.mins ?? 0),
    e.day !== endOf(e) && daysText(e.day, endOf(e)),
    ...(dated
      ? []
      : [
          e.k !== 'leave' && e.k !== 'holiday' && kindName(e),
          e.board,
          e.list,
          e.place,
          e.all ? 'ทั้งบ้าน' : e.who && e.who.length > 1 && `${e.who.length} คน`,
        ]),
  ].filter(Boolean);
  return (
    <li>
      <button
        type="button"
        class={`cal-row ${stateOf(e)}`}
        data-l={layerOf(e)}
        aria-label={labelOf(e)}
        onClick={(ev) => onOpen(e, anchorOf(ev.currentTarget))}
      >
        <time>{time || (day === e.day ? 'เริ่ม' : 'ต่อเนื่อง')}</time>
        <i class="cal-edge" />
        <span class="cal-rowt">
          <b>
            <Sign e={e} />
            <span>{e.title}</span>
          </b>
          {sub.length > 0 && <small>{sub.join(' · ')}</small>}
        </span>
        {!dated && openOf(e) && <em>{openOf(e)}</em>}
      </button>
    </li>
  );
}

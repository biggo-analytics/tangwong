import type { CalEntry } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../common';
import { dayNumber, firstOfMonth, longDay, monthGrid, monthTitle, WEEKDAYS_NARROW } from '../tasks/views/dates';
import { type OnEntry, Row } from './Bits';
import { asksMe, keyOf, LAYERS, layerOf, look, setLook } from './look';
import { type GridProps, offClass } from './Month';

/** The most questions that stand here: the rest are in the calendar. */
const ASKS_MAX = 4;

/** Beside the calendar: a small month to jump with, what waits for my answer, and what is shown. */
export function Side(
  p: Pick<GridProps, 'rows' | 'day' | 'now' | 'off' | 'week' | 'onDay'> & {
    onEntry: OnEntry;
    onFind: () => void;
    onTools: () => void;
  },
) {
  const [month, setMonth] = useState(p.day);
  useEffect(() => setMonth(p.day), [p.day]);
  const { off, mine } = look.value;
  const count = (id: string) => p.rows.filter((e: CalEntry) => layerOf(e) === id).length;
  // something that repeats is one question, at the first time it comes; leave can be asked for afterwards
  const waits = p.rows.filter((e) => asksMe(e) && (e.wait || e.day >= p.now));
  const asks = waits.filter((e, i) => waits.findIndex((x) => x.k === e.k && x.id === e.id) === i);
  return (
    <div class="cal-side">
      <section class="cal-mini" aria-label="เลือกวัน">
        <header>
          <b>{monthTitle(month)}</b>
          <button
            type="button"
            class="icon-btn flip"
            aria-label="เดือนก่อน"
            onClick={() => setMonth(firstOfMonth(month, -1))}
          >
            <Icon name="chev" />
          </button>
          <button type="button" class="icon-btn" aria-label="เดือนถัดไป" onClick={() => setMonth(firstOfMonth(month, 1))}>
            <Icon name="chev" />
          </button>
        </header>
        <div class="cal-minig">
          {WEEKDAYS_NARROW.map((name) => (
            <i key={name}>{name}</i>
          ))}
          {monthGrid(month)
            .flat()
            .map((d) => (
              <button
                type="button"
                key={d}
                class={`${d === p.now ? 'today' : ''}${d.slice(0, 7) === month.slice(0, 7) ? '' : ' out'}${offClass(d, p)}`}
                title={p.off.get(d)}
                aria-label={[longDay(d, p.now), p.off.get(d)].filter(Boolean).join(', ')}
                aria-pressed={d === p.day}
                onClick={() => p.onDay(d)}
              >
                {dayNumber(d)}
              </button>
            ))}
        </div>
      </section>
      {asks.length > 0 && (
        <section>
          <h3>
            รอคุณตอบ <em>{asks.length}</em>
          </h3>
          <ul>
            {asks.slice(0, ASKS_MAX).map((e) => (
              <Row key={keyOf(e)} e={e} day={e.day} onOpen={p.onEntry} dated />
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3>แสดงในปฏิทิน</h3>
        {LAYERS.map(({ id, name, icon }) => (
          <label class="cal-layer" key={id} data-l={id}>
            <input
              type="checkbox"
              checked={!off.includes(id)}
              onChange={() => setLook({ off: off.includes(id) ? off.filter((x) => x !== id) : [...off, id] })}
            />
            <Icon name={icon} />
            <span>{name}</span>
            <small>{count(id) || ''}</small>
          </label>
        ))}
        <label class="cal-layer cal-mine">
          <span>
            เฉพาะของฉัน
            <small>นัด งาน และวันลาของฉัน กับวันของทั้งบ้าน</small>
          </span>
          <input type="checkbox" class="tg" checked={mine} onChange={() => setLook({ mine: !mine })} />
        </label>
      </section>
      <section class="cal-tools">
        <button type="button" onClick={p.onFind}>
          <Icon name="friends" />
          หาเวลาที่ว่างตรงกัน
        </button>
        <button type="button" onClick={p.onTools}>
          <Icon name="link" />
          เชื่อมกับปฏิทินอื่น และตั้งค่า
        </button>
      </section>
    </div>
  );
}

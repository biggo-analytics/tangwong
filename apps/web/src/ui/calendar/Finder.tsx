import type { CalAnswer, CalCfg, Member } from '@tangwong/protocol';
import { CAL_FREE_PEOPLE } from '@tangwong/protocol/calendar';
import { calClock, calDay, calHours, calPlus, calWeekday } from '@tangwong/protocol/calendar-words';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { later, WEEKDAYS_SHORT, weekday } from '../tasks/views/dates';
import { type Spot, tryTo } from './data';

/** Days that are looked through for a time. */
const AHEAD = 14;
/** Free times that are shown before somebody wants more of them. */
const FIRST = 6;
/** Picking people one after the other is one question. */
const PAUSE = 350;
type Free = Extract<CalAnswer, { is: 'free' }>;

/** When everybody has time: the next free times, and the day that is picked as a line for each person. */
export function Finder(p: {
  house: HouseSession;
  uids: string[];
  members: Member[];
  /** What the form has now. */
  at: Required<Spot>;
  zone?: string;
  skip?: number;
  now: string;
  cfg: CalCfg;
  onPick: (to: Spot) => void;
}) {
  const { house, at, cfg } = p;
  const uids = p.uids.slice(0, CAL_FREE_PEOPLE);
  const from = later(at.day, p.now);
  const [got, setGot] = useState<Free | string | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const answer = await tryTo(house, {
        op: 'free',
        uids,
        mins: at.mins,
        from,
        to: calPlus(from, AHEAD - 1),
        ...(p.zone && { zone: p.zone }),
        ...(p.skip && { skip: p.skip }),
      });
      if (live && (typeof answer === 'string' || answer.is === 'free')) setGot(answer);
    }, PAUSE);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [uids.join(), at.mins, from, p.zone]);

  const nameOf = (uid: string) => p.members.find((m) => m.uid === uid)?.name ?? 'สมาชิก';
  if (typeof got === 'string') return <p class="lvbad">{got}</p>;
  // the line covers the hours of the house, and the picked time when that is outside
  const open = Math.min(cfg.open, at.t1);
  const close = Math.max(cfg.close, Math.min(1440, at.t1 + at.mins));
  const place = (t1: number, mins: number) => {
    const a = Math.max(open, t1);
    const z = Math.min(close, t1 + mins);
    return z > a && { left: `${((a - open) / (close - open)) * 100}%`, width: `${((z - a) / (close - open)) * 100}%` };
  };
  const rows = (got?.busy ?? []).flatMap((b) => {
    // what goes on past midnight takes the days after it too
    const days = Math.round((Date.parse(at.day) - Date.parse(b.day)) / 86_400_000);
    const style = days >= 0 && place(b.t1 - days * 1440, b.mins);
    return style ? [{ ...b, style }] : [];
  });
  const clash = (uid: string) =>
    rows.some((b) => {
      const start = b.t1 - Math.round((Date.parse(at.day) - Date.parse(b.day)) / 86_400_000) * 1440;
      return b.uid === uid && start < at.t1 + at.mins && at.t1 < start + b.mins;
    });
  const chosen = place(at.t1, at.mins);
  return (
    <div class="cal-find" aria-busy={!got}>
      <p class="cal-findh">
        <b>
          {WEEKDAYS_SHORT[weekday(at.day)]} {calDay(at.day)}
        </b>
        {got && !got.days.includes(at.day) && at.day >= p.now && <small>วันหยุดของบ้าน</small>}
      </p>
      <div class="cal-lines" role="img" aria-label={`ใครว่างวันที่ ${calDay(at.day)} ${calHours(at.t1, at.mins)}`}>
        <div class="cal-scale">
          <span>{calClock(open)}</span>
          <span>{calClock(Math.round((open + close) / 120) * 60)}</span>
          <span>{calClock(close)}</span>
        </div>
        {uids.map((uid) => (
          <div key={uid} class={clash(uid) ? 'clash' : ''}>
            <span>{uid === house.uid ? 'คุณ' : nameOf(uid)}</span>
            <i>
              {chosen && <b style={chosen} />}
              {rows
                .filter((b) => b.uid === uid)
                .map((b) => (
                  <em
                    key={`${b.day} ${b.t1} ${b.title}`}
                    class={b.leave ? 'leave' : ''}
                    style={b.style}
                    title={b.title ?? (b.leave ? 'ลา' : 'ไม่ว่าง')}
                  />
                ))}
            </i>
          </div>
        ))}
      </div>
      {p.uids.length > uids.length && (
        <p class="lvnote">
          ดูให้ {uids.length} คนแรกจาก {p.uids.length} คน
        </p>
      )}
      <b>เวลาที่ใกล้ที่สุด</b>
      {!got && <p class="lvnote">กำลังหา…</p>}
      {got && !got.slots.length && <p class="lvnote">ไม่มีช่วงที่ว่างพอใน {AHEAD} วันนี้ ลองลดเวลาหรือจำนวนคน</p>}
      <div class="cal-slots">
        {got?.slots.slice(0, more ? undefined : FIRST).map((s) => (
          <button
            type="button"
            key={`${s.day} ${s.t1}`}
            aria-pressed={s.day === at.day && s.t1 === at.t1}
            onClick={() => p.onPick({ day: s.day, t1: s.t1 })}
          >
            <b>
              {WEEKDAYS_SHORT[(calWeekday(s.day) + 6) % 7]} {calDay(s.day)} · {calClock(s.t1)}
            </b>
            <small>
              {s.away.length
                ? `ขาด ${s.away.slice(0, 2).map(nameOf).join(', ')}${s.away.length > 2 ? ` และอีก ${s.away.length - 2} คน` : ''}`
                : 'ว่างทุกคน'}
            </small>
          </button>
        ))}
      </div>
      {got && !more && got.slots.length > FIRST && (
        <button type="button" class="lnk" onClick={() => setMore(true)}>
          ดูอีก {got.slots.length - FIRST} ช่วง
        </button>
      )}
    </div>
  );
}

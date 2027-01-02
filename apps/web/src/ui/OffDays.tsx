import { effect, type ReadonlySignal, signal } from '@preact/signals';
import type { CalAway, CalOffDay, Member } from '@tangwong/protocol';
import { type HouseSession, NOTHING_OFF, type OffNow } from '../lib/house';
import type { World } from '../world/engine';
import { Icon } from './common';
import '../styles/off-days.css';

/*
 * Who is on leave today and whether the house is closed (ADR 0058), said where the people are: at the meeting rooms, over
 * heads, on the plates of rooms and desks, and in the lists. The house sends the days (`cal.off`), worked out in Rust;
 * this keeps to the clock, so the words go away when the leave is over. It is fetched only while something is off in the
 * coming days.
 */

const MINUTE = 60_000;
const DAY = 1440;
const THAI = 7 * 60 * MINUTE;
const clock = (mins: number) =>
  `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

/** When somebody is away today, and until which minute of the day that is so. Nothing once it is over. */
export function awayNow(at: CalAway['at'], minute: number): [text: string, until: number] | undefined {
  if (!at) return ['ลาวันนี้', DAY];
  const part = at.find(([, to]) => to > minute);
  if (!part) return;
  const [from, to] = part;
  const text = from <= 0 ? `ลาถึง ${clock(to)}` : to >= DAY ? `ลาตั้งแต่ ${clock(from)}` : `ลา ${clock(from)}–${clock(to)}`;
  return [text, to];
}

/** What counts at a moment, and for how many milliseconds. */
export function offNow(
  days: readonly CalOffDay[],
  now: number,
  nameOf: (uid: string) => string,
): { off: OffNow; wait: number } {
  const thai = now + THAI;
  const minute = Math.floor(thai / MINUTE) % DAY;
  const day = new Date(thai).toISOString().slice(0, 10);
  const today = days.find((d) => d.day === day);
  const who = new Map<string, string>();
  const names: string[] = [];
  let until = DAY;
  for (const { uid, at } of today?.away ?? []) {
    const away = awayNow(at, minute);
    if (!away) continue;
    who.set(uid, away[0]);
    names.push(at ? `${nameOf(uid)} (${away[0].slice(2).trim()})` : nameOf(uid));
    until = Math.min(until, away[1]);
  }
  const wait = (until - minute) * MINUTE - (thai % MINUTE);
  if (today?.off) return { off: { who, tag: 'วันหยุด', line: ['วันนี้วันหยุด', today.off] }, wait };
  const tag = `ลา ${who.size} คน`;
  return { off: who.size ? { who, tag, line: [`วันนี้${tag}`, names.join(', ')] } : NOTHING_OFF, wait };
}

/** Keep `house.off` right while the house is open, and draw the sign beside the names of the meeting rooms. */
export function watchOff(
  house: Pick<HouseSession, 'offDays' | 'off' | 'serverNow'>,
  members: ReadonlySignal<readonly Member[]>,
  world: Pick<World, 'drawOff'>,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const turn = signal(0);
  const again = () => void turn.value++;
  const stop = effect(() => {
    turn.value;
    const names = new Map(members.value.map((m) => [m.uid, m.name]));
    const { off, wait } = offNow(house.offDays.value, house.serverNow(), (uid) => names.get(uid) ?? 'สมาชิก');
    const { tag } = off;
    world.drawOff = tag
      ? (g, x, y, d) => {
          const w = Math.ceil(g.measureText(tag).width + 16 * d);
          g.fillStyle = tag === 'วันหยุด' ? '#d0353b' : '#8a6d00';
          g.beginPath();
          g.roundRect(x, y, w, 20 * d, 7 * d);
          g.fill();
          g.fillStyle = '#ffffff';
          g.fillText(tag, x + 8 * d, y + 10 * d + 0.5);
          return w;
        }
      : undefined;
    house.off.value = off;
    clearTimeout(timer);
    timer = setTimeout(again, wait + 100);
  });
  // a timer stands still while the computer sleeps
  document.addEventListener('visibilitychange', again);
  return () => {
    stop();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', again);
    world.drawOff = undefined;
    house.off.value = NOTHING_OFF;
  };
}

/** The same for the whole house in one line, which opens the calendar. */
export function OffLine({ house, onOpen }: { house: HouseSession; onOpen: () => void }) {
  const { line } = house.off.value;
  return line ? (
    <button type="button" class="offl" onClick={onOpen}>
      <Icon name={house.off.value.who.size ? 'coffee' : 'sun'} />
      <span>
        <b>{line[0]}</b>
        <small>{line[1]}</small>
      </span>
    </button>
  ) : null;
}

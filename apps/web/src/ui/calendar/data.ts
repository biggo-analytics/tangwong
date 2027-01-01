import type { CalAction, CalAnswer, CalDraft, CalEntry, CalItem, CalNo, CalScope, CalView } from '@tangwong/protocol';
import { CAL_ALSO } from '@tangwong/protocol/calendar';
import { calDay, calPlus, calWeekday } from '@tangwong/protocol/calendar-words';
import { daysBetween } from '@tangwong/protocol/task-logic';
import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { toast } from '../../lib/store';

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

const NO: Record<CalNo, string> = {
  gone: 'ไม่พบนัดนี้แล้ว อาจถูกลบหรือย้ายไป',
  denied: 'คนที่สร้างนัด หรือคนที่ดูแลบอร์ดของบ้านเท่านั้นที่แก้ได้',
  full: 'ปฏิทินของบ้านเต็มแล้ว ลบนัดที่ไม่ใช้ก่อน',
  mine: 'คุณมีนัดที่ยังไม่ถึงครบจำนวนแล้ว ลบนัดที่ไม่ใช้ก่อน',
  far: 'เลือกวันได้ตั้งแต่ 1 ปีก่อน ถึง 5 ปีข้างหน้า',
  room: 'ห้องนี้ไม่ว่าง',
  never: 'การซ้ำแบบนี้ไม่ตรงกับวันไหนเลย ลองเปลี่ยนวันหรือวันสิ้นสุด',
  moves: 'นัดนี้มีครั้งที่แก้แยกไว้เต็มแล้ว แก้ทุกครั้งพร้อมกันแทน',
  busy: 'ทำถี่เกินไป รอสักครู่แล้วลองใหม่',
  bad: 'ข้อมูลไม่ครบหรือไม่ถูกต้อง ตรวจอีกครั้ง',
};
export function whyNot({ no, day, what }: Extract<CalAnswer, { is: 'no' }>): string {
  if (no !== 'room') return NO[no];
  return `ห้องนี้ไม่ว่าง${day ? ` วันที่ ${calDay(day)}` : ''}${what ? ` มี “${what}” อยู่` : ''} เลือกเวลาหรือห้องอื่น`;
}

export type Done = Exclude<CalAnswer, { is: 'no' }>;
/** Ask the house to do something: what came of it, or why not in words. */
export async function tryTo(house: HouseSession, action: CalAction): Promise<Done | string> {
  const answer = await house.ask<'cal'>({ t: 'cal', action });
  if (!answer) return 'ยังไม่ได้รับคำตอบจากบ้าน ตรวจการเชื่อมต่อแล้วลองใหม่';
  return answer.is === 'no' ? whyNot(answer) : answer;
}
/** The same where there is no form to write the reason in: the caller goes on only with what was done. */
export async function act(house: HouseSession, action: CalAction): Promise<Done | null> {
  const done = await tryTo(house, action);
  if (typeof done !== 'string') return done;
  toast(done, 4000);
  return null;
}
export async function openItem(house: HouseSession, id: number, own?: string): Promise<CalItem | null> {
  const answer = await act(house, { op: 'open', id, ...(own && { own }) });
  return answer?.is === 'item' ? answer.item : null;
}

/** An item as an entry of the calendar, for one that was opened from a link. */
export function entryOf(item: CalItem): CalEntry {
  const { title, day, days, t1, mins, place, zone } = item.one ?? item;
  return {
    k: item.kind,
    id: String(item.id),
    title,
    day,
    ...(days && { days }),
    ...(t1 !== undefined && { t1, mins }),
    ...(item.one && { own: item.one.own }),
    uid: item.uid,
    ...(item.my && { my: item.my }),
    ...(place && { place }),
    ...(zone && { zone }),
    ...(item.vis === 'guests' && { closed: true }),
  };
}

/** An item as a draft to send back, whole or as that one time of it. */
export function draftOf(item: CalItem, scope: CalScope): CalDraft {
  const { title, day, days, t1, mins, place, zone, note } = (scope !== 'all' && item.one) || item;
  return {
    kind: item.kind,
    title,
    day,
    ...(t1 === undefined ? days && days > 1 && { days } : { t1, mins }),
    ...(place && { place }),
    ...(zone && { zone }),
    ...(note && { note }),
    vis: item.vis,
    ...(item.all ? { all: true } : { guests: item.guests.map((g) => g.uid) }),
    ...(item.rule && scope !== 'one' && { rule: item.rule }),
    ...(item.remind !== undefined && { remind: item.remind }),
  } as CalDraft;
}

/** Where an entry was put by hand: another day, another time, or another length. */
export interface Spot {
  day: string;
  t1?: number;
  mins?: number;
}
/**
 * The draft of an item whose entry was carried from one day to another. All times of a repeating one go along: a rule of
 * weekdays gets the new weekday in place of the old one, the others count from their first day.
 */
export function carried(item: CalItem, scope: CalScope, from: string, to: Spot): CalDraft {
  const draft = draftOf(item, scope);
  const by = daysBetween(from, to.day);
  const time = { ...(to.t1 !== undefined && { t1: to.t1 }), ...(to.mins !== undefined && { mins: to.mins }) };
  if (!draft.rule || scope === 'one') return { ...draft, ...time, day: to.day };
  const first = scope === 'next' ? from : draft.day;
  if (draft.rule.unit !== 'week') return { ...draft, ...time, day: calPlus(first, by) };
  const [old, now] = [calWeekday(from), calWeekday(to.day)];
  const days = [...new Set((draft.rule.days ?? [old]).map((d) => (d === old ? now : d)))];
  // among several weekdays the first day stays when this one moves on: the others before it are still there
  const shift = calWeekday(first) === old && (by < 0 || days.length === 1);
  return { ...draft, ...time, day: shift ? calPlus(first, by) : first, rule: { ...draft.rule, days } };
}

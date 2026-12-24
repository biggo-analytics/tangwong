import type { MonitorPeople, MonitorPerson } from '@tangwong/protocol';
import type { HouseUsage } from './usage';
import { bytes, scratchView, wasm } from './wasm';

/** Houses one people reading opens at most (the most recently used first); the rest are reported as left out. */
export const PEOPLE_HOUSES = 60;

type Values = Record<string, number>;
type Activity = { person: MonitorPerson; days: number[][]; counters: Values[] };
type Daily = { day: number; people: number; counters: Values[] };
const END = 255;

// Reuse the dashboard reduction for counters repeated across houses. Only
// query-local label slots and numeric totals enter scratch memory.
function sumCounters(parts: Values[]): Values | undefined {
  const slots = new Map<string, number>();
  const view = scratchView();
  let size = 0;
  try {
    for (const part of parts) {
      for (const key of Object.keys(part)) {
        const slot = slots.get(key) ?? slots.size;
        if (slot >= 256 || size + 10 > view.byteLength) return;
        if (slot === slots.size) slots.set(key, slot);
        view.setUint16(size, slot, true);
        view.setFloat64(size + 2, part[key]!, true);
        size += 10;
      }
    }
    if (wasm.metric_totals(size / 10, slots.size) !== slots.size) return;
    const out = scratchView();
    const totals: Values = {};
    for (const [key, slot] of slots) totals[key] = out.getFloat64(slot * 8, true);
    return totals;
  } finally {
    bytes().fill(0, 0, size);
  }
}

function sumValues(parts: Values[]) {
  if (parts.length === 1) return { ...parts[0] };
  if (parts.length >= 4) {
    const totals = sumCounters(parts);
    if (totals) return totals;
  }
  // Preserve original JS addition order for oversized and non-integer data.
  const totals: Values = {};
  for (const values of parts) for (const key of Object.keys(values)) totals[key] = (totals[key] ?? 0) + values[key]!;
  return totals;
}

// Each member's day lists must fit in a single batch to deduplicate across
// every house. The normal ceiling is 60 houses × 90 days per member.
function countDays(members: Activity[], daily: Daily[]) {
  const width = daily.length;
  const prefix = width * 2;
  if (width > 128) return false;
  const slots = new Map(daily.map(({ day }, i) => [day, i]));
  let first = 0;
  while (first < members.length) {
    const input = bytes();
    let at = prefix;
    let end = first;
    try {
      while (end < members.length) {
        const { days } = members[end]!;
        let needed = 1;
        for (const list of days) needed += list.length;
        if (at + needed > input.length) break;
        for (const list of days)
          for (const day of list) {
            const slot = slots.get(day);
            if (slot === undefined) return false;
            input[at++] = slot;
          }
        input[at++] = END;
        end++;
      }
      if (end === first) return false;
      const size = wasm.people_days(width, at - prefix);
      if (size < 0 || size > at - prefix) throw new RangeError('Invalid day count');
      const counts = scratchView();
      const output = bytes();
      for (let i = 0; i < width; i++) daily[i]!.people += counts.getUint16(i * 2, true);
      let read = prefix;
      for (let i = first; i < end; i++) {
        const person = members[i]!.person;
        while (read < prefix + size && output[read] !== END) {
          const slot = output[read++]!;
          if (slot >= width) throw new RangeError('Invalid day index');
          person.days.push(daily[slot]!.day);
        }
        read++;
      }
      if (read !== prefix + size) throw new RangeError('Invalid membership length');
      first = end;
    } finally {
      bytes().fill(0, 0, at);
    }
  }
  return true;
}

/**
 * One list of people across houses: values summed, active days joined, the earliest join kept. A person who is no
 * longer a member anywhere they were active still counts, under a neutral name. Their id never leaves the Worker.
 */
export function mergePeople(houses: { name: string; usage: HouseUsage }[]) {
  const people = new Map<string, Activity>();
  const daily = new Map<number, Daily>();
  for (const { name: house, usage } of houses) {
    for (const p of usage.people) {
      let row = people.get(p.uid);
      if (!row) {
        row = { person: { name: '', houses: [], days: [], values: {} }, days: [], counters: [] };
        people.set(p.uid, row);
      }
      const { person } = row;
      if (p.name && !person.name) person.name = p.name;
      if (p.joined !== null && (person.joined === undefined || p.joined < person.joined)) person.joined = p.joined;
      person.houses.push(house);
      row.days.push(p.days);
      row.counters.push(p.values);
    }
    for (const { day, values } of usage.daily) {
      const slot = daily.get(day) ?? { day, people: 0, counters: [] };
      slot.counters.push(values);
      daily.set(day, slot);
    }
  }
  const days = [...daily.values()].sort((a, b) => a.day - b.day);
  const rows = [...people.values()];
  if (!countDays(rows, days)) {
    // Missing daily totals are legal in a partial report. Also handle
    // future ranges or a single record larger than one scratch batch.
    for (const d of days) d.people = 0;
    for (const row of rows) {
      row.person.days = [...new Set(row.days.flat())].sort((a, b) => a - b);
      for (const day of row.person.days) {
        let summary = daily.get(day);
        if (!summary) {
          summary = { day, people: 0, counters: [] };
          daily.set(day, summary);
          days.push(summary);
        }
        summary.people++;
      }
    }
    days.sort((a, b) => a.day - b.day);
  }
  const list = rows
    .map(({ person, counters }) => {
      person.name ||= 'ไม่ได้เป็นสมาชิกแล้ว';
      person.values = sumValues(counters);
      return person;
    })
    .sort((a, b) => (b.values.online ?? 0) - (a.values.online ?? 0) || a.name.localeCompare(b.name, 'th'));
  return {
    people: list,
    daily: days.map(({ day, people, counters }) => ({ day, people, values: sumValues(counters) })),
  } satisfies Pick<MonitorPeople, 'people' | 'daily'>;
}

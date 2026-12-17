import type { MonitorPeople, MonitorPerson } from '@tangwong/protocol';
import type { HouseUsage } from './usage';

/** Houses one people reading opens at most (the most recently used first); the rest are reported as left out. */
export const PEOPLE_HOUSES = 60;

/**
 * One list of people across houses: values summed, active days joined, the earliest join kept. A person who is no
 * longer a member anywhere they were active still counts, under a neutral name. Their id never leaves the Worker.
 */
export function mergePeople(houses: { name: string; usage: HouseUsage }[]) {
  const people = new Map<string, MonitorPerson & { day: Set<number> }>();
  const daily = new Map<number, { people: Set<string>; values: Record<string, number> }>();
  for (const { name: house, usage } of houses) {
    for (const p of usage.people) {
      let person = people.get(p.uid);
      if (!person) {
        person = { name: '', houses: [], days: [], values: {}, day: new Set() };
        people.set(p.uid, person);
      }
      if (p.name && !person.name) person.name = p.name;
      if (p.joined !== null && (person.joined === undefined || p.joined < person.joined)) person.joined = p.joined;
      person.houses.push(house);
      for (const d of p.days) {
        person.day.add(d);
        const slot = daily.get(d) ?? { people: new Set(), values: {} };
        slot.people.add(p.uid);
        daily.set(d, slot);
      }
      for (const [k, v] of Object.entries(p.values)) person.values[k] = (person.values[k] ?? 0) + v;
    }
    for (const { day, values } of usage.daily) {
      const slot = daily.get(day) ?? { people: new Set(), values: {} };
      for (const [k, v] of Object.entries(values)) slot.values[k] = (slot.values[k] ?? 0) + v;
      daily.set(day, slot);
    }
  }
  const list: MonitorPerson[] = [...people.values()]
    .map(({ day, ...p }) => ({
      ...p,
      name: p.name || 'ไม่ได้เป็นสมาชิกแล้ว',
      days: [...day].sort((a, b) => a - b),
    }))
    .sort((a, b) => (b.values.online ?? 0) - (a.values.online ?? 0) || a.name.localeCompare(b.name, 'th'));
  return {
    people: list,
    daily: [...daily].sort(([a], [b]) => a - b).map(([day, s]) => ({ day, people: s.people.size, values: s.values })),
  } satisfies Pick<MonitorPeople, 'people' | 'daily'>;
}

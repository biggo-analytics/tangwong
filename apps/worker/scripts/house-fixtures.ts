// Reference aggregations used by both workerd parity tests and Node measurements.
import type { MonitorIncident, MonitorPeople, MonitorPerson } from '@tangwong/protocol';
import { type Counters, WINDOW } from '../src/metrics';
import type { HouseUsage } from '../src/usage';

export function activity(houses: number, people: number, days: number) {
  const dayOf = (d: number) => 1_700_000_000_000 + d * 86_400_000;
  return Array.from({ length: houses }, (_, h) => ({
    name: `บ้าน${h}`,
    usage: {
      people: Array.from({ length: people }, (_, i) => ({
        uid: `local-member-${i}`,
        name: (i + h) % 9 === 0 ? null : `ทดสอบ${i}`,
        joined: (i + h) % 5 === 0 ? null : dayOf(100 - h),
        values: { online: (h + i) % 23, visits: h, [`f.${i % 4}`]: i },
        days: Array.from({ length: days }, (_, d) => dayOf((d + i + h) % days)).filter((_, d) => (d + i + h) % 3 !== 2),
      })),
      daily: Array.from({ length: days }, (_, d) => ({ day: dayOf(d), values: { online: d + h, visits: d * 3 } })),
    },
  }));
}

export function originalPeople(houses: { name: string; usage: HouseUsage }[]) {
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

// Independent policy for sparse and dense windows. Missing counters are zero.
export function referenceIncidents(
  bins: Map<number, Counters>,
  start: number,
  states: Map<number, MonitorIncident['state']>,
) {
  const results: MonitorIncident[] = [];
  for (const [at, c] of bins) {
    if (at < start) continue;
    const { http = 0, http5xx = 0, httpMs = 0, voice = 0, jitterHigh = 0, leave = 0, abnormal = 0 } = c;
    const item: MonitorIncident = { at, state: states.get(at) ?? 'open' };
    if (http >= 20 && http5xx / http > 0.01) item.failures = { n: http5xx, total: http };
    if (http >= 20 && httpMs / http >= 500) {
      let n = 0,
        ms = 0;
      for (let t = at - 12 * WINDOW; t < at; t += WINDOW) {
        n += bins.get(t)?.http ?? 0;
        ms += bins.get(t)?.httpMs ?? 0;
      }
      if (n >= 50 && httpMs / http > (2 * ms) / n)
        item.slow = { ms: Math.round(httpMs / http), baseline: Math.round(ms / n) };
    }
    if (voice >= 10 && jitterHigh / voice > 0.2) item.jitter = { n: jitterHigh, total: voice };
    if (leave >= 10 && abnormal / leave > 0.2) item.disconnect = { n: abnormal, total: leave };
    if (c.full) item.full = c.full;
    if (item.failures || item.jitter || item.disconnect || item.full || item.slow) results.push(item);
  }
  return results;
}

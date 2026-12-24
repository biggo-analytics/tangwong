import { dayKey, type MeetAction, type MeetPerson, meetInitial, type Update } from '@tangwong/meeting';
import type { ActivityContext, OfficeBooking } from '@tangwong/protocol';

export const now = Date.UTC(2026, 11, 24, 17);
export const minute = 60000;
export const member = (index: number): MeetPerson => ({ uid: `u${index}`, name: `seat${index}` });

export function roster(n: number): Extract<MeetAction, { t: 'start' }> {
  const present = Array.from({ length: n }, (_, i) => member(i));
  return {
    t: 'start',
    by: member(0),
    present,
    first: present
      .slice(0, Math.ceil(n / 2))
      .reverse()
      .map((p) => p.uid),
    secs: 90,
    shuffle: true,
  };
}

export function meeting(n: number, days = 14) {
  const updates: Update[] = [];
  for (let d = 0; d < days; d++)
    for (let i = 0; i < n; i++) {
      const at = now - d * 86400000 + ((37 * i) % n) * 1000;
      updates.push({
        ...member(i),
        day: dayKey(at),
        yesterday: '',
        today: 'update',
        blockers: i % 3 === 0 ? 'pending' : '',
        at,
      });
    }
  return { ...meetInitial(), updates };
}

export const house: ActivityContext = {
  ...member(0),
  members: [],
  staff: false,
  owner: false,
  zone: 'meet',
  online: [],
  looks: {},
  meetingZones: ['meet', 'rm1'],
  tables: [],
  now,
};
export function booking(i: number, zone = 'meet'): OfficeBooking {
  const start = now + i * 30 * minute;
  const who = member((i % 9) + 1);
  return { ...who, start, end: start + 30 * minute, id: i + 1, zone, title: 'session', attendees: [who.uid] };
}

export function roomPeers(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    p: {
      ...member(i % Math.max(1, Math.floor(n * 0.8))),
      sid: ((i * 37) % n) + 1,
      name: `tab${i}`,
      zone: i % 7 === 0 ? 'yard' : 'meet',
    },
  }));
}

export function referenceMembers(peers: ReturnType<typeof roomPeers>) {
  const seen = new Set<string>();
  return peers
    .map(({ p }) => p)
    .sort((x, y) => x.sid - y.sid)
    .filter((p) => p.zone === 'meet' && !seen.has(p.uid) && seen.add(p.uid))
    .map(({ uid, name }) => ({ uid, name }));
}

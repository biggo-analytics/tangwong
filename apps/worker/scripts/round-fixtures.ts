import { bangkokClock, type Update, type WorkItem } from '@tangwong/meeting';
import { type RoundNote, reportClosures } from '../src/reports-rust';

export const roundDay = '2027-01-02';
export const midnight = Date.parse(`${roundDay}T00:00:00+07:00`);
export const noon = midnight + 43_200_000;
export const roundEnd = noon + 18_000_000;

export function roundFixture(people: number, perOwner: number) {
  const updates: Update[] = [];
  const items: WorkItem[] = [];
  for (let i = 0; i < people; i++) {
    const owner = { uid: `owner-${i}`, name: `คนที่ ${i}` };
    const note = { ...owner, day: roundDay, yesterday: '', today: 'เริ่ม', blockers: '', at: noon - 1000 };
    updates.push(
      { ...note, day: '2027-01-01', at: midnight - 1 },
      { ...note, today: 'หลังประชุม', at: roundEnd + 1 },
      note,
      { ...note, today: 'ล่าสุด', at: noon - (i % 2) },
      { ...note, today: 'เวลาเท่ากัน', at: noon - (i % 2) },
    );
    for (let j = 0; j < perOwner; j++) {
      items.push({
        owner,
        id: `${i}-${j}`,
        zone: 'meet',
        title: 'รายงาน',
        due: '',
        planDay: roundDay,
        createdAt: midnight,
        updatedAt: noon,
        revision: 1,
        status: i % 4 === 0 && !j ? 'working' : 'done',
        closedAt: j ? roundEnd : [midnight, roundEnd, roundEnd + 1, midnight - 1][i % 4],
        result: '',
        remaining: '',
        blocker: '',
        reportDay: '',
        help: '',
      });
    }
  }
  return { updates, items };
}

/** Before batching, only task closures used Wasm. The first eligible name and latest text are independent. */
export function previousRound(updates: Update[], items: WorkItem[], day: string, end: number) {
  const { confirmed, count } = reportClosures(items, day, end);
  const people = new Map<string, { first: Update; latest: Update; work: WorkItem[] }>();
  for (const u of updates) {
    if (u.day !== day || u.at > end) continue;
    const row = people.get(u.uid);
    if (!row) people.set(u.uid, { first: u, latest: u, work: [] });
    else if (row.latest.at < u.at) row.latest = u;
  }
  for (const t of items) people.get(t.owner.uid)?.work.push(t);
  const notes = Array.from(people.values(), ({ first, latest, work }) => ({
    first,
    latest,
    morning: bangkokClock(latest.at) < '12:00',
    allClosed: work.length > 0 && work.every((item) => confirmed.has(item)),
  }));
  return { notes, count, confirmed };
}

/** Single pass on each collection with no Wasm and no repeated calendar formatting. */
export function indexedRound(updates: Update[], items: WorkItem[], day: string, end: number) {
  const start = Date.parse(`${day}T00:00:00+07:00`);
  const owners = new Map<string, RoundNote>();
  for (const u of updates) {
    if (u.day !== day || u.at > end) continue;
    const row = owners.get(u.uid);
    if (!row) owners.set(u.uid, { first: u, latest: u, morning: false, allClosed: false });
    else if (row.latest.at < u.at) row.latest = u;
  }
  const confirmed = new Set<WorkItem>();
  const incomplete = new Set<string>();
  let count = 0;
  for (const item of items) {
    const t = item.closedAt;
    const uid = item.owner.uid;
    if (item.status === 'done' && t !== undefined && t >= start && t < start + 86_400_000 && t <= end) {
      confirmed.add(item);
      count++;
    } else incomplete.add(uid);
    const row = owners.get(uid);
    if (row) row.allClosed = !incomplete.has(uid);
  }
  const notes = Array.from(owners.values());
  for (const row of notes) {
    const local = row.latest.at + 25_200_000;
    row.morning = local - Math.floor(local / 86_400_000) * 86_400_000 < 43_200_000;
  }
  return { notes, count, confirmed };
}

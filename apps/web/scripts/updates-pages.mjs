/**
 * The news page opens with the newest days and fetches older ones while people scroll, so nobody downloads the whole
 * history (docs/updates.md). This splits the public list, /updates.json, into the files of that page:
 *
 *   /updates/latest.json   how many entries every day has and which file holds them, with the newest days already in it
 *   /updates/<n>.json      the entries of some days, 1 being the oldest
 *   /updates/guide.json    the entries that name a card of the manual, titles only (src/ui/Manual.tsx)
 *
 * A day is never split. Files are filled from the oldest day on, so a full one stays the same when new days come. Their
 * number follows the entries and not the days, because a release signs at most 1,024 files at once
 * (.github/workflows/ci.yml).
 */
import fs from 'node:fs';
import path from 'node:path';

const FULL = 40;
const kinds = ['new', 'improved', 'fixed'];

/** Newest day first. Entries that are not out yet (`day: null`) come before every day. */
export const byDay = (a, b) => (b.day ?? '9999-99-99').localeCompare(a.day ?? '9999-99-99');

export function pages(notes) {
  const days = new Map();
  for (const note of [...notes].sort(byDay)) days.set(note.day, [...(days.get(note.day) ?? []), note]);
  const files = [];
  const index = [];
  for (const [day, list] of [...days].reverse()) {
    if (!files.length || files.at(-1).length >= FULL) files.push([]);
    files.at(-1).unshift(...list);
    index.unshift([day, ...kinds.map((kind) => list.filter((n) => n.kind === kind).length), files.length]);
  }
  const first = [];
  for (const list of days.values()) if (first.length < FULL) first.push(...list);
  return { latest: { days: index, notes: first }, files };
}

/** What the manual needs of the entries that name one of its cards. */
export const guideNotes = (notes) =>
  [...notes]
    .filter((n) => n.guide && n.kind !== 'fixed')
    .sort(byDay)
    .map(({ id, day, kind, guide, th, en }) => ({ id, day, kind, guide, th: th[0], en: en[0] }));

/** Write the files next to a build's updates.json. Files of an earlier split go first. */
export function writePages(dist, notes) {
  const dir = path.join(dist, 'updates');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir);
  const { latest, files } = pages(notes);
  fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(latest));
  fs.writeFileSync(path.join(dir, 'guide.json'), JSON.stringify(guideNotes(notes)));
  files.forEach((list, i) => {
    fs.writeFileSync(path.join(dir, `${i + 1}.json`), JSON.stringify(list));
  });
  return files.length;
}

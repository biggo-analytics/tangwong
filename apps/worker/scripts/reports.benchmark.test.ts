import { dayKey, type WorkItem } from '@tangwong/meeting';
import { it } from 'vitest';
import { clipsInRound, highlightGroups, reportClosures, selectHighlights } from '../src/reports-rust';
import { compare } from './compare';
import { adaptiveBaselines, excerpts, historyBins, originalBaselines, originalHighlights } from './phase2-fixtures';

for (const n of [24, 3000]) {
  it(`measures ranking for ${n} excerpts`, () => {
    const clips = excerpts(n);
    const probe = (rank: typeof selectHighlights) => () => rank(clips).reduce((sum, c) => sum + c.at, 0);
    compare(`standup ${n}`, n === 24 ? 4000 : 80, probe(originalHighlights), probe(selectHighlights));
  });
}
for (const [n, gap] of [
  [300, 20],
  [2028, 3],
  [2028, 10000],
] as const) {
  it(`measures slow-window baselines for ${n} rows every ${gap}`, () => {
    const bins = historyBins(n, gap);
    compare(
      `incident windows ${n} gap ${gap}`,
      180,
      () => originalBaselines(bins).size,
      () => adaptiveBaselines(bins).size,
    );
  });
}

for (const [people, clips] of [
  [8, 3],
  [50, 6],
  [50, 60],
] as const) {
  it(`compares single-speaker and grouped selection for ${people} speakers with ${clips} clips`, () => {
    const sets = Array.from({ length: people }, () => excerpts(clips));
    const total = (rows: typeof sets) =>
      rows.reduce((sum, xs, i) => sum + xs.reduce((n, x, j) => n + (i + 1) * (j + 1) * (x.at + 1), 0), 0);
    compare(
      `standup individual vs grouped ${people}x${clips}`,
      Math.ceil(50000 / (people * clips)),
      () => total(sets.map(selectHighlights)),
      () => total(highlightGroups(sets)),
    );
  });
}

for (const size of [24, 3000]) {
  it(`compares ordered SQL and out-of-order speech windows for ${size} clips`, () => {
    const sorted = Array.from({ length: size }, (_, i) => ({
      at: Math.floor(i / 3),
      id: i,
      text: '',
      name: '',
      uid: '',
    }));
    for (const mixed of [false, true]) {
      const rows = mixed ? [...sorted.filter((x) => x.id % 2), ...sorted.filter((x) => x.id % 2 === 0)] : sorted;
      const total = (clips: typeof rows) => clips.reduce((n, c, i) => n + (i + 1) * c.id, 0);
      compare(
        `standup window ${size} ${mixed ? 'late' : 'SQL ordered'}`,
        Math.ceil(50000 / size),
        () => total(rows.filter((c) => c.at >= 0 && c.at < size).sort((a, b) => a.at - b.at || a.id - b.id)),
        () => total(clipsInRound(rows, 0, size)),
      );
    }
  });
}

for (const size of [8, 150]) {
  it(`measures task closure classification for ${size} tasks`, () => {
    const end = Date.parse('2027-01-01T17:00:00+07:00');
    const day = dayKey(end);
    const items = Array.from({ length: size }, (_, i) => ({
      status: i % 3 === 1 ? 'working' : 'done',
      closedAt: end - (i % 24) * 3_600_000,
    })) as WorkItem[];
    const reference = () =>
      items.filter(
        (item) =>
          item.status === 'done' &&
          item.closedAt !== undefined &&
          Number.isFinite(item.closedAt) &&
          item.closedAt <= end &&
          dayKey(item.closedAt) === day,
      ).length;
    compare(
      `standup closure ${size}`,
      Math.floor(50000 / size),
      reference,
      () => reportClosures(items, day, end).count,
    );
  });
}

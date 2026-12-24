import { it } from 'vitest';
import { selectHighlights } from '../src/reports-rust';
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

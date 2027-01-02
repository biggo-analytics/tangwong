import { expect, it } from 'vitest';
import { calFree, DAY_MINS, type Search } from '../src/calendar-rust';
import { scratchView, wasm } from '../src/wasm';
import { compare } from './compare';

for (const [people, count] of [
  [8, 24],
  [50, 2000],
] as const) {
  it(`measures calendar search with ${people} people and ${count} busy times`, () => {
    const days = [0, 1, 2, 3, 4];
    const busy = Array.from({ length: count }, (_, i) => {
      const from = (i % days.length) * DAY_MINS + 480 + ((i * 83) % 630);
      return [(i * 7) % people, from, from + 45] as const;
    });
    const s: Search = { busy, days, people, mins: 60, open: 540, close: 1080, now: 0, limit: 12 };
    const members = Array.from({ length: people }, (_, i) => i);
    const rows = busy.map(([who, from, to]) => ({ who, span: [from, to] as const }));
    // Same Rust ranking on both sides. Compare the previous adapter and per-person scan with the packed result.
    const scan = () => {
      const input = scratchView();
      let at = 0;
      for (const n of busy.flat()) {
        input.setInt32(at, n, true);
        at += 4;
      }
      const mask = days.reduce((bits, day) => bits | (1 << day), 0);
      const found = wasm.cal_free(count, people, s.mins, s.open, s.close, mask, s.now, 30, s.limit);
      const output = scratchView();
      return Array.from({ length: found }, (_, i) => {
        const from = output.getInt32(i * 36, true);
        const away = members.filter((p) =>
          rows.some((b) => b.who === p && b.span[0] < from + s.mins && from < b.span[1]),
        );
        return { from, away };
      });
    };
    const packed = () => calFree(s);
    expect(packed()).toEqual(scan());
    const probe = (read: typeof packed) => () => {
      let sum = 0;
      for (const { from, away } of read()) {
        sum += from;
        for (const who of away) sum += who + 1;
      }
      return sum;
    };
    compare(`calendar search ${people} people, ${count} times`, count < 100 ? 400 : 8, probe(scan), probe(packed));
  });
}

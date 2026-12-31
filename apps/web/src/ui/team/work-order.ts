import { worldWasm } from '../../lib/browser-wasm';

export type Source = 'board' | 'project' | 'daily' | 'meeting';
type Assignment = { source: Source; title: string; detail: string; due: string; blocked?: boolean };
const sources = ['', 'board', 'project', 'daily', 'meeting'];
const day = (iso: string) => Number(iso.replaceAll('-', ''));
const fold = (row: Assignment) => `${row.title} ${row.detail}`.toLocaleLowerCase();

// Only copy text for a search. Keep browser locale folding and Unicode code units identical to String.includes.
function project<T extends Assignment>(rows: T[], today: string, source: Source | '', filter: number, query: string) {
  const core = worldWasm();
  if (!core || rows.length > 4095) return;
  const view = core.scratchView();
  let end = 8 + rows.length * 8;
  function append(text: string) {
    if (end + text.length * 2 > view.byteLength) return false;
    for (let i = 0; i < text.length; i++) {
      view.setUint16(end, text.charCodeAt(i), true);
      end += 2;
    }
    return true;
  }
  try {
    if (!append(query)) return;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!,
        offset = 8 + i * 8;
      const text = query && fold(row);
      if (!append(text)) return;
      view.setUint32(offset, day(row.due), true);
      view.setUint8(offset + 4, sources.indexOf(row.source));
      view.setUint8(offset + 5, Number(!!row.blocked));
      view.setUint16(offset + 6, text.length, true);
    }
    const n = core.wasm.world_work(rows.length, day(today), sources.indexOf(source), filter, query.length, end);
    if (n < 0 || n > rows.length) return;
    const counts = [0, 2, 4, 6].map((off) => view.getUint16(off, true));
    const shown: T[] = [];
    for (let i = 0; i < n; i++) {
      const row = rows[view.getUint32(12 + i * 8, true)];
      if (!row) return;
      shown.push(row);
    }
    return { counts, shown };
  } finally {
    core.bytes().fill(0, 0, end);
  }
}

/** Filter order: all, overdue, today, blocked. TypeScript handles cold or unavailable Wasm and oversized inputs. */
export function orderWork<T extends Assignment>(
  rows: T[],
  today: string,
  source: Source | '',
  filter: number,
  query: string,
) {
  const match = query.trim().toLocaleLowerCase();
  const result = project(rows, today, source, filter, match);
  if (result) return result;
  const found = rows.filter((row) => (!source || row.source === source) && (!match || fold(row).includes(match)));
  const list = [
    found,
    found.filter((row) => row.due && row.due < today),
    found.filter((row) => row.due === today),
    found.filter((row) => row.blocked),
  ];
  const shown = list[filter]!.sort(
    (a, b) => (a.due || 'z').localeCompare(b.due || 'z') || Number(!!b.blocked) - Number(!!a.blocked),
  );
  return { counts: list.map((group) => group.length), shown };
}

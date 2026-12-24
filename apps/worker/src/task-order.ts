import type { WorkItem } from '@tangwong/meeting';
import { scratchView, wasm } from './wasm';

// A 16-byte row keeps the timestamp aligned and bounds the whole batch
// to the Worker's 64 KiB scratch buffer. Do not split an owner across pages.
export const TASK_BATCH = 4096;
type TaskRow = { body: string; updated_at: number };
type Owner = { name: string; uid: string; rank: number; otherNames?: Map<string, Owner> };

// SQLite BINARY compares UTF-8 bytes, in Unicode scalar order. JS string
// comparison instead puts supplementary characters before U+E000.
function binary(a: string, b: string) {
  if (a === b) return 0;
  for (let i = 0; i < a.length && i < b.length; ) {
    const x = a.codePointAt(i)!;
    const y = b.codePointAt(i)!;
    if (x !== y) return x - y;
    i += x > 0xffff ? 2 : 1;
  }
  return a.length - b.length;
}

function sortable(value: unknown): value is string {
  // Legacy SQLite JSON handling can differ for NUL or an unpaired surrogate.
  return typeof value === 'string' && !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value);
}

/** Rows arrive in SQLite id order, the final tie-break. Only anonymous
 * owner ranks and SQL timestamps cross the boundary. Null requests the
 * original SQL order for the complete result, including any legacy data. */
export function orderTasks(rows: Iterable<TaskRow>): WorkItem[] | null {
  const items: WorkItem[] = [];
  const slots: Owner[] = [];
  const owners = new Map<string, Owner>();
  const sorted: Owner[] = [];
  const input = scratchView();
  let n = 0;
  for (const row of rows) {
    if (n === TASK_BATCH || !Number.isSafeInteger(row.updated_at)) return null;
    let item: WorkItem;
    try {
      item = JSON.parse(row.body) as WorkItem;
    } catch {
      return null;
    }
    const person = item?.owner;
    if (!person) return null;
    // Most owners have one name. Only allocate a second lookup when a
    // rename left distinct display names on different tasks for this UID.
    const { uid, name } = person;
    const first = owners.get(uid);
    let slot = first?.name === name ? first : first?.otherNames?.get(name);
    if (!slot) {
      if (!sortable(name) || !sortable(uid)) return null;
      slot = { name, uid, rank: 0 };
      if (first) {
        first.otherNames ??= new Map();
        first.otherNames.set(name, slot);
      } else owners.set(uid, slot);
      sorted.push(slot);
    }
    items.push(item);
    slots.push(slot);
    input.setFloat64(16 * n + 8, row.updated_at, true);
    n++;
  }
  if (n < 2) return items;
  sorted.sort((a, b) => binary(a.name, b.name) || binary(a.uid, b.uid));
  for (let i = 0; i < sorted.length; i++) sorted[i]!.rank = i;
  for (let i = 0; i < n; i++) input.setUint16(16 * i, slots[i]!.rank, true);
  if (wasm.task_order(n, sorted.length) !== n) return null;
  const output = scratchView();
  const result = new Array<WorkItem>(n);
  for (let i = 0; i < n; i++) result[i] = items[output.getUint16(i * 2, true)]!;
  return result;
}

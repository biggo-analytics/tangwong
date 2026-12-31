import { signal } from '@preact/signals';
import { CAL_OFFS, CAL_UNITS, type CalRule } from '@tangwong/protocol/calendar';
import { calWeekday } from '@tangwong/protocol/calendar-words';
import { compileBrowserWasm } from '../../lib/browser-wasm';
import type { AgendaKernels } from '../../lib/generated/agenda';
import agendaUrl from '../../lib/generated/agenda.wasm?url';

/*
 * The calculations of the calendar in Rust (apps/worker/rust/src/calendar): how entries that share time stand beside
 * each other, and the days of something that repeats. The Worker runs the same code, so a preview never names another day
 * than the house does. There is no copy in TypeScript: without it a week is shown as a list, and a form has no preview.
 */

/** Where an entry stands in its day: its column, how many there are, and how many of them it fills. */
export interface Place {
  at: number;
  of: number;
  wide: number;
}
/** One time of something that repeats: the rule's own day, and the day it is on when holidays are avoided. */
export interface Turn {
  own: string;
  day: string;
}
export interface WorkDays {
  week: readonly number[];
  holidays: readonly string[];
}

/** Where a rule goes on for good. */
const EVER = 0x7fff_ffff;
/** The holidays that fit before the answer in the scratch buffer, and where that begins. */
const HOLIDAYS_MAX = 1024;
const TURNS_AT = 4 * HOLIDAYS_MAX;
const number = (day: string) => Date.parse(day) / 86_400_000;
const dateOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const bits = (days: readonly number[]) => days.reduce((all, day) => all | (1 << day), 0);

export function startAgenda(module: WebAssembly.Module) {
  const wasm = new WebAssembly.Instance(module).exports as unknown as AgendaKernels;
  if (typeof wasm.agenda_columns !== 'function' || typeof wasm.cal_dates !== 'function')
    throw new Error('Incomplete calendar module');
  const base = wasm.buffer_ptr();
  // memory that grows takes the old view away, so each call looks anew
  const scratch = () => new DataView(wasm.memory.buffer, base, 65_536);
  const put = (numbers: readonly number[]) => {
    const to = scratch();
    for (const [i, n] of numbers.entries()) to.setInt32(i * 4, n, true);
  };
  return {
    /** For the entries of one day, from a minute to a minute. `least`: the minutes that the smallest box covers. */
    columns(rows: readonly (readonly [from: number, to: number])[], least: number): Place[] {
      put(rows.flat());
      if (wasm.agenda_columns(rows.length, least) !== rows.length) throw new RangeError('too_many_entries');
      const out = scratch();
      return rows.map((_, i) => ({
        at: out.getUint8(i * 4),
        of: out.getUint8(i * 4 + 1),
        wide: out.getUint8(i * 4 + 2),
      }));
    },
    /** The first `limit` times of a rule that are shown between two days. */
    dates(first: string, rule: CalRule, work: WorkDays, from: string, to: string, limit: number): Turn[] {
      const off = CAL_OFFS.indexOf(rule.off ?? 'keep');
      const holidays = off ? work.holidays.slice(0, HOLIDAYS_MAX) : [];
      put(holidays.map(number));
      const count = wasm.cal_dates(
        number(first),
        CAL_UNITS.indexOf(rule.unit) + 1,
        rule.every,
        bits(rule.days ?? [calWeekday(first)]),
        rule.until ? number(rule.until) : EVER,
        rule.count ?? 0,
        off,
        bits(work.week),
        holidays.length,
        number(from),
        number(to),
        limit,
      );
      const out = scratch();
      return Array.from({ length: Math.max(0, count) }, (_, i) => ({
        own: dateOf(out.getInt32(TURNS_AT + i * 8, true)),
        day: dateOf(out.getInt32(TURNS_AT + i * 8 + 4, true)),
      }));
    },
  };
}
export type Agenda = ReturnType<typeof startAgenda>;

/** Undefined while it is on its way, null where it cannot be had. */
export const agenda = signal<Agenda | null | undefined>(undefined);
let asked = false;
/** Called when the calendar opens: a file that did not arrive is asked for again the next time, not in a loop. */
export function loadAgenda() {
  if (asked) return;
  asked = true;
  compileBrowserWasm(agendaUrl)
    .then((module) => {
      agenda.value = startAgenda(module);
    })
    .catch(() => {
      agenda.value = null;
      asked = false;
    });
}

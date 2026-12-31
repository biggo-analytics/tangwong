import { worldWasm } from './browser-wasm';

export const goals = ['explore', 'chat', 'meet', 'work', 'games'] as const;
const intents = [...goals, 'event', 'meetingLink', 'tableLink'] as const;

/** Resolve an entry once. A shared link takes precedence over a locally selected goal.
 * Never delay entry for an offline or still-compiling module. */
export function entryPlan(goal: (typeof goals)[number], params: URLSearchParams) {
  const events = params.getAll('event').length,
    rooms = params.getAll('meet').length,
    tables = params.getAll('table').length;
  // An ordinary visit has no destination decision. Keep the world download lazy for the builder.
  if (goal === 'explore' && !events && !rooms && !tables) return goal;
  const other = Number(params.size > 0);
  const index = goals.indexOf(goal);
  const wasm = worldWasm()?.wasm;
  const n = events + rooms + tables;
  const intent = wasm
    ? wasm.world_entry(index, other, events, rooms, tables)
    : n > 1
      ? -1
      : events
        ? 5
        : rooms
          ? 6
          : tables
            ? 7
            : other
              ? 0
              : index;
  return intents[intent] ?? 'invalid';
}

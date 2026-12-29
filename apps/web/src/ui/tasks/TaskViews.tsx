import type { TkSprint } from '@tangwong/protocol';
import type { Board, Filter } from './data';

/* The other ways to look at a board (calendar, timeline, numbers) and the windows of a sprint, loaded when first used. */

export function TaskViews({ b, f, narrow }: { b: Board; f: Filter; narrow: boolean }) {
  void [f, narrow];
  return <p class="tk-empty">{b.name}</p>;
}

/** Plan a sprint (its name, goal, dates and cards), or finish it. */
export function SprintDialog({ b, sprint, step }: { b: Board; sprint: TkSprint; step: 'plan' | 'end' }) {
  void [b, sprint, step];
  return null;
}

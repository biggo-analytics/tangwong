import type { TkSprint } from '@tangwong/protocol';
import '../../styles/task-views.css';
import { type Board, canEdit, type Filter, useRev } from './data';
import { Calendar } from './views/Calendar';
import { Dashboard } from './views/Dashboard';
import { passing, spoken } from './views/kit';
import { SprintWindow } from './views/Sprint';
import { Timeline } from './views/Timeline';

/* The other ways to look at a board (calendar, timeline, numbers) and the windows of a sprint, loaded when first used. */

export function TaskViews({ b, f, narrow }: { b: Board; f: Filter; narrow: boolean }) {
  useRev();
  const p = { b, cards: passing(b, f), narrow };
  return (
    <>
      {b.view === 'calendar' ? (
        <Calendar {...p} />
      ) : b.view === 'timeline' ? (
        <Timeline {...p} />
      ) : (
        <Dashboard {...p} cards={p.cards.filter((k) => !k.mirror)} f={f} />
      )}
      {canEdit(b) && b.view !== 'dash' && (
        <p id="tkv-keys" class="sr-only">
          กดลูกศรซ้ายขวาเพื่อเลื่อนวัน กด Shift กับลูกศรเพื่อเปลี่ยนวันสิ้นสุด กด Enter เพื่อเปิดการ์ด
        </p>
      )}
      <p class="sr-only" role="status">
        {spoken.value}
      </p>
    </>
  );
}

/** Plan a sprint (its name, goal, dates and cards), or finish it. */
export function SprintDialog(p: { b: Board; sprint: TkSprint; step: 'plan' | 'end' }) {
  useRev();
  return <SprintWindow {...p} />;
}

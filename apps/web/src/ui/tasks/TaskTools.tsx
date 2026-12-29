import '../../styles/task-tools.css';
import { lazyOf } from '../../lib/lazy';
import type { Board } from './data';
import { NewBoard } from './NewBoard';
import { ui } from './parts';
import { Activity } from './tools/Activity';
import { Archive } from './tools/Archive';
import { Fields, Labels } from './tools/Defs';
import { Members } from './tools/Members';
import { Project } from './tools/Project';
import { Rules } from './tools/Rules';
import { Settings } from './tools/Settings';

/* The boards' tools: what is opened now and then, so it is loaded then and not with the boards. */

// reading other programs' files is the rarest of them, and the largest
const InOut = lazyOf(() => import('./tools/InOut').then((m) => m.InOut), null);

/** The window that `ui.dialog` names; without a board (the list of boards) only a few of them make sense. */
export function TaskTools({ b }: { b: Board | undefined }) {
  const d = ui.dialog.value;
  if (d?.kind === 'new') return <NewBoard project={d.project} />;
  if (d?.kind === 'project') return <Project key={d.id ?? 'new'} id={d.id} b={b} />;
  if (d?.kind === 'io') return <InOut b={b} />;
  if (!b) return null;
  switch (d?.kind) {
    case 'settings':
      return <Settings b={b} />;
    case 'members':
      return <Members b={b} />;
    case 'labels':
      return <Labels b={b} />;
    case 'fields':
      return <Fields b={b} />;
    case 'rules':
      return <Rules b={b} />;
    case 'activity':
      return <Activity b={b} />;
    case 'archive':
      return <Archive b={b} />;
    default:
      return null;
  }
}

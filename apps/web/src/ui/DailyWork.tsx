import { memo } from 'preact/compat';
import { lazyOf } from '../lib/lazy';
import type { DailyWorkProps, LinkProps } from './DailyWorkPanel';

// Keep tracking, search and history out of the house startup path. Meeting timers tick every second.
const Panel = lazyOf<DailyWorkProps>(() => import('./DailyWorkPanel').then((m) => m.DailyWork));
export const DailyWork = memo((props: DailyWorkProps) => <Panel {...props} />);
export const WorkLink = lazyOf<LinkProps>(() => import('./DailyWorkPanel').then((m) => m.WorkLink));

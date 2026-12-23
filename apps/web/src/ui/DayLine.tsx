import { useEffect, useState } from 'preact/hooks';
import { dayLabel, untilMidnight } from '../lib/day-label';
import '../styles/day-line.css';

/** Re-render when the local day changes (midnight, or the tab wakes up on another day), so "วันนี้" never goes stale. */
export function useDayTick() {
  const [, set] = useState(0);
  useEffect(() => {
    let t = 0;
    const arm = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        set((n) => n + 1);
        arm();
      }, untilMidnight() + 1000);
    };
    const wake = () => {
      if (document.visibilityState === 'visible') {
        set((n) => n + 1);
        arm();
      }
    };
    arm();
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
}

/** The line between two days of messages, with a date pill that stays at the top of the list while its day is read. */
export function DayLine(props: { at: number }) {
  const label = dayLabel(props.at);
  return (
    <li class={`dayline${label === 'วันนี้' ? ' today' : ''}`}>
      <hr aria-label={label} />
      <b aria-hidden="true">{label}</b>
    </li>
  );
}

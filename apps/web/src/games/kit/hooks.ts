import { gameOfTable, type RulesShape } from '@tangwong/games';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { toast } from '../../lib/store';
import { GameConnection } from '../../lib/table';
import { changeText } from '../../lib/tables';
import type { GameTableProps } from './types';

/**
 * Connect a game screen to its table. Errors become toasts; when the owner closes the table the player is
 * told, the wallet refreshes and the screen closes. `setup` wires extra handlers (onSay, onThrow).
 */
export function useTableConnection<V, Out extends { t: string }>(
  props: Pick<GameTableProps, 'houseId' | 'table' | 'onClose' | 'onChips'>,
  setup?: (conn: GameConnection<V, Out>) => void,
): GameConnection<V, Out> {
  const conn = useMemo(() => new GameConnection<V, Out>(props.houseId, props.table), [props.houseId, props.table]);
  useEffect(() => {
    conn.onError = (t) => toast(t);
    conn.onClosed = () => {
      const chips = gameOfTable(props.table)?.economy === 'chips';
      toast(chips ? 'วงนี้ถูกปิดแล้ว ชิปที่นั่งอยู่คืนเข้ากระเป๋าแล้ว' : 'วงนี้ถูกปิดแล้ว');
      props.onChips();
      props.onClose();
    };
    setup?.(conn);
    conn.connect();
    return () => conn.close();
  }, [conn]);
  return conn;
}

/** The current time, refreshed every `ms` (for turn timers). */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Seconds left until `deadline`, or null. */
export const secondsLeft = (deadline: number | null | undefined, now: number) =>
  deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;

/**
 * Tell everyone at the table when the owner changes the rules: once when a change is waiting for the
 * round to end, and again when it takes effect. `lines` is the game's own rules → [label, value].
 */
export function useRulesNotice<R extends RulesShape>(
  rules: R | undefined,
  next: R | null | undefined,
  lines: (r: R) => [string, string][],
) {
  const rulesKey = rules ? JSON.stringify(rules) : '';
  const nextKey = next ? JSON.stringify(next) : '';
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!rules) return;
    const before = shown.current;
    shown.current = rulesKey;
    if (before && before !== rulesKey)
      toast(`กติกาวงเปลี่ยนแล้ว: ${changeText(lines(JSON.parse(before) as R), lines(rules))}`, 4500);
  }, [rulesKey]);
  useEffect(() => {
    if (rules && next) toast(`ตาหน้ากติกาจะเปลี่ยน: ${changeText(lines(rules), lines(next))}`, 4500);
  }, [nextKey]);
}

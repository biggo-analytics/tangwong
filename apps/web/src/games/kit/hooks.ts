import { gameInfoOfTable, type RulesShape } from '@tangwong/games';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { onResetReq, resetReq } from '../../lib/game-invite';
import { toast } from '../../lib/store';
import { GameConnection } from '../../lib/table';
import { changeText } from '../../lib/tables';
import { activeTable } from './active';
import type { GameTableProps } from './types';

/**
 * Connect a game screen to its table. Errors become toasts; when the owner closes the table the player is
 * told, the wallet refreshes and the screen closes. `setup` wires extra handlers (onSay, onThrow).
 */
export function useTableConnection<V, Out extends { t: string }>(
  props: Pick<GameTableProps, 'houseId' | 'table' | 'onClose' | 'onChips' | 'autoSit' | 'spectate'>,
  setup?: (conn: GameConnection<V, Out>) => void,
): GameConnection<V, Out> {
  const conn = useMemo(() => new GameConnection<V, Out>(props.houseId, props.table), [props.houseId, props.table]);
  useEffect(() => {
    conn.onError = (t) => toast(t);
    conn.onRestarted = (name) => toast(`${name} เริ่มเกมใหม่`);
    conn.onResetReq = onResetReq;
    activeTable.value = { table: props.table, send: (m) => conn.send(m as unknown as Out) };
    conn.onClosed = () => {
      const chips = gameInfoOfTable(props.table)?.economy === 'chips';
      toast(chips ? 'วงนี้ถูกปิดแล้ว ชิปที่นั่งอยู่คืนเข้ากระเป๋าแล้ว' : 'วงนี้ถูกปิดแล้ว');
      props.onChips();
      props.onClose();
    };
    setup?.(conn);
    // a board-game set's chair is a seat: take it once the table has told me where everybody sits
    let sat = props.autoSit === undefined || !!props.spectate;
    const unsub = conn.view.subscribe((view) => {
      const v = view as { you?: number | null; seats?: unknown[] } | null;
      if (sat || !v || !Array.isArray(v.seats)) return;
      sat = true;
      if (v.you !== null && v.you !== undefined) return;
      const want = props.autoSit!;
      const seat = v.seats[want] == null ? want : v.seats.findIndex((s) => s == null);
      if (seat >= 0) conn.send({ t: 'sit', seat } as unknown as Out);
    });
    conn.connect();
    return () => {
      unsub();
      if (activeTable.peek()?.table === props.table) activeTable.value = null;
      resetReq.value = null;
      conn.close();
    };
  }, [conn]);
  return conn;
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
  const rulesKey = useMemo(() => (rules ? JSON.stringify(rules) : ''), [rules]);
  const nextKey = useMemo(() => (next ? JSON.stringify(next) : ''), [next]);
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

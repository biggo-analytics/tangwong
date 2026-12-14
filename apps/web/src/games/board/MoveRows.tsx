import { useLayoutEffect, useRef } from 'preact/hooks';

/** A pair of moves per row. Keep the reader's scroll position between moves. */
export function MoveRows({ moves }: { moves: readonly string[] }) {
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [moves.length]);
  const rows = [];
  const last = moves.length - 1;
  for (let i = 0; i <= last; i += 2) {
    const n = i / 2 + 1;
    rows.push(
      <li key={n}>
        <span>{n}</span>
        <span>
          <i class={i === last ? 'cur' : ''}>{moves[i]}</i>
        </span>
        <span>{moves[i + 1] && <i class={i + 1 === last ? 'cur' : ''}>{moves[i + 1]}</i>}</span>
      </li>,
    );
  }
  return <ol ref={list}>{rows}</ol>;
}

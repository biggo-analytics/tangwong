import type { TkLogEntry } from '@tangwong/protocol';
import { dayOf, daysBetween } from '@tangwong/protocol/task-logic';
import { useEffect } from 'preact/hooks';
import { type Board, fmt, logText, nameOf, tk, useRev } from '../data';
import { Av } from '../parts';
import { close, Empty, n, Tool } from './kit';

/* What happened on a board, newest first. */

/** One line: what one person did, to one card several times or to several cards at once. */
export interface Line {
  by: string;
  text: string;
  cards: number[];
  /** How often, when it was to the same card (or to the board). */
  n: number;
  at: number;
  /** The oldest of them. */
  from: number;
}
const GAP = 5 * 60_000;

/** A run of the same work as one line: ten new cards or five edits of a text are one thing a person did. */
export function foldLog(b: Board | undefined, log: TkLogEntry[]): Line[] {
  const out: (Line & { kind: string })[] = [];
  for (const e of log) {
    const text = logText(b, { by: e.uid, kind: e.kind, data: e.data, at: e.at });
    const l = out.at(-1);
    const run = l && l.by === e.uid && l.kind === e.kind && l.from - e.at <= GAP && dayOf(l.at) === dayOf(e.at);
    if (run && e.card !== undefined && l.text === text && l.n === 1 && l.cards.length && !l.cards.includes(e.card))
      l.cards.push(e.card);
    else if (run && l.cards.length < 2 && l.cards[0] === e.card && (e.card !== undefined || l.text === text)) l.n++;
    else {
      out.push({
        by: e.uid,
        kind: e.kind,
        text,
        cards: e.card === undefined ? [] : [e.card],
        n: 1,
        at: e.at,
        from: e.at,
      });
      continue;
    }
    l.from = e.at;
  }
  return out;
}

const dayName = (day: string) => {
  const ago = daysBetween(day, dayOf(Date.now()));
  return ago === 0 ? 'วันนี้' : ago === 1 ? 'เมื่อวาน' : fmt(day);
};
const clock = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(11, 16);
/** Cards named in one line; the rest are counted. */
const NAMED = 6;

export function Activity({ b }: { b: Board }) {
  useRev();
  const a = tk().activity.value;
  const mine = a?.board === n(b.id) ? a : null;
  useEffect(() => {
    tk().loadActivity(n(b.id));
  }, [b.id]);
  const days = new Map<string, Line[]>();
  for (const l of foldLog(b, mine?.log ?? [])) {
    const day = dayOf(l.at);
    days.set(day, [...(days.get(day) ?? []), l]);
  }
  const card = (id: number) => {
    const title = mine?.cards[id];
    return title === undefined ? (
      <span key={id} class="tk-faint">
        การ์ดที่ถูกลบไปแล้ว
      </span>
    ) : (
      <button
        key={id}
        type="button"
        class="tkt-card"
        onClick={() => {
          close();
          tk().goTo(n(b.id), id);
        }}
      >
        {title}
      </button>
    );
  };
  return (
    <Tool title="ความเคลื่อนไหว" sub={b.name} icon="clock">
      {!mine && <p class="tk-empty">กำลังโหลด…</p>}
      {mine && !mine.log.length && <Empty icon="clock">ยังไม่มีอะไรเกิดขึ้นในบอร์ดนี้</Empty>}
      {[...days].map(([day, lines]) => (
        <section key={day} class="tkt-day">
          <h3>{dayName(day)}</h3>
          <ol>
            {lines.map((l) => (
              <li key={`${l.at}${l.by}${l.cards[0] ?? ''}${l.text}`}>
                <Av name={l.by} />
                <div>
                  <p>
                    <b>{nameOf(l.by)}</b> {l.text}
                    {l.cards.length > 1 && ` ${l.cards.length} ใบ`}
                    {l.n > 1 && ` (${l.n} ครั้ง)`}
                  </p>
                  {l.cards.length > 0 && (
                    <p class="tkt-cards">
                      {l.cards.slice(0, NAMED).map(card)}
                      {l.cards.length > NAMED && <small>และอีก {l.cards.length - NAMED} ใบ</small>}
                    </p>
                  )}
                </div>
                <time dateTime={new Date(l.at).toISOString()}>{clock(l.at)}</time>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {mine?.more && (
        <button type="button" class="btn sm tkt-more" onClick={() => tk().loadActivity(n(b.id), mine.log.at(-1)?.id)}>
          ดูเก่ากว่านี้
        </button>
      )}
    </Tool>
  );
}

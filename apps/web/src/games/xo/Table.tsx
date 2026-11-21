import type { BotStyle, CoreMessage, XoMessage, XoView } from '@tangwong/games';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type GameTableProps,
  Icon,
  Portrait,
  seatPortrait,
  secondsLeft,
  sfx,
  TableHeader,
  useNow,
  useRulesNotice,
  useTableConnection,
} from '../kit';
import { xoLines } from './rules';

type Out = CoreMessage | XoMessage;
const MARK = ['X', 'O'] as const;
const BOTS: [BotStyle, string][] = [
  ['easy', 'มือใหม่'],
  ['bold', 'ใจถึง'],
  ['hard', 'เซียน'],
];

/** X and O drawn as strokes so they stay crisp at any size. */
function Glyph({ mark }: { mark: 0 | 1 }) {
  return (
    <svg viewBox="0 0 40 40" class={`x-glyph ${mark ? 'o' : 'x'}`} aria-hidden="true">
      {mark === 0 ? <path d="M9 9 L31 31 M31 9 L9 31" /> : <circle cx="20" cy="20" r="12" />}
    </svg>
  );
}

/**
 * The XO screen, the reference for writing a game screen: connect with useTableConnection, draw from the
 * view, send the game's messages, and let TableHeader handle the name, notices and rules button.
 */
export function XoTable(props: GameTableProps) {
  const [says, setSays] = useState<Record<number, string>>({});
  const conn = useTableConnection<XoView, Out>(props, (c) => {
    c.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
  });
  const now = useNow();
  const view = conn.view.value;
  useRulesNotice(view?.rules, view?.next, xoLines);

  // a sound for every mark, and a fanfare when a game ends
  const marks = view?.board.filter((c) => c !== 0).length ?? 0;
  const prev = useRef({ marks: 0, phase: '' });
  useEffect(() => {
    if (!view) return;
    if (marks > prev.current.marks) sfx.card();
    if (view.phase !== prev.current.phase && (view.phase === 'gameover' || view.phase === 'matchover')) {
      if (view.winner === null) sfx.chip();
      else if (view.winner === view.you) sfx.win();
      else if (view.you !== null) sfx.lose();
    }
    prev.current = { marks, phase: view.phase };
  }, [marks, view?.phase]);

  const send = conn.send.bind(conn);
  const you = view?.you ?? null;
  const playing = view?.phase === 'play';
  const myTurn = playing && view?.turn === you && you !== null;
  const left = secondsLeft(view?.deadline, now);
  const name = (seat: 0 | 1 | null) =>
    seat === null ? '' : seat === you ? 'คุณ' : (view?.seats[seat]?.name ?? `ที่ ${seat + 1}`);
  const close = () => {
    if (you !== null && !playing) send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };

  let status = 'กำลังต่อกระดาน…';
  if (view) {
    if (playing) status = myTurn ? `ตาคุณ (${MARK[you!]})` : `รอ ${name(view.turn)} (${MARK[view.turn!]})`;
    else if (view.phase === 'gameover' || view.phase === 'matchover') {
      const who =
        view.winner === null ? 'เสมอ' : `${name(view.winner)} ชนะ${view.phase === 'matchover' ? 'แมตช์' : ''}!`;
      status = view.winner === you && you !== null ? `คุณชนะ${view.phase === 'matchover' ? 'แมตช์' : ''}!` : who;
    } else status = view.seats[0] && view.seats[1] ? 'พร้อมแล้ว กดเริ่มได้เลย' : 'รอคนนั่งครบสองคน';
  }

  const seatPlate = (i: 0 | 1) => {
    const s = view?.seats[i] ?? null;
    const turn = playing && view?.turn === i;
    return (
      <div class={`x-seat${turn ? ' turn' : ''}${i === you ? ' mine' : ''}`} key={i}>
        <span class="x-mark">
          <Glyph mark={i} />
        </span>
        {s ? (
          <>
            <Portrait pid={seatPortrait(s)} />
            <div class="x-who">
              <b>{i === you ? 'คุณ' : s.name}</b>
              <span>
                ชนะ {s.wins}/{view?.rules.target}
              </span>
            </div>
            {says[i] && <span class="x-say">{says[i]}</span>}
            {s.bot && you !== null && !playing && (
              <button type="button" class="btn sm" onClick={() => send({ t: 'kickBot', seat: i })}>
                ให้บอทลุก
              </button>
            )}
          </>
        ) : you === null ? (
          <button
            type="button"
            class="btn primary sm"
            disabled={!view || playing}
            onClick={() => send({ t: 'sit', seat: i })}
          >
            นั่งตรงนี้
          </button>
        ) : (
          <div class="x-bots">
            <small>เติมบอท</small>
            {BOTS.map(([style, label]) => (
              <button type="button" class="btn sm" key={style} onClick={() => send({ t: 'addBot', seat: i, style })}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section class="tview xview" aria-label="วงโอเอ็กซ์">
      <TableHeader
        title="วงโอเอ็กซ์"
        summary={props.summary}
        sub={view ? `กระดานที่ ${view.round || '-'} · ชนะก่อน ${view.rules.target} กระดานได้แมตช์` : 'กำลังต่อกระดาน…'}
        pending={!!view?.next}
        offline={!conn.online.value && !!view}
        backLabel={you !== null && !playing ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        onBack={close}
        openRules={props.openRules}
      />
      <div class="x-stage">
        <div class="x-seats">
          {seatPlate(0)}
          <span class="x-vs">VS</span>
          {seatPlate(1)}
        </div>
        <fieldset class="x-frame" aria-label="กระดานโอเอ็กซ์">
          <div class="x-board">
            {(view?.board ?? Array(9).fill(0)).map((c, i) => {
              const win = view?.line?.includes(i) ?? false;
              return (
                <button
                  type="button"
                  key={i}
                  class={`x-cell${win ? ' win' : ''}`}
                  aria-label={`ช่อง ${i + 1}${c ? ` ${MARK[c - 1]}` : ''}`}
                  disabled={!myTurn || c !== 0}
                  onClick={() => send({ t: 'mark', cell: i })}
                >
                  {c !== 0 && <Glyph mark={(c - 1) as 0 | 1} />}
                </button>
              );
            })}
          </div>
        </fieldset>
        <p class="x-status" aria-live="polite">
          {status}
          {playing && left !== null && <span class="timer">{left}</span>}
        </p>
        {you !== null && !playing && view && (
          <div class="x-acts">
            <button
              type="button"
              class="btn primary lg"
              disabled={!view.seats[0] || !view.seats[1]}
              onClick={() => send({ t: 'start' })}
            >
              <Icon name="play" />
              {view.phase === 'gameover' ? 'กระดานต่อไป' : view.round ? 'เริ่มแมตช์ใหม่' : 'เริ่มเล่น'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

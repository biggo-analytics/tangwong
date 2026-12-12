import { type BotStyle, botsAllowed, type CoreMessage, type XoMessage, type XoView } from '@tangwong/games';
import { useEffect, useRef, useState } from 'preact/hooks';
import { BoardStage } from '../board/BoardStage';
import { glyph, O_COLOR, X_COLOR } from '../board/pixel';
import { BoardSeat, ensureSeatPerson, Sprite } from '../board/Seat';
import {
  type GameTableProps,
  Icon,
  secondsLeft,
  sfx,
  TableHeader,
  useRulesNotice,
  useTableConnection,
  useTurnClock,
} from '../kit';
import { OxBoard } from './OxBoard';
import { xoLines } from './rules';

type Out = CoreMessage | XoMessage;
const MARK = ['X', 'O'] as const;
const BOTS: [BotStyle, string][] = [
  ['easy', 'มือใหม่'],
  ['bold', 'ใจถึง'],
  ['hard', 'เซียน'],
];
const CHIPS = [glyph('X', X_COLOR, 7), glyph('O', O_COLOR, 7)];

/**
 * The XO screen, the reference for writing a game screen: connect with useTableConnection, draw from the
 * view, send the game's messages, and let TableHeader handle the name, notices and rules button.
 * The stage, seats and pixel board come from ../board (the same look as the card tables).
 */
export function XoTable(props: GameTableProps) {
  const [says, setSays] = useState<Record<number, string>>({});
  const [banner, setBanner] = useState<{ main: string; sub: string; key: number } | null>(null);
  const conn = useTableConnection<XoView, Out>(props, (c) => {
    c.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
  });
  const view = conn.view.value;
  const now = useTurnClock(view?.deadline);
  useRulesNotice(view?.rules, view?.next, xoLines);

  // a sound for every mark, and a fanfare and a banner when a game ends
  const marks = view?.board.filter((c) => c !== 0).length ?? 0;
  const prev = useRef({ marks: 0, phase: '' });
  useEffect(() => {
    if (!view) return;
    if (marks > prev.current.marks) sfx.card();
    const over = view.phase === 'gameover' || view.phase === 'matchover';
    if (view.phase !== prev.current.phase && over) {
      if (view.winner === null) sfx.chip();
      else if (view.winner === view.you) sfx.win();
      else if (view.you !== null) sfx.lose();
      const match = view.phase === 'matchover';
      const wn = view.winner;
      const main =
        wn === null
          ? 'เสมอ'
          : wn === view.you
            ? match
              ? 'คุณชนะแมตช์!'
              : 'คุณชนะ!'
            : view.you === null
              ? `${view.seats[wn]?.name ?? ''} ชนะ!`
              : 'คุณแพ้';
      const sub = `${view.seats[0]?.wins ?? 0} : ${view.seats[1]?.wins ?? 0}${match ? ' · จบแมตช์' : ''}`;
      if (prev.current.phase === 'play') setBanner({ main, sub, key: Date.now() });
    }
    prev.current = { marks, phase: view.phase };
  }, [marks, view?.phase]);

  const send = conn.send.bind(conn);
  const you = view?.you ?? null;
  const playing = view?.phase === 'play';
  // the house can set a table to people only (the table refuses bots then too); the header says so
  const bots = botsAllowed(props.summary?.rules);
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

  const seat = (i: 0 | 1) => {
    const s = view?.seats[i] ?? null;
    if (s) ensureSeatPerson(props.house, s, i === you);
    return (
      <BoardSeat
        className="x-seat"
        seat={s}
        mine={i === you}
        turn={playing && view?.turn === i}
        deadline={view?.deadline ?? null}
        now={now}
        say={says[i]}
        chip={<Sprite src={CHIPS[i]!} scale={3} />}
        meta={
          <>
            ชนะ {s?.wins ?? 0}/{view?.rules.target}
          </>
        }
        extra={
          s?.bot && you !== null && !playing ? (
            <button type="button" class="btn sm" onClick={() => send({ t: 'kickBot', seat: i })}>
              ให้บอทลุก
            </button>
          ) : null
        }
        empty={
          props.spectate ? (
            <small>ที่ว่าง</small>
          ) : you === null ? (
            <button
              type="button"
              class="btn primary sm"
              disabled={!view || playing}
              onClick={() => send({ t: 'sit', seat: i })}
            >
              นั่งตรงนี้
            </button>
          ) : bots ? (
            <>
              <small>เติมบอท</small>
              {BOTS.map(([style, label]) => (
                <button type="button" class="btn sm" key={style} onClick={() => send({ t: 'addBot', seat: i, style })}>
                  {label}
                </button>
              ))}
            </>
          ) : (
            <small>รอเพื่อนมานั่ง</small>
          )
        }
      />
    );
  };
  // you at the bottom, the other seat on top (a spectator sees seat 0 at the bottom)
  const mine = you ?? 0;

  return (
    <section class="tview bk-view xview" aria-label="วงโอเอ็กซ์" data-spectate={props.spectate ? '1' : undefined}>
      <TableHeader
        voice={props.voice}
        title="วงโอเอ็กซ์"
        summary={props.summary}
        sub={view ? `กระดานที่ ${view.round || '-'} · ชนะก่อน ${view.rules.target} กระดานได้แมตช์` : 'กำลังต่อกระดาน…'}
        pending={!!view?.next}
        offline={!conn.online.value && !!view}
        backLabel={you !== null && !playing ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        onBack={close}
        openRules={props.openRules}
      />
      <BoardStage
        top={seat(mine === 0 ? 1 : 0)}
        bottom={seat(mine as 0 | 1)}
        banner={
          banner && (
            <div class="banner show" key={banner.key}>
              <b>{banner.main}</b>
              <small>{banner.sub}</small>
            </div>
          )
        }
        board={(fit) => (
          <OxBoard
            board={view?.board ?? Array(9).fill(0)}
            line={view?.line ?? null}
            enabled={!!myTurn}
            mark={you === null ? undefined : ((you + 1) as 1 | 2)}
            fit={fit}
            onPick={(cell) => send({ t: 'mark', cell })}
          />
        )}
      />
      <footer class="t-actions bk-foot">
        <p class="bk-status x-status" aria-live="polite">
          {status}
          {playing && left !== null && <span class="bk-left">{left} วิ</span>}
        </p>
        {you !== null && !playing && view && (
          <div class="bk-acts2">
            <button
              type="button"
              class="btn primary"
              disabled={!view.seats[0] || !view.seats[1]}
              onClick={() => send({ t: 'start' })}
            >
              <Icon name="play" />
              {view.phase === 'gameover' ? 'กระดานต่อไป' : view.round ? 'เริ่มแมตช์ใหม่' : 'เริ่มเล่น'}
            </button>
          </div>
        )}
      </footer>
    </section>
  );
}

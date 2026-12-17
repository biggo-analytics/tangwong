import { type BotStyle, botsAllowed, type CoreMessage, type HosMessage, type HosView, owner } from '@tangwong/games';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BoardStage } from '../board/BoardStage';
import { ClaimWin } from '../board/ClaimWin';
import { CREAM, piece, RED } from '../board/pixel';
import { BoardSeat, ensureSeatPerson, Sprite } from '../board/Seat';
import {
  ConfirmButton,
  type GameTableProps,
  Icon,
  secondsLeft,
  sfx,
  TableHeader,
  useCountdown,
  useRulesNotice,
  useTableConnection,
} from '../kit';
import { HosBoard } from './HosBoard';
import { hosLines } from './rules';

type Out = CoreMessage | HosMessage;
const SIDE = ['ขาว', 'แดง'] as const;
const BOTS: [BotStyle, string][] = [
  ['easy', 'มือใหม่'],
  ['bold', 'ใจถึง'],
  ['hard', 'เซียน'],
];
const CHIPS = [piece(7, CREAM, false), piece(7, RED, false)];
const WHY = {
  wiped: 'หมากอีกฝั่งหมดกระดาน',
  blocked: 'อีกฝั่งไม่มีทางเดิน',
  draw: 'เดิน 30 ตาไม่มีใครกิน',
  resign: 'อีกฝั่งยอมแพ้',
} as const;

/** The enemy piece a capture step from `a` to `b` jumps (the one piece between them), or -1 for a plain step. */
function jumped(board: readonly number[], a: number, b: number, you: number): number {
  const dr = Math.sign((b >> 3) - (a >> 3));
  const dc = Math.sign((b & 7) - (a & 7));
  let r = (a >> 3) + dr;
  let c = (a & 7) + dc;
  while (r * 8 + c !== b) {
    const v = board[r * 8 + c]!;
    if (v && owner(v as 1 | 2 | 3 | 4) !== you) return r * 8 + c;
    r += dr;
    c += dc;
  }
  return -1;
}

/** The ฮอส screen: the same stage, seats and footer as OX, with a pixel board you play by tapping a piece and then a square. */
export function HosTable(props: GameTableProps) {
  const [says, setSays] = useState<Record<number, string>>({});
  const [banner, setBanner] = useState<{ main: string; sub: string; key: number } | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const conn = useTableConnection<HosView, Out>(props, (c) => {
    c.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
  });
  const view = conn.view.value;
  const now = useCountdown(view?.deadline);
  useRulesNotice(view?.rules, view?.next, hosLines);

  const boardKey = view ? `${view.board.join('')}${view.turn}${view.phase}` : '';
  const prev = useRef({ key: '', phase: '', last: '' });
  useEffect(() => {
    setSel([]);
    if (!view) return;
    const last = view.last?.join(',') ?? '';
    if (last && last !== prev.current.last) {
      sfx.card();
      if (view.lastCaps.length) setTimeout(() => sfx.pop(), 120);
    }
    const over = view.phase === 'gameover' || view.phase === 'matchover';
    if (view.phase !== prev.current.phase && over) {
      if (view.winner === null) sfx.chip();
      else if (view.winner === view.you) sfx.win();
      else if (view.you !== null) sfx.lose();
      if (prev.current.phase === 'play') {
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
        setBanner({
          main,
          sub: `${view.reason ? WHY[view.reason] : ''} · ${view.seats[0]?.wins ?? 0} : ${view.seats[1]?.wins ?? 0}`,
          key: Date.now(),
        });
      }
    }
    prev.current = { key: boardKey, phase: view.phase, last };
  }, [boardKey]);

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

  // what the picked piece can do next: every legal path that starts with what is picked so far
  const next = useMemo(() => {
    if (!view || !myTurn) return [];
    return view.legal.filter((p) => sel.length > 0 && p.length > sel.length && sel.every((q, i) => p[i] === q));
  }, [view, myTurn, sel]);
  const targets = useMemo(() => {
    const seen = new Map<number, boolean>();
    for (const p of next) {
      const to = p[sel.length]!;
      const cap = Math.abs((to >> 3) - (p[sel.length - 1]! >> 3)) >= 2;
      seen.set(to, (seen.get(to) ?? false) || cap);
    }
    return [...seen].map(([to, cap]) => ({ to, cap }));
  }, [next, sel]);
  const captured = useMemo(() => {
    if (!view || you === null) return [];
    return targets
      .filter((t) => t.cap)
      .map((t) => jumped(view.board, sel[sel.length - 1]!, t.to, you))
      .filter((i) => i >= 0);
  }, [view, you, targets, sel]);

  const pick = (i: number) => {
    if (!view || !myTurn) return;
    const starts = view.legal.some((p) => p[0] === i);
    if (sel.length === 0 || (!targets.some((t) => t.to === i) && sel.length === 1)) {
      if (starts) setSel([i]);
      else setSel([]);
      return;
    }
    if (!targets.some((t) => t.to === i)) return; // mid-chain: only the highlighted squares count
    const path = [...sel, i];
    if (view.legal.some((p) => p.length === path.length && p.every((q, k) => q === path[k]))) {
      send({ t: 'move', path });
      setSel([]);
    } else setSel(path);
  };

  let status: preact.ComponentChildren = 'กำลังต่อกระดาน…';
  if (view) {
    if (playing) {
      if (myTurn)
        status = view.forced ? (
          <>
            <em>ต้องกิน</em> · ตาคุณ ({SIDE[you!]}){sel.length > 1 ? ' · กินต่อ เลือกช่องถัดไป' : ' · แตะหมากที่กินได้'}
          </>
        ) : (
          `ตาคุณ (${SIDE[you!]}) · แตะหมากเพื่อดูช่องที่เดินได้`
        );
      else status = `รอ ${name(view.turn)} (${SIDE[view.turn!]})`;
    } else if (view.phase === 'gameover' || view.phase === 'matchover') {
      const match = view.phase === 'matchover' ? 'แมตช์' : '';
      status =
        view.winner === null
          ? `เสมอ · ${WHY.draw}`
          : view.winner === you && you !== null
            ? `คุณชนะ${match}! · ${view.reason ? WHY[view.reason] : ''}`
            : `${name(view.winner)} ชนะ${match}! · ${view.reason ? WHY[view.reason] : ''}`;
    } else status = view.seats[0] && view.seats[1] ? 'พร้อมแล้ว กดเริ่มได้เลย' : 'รอคนนั่งครบสองคน';
  }

  const seat = (i: 0 | 1) => {
    const s = view?.seats[i] ?? null;
    if (s) ensureSeatPerson(props.house, s, i === you);
    return (
      <BoardSeat
        className="h-seat"
        seat={s}
        mine={i === you}
        turn={playing && view?.turn === i}
        deadline={view?.deadline ?? null}
        say={says[i]}
        chip={<Sprite src={CHIPS[i]!} scale={3} />}
        meta={
          <>
            ชนะ {s?.wins ?? 0}/{view?.rules.target} · {SIDE[i]}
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
  const mine = you ?? 0;

  return (
    <section class="tview bk-view hview" aria-label="วงหมากฮอส" data-spectate={props.spectate ? '1' : undefined}>
      <TableHeader
        voice={props.voice}
        title="วงหมากฮอส"
        summary={props.summary}
        sub={
          view
            ? `กระดานที่ ${view.round || '-'} · ชนะก่อน ${view.rules.target} กระดานได้แมตช์ · ${view.rules.turnSeconds === 0 ? 'ไม่จำกัดเวลา · ' : ''}เดิน 30 ตาไม่มีกินเสมอ`
            : 'กำลังต่อกระดาน…'
        }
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
          <>
            {myTurn && view?.forced && <span class="bk-tag h-tag">ต้องกิน!</span>}
            <HosBoard
              board={view?.board ?? []}
              fit={fit}
              flip={you === 1}
              last={view?.last ?? []}
              sel={sel}
              targets={targets}
              captured={captured}
              enabled={!!myTurn}
              onSquare={pick}
            />
          </>
        )}
      />
      <footer class="t-actions bk-foot">
        <p class="bk-status h-status" aria-live="polite">
          {status}
          {playing && left !== null && <span class="bk-left">{left} วิ</span>}
        </p>
        {you !== null && playing && view && (
          <div class="bk-acts2">
            <ClaimWin
              summary={props.summary}
              seats={view.seats}
              you={you}
              playing={playing}
              unlimited={view.rules.turnSeconds === 0}
              onClaim={() => send({ t: 'claimWin' })}
            />
            <ConfirmButton label="ยอมแพ้" confirm="ยืนยันยอมแพ้" onConfirm={() => send({ t: 'resign' })} />
          </div>
        )}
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

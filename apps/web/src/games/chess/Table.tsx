import {
  botsAllowed,
  type ChessMessage,
  type ChessPromo,
  type ChessSq,
  type ChessView,
  type CoreMessage,
} from '@tangwong/games';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BoardStage } from '../board/BoardStage';
import { OUTLINE, sprite } from '../board/pixel';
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
import { type Kind, kindOf, PAIR_SETS, SET_BODY, SET_NAME, type SetName, spriteUrl } from './art';
import { CHESS_WANT, ChessBoard } from './ChessBoard';
import { chessLines } from './rules';

type Out = CoreMessage | ChessMessage;
const VALUE: Record<Kind, number> = { Q: 9, R: 5, B: 3, N: 3, P: 1, K: 0 };
const ORDER: Kind[] = ['Q', 'R', 'B', 'N', 'P'];
const WHY = {
  mate: 'รุกจน',
  resign: 'อีกฝั่งยอมแพ้',
  agreed: 'ตกลงเสมอกัน',
  stalemate: 'อับ ไม่มีทางเดินแต่ไม่ถูกรุก',
  fifty: 'เดิน 50 ตาไม่มีใครกินหรือเดินเบี้ย',
  repeat: 'ตำแหน่งเดิมซ้ำสามครั้ง',
  material: 'หมากไม่พอรุกจน',
} as const;
const colorOf = (v: ChessSq): 0 | 1 => (v === v.toUpperCase() ? 0 : 1);

const chips = new Map<SetName, HTMLCanvasElement>();
/** A 7 px chip in the colour of a set, for the corner of a portrait. */
function chipOf(set: SetName): HTMLCanvasElement {
  let c = chips.get(set);
  if (!c) {
    const body = SET_BODY[set];
    c = sprite(7, 7, (p) => {
      for (let y = 0; y < 7; y++)
        for (let x = 0; x < 7; x++) {
          if ((x === 0 || x === 6) && (y === 0 || y === 6)) continue;
          const e = Math.min(x, y, 6 - x, 6 - y);
          p(x, y, e === 0 ? OUTLINE : body);
        }
    });
    chips.set(set, c);
  }
  return c;
}

const materialOf = (board: readonly ChessSq[], color: 0 | 1) =>
  board.reduce((n, v) => (v && colorOf(v) === color ? n + VALUE[kindOf(v)] : n), 0);

/** Pieces a seat has taken: one picture per kind with ×N, and the material lead if it has one. */
function Tray({ taken, set, lead }: { taken: ChessSq[]; set: SetName; lead: number }) {
  const count = new Map<Kind, number>();
  for (const v of taken) count.set(kindOf(v), (count.get(kindOf(v)) ?? 0) + 1);
  return (
    <fieldset class="ch-tray" aria-label="หมากที่กินได้">
      {taken.length === 0 && <span class="none">ยังไม่ได้กินหมาก</span>}
      {ORDER.filter((k) => count.get(k)).map((k) => (
        <span key={k} class="ch-took" data-kind={k}>
          <img src={spriteUrl(set, k)} alt="" />
          {count.get(k)! > 1 && <b>×{count.get(k)}</b>}
        </span>
      ))}
      {lead > 0 && <span class="adv">+{lead}</span>}
    </fieldset>
  );
}

/** The moves as rows: 1. e4 e5 (the list scrolls to the newest). */
function MoveRows({ moves }: { moves: string[] }) {
  const rows: [number, string, string][] = [];
  for (let i = 0; i < moves.length; i += 2) rows.push([i / 2 + 1, moves[i]!, moves[i + 1] ?? '']);
  const last = moves.length - 1;
  return (
    <ol
      ref={(el) => {
        if (el) el.scrollTop = el.scrollHeight;
      }}
    >
      {rows.map(([n, w, b], k) => (
        <li key={n}>
          <span>{n}</span>
          <span>{w && <i class={k * 2 === last ? 'cur' : ''}>{w}</i>}</span>
          <span>{b && <i class={k * 2 + 1 === last ? 'cur' : ''}>{b}</i>}</span>
        </li>
      ))}
    </ol>
  );
}

const KEY_TEXT = (
  <div class="key">
    <b>ตัวหมาก</b> K ราชา · Q ราชินี · R เรือ · B บิชอป · N ม้า · เบี้ยไม่มีตัวอักษร
    <br />
    <b>สัญลักษณ์</b> x กิน · + รุก · # รุกจน · O-O เข้าป้อม · =Q เลื่อนขั้น
  </div>
);

/** The chess screen: the same stage, seats and footer as ฮอส, with a pixel board you play by tapping a piece and then a square. */
export function ChessTable(props: GameTableProps) {
  const [says, setSays] = useState<Record<number, string>>({});
  const [banner, setBanner] = useState<{ main: string; sub: string; key: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [promo, setPromo] = useState<{ from: number; to: number } | null>(null);
  const [hist, setHist] = useState(false);
  const conn = useTableConnection<ChessView, Out>(props, (c) => {
    c.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
  });
  const view = conn.view.value;
  const now = useCountdown(view?.deadline);
  useRulesNotice(view?.rules, view?.next, chessLines);

  const boardKey = view ? `${view.round}|${view.moves.length}|${view.phase}` : '';
  const prev = useRef({ round: -1, n: -1, phase: '' });
  useEffect(() => {
    setSel(null);
    setPromo(null);
    if (!view) return;
    const p = prev.current;
    if (p.round === view.round && p.n >= 0 && view.moves.length > p.n) {
      const san = view.moves[view.moves.length - 1]!;
      sfx.card();
      if (san.includes('x')) setTimeout(() => sfx.pop(), 120);
      if (san.includes('+') || san.includes('#')) setTimeout(() => sfx.knock(), 260);
    }
    const over = view.phase === 'gameover' || view.phase === 'matchover';
    if (view.phase !== p.phase && over && p.phase === 'play') {
      if (view.winner === null) sfx.chip();
      else if (view.winner === view.you) sfx.win();
      else if (view.you !== null) sfx.lose();
      const match = view.phase === 'matchover';
      const wn = view.winner;
      const nm = wn === null ? '' : wn === view.you ? 'คุณ' : (view.seats[wn]?.name ?? '');
      const main =
        view.reason === 'mate'
          ? 'รุกจน!'
          : view.reason === 'stalemate'
            ? 'อับ เสมอ'
            : wn === null
              ? 'เสมอ'
              : wn === view.you
                ? match
                  ? 'คุณชนะแมตช์!'
                  : 'คุณชนะ!'
                : view.you === null
                  ? `${nm} ชนะ!`
                  : 'คุณแพ้';
      const why =
        wn !== null && view.reason === 'mate' ? `${nm}ชนะ${match ? 'แมตช์' : ''}` : view.reason ? WHY[view.reason] : '';
      setBanner({ main, sub: `${why} · ${view.seats[0]?.wins ?? 0} : ${view.seats[1]?.wins ?? 0}`, key: Date.now() });
    }
    prev.current = { round: view.round, n: view.moves.length, phase: view.phase };
  }, [boardKey]);
  // a new board closes the banner of the last one
  useEffect(() => {
    if (view?.phase === 'play') setBanner(null);
  }, [view?.round]);

  const send = conn.send.bind(conn);
  const you = view?.you ?? null;
  const playing = view?.phase === 'play';
  // the house can set a table to people only (the table refuses bots then too); the header says so
  const bots = botsAllowed(props.summary?.rules);
  const myTurn = playing && view?.turn === you && you !== null;
  const left = secondsLeft(view?.deadline, now);
  const colorOfSeat = (i: 0 | 1): 0 | 1 => (view ? (i === view.white ? 0 : 1) : i);
  const sets = PAIR_SETS[view?.rules.pieces ?? 'wb'];
  const setOfSeat = (i: 0 | 1) => sets[colorOfSeat(i)];
  const name = (seat: 0 | 1 | null) =>
    seat === null ? '' : seat === you ? 'คุณ' : (view?.seats[seat]?.name ?? `ที่ ${seat + 1}`);
  const close = () => {
    if (you !== null && !playing) send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };

  const targets = useMemo(() => {
    if (!view || !myTurn || sel === null) return [];
    const pc = view.board[sel];
    return view.legal
      .filter(([f]) => f === sel)
      .map(([, to]) => ({
        to,
        cap: !!view.board[to] || (!!pc && kindOf(pc) === 'P' && (to & 7) !== (sel & 7)),
      }));
  }, [view, myTurn, sel]);

  const pick = (i: number) => {
    if (!view || !myTurn || promo) return;
    if (sel !== null && targets.some((t) => t.to === i)) {
      const pc = view.board[sel];
      if (pc && kindOf(pc) === 'P' && (i >> 3 === 0 || i >> 3 === 7)) {
        setPromo({ from: sel, to: i });
        return;
      }
      send({ t: 'move', from: sel, to: i });
      setSel(null);
      return;
    }
    setSel(i !== sel && view.legal.some(([f]) => f === i) ? i : null);
  };
  const choose = (p: ChessPromo | null) => {
    if (!promo) return;
    if (p) {
      send({ t: 'move', from: promo.from, to: promo.to, promo: p });
      setSel(null);
    }
    setPromo(null);
  };

  const inCheck = !!view && view.check >= 0;
  const youInCheck = inCheck && view?.turn === you && you !== null;
  const offeredToMe = !!view && view.offer !== null && you !== null && view.offer !== you;
  const iOffered = !!view && view.offer !== null && view.offer === you;

  let status: preact.ComponentChildren = 'กำลังต่อกระดาน…';
  if (view) {
    if (playing) {
      const side = SET_NAME[setOfSeat(view.turn!)];
      if (myTurn)
        status = youInCheck ? (
          <>
            <em>คุณถูกรุก!</em> · ต้องหนี บัง หรือกินตัวที่รุก
          </>
        ) : sel !== null ? (
          'เลือกช่องที่จะเดิน · จุดเหลือง = เดินได้ · วงแดง = กินได้'
        ) : (
          `ตาคุณ (${side}) · แตะหมากเพื่อดูช่องที่เดินได้`
        );
      else status = `รอ ${name(view.turn)} (${side})${inCheck ? ' · ถูกรุก' : ''}`;
    } else if (view.phase === 'gameover' || view.phase === 'matchover') {
      const match = view.phase === 'matchover' ? 'แมตช์' : '';
      const why = view.reason ? WHY[view.reason] : '';
      status =
        view.winner === null
          ? `เสมอ · ${why}`
          : view.winner === you && you !== null
            ? `คุณชนะ${match}! · ${why}`
            : `${name(view.winner)} ชนะ${match}! · ${why}`;
    } else status = view.seats[0] && view.seats[1] ? 'พร้อมแล้ว กดเริ่มได้เลย' : 'รอคนนั่งครบสองคน';
  }

  const seat = (i: 0 | 1) => {
    const s = view?.seats[i] ?? null;
    if (s) ensureSeatPerson(props.house, s, i === you);
    const color = colorOfSeat(i);
    const taken = (view?.caps ?? []).filter((v) => colorOf(v) !== color);
    const lead = view ? materialOf(view.board, color) - materialOf(view.board, color === 0 ? 1 : 0) : 0;
    const mySet = setOfSeat(i);
    return (
      <BoardSeat
        className="ch-seat"
        seat={s}
        mine={i === you}
        turn={playing && view?.turn === i}
        deadline={view?.deadline ?? null}
        say={says[i]}
        chip={<Sprite src={chipOf(mySet)} scale={3} />}
        meta={
          <>
            ชนะ {s?.wins ?? 0}/{view?.rules.target} · {SET_NAME[mySet]}
          </>
        }
        extra={
          s ? (
            <>
              <Tray taken={taken} set={sets[color === 0 ? 1 : 0]} lead={lead} />
              {s.bot && you !== null && !playing && (
                <button type="button" class="btn sm" onClick={() => send({ t: 'kickBot', seat: i })}>
                  ให้บอทลุก
                </button>
              )}
            </>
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
              <button type="button" class="btn sm" onClick={() => send({ t: 'addBot', seat: i, style: 'easy' })}>
                มือใหม่
              </button>
            </>
          ) : (
            <small>รอเพื่อนมานั่ง</small>
          )
        }
      />
    );
  };
  const mine = (you ?? view?.white ?? 0) as 0 | 1;
  const myColor = you === null ? 0 : colorOfSeat(you);
  const lastSan = view?.moves[view.moves.length - 1];

  return (
    <section class="tview bk-view ch-view" aria-label="วงหมากรุกสากล" data-spectate={props.spectate ? '1' : undefined}>
      <TableHeader
        voice={props.voice}
        title="วงหมากรุกสากล"
        summary={props.summary}
        sub={
          view
            ? `กระดานที่ ${view.round || '-'} · ชนะก่อน ${view.rules.target} กระดานได้แมตช์ · เวลาต่อตา ${view.rules.turnSeconds} วิ`
            : 'กำลังต่อกระดาน…'
        }
        pending={!!view?.next}
        offline={!conn.online.value && !!view}
        backLabel={you !== null && !playing ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        onBack={close}
        openRules={props.openRules}
      />
      <div class="ch-mid">
        <BoardStage
          want={CHESS_WANT}
          top={seat(mine === 0 ? 1 : 0)}
          bottom={seat(mine)}
          banner={
            <>
              {banner && (
                <div class="banner show" key={banner.key}>
                  <b>{banner.main}</b>
                  <small>{banner.sub}</small>
                </div>
              )}
              {hist && view && (
                <div class="ch-sheet" role="dialog" aria-label="ประวัติการเดิน">
                  <h4>ประวัติการเดิน</h4>
                  {view.moves.length ? <MoveRows moves={view.moves} /> : <div class="empty">ยังไม่มีการเดิน</div>}
                  {KEY_TEXT}
                </div>
              )}
            </>
          }
          board={(fit) => (
            <>
              {promo ? (
                <span class="bk-tag ch-tag dark">เลื่อนขั้นเป็น?</span>
              ) : (
                inCheck && playing && <span class="bk-tag ch-tag">รุก!</span>
              )}
              <ChessBoard
                board={view?.board ?? []}
                fit={fit}
                flip={you !== null && myColor === 1}
                pair={view?.rules.pieces ?? 'wb'}
                last={view?.last ?? null}
                check={view?.check ?? -1}
                sel={sel}
                targets={targets}
                enabled={!!myTurn}
                promo={promo ? { to: promo.to, white: myColor === 0 } : null}
                onSquare={pick}
                onPromo={choose}
              />
            </>
          )}
        />
        <aside class="ch-moves" aria-label="ประวัติการเดิน">
          <h4>ประวัติการเดิน</h4>
          {view?.moves.length ? (
            <MoveRows moves={view.moves} />
          ) : (
            <div class="empty">
              ยังไม่มีการเดิน
              <br />
              ฝ่ายขาวเดินก่อน
            </div>
          )}
          {KEY_TEXT}
        </aside>
      </div>
      <footer class="t-actions bk-foot ch-foot">
        <p class="bk-status ch-status" aria-live="polite">
          {status}
          {playing && left !== null && <span class="bk-left">{left} วิ</span>}
        </p>
        {lastSan && (
          <span class="ch-last">
            ล่าสุด <b>{lastSan}</b>
          </span>
        )}
        {view && view.moves.length > 0 && (
          <button type="button" class="btn sm ch-histbtn" aria-expanded={hist} onClick={() => setHist(!hist)}>
            ประวัติ {hist ? '▴' : '▾'}
          </button>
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
        {you !== null && playing && (
          <div class="bk-acts2">
            {offeredToMe ? (
              <>
                <span class="ch-offer">อีกฝั่งเสนอเสมอ</span>
                <button type="button" class="btn sm primary" onClick={() => send({ t: 'acceptDraw' })}>
                  ตกลงเสมอ
                </button>
                <button type="button" class="btn sm" onClick={() => send({ t: 'declineDraw' })}>
                  ปฏิเสธ
                </button>
              </>
            ) : iOffered ? (
              <button type="button" class="btn sm" disabled>
                รออีกฝั่งตอบ…
              </button>
            ) : (
              <ConfirmButton label="เสนอเสมอ" confirm="ยืนยันเสนอเสมอ" onConfirm={() => send({ t: 'offerDraw' })} />
            )}
            <ConfirmButton label="ยอมแพ้" confirm="ยืนยันยอมแพ้" onConfirm={() => send({ t: 'resign' })} />
          </div>
        )}
      </footer>
    </section>
  );
}

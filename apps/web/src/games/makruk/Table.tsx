import {
  botsAllowed,
  type CoreMessage,
  type MakrukCountView,
  type MakrukMessage,
  type MakrukSq,
  type MakrukView,
  makrukMaterial,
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
import { type MkKind, type MkSide, mkKindOf, mkSideOf, pieceSprite, SIDE_BODY, SIDE_NAME } from './art';
import { MAKRUK_WANT, MakrukBoard } from './MakrukBoard';
import { makrukLines } from './rules';

type Out = CoreMessage | MakrukMessage;
const ORDER: MkKind[] = ['R', 'N', 'S', 'M', 'F', 'P'];
const WHY = {
  mate: 'รุกจน',
  resign: 'อีกฝั่งยอมแพ้',
  agreed: 'ตกลงเสมอกัน',
  stalemate: 'อับ ไม่มีทางเดินแต่ไม่ถูกรุก',
  material: 'เหลือขุนเปล่าทั้งสองฝั่ง',
  repeat: 'ตำแหน่งเดิมซ้ำสามครั้ง',
  counted: 'นับครบแล้วยังไล่ไม่จน',
  countmate: 'ฝ่ายที่นับรุกจนระหว่างนับ จึงได้แค่เสมอ',
} as const;

const chips = new Map<MkSide, HTMLCanvasElement>();
/** A 7 px chip in the colour of a side, for the corner of a portrait. */
function chipOf(side: MkSide): HTMLCanvasElement {
  let c = chips.get(side);
  if (!c) {
    c = sprite(7, 7, (p) => {
      for (let y = 0; y < 7; y++)
        for (let x = 0; x < 7; x++) {
          if ((x === 0 || x === 6) && (y === 0 || y === 6)) continue;
          p(x, y, Math.min(x, y, 6 - x, 6 - y) === 0 ? OUTLINE : SIDE_BODY[side]);
        }
    });
    chips.set(side, c);
  }
  return c;
}

/** Pieces a seat has taken: one picture per kind with ×N, and the material lead (in เบี้ย) if it has one. */
function Tray({ taken, lead }: { taken: MakrukSq[]; lead: number }) {
  const count = new Map<MkKind, number>();
  for (const v of taken) count.set(mkKindOf(v), (count.get(mkKindOf(v)) ?? 0) + 1);
  const side = taken[0] ? mkSideOf(taken[0]) : 0;
  return (
    <fieldset class="ch-tray" aria-label="หมากที่กินได้">
      {taken.length === 0 && <span class="none">ยังไม่ได้กินหมาก</span>}
      {ORDER.filter((k) => count.get(k)).map((k) => (
        <span key={k} class="ch-took mk-took" data-kind={k}>
          <Sprite src={pieceSprite(k, side)} scale={1} />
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
    <b>ตัวหมาก</b> K ขุน · M เม็ด · S โคน · N ม้า · R เรือ · F เบี้ยหงาย · เบี้ยไม่มีตัวอักษร
    <br />
    <b>สัญลักษณ์</b> x กิน · + รุก · # รุกจน · =F หงายเบี้ย
  </div>
);

/**
 * The count now running, in words: "นับศักดิ์กระดาน 12/64 · ก นับ". Once the count is full the chaser has one move left
 * to mate. The number is what the counter has said so far (a pieces' count starts from the pieces on the board).
 */
function countText(c: MakrukCountView, who: (s: 0 | 1) => string): string {
  const what = c.kind === 'board' ? 'นับศักดิ์กระดาน' : 'นับศักดิ์หมาก';
  const chaser = c.seat === 0 ? 1 : 0;
  if (c.n >= c.limit) return `${what} ครบ ${c.limit} · ตาสุดท้ายของ ${who(chaser)}`;
  return `${what} ${c.n}/${c.limit} · ${who(c.seat)} นับ`;
}

/** The หมากรุกไทย screen: the chess table's stage, seats and footer, with a plain pixel board and the counting rules. */
export function MakrukTable(props: GameTableProps) {
  const [says, setSays] = useState<Record<number, string>>({});
  const [banner, setBanner] = useState<{ main: string; sub: string; key: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [hist, setHist] = useState(false);
  const conn = useTableConnection<MakrukView, Out>(props, (c) => {
    c.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
  });
  const view = conn.view.value;
  const now = useCountdown(view?.deadline);
  useRulesNotice(view?.rules, view?.next, makrukLines);

  const boardKey = view ? `${view.round}|${view.moves.length}|${view.phase}|${view.count?.kind ?? ''}` : '';
  const prev = useRef({ round: -1, n: -1, phase: '', count: '' });
  useEffect(() => {
    setSel(null);
    if (!view) return;
    const p = prev.current;
    if (p.round === view.round && p.n >= 0 && view.moves.length > p.n) {
      const san = view.moves[view.moves.length - 1]!;
      sfx.card();
      if (san.includes('x')) setTimeout(() => sfx.pop(), 120);
      if (san.includes('+') || san.includes('#')) setTimeout(() => sfx.knock(), 260);
    }
    if (p.round === view.round && view.count && p.count !== view.count.kind) sfx.chip();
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
            : view.reason === 'counted' || view.reason === 'countmate'
              ? 'นับครบ เสมอ'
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
    prev.current = { round: view.round, n: view.moves.length, phase: view.phase, count: view.count?.kind ?? '' };
  }, [boardKey]);
  // a new board closes the banner of the last one
  useEffect(() => {
    if (view?.phase === 'play') setBanner(null);
  }, [view?.round]);

  const send = conn.send.bind(conn);
  const you = view?.you ?? null;
  const playing = view?.phase === 'play';
  // the house can set a table to people only (the table refuses bots then too)
  const bots = botsAllowed(props.summary?.rules);
  const myTurn = playing && view?.turn === you && you !== null;
  const left = secondsLeft(view?.deadline, now);
  const sideOfSeat = (i: 0 | 1): MkSide => (view ? (i === view.white ? 0 : 1) : i);
  const name = (seat: 0 | 1 | null) =>
    seat === null ? '' : seat === you ? 'คุณ' : (view?.seats[seat]?.name ?? `ที่ ${seat + 1}`);
  const close = () => {
    if (you !== null && !playing) send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };

  const targets = useMemo(() => {
    if (!view || !myTurn || sel === null) return [];
    return view.legal.filter(([f]) => f === sel).map(([, to]) => ({ to, cap: !!view.board[to] }));
  }, [view, myTurn, sel]);

  const pick = (i: number) => {
    if (!view || !myTurn) return;
    if (sel !== null && targets.some((t) => t.to === i)) {
      send({ t: 'move', from: sel, to: i });
      setSel(null);
      return;
    }
    setSel(i !== sel && view.legal.some(([f]) => f === i) ? i : null);
  };

  const inCheck = !!view && view.check >= 0;
  const youInCheck = inCheck && view?.turn === you && you !== null;
  const offeredToMe = !!view && view.offer !== null && you !== null && view.offer !== you;
  const iOffered = !!view && view.offer !== null && view.offer === you;

  let status: preact.ComponentChildren = 'กำลังต่อกระดาน…';
  if (view) {
    if (playing) {
      const side = SIDE_NAME[sideOfSeat(view.turn!)];
      if (myTurn)
        status = youInCheck ? (
          <>
            <em>คุณถูกรุก!</em> · ต้องหนี บัง หรือกินตัวที่รุก
          </>
        ) : sel !== null ? (
          'เลือกช่องที่จะเดิน · จุดเหลือง = เดินได้ · วงแดง = กินได้'
        ) : view.canCount ? (
          `ตาคุณ (${side}) · เริ่มนับศักดิ์กระดานได้ ถ้าไม่อยากเสี่ยงแพ้`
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
    const side = sideOfSeat(i);
    const taken = (view?.caps ?? []).filter((v) => mkSideOf(v) !== side);
    const lead = view
      ? Math.round((makrukMaterial(view.board, side) - makrukMaterial(view.board, side === 0 ? 1 : 0)) / 100)
      : 0;
    return (
      <BoardSeat
        className="ch-seat"
        seat={s}
        mine={i === you}
        turn={playing && view?.turn === i}
        deadline={view?.deadline ?? null}
        say={says[i]}
        chip={<Sprite src={chipOf(side)} scale={3} />}
        meta={
          <>
            ชนะ {s?.wins ?? 0}/{view?.rules.target} · {SIDE_NAME[side]}
          </>
        }
        extra={
          s ? (
            <>
              <Tray taken={taken} lead={lead} />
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
  const mySide = you === null ? 0 : sideOfSeat(you);
  const lastSan = view?.moves[view.moves.length - 1];
  const count = playing ? (view?.count ?? null) : null;

  return (
    <section
      class="tview bk-view ch-view mk-view"
      aria-label="วงหมากรุกไทย"
      data-spectate={props.spectate ? '1' : undefined}
    >
      <TableHeader
        voice={props.voice}
        title="วงหมากรุกไทย"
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
          want={MAKRUK_WANT}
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
              {inCheck && playing && <span class="bk-tag ch-tag">รุก!</span>}
              <MakrukBoard
                board={view?.board ?? []}
                fit={fit}
                flip={you !== null && mySide === 1}
                last={view?.last ?? null}
                check={view?.check ?? -1}
                sel={sel}
                targets={targets}
                enabled={!!myTurn}
                onSquare={pick}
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
        {count && (
          <span class="mk-count" data-kind={count.kind} data-n={count.n} data-limit={count.limit}>
            {countText(count, name)}
          </span>
        )}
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
        {you !== null && playing && view && (
          <div class="bk-acts2">
            {view.canCount && (
              <button type="button" class="btn sm" onClick={() => send({ t: 'count' })}>
                เริ่มนับ
              </button>
            )}
            {view.canStop && (
              <button type="button" class="btn sm" onClick={() => send({ t: 'stopCount' })}>
                หยุดนับ
              </button>
            )}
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
            ) : view.canOffer ? (
              <ConfirmButton label="เสนอเสมอ" confirm="ยืนยันเสนอเสมอ" onConfirm={() => send({ t: 'offerDraw' })} />
            ) : null}
            <ConfirmButton label="ยอมแพ้" confirm="ยืนยันยอมแพ้" onConfirm={() => send({ t: 'resign' })} />
          </div>
        )}
      </footer>
    </section>
  );
}

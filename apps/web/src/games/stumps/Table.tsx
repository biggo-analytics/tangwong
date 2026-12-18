import {
  type BotStyle,
  botsAllowed,
  type CoreMessage,
  STUMPS_MIN_PLAYERS,
  STUMPS_REVEAL_MS,
  type StumpsCounts,
  type StumpsMessage,
  type StumpsView,
} from '@tangwong/games';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { lzReady, porSrc, sprite } from '../../art/art.js';
import { drawBurrow, drawGround, drawPile, drawStump, fruitCanvas } from '../../art/stumps.js';
import { ensureSeatPerson, Sprite } from '../board/Seat';
import {
  type GameTableProps,
  Icon,
  seatPortrait,
  secondsLeft,
  sfx,
  TableHeader,
  TurnRing,
  useCountdown,
  useRulesNotice,
  useTableConnection,
} from '../kit';
import {
  Bubble,
  beforeStump,
  bubbleLines,
  FlyingFruit,
  flightsOf,
  reducedMotion,
  type Spot,
  Token,
  tokenSpots,
} from './Cards';
import { LAYOUTS, SCENE_W, sceneScale } from './layout';
import { stumpsLines } from './rules';
import '../../styles/stumps.css';

type Out = CoreMessage | StumpsMessage;
const KIND_NAMES = ['แอปเปิ้ล', 'โอ๊ก', 'พลัม', 'ลูกสนทอง'];
const BOTS: [BotStyle, string][] = [
  ['easy', 'มือใหม่'],
  ['bold', 'ใจถึง'],
  ['hard', 'เซียน'],
];
/** What a burrow is drawn with when only its stage is known (others never learn the real count). */
/** The banner row above the scene, in screen pixels. */
const BANNER_H = 40;
const STAGE_SAMPLE = [0, 2, 8, 20, 30];
const sum = (c: StumpsCounts | undefined | null) => (c ? c.reduce((a, b) => a + b, 0) : 0);

/** A small green leaf tick (7 x 6 art pixels): this person has chosen, and nothing about what. */
function drawLeaf(g: CanvasRenderingContext2D, x: number, y: number) {
  const px = (dx: number, dy: number, w: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x + dx, y + dy, w, 1);
  };
  px(4, 0, 2, '#2e5a24');
  px(2, 1, 4, '#5fae45');
  px(1, 2, 5, '#7bd05a');
  px(0, 3, 5, '#5fae45');
  px(1, 4, 3, '#2e5a24');
  px(0, 5, 2, '#2e5a24');
}

export function StumpsTable(props: GameTableProps) {
  const conn = useTableConnection<StumpsView, Out>(props);
  const view = conn.view.value;
  const now = useCountdown(view?.deadline);
  useRulesNotice(view?.rules, view?.next, stumpsLines);
  const send = conn.send.bind(conn);
  const you = view?.you ?? null;
  const playing = view?.phase === 'choose';
  const over = view?.phase === 'over';
  const bots = botsAllowed(props.summary?.rules);
  const left = secondsLeft(view?.deadline, now);
  // before the deal `players` is empty: the people seated are the players-to-be
  const seated = view?.seats.flatMap((s, i) => (s ? [i] : [])) ?? [];
  const players = view && view.phase !== 'waiting' ? view.players : seated;
  const n = players.length;
  const layout = LAYOUTS[Math.min(6, Math.max(3, n))]!;
  const mineRest = you !== null && !!view?.rest[you];
  const canPick = playing && you !== null && players.includes(you) && !mineRest;
  const name = (i: number) => (i === you ? 'คุณ' : (view?.seats[i]?.name ?? `ที่ ${i + 1}`));
  // slot 0 is me (or the first player for a spectator); the rest go round in seat order
  const order = (() => {
    const base = you !== null && players.includes(you) ? you : (players[0] ?? 0);
    const at = Math.max(0, players.indexOf(base));
    return players.map((_, k) => players[(at + k) % players.length]!);
  })();

  const lastTurn = view?.last?.turn ?? 0;
  const seenTurn = useRef(0);
  const primed = useRef(false);
  // a revealed round: its tokens and flights show for REVEAL_MS; 'lag' keeps the stumps as they were while the fruit leaves
  const [closed, setClosed] = useState(false);
  // the end of the game: the win banner first, and when it fades the result popup opens
  const [popup, setPopup] = useState(false);
  useEffect(() => {
    setClosed(false);
    setPopup(false);
    if (view?.phase !== 'over') return;
    const t = setTimeout(() => setPopup(true), reducedMotion() ? 0 : 1900);
    return () => clearTimeout(t);
  }, [view?.phase]);
  const [reveal, setReveal] = useState<{ turn: number; lag: boolean } | null>(null);
  useEffect(() => {
    if (!view) return;
    // a round already revealed when I open the table is not replayed
    const first = !primed.current;
    primed.current = true;
    if (first) seenTurn.current = lastTurn;
    if (lastTurn > seenTurn.current) {
      seenTurn.current = lastTurn;
      {
        sfx.flip();
        const still = reducedMotion();
        setReveal({ turn: lastTurn, lag: !still });
        const t1 = setTimeout(() => setReveal((r) => (r && r.turn === lastTurn ? { ...r, lag: false } : r)), 900);
        const t2 = setTimeout(() => setReveal((r) => (r && r.turn === lastTurn ? null : r)), STUMPS_REVEAL_MS);
        return () => {
          clearTimeout(t1);
          clearTimeout(t2);
        };
      }
    }
  }, [lastTurn, !!view]);
  useEffect(() => {
    if (over && you !== null) (view?.winners.includes(you) ? sfx.win : sfx.lose)();
  }, [over]);

  const choose = (k: 'stump' | 'steal' | 'store', i?: number) => {
    if (canPick) send(i === undefined ? { t: 'pick', k } : { t: 'pick', k, n: i });
  };
  const mine = view?.choice ?? null;
  const picked = (k: string, i?: number) =>
    !!mine && mine.k === k && (i === undefined || ('n' in mine && mine.n === i));

  // the scene: grass, stumps with their piles, burrows, people
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(2);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // the largest scale that fits the room the game panel really has (less the banner row above the scene)
    const fit = () => setScale(sceneScale(el.clientWidth, el.clientHeight - BANNER_H, layout.h));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout.h]);
  useEffect(() => {
    const c = cv.current;
    if (!c || !view) return;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    drawGround(g, SCENE_W, layout.h);
    view.stumps.forEach((st, i) => {
      const at = layout.stumps[i];
      if (!at) return;
      const { top } = drawStump(g, at[0], at[1], 11 + i * 7);
      const was =
        reveal?.lag && view.last ? beforeStump(st, view.last.stumps[i]?.took ?? null, view.last.added[i]) : st;
      drawPile(g, top, was, 5 + i);
    });
    order.forEach((seat, k) => {
      const sl = layout.slots[k];
      if (!sl) return;
      const isMe = seat === you;
      const count = isMe && view.mine ? sum(view.mine) : (STAGE_SAMPLE[view.stages[seat] ?? 0] ?? 0);
      drawBurrow(g, sl.bx, sl.by, count, 3 + k * 5, isMe);
      const s = view.seats[seat];
      if (s) ensureSeatPerson(props.house, s, isMe);
      const pid = s ? seatPortrait(s) : 'jam';
      // only a layered look has a sitting frame; the chibi's sitting frame is a dark blob, so it stands.
      // ไอ้ด่าง (the easy bot) is a dog with no body palette: it shows its face, like at the card tables
      if (pid === 'dang') g.drawImage(porSrc(pid), sl.x, sl.y + 10);
      else
        g.drawImage(sprite(pid, lzReady(pid) ? sl.dir : 'down', 0, lzReady(pid)), sl.x, sl.y + (lzReady(pid) ? 0 : 4));
      if (playing && view.chosen[seat] && !reveal) drawLeaf(g, sl.x + 5, sl.y - 9);
    });
  }, [view, scale, reveal]);

  // tokens and flights of the round that just opened
  const slotOf = (seat: number) => order.indexOf(seat);
  const at = (seat: number): [number, number] => {
    const sl = layout.slots[slotOf(seat)];
    return sl ? [(sl.x + 8) * scale, (sl.y + 12) * scale] : [0, 0];
  };
  // a ring (the round's timer) round everyone who has not chosen yet, and the basket in front of every person
  const boxW = SCENE_W * scale;
  const seatBox = order.map((seat, k) => {
    const sl = layout.slots[k];
    if (!sl || !view) return null;
    const cx = (sl.x + 8) * scale;
    const waiting = playing && !view.chosen[seat] && !view.rest[seat];
    return (
      <div key={seat}>
        {waiting && (
          <div
            class="stp-ringbox"
            style={{
              left: `${(sl.x + 8 - 17) * scale}px`,
              top: `${(sl.y + 16 - 17) * scale}px`,
              width: `${34 * scale}px`,
              height: `${34 * scale}px`,
            }}
          >
            <TurnRing deadline={view.deadline} label="เวลาเลือก" />
          </div>
        )}
        {view.phase !== 'waiting' && (
          <div
            class="stp-strip"
            data-mine={seat === you ? '1' : undefined}
            style={{ left: `${Math.max(0, Math.min(boxW - 76, cx - 38))}px`, top: `${(sl.y + 36) * scale}px` }}
          >
            <small>
              {name(seat)}
              {view.rest[seat] ? ' · พัก' : ''}
            </small>
            <span class="stp-grid" role="img" aria-label={`ตะกร้าของ${name(seat)}`}>
              {(view.baskets[seat] ?? [0, 0, 0, 0]).map((n, k) => (
                <span key={KIND_NAMES[k]} class={n ? 'stp-c' : 'stp-c zero'} title={KIND_NAMES[k]}>
                  <Sprite src={fruitCanvas(k)} scale={1} />
                  {n}
                </span>
              ))}
            </span>
          </div>
        )}
      </div>
    );
  });
  // the things I can pick are buttons over the scene: a stump, another person (or their basket), my own burrow
  const target = (key: string, label: string, on: boolean, box: [number, number, number, number], run: () => void) => (
    <button
      type="button"
      key={key}
      class={`stp-target${on ? ' on' : ''}`}
      aria-label={label}
      aria-pressed={on}
      onClick={run}
      style={{ left: `${box[0]}px`, top: `${box[1]}px`, width: `${box[2]}px`, height: `${box[3]}px` }}
    />
  );
  const targets: ComponentChildren[] = [];
  if (canPick && view) {
    view.stumps.forEach((st, i) => {
      const at0 = layout.stumps[i];
      if (at0)
        targets.push(
          target(
            `s${i}`,
            `ตอ ${i + 1} (${sum(st)})`,
            picked('stump', i),
            [(at0[0] - 22) * scale, (at0[1] - 26) * scale, 44 * scale, 32 * scale],
            () => choose('stump', i),
          ),
        );
    });
    order.forEach((seat, k) => {
      const sl = layout.slots[k];
      if (!sl) return;
      if (seat === you)
        targets.push(
          target(
            'store',
            'เก็บเข้าโพรง',
            picked('store'),
            [(sl.bx - 15) * scale, (sl.by - 20) * scale, 30 * scale, 24 * scale],
            () => choose('store'),
          ),
        );
      else
        targets.push(
          target(
            `t${seat}`,
            `ขโมยจาก ${name(seat)}`,
            picked('steal', seat),
            [Math.max(0, Math.min(boxW - 76, (sl.x + 8) * scale - 38)), (sl.y - 2) * scale, 46, 38 * scale + 34],
            () => choose('steal', seat),
          ),
        );
    });
  }
  const labels =
    view?.phase !== 'waiting' && view
      ? view.stumps.map((st, i) => {
          const at0 = layout.stumps[i];
          return at0 ? (
            <span
              key={`c${i}`}
              class="stp-cnt"
              style={{ left: `${(at0[0] + 12) * scale}px`, top: `${(at0[1] - 20) * scale}px` }}
            >
              {sum(st)}
            </span>
          ) : null;
        })
      : null;
  const stash =
    view?.mine && layout.slots[0] ? (
      <div
        class="stp-strip stp-stash"
        role="img"
        aria-label="คลังโพรงของฉัน (เห็นเฉพาะฉัน)"
        style={{
          left: `${Math.max(0, Math.min(boxW - 76, layout.slots[0].bx * scale - 38))}px`,
          top: `${(layout.slots[0].by + 3) * scale}px`,
        }}
      >
        <small>โพรงฉัน</small>
        <span class="stp-grid">
          {view.mine.map((n, k) => (
            <span key={KIND_NAMES[k]} class={n ? 'stp-c' : 'stp-c zero'} title={KIND_NAMES[k]}>
              <Sprite src={fruitCanvas(k)} scale={1} />
              {n}
            </span>
          ))}
        </span>
      </div>
    ) : null;
  let overlay: ComponentChildren = null;
  if (reveal && view?.last && view.last.turn === reveal.turn) {
    const last = view.last;
    const still = reducedMotion();
    const spots: Spot[] = tokenSpots(last, layout, slotOf, scale);
    const flights = still
      ? []
      : [
          ...last.stumps.flatMap((s, i) => {
            const st = layout.stumps[i];
            return st && s.by.length === 1 && s.took
              ? flightsOf(s.took, [st[0] * scale, (st[1] - 8) * scale], at(s.by[0]!))
              : [];
          }),
          ...last.steals.flatMap((s) => (s.why === 'ok' ? flightsOf(s.got, at(s.target), at(s.thief)) : [])),
        ];
    const bubbles = order.map((seat, k) => {
      const sl = layout.slots[k];
      const lines = bubbleLines(last, seat, name);
      if (!sl || !lines.length) return null;
      const onLeft = sl.x >= 100;
      return (
        <Bubble
          key={`b${reveal.turn}-${seat}`}
          lines={lines}
          x={onLeft ? boxW - sl.x * scale + 4 : (sl.x + 18) * scale}
          y={sl.y * scale - 2}
          onLeft={onLeft}
        />
      );
    });
    overlay = (
      <>
        {bubbles}
        {spots.map((sp) => {
          const s = view.seats[sp.seat];
          return (
            <Token key={`${reveal.turn}-${sp.seat}`} spot={sp} pid={s ? seatPortrait(s) : 'jam'} reduced={still} />
          );
        })}
        {flights.map((f, i) => (
          <FlyingFruit key={`${reveal.turn}-${i}`} f={f} delay={250} />
        ))}
      </>
    );
  }

  const close = () => {
    if (you !== null && !playing) send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };
  const freeSeat = view?.seats.findIndex((s) => !s) ?? -1;
  const last = view?.last;
  const logLines: string[] = [];
  if (last && view) {
    last.stumps.forEach((s, i) => {
      if (s.by.length > 1) logLines.push(`ตอ ${i + 1}: ${s.by.map(name).join(' กับ ')} เลือกชนกัน ไม่มีใครได้`);
      else if (s.by.length === 1 && s.took) logLines.push(`ตอ ${i + 1}: ${name(s.by[0]!)} เก็บได้ ${sum(s.took)} ชิ้น`);
    });
    for (const t of last.steals) {
      const w =
        t.why === 'ok'
          ? `ขโมยได้ ${sum(t.got)} ชิ้น`
          : t.why === 'clash'
            ? 'ขโมยชนกัน ไม่ได้อะไร'
            : t.why === 'stored'
              ? 'ไปถึงแต่ตะกร้าถูกเก็บเข้าโพรงแล้ว'
              : 'ตะกร้าว่าง';
      logLines.push(`${name(t.thief)} ขโมยจาก ${name(t.target)}: ${w}`);
    }
    for (const s of last.stored) logLines.push(`${name(s)} เก็บเข้าโพรง`);
  }

  // the win banner: who won, with the points and full sets of the first winner
  const w0 = view?.winners[0];
  const winText = !view
    ? ''
    : view.winners.includes(you ?? -1)
      ? 'คุณชนะ!'
      : `${view.winners.map(name).join(' และ ')} ชนะ!`;
  const winSub =
    view && w0 !== undefined ? `${view.scores?.[w0]?.points ?? 0} คะแนน · ${view.scores?.[w0]?.sets ?? 0} ชุด` : '';
  // the banner over the scene: the round and its timer, with a hint under it
  let head = 'กำลังต่อโต๊ะ…';
  let hint = '';
  if (view) {
    if (over) head = view.winners.includes(you ?? -1) ? 'คุณชนะ!' : `จบเกม ผู้ชนะ ${view.winners.map(name).join(', ')}`;
    else if (playing) {
      head = `รอบที่ ${view.turn}${left !== null ? ` · ${left} วิ` : ''}${view.lastTurn ? ' · รอบสุดท้าย' : ''}`;
      hint = mineRest
        ? 'รอบนี้คุณพัก (เพิ่งเก็บเข้าโพรง)'
        : canPick
          ? mine
            ? 'เลือกแล้ว เปลี่ยนใจได้จนกว่าจะเปิด'
            : 'แตะตอ / ตะกร้าคนอื่น / โพรงของคุณ'
          : 'รอเพื่อนเลือก';
    } else {
      head = n >= STUMPS_MIN_PLAYERS ? 'พร้อมแล้ว กดเริ่มได้เลย' : `ต้องมีอย่างน้อย ${STUMPS_MIN_PLAYERS} คน`;
    }
  }

  return (
    <section class="tview bk-view stp-view" aria-label="ตอไม้กลางป่า" data-spectate={props.spectate ? '1' : undefined}>
      <TableHeader
        voice={props.voice}
        title="ตอไม้กลางป่า"
        summary={props.summary}
        sub={view ? `${n} คน · ตอไม้ ${Math.max(0, n - 1)} ต้น · ในถุงเหลือ ${view.bagLeft}` : 'กำลังต่อโต๊ะ…'}
        pending={!!view?.next}
        offline={!conn.online.value && !!view}
        backLabel={you !== null && !playing ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        onBack={close}
        openRules={props.openRules}
      />
      <div class="stp-stage" ref={wrap}>
        {over && view?.scores && !popup && (
          <div class="banner show" key="win">
            <b>{winText}</b>
            <small>{winSub}</small>
          </div>
        )}
        <div class="stp-board" style={{ width: `${SCENE_W * scale}px` }}>
          <p class="stp-banner" aria-live="polite" style={{ height: `${BANNER_H}px` }}>
            <b>{head}</b>
            {hint && <small>{hint}</small>}
          </p>
          <canvas
            ref={cv}
            width={SCENE_W}
            height={layout.h}
            class="stp-scene"
            style={{ width: `${SCENE_W * scale}px`, height: `${layout.h * scale}px` }}
            role="img"
            aria-label="ฉากตอไม้กลางป่า"
          />
          <div class="stp-over" style={{ top: `${BANNER_H}px` }}>
            {labels}
            {seatBox}
            {stash}
            {targets}
            {overlay}
          </div>
        </div>
      </div>
      <div class="stp-under">
        {logLines.length > 0 && (
          <details class="stp-log" key={lastTurn}>
            <summary>ผลรอบที่ {last?.turn}</summary>
            <ul>
              {logLines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </details>
        )}

        {over && view?.scores && popup && !closed && (
          <div class="d-result stp-result" role="status" aria-label="ผลเกม">
            <h3>🏆 จบเกม</h3>
            <table>
              <thead>
                <tr>
                  <th>ผู้เล่น</th>
                  <th>แต้ม</th>
                  <th>ชุดครบ</th>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p} class={view.winners.includes(p) ? 'win' : ''}>
                    <td>{name(p)}</td>
                    <td>{view.scores?.[p]?.points}</td>
                    <td>{view.scores?.[p]?.sets}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div class="stp-result-acts">
              {you !== null && (
                <button type="button" class="btn primary" onClick={() => send({ t: 'start' })}>
                  <Icon name="play" />
                  เล่นอีกรอบ
                </button>
              )}
              <button type="button" class="btn" onClick={() => setClosed(true)}>
                ปิด
              </button>
            </div>
          </div>
        )}

        <footer class="t-actions bk-foot">
          {view && !playing && !props.spectate && (
            <div class="bk-acts2">
              {you === null ? (
                <button
                  type="button"
                  class="btn primary"
                  disabled={freeSeat < 0}
                  onClick={() => send({ t: 'sit', seat: freeSeat })}
                >
                  นั่งเล่น
                </button>
              ) : (
                <>
                  {freeSeat >= 0 &&
                    bots &&
                    BOTS.map(([style, label]) => (
                      <button
                        type="button"
                        class="btn sm"
                        key={style}
                        onClick={() => send({ t: 'addBot', seat: freeSeat, style })}
                      >
                        เติมบอท{label}
                      </button>
                    ))}
                  <button
                    type="button"
                    class="btn primary"
                    disabled={n < STUMPS_MIN_PLAYERS}
                    onClick={() => send({ t: 'start' })}
                  >
                    <Icon name="play" />
                    {over ? 'เล่นอีกรอบ' : 'เริ่มเล่น'}
                  </button>
                </>
              )}
            </div>
          )}
        </footer>
      </div>
    </section>
  );
}

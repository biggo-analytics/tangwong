import {
  type BotStyle,
  botsAllowed,
  type CoreMessage,
  STUMPS_DEFAULTS,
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
import { ClaimWin } from '../board/ClaimWin';
import { ensureSeatPerson, Sprite } from '../board/Seat';
import {
  type GameTableProps,
  Icon,
  seatPortrait,
  secondsLeft,
  sfx,
  TableHeader,
  useCountdown,
  useRulesNotice,
  useTableConnection,
} from '../kit';
import {
  Bubble,
  beforeStump,
  bubbleLines,
  Card,
  cardSpots,
  FlyingFruit,
  flightsOf,
  PickRing,
  reducedMotion,
  settleReveal,
} from './Cards';
import { HowToPlay } from './HowToPlay';
import {
  burrowRect,
  chipRect,
  histRect,
  LAYOUTS,
  pillRect,
  RING_ART,
  SCENE_W,
  sceneScale,
  stashRect,
  stumpRect,
} from './layout';
import { stumpsLines } from './rules';
import '../../styles/stumps.css';

type Out = CoreMessage | StumpsMessage;
const KIND_NAMES = ['แอปเปิ้ล', 'โอ๊ก', 'พลัม', 'ลูกสนทอง'];
const BOTS: [BotStyle, string][] = [
  ['easy', 'สายชิล'],
  ['bold', 'สายลุย'],
  ['hard', 'สายเทพ'],
];
/** What a burrow is drawn with when only its stage is known (others never learn the real count). */
/** The banner row above the scene, in screen pixels. */
const BANNER_H = 40;
/** How long a tap the table has not answered stays on screen. */
const TAP_WAIT_MS = 3000;
/** How far my faded card stands off while the last round's cards are still out, so it never hides under its twin. */
const GHOST_NUDGE = 10;
const STAGE_SAMPLE = [0, 2, 8, 20, 30];
const STAGE_LABELS = ['ว่าง', '1–4 ชิ้น', '5–15 ชิ้น', '16–25 ชิ้น', '26+ ชิ้น'];
const sum = (c: StumpsCounts | undefined | null) => (c ? c.reduce((a, b) => a + b, 0) : 0);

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
  const seenGame = useRef<number | null>(null);
  // a revealed round: its tokens and flights show for REVEAL_MS; 'lag' keeps the stumps as they were while the fruit leaves
  const [closed, setClosed] = useState(false);
  // the end of the game: the win banner first, and when it fades the result popup opens
  const [popup, setPopup] = useState(false);
  const [howTo, setHowTo] = useState(true);
  const [peekBurrow, setPeekBurrow] = useState<number | null>(null);
  useEffect(() => {
    if (view?.phase === 'waiting' || view?.phase === 'over') setPeekBurrow(null);
  }, [view?.phase]);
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
    // Turn numbers restart on a rematch. Discard any unfinished reveal from the previous game.
    // On first connection the last turn in the snapshot has already been revealed.
    if (seenGame.current !== view.round) {
      seenGame.current = view.round;
      seenTurn.current = lastTurn;
      setReveal(null);
      return;
    }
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
  }, [view?.round, lastTurn]);
  useEffect(() => {
    if (over && you !== null) (view?.winners.includes(you) ? sfx.win : sfx.lose)();
  }, [over]);

  // my tap shows at once; the table's answer takes over when it says the same, or after a while if it never does
  const [tapped, setTapped] = useState<{
    round: number;
    turn: number;
    choice: NonNullable<StumpsView['choice']>;
  } | null>(null);
  const mine =
    tapped && playing && tapped.round === view.round && tapped.turn === view.turn
      ? tapped.choice
      : (view?.choice ?? null);
  const answered = JSON.stringify(view?.choice ?? null);
  useEffect(() => {
    if (tapped && JSON.stringify(tapped.choice) === answered) setTapped(null);
  }, [answered]);
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(null), TAP_WAIT_MS);
    return () => clearTimeout(t);
  }, [tapped]);
  const choose = (k: 'stump' | 'steal' | 'store', i?: number) => {
    if (!canPick || !view) return;
    const choice = (i === undefined ? { k } : { k, n: i }) as NonNullable<StumpsView['choice']>;
    setTapped({ round: view.round, turn: view.turn, choice });
    send({ t: 'pick', ...choice });
  };
  const picked = (k: string, i?: number) =>
    !!mine && mine.k === k && (i === undefined || ('n' in mine && mine.n === i));

  // the scene: grass, stumps with their piles, burrows, people
  const cv = useRef<HTMLCanvasElement>(null);
  /** what the scene was last drawn from: most updates are somebody picking, which changes nothing in it */
  const drawn = useRef<unknown[]>([]);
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
    const piles = view.stumps.map((st, i) =>
      reveal?.lag && view.last ? beforeStump(st, view.last.stumps[i]?.took ?? null, view.last.added[i]) : st,
    );
    const seats = order.flatMap((seat, k) => {
      const sl = layout.slots[k];
      if (!sl) return [];
      const isMe = seat === you;
      const count = isMe && view.mine ? sum(view.mine) : (STAGE_SAMPLE[view.stages[seat] ?? 0] ?? 0);
      const s = view.seats[seat];
      if (s) ensureSeatPerson(props.house, s, isMe);
      const pid = s ? seatPortrait(s) : 'jam';
      // only a layered look has a sitting frame; the chibi's sitting frame is a dark blob, so it stands.
      // ไอ้ด่าง (the easy bot) is a dog with no body palette: it shows its face, like at the card tables
      const img = pid === 'dang' ? porSrc(pid) : sprite(pid, lzReady(pid) ? sl.dir : 'down', 0, lzReady(pid));
      const y = pid === 'dang' ? sl.y + 10 : sl.y + (lzReady(pid) ? 0 : 4);
      return [{ sl, k, isMe, count, img, y }];
    });
    const from = [
      c,
      layout,
      JSON.stringify([piles, seats.map((x) => [x.k, x.isMe, x.count, x.y])]),
      ...seats.flatMap((x) => [x.img, (x.img as Partial<HTMLImageElement>).complete]),
    ];
    if (from.length === drawn.current.length && from.every((x, i) => x === drawn.current[i])) return;
    drawn.current = from;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    drawGround(g, SCENE_W, layout.h);
    piles.forEach((pile, i) => {
      const at = layout.stumps[i];
      if (!at) return;
      const { top } = drawStump(g, at[0], at[1], 11 + i * 7);
      drawPile(g, top, pile, 5 + i);
    });
    for (const { sl, k, isMe, count, img, y } of seats) {
      drawBurrow(g, sl.bx, sl.by, count, 3 + k * 5, isMe);
      g.drawImage(img, sl.x, y);
    }
  }, [view, scale, reveal]);

  // tokens and flights of the round that just opened
  const slotOf = (seat: number) => order.indexOf(seat);
  const at = (seat: number): [number, number] => {
    const sl = layout.slots[slotOf(seat)];
    return sl ? [(sl.x + 8) * scale, (sl.y + 12) * scale] : [0, 0];
  };
  // a ring (the round's timer) round everyone who has not chosen yet, and the basket in front of every person
  const seatBox = order.map((seat, k) => {
    const sl = layout.slots[k];
    if (!sl || !view) return null;
    const waiting = playing && !view.chosen[seat] && !view.rest[seat];
    return (
      <div key={seat}>
        {waiting && (
          <PickRing x={(sl.x + 8) * scale} y={(sl.y + 16.5) * scale} size={RING_ART * scale} deadline={view.deadline} />
        )}
        {view.phase !== 'waiting' && (
          <div
            class="stp-strip"
            data-mine={seat === you ? '1' : undefined}
            style={{ left: `${chipRect(sl, scale).x}px`, top: `${chipRect(sl, scale).y}px` }}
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
  const rectBox = (r: { x: number; y: number; w: number; h: number }): [number, number, number, number] => [
    r.x,
    r.y,
    r.w,
    r.h,
  ];
  const targets: ComponentChildren[] = [];
  if (view && view.phase !== 'waiting') {
    order.forEach((seat, k) => {
      if (seat === you) return;
      const sl = layout.slots[k];
      if (!sl) return;
      const br = burrowRect(sl, scale);
      const st = view.stages[seat] ?? 0;
      const active = peekBurrow === seat;
      targets.push(
        <button
          type="button"
          key={`bp${seat}`}
          class={`stp-burrow-peek${active ? ' on' : ''}`}
          aria-label={`ดูระดับโพรงของ${name(seat)}`}
          aria-pressed={active}
          title={`โพรงของ${name(seat)} · ระดับ ${st} (${STAGE_LABELS[st] ?? 'ว่าง'})`}
          onClick={() => setPeekBurrow((cur) => (cur === seat ? null : seat))}
          style={{ left: `${br.x}px`, top: `${br.y}px`, width: `${br.w}px`, height: `${br.h}px` }}
        />,
      );
      if (active) {
        targets.push(
          <div
            key={`bt${seat}`}
            class="stp-burrow-tip"
            role="status"
            style={{ left: `${br.x + br.w / 2}px`, top: `${br.y - 6}px` }}
          >
            <b>โพรงของ{name(seat)}</b>
            <span>
              ระดับ {st} ({STAGE_LABELS[st] ?? 'ว่าง'})
            </span>
          </div>,
        );
      }
    });
  }
  if (canPick && view) {
    view.stumps.forEach((st, i) => {
      const at0 = layout.stumps[i];
      if (at0)
        targets.push(
          target(`s${i}`, `ตอ ${i + 1} (${sum(st)})`, picked('stump', i), rectBox(stumpRect(at0, scale)), () =>
            choose('stump', i),
          ),
        );
    });
    order.forEach((seat, k) => {
      const sl = layout.slots[k];
      if (!sl) return;
      if (seat === you)
        targets.push(
          target('store', 'เก็บเข้าโพรง', picked('store'), rectBox(burrowRect(sl, scale)), () => choose('store')),
        );
      else
        targets.push(
          target(
            `t${seat}`,
            `ขโมยจาก ${name(seat)}`,
            picked('steal', seat),
            (() => {
              const ch = chipRect(sl, scale);
              return [ch.x, sl.y * scale - 2, ch.w, ch.y + ch.h - (sl.y * scale - 2)] as [
                number,
                number,
                number,
                number,
              ];
            })(),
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
          left: `${stashRect(layout.slots[0], scale).x}px`,
          top: `${stashRect(layout.slots[0], scale).y}px`,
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

  // my own pick, to me alone, the moment I tap: a half transparent card beside what I picked (others see only that I have picked)
  let ghost: ComponentChildren = null;
  if (canPick && mine && you !== null) {
    const mineOnly: (typeof mine | null)[] = [];
    mineOnly[you] = mine;
    const sp = cardSpots(mineOnly, layout, slotOf, scale)[0];
    const s = view?.seats[you];
    if (sp)
      ghost = (
        <Card
          key={`g${mine.k}${'n' in mine ? mine.n : ''}`}
          spot={reveal ? { ...sp, x: sp.x + GHOST_NUDGE, y: sp.y - GHOST_NUDGE } : sp}
          pid={s ? seatPortrait(s) : 'jam'}
          name="คุณ"
          reduced
          ghost
        />
      );
  }
  // the latest round's result, in the free corner beside my character (a phone on its side has no corner to read it in)
  const hr = histRect(layout, scale);
  const histBox =
    view && !reveal && logLines.length > 0 ? (
      <div
        class="stp-hist"
        data-hist=""
        hidden={hr.w < 90}
        style={{ left: `${hr.x}px`, top: `${hr.y}px`, width: `${hr.w}px`, height: `${hr.h}px` }}
      >
        <b>ผลรอบที่ {view.last?.turn}</b>
        {logLines.slice(0, 4).map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    ) : null;
  // who has picked, over their head: a labelled pill, never what they picked
  const pills =
    playing && !reveal && view
      ? order.map((seat, k) => {
          const sl = layout.slots[k];
          if (!sl || !view.chosen[seat] || view.rest[seat]) return null;
          const r = pillRect(sl, scale);
          return (
            <span
              key={`p${seat}`}
              class="stp-pill"
              data-pill={seat}
              style={{ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }}
            >
              <i>✓</i> เลือกแล้ว
            </span>
          );
        })
      : null;
  let overlay: ComponentChildren = null;
  if (reveal && view?.last && view.last.turn === reveal.turn) {
    const last = view.last;
    const still = reducedMotion();
    const placed = settleReveal(
      layout,
      scale,
      cardSpots(last.choices, layout, slotOf, scale),
      order.filter((seat) => bubbleLines(last, seat, name).length > 0),
      slotOf,
    );
    const spots = placed.spots;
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
    const bubbles = order.map((seat) => {
      const lines = bubbleLines(last, seat, name);
      const r = placed.bubbles.get(seat);
      if (!r || !lines.length) return null;
      return <Bubble key={`b${reveal.turn}-${seat}`} lines={lines} x={r.x} y={r.y} />;
    });
    overlay = (
      <>
        {bubbles}
        {spots.map((sp) => {
          const s = view.seats[sp.seat];
          return (
            <Card
              key={`${reveal.turn}-${sp.seat}`}
              spot={sp}
              pid={s ? seatPortrait(s) : 'jam'}
              name={name(sp.seat)}
              reduced={still}
            />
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
  const botSeats = view ? view.seats.flatMap((s, i) => (s?.bot ? [i] : [])) : [];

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
      hint =
        n >= STUMPS_MIN_PLAYERS
          ? ''
          : you === null
            ? 'กด "นั่งเล่น" แล้วเติมบอทให้ครบ 3 คนเพื่อเริ่มเล่น'
            : bots
              ? `กด "เติมบอท" อีก ${STUMPS_MIN_PLAYERS - n} ตัว หรือชวนเพื่อนมานั่ง`
              : `วงนี้ปิดบอทไว้ · รอเพื่อนมานั่งเพิ่มอีก ${STUMPS_MIN_PLAYERS - n} คน`;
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
        ownHelp
      >
        <button type="button" class="icon-btn" title="วิธีเล่น" aria-label="วิธีเล่น" onClick={() => setHowTo(true)}>
          <Icon name="help" />
        </button>
      </TableHeader>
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
            {pills}
            {histBox}
            {overlay}
            {ghost}
          </div>
        </div>
      </div>
      <div class="stp-under">
        {over && view?.scores && popup && !closed && (
          <div class="d-result stp-result" role="status" aria-label="ผลเกม">
            <h3>
              <Icon name="prize" /> จบเกม
            </h3>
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
          {view && playing && !props.spectate && (
            <ClaimWin
              summary={props.summary}
              seats={view.seats}
              you={you}
              playing={playing}
              unlimited={view.deadline === null}
              label={`เพื่อนหายไปครบ 5 นาที · จับเวลารอบละ ${STUMPS_DEFAULTS.seconds} วินาทีจนจบเกมนี้`}
              onClaim={() => send({ t: 'claimWin' })}
            />
          )}
          {view && !playing && !props.spectate && (
            <div class="stp-lobby">
              {you !== null && botSeats.length > 0 && (
                <div class="stp-bots">
                  {botSeats.map((i) => {
                    const b = view.seats[i]!;
                    return (
                      <button
                        type="button"
                        key={i}
                        class="btn sm stp-bot-rm"
                        aria-label={`เอา${b.name}ออก`}
                        title={`เอา${b.name}ออก`}
                        onClick={() => send({ t: 'kickBot', seat: i })}
                      >
                        <span>{b.name}</span>
                        <Icon name="close" />
                      </button>
                    );
                  })}
                </div>
              )}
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
                          เติมบอท · {label}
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
            </div>
          )}
        </footer>
      </div>
      <HowToPlay open={howTo} onClose={() => setHowTo(false)} />
    </section>
  );
}

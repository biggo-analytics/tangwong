import {
  botsAllowed,
  type CoreMessage,
  type DLog,
  type DummyMessage,
  type DummyView,
  isSpeto,
  parseCode,
  pickOptions,
  stateFromView,
  sumPoints,
  verifyDeal,
} from '@tangwong/games';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  Card,
  ConfirmButton,
  ensurePerson,
  type GameTableProps,
  Icon,
  me,
  Portrait,
  people,
  seatPortrait,
  secondsLeft,
  sfx,
  signed,
  storeGet,
  storeSet,
  TableHeader,
  TurnRing,
  toast,
  useCountdown,
  useRulesNotice,
  useTableConnection,
} from '../kit';
import { Deck } from '../pokdeng/Deck';
import { knockHint, prepareHint } from './hint';
import { dummyLines } from './rules';
import '../../styles/dummy.css';

type Out = CoreMessage | DummyMessage;

const BOT_LABEL = { easy: 'บอทมือใหม่', bold: 'บอทใจกล้า', hard: 'บอทเซียน' } as const;
const ordOf = (c: string) => {
  const p = parseCode(c);
  return p.r === 1 ? 14 : p.r;
};
const noop = () => {};

/** Where a seat sits around the mat, clockwise from the bottom (you). Percent of the stage. */
type Place = 'me' | 'top' | 'left' | 'right' | 'bottom';
function seatPos(k: number, n: number): { left: number; top: number; place: Place } {
  if (k === 0) return { left: 50, top: 99, place: 'me' };
  const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  if (sin < -0.8) return { left: 50 + 30 * cos, top: 1, place: 'top' };
  if (sin > 0.8) return { left: 50 + 34 * cos, top: 99, place: 'bottom' };
  return cos < 0 ? { left: 2, top: 50 + 34 * sin, place: 'left' } : { left: 98, top: 50 + 34 * sin, place: 'right' };
}

const SUIT_ORDER = [0, 1, 3, 2]; // ♠ ♥ ♣ ♦ alternates colours
const suitOf = (c: string) => SUIT_ORDER.indexOf(parseCode(c).s);

type SortMode = 'hi' | 'lo' | 'suit' | 'manual';
const SORTS: { mode: Exclude<SortMode, 'manual'>; label: string }[] = [
  { mode: 'hi', label: 'สูง→ต่ำ' },
  { mode: 'lo', label: 'ต่ำ→สูง' },
  { mode: 'suit', label: 'ตามดอก' },
];
interface Custom {
  hand: number;
  order: string[];
}

function sortHand(hand: string[], by: Exclude<SortMode, 'manual'>): string[] {
  return [...hand].sort((a, b) =>
    by === 'suit'
      ? suitOf(a) - suitOf(b) || ordOf(a) - ordOf(b)
      : by === 'hi'
        ? ordOf(b) - ordOf(a) || suitOf(a) - suitOf(b)
        : ordOf(a) - ordOf(b) || suitOf(a) - suitOf(b),
  );
}

/** The player's own order, kept as it is: gone cards drop out, new cards go on the right end. */
function keepOrder(hand: string[], order: string[]): string[] {
  const have = new Set(hand);
  const kept = order.filter((c) => have.has(c));
  const ks = new Set(kept);
  return [...kept, ...hand.filter((c) => !ks.has(c))];
}

/** Where a card really sits, ignoring any translate on it (a slide in flight or a drag). */
function natCenter(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const t = getComputedStyle(el).translate;
  const [tx = 0, ty = 0] = t && t !== 'none' ? t.split(' ').map((v) => Number.parseFloat(v) || 0) : [];
  return { x: r.left + r.width / 2 - tx, y: r.top + r.height / 2 - ty, w: el.offsetWidth || r.width };
}

function logText(e: DLog, name: (seat: number) => string): string {
  const who = e.seat !== undefined ? name(e.seat) : '';
  switch (e.k) {
    case 'deal':
      return `แจกไพ่คนละ ${e.n} ใบ · หัวคือ ${e.c} · ${who} เริ่มก่อน`;
    case 'draw':
      return `${who} จั่ว`;
    case 'pick':
      return `${who} เก็บ ${e.c}${e.n && e.n > 1 ? ` (ได้ ${e.n} ใบ)` : ''}${e.label ? ` · ${e.label}!` : ''}`;
    case 'meld':
      return `${who} วาง ${e.c}`;
    case 'layoff':
      return `${who} ฝาก ${e.c}`;
    case 'discard':
      return `${who} ทิ้ง ${e.c}`;
    case 'knock':
      return `${who} ${e.label}!${e.n && e.n > 1 ? ` ×${e.n}` : ''}`;
    case 'penalty':
      return `${who} โดน${e.label} ${e.n}`;
    case 'stock':
      return 'กองจั่วหมด จบตา';
    case 'auto':
      return `${who} หมดเวลา ระบบเล่นให้`;
  }
}

/** The Dummy table screen. */
export function DummyTable(props: GameTableProps) {
  const conn = useTableConnection<DummyView, Out>(props, (c) => {
    c.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
  });
  const [sel, setSel] = useState<string[]>([]);
  const [mode, setMode] = useState<SortMode>(() => {
    const v = storeGet<string>('tw-dsort2', 'suit');
    return v === 'hi' || v === 'lo' || v === 'suit' || v === 'manual' ? v : 'suit';
  });
  const [custom, setCustom] = useState<Custom>(() => {
    const v = storeGet<Custom | null>('tw-dorder', null);
    return v && typeof v.hand === 'number' && Array.isArray(v.order) ? v : { hand: -1, order: [] };
  });
  const [fresh, setFresh] = useState<string[]>([]);
  const drag = useRef<{
    id: string;
    el: HTMLElement;
    sx: number;
    sy: number;
    px: number;
    py: number;
    gx: number;
    gy: number;
    tx: number;
    ty: number;
    on: boolean;
  } | null>(null);
  const suppress = useRef(false);
  const [pickAt, setPickAt] = useState<number | null>(null);
  const [botSeat, setBotSeat] = useState<number | null>(null);
  const [says, setSays] = useState<Record<number, string>>({});
  const [logOpen, setLogOpen] = useState(false);
  const view: DummyView | null = conn.view.value;
  const now = useCountdown(view?.deadline);
  const you = view?.you ?? null;
  const playing = view?.phase === 'play';
  // the house can set a table to people only (the table refuses bots then too); the header says so
  const bots = botsAllowed(props.summary?.rules);
  const myTurn = playing && view?.turn === you && you !== null;
  const handKey = view?.myHand.join(',') ?? '';
  useEffect(() => {
    setSel((s) => s.filter((c) => view?.myHand.includes(c)));
    setPickAt(null);
  }, [handKey, view?.step, view?.turn]);

  useRulesNotice(view?.rules, view?.next, dummyLines);

  // the player's own order is stored with the round number, so a reload mid-round keeps it
  const saveOrder = (c: Custom) => {
    setCustom(c);
    storeSet('tw-dorder', c);
  };
  useEffect(() => {
    if (!view) return;
    if (custom.hand !== view.hand) return saveOrder({ hand: view.hand, order: [...view.myHand] });
    const next = keepOrder(view.myHand, custom.order);
    const added = next.filter((c) => !custom.order.includes(c));
    if (added.length === 0 && next.length === custom.order.length) return;
    saveOrder({ hand: view.hand, order: next });
    if (added.length > 0 && custom.order.length > 0 && mode === 'manual') {
      setFresh(added);
      setTimeout(() => setFresh([]), 2600);
    }
  }, [handKey, view?.hand]);

  // Card movement. Every card shown (hand, discard pile, laid melds) carries data-c; after each render a card
  // that was somewhere else slides from there (FLIP), a card seen for the first time slides from where it came
  // from (the draw pile, or the seat that played it), and other players' face-down cards come out of the deck.
  const stageRef = useRef<HTMLDivElement>(null);
  /** Keeps the dragged card under the finger, whatever slot it currently sits in. */
  const placeDrag = () => {
    const d = drag.current;
    if (!d?.on) return;
    const n = natCenter(d.el);
    d.tx = d.px - d.gx - n.x;
    d.ty = d.py - d.gy - n.y;
    d.el.style.translate = `${d.tx}px ${d.ty}px`;
  };
  const seen = useRef(new Map<string, { x: number; y: number; w: number }>());
  const backsSeen = useRef(new Map<number, number>());
  const lastHand = useRef(-1);
  const stageSize = useRef('');
  const primed = useRef(false);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !view) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sr = stage.getBoundingClientRect();
    const size = `${Math.round(sr.width)}x${Math.round(sr.height)}`;
    const resized = size !== stageSize.current;
    stageSize.current = size;
    if (lastHand.current !== view.hand) {
      seen.current.clear();
      backsSeen.current.clear();
      lastHand.current = view.hand;
    }
    const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width });
    const deckEl = stage.querySelector('.deck-origin');
    const deckAt = deckEl ? centre(deckEl.getBoundingClientRect()) : null;
    const seatAt = (s: number) => {
      const el = stage.querySelector(`[data-s="${s}"] .bubble`);
      return el ? centre(el.getBoundingClientRect()) : null;
    };
    const jobs: { el: HTMLElement; from: { x: number; y: number; w: number } | null; order: number; z?: string }[] = [];
    const next = new Map<string, { x: number; y: number; w: number }>();
    let j = 0;
    placeDrag();
    for (const el of stage.querySelectorAll<HTMLElement>('[data-c]')) {
      const c = el.dataset.c!;
      // measured without any slide still in flight, so a re-render never restarts or reverses a slide
      const here = natCenter(el);
      next.set(c, here);
      const was = seen.current.get(c);
      if (was) {
        if (el.classList.contains('drag')) continue;
        if (Math.abs(was.x - here.x) > 3 || Math.abs(was.y - here.y) > 3)
          jobs.push({ el, from: was, order: 0, z: `${el.dataset.z}-move` });
      } else {
        const zone = el.dataset.z;
        const by = Number(el.dataset.o);
        const from = zone === 'hand' || by < 0 ? deckAt : seatAt(by);
        jobs.push({ el, from, order: zone === 'hand' ? 2 * j++ : 0, z: zone });
      }
    }
    seen.current = next;
    for (const fan of stage.querySelectorAll<HTMLElement>('[data-bs]')) {
      const s = Number(fan.dataset.bs);
      const cards = [...fan.querySelectorAll<HTMLElement>('[data-b]')];
      const had = backsSeen.current.get(s) ?? 0;
      if (had < cards.length)
        for (const [k, el] of cards.slice(had).entries()) jobs.push({ el, from: deckAt, order: 2 * (had + k) + 1 });
      backsSeen.current.set(s, cards.length);
    }
    if (!primed.current) {
      primed.current = true;
      return;
    }
    if (still || resized || !jobs.length) return;
    const fresh = jobs.filter((x) => x.order > 0 || x.from === deckAt).length;
    const gap = fresh > 4 ? 80 : 0;
    jobs.sort((a, b) => a.order - b.order);
    jobs.forEach((job, n) => {
      if (!job.from) return;
      const to = natCenter(job.el);
      const dx = job.from.x - to.x;
      const dy = job.from.y - to.y;
      const delay = gap ? n * gap : 0;
      // laid melds and reshuffled cards only slide; cards from the deck also grow to size
      const slide = job.z === 'meld' || job.z?.endsWith('-move');
      job.el.animate(
        [
          { translate: `${dx}px ${dy}px`, scale: slide ? '1' : String(job.from.w / to.w) },
          { translate: '0 0', scale: '1' },
        ],
        { duration: slide ? 280 : 520, delay, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'backwards' },
      );
      sfx.card(delay / 1000);
    });
  });

  useEffect(() => {
    if (you !== null) void prepareHint();
  }, [you]);
  const sim = useMemo(() => (view && you !== null ? stateFromView(view) : null), [view, you]);
  const knock = useMemo(() => (sim && myTurn && you !== null ? knockHint(sim, you) : null), [sim, myTurn, you]);
  const name = (seat: number) => (seat < 0 ? 'หัว' : seat === you ? 'คุณ' : (view?.seats[seat]?.name ?? `ที่ ${seat + 1}`));

  if (!view)
    return (
      <section class="tview dview" aria-label="วงดัมมี่">
        <p class="muted d-wait">กำลังต่อวงดัมมี่…</p>
      </section>
    );

  const mySeat = you !== null ? view.seats[you] : null;
  const hand =
    mode === 'manual'
      ? keepOrder(view.myHand, custom.hand === view.hand ? custom.order : [])
      : sortHand(view.myHand, mode);
  const left = secondsLeft(view.deadline, now) ?? 0;
  const toggle = (c: string) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
  const send = conn.send.bind(conn);
  const sit = (seat: number) => send({ t: 'sit', seat });
  const close = () => {
    if (you !== null && !playing) send({ t: 'leave' });
    props.onClose();
  };

  const pickMode = (m: SortMode) => {
    setMode(m);
    storeSet('tw-dsort2', m);
    if (m === 'manual') saveOrder({ hand: view.hand, order: hand });
    else saveOrder({ hand: view.hand, order: sortHand(view.myHand, m) });
  };
  const moveCard = (c: string, to: number) => {
    const o = hand.filter((x) => x !== c);
    o.splice(Math.max(0, Math.min(o.length, to)), 0, c);
    if (o.join() === hand.join()) return;
    setMode('manual');
    storeSet('tw-dsort2', 'manual');
    saveOrder({ hand: view.hand, order: o });
  };
  const shift = (by: number) => {
    const c = sel[0];
    if (sel.length === 1 && c) moveCard(c, hand.indexOf(c) + by);
  };
  const onDown = (e: PointerEvent, c: string) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    drag.current = {
      id: c,
      el,
      sx: e.clientX,
      sy: e.clientY,
      px: e.clientX,
      py: e.clientY,
      gx: 0,
      gy: 0,
      tx: 0,
      ty: 0,
      on: false,
    };
    el.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.px = e.clientX;
    d.py = e.clientY;
    if (!d.on) {
      if (Math.hypot(d.px - d.sx, d.py - d.sy) < 7) return;
      d.on = true;
      const n = natCenter(d.el);
      d.gx = d.sx - n.x;
      d.gy = d.sy - n.y;
      d.el.classList.add('drag');
    }
    placeDrag();
    const others = [...(d.el.parentElement?.querySelectorAll<HTMLElement>('.dh') ?? [])].filter((x) => x !== d.el);
    let idx = 0;
    for (const o of others) {
      const r = natCenter(o);
      const half = o.offsetHeight / 2;
      if (r.y < d.py - half || (Math.abs(r.y - d.py) <= half && r.x < d.px)) idx++;
      else break;
    }
    if (idx !== hand.indexOf(d.id)) moveCard(d.id, idx);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    suppress.current = true;
    setTimeout(() => {
      suppress.current = false;
    }, 0);
    d.el.classList.remove('drag');
    d.el.style.translate = '';
    d.el.animate([{ translate: `${d.tx}px ${d.ty}px` }, { translate: '0 0' }], { duration: 160, easing: 'ease-out' });
  };

  const clickPile = (at: number) => {
    if (!myTurn || view.step !== 'take' || !sim || you === null) return;
    const opts = pickOptions(sim, you, at);
    if (opts.length === 0) return toast('ใบนี้ยังเกิดกับไพ่ในมือไม่ได้');
    setPickAt(at);
  };
  const clickMeld = (i: number) => {
    if (!myTurn || view.step !== 'play') return;
    if (sel.length === 0) return toast('เลือกไพ่ในมือก่อน แล้วแตะชุดที่จะฝาก');
    send({ t: 'layoff', meld: i, cards: sel });
  };

  // while playing only the people sitting are placed round the table, so two players face each other
  const shown = view.seats.map((_, i) => i).filter((i) => !playing || view.seats[i]);
  const n = shown.length;
  const base = Math.max(0, shown.indexOf(you ?? shown[0] ?? 0));
  const kOf = (seat: number) => (shown.indexOf(seat) - base + n) % n;
  const meldGroups = view.seats
    .map((x, seat) => ({ seat, x, melds: view.melds.map((m, i) => ({ m, i })).filter(({ m }) => m.owner === seat) }))
    .filter((g) => g.melds.length > 0);
  const area = (seat: number): Place => {
    const place = seatPos(kOf(seat), n).place;
    return place === 'me' || place === 'bottom' ? 'bottom' : place;
  };

  const turnLabel = view.step === 'take' ? 'จั่ว/เก็บ' : view.step === 'last' ? 'ตาสุดท้าย' : 'กำลังเล่น';
  const seatView = (i: number) => {
    const x = view.seats[i];
    const pos = seatPos(kOf(i), n);
    const isMe = i === you;
    if (!x) {
      if (playing) return null;
      return (
        <div
          class={`seat d-seat empty ${pos.place === 'me' ? 'bottom' : pos.place}`}
          key={i}
          data-s={i}
          style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
        >
          <div class="who">
            <div class="bubble empty">
              <Icon name="plus" />
            </div>
            <div class="plate d-plate empty">
              <b>ที่ว่าง</b>
            </div>
            <div class="seat-acts">
              {!playing &&
                (you === null ? (
                  <button type="button" class="btn sm primary" onClick={() => sit(i)}>
                    นั่งที่นี่
                  </button>
                ) : !bots ? null : botSeat === i ? (
                  (['easy', 'bold', 'hard'] as const).map((st) => (
                    <button
                      type="button"
                      key={st}
                      class="btn sm gold"
                      onClick={() => {
                        send({ t: 'addBot', seat: i, style: st });
                        setBotSeat(null);
                      }}
                    >
                      {BOT_LABEL[st]}
                    </button>
                  ))
                ) : (
                  <button type="button" class="btn sm gold" onClick={() => setBotSeat(i)}>
                    เติมบอท
                  </button>
                ))}
            </div>
          </div>
        </div>
      );
    }
    if (!x.bot)
      ensurePerson(
        x.id,
        x.name,
        props.house.roster.value.find((p) => p.uid === x.id)?.look ??
          (isMe ? me.value?.look : undefined) ?? { skin: 1, hair: 0, style: 'short', shirt: 7, pattern: 'none' },
      );
    const pid = seatPortrait(x);
    const turn = playing && view.turn === i;
    const who = (
      <div class="who">
        {says[i] && <div class="say show">{says[i]}</div>}
        <div class="bubble" style={{ '--bg-p': people[pid]?.bg ?? '#5B6BD0' }}>
          <Portrait pid={pid} />
          {x.bot && <span class="role bot">{BOT_LABEL[x.bot]}</span>}
          <TurnRing deadline={view.deadline} on={turn} />
        </div>
        {x.bot && !playing && (
          <button
            type="button"
            class="kick"
            aria-label={`เอาบอท ${x.name} ออก`}
            onClick={() => send({ t: 'kickBot', seat: i })}
          >
            <Icon name="close" />
          </button>
        )}
        <div class={`plate d-plate${turn ? ' turn' : ''}${isMe ? ' me' : ''}`}>
          <b>{x.name}</b>
          <span class="d-meta">
            {playing && `${x.cards} ใบ · `}
            {x.born ? 'เกิดแล้ว' : 'ยังไม่เกิด'}
            {x.pen > 0 && ` · โดนปรับ ${x.pen}`} · รวม {x.total}
          </span>
          {turn && (
            <span class="d-timer">
              {turnLabel} · {left}s
            </span>
          )}
        </div>
      </div>
    );
    if (isMe)
      return (
        <div class={`seat d-self${turn ? ' turn' : ''}`} key={i} data-s={i}>
          {who}
          <div class="d-selfmain">
            <div class="d-bar">
              <fieldset class="d-sorts" aria-label="เรียงไพ่">
                {SORTS.map((o) => (
                  <button
                    type="button"
                    key={o.mode}
                    class={`btn sm ghost${mode === o.mode ? ' on' : ''}`}
                    aria-pressed={mode === o.mode}
                    onClick={() => pickMode(o.mode)}
                  >
                    {o.label}
                  </button>
                ))}
                <button
                  type="button"
                  class={`btn sm ghost${mode === 'manual' ? ' on' : ''}`}
                  aria-pressed={mode === 'manual'}
                  onClick={() => pickMode('manual')}
                >
                  จัดเอง
                </button>
                {sel.length === 1 && (
                  <>
                    <button type="button" class="btn sm ghost" aria-label="ย้ายไพ่ไปทางซ้าย" onClick={() => shift(-1)}>
                      ◀
                    </button>
                    <button type="button" class="btn sm ghost" aria-label="ย้ายไพ่ไปทางขวา" onClick={() => shift(1)}>
                      ▶
                    </button>
                  </>
                )}
              </fieldset>
              <div class="d-acts">
                {knock && (
                  <button type="button" class="btn gold" onClick={() => send({ t: 'knock', ...knock })}>
                    น็อค! (คว่ำ {knock.last}
                    {knock.pick ? ` · เก็บ ${view.pile[knock.pick.at]?.c}` : ''})
                  </button>
                )}
                {myTurn && view.step === 'play' && (
                  <>
                    <button
                      type="button"
                      class="btn primary"
                      disabled={sel.length < 3 || !x.born}
                      onClick={() => send({ t: 'meld', cards: sel })}
                    >
                      วางชุด
                    </button>
                    <button
                      type="button"
                      class="btn"
                      disabled={sel.length !== 1}
                      onClick={() => send({ t: 'discard', card: sel[0]! })}
                    >
                      ทิ้ง{sel.length === 1 ? ` ${sel[0]}` : ''}
                    </button>
                  </>
                )}
                {myTurn && view.step === 'last' && (
                  <button type="button" class="btn" onClick={() => send({ t: 'end' })}>
                    จบตา
                  </button>
                )}
                {!playing && (
                  <button type="button" class="btn primary" onClick={() => send({ t: 'start' })}>
                    {view.phase === 'waiting' ? 'เริ่มเกม' : view.phase === 'matchover' ? 'เริ่มแมตช์ใหม่' : 'แจกตาต่อไป'}
                  </button>
                )}
              </div>
            </div>
            <fieldset class="d-cards" aria-label="ไพ่ในมือ">
              {hand.map((c) => (
                <button
                  type="button"
                  key={c}
                  data-c={c}
                  data-z="hand"
                  class={`dh${sel.includes(c) ? ' sel' : ''}${isSpeto(parseCode(c)) ? ' speto' : ''}${fresh.includes(c) ? ' fresh' : ''}`}
                  aria-pressed={sel.includes(c)}
                  onPointerDown={(e) => onDown(e, c)}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  onClick={() => {
                    if (suppress.current) return;
                    toggle(c);
                  }}
                >
                  <Card code={c} />
                </button>
              ))}
            </fieldset>
          </div>
        </div>
      );
    return (
      <div
        class={`seat d-seat ${pos.place === 'me' ? 'bottom' : pos.place}${turn ? ' turn' : ''}`}
        key={i}
        data-s={i}
        style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
      >
        {who}
        {playing && (
          <div class="d-fan" data-bs={i} aria-hidden="true">
            {Array.from({ length: x.cards }, (_, j) => (
              <span key={j} data-b>
                <Card code={null} />
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  let hint = '';
  if (playing && myTurn) {
    if (view.step === 'take') hint = 'จั่วจากกอง หรือแตะไพ่กองกลางมาเกิด ไพ่ทุกใบที่ทับอยู่จะติดมาด้วย';
    else if (view.step === 'last') hint = 'กองจั่วหมด เก็บได้ถ้าน็อคทันที ไม่อย่างนั้นกดจบตา';
    else if (!mySeat?.born) hint = 'ยังไม่เกิด จึงฝากไม่ได้ ทิ้ง 1 ใบ หรือน็อคมืดถ้าทำได้';
    else hint = 'เลือก 3 ใบขึ้นไปเพื่อวางชุด · เลือกไพ่แล้วแตะชุดเพื่อฝาก · เลือก 1 ใบเพื่อทิ้ง';
  } else if (playing) hint = `รอ ${name(view.turn ?? 0)} เล่น`;

  const deadwood = sumPoints(view.myHand.map(parseCode));
  const proof = view.reveal ? verifyDeal(view.reveal) : null;

  return (
    <section class="tview dview" aria-label="วงดัมมี่">
      <TableHeader
        voice={props.voice}
        title="วงดัมมี่"
        summary={props.summary}
        sub={`${view.hand ? `ตาที่ ${view.hand}` : 'ยังไม่เริ่ม'} · ใครถึง ${view.rules.target} ก่อนชนะ · แต้มสนุก ๆ ไม่ใช่ชิป`}
        pending={!!view.next}
        offline={!conn.online.value}
        backLabel={you !== null && !playing ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        onBack={close}
        openRules={props.openRules}
      >
        {view.commit && (
          <span class={`lockchip ${view.reveal ? 'open' : ''}`} title="สำรับถูกล็อกด้วย SHA-256 ก่อนแจก">
            <Icon name="lock" />
            {view.reveal ? (proof?.hashOk ? 'ตรวจสำรับผ่าน' : 'สำรับไม่ตรง!') : `ล็อกสำรับ ${view.commit.slice(0, 6)}`}
          </span>
        )}
      </TableHeader>

      <div class="t-stage d-stage" ref={stageRef}>
        <div class="mat" aria-hidden="true" />
        <div class="bulb" aria-hidden="true">
          <i />
          <b />
        </div>

        <div class="d-felt">
          <div class="d-mid">
            <div class="d-stock">
              <Deck
                interactive={false}
                act={null}
                count={view.stock}
                reshufflesLeft={0}
                onCut={noop}
                onKnock={noop}
                onShuffle={noop}
              />
              <small>กองจั่ว {view.stock} ใบ</small>
              {myTurn && view.step === 'take' && (
                <button type="button" class="btn sm primary" onClick={() => send({ t: 'draw' })}>
                  จั่ว
                </button>
              )}
            </div>
            <section class="d-pile" aria-label="กองกลาง (ไพ่ที่ทิ้ง)">
              {view.pile.length === 0 && <small class="muted">กองกลางว่าง</small>}
              {view.pile.map((p, i) => (
                <button
                  type="button"
                  key={p.c}
                  data-c={p.c}
                  data-z="pile"
                  data-o={p.by}
                  class={`d-pc${pickAt === i ? ' on' : ''}${p.by < 0 ? ' head' : ''}`}
                  aria-label={`${p.by < 0 ? 'หัว ' : ''}${p.c}${myTurn && view.step === 'take' ? ' แตะเพื่อเก็บ' : ''}`}
                  disabled={!myTurn || view.step !== 'take'}
                  onClick={() => clickPile(i)}
                >
                  <Card code={p.c} />
                  {p.by < 0 && <i>หัว</i>}
                </button>
              ))}
            </section>
          </div>

          {(['top', 'left', 'right', 'bottom'] as const).map((a) => (
            <section class={`d-mzone ${a}`} key={a} aria-label="ชุดบนโต๊ะ">
              {meldGroups
                .filter((g) => area(g.seat) === a)
                .map((g) => (
                  <div class="d-mrow" key={g.seat}>
                    <span class="d-mwho">{name(g.seat)}</span>
                    {g.melds.map(({ m, i }) => (
                      <button
                        type="button"
                        key={i}
                        class="d-meld"
                        disabled={!myTurn || view.step !== 'play'}
                        aria-label={`ชุด ${m.cards.join(' ')}${myTurn ? ' แตะเพื่อฝาก' : ''}`}
                        onClick={() => clickMeld(i)}
                      >
                        {m.cards.map((c, k) => (
                          <span
                            key={c}
                            data-c={c}
                            data-z="meld"
                            data-o={m.by[k]}
                            class={m.by[k] !== m.owner ? 'laid' : ''}
                          >
                            <Card code={c} />
                          </span>
                        ))}
                      </button>
                    ))}
                  </div>
                ))}
              {a === 'bottom' && meldGroups.length === 0 && <small class="muted">ยังไม่มีใครวางชุด</small>}
            </section>
          ))}
        </div>

        {pickAt !== null && sim && you !== null && (
          <div class="d-pickopts" role="dialog" aria-label="เลือกชุดที่จะเกิด">
            <b>
              เก็บ {view.pile[pickAt]?.c}
              {view.pile.length - pickAt > 1 && ` (ได้ไพ่เข้ามือ ${view.pile.length - pickAt - 1} ใบด้วย)`} เกิดกับ…
            </b>
            {pickOptions(sim, you, pickAt).map((w) => (
              <button
                type="button"
                key={w.join()}
                class="btn sm primary"
                onClick={() => {
                  send({ t: 'pick', at: pickAt, with: w });
                  setPickAt(null);
                }}
              >
                {w.join(' ')}
              </button>
            ))}
            <button type="button" class="btn sm ghost" onClick={() => setPickAt(null)}>
              ยกเลิก
            </button>
          </div>
        )}

        {shown.map((i) => seatView(i))}

        <button type="button" class="btn sm d-logbtn" aria-expanded={logOpen} onClick={() => setLogOpen(!logOpen)}>
          บันทึกวง
        </button>
        <aside class={`d-log${logOpen ? ' open' : ''}`} aria-label="ความเคลื่อนไหวในวง">
          <ol>
            {[...view.log]
              .reverse()
              .slice(0, 30)
              .map((e, k) => (
                <li key={`${view.log.length - k}`} class={e.k === 'penalty' ? 'bad' : e.k === 'knock' ? 'good' : ''}>
                  {logText(e, name)}
                </li>
              ))}
          </ol>
          <details class="d-rules">
            <summary>กติกาย่อ</summary>
            <ul>
              <li>
                2 คนแจกคนละ 11 ใบ · 3 คน 9 ใบ · 4 คน 7 ใบ · ใบแรกในกองกลางคือหัว เก็บมาเกิดได้ {view.rules.headBonus} แต้ม
              </li>
              <li>“เกิด” คือเก็บไพ่กองกลางมาจัดชุดกับไพ่ในมือทันที จึงจะฝากได้ บางวงให้วางชุดก่อนเกิดได้</li>
              <li>ชุด = ตอง 3–4 ใบ หรือเรียงดอกเดียวกัน 3 ใบขึ้นไป (A อยู่บนสุดเท่านั้น)</li>
              <li>แต้ม: 2–9 = 5 · 10–K = 10 · A = 15 · สเปโต (2♣ Q♠) = 50</li>
              <li>น็อค +{view.rules.knockBonus} · มืด ×2 · สี ×2 · มืดสี ×4 · คว่ำสเปโต +50</li>
              <li>หักแต้มไพ่ค้างมือ ถ้ามีคนน็อคตอนคุณยังไม่เกิด หักสองเท่า</li>
              <li>
                ปรับครั้งละ {view.rules.penalty} แต้ม เมื่อทิ้งให้คนอื่นเก็บน็อค ทิ้งใบที่ฝากได้แล้วโดนเก็บ ทิ้งเข้าหัวหรือสเปโต ทิ้งครบชุดในกอง
                หรือโดนฝากสเปโต
              </li>
            </ul>
          </details>
        </aside>
      </div>

      <footer class="t-actions d-foot">
        {mySeat ? (
          <div class="d-footinfo">
            <p class="d-hint" aria-live="polite">
              {hint}
            </p>
            <span class="muted">ในมือ {deadwood} แต้ม</span>
          </div>
        ) : (
          <p class="muted">{playing ? 'กำลังดูวงอยู่ นั่งได้ตอนจบตา' : 'เลือกที่ว่างบนโต๊ะเพื่อนั่ง'}</p>
        )}
      </footer>

      {view.result && !playing && (
        <div class="d-result" role="status">
          <h3>
            {view.phase === 'matchover' && view.winner !== null
              ? `${name(view.winner)} ชนะแมตช์!`
              : view.result.knocker !== null
                ? `${name(view.result.knocker)} ${view.result.label}${view.result.mult > 1 ? ` ×${view.result.mult}` : ''}`
                : 'กองจั่วหมด จบตา'}
          </h3>
          <table>
            <thead>
              <tr>
                <th>ผู้เล่น</th>
                <th>บนโต๊ะ</th>
                <th>หัว</th>
                <th>ในมือ</th>
                <th>ปรับ</th>
                <th>ตานี้</th>
                <th>รวม</th>
              </tr>
            </thead>
            <tbody>
              {view.result.rows.map((r) => (
                <tr key={r.seat} class={r.seat === view.result!.winner ? 'win' : ''}>
                  <td>{name(r.seat)}</td>
                  <td>{r.table}</td>
                  <td>{r.bonus || '-'}</td>
                  <td>{r.deadwood ? `−${r.deadwood}` : '-'}</td>
                  <td>{r.pen ? `−${r.pen * view.rules.penalty}` : '-'}</td>
                  <td>
                    <b>{signed(r.score)}</b>
                  </td>
                  <td>{r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {view.result.rows.some((r) => r.hand.length > 0) && (
            <div class="d-reveal">
              {view.result.rows
                .filter((r) => r.hand.length > 0)
                .map((r) => (
                  <div key={r.seat}>
                    <span>{name(r.seat)}:</span>
                    {sortHand(r.hand, 'suit').map((c) => (
                      <Card key={c} code={c} />
                    ))}
                  </div>
                ))}
            </div>
          )}
          {you !== null && (
            <div class="d-acts">
              <button type="button" class="btn primary" onClick={() => send({ t: 'start' })}>
                {view.phase === 'matchover' ? 'เริ่มแมตช์ใหม่' : 'แจกตาต่อไป'}
              </button>
              <ConfirmButton class="btn ghost" label="ลุกจากวง" confirm="ลุกเลย?" onConfirm={close} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

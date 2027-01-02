import {
  type BotStyle,
  botsAllowed,
  type CoachAdvice,
  type CoreMessage,
  coachAdvice,
  type LogEvent,
  type PokMessage,
  type PokView,
  parseCode,
  type SeatView,
  verifyDeal,
} from '@tangwong/games';
import type { RoundRecord, ThrowItem } from '@tangwong/protocol';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cardURL } from '../../art/cards.js';
import { CHIP_VALUES, type ChipColor, chipStacksFor, smallStackSize, smallStackURL } from '../../art/chips.js';
import {
  api,
  Card,
  ensurePerson,
  errorText,
  fmt,
  type GameTableProps,
  type HouseSession,
  Icon,
  ITEMS,
  Modal,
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
import { DECK_MS, Deck, type DeckAct, thick } from './Deck';
import { betSteps, pokLines } from './rules';
import '../../styles/chips.css';

type Out = CoreMessage | PokMessage;

const CENTER_X = 67; // the deck sits at 67% of the stage
const DECK_KINDS = new Set<string>(['cut', 'knock', 'reshuffle']);
const BOT_TEXT: Record<BotStyle, string> = { easy: 'มือใหม่', bold: 'ใจถึง', hard: 'เซียน' };
const LINES = ['เด้ง!', 'ขออีกตา', 'ใจเย็น ๆ', '555', 'มือขึ้น!', 'เจ้ามือกินเรียบ'];

/** Whether the screen matches a media query, followed while the window changes (false where there is no matchMedia). */
function useMedia(query: string): boolean {
  const now = () => typeof matchMedia === 'function' && matchMedia(query).matches;
  const [on, setOn] = useState(now);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(query);
    const change = () => setOn(m.matches);
    change();
    m.addEventListener?.('change', change);
    return () => m.removeEventListener?.('change', change);
  }, [query]);
  return on;
}

/** Where a seat sits around the mat, clockwise from the bottom (you). Percent of the stage. */
type Place = 'me' | 'top' | 'left' | 'right' | 'bottom';
function seatPos(k: number, n: number): { left: number; top: number; place: Place } {
  if (k === 0) return { left: 50, top: 99, place: 'me' };
  const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  if (sin < -0.8) return { left: 50 + 30 * cos, top: 2, place: 'top' };
  if (sin > 0.8) return { left: 50 + 34 * cos, top: 99, place: 'bottom' };
  // ten at the table put two seats on each side, close to level: spread them so their chips do not meet
  const top = 50 + (n > 9 ? 44 : 34) * sin;
  return cos < 0 ? { left: 2, top, place: 'left' } : { left: 98, top, place: 'right' };
}

function logText(e: LogEvent, name: (seat?: number) => string): string | null {
  switch (e.k) {
    case 'cut':
      return `${name(e.seat)} ตัดไพ่ที่ใบ ${e.n}`;
    case 'knock':
      return `${name(e.seat)} เคาะ ไม่ตัดไพ่`;
    case 'reshuffle':
      return `${name(e.seat)} ขอสับใหม่`;
    case 'pok':
      return `${name(e.seat)} ป๊อก!`;
    case 'draw':
      return `${name(e.seat)} จั่วใบที่สาม`;
    case 'stand':
      return `${name(e.seat)} ไม่จั่ว`;
    case 'auto':
      return `${name(e.seat)} หมดเวลา`;
    case 'catch':
      return `${name(e.seat)} จับ${e.n === 3 ? 'สาม' : 'สอง'}ใบ`;
    case 'settle':
      return `${name(e.seat)} ${e.label ?? ''} ${signed(e.delta ?? 0)}`;
    default:
      return null;
  }
}

/** Chips on the felt for an amount: one small stack per colour, side by side (see CHIP_VALUES). */
function ChipPile(p: { amount: number; left?: number; top?: number; cls: string; label?: string; seat?: number }) {
  const stacks = chipStacksFor(p.amount);
  if (!stacks.length) return null;
  return (
    <div
      class={`ppile ${p.cls}`}
      style={p.left === undefined ? undefined : { left: `${p.left}%`, top: `${p.top}%` }}
      data-amount={p.amount}
      data-seat={p.seat}
      aria-hidden="true"
    >
      <span class="stacks">
        {stacks.map((st) => (
          <img
            key={st.c}
            alt=""
            src={smallStackURL(st.c, st.n)}
            style={{ width: `calc(var(--cw) * ${smallStackSize(st.n).w} / 20)` }}
          />
        ))}
      </span>
      {p.label && <small>{p.label}</small>}
    </div>
  );
}

/** The colour of the biggest chip in an amount (what a flying chip looks like). */
function topChip(amount: number): ChipColor {
  return CHIP_VALUES.find((c) => amount >= c.v)?.c ?? 'w';
}

/** Throw `n` chips from one element to another across the stage (they land and vanish). */
function flyChips(stage: HTMLElement, from: Element | null, to: Element | null, col: ChipColor, n: number, delay = 0) {
  if (!from || !to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = stage.getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  for (let i = 0; i < Math.min(n, 4); i++) {
    const img = document.createElement('img');
    img.src = smallStackURL(col, 1);
    img.alt = '';
    img.className = 'pfly';
    const x0 = a.left + a.width / 2 - box.left;
    const y0 = a.top + a.height / 2 - box.top;
    const x1 = b.left + b.width / 2 - box.left + (i - 1.5) * 5;
    const y1 = b.top + b.height / 2 - box.top - i * 2;
    img.style.left = `${x0}px`;
    img.style.top = `${y0}px`;
    stage.append(img);
    const at = delay + i * 90;
    const anim = img.animate(
      [
        { transform: 'translate(-50%, -50%)', opacity: 1 },
        { transform: `translate(calc(-50% + ${(x1 - x0) / 2}px), calc(-50% + ${(y1 - y0) / 2 - 18}px))`, offset: 0.5 },
        { transform: `translate(calc(-50% + ${x1 - x0}px), calc(-50% + ${y1 - y0}px))`, opacity: 1 },
      ],
      { duration: 520, delay: at, easing: 'ease-in-out', fill: 'both' },
    );
    sfx.chip(at / 1000 + 0.5);
    anim.onfinish = () => img.remove();
    anim.oncancel = () => img.remove();
  }
}

const seatPid = (s: SeatView): string => seatPortrait(s);

/** Your own face-down card: tap it (or press Enter) and it flips over. */
function SqueezeCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" class="squeeze" aria-label="ไพ่ของคุณ กดเพื่อพลิกเปิด" onClick={onOpen}>
      <Card code={null} />
    </button>
  );
}

/** Turn a card over in place: it lifts a little, narrows to an edge, and the face comes round. */
function flipCard(el: HTMLElement, delay: number, ms = 420) {
  const front = el.style.getPropertyValue('--px');
  if (!front) return;
  const back = `url(${cardURL(0, 0)})`;
  el.animate(
    [
      { backgroundImage: back, scale: '1 1', translate: '0 0', offset: 0 },
      { backgroundImage: back, scale: '0.04 1.06', translate: '0 -14%', offset: 0.5 },
      { backgroundImage: front, scale: '0.04 1.06', translate: '0 -14%', offset: 0.5 },
      { backgroundImage: front, scale: '1.04 1.02', translate: '0 -4%', offset: 0.8 },
      { backgroundImage: front, scale: '1 1', translate: '0 0', offset: 1 },
    ],
    { duration: ms, delay, easing: 'ease-in-out', fill: 'backwards' },
  );
  sfx.flip(delay / 1000);
}

/** The Pok Deng table screen. */
export function PokTable(props: GameTableProps) {
  const self = me.value!;
  const conn = useTableConnection<PokView, Out>(props, (c) => {
    c.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
    c.onThrow = (_from, seat, item) => {
      if (item === 'egg') sfx.splat();
      else if (item === 'slipper') sfx.bonk();
      else sfx.pop();
      setHits((h) => ({ ...h, [seat]: item }));
      setTimeout(() => setHits((h) => ({ ...h, [seat]: undefined as never })), 1400);
    };
  });
  const [squeeze, setSqueeze] = useState(storeGet('tw-squeeze', true));
  const [coach, setCoach] = useState(storeGet('tw-coach', false));
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [says, setSays] = useState<Record<number, string>>({});
  const [hits, setHits] = useState<Record<number, ThrowItem>>({});
  const [aim, setAim] = useState<ThrowItem | null>(null);
  const [banner, setBanner] = useState<{ main: string; sub?: string; key: number } | null>(null);
  const [modal, setModal] = useState<'fair' | 'replay' | 'highlight' | null>(null);
  // dealing: new cards slide out of the deck one at a time, around the table, you last. A card always
  // travels face down at the deck's size; one that is shown face up (ป๊อก) turns over once it lands.
  const stageRef = useRef<HTMLDivElement>(null);
  const deckUntil = useRef(0);
  const deckAct = useRef<DeckAct | null>(null);
  const lastDeckSig = useRef<string | null>(null);
  const dealt = useRef(new Map<number, number>());
  // what each card showed last time (back / face), so a card that turns face up flips in place
  const shown = useRef(new Map<string, boolean>());
  // results (labels, the banner, sounds) wait until every dealt card has landed and turned
  const dealEnd = useRef(0);
  const seenTags = useRef(new WeakSet<Element>());
  // the first look at the table (opening it mid-round, or watching) shows the hands as they are, with no deal
  const primed = useRef(false);
  // where each card sat in its hand last time (layout px), so cards already there slide over to make room
  const slots = useRef(new WeakMap<HTMLElement, { l: number; t: number }>());
  // cards left in the deck: it gets thinner as each card leaves its top
  const [deckCount, setDeckCount] = useState(52);
  const deckTimers = useRef<number[]>([]);
  useEffect(() => () => deckTimers.current.forEach(clearTimeout), []);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const deck = stage?.querySelector('.deck-origin');
    if (!stage || !deck) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fresh: { el: HTMLElement; seat: number; j: number }[] = [];
    const turned: { el: HTMLElement; seat: number }[] = [];
    const shifted: { el: HTMLElement; dx: number; dy: number }[] = [];
    let total = 0;
    for (const seat of stage.querySelectorAll<HTMLElement>('.seat[data-seat]')) {
      const k = Number(seat.dataset.seat);
      const cards = [...seat.querySelectorAll<HTMLElement>('.hand > .card, .hand > .squeeze')];
      total += cards.length;
      const had = dealt.current.get(k) ?? 0;
      cards.forEach((el, j) => {
        const face = el.classList.contains('card') && !el.classList.contains('back');
        const key = `${k}:${j}`;
        if (j >= had || had > cards.length) fresh.push({ el, seat: k === 0 ? 99 : k, j });
        else {
          if (face && shown.current.get(key) === false) turned.push({ el, seat: k === 0 ? 99 : k });
          const was = slots.current.get(el);
          if (was && (was.l !== el.offsetLeft || was.t !== el.offsetTop))
            shifted.push({ el, dx: was.l - el.offsetLeft, dy: was.t - el.offsetTop });
        }
        shown.current.set(key, face);
        slots.current.set(el, { l: el.offsetLeft, t: el.offsetTop });
      });
      dealt.current.set(k, cards.length);
    }
    const now = performance.now();
    if (!primed.current) {
      // nothing is dealt on the first look; what is already shown stays as it is
      if (!view) return;
      primed.current = true;
      setDeckCount(52 - total);
      for (const tag of stage.querySelectorAll('.seat .tag, .center .hold')) seenTags.current.add(tag);
      return;
    }
    if (!total) {
      // a new round: the deck is whole again
      deckTimers.current.forEach(clearTimeout);
      deckTimers.current = [];
      if (deckCount !== 52) setDeckCount(52);
    }
    if (!still && (fresh.length || turned.length || shifted.length)) {
      const SLIDE = 750,
        GAP = 420,
        TURN = 320;
      // after a cut, knock or riffle on the deck, the cards wait until it has been squared up again
      // the deck may still be zoomed into the middle: measure where it rests at its normal size and
      // place, and start dealing once it has gone back there
      const center = deck.closest<HTMLElement>('.center');
      const zoomed = !!center?.classList.contains('zoom');
      if (zoomed) center!.classList.add('measure');
      if (zoomed) center!.classList.remove('zoom');
      const r = deck.getBoundingClientRect();
      if (zoomed) {
        center!.classList.add('zoom');
        // settle the zoomed style while transitions are still off, so putting it back does not animate
        center!.getBoundingClientRect();
        center!.classList.remove('measure');
      }
      // new cards also wait for cards still in the air (a third card never overtakes the first two)
      const wait = Math.max(0, deckUntil.current - now + (zoomed ? 450 : 0), dealEnd.current - now);
      // one art pixel of the deck on screen: the top card sinks as the deck gets thinner
      const px = r.width / 20;
      const seats = [...new Set(fresh.map((f) => f.seat))].sort((a, b) => a - b);
      const first = Math.min(...fresh.map((f) => f.j));
      const order = [...fresh].sort(
        (x, y) =>
          (x.j - first) * seats.length + seats.indexOf(x.seat) - ((y.j - first) * seats.length + seats.indexOf(y.seat)),
      );
      let left = 52 - (total - fresh.length);
      const faceUp: typeof fresh = [];
      let end = now;
      order.forEach((f, n) => {
        const to = f.el.getBoundingClientRect();
        // the card leaves from the top of the deck as it is at that moment
        const sink = (thick(52) - thick(left)) * px;
        const dx = r.left + r.width / 2 - (to.left + to.width / 2);
        const dy = r.top + sink + r.height / 2 - (to.top + to.height / 2);
        const size = r.width / to.width;
        const delay = wait + n * GAP;
        if (delay) f.el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay });
        // the "แตะเปิด" hint on your own card only shows once the card has landed
        f.el.classList.add('flying');
        const fly = f.el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${size})` }, { transform: 'none' }], {
          duration: SLIDE,
          delay,
          easing: 'cubic-bezier(.25,.6,.3,1)',
          fill: 'backwards',
        });
        void fly.finished.then(
          () => f.el.classList.remove('flying'),
          () => f.el.classList.remove('flying'),
        );
        sfx.card(delay / 1000);
        left -= 1;
        const after = left;
        deckTimers.current.push(window.setTimeout(() => setDeckCount(after), delay));
        // the cards already in that hand slide over just as this one comes
        for (const sh of shifted.filter((x) => x.el.parentElement === f.el.parentElement))
          sh.el.animate(
            [{ translate: `${sh.dx}px ${sh.dy}px` }, { translate: `${sh.dx}px ${sh.dy}px` }, { translate: '0 0' }],
            {
              duration: delay + 300,
              easing: 'ease-out',
            },
          );
        if (f.el.classList.contains('card') && !f.el.classList.contains('back')) faceUp.push(f);
        end = Math.max(end, now + delay + SLIDE);
      });
      // cards that are shown (a ป๊อก ends the round at once) stay face down until everyone has their cards;
      // then your own turn over first, and the others one seat after another
      const landed = Math.max(0, end - now);
      const others = [...new Set(faceUp.filter((f) => f.seat !== 99).map((f) => f.seat))].sort((a, b) => a - b);
      for (const f of faceUp) {
        const at = f.seat === 99 ? landed + 150 : landed + 700 + others.indexOf(f.seat) * 260;
        flipCard(f.el, at, TURN + 100);
        end = Math.max(end, now + at + TURN + 100);
      }
      // cards shown at the end of a round turn over one seat after another
      // your own hand first (99), then round the table
      const seatOrder = [...new Set(turned.map((t) => t.seat))].sort((a, b) => (a === 99 ? -1 : b === 99 ? 1 : a - b));
      const after = Math.max(0, end - now);
      for (const t of turned) {
        const delay = after + seatOrder.indexOf(t.seat) * 260;
        flipCard(t.el, delay);
        end = Math.max(end, now + delay + 420);
      }
      dealEnd.current = Math.max(dealEnd.current, end);
    }
    // a hand's label (and its result) only shows once its cards are all on the table
    const hold = Math.max(0, dealEnd.current - now);
    for (const tag of stage.querySelectorAll<HTMLElement>('.seat .tag, .center .hold')) {
      if (seenTags.current.has(tag)) continue;
      seenTags.current.add(tag);
      if (hold && !still)
        tag.animate(
          [
            { opacity: 0, scale: '0.6' },
            { opacity: 1, scale: '1' },
          ],
          {
            duration: 250,
            delay: hold,
            easing: 'ease-out',
            fill: 'backwards',
          },
        );
    }
  });
  const [botSeat, setBotSeat] = useState<number | null>(null);
  // the house can set a table to people only (the table refuses bots then too); the header says so
  const bots = botsAllowed(props.summary?.rules);
  const score = useRef(new Map<string, { name: string; delta: number; pid: string }>());
  const counted = useRef(new Set<number>());

  const view = conn.view.value;
  const now = useCountdown(view?.deadline);
  // a cut, knock or reshuffle by anyone (bots too) shows on the deck for the whole table. The first view
  // after joining only sets the baseline, so a mid-round join does not replay old events.
  const deckEvents = view ? view.log.filter((e) => e.round === view.round && DECK_KINDS.has(e.k)) : [];
  // The log is capped, so old entries fall off its start: only a count that grows within a round (or the
  // first deck event of a new round) is news; a shrinking count must never replay an old cut.
  const deckSig = view ? `${view.round}:${deckEvents.length}` : null;
  if (deckSig !== null && deckSig !== lastDeckSig.current) {
    const first = lastDeckSig.current === null;
    const [pr = -1, pc = 0] = (lastDeckSig.current ?? '-1:0').split(':').map(Number);
    lastDeckSig.current = deckSig;
    const grew = view?.round === pr ? deckEvents.length > pc : deckEvents.length > 0;
    const ev = deckEvents[deckEvents.length - 1];
    if (!first && grew && ev) {
      const kind = ev.k === 'cut' ? 'cut' : ev.k === 'knock' ? 'knock' : 'shuffle';
      deckAct.current = { kind, n: ev.n ?? 0, key: (deckAct.current?.key ?? 0) + 1 };
      deckUntil.current = performance.now() + DECK_MS[kind];
      // the sounds are timed to the deck's own animation (see Deck.tsx)
      if (kind === 'cut') sfx.cut();
      else if (kind === 'shuffle') sfx.riffle();
      else {
        sfx.tap(0.18);
        sfx.tap(0.5);
      }
    }
  }
  // a round that was already over when you came to the table is not yours to watch: the table looks fresh
  // (no old hands, points, pot or "จบตา") until the next deal
  const firstSeen = useRef<{ round: number; phase: string } | null>(null);
  if (view && !firstSeen.current) firstSeen.current = { round: view.round, phase: view.phase };
  const stale =
    !!view &&
    view.phase === 'settled' &&
    firstSeen.current?.phase === 'settled' &&
    firstSeen.current.round === view.round;
  const mine = view?.you ?? null;
  const seats = view?.seats ?? [];
  // your turn to cut: the deck comes up big in the middle of the table, and stays up until your own
  // cut / knock / riffle has finished playing on it
  const myCut = view?.phase === 'cut' && mine !== null && view.cutter === mine;
  const [zoomHold, setZoomHold] = useState(false);
  useEffect(() => {
    if (myCut) {
      setZoomHold(true);
      return;
    }
    const t = window.setTimeout(() => setZoomHold(false), Math.max(0, deckUntil.current - performance.now()));
    return () => clearTimeout(t);
  }, [myCut]);
  const zoom = myCut || zoomHold ? 2 : 1; // 2 = zoomed (the CSS picks the scale)
  const n = seats.length || 6;
  // the mat turns into a grid where the places round it would sit on each other (chips.css `.grid`)
  const shortScreen = useMedia('(max-width: 360px), (max-height: 620px)');
  const phone = useMedia('(max-width: 640px)');
  const grid = shortScreen || (phone && n > 6);
  const base = mine ?? 0;
  const name = (seat?: number) => {
    if (seat === undefined) return 'ระบบ';
    const s = seats[seat];
    return !s ? 'ที่ว่าง' : seat === mine ? 'คุณ' : s.name;
  };
  const roundKey = (i: number) => `${view?.round}:${i}`;
  // tell everyone at the table when the owner changes the rules
  useRulesNotice(view?.rules, view?.next, pokLines);

  // sounds, banner and the session score when a round settles
  const prevPhase = useRef<string | null>(null);
  const reveal = useRef(0);
  useEffect(() => () => clearTimeout(reveal.current), []);
  useEffect(() => {
    if (!view) return;
    if (
      view.phase === 'settled' &&
      prevPhase.current &&
      prevPhase.current !== 'settled' &&
      !counted.current.has(view.round)
    ) {
      counted.current.add(view.round);
      for (const r of view.results) {
        const s = seats[r.seat];
        if (!s) continue;
        const cur = score.current.get(r.id) ?? { name: r.seat === mine ? 'คุณ' : s.name, delta: 0, pid: seatPid(s) };
        cur.delta += r.delta;
        score.current.set(r.id, cur);
      }
      const my = view.results.find((r) => r.seat === mine);
      if (my) {
        // the result waits for the last card to land and turn over, so nobody sees it before the cards
        const round = view.round;
        const delta = my.delta;
        const label = my.label;
        reveal.current = window.setTimeout(
          () => {
            if (delta > 0) sfx.chips();
            else if (delta < 0) sfx.sweep();
            setBanner({ main: label, sub: `${signed(delta)} ชิป`, key: round });
            props.onChips();
          },
          Math.max(0, dealEnd.current - performance.now()) + 150,
        );
      }
      setOpened(new Set());
    }
    prevPhase.current = view.phase;
  }, [view?.phase, view?.round]);

  // the pot: every player's bet, in the middle of the table until the round is paid out
  const pot = seats.reduce((t, s) => t + (s && !s.dealer ? s.bet : 0), 0);
  const [potRound, setPotRound] = useState(-1);
  // a bet that grows throws chips from that player's pile into the pot
  const prevBets = useRef(new Map<number, number>());
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !view) return;
    seats.forEach((s, i) => {
      const was = prevBets.current.get(i) ?? 0;
      const bet = s && !s.dealer ? s.bet : 0;
      prevBets.current.set(i, bet);
      if (bet > was && was >= 0 && view.phase !== 'settled') {
        const added = bet - was;
        flyChips(
          stage,
          stage.querySelector(`.ppile.bank[data-seat="${i}"]`),
          stage.querySelector('.ppile.pot') ?? stage.querySelector('.center'),
          topChip(added),
          Math.min(4, 1 + Math.floor(added / Math.max(1, view.rules.minBet) / 3)),
        );
      }
    });
  });
  // paying out once the cards are shown: the dealer pays winners, and takes losers' bets from the pot
  const payout = useRef(0);
  useEffect(() => () => clearTimeout(payout.current), []);
  useEffect(() => {
    if (view?.phase !== 'settled' || potRound === view.round) return;
    if (stale) return setPotRound(view.round);
    const round = view.round;
    const results = view.results;
    const dealerSeat = seats.findIndex((s) => s?.dealer);
    payout.current = window.setTimeout(
      () => {
        const stage = stageRef.current;
        if (stage) {
          const bank = (i: number) => stage.querySelector(`.ppile.bank[data-seat="${i}"]`);
          const potEl = stage.querySelector('.ppile.pot');
          results.forEach((r, k) => {
            if (r.seat === dealerSeat || !r.delta) return;
            const n = Math.min(4, 1 + Math.floor(Math.abs(r.delta) / Math.max(1, view.rules.minBet) / 3));
            if (r.delta > 0) flyChips(stage, bank(dealerSeat), bank(r.seat), topChip(r.delta), n, k * 160);
            else flyChips(stage, potEl, bank(dealerSeat), topChip(-r.delta), n, k * 160);
          });
        }
        setPotRound(round);
      },
      Math.max(0, dealEnd.current - performance.now()) + 400,
    );
  }, [view?.phase, view?.round]);

  const send = conn.send.bind(conn);
  const me2 = mine !== null ? seats[mine] : null;
  const turnSeat = view?.phase === 'cut' ? view.cutter : view?.turn;
  const left = secondsLeft(view?.deadline, now);
  const myCards = me2?.cards.filter((c): c is string => !!c) ?? [];
  const advice: CoachAdvice | null =
    coach && view && (view.phase === 'deciding' || view.phase === 'dealer') && turnSeat === mine && myCards.length === 2
      ? coachAdvice(myCards.map(parseCode), view.rules)
      : null;

  const close = () => {
    if (mine !== null && view && (view.phase === 'waiting' || view.phase === 'settled')) send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };

  const sit = (seat: number) => send({ t: 'sit', seat });
  const firstEmpty = seats.indexOf(null);

  const controls = () => {
    if (!view) return <span class="muted">กำลังต่อโต๊ะ…</span>;
    if (mine === null)
      return (
        <>
          <span class="muted">
            <Icon name="eye" /> คุณกำลังดูวง
          </span>
          {firstEmpty >= 0 && (view.phase === 'waiting' || view.phase === 'settled') && (
            <button type="button" class="btn primary" onClick={() => sit(firstEmpty)}>
              นั่งลงเล่น (ใช้ {fmt(view.rules.buyIn)} ชิป)
            </button>
          )}
        </>
      );
    const between = view.phase === 'waiting' || view.phase === 'settled';
    if (between) {
      const dealer = mine === view.dealer;
      const bets = betSteps(view.rules.minBet, view.rules.maxBet, me2?.chips ?? 0);
      const others = seats.filter((s, i) => s && i !== view.dealer).length;
      return (
        <>
          {dealer ? (
            <span class="muted">คุณเป็นเจ้ามือ รอคนลงชิปแล้วแจกไพ่</span>
          ) : (
            <div class="betbox">
              <span class="lbl">ลงชิป</span>
              {bets.map((b) => (
                <button
                  type="button"
                  key={b}
                  class="cbtn"
                  aria-pressed={me2?.bet === b}
                  onClick={() => {
                    sfx.chip();
                    send({ t: 'bet', amount: b });
                  }}
                >
                  {fmt(b)}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            class="btn primary lg"
            disabled={others === 0}
            title={others === 0 ? 'ต้องมีผู้เล่นอย่างน้อย 1 คนนอกจากเจ้ามือ' : ''}
            onClick={() => send({ t: 'start' })}
          >
            {view.round ? 'แจกตาต่อไป' : 'เริ่มแจกไพ่'}
          </button>
        </>
      );
    }
    if (view.phase === 'cut') {
      if (view.cutter !== mine)
        return (
          <span class="muted">
            รอ {name(view.cutter ?? undefined)} ตัดไพ่ {left !== null && `· ${left} วิ`}
          </span>
        );
      return (
        <div class="cutline">
          <span class="lbl">
            คุณเป็นคนตัดไพ่ · ล็อกสำรับแล้ว {view.commit?.slice(0, 8)}…{left !== null && <span class="timer">{left}</span>}
          </span>
          <span class="how">
            ตัด: คลิกขอบไพ่ · เคาะ: คลิกไพ่ใบบน · สับ: ลากกองไปข้าง ๆ
            {view.reshufflesLeft > 0 ? ` (เหลือ ${view.reshufflesLeft} ครั้ง)` : ' (สับครบแล้ว)'}
          </span>
        </div>
      );
    }
    if (turnSeat !== mine)
      return (
        <span class="muted">
          รอ {name(turnSeat ?? undefined)} ตัดสินใจ {left !== null && `· ${left} วิ`}
        </span>
      );
    // the dealer, still on two cards, may settle a whole group first (เจ้ามือจับ)
    const catch3 = view.catchable[3];
    const catch2 = view.catchable[2];
    return (
      <div class="decide-row">
        {catch3 > 0 && (
          <button type="button" class="btn lg" onClick={() => send({ t: 'catch', group: 3 })}>
            จับสามใบ ({catch3} คน)
          </button>
        )}
        {catch2 > 0 && (
          <button type="button" class="btn lg" onClick={() => send({ t: 'catch', group: 2 })}>
            จับสองใบ ({catch2} คน)
          </button>
        )}
        <button type="button" class="btn gold lg" onClick={() => send({ t: 'draw' })}>
          จั่วใบที่สาม
        </button>
        <button type="button" class="btn lg" onClick={() => send({ t: 'stand' })}>
          ไม่จั่ว
        </button>
        {left !== null && <span class="timer">{left}</span>}
        {advice && (
          <div class="coach-tip">
            <b>โค้ช:</b> ตอนนี้ {advice.points} แต้ม ·{' '}
            {advice.verdict === 'draw' ? 'ควรจั่ว' : advice.verdict === 'stand' ? 'ควรอยู่' : 'จั่วหรืออยู่ก็ได้'} · จั่วแล้วแต้มดีขึ้น{' '}
            {advice.better}% {advice.losesDeng && '· ถ้าจั่วจะเสียสองเด้ง'}
          </div>
        )}
      </div>
    );
  };

  const highlight = view?.phase === 'settled' ? view.results.find((r) => r.seat === mine && r.delta > 0) : undefined;
  const log = (view?.log ?? [])
    .map((e) => logText(e, name))
    .filter(Boolean)
    .slice(-40)
    .reverse();

  return (
    <section class="tview pok-view" aria-label="วงป๊อกเด้ง">
      <TableHeader
        voice={props.voice}
        title="วงป๊อกเด้ง"
        summary={props.summary}
        sub={
          view
            ? `ตาที่ ${view.round || '-'} · เจ้ามือ ${name(view.dealer)} · ลง ${fmt(view.rules.minBet)}–${fmt(view.rules.maxBet)}`
            : 'กำลังต่อโต๊ะ…'
        }
        pending={!!view?.next}
        offline={!conn.online.value && !!view}
        backLabel={mine !== null ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        onBack={close}
        openRules={props.openRules}
      >
        {view?.commit && (
          <span class={`lockchip ${view.reveal ? 'open' : ''}`}>
            <Icon name="lock" />
            {view.reveal ? 'เปิดสำรับแล้ว' : `ล็อกสำรับ ${view.commit.slice(0, 6)}`}
          </span>
        )}
        <button
          type="button"
          class="icon-btn"
          title="ตรวจความยุติธรรม"
          aria-label="ตรวจความยุติธรรมของสำรับ"
          onClick={() => setModal('fair')}
        >
          <Icon name="shield" />
        </button>
        <button
          type="button"
          class="icon-btn"
          aria-pressed={squeeze}
          title="บีบไพ่เอง"
          aria-label="บีบไพ่เอง"
          onClick={() => {
            setSqueeze(!squeeze);
            storeSet('tw-squeeze', !squeeze);
          }}
        >
          <Icon name="squeeze" />
        </button>
        <button
          type="button"
          class="icon-btn"
          aria-pressed={me2?.peek ?? false}
          title="ให้คนดูส่องไพ่ฉัน"
          aria-label="ให้คนดูส่องไพ่ฉัน"
          disabled={mine === null}
          onClick={() => send({ t: 'peek', on: !me2?.peek })}
        >
          <Icon name="eye" />
        </button>
        <button
          type="button"
          class="icon-btn"
          aria-pressed={coach}
          title="โหมดมือใหม่ โค้ชช่วยคิด"
          aria-label="โหมดมือใหม่ โค้ชช่วยคิด"
          onClick={() => {
            setCoach(!coach);
            storeSet('tw-coach', !coach);
          }}
        >
          <Icon name="bulb" />
        </button>
        <button
          type="button"
          class="icon-btn"
          title="ย้อนดูตาที่ผ่านมา"
          aria-label="ย้อนดูตาที่ผ่านมา"
          onClick={() => setModal('replay')}
        >
          <Icon name="replay" />
        </button>
      </TableHeader>

      <div class={`t-stage ${aim ? 'aiming' : ''}${grid ? ' grid' : ''}`} ref={stageRef}>
        <div class="mat" aria-hidden="true" />
        <div class="bulb" aria-hidden="true">
          <i />
          <b />
        </div>
        {zoom > 1 && <div class={`cutdim ${myCut ? '' : 'out'}`} aria-hidden="true" />}
        {myCut && (
          <div class="cutcall" role="status">
            <b>ตาคุณตัดไพ่!</b>
            <span>คลิกขอบไพ่เพื่อตัด · คลิกใบบนเพื่อเคาะ · ลากไปข้าง ๆ เพื่อสับ</span>
          </div>
        )}
        <div class={`center ${zoom > 1 ? 'zoom' : ''}`}>
          <Deck
            interactive={view?.phase === 'cut' && mine !== null && view.cutter === mine}
            act={deckAct.current}
            count={deckCount}
            reshufflesLeft={view?.reshufflesLeft ?? 0}
            onCut={(at) => send({ t: 'cut', at })}
            onKnock={() => send({ t: 'cut', at: 0 })}
            onShuffle={() => send({ t: 'reshuffle' })}
          />
          <small class="hold" key={view?.phase}>
            {view?.phase === 'cut' ? 'รอตัดไพ่' : view?.phase === 'settled' && !stale ? 'จบตา' : 'สำรับกลาง'}
          </small>
        </div>
        {seats.map((s, i) => {
          const k = (i - base + n) % n;
          const pos = seatPos(k, n);
          const isMe = i === mine;
          if (!s)
            return (
              <div class={`seat empty ${pos.place}`} key={i} style={{ left: `${pos.left}%`, top: `${pos.top}%` }}>
                <div class="who">
                  <div class="bubble empty">
                    <Icon name="plus" />
                  </div>
                  <div class="plate">
                    <b>ที่ว่าง</b>
                  </div>
                  <div class="seat-acts">
                    {mine === null ? (
                      <>
                        <button type="button" class="btn sm primary" onClick={() => sit(i)}>
                          นั่งที่นี่
                        </button>
                        {bots && (
                          <button
                            type="button"
                            class="btn sm gold"
                            onClick={() => toast('นั่งที่วงก่อน แล้วค่อยกดเติมบอทที่ที่ว่าง')}
                          >
                            เติมบอท
                          </button>
                        )}
                      </>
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
                          {BOT_TEXT[st]}
                        </button>
                      ))
                    ) : (
                      <button type="button" class="btn sm gold" onClick={() => setBotSeat(i)}>
                        เติมบอท
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          if (!s.bot)
            ensurePerson(
              s.id,
              s.name,
              props.house.roster.value.find((p) => p.uid === s.id)?.look ??
                (isMe ? self.look : { skin: 1, hair: 0, style: 'short', shirt: 7, pattern: 'none' }),
            );
          // players the dealer caught (จับ) see their result before the round ends
          const result = view?.results.find((r) => r.seat === i);
          const turn = turnSeat === i && view?.deadline;
          return (
            <div
              class={`seat ${pos.place} ${isMe ? 'me' : ''} ${turn ? 'turn' : ''}`}
              key={i}
              data-seat={k}
              style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
            >
              <div class="who">
                <div class={`say ${says[i] ? 'show' : ''}`}>{says[i]}</div>
                <button
                  type="button"
                  class="bubble"
                  style={{ '--bg-p': people[seatPid(s)]?.bg ?? '#5B6BD0' }}
                  aria-label={aim ? `ปา${ITEMS[aim].name}ใส่ ${s.name}` : s.name}
                  onClick={() => {
                    if (!aim || isMe) return;
                    send({ t: 'throw', item: aim, seat: i });
                    setAim(null);
                  }}
                >
                  <Portrait pid={seatPid(s)} />
                  {/* one badge: a bot dealing shows both, so the dealer is never hidden behind the bot tag */}
                  {s.dealer ? (
                    <span class="role">เจ้ามือ{s.bot && ` · บอท${BOT_TEXT[s.bot]}`}</span>
                  ) : (
                    s.bot && <span class="role bot">บอท{BOT_TEXT[s.bot]}</span>
                  )}
                  <TurnRing deadline={view?.deadline} on={!!turn} />
                  <span class="nm">{s.name}</span>
                  {s.peek && (
                    <span class="peekb" title="เปิดให้คนดูส่องไพ่">
                      <Icon name="eye" />
                    </span>
                  )}
                  {hits[i] && (
                    <span class="hit">
                      <Icon name={hits[i]!} />
                    </span>
                  )}
                </button>
                {s.bot && mine !== null && (view?.phase === 'waiting' || view?.phase === 'settled') && (
                  <button
                    type="button"
                    class="kick"
                    aria-label={`ให้${s.name}ลุก`}
                    onClick={() => send({ t: 'kickBot', seat: i })}
                  >
                    <Icon name="close" />
                  </button>
                )}
                <div class="plate">
                  <span class="chips">
                    <Icon name="coin" />
                    <em>{fmt(s.chips)}</em>
                  </span>
                  {s.bet > 0 && !s.dealer && <span class="betchip">ลง {fmt(s.bet)}</span>}
                </div>
                {/* their own chips, worth what they have, by the name plate */}
                <ChipPile cls="bank" seat={i} amount={s.chips} />
              </div>
              <div class="handwrap">
                <div class="hand">
                  {(stale ? [] : s.cards).map((c, j) =>
                    isMe && c && squeeze && !opened.has(roundKey(j)) && view?.phase !== 'settled' ? (
                      <SqueezeCard key={j} onOpen={() => setOpened(new Set([...opened, roundKey(j)]))} />
                    ) : (
                      <Card key={j} code={c} />
                    ),
                  )}
                </div>
                {/* the points only once every card of that hand is face up (and, for you, opened) */}
                {s.label &&
                  !stale &&
                  s.cards.length > 0 &&
                  s.cards.every((c) => c) &&
                  (!isMe ||
                    !squeeze ||
                    s.cards.every((_, j) => opened.has(roundKey(j))) ||
                    view?.phase === 'settled') && (
                    <div
                      key={`${view?.round}:${s.label}`}
                      class={`tag ${s.label.startsWith('ป๊อก') ? 'pok' : s.label.includes('เด้ง') ? 'deng' : ''}`}
                    >
                      <b>{s.label}</b>
                      {result && <small class={result.delta >= 0 ? 'pos' : 'neg'}>{signed(result.delta)}</small>}
                    </div>
                  )}
              </div>
            </div>
          );
        })}
        {view && pot > 0 && !stale && potRound !== view.round && (
          <ChipPile cls="pot" amount={pot} left={CENTER_X - 17} top={50} label={`กองกลาง ${fmt(pot)}`} />
        )}
        <div class="plegend" role="note" aria-label="ค่าของชิปแต่ละสี">
          {CHIP_VALUES.map((c) => (
            <span key={c.c} title={`ชิป${c.name} = ${c.v}`}>
              <img alt="" src={smallStackURL(c.c, 1)} />
              {fmt(c.v)}
            </span>
          ))}
        </div>
        {banner && (
          <div class="banner show" key={banner.key}>
            <b>{banner.main}</b>
            {banner.sub && <small>{banner.sub}</small>}
          </div>
        )}
      </div>

      <aside class="t-side">
        <section>
          <h3>
            ได้เสียตั้งแต่นั่ง <span>หน่วยเป็นชิป</span>
          </h3>
          <ol id="score">
            {[...score.current.values()]
              .sort((a, b) => b.delta - a.delta)
              .map((r) => (
                <li key={r.name}>
                  <Portrait pid={r.pid} />
                  <span class="nm">{r.name}</span>
                  <span class={`dl ${r.delta >= 0 ? 'pos' : 'neg'}`}>{signed(r.delta)}</span>
                </li>
              ))}
            {score.current.size === 0 && <li class="muted">ยังไม่จบสักตา</li>}
          </ol>
          {highlight && (
            <button type="button" class="btn sm gold" onClick={() => setModal('highlight')}>
              <Icon name="image" />
              อวดไพ่ตานี้
            </button>
          )}
        </section>
        <section>
          <h3>บันทึกวง</h3>
          <ol id="tlog">
            {log.map((t, i) => (
              <li key={`${view?.round}-${i}`}>{t}</li>
            ))}
          </ol>
        </section>
      </aside>

      <footer class="t-actions">
        <div class="grp">
          <span class="grp-label">ปาของ</span>
          {(Object.keys(ITEMS) as ThrowItem[]).map((k) => (
            <button
              type="button"
              key={k}
              class="tbtn"
              aria-pressed={aim === k}
              aria-label={`ปา${ITEMS[k].name} แล้วเลือกคน`}
              title={`ปา${ITEMS[k].name} แล้วเลือกคน`}
              disabled={mine === null}
              onClick={() => setAim(aim === k ? null : k)}
            >
              <Icon name={k} />
            </button>
          ))}
        </div>
        <div class="ctl">{controls()}</div>
        <div class="grp lines">
          {LINES.slice(0, 4).map((l) => (
            <button
              type="button"
              key={l}
              class="line-btn"
              disabled={mine === null}
              onClick={() => send({ t: 'say', text: l })}
            >
              {l}
            </button>
          ))}
        </div>
      </footer>

      <FairModal open={modal === 'fair'} view={view} onClose={() => setModal(null)} />
      <ReplayModal
        open={modal === 'replay'}
        houseId={props.houseId}
        table={props.table}
        onClose={() => setModal(null)}
      />
      {highlight && view && me2 && (
        <HighlightModal
          open={modal === 'highlight'}
          name={self.name}
          label={highlight.label}
          delta={highlight.delta}
          cards={me2.cards.filter((c): c is string => !!c)}
          house={props.house}
          onClose={() => setModal(null)}
        />
      )}
    </section>
  );
}

function FairModal({ open, view, onClose }: { open: boolean; view: PokView | null; onClose: () => void }) {
  const proof = view?.reveal ?? null;
  const ok = proof ? verifyDeal(proof) : null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="shield"
      title="ตรวจความยุติธรรม"
      sub="เทียบลำดับไพ่หลังจบตากับค่าที่ล็อกไว้ก่อนแจก"
      size="sm"
    >
      <div class="fair">
        <ol class="fsteps">
          <li>ระบบสุ่มสับไพ่อย่างปลอดภัย แล้วแสดงค่าล็อกลำดับไพ่ (SHA-256) ก่อนแจก</li>
          <li>ผลัดกันตัดไพ่ทุกตา เลือกจุดตัด เคาะ หรือขอสับใหม่ได้</li>
          <li>จบตาแล้วทุกคนตรวจค่าล็อกได้จากลำดับไพ่และค่าสุ่ม (salt) ที่ระบบเปิดเผย</li>
        </ol>
        {view?.commit && (
          <p>
            ค่าล็อกตานี้ <code class="hash">{view.commit}</code>
          </p>
        )}
        {proof && ok ? (
          <div class="verify">
            <span class={ok.hashOk ? 'ok' : 'bad'}>{ok.hashOk ? '✓ ลำดับไพ่ตรงกับค่าล็อก' : '✗ ลำดับไพ่ไม่ตรงค่าล็อก'}</span>
            <span class={ok.cutOk ? 'ok' : 'bad'}>
              {ok.cutOk ? `✓ ไพ่ที่แจกมาจากการตัดที่ใบ ${proof.cut}` : '✗ การตัดไม่ตรง'}
            </span>
            <details>
              <summary>ดูข้อมูลดิบ</summary>
              <code class="hash">
                ตาที่ {proof.round} · salt {proof.salt}
              </code>
              <code class="hash">{proof.preDeck}</code>
            </details>
          </div>
        ) : (
          <p class="muted">จบตาแล้วจะตรวจได้ที่นี่</p>
        )}
      </div>
    </Modal>
  );
}

function ReplayModal({
  open,
  houseId,
  table,
  onClose,
}: {
  open: boolean;
  houseId: string;
  table: string;
  onClose: () => void;
}) {
  const [rounds, setRounds] = useState<RoundRecord[] | null>(null);
  const [pick, setPick] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!open) return;
    setRounds(null);
    void api
      .rounds(houseId, table)
      .then((r) => {
        setRounds(r);
        setPick(0);
        setStep(0);
      })
      .catch((e) => toast(errorText(e)));
  }, [open]);
  const r = rounds?.[pick];
  const events = r?.log ?? [];
  useEffect(() => {
    if (!playing) return;
    if (step >= events.length) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setStep(step + 1), 550);
    return () => clearTimeout(t);
  }, [playing, step, events.length]);
  const hands = new Map<number, string[]>();
  const notes: string[] = [];
  for (const e of events.slice(0, step)) {
    if ((e.k === 'deal' || e.k === 'draw') && e.c && e.seat !== undefined)
      hands.set(e.seat, [...(hands.get(e.seat) ?? []), e.c]);
    const t = logText(e, (s) => (s === undefined ? 'ระบบ' : `ที่นั่ง ${s + 1}`));
    if (t) notes.push(t);
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="replay"
      title="ย้อนดูตาที่ผ่านมา"
      sub="ดูทีละจังหวะ ตั้งแต่ตัดไพ่ แจก จั่ว จนจ่ายชิป"
      size="md"
    >
      <div class="rp">
        {!rounds && <p class="muted pad">กำลังโหลด…</p>}
        {rounds?.length === 0 && <p class="muted pad">ยังไม่มีตาที่เล่นจบ</p>}
        {rounds && rounds.length > 0 && (
          <>
            <div class="rp-rounds">
              {rounds.map((x, i) => (
                <button
                  type="button"
                  key={x.round}
                  aria-pressed={i === pick}
                  onClick={() => {
                    setPick(i);
                    setStep(0);
                    setPlaying(false);
                  }}
                >
                  ตาที่ {x.round}
                </button>
              ))}
            </div>
            <div class="rp-board">
              {[...hands.entries()]
                .sort((a, b) => a[0] - b[0])
                .map(([seat, cards]) => {
                  const res = r?.results.find((x) => x.seat === seat);
                  return (
                    <div class="rp-row" key={seat}>
                      <b>{res ? `ที่นั่ง ${seat + 1}` : `ที่นั่ง ${seat + 1}`}</b>
                      <div class="hand">
                        {cards.map((c, j) => (
                          <Card key={j} code={c} />
                        ))}
                      </div>
                      {step >= events.length && res && (
                        <span class={res.delta >= 0 ? 'pos' : 'neg'}>
                          {res.label} {signed(res.delta)}
                        </span>
                      )}
                    </div>
                  );
                })}
              <p class="muted">{notes[notes.length - 1] ?? 'กดเล่นเพื่อดูทีละจังหวะ'}</p>
            </div>
            <div class="rp-ctl">
              <button
                type="button"
                class="btn sm primary"
                onClick={() => {
                  if (step >= events.length) setStep(0);
                  setPlaying(!playing);
                }}
              >
                {playing ? 'หยุด' : 'เล่น'}
              </button>
              <input
                type="range"
                min={0}
                max={events.length}
                value={step}
                aria-label="จังหวะที่"
                onInput={(e) => {
                  setPlaying(false);
                  setStep(Number((e.target as HTMLInputElement).value));
                }}
              />
              <span>
                {step}/{events.length}
              </span>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** A shareable 1080×1350 image of a winning hand, drawn locally (nothing is uploaded). */
function HighlightModal(props: {
  open: boolean;
  name: string;
  label: string;
  delta: number;
  cards: string[];
  house: HouseSession;
  onClose: () => void;
}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!props.open) return;
    const c = document.createElement('canvas');
    c.width = 1080;
    c.height = 1350;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 1350);
    grad.addColorStop(0, '#2A2E6E');
    grad.addColorStop(1, '#12131C');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1080, 1350);
    g.fillStyle = '#F2B92E';
    g.font = '600 64px Kanit, Anuphan, sans-serif';
    g.textAlign = 'center';
    g.fillText('ตั้งวง', 540, 140);
    g.fillStyle = '#fff';
    g.font = '600 104px Kanit, Anuphan, sans-serif';
    g.fillText(props.label, 540, 1010);
    g.font = '700 72px Anuphan, sans-serif';
    g.fillStyle = '#74E6A2';
    g.fillText(`${signed(props.delta)} ชิป`, 540, 1110);
    g.fillStyle = '#C3C6DD';
    g.font = '500 44px Anuphan, sans-serif';
    g.fillText(`${props.name} · ${props.house.house.value?.name ?? ''}`, 540, 1200);
    g.font = '400 30px Anuphan, sans-serif';
    g.fillText('ชิปในเกม ไม่มีมูลค่าเป็นเงิน', 540, 1290);
    const RK = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const SUITS = ['♠', '♥', '♦', '♣'];
    const w = 240;
    const h = 336;
    const x0 = 540 - (props.cards.length * (w + 30) - 30) / 2;
    props.cards.forEach((code, i) => {
      const cd = parseCode(code);
      const x = x0 + i * (w + 30);
      const y = 380 + (i === 1 ? -20 : 0);
      g.fillStyle = '#fff';
      g.beginPath();
      g.roundRect(x, y, w, h, 24);
      g.fill();
      g.fillStyle = cd.s === 1 || cd.s === 2 ? '#D42A2A' : '#1B1E2E';
      g.textAlign = 'left';
      g.font = '700 72px Kanit, sans-serif';
      g.fillText(RK[cd.r] ?? '', x + 22, y + 82);
      g.font = '64px serif';
      g.fillText(SUITS[cd.s] ?? '', x + 24, y + 150);
      g.textAlign = 'center';
      g.font = '150px serif';
      g.fillText(SUITS[cd.s] ?? '', x + w / 2, y + h / 2 + 80);
    });
    setUrl(c.toDataURL('image/png'));
  }, [props.open]);
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      icon="image"
      title="การ์ดไฮไลต์"
      sub="บันทึกรูปไปโพสต์ หรือส่งเข้าแชทในบ้าน"
      size="sm"
    >
      <div class="hl">
        {url && <img src={url} alt={`ไฮไลต์ ${props.label}`} />}
        <div class="hl-acts">
          <a class="btn primary" href={url} download={`tangwong-${Date.now()}.png`}>
            บันทึกรูป
          </a>
          <button
            type="button"
            class="btn"
            onClick={() => {
              props.house.send({ t: 'chat', text: `อวดหน่อย: ${props.label} ${signed(props.delta)} ชิป`, scope: 'all' });
              toast('ส่งเข้าแชทบ้านแล้ว');
              props.onClose();
            }}
          >
            ส่งเข้าแชทบ้าน
          </button>
        </div>
      </div>
    </Modal>
  );
}

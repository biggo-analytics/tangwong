import {
  type BotStyle,
  type CoachAdvice,
  coachAdvice,
  type LogEvent,
  type PokView,
  parseCode,
  type SeatView,
  verifyDeal,
} from '@tangwong/games';
import type { RoundRecord, ThrowItem } from '@tangwong/protocol';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { me, toast } from '../lib/store';
import { TableConnection } from '../lib/table';
import { betSteps, changeText, pokLines } from '../lib/tables';
import { fmt, signed, storeGet, storeSet } from '../lib/util';
import { ITEMS } from '../world/engine';
import { BOT_PIDS, ensurePerson, pidOf } from '../world/people';
import { Card, Icon, Modal, Portrait } from './common';
import { TableRulesModal } from './Tables';

const BOT_TEXT: Record<BotStyle, string> = { easy: 'มือใหม่', bold: 'ใจถึง', hard: 'เซียน' };
const LINES = ['เด้ง!', 'ขออีกตา', 'ใจเย็น ๆ', '555', 'มือขึ้น!', 'เจ้ามือกินเรียบ'];

/** Where a seat sits around the mat, clockwise from the bottom (you). Percent of the stage. */
type Place = 'me' | 'top' | 'left' | 'right' | 'bottom';
function seatPos(k: number, n: number): { left: number; top: number; place: Place } {
  if (k === 0) return { left: 50, top: 99, place: 'me' };
  const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  if (sin < -0.8) return { left: 50 + 30 * cos, top: 2, place: 'top' };
  if (sin > 0.8) return { left: 50 + 34 * cos, top: 99, place: 'bottom' };
  return cos < 0 ? { left: 2, top: 50 + 34 * sin, place: 'left' } : { left: 98, top: 50 + 34 * sin, place: 'right' };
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

function seatPid(s: SeatView): string {
  if (s.bot) return BOT_PIDS[s.bot] ?? 'jam';
  return pidOf(s.id);
}

/** Drag up (or tap "เปิด") to peel a card open, like squeezing cards at a real table. */
function SqueezeCard({ code, onOpen }: { code: string; onOpen: () => void }) {
  const [p, setP] = useState(0);
  const start = useRef<number | null>(null);
  return (
    <button
      type="button"
      class="squeeze"
      aria-label="บีบไพ่: ลากขึ้นเพื่อค่อย ๆ เปิด หรือกด Enter"
      onPointerDown={(e) => {
        start.current = e.clientY;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          // synthetic pointer
        }
      }}
      onPointerMove={(e) => {
        if (start.current === null) return;
        const v = Math.max(0, Math.min(1, (start.current - e.clientY) / 90));
        setP(v);
        if (v >= 0.92) {
          start.current = null;
          A.SFX.flip();
          onOpen();
        }
      }}
      onPointerUp={() => {
        start.current = null;
        if (p < 0.92) setP(0);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          A.SFX.flip();
          onOpen();
        }
      }}
    >
      <Card code={null} />
      <div class="peel" style={{ clipPath: `inset(${(1 - p) * 100}% 0 0 0)` }}>
        <Card code={code} />
      </div>
    </button>
  );
}

export function TableView(props: {
  houseId: string;
  table: string;
  house: HouseSession;
  onClose: () => void;
  onChips: () => void;
}) {
  const self = me.value!;
  const conn = useMemo(() => new TableConnection(props.houseId, props.table), [props.houseId, props.table]);
  const [squeeze, setSqueeze] = useState(storeGet('tw-squeeze', true));
  const [coach, setCoach] = useState(storeGet('tw-coach', false));
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [says, setSays] = useState<Record<number, string>>({});
  const [hits, setHits] = useState<Record<number, ThrowItem>>({});
  const [aim, setAim] = useState<ThrowItem | null>(null);
  const [cutAt, setCutAt] = useState(26);
  const [banner, setBanner] = useState<{ main: string; sub?: string; key: number } | null>(null);
  const [modal, setModal] = useState<'fair' | 'replay' | 'highlight' | 'rules' | null>(null);
  const [botSeat, setBotSeat] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const score = useRef(new Map<string, { name: string; delta: number; pid: string }>());
  const counted = useRef(new Set<number>());

  useEffect(() => {
    conn.onError = (t) => toast(t);
    conn.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
    conn.onThrow = (_from, seat, item) => {
      if (item === 'egg') A.SFX.splat();
      else if (item === 'slipper') A.SFX.bonk();
      else A.SFX.pop();
      setHits((h) => ({ ...h, [seat]: item }));
      setTimeout(() => setHits((h) => ({ ...h, [seat]: undefined as never })), 1400);
    };
    conn.onClosed = () => {
      toast('วงนี้ถูกปิดแล้ว ชิปที่นั่งอยู่คืนเข้ากระเป๋าแล้ว');
      props.onChips();
      props.onClose();
    };
    conn.connect();
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(t);
      conn.close();
    };
  }, [conn]);

  const view = conn.view.value;
  const mine = view?.you ?? null;
  const seats = view?.seats ?? [];
  const n = seats.length || 6;
  const base = mine ?? 0;
  const name = (seat?: number) => {
    if (seat === undefined) return 'ระบบ';
    const s = seats[seat];
    return !s ? 'ที่ว่าง' : seat === mine ? 'คุณ' : s.name;
  };
  const roundKey = (i: number) => `${view?.round}:${i}`;
  const listed = props.house.tables.value.find((t) => t.table === props.table);
  // the house list knows the name; the live table knows the newest rules
  const summary =
    listed?.game === 'pokdeng' && view ? { ...listed, rules: view.rules, next: view.next, phase: view.phase } : null;

  // tell everyone at the table when the owner changes the rules
  const rulesKey = view ? JSON.stringify(view.rules) : '';
  const nextKey = view?.next ? JSON.stringify(view.next) : '';
  const shownRules = useRef<string | null>(null);
  useEffect(() => {
    if (!view) return;
    const before = shownRules.current;
    shownRules.current = rulesKey;
    if (before && before !== rulesKey)
      toast(`กติกาวงเปลี่ยนแล้ว: ${changeText(pokLines(JSON.parse(before)), pokLines(view.rules))}`, 4500);
  }, [rulesKey]);
  useEffect(() => {
    if (view?.next) toast(`ตาหน้ากติกาจะเปลี่ยน: ${changeText(pokLines(view.rules), pokLines(view.next))}`, 4500);
  }, [nextKey]);

  // sounds, banner and the session score when a round settles
  const prevPhase = useRef<string | null>(null);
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
        if (my.delta > 0) A.SFX.win();
        else if (my.delta < 0) A.SFX.lose();
        setBanner({ main: my.label, sub: `${signed(my.delta)} ชิป`, key: view.round });
        props.onChips();
      }
      setOpened(new Set());
    }
    if (view.phase === 'deciding' && prevPhase.current === 'cut') A.SFX.card();
    prevPhase.current = view.phase;
  }, [view?.phase, view?.round]);

  const send = conn.send.bind(conn);
  const me2 = mine !== null ? seats[mine] : null;
  const turnSeat = view?.phase === 'cut' ? view.cutter : view?.turn;
  const left = view?.deadline ? Math.max(0, Math.ceil((view.deadline - now) / 1000)) : null;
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
                    A.SFX.chip();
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
        <div class="cutbox">
          <span class="lbl">คุณเป็นคนตัดไพ่ · ล็อกสำรับแล้ว {view.commit?.slice(0, 8)}…</span>
          <input
            type="range"
            min={1}
            max={51}
            value={cutAt}
            aria-label="ตัดไพ่ที่ใบ"
            onInput={(e) => setCutAt(Number((e.target as HTMLInputElement).value))}
          />
          <button type="button" class="btn primary" onClick={() => send({ t: 'cut', at: cutAt })}>
            ตัดที่ใบ {cutAt}
          </button>
          <button type="button" class="btn" onClick={() => send({ t: 'cut', at: 0 })}>
            เคาะ (ไม่ตัด)
          </button>
          {view.reshufflesLeft > 0 && (
            <button type="button" class="btn" onClick={() => send({ t: 'reshuffle' })}>
              ขอสับใหม่ ({view.reshufflesLeft})
            </button>
          )}
          {left !== null && <span class="timer">{left}</span>}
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
        <button
          type="button"
          class="btn gold lg"
          onClick={() => {
            A.SFX.card();
            send({ t: 'draw' });
          }}
        >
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
    <section class="tview" aria-label="วงป๊อกเด้ง">
      <header class="t-head">
        <button type="button" class="btn sm" onClick={close}>
          <Icon name="back" />
          {mine !== null ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        </button>
        <div class="t-title">
          <h2>{listed?.name ?? 'วงป๊อกเด้ง'}</h2>
          <p>
            {view
              ? `ตาที่ ${view.round || '-'} · เจ้ามือ ${name(view.dealer)} · ลง ${fmt(view.rules.minBet)}–${fmt(view.rules.maxBet)}`
              : 'กำลังต่อโต๊ะ…'}
            {view?.next && <em class="t-next"> · กติกาใหม่เริ่มตาหน้า</em>}
            {!conn.online.value && view && ' · กำลังต่อใหม่…'}
          </p>
        </div>
        <div class="t-tools">
          {view?.commit && (
            <span class={`lockchip ${view.reveal ? 'open' : ''}`}>
              <Icon name="lock" />
              {view.reveal ? 'เปิดสำรับแล้ว' : `ล็อกสำรับ ${view.commit.slice(0, 6)}`}
            </span>
          )}
          <button
            type="button"
            class="icon-btn"
            title="กติกาวง"
            aria-label="กติกาวง"
            disabled={!summary}
            onClick={() => setModal('rules')}
          >
            <Icon name="gear" />
          </button>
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
        </div>
      </header>

      <div class={`t-stage ${aim ? 'aiming' : ''}`}>
        <div class="mat" aria-hidden="true" />
        <div class="bulb" aria-hidden="true">
          <i />
          <b />
        </div>
        <div class="center">
          <div class="deck">
            <div class="card back" />
            <div class="card back" />
            <div class="card back" />
          </div>
          <small>{view?.phase === 'cut' ? 'รอตัดไพ่' : view?.phase === 'settled' ? 'จบตา' : 'สำรับกลาง'}</small>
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
                      <button type="button" class="btn sm primary" onClick={() => sit(i)}>
                        นั่งที่นี่
                      </button>
                    ) : botSeat === i ? (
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
              style={{
                left: `${pos.left}%`,
                top: `${pos.top}%`,
                '--dur': `${Math.max(0, (view?.deadline ?? now) - now)}ms`,
              }}
            >
              <div class="who">
                <div class={`say ${says[i] ? 'show' : ''}`}>{says[i]}</div>
                <button
                  type="button"
                  class="bubble"
                  style={{ '--bg-p': A.PEOPLE[seatPid(s)]?.bg ?? '#5B6BD0' }}
                  aria-label={aim ? `ปา${ITEMS[aim].name}ใส่ ${s.name}` : s.name}
                  onClick={() => {
                    if (!aim || isMe) return;
                    send({ t: 'throw', item: aim, seat: i });
                    setAim(null);
                  }}
                >
                  <Portrait pid={seatPid(s)} />
                  {s.dealer && <span class="role">เจ้ามือ</span>}
                  {s.bot && <span class="role bot">บอท{BOT_TEXT[s.bot]}</span>}
                  <svg class="ring" viewBox="0 0 64 64" preserveAspectRatio="none" aria-hidden="true">
                    <rect x="2" y="2" width="60" height="60" rx="14" pathLength={100} />
                  </svg>
                  <span class="nm">{isMe ? 'คุณ' : s.name}</span>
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
              </div>
              <div class="handwrap">
                <div class="hand">
                  {s.cards.map((c, j) =>
                    isMe && c && squeeze && !opened.has(roundKey(j)) && view?.phase !== 'settled' ? (
                      <SqueezeCard key={j} code={c} onOpen={() => setOpened(new Set([...opened, roundKey(j)]))} />
                    ) : (
                      <Card key={j} code={c} />
                    ),
                  )}
                </div>
                {s.label &&
                  (!isMe ||
                    !squeeze ||
                    s.cards.every((_, j) => opened.has(roundKey(j))) ||
                    view?.phase === 'settled') && (
                    <div class={`tag ${s.label.startsWith('ป๊อก') ? 'pok' : s.label.includes('เด้ง') ? 'deng' : ''}`}>
                      <b>{s.label}</b>
                      {result && <small class={result.delta >= 0 ? 'pos' : 'neg'}>{signed(result.delta)}</small>}
                    </div>
                  )}
              </div>
            </div>
          );
        })}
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
      <TableRulesModal
        open={modal === 'rules'}
        onClose={() => setModal(null)}
        houseId={props.houseId}
        table={summary}
        role={props.house.role.value}
      />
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
      sub="ไม่มีใครสลับไพ่กลางตาได้ เพราะทุกคนเห็นค่าล็อกตั้งแต่ก่อนแจก"
      size="sm"
    >
      <div class="fair">
        <ol class="fsteps">
          <li>เซิร์ฟเวอร์สับไพ่ด้วยตัวสุ่มที่ปลอดภัย แล้วประกาศค่าล็อก SHA-256 ของลำดับไพ่ก่อนแจก</li>
          <li>คนตัดไพ่ (หมุนเวียนทุกตา) เลือกจุดตัดเอง หรือเคาะ หรือขอสับใหม่</li>
          <li>จบตาแล้วระบบเปิดลำดับไพ่และเกลือให้ทุกคนตรวจว่าตรงกับค่าล็อก</li>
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

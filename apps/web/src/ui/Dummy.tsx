import {
  type DLog,
  type DummyView,
  findKnock,
  isSpeto,
  parseCode,
  pickOptions,
  stateFromView,
  sumPoints,
  verifyDeal,
} from '@tangwong/games';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { DummyConnection } from '../lib/table';
import { changeText, dummyLines } from '../lib/tables';
import { signed, storeGet, storeSet } from '../lib/util';
import { Card, ConfirmButton, Icon } from './common';
import { TableRulesModal } from './Tables';

const BOT_LABEL = { easy: 'บอทมือใหม่', bold: 'บอทใจกล้า', hard: 'บอทเซียน' } as const;
const ordOf = (c: string) => {
  const p = parseCode(c);
  return p.r === 1 ? 14 : p.r;
};
const SUIT_ORDER = [0, 1, 3, 2]; // ♠ ♥ ♣ ♦ alternates colours
const suitOf = (c: string) => SUIT_ORDER.indexOf(parseCode(c).s);

function sortHand(hand: string[], by: 'suit' | 'rank'): string[] {
  return [...hand].sort((a, b) =>
    by === 'suit' ? suitOf(a) - suitOf(b) || ordOf(a) - ordOf(b) : ordOf(a) - ordOf(b) || suitOf(a) - suitOf(b),
  );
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

export function DummyTable(props: { houseId: string; table: string; house: HouseSession; onClose: () => void }) {
  const conn = useMemo(() => new DummyConnection(props.houseId, props.table), [props.houseId, props.table]);
  const [sel, setSel] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'suit' | 'rank'>(storeGet('tw-dsort', 'suit'));
  const [pickAt, setPickAt] = useState<number | null>(null);
  const [botSeat, setBotSeat] = useState<number | null>(null);
  const [says, setSays] = useState<Record<number, string>>({});
  const [now, setNow] = useState(Date.now());
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    conn.onError = (t) => toast(t);
    conn.onClosed = () => {
      toast('วงนี้ถูกปิดแล้ว');
      props.onClose();
    };
    conn.onSay = (seat, text) => {
      setSays((s) => ({ ...s, [seat]: text }));
      setTimeout(() => setSays((s) => ({ ...s, [seat]: '' })), 2600);
    };
    conn.connect();
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearInterval(t);
      conn.close();
    };
  }, [conn]);

  const view: DummyView | null = conn.view.value;
  const you = view?.you ?? null;
  const playing = view?.phase === 'play';
  const myTurn = playing && view?.turn === you && you !== null;
  const handKey = view?.myHand.join(',') ?? '';
  useEffect(() => {
    setSel((s) => s.filter((c) => view?.myHand.includes(c)));
    setPickAt(null);
  }, [handKey, view?.step, view?.turn]);

  const listed = props.house.tables.value.find((t) => t.table === props.table);
  const summary =
    listed?.game === 'dummy' && view
      ? { ...listed, rules: view.rules, next: view.next ?? null, phase: view.phase }
      : null;
  const rulesKey = view ? JSON.stringify(view.rules) : '';
  const nextKey = view?.next ? JSON.stringify(view.next) : '';
  const shownRules = useRef<string | null>(null);
  useEffect(() => {
    if (!view) return;
    const before = shownRules.current;
    shownRules.current = rulesKey;
    if (before && before !== rulesKey)
      toast(`กติกาวงเปลี่ยนแล้ว: ${changeText(dummyLines(JSON.parse(before)), dummyLines(view.rules))}`, 4500);
  }, [rulesKey]);
  useEffect(() => {
    if (view?.next) toast(`ตาหน้ากติกาจะเปลี่ยน: ${changeText(dummyLines(view.rules), dummyLines(view.next))}`, 4500);
  }, [nextKey]);

  const sim = useMemo(() => (view && you !== null ? stateFromView(view) : null), [view, you]);
  const knock = useMemo(() => (sim && myTurn && you !== null ? findKnock(sim, you) : null), [sim, myTurn, you]);
  const name = (seat: number) => (seat < 0 ? 'หัว' : seat === you ? 'คุณ' : (view?.seats[seat]?.name ?? `ที่ ${seat + 1}`));

  if (!view)
    return (
      <section class="tview dview" aria-label="วงดัมมี่">
        <p class="muted d-wait">กำลังต่อวงดัมมี่…</p>
      </section>
    );

  const mySeat = you !== null ? view.seats[you] : null;
  const hand = sortHand(view.myHand, sortBy);
  const left = view.deadline ? Math.max(0, Math.ceil((view.deadline - now) / 1000)) : 0;
  const toggle = (c: string) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
  const send = conn.send.bind(conn);
  const sit = (seat: number) => send({ t: 'sit', seat });
  const close = () => {
    if (you !== null && !playing) send({ t: 'leave' });
    props.onClose();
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

  const order: number[] = [];
  if (you !== null) for (let k = 1; k < view.seats.length; k++) order.push((you + k) % view.seats.length);
  else order.push(...view.seats.map((_, i) => i));
  const meldGroups = view.seats
    .map((x, seat) => ({ seat, x, melds: view.melds.map((m, i) => ({ m, i })).filter(({ m }) => m.owner === seat) }))
    .filter((g) => g.melds.length > 0);

  const seatPlate = (i: number) => {
    const x = view.seats[i];
    if (!x)
      return (
        <div class="d-plate empty" key={i}>
          <b>ที่ว่าง</b>
          {!playing &&
            (you === null ? (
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
                  {BOT_LABEL[st]}
                </button>
              ))
            ) : (
              <button type="button" class="btn sm" onClick={() => setBotSeat(i)}>
                เติมบอท
              </button>
            ))}
        </div>
      );
    const turn = playing && view.turn === i;
    return (
      <div class={`d-plate${turn ? ' turn' : ''}${i === you ? ' me' : ''}`} key={i}>
        {says[i] && <div class="d-say">{says[i]}</div>}
        <b>
          {i === you ? 'คุณ' : x.name}
          {x.bot && <em> · {BOT_LABEL[x.bot]}</em>}
        </b>
        <span class="d-meta">
          {playing && `${x.cards} ใบ · `}
          {x.born ? 'เกิดแล้ว' : 'ยังไม่เกิด'}
          {x.pen > 0 && ` · โดนปรับ ${x.pen}`} · รวม {x.total}
        </span>
        {turn && (
          <span class="d-timer">
            {view.step === 'take' ? 'จั่ว/เก็บ' : view.step === 'last' ? 'ตาสุดท้าย' : 'กำลังเล่น'} · {left}s
          </span>
        )}
        {x.bot && !playing && (
          <button type="button" class="btn sm ghost" onClick={() => send({ t: 'kickBot', seat: i })}>
            เอาบอทออก
          </button>
        )}
        {playing && i !== you && (
          <div class="d-backs" aria-hidden="true">
            {Array.from({ length: Math.min(x.cards, 13) }, (_, k) => (
              <span key={k} />
            ))}
          </div>
        )}
      </div>
    );
  };

  let hint = '';
  if (playing && myTurn) {
    if (view.step === 'take') hint = 'จั่วจากกอง หรือแตะไพ่ในกองกลางเพื่อเก็บมาเกิด (ใบที่อยู่บนกว่าจะติดมาด้วย)';
    else if (view.step === 'last') hint = 'กองจั่วหมดแล้ว เก็บได้เฉพาะถ้าน็อคได้ ไม่งั้นกดจบตา';
    else if (!mySeat?.born) hint = 'ยังไม่เกิด: วางชุดหรือฝากยังไม่ได้ ทิ้ง 1 ใบ หรือน็อคมืดถ้าทำได้';
    else hint = 'เลือกไพ่ 3 ใบขึ้นไปเพื่อวางชุด เลือกแล้วแตะชุดบนโต๊ะเพื่อฝาก หรือเลือก 1 ใบเพื่อทิ้ง';
  } else if (playing) hint = `รอ ${name(view.turn ?? 0)} เล่น`;

  const deadwood = sumPoints(view.myHand.map(parseCode));
  const proof = view.reveal ? verifyDeal(view.reveal) : null;

  return (
    <section class="tview dview" aria-label="วงดัมมี่">
      <header class="t-head">
        <button type="button" class="btn sm" onClick={close}>
          <Icon name="back" />
          {you !== null && !playing ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        </button>
        <div class="t-title">
          <h2>{listed?.name ?? 'วงดัมมี่'}</h2>
          <p>
            {view.hand ? `ตาที่ ${view.hand}` : 'ยังไม่เริ่ม'} · ใครถึง {view.rules.target} ก่อนชนะ · แต้มสนุก ๆ ไม่ใช่ชิป
            {view.next && <em class="t-next"> · กติกาใหม่เริ่มตาหน้า</em>}
            {!conn.online.value && ' · กำลังต่อใหม่…'}
          </p>
        </div>
        <div class="t-tools">
          <button
            type="button"
            class="icon-btn"
            title="กติกาวง"
            aria-label="กติกาวง"
            disabled={!summary}
            onClick={() => setRulesOpen(true)}
          >
            <Icon name="gear" />
          </button>
          {view.commit && (
            <span class={`lockchip ${view.reveal ? 'open' : ''}`} title="สำรับถูกล็อกด้วย SHA-256 ก่อนแจก">
              <Icon name="lock" />
              {view.reveal ? (proof?.hashOk ? 'ตรวจสำรับผ่าน' : 'สำรับไม่ตรง!') : `ล็อกสำรับ ${view.commit.slice(0, 6)}`}
            </span>
          )}
        </div>
      </header>

      <div class="d-board">
        <div class="d-opps">{order.filter((i) => !playing || view.seats[i]).map(seatPlate)}</div>

        <div class="d-mid">
          <div class="d-stock">
            <div class="card back" aria-hidden="true" />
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
                key={`${p.c}-${i}`}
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
        </div>

        <section class="d-melds" aria-label="ชุดบนโต๊ะ">
          {meldGroups.length === 0 && <p class="muted">ยังไม่มีใครวางชุด</p>}
          {meldGroups.map((g) => (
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
                    <span key={c} class={m.by[k] !== m.owner ? 'laid' : ''}>
                      <Card code={c} />
                    </span>
                  ))}
                </button>
              ))}
            </div>
          ))}
        </section>

        <div class="d-me">
          {mySeat ? (
            <>
              <div class="d-mebar">
                {seatPlate(you!)}
                <span class="muted">ในมือ {deadwood} แต้ม</span>
                <button
                  type="button"
                  class="btn sm ghost"
                  onClick={() => {
                    const next = sortBy === 'suit' ? 'rank' : 'suit';
                    setSortBy(next);
                    storeSet('tw-dsort', next);
                  }}
                >
                  เรียงตาม{sortBy === 'suit' ? 'ดอก' : 'แต้ม'}
                </button>
              </div>
              <fieldset class="d-hand" aria-label="ไพ่ในมือ">
                {hand.map((c) => (
                  <button
                    type="button"
                    key={c}
                    class={`d-hc${sel.includes(c) ? ' sel' : ''}${isSpeto(parseCode(c)) ? ' speto' : ''}`}
                    aria-pressed={sel.includes(c)}
                    onClick={() => toggle(c)}
                  >
                    <Card code={c} />
                  </button>
                ))}
              </fieldset>
              <p class="d-hint" aria-live="polite">
                {hint}
              </p>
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
                      disabled={sel.length < 3 || !mySeat.born}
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
            </>
          ) : (
            <p class="muted">{playing ? 'กำลังดูวงอยู่ นั่งได้ตอนจบตา' : 'เลือกที่ว่างด้านบนเพื่อนั่ง'}</p>
          )}
        </div>

        <aside class="d-log" aria-label="ความเคลื่อนไหวในวง">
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
              <li>2 คนได้ 11 ใบ · 3 คน 9 ใบ · 4 คน 7 ใบ · ใบแรกบนกองกลางคือหัว (+50 คนที่เก็บไปเกิด)</li>
              <li>ต้อง "เกิด" ก่อน: เก็บไพ่จากกองกลางมาวางเป็นชุดกับไพ่ในมือทันที ถึงจะวางชุดหรือฝากได้</li>
              <li>ชุด = ตอง 3–4 ใบ หรือเรียงดอกเดียวกัน 3 ใบขึ้นไป (A อยู่บนสุดเท่านั้น)</li>
              <li>แต้ม: 2–9 = 5 · 10–K = 10 · A = 15 · สเปโต (2♣ Q♠) = 50</li>
              <li>น็อค +50 · มืด ×2 · สี ×2 · มืดสี ×4 · คว่ำสเปโต +50 · ไพ่ค้างมือติดลบ (ไม่เกิดเลยโดนสองเท่า)</li>
              <li>ปรับ −50: ทิ้งให้เก็บน็อค, ทิ้งใบที่ฝากได้แล้วโดนเก็บ, ทิ้งเข้าหัว/สเปโต, ทิ้งครบชุดในกอง, โดนฝากสเปโต</li>
            </ul>
          </details>
        </aside>
      </div>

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
      <TableRulesModal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        houseId={props.houseId}
        table={summary}
        role={props.house.role.value}
      />
    </section>
  );
}

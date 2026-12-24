import {
  type BotStyle,
  botsAllowed,
  type CoreMessage,
  LOCATIONS,
  locationOf,
  MIN_PLAYERS,
  SEATS,
  type SpyMessage,
  type SpyOutcome,
  type SpyView,
} from '@tangwong/games';
import type { Look } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { lzOf } from '../../lib/look-lz';
import {
  type GameTableProps,
  Icon,
  me,
  secondsLeft,
  sfx,
  TableChatPanel,
  TableHeader,
  useCountdown,
  useRulesNotice,
  useTableConnection,
} from '../kit';
import { GameCard, Head, PlacePeek, PlacePicture, Px } from './cards';
import { spyLines } from './rules';
import '../../styles/spy.css';

type Out = CoreMessage | SpyMessage;
const BOTS: [BotStyle, string][] = [
  ['easy', 'มือใหม่'],
  ['bold', 'ใจถึง'],
  ['hard', 'เซียน'],
];
const clock = (s: number | null) => (s === null ? '-:--' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const nameOf = (id: string) => LOCATIONS.find((l) => l.id === id)?.th ?? id;

/** What the round's end says, for the group and for the spy. */
function outcomeText(r: NonNullable<SpyView['result']>, name: (seat: number) => string) {
  const spy = name(r.spy);
  const T: Record<SpyOutcome, [string, string]> = {
    caught: [`จับสายลับได้แล้ว! ${spy} คือสายลับ`, 'เสียงข้างมากชี้ถูกคน ฝ่ายผู้เล่นชนะ'],
    innocent: [`กล่าวหาผิดคน! ${r.accused === null ? '' : name(r.accused)} ไม่ใช่สายลับ`, `${spy} คือสายลับตัวจริง สายลับชนะ`],
    guess_right: [`${spy} คือสายลับ และเดาสถานที่ถูก!`, `เดาว่า ${nameOf(r.guess ?? '')} สายลับชนะ`],
    guess_wrong: [`${spy} คือสายลับ แต่เดาผิด`, `เดาว่า ${nameOf(r.guess ?? '')} ฝ่ายผู้เล่นชนะ`],
    final_caught: [`โหวตสุดท้ายได้ถูกคน! ${spy} คือสายลับ`, 'ฝ่ายผู้เล่นชนะ'],
    final_missed: [`โหวตสุดท้ายไม่ได้ตัวสายลับ ${spy} หลุดรอด`, 'สายลับชนะ'],
  };
  return T[r.outcome];
}

/**
 * The หาสายลับ screen. People talk by voice or chat, so there is no turn to pick: the screen shows your card, the places
 * still possible (tap to cross out, private notes), and the three ways a round ends (accuse, the spy guesses, the timer).
 */
export function SpyTable(props: GameTableProps) {
  const conn = useTableConnection<SpyView, Out>(props);
  const view = conn.view.value;
  const now = useCountdown(view?.deadline);
  useRulesNotice(view?.rules, view?.next, spyLines);
  const send = conn.send.bind(conn);
  const voice = props.voice;
  // the table chat: a column beside the game on wide screens, folded away on phones until opened
  const [chatOpen, setChatOpen] = useState(() => !window.matchMedia('(max-width: 560px)').matches);

  const you = view?.you ?? null;
  const live = view?.phase === 'play' || view?.phase === 'vote';
  const playing = view?.phase === 'play';
  const voting = view?.phase === 'vote';
  const seatName = (i: number) => (i === you ? 'คุณ' : (view?.seats[i]?.name ?? `ที่ ${i + 1}`));
  const players = view?.seats.flatMap((s, i) => (s ? [i] : [])) ?? [];
  const freeSeat = view?.seats.findIndex((s) => !s) ?? -1;
  // the house can set a table to people only (the table refuses bots then too); the header says so
  const bots = botsAllowed(props.summary?.rules);

  // each person's own look: from the house roster; mine from my account
  const lookOf = (i: number): Look | undefined => {
    const s = view?.seats[i];
    if (!s || s.bot) return undefined;
    const look = props.house.roster.value.find((x) => x.uid === s.id)?.look ?? (i === you ? me.value?.look : undefined);
    // everyone is drawn layered: someone without a layered look gets the one their id gives
    return look && { ...look, lz: lzOf(look, s.id) };
  };

  // private notes: places crossed out; a new round starts clean
  const [crossed, setCrossed] = useState<Set<string>>(new Set());
  const [folded, setFolded] = useState(false);
  const [cardHidden, setCardHidden] = useState(false);
  const [mode, setMode] = useState<'none' | 'accuse' | 'guess'>('none');
  const [pick, setPick] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const round = view?.round ?? 0;
  useEffect(() => {
    setCrossed(new Set());
    setMode('none');
    setPick(null);
    setPeek(null);
    setCardHidden(false);
  }, [round]);
  // an open vote closes the accuse list
  useEffect(() => {
    if (voting && mode === 'accuse') setMode('none');
  }, [voting]);

  // the spy was caught: the guess panel opens for them at once (the others only watch the clock)
  const caught = playing ? (view?.caught ?? null) : null;
  useEffect(() => {
    if (caught !== null && caught === you) setMode('guess');
  }, [caught]);

  // sounds: a deal, and the end of a round
  const prev = useRef({ phase: '', round: 0 });
  useEffect(() => {
    if (!view) return;
    const p = prev.current;
    if (view.phase === 'play' && view.round !== p.round && p.round !== 0) sfx.card();
    if (view.phase === 'play' && p.phase !== 'play' && p.phase !== 'vote') sfx.card();
    if (view.phase === 'over' && p.phase !== 'over' && p.phase !== '' && view.result) {
      const spyWon = view.result.winner === 'spy';
      const mineWon = you !== null && (you === view.result.spy ? spyWon : !spyWon);
      if (you === null) sfx.chip();
      else if (mineWon) sfx.win();
      else sfx.lose();
    }
    prev.current = { phase: view.phase, round: view.round };
  }, [view?.phase, view?.round]);

  const close = () => {
    if (you !== null && !live) send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };

  const left = secondsLeft(view?.deadline, now);
  const pausedLeft = view?.left != null ? Math.ceil(view.left / 1000) : null;
  const roundClock = voting && view?.vote?.kind === 'accuse' ? pausedLeft : playing ? left : voting ? 0 : null;

  const myCard = view?.card ?? null;
  const placeOfCard = myCard && !myCard.spy ? locationOf(myCard.location) : null;
  const iAmSpy = !!myCard?.spy;

  let sub = 'กำลังต่อโต๊ะ…';
  if (view) {
    if (playing) sub = `รอบที่ ${view.round} · ${view.set.length} สถานที่ · คุยกันด้วยเสียงหรือแชท`;
    else if (voting) sub = view.vote?.kind === 'final' ? 'หมดเวลา · โหวตหาสายลับ' : 'กำลังลงคะแนนกล่าวหา';
    else if (view.phase === 'over') sub = `จบรอบที่ ${view.round}`;
    else sub = `รอผู้เล่น ${MIN_PLAYERS}–${SEATS} คน`;
  }

  // ---------- parts ----------
  const chips = (
    <ul class="spy-chips" aria-label="ผู้เล่น">
      {players.map((i) => {
        const s = view!.seats[i]!;
        const target = voting && view!.vote?.target === i;
        const showSpy = view!.phase === 'over' && view!.result?.spy === i;
        const vs = voice && !s.bot ? voice.stateOf(s.id) : 'idle';
        return (
          <li
            class={`spy-chip${i === you ? ' me' : ''}${vs === 'talk' ? ' talking' : ''}${vs === 'muted' ? ' muted' : ''}${target ? ' target' : ''}${showSpy ? ' isspy' : ''}`}
            key={i}
            data-seat={i}
            aria-label={vs === 'talk' ? `${s.name} กำลังพูด` : vs === 'muted' ? `${s.name} ปิดไมค์` : undefined}
          >
            <Head look={lookOf(i)} bot={s.bot} />
            <span class="spy-nm">
              {s.name}
              {i === you ? ' (คุณ)' : ''}
              {s.bot ? ' · บอท' : ''}
            </span>
            {view!.round > 0 && <em class="spy-sc">{s.score} แต้ม</em>}
            {vs !== 'idle' && (
              <span class="spy-vo" data-voice={vs} aria-hidden="true">
                <Icon name={vs === 'muted' ? 'micOff' : 'speaker'} />
              </span>
            )}
            {showSpy && <em class="spy-tag">สายลับ</em>}
            {target && <em class="spy-tag">ถูกกล่าวหา</em>}
            {s.bot && you !== null && !live && (
              <button
                type="button"
                class="spy-x"
                aria-label={`เอา${s.name}ออก`}
                onClick={() => send({ t: 'kickBot', seat: i })}
              >
                <Icon name="close" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );

  const seatTools = view && !live && !props.spectate && (
    <div class="spy-seats">
      {you === null ? (
        <button
          type="button"
          class="spy-btn primary"
          disabled={freeSeat < 0}
          onClick={() => send({ t: 'sit', seat: freeSeat })}
        >
          นั่งเล่น
        </button>
      ) : (
        freeSeat >= 0 &&
        bots && (
          <>
            <span class="spy-lbl">เติมบอท</span>
            {BOTS.map(([style, label]) => (
              <button
                type="button"
                class="spy-btn sm"
                key={style}
                onClick={() => send({ t: 'addBot', seat: freeSeat, style })}
              >
                {label}
              </button>
            ))}
          </>
        )
      )}
    </div>
  );

  const setup = view && !live && (
    <section class="spy-setup" aria-label="ตั้งค่ารอบนี้">
      <h3>ตั้งค่ารอบนี้</h3>
      <p class="spy-sl">จำนวนสถานที่ในรอบ</p>
      <fieldset class="spy-seg" aria-label="จำนวนสถานที่ในรอบ">
        {([20, 30, 40] as const).map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={view.rules.locations === n}
            disabled={you === null}
            onClick={() => send({ t: 'setup', locations: n })}
          >
            {n === 40 ? 'ทั้งหมด (40)' : n}
          </button>
        ))}
      </fieldset>
      <p class="spy-hint">
        <Px name="magnifier" />
        <span>น้อยลงสายลับเดาง่ายขึ้น มากขึ้นยากขึ้น เกมสุ่มสถานที่จากคลัง 40 แห่งให้ทุกรอบ</span>
      </p>
      <p class="spy-sl">เวลาต่อรอบ</p>
      <fieldset class="spy-seg" aria-label="เวลาต่อรอบ">
        {[5, 8, 10, 12].map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={view.rules.minutes === n}
            disabled={you === null}
            onClick={() => send({ t: 'setup', minutes: n })}
          >
            {n} นาที
          </button>
        ))}
      </fieldset>
      <p class="spy-chosen">
        รอบนี้จะสุ่ม <b>{view.rules.locations}</b> สถานที่ · จับเวลา <b>{view.rules.minutes}</b> นาที
      </p>
      {you !== null ? (
        <button
          type="button"
          class="spy-btn primary big"
          disabled={players.length < MIN_PLAYERS}
          onClick={() => send({ t: 'start' })}
        >
          <Icon name="play" />
          {view.round ? 'เริ่มรอบใหม่' : 'เริ่มเกม'}
        </button>
      ) : (
        <p class="spy-chosen">นั่งเข้าวงก่อนถึงจะเริ่มเกมได้</p>
      )}
      {players.length < MIN_PLAYERS && (
        <p class="spy-chosen warn">
          ต้องมีอย่างน้อย {MIN_PLAYERS} คน ตอนนี้ {players.length} คน {bots ? 'เติมบอทได้' : 'ชวนเพื่อนมานั่ง'}
        </p>
      )}
    </section>
  );

  const result = view?.phase === 'over' && view.result && (
    <section class="spy-result" aria-label="ผลรอบนี้" data-outcome={view.result.outcome}>
      {(() => {
        const r = view.result!;
        const [head, tail] = outcomeText(r, seatName);
        const spyWon = r.winner === 'spy';
        const mineWon = you !== null && (you === r.spy ? spyWon : !spyWon);
        const place = locationOf(r.location);
        return (
          <>
            <div class={`spy-verdict ${you === null ? '' : mineWon ? 'won' : 'lost'}`}>
              <b>{head}</b>
              <span>{tail}</span>
              {you !== null && <strong>{mineWon ? 'คุณชนะรอบนี้!' : 'คุณแพ้รอบนี้'}</strong>}
            </div>
            <div class="spy-rp">
              <PlacePicture location={r.location} role={r.roles[you ?? -1] ?? 0} look={lookOf(you ?? -1)} />
              <div class="spy-rp-text">
                <small>สถานที่คือ</small>
                <b data-result-place>{place?.th ?? r.location}</b>
                <small>สายลับคือ</small>
                <b data-result-spy>{view.seats[r.spy]?.name ?? `ที่ ${r.spy + 1}`}</b>
              </div>
            </div>
            <ul class="spy-rtab" aria-label="คะแนน">
              {players.map((i) => {
                const roleIdx = r.roles[i];
                return (
                  <li key={i} class={i === r.spy ? 'isspy' : ''}>
                    <Head look={lookOf(i)} bot={view.seats[i]!.bot} />
                    <span class="spy-nm">{view.seats[i]!.name}</span>
                    <span class="spy-role">
                      {i === r.spy
                        ? 'สายลับ'
                        : roleIdx === null || roleIdx === undefined
                          ? '-'
                          : (place?.roles[roleIdx] ?? '-')}
                    </span>
                    <b class="spy-pt">+{r.points[i] ?? 0}</b>
                    <em>{view.seats[i]!.score} แต้ม</em>
                  </li>
                );
              })}
            </ul>
          </>
        );
      })()}
    </section>
  );

  // the card, folded or open
  const cardPanel = live && you !== null && myCard && (
    <section class={`spy-mycard${iAmSpy ? ' isspy' : ''}`} data-open={!folded}>
      <button type="button" class="spy-fold" aria-expanded={!folded} onClick={() => setFolded(!folded)}>
        <span class="spy-ft">
          <Px name="card" />
          การ์ดของคุณ
        </span>
        <span class="spy-fs">
          {cardHidden
            ? '••••••'
            : iAmSpy
              ? 'คุณคือสายลับ'
              : `${placeOfCard?.th ?? ''} · ${placeOfCard?.roles[(myCard as { role: number }).role] ?? ''}`}
        </span>
        <span class="spy-car" aria-hidden="true">
          ▾
        </span>
      </button>
      <div class="spy-fbody" hidden={folded}>
        <GameCard
          compact
          look={lookOf(you)}
          onHidden={setCardHidden}
          place={
            myCard.spy || !placeOfCard
              ? null
              : {
                  id: placeOfCard.id,
                  name: placeOfCard.th,
                  role: placeOfCard.roles[myCard.role] ?? '',
                  roleIndex: myCard.role,
                }
          }
        />
      </div>
    </section>
  );

  // the spy was caught but the place is still secret: everyone sees who, the clock and what happens next
  const caughtCard = caught !== null && (
    <section class="spy-vote" aria-label="จับสายลับได้แล้ว" data-kind="caught">
      <div class="spy-vh">
        <Px name="magnifier" />
        <b>จับได้แล้ว! {seatName(caught)} คือสายลับ</b>
        <span class="spy-vt">{clock(left)}</span>
      </div>
      <p>ทายถูก สายลับชนะ · ทายผิดหรือหมดเวลา ทุกคนชนะ</p>
    </section>
  );

  // the vote of the moment
  const vote = voting && view?.vote && (
    <section class="spy-vote" aria-label="ลงคะแนน" data-kind={view.vote.kind}>
      {view.vote.kind === 'accuse' ? (
        (() => {
          const v = view.vote!;
          const target = v.target!;
          const voters = players.filter((i) => i !== target);
          const yes = voters.filter((i) => v.ballots?.[i] === 1).length;
          const no = voters.filter((i) => v.ballots?.[i] === 0).length;
          const mine = v.mine;
          return (
            <>
              <div class="spy-vh">
                <Px name="ballot" />
                <b>
                  {seatName(v.by!)} กล่าวหา {seatName(target)}
                </b>
                <span class="spy-vt">{clock(left)}</span>
              </div>
              <p>
                เห็นด้วย <b>{yes}</b> · ไม่เห็นด้วย <b>{no}</b> จาก {voters.length} คน (ต้องเห็นด้วยเกินครึ่ง)
              </p>
              <ul class="spy-ballots">
                {voters.map((i) => (
                  <li key={i} class={v.ballots?.[i] === 1 ? 'yes' : v.ballots?.[i] === 0 ? 'no' : ''}>
                    {seatName(i)} {v.ballots?.[i] === 1 ? 'เห็นด้วย' : v.ballots?.[i] === 0 ? 'ไม่เห็นด้วย' : 'ยังไม่ตอบ'}
                  </li>
                ))}
              </ul>
              {you === target ? (
                <p class="spy-vnote">คุณถูกกล่าวหา รอเพื่อนลงคะแนน</p>
              ) : (
                you !== null &&
                mine === null && (
                  <div class="spy-vb">
                    <button type="button" class="spy-btn good" onClick={() => send({ t: 'ballot', yes: true })}>
                      เห็นด้วย
                    </button>
                    <button type="button" class="spy-btn" onClick={() => send({ t: 'ballot', yes: false })}>
                      ไม่เห็นด้วย
                    </button>
                  </div>
                )
              )}
              {you !== null && you !== target && mine !== null && <p class="spy-vnote">คุณลงคะแนนแล้ว รอคนอื่น</p>}
            </>
          );
        })()
      ) : (
        <>
          <div class="spy-vh">
            <Px name="ballot" />
            <b>หมดเวลา! ใครคือสายลับ</b>
            <span class="spy-vt">{clock(left)}</span>
          </div>
          <p>
            ลงคะแนนแล้ว <b>{view.vote.voted.filter(Boolean).length}</b> จาก {players.length} คน
            ต้องมีคนถูกเลือกมากที่สุดเพียงคนเดียวและเป็นสายลับ ฝ่ายผู้เล่นถึงจะชนะ
          </p>
          {you !== null && (
            <div class="spy-vb wrap">
              {players
                .filter((i) => i !== you)
                .map((i) => (
                  <button
                    type="button"
                    key={i}
                    class="spy-btn"
                    aria-pressed={view.vote!.mine === i}
                    onClick={() => send({ t: 'suspect', target: i })}
                  >
                    {seatName(i)}
                  </button>
                ))}
            </div>
          )}
        </>
      )}
    </section>
  );

  // the places still possible: tap to cross out; as the spy's guess, tap to choose
  const guessing = mode === 'guess';
  const notes = live && view && (
    <section class="spy-notes" aria-label="สถานที่ที่เป็นไปได้">
      <div class="spy-nh">
        <b>สถานที่ที่เป็นไปได้ ({view.set.length})</b>
        <small>{guessing ? 'แตะสถานที่ที่คิดว่าใช่' : 'แตะเพื่อขีดฆ่า (โน้ตส่วนตัว)'}</small>
      </div>
      <div class="spy-locs">
        {view.set.map((id) => (
          <div key={id} class={`spy-locw${peek === id ? ' open' : ''}`}>
            <button
              type="button"
              class={`spy-loc${crossed.has(id) && !guessing ? ' crossed' : ''}${guessing && pick === id ? ' pick' : ''}`}
              aria-pressed={guessing ? pick === id : crossed.has(id)}
              data-loc={id}
              onClick={() => {
                if (guessing) return setPick(id);
                setCrossed((c) => {
                  const n = new Set(c);
                  if (!n.delete(id)) n.add(id);
                  return n;
                });
              }}
            >
              {nameOf(id)}
            </button>
            <button
              type="button"
              class="spy-loc-pic"
              aria-label={`ดูรูป ${nameOf(id)}`}
              aria-expanded={peek === id}
              data-peek-btn={id}
              onClick={() => setPeek((c) => (c === id ? null : id))}
            >
              <Px name="picture" />
            </button>
          </div>
        ))}
      </div>
      {peek && view.set.includes(peek) && (
        <PlacePeek location={peek} look={lookOf(you ?? -1)} onClose={() => setPeek(null)} />
      )}
    </section>
  );

  const accusing = mode === 'accuse';
  // drawn twice: inside the column on wide screens, and in its own row above the chat on a phone (CSS shows one)
  const foot = () =>
    live &&
    view &&
    you !== null && (
      <footer class="spy-foot">
        {accusing ? (
          <>
            <span class="spy-hint">เลือกคนที่จะกล่าวหา (ต้องมีเสียงเห็นด้วยเกินครึ่ง)</span>
            <div class="spy-vb wrap">
              {players
                .filter((i) => i !== you)
                .map((i) => (
                  <button
                    type="button"
                    key={i}
                    class="spy-btn accuse"
                    onClick={() => {
                      send({ t: 'accuse', target: i });
                      setMode('none');
                    }}
                  >
                    {seatName(i)}
                  </button>
                ))}
              <button type="button" class="spy-btn" onClick={() => setMode('none')}>
                ยกเลิก
              </button>
            </div>
          </>
        ) : guessing ? (
          <>
            <span class="spy-hint">
              {pick ? `เดาว่าเป็น ${nameOf(pick)}? เดาแล้วเปิดเผยตัวทันที ผิดคือแพ้` : 'เลือกสถานที่ในรายการด้านบน'}
            </span>
            <button
              type="button"
              class="spy-btn guess"
              disabled={!pick}
              onClick={() => {
                if (pick) send({ t: 'guess', location: pick });
                setMode('none');
              }}
            >
              ยืนยันเดา
            </button>
            <button
              type="button"
              class="spy-btn"
              onClick={() => {
                setMode('none');
                setPick(null);
              }}
            >
              ยกเลิก
            </button>
          </>
        ) : (
          <>
            <span class="spy-hint">{iAmSpy ? 'ฟังคำตอบให้ดี แล้วเดาสถานที่ก่อนถูกจับได้' : 'ลงคะแนนเมื่อมั่นใจว่าใครคือสายลับ'}</span>
            {playing && caught === null && (
              <button type="button" class="spy-btn accuse" onClick={() => setMode('accuse')}>
                <Px name="ballot" />
                กล่าวหา
              </button>
            )}
            {iAmSpy && (
              <button type="button" class="spy-btn guess" onClick={() => setMode('guess')}>
                <Px name="magnifier" />
                เปิดเผยตัวและเดาสถานที่
              </button>
            )}
          </>
        )}
      </footer>
    );

  return (
    <section
      class={`tview spy-view has-chat${iAmSpy ? ' isspy' : ''}`}
      data-chat={chatOpen ? 'open' : 'closed'}
      aria-label="วงหาสายลับ"
      data-spectate={props.spectate ? '1' : undefined}
    >
      <TableHeader
        title="วงหาสายลับ"
        summary={props.summary}
        sub={sub}
        pending={!!view?.next}
        offline={!conn.online.value && !!view}
        backLabel={you !== null && !live ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        onBack={close}
        openRules={props.openRules}
      >
        {voice && (
          <button
            type="button"
            class={`spy-mic${voice.mic.value && you !== null && voice.stateOf(conn.you.value) === 'talk' ? ' hearing' : ''}`}
            aria-pressed={voice.mic.value}
            aria-label={voice.mic.value ? 'ไมค์เปิด' : 'ไมค์ปิด'}
            title={voice.mic.value ? 'ปิดไมค์' : 'เปิดไมค์'}
            onClick={voice.toggleMic}
          >
            <Icon name={voice.mic.value ? 'mic' : 'micOff'} />
            <span class="spy-ml">{voice.mic.value ? 'ไมค์เปิด' : 'ไมค์ปิด'}</span>
          </button>
        )}
        {live && (
          <span class="spy-timer" role="timer" aria-label="เวลาที่เหลือ" data-paused={voting ? '1' : undefined}>
            <Px name="clock" />
            {clock(roundClock)}
          </span>
        )}
      </TableHeader>
      <div class="spy-main">
        <div class="spy-col">
          {view && chips}
          {seatTools}
          {result}
          {setup}
          {live && you === null && <p class="spy-note">กำลังเล่นอยู่ คุณดูอยู่เฉยๆ รอรอบหน้าค่อยนั่งเล่น</p>}
          {live && you !== null && (
            <>
              {cardPanel}
              {vote}
              {caughtCard}
              {notes}
              <div class="spy-foot-in">{foot()}</div>
            </>
          )}
          {live && you === null && vote}
          {live && you === null && caughtCard}
          {!view && <p class="spy-note">กำลังต่อโต๊ะ…</p>}
        </div>
      </div>
      {live && you !== null && <div class="spy-foot-dock">{foot()}</div>}
      <TableChatPanel
        lines={conn.chat.value}
        me={conn.you.value}
        open={chatOpen}
        onToggle={() => setChatOpen(!chatOpen)}
        onSend={(text) => send({ t: 'chat', text })}
      />
    </section>
  );
}

import { DG_CATEGORY_LIST, DG_LEVEL_NAMES, DG_LEVELS } from '@tangwong/games';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { secondsLeft } from '../games/kit/hooks';
import { WatcherFaces } from '../games/kit/Watchers';
import { useCountdown } from '../lib/countdown';
import { DG_PICK_DEFAULT, loadPick, pickSummary, savePick, togglePick } from '../lib/dg-pick';
import { BRUSH_SIZES, PALETTE, type Pen, penAfterClear, pickColor } from '../lib/draw-pen';
import type { HouseSession } from '../lib/house';
import { me } from '../lib/store';
import { useSketch } from './Board';
import { ConfirmButton, Icon, useDialog } from './common';
import { HowToButton } from './HowToButton';
import './draw-guess.css';

/**
 * Draw & guess as a screen of its own: opening the game from the games list lands here, already in the circle. The picture is
 * as big as the screen leaves room for (16:9, edge to edge on a phone), the drawer's tools sit under it, and the guess box is
 * pinned to the bottom of the visible area, so with the keyboard up the picture is still in view above it.
 */
export function DrawGuessModal({ house, onClose }: { house: HouseSession; onClose: () => void }) {
  const self = me.value!;
  const game = house.dg.value;
  const dialog = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const [pen, setPen] = useState<Pen>({ color: 0, width: BRUSH_SIZES[1], erase: false });
  const [guess, setGuess] = useState('');
  const [laps, setLaps] = useState(1);
  const [pick, setPick] = useState(DG_PICK_DEFAULT);
  const [picking, setPicking] = useState(false);
  useDialog(dialog, true, () => (picking ? setPicking(false) : onClose()));
  useEffect(() => setPick(loadPick()), []);
  const choose = (next: typeof pick) => {
    setPick(next);
    savePick(next);
  };
  const drawing = game?.phase === 'draw';
  const amDrawer = drawing && game?.drawer?.uid === self.uid;
  const inGame = !!game?.players.some((p) => p.uid === self.uid && p.here);
  const guessedIt = !!game?.players.find((p) => p.uid === self.uid)?.guessed;
  const staff = house.can('tables');
  const deadline = drawing || game?.phase === 'reveal' ? game?.endsAt : null;
  const left = secondsLeft(deadline, useCountdown(deadline)) ?? 0;
  const log = house.dgLog.value;
  const online = house.status.value === 'open';
  const joined = useRef(false);

  // the house learns this tab has the game open (again after a reconnect), so others see who is watching
  useEffect(() => {
    if (!online) return;
    house.send({ t: 'dg.look', on: true });
    return () => house.send({ t: 'dg.look', on: false });
  }, [house, online]);
  // opening the game puts you in the circle (once: leaving it afterwards stays left until you join again)
  useEffect(() => {
    if (!online || !game || joined.current) return;
    joined.current = true;
    if (!inGame) house.send({ t: 'dg.join' });
  }, [house, online, game, inGame]);

  useSketch(cvRef, {
    strokes: () => house.dgStrokes,
    listen: (fn) => {
      house.onDgStroke = fn;
      return () => {
        house.onDgStroke = undefined;
      };
    },
    send: (s) => {
      house.send({ t: 'dg.stroke', stroke: s });
      house.dgStrokes.push(s);
    },
    enabled: !!amDrawer,
    pen,
  });
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log.length]);

  const canGuess = drawing && !amDrawer && !guessedIt && inGame;
  const submit = (e: Event) => {
    e.preventDefault();
    const t = guess.trim();
    if (!t || !canGuess) return;
    house.send({ t: 'dg.guess', text: t });
    setGuess('');
  };

  let headline: ComponentChildren = 'รอเพื่อนเข้าวง แล้วเริ่มเกมได้เมื่อมีอย่างน้อย 2 คน';
  if (game?.phase === 'draw' && amDrawer)
    headline = (
      <span>
        คำของคุณ: <b class="dgword">{game.word}</b>
      </span>
    );
  else if (game?.phase === 'draw')
    headline = (
      <span>
        {game.drawer?.name} กำลังวาด ·{' '}
        {game.word ? (
          <b class="dgword">{game.word}</b>
        ) : (
          <b class="dghint">
            <span class="sr-only">คำมี {game.len} ตัว </span>
            <span aria-hidden="true">
              {game.hint}
              {' _'.repeat(Math.max(0, game.len - (game.hint ? 1 : 0)))}
            </span>
          </b>
        )}
      </span>
    );
  else if (game?.phase === 'reveal')
    headline = (
      <span>
        เฉลย: <b class="dgword">{game.last?.word}</b> · ทายถูก {game.last?.guessed ?? 0} คน
      </span>
    );
  else if (game?.phase === 'over') headline = 'จบเกมแล้ว ดูคะแนนได้เลย เริ่มใหม่ได้ทันที';

  const ranked = [...(game?.players ?? [])].sort((a, b) => b.score - a.score);
  const running = drawing || game?.phase === 'reveal';
  const canStart = inGame && !running;

  return (
    <div class="modal-wrap full dgm">
      <div ref={dialog} tabIndex={-1} class="modal dgm-box" role="dialog" aria-modal="true" aria-label="วาดทายคำ">
        <header class="dgm-bar">
          <h2>วาดทายคำ</h2>
          <WatcherFaces watchers={house.dgWatchers.value} />
          <span class="p-gap" />
          {running && (
            <span class="dgtime" role="timer" aria-label={`เหลือ ${left} วินาที`}>
              {left}
            </span>
          )}
          <HowToButton game="drawguess" class="icon-btn">
            <Icon name="help" />
          </HowToButton>
          <button type="button" class="icon-btn p-close" aria-label="ปิด" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div class="dg dgm-body">
          <div class="dgm-main">
            <div class="dg-top" aria-live="polite">
              {headline}
            </div>
            <div class="dgm-stage">
              <div class={`wbwrap dgm-pic${amDrawer ? '' : ' readonly'}`}>
                <canvas
                  ref={cvRef}
                  width={1280}
                  height={720}
                  aria-label={amDrawer ? 'กระดานวาด วาดคำของคุณให้เพื่อนทาย' : 'ภาพที่เพื่อนกำลังวาด'}
                />
                {canStart && (
                  <div class="dgm-start">
                    <fieldset class="dgm-laps" aria-label="จำนวนรอบ">
                      {[1, 2, 3].map((n) => (
                        <button
                          type="button"
                          key={n}
                          class="dgm-btn"
                          aria-pressed={laps === n}
                          onClick={() => setLaps(n)}
                        >
                          วาดคนละ {n} ครั้ง
                        </button>
                      ))}
                    </fieldset>
                    <button type="button" class="dgm-btn" onClick={() => setPicking(true)}>
                      หมวดคำ: {pickSummary(pick)}
                    </button>
                    <button
                      type="button"
                      class="dgm-btn primary"
                      onClick={() =>
                        house.send({
                          t: 'dg.start',
                          laps,
                          cats: pick.cats,
                          level: pick.level,
                          lightning: pick.lightning,
                        })
                      }
                    >
                      เริ่มเกม
                    </button>
                  </div>
                )}
                {!inGame && (
                  <div class="dgm-start">
                    <button type="button" class="dgm-btn primary" onClick={() => house.send({ t: 'dg.join' })}>
                      เข้าวง
                    </button>
                  </div>
                )}
              </div>
            </div>
            {amDrawer && (
              <div class="dgm-tools">
                <fieldset class="dgm-palette" aria-label="สี">
                  {PALETTE.map((c, i) => (
                    <button
                      type="button"
                      key={c}
                      class="dgm-sw"
                      style={{ '--c': c }}
                      aria-pressed={!pen.erase && pen.color === i}
                      aria-label={`สีที่ ${i + 1}`}
                      onClick={() => setPen(pickColor(pen, i))}
                    />
                  ))}
                </fieldset>
                <div class="dgm-row">
                  <fieldset class="dgm-sizes" aria-label="ขนาดปากกา">
                    {BRUSH_SIZES.map((w, i) => (
                      <button
                        type="button"
                        key={w}
                        class="dgm-btn sq"
                        aria-pressed={!pen.erase && pen.width === w}
                        aria-label={`เส้นขนาด ${i + 1}`}
                        onClick={() => setPen({ ...pen, width: w, erase: false })}
                      >
                        <span class="dgm-dot" style={{ '--d': `${4 + i * 3}px` }} />
                      </button>
                    ))}
                  </fieldset>
                  <button
                    type="button"
                    class="dgm-btn"
                    aria-pressed={!pen.erase}
                    onClick={() => setPen({ ...pen, erase: false })}
                  >
                    <Icon name="pencil" />
                    ปากกา
                  </button>
                  <button
                    type="button"
                    class="dgm-btn"
                    aria-pressed={pen.erase}
                    onClick={() => setPen({ ...pen, erase: true })}
                  >
                    <Icon name="eraser" />
                    ยางลบ
                  </button>
                  <button
                    type="button"
                    class="dgm-btn"
                    onClick={() => {
                      setPen(penAfterClear(pen));
                      house.send({ t: 'dg.clear' });
                    }}
                  >
                    <Icon name="trash" />
                    ลบทั้งหมด
                  </button>
                  <button type="button" class="dgm-btn" onClick={() => house.send({ t: 'dg.skip' })}>
                    เปลี่ยนคำ
                  </button>
                </div>
              </div>
            )}
          </div>
          <div class="dgm-side">
            <div class="dgscore">
              <b>
                {game && game.rounds > 0 && game.phase !== 'idle'
                  ? `ตาที่ ${game.round}/${game.rounds}${game.lightning ? ' · รอบสายฟ้า' : ''}`
                  : 'คนในวง'}
              </b>
              {ranked.length === 0 && <span class="muted">ยังไม่มีใครเข้าวง</span>}
              {ranked.map((p) => (
                <span key={p.uid} class={p.here ? '' : 'muted'}>
                  {p.guessed ? '✓ ' : ''}
                  {p.uid === self.uid ? 'คุณ' : p.name}
                  {game?.drawer?.uid === p.uid && drawing && (
                    <>
                      {' '}
                      <Icon name="pencil" />
                    </>
                  )}{' '}
                  · {p.score} แต้ม
                </span>
              ))}
            </div>
            <ol id="dgLog" ref={logRef} aria-live="polite">
              {log.map((l) => (
                <li key={l.id} class={l.ok ? 'ok' : l.close ? 'close' : ''}>
                  <b>{l.uid === self.uid ? 'คุณ' : l.name}</b>
                  {l.ok ? 'ทายถูก!' : l.close ? `${l.text} · ใกล้แล้ว` : l.text}
                </li>
              ))}
            </ol>
            <form id="dgForm" onSubmit={submit}>
              <input
                value={guess}
                maxLength={40}
                enterKeyHint="send"
                placeholder={amDrawer ? 'คุณเป็นคนวาด' : guessedIt ? 'ทายถูกแล้ว รอเพื่อน' : 'พิมพ์คำที่ทาย…'}
                aria-label="คำที่ทาย"
                autoComplete="off"
                disabled={!canGuess}
                onInput={(e) => setGuess((e.target as HTMLInputElement).value)}
              />
              <button class="dgm-btn primary" type="submit" disabled={!canGuess}>
                ทาย
              </button>
            </form>
            <div class="dgctl dgm-ctl">
              {inGame && (
                <button type="button" class="dgm-btn" onClick={() => house.send({ t: 'dg.leave' })}>
                  ออกจากวง
                </button>
              )}
              {running && (game?.host === self.uid || staff) && (
                <ConfirmButton
                  class="dgm-btn"
                  label="จบเกม"
                  confirm="จบเลย?"
                  onConfirm={() => house.send({ t: 'dg.stop' })}
                />
              )}
            </div>
            <p class="muted wbnote dgm-note">
              ยิ่งทายถูกเร็ว ยิ่งได้แต้มมาก ครึ่งเวลาจะใบ้อักษรแรก คนวาดได้ 5 แต้มต่อคนที่ทายถูก แต้มนี้ไม่ใช่ชิป
            </p>
          </div>
        </div>
        {picking && (
          <div class="dgm-sheet" role="dialog" aria-label="เลือกหมวดคำ">
            <header class="dgm-bar">
              <h2>เลือกหมวดคำ</h2>
              <span class="p-gap" />
              <button type="button" class="dgm-btn primary" onClick={() => setPicking(false)}>
                เสร็จ
              </button>
            </header>
            <div class="dgm-sheet-body">
              <label class="dgm-cat dgm-lightning">
                <span>
                  รอบสายฟ้า
                  <small>วาด 40 วินาที พอมีคนทายถูก เหลือเวลาไม่เกิน 20 วินาที</small>
                </span>
                <input
                  type="checkbox"
                  class="tg"
                  role="switch"
                  aria-checked={pick.lightning}
                  checked={pick.lightning}
                  onChange={(e) => choose({ ...pick, lightning: (e.target as HTMLInputElement).checked })}
                />
              </label>
              <fieldset class="dgm-levels" aria-label="ความยาก">
                {DG_LEVELS.map((l) => (
                  <button
                    type="button"
                    key={l}
                    class="dgm-btn"
                    aria-pressed={pick.level === l}
                    onClick={() => choose({ ...pick, level: l })}
                  >
                    {DG_LEVEL_NAMES[l]}
                  </button>
                ))}
              </fieldset>
              <div class="dgm-cat-tools">
                <span class="muted">
                  {pick.cats.length === 0 ? 'ยังไม่ได้เลือก ใช้ทุกหมวด' : `เลือกแล้ว ${pick.cats.length} หมวด`}
                </span>
                <button
                  type="button"
                  class="dgm-btn"
                  onClick={() => choose({ ...pick, cats: DG_CATEGORY_LIST.map((c) => c.id) })}
                >
                  เลือกทั้งหมด
                </button>
                <button type="button" class="dgm-btn" onClick={() => choose({ ...pick, cats: [] })}>
                  ล้างที่เลือก
                </button>
              </div>
              <ul class="dgm-cats">
                {DG_CATEGORY_LIST.map((c) => (
                  <li key={c.id}>
                    <label class="dgm-cat">
                      <span>{c.th}</span>
                      <input
                        type="checkbox"
                        class="tg"
                        role="switch"
                        aria-checked={pick.cats.includes(c.id)}
                        checked={pick.cats.includes(c.id)}
                        onChange={() => choose(togglePick(pick, c.id))}
                      />
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

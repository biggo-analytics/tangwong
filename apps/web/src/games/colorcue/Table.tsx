import {
  COLORCUE_MIN_PLAYERS,
  COLS,
  type ColorCell,
  type ColorCueMessage,
  type ColorCueRules,
  type ColorCueView,
  type CoreMessage,
  cellColor,
  cellName,
  clueProblem,
  ROWS,
  tidyClue,
} from '@tangwong/games';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ensureSeatPerson } from '../board/Seat';
import {
  type GameTableProps,
  Icon,
  Portrait,
  seatPortrait,
  secondsLeft,
  sfx,
  storeGet,
  storeSet,
  TableHeader,
  useCountdown,
  useRulesNotice,
  useTableConnection,
} from '../kit';
import { ColorBoard, centred } from './ColorBoard';
import type { Scene } from './paint';
import { colorCueLines } from './rules';
import { SetupRows } from './Setup';
import '../../styles/colorcue.css';

type Out = CoreMessage | ColorCueMessage;
/** Below this width the screen stacks: a map of the whole board over a part of it that drags. */
const WIDE = 820;
const PREFS = 'tw-colorcue';
const same = (a: ColorCell | null | undefined, b: ColorCell) => !!a && a.c === b.c && a.r === b.r;
const initial = (name: string) => name.replace(/^[เแโใไ\s]+/, '').charAt(0) || name.charAt(0);
/** What I have chosen or typed in one step of a turn. */
interface Draft {
  key: string;
  cell?: ColorCell;
  note?: string;
  opt?: number;
  text?: string;
  error?: string;
}
const Swatch = ({ cell }: { cell: ColorCell }) => <i class="cue-sw" style={{ background: cellColor(cell) }} />;

export function ColorCueTable(props: GameTableProps) {
  const conn = useTableConnection<ColorCueView, Out>(props);
  const view = conn.view.value;
  const now = useCountdown(view?.deadline);
  useRulesNotice(view?.rules, view?.next, colorCueLines);
  const send = conn.send.bind(conn);

  const root = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => setWide(el.clientWidth >= WIDE);
    measure();
    // WebKit reports a resize that changes the observed box in the same frame, so measure in the next one
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  // ---------- who is who ----------
  const you = view?.you ?? null;
  const phase = view?.phase ?? 'waiting';
  const live = phase !== 'waiting' && phase !== 'over';
  const guessing = phase === 'guess1' || phase === 'guess2';
  const step: 1 | 2 = phase === 'guess2' || phase === 'reveal' ? 2 : 1;
  const hinting = live && you !== null && view!.hinter === you;
  const say = view?.rules.way === 'say';
  const seated = view?.seats.flatMap((s, i) => (s ? [i] : [])) ?? [];
  const players = live || phase === 'over' ? view!.players : seated;
  const name = (seat: number) => (seat === you ? 'คุณ' : (view?.seats[seat]?.name ?? `ที่ ${seat + 1}`));
  const hinter = view ? name(view.hinter) : '';
  const pinned = (seat: number) => !!view?.pins.some((p) => p.seat === seat && p.n === step);
  const canPin = guessing && you !== null && !hinting && view!.players.includes(you) && !pinned(you);
  for (const seat of seated) ensureSeatPerson(props.house, view!.seats[seat]!, seat === you);
  const face = (seat: number) => {
    const s = view?.seats[seat];
    return s ? <Portrait pid={seatPortrait(s)} /> : null;
  };

  // ---------- choices on this device ----------
  const [prefs, setPrefs] = useState(() => storeGet(PREFS, { hide: false, labels: true }));
  const [help, setHelp] = useState(false);
  const flip = (key: 'hide' | 'labels') => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    storeSet(PREFS, next);
  };

  // ---------- my choices this step ----------
  // kept with the step they were made in: an effect that cleared them would come after a quick first tap and undo it
  const stepKey = `${view?.round}:${view?.turn}:${phase}`;
  const [draft, setDraft] = useState<Draft>({ key: '' });
  const mineNow = draft.key === stepKey ? draft : { key: stepKey };
  const edit = (patch: Partial<Draft>) =>
    setDraft((d) => ({ ...(d.key === stepKey ? d : { key: stepKey }), ...patch }));
  const { opt = 0, text = '', error = '' } = mineNow;
  const [toSetup, setToSetup] = useState(false);
  const [goalOk, setGoalOk] = useState(true);
  const [span, setSpan] = useState({ w: 8, h: 5 });
  const [corner, setCorner] = useState({ x: 0, y: 0 });
  useEffect(() => {
    if (phase !== 'over') setToSetup(false);
  }, [phase]);
  // where the scrolling view starts
  useEffect(() => {
    const mine = view?.pins.find((p) => p.seat === you);
    const at = view?.secret ?? view?.aim ?? mine;
    if (at) setCorner(centred(at, span.w, span.h));
  }, [stepKey, !!view, span.w, span.h]);

  const holder = (cell: ColorCell) => view?.pins.find((p) => same(cell, p));
  const takenBy = (cell: ColorCell): string => {
    const pin = holder(cell);
    if (!pin) return '';
    if (pin.seat === you) return 'คุณวางช่องนี้แล้ว';
    return prefs.hide ? 'มีคนวางช่องนี้แล้ว' : `${name(pin.seat)}วางช่องนี้แล้ว`;
  };
  // what I tapped, or the mark the table kept from before this screen was opened; gone once somebody else pins there
  const marked = mineNow.cell ?? view?.aim ?? null;
  const lost = !!marked && canPin && !!holder(marked);
  const sel = lost ? null : marked;
  const note = mineNow.note || (lost ? takenBy(marked!) : '');

  const pick = (cell: ColorCell) => {
    if (!canPin) return;
    const why = takenBy(cell);
    if (why) return edit({ note: why });
    edit({ cell, note: '' });
    send({ t: 'aim', ...cell });
    if (
      !wide &&
      (cell.c < corner.x || cell.c + 1 > corner.x + span.w || cell.r < corner.y || cell.r + 1 > corner.y + span.h)
    )
      setCorner(centred(cell, span.w, span.h));
  };
  // one cell at a time, stepping over pinned ones
  const move = (dc: number, dr: number) => {
    if (!canPin) return;
    const inside = (c: ColorCell) => c.c >= 0 && c.r >= 0 && c.c < COLS && c.r < ROWS;
    let next: ColorCell = sel
      ? { c: sel.c + dc, r: sel.r + dr }
      : { c: Math.min(COLS - 1, Math.floor(corner.x + 4)), r: Math.min(ROWS - 1, Math.floor(corner.y + 2)) };
    const [sc, sr] = sel ? [dc, dr] : [1, 0];
    while (inside(next) && holder(next)) next = { c: next.c + sc, r: next.r + sr };
    if (inside(next)) pick(next);
  };
  const pin = () => {
    if (canPin && sel && !holder(sel)) send({ t: 'pin', ...sel });
  };

  // ---------- sounds ----------
  const heard = useRef('');
  useEffect(() => {
    if (!view) return;
    const before = heard.current;
    heard.current = phase;
    if (!before || before === phase) return;
    if (phase === 'reveal') sfx.flip();
    if (phase === 'over' && you !== null) (view.winners.includes(you) ? sfx.win : sfx.lose)();
  }, [phase, !!view]);

  const close = () => {
    if (you !== null && !live) send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };

  // ---------- pieces ----------
  const setup = phase === 'waiting' || (phase === 'over' && toSetup);
  const timed = live && phase !== 'reveal' && (guessing || !say);
  const left = timed ? secondsLeft(view?.deadline, now) : null;
  const host = view?.host ?? null;
  const freeSeat = view?.seats.findIndex((s) => !s) ?? -1;
  const short = COLORCUE_MIN_PLAYERS - seated.length;

  const scene: Scene = {
    options: phase === 'pick' ? (view?.options ?? null) : null,
    option: opt,
    secret: view?.secret ?? null,
    reveal: phase === 'reveal',
    pins: (view?.pins ?? []).filter((p) => !(prefs.hide && guessing && !hinting && p.seat !== you)),
    you,
    initial: (seat) => initial(view?.seats[seat]?.name ?? ''),
    sel: canPin ? sel : null,
    hover: null,
    labels: prefs.labels,
    frame: phase === 'pick' ? null : { x: corner.x, y: corner.y, w: span.w, h: span.h },
  };
  const boardProps = { scene, canPick: canPin, onPick: pick, onMove: move, onEnter: pin };
  const board = wide ? (
    <ColorBoard key="full" kind="full" {...boardProps} />
  ) : (
    <>
      {phase !== 'reveal' && <ColorBoard key="mini" kind="mini" scene={scene} span={span} onPan={setCorner} />}
      {phase !== 'pick' && (
        <ColorBoard
          key="zoom"
          kind="zoom"
          view={corner}
          span={span}
          onPan={setCorner}
          onSpan={(s) => (s.w !== span.w || s.h !== span.h) && setSpan(s)}
          {...boardProps}
        />
      )}
    </>
  );

  const spoken = (label: string) => (
    <span class="cue-word none">
      <Icon name="mic" />
      {label}
    </span>
  );
  const first = say ? spoken('พูดแล้ว') : <span class="cue-word">{view?.clue}</span>;
  const second = view?.extraClue ? (
    <span class="cue-word">{view.extraClue}</span>
  ) : phase === 'hint2' ? (
    spoken(say ? 'กำลังพูด' : 'กำลังคิด')
  ) : view?.extra === 'none' ? (
    <span class="cue-word none">ไม่ใบ้เพิ่ม</span>
  ) : say && view?.extra === 'given' ? (
    spoken('พูดแล้ว')
  ) : (
    <span class="cue-word none">รอบถัดไป</span>
  );
  const clue =
    phase === 'pick' ? (
      <div class="cue-clue">
        <div>
          <small>{hinting ? 'ตาคุณใบ้' : `ตาของ${hinter}`}</small>
          <span class="cue-word">
            {hinting ? `เลือกสีลับแล้ว${say ? 'พูด' : ''}ใบ้ 1 คำ` : say ? `รอ${hinter}พูดคำใบ้` : `รอ${hinter}ใบ้`}
          </span>
        </div>
      </div>
    ) : (
      <div class="cue-clue">
        {view?.secret && (
          <>
            <Swatch cell={view.secret} />
            <div>
              <small>{phase === 'reveal' ? 'เฉลย' : 'สีลับ'}</small>
              <span class="cue-word">{cellName(view.secret)}</span>
            </div>
          </>
        )}
        <div>
          <small>คำใบ้แรก</small>
          {first}
        </div>
        <div>
          <small>ใบ้เพิ่ม</small>
          {second}
        </div>
        {wide && (
          <div class="cue-by">
            {hinter}ใบ้
            <br />
            {phase === 'reveal' ? 'จบตา' : `หมุดที่ ${step}`}
          </div>
        )}
      </div>
    );

  const submit = (extra: boolean) => {
    const problem = clueProblem(text, extra);
    edit({ error: problem ?? '' });
    if (problem) return;
    if (extra) send({ t: 'more', text: tidyClue(text) });
    else send({ t: 'clue', opt, text: tidyClue(text) });
  };
  const options = phase === 'pick' && view?.options && (
    <div class="cue-opts" role="radiogroup" aria-label="สีลับ 4 ตัวเลือก">
      {view.options.map((o, i) => (
        // biome-ignore lint/a11y/useSemanticElements: a colour to press, not a form's radio button
        <button
          type="button"
          role="radio"
          key={`${o.c}:${o.r}`}
          aria-checked={opt === i}
          onClick={() => edit({ opt: i })}
        >
          <Swatch cell={o} />
          {cellName(o)}
        </button>
      ))}
    </div>
  );
  const extraStep = phase === 'hint2';
  const form =
    hinting && (phase === 'pick' || extraStep) ? (
      say ? (
        <div class="cue-fld">
          <b>{extraStep ? 'พูดใบ้เพิ่มไม่เกิน 2 คำ' : 'พูดคำใบ้ 1 คำ'}</b>
          <small>ห้ามพูดชื่อสีหรือพิกัด ระบบไม่ได้เช็คให้</small>
          {props.voice && (
            <button
              type="button"
              class="cue-row cue-box"
              role="switch"
              aria-checked={props.voice.mic.value}
              onClick={props.voice.toggleMic}
            >
              <Icon name={props.voice.mic.value ? 'mic' : 'micOff'} />
              <span>
                ไมค์ของคุณ
                <small>{props.voice.mic.value ? 'เปิดอยู่ คนในวงได้ยิน' : 'ปิดอยู่ คนอื่นไม่ได้ยิน'}</small>
              </span>
              <i class="cue-switch" />
            </button>
          )}
          <div class="cue-two">
            <button
              type="button"
              class="btn primary"
              onClick={() => send(extraStep ? { t: 'more' } : { t: 'clue', opt })}
            >
              ใบ้แล้ว
            </button>
            {extraStep && (
              <button type="button" class="btn" onClick={() => send({ t: 'more', skip: true })}>
                ไม่ใบ้เพิ่ม
              </button>
            )}
          </div>
          <small>กดแล้วเริ่มจับเวลาคนทาย</small>
        </div>
      ) : (
        <form
          class="cue-fld"
          onSubmit={(e) => {
            e.preventDefault();
            submit(extraStep);
          }}
        >
          <label for="cue-clue">{extraStep ? 'คำใบ้เพิ่ม' : 'คำใบ้ 1 คำ'}</label>
          <input
            id="cue-clue"
            autoComplete="off"
            maxLength={extraStep ? 30 : 20}
            value={text}
            placeholder={extraStep ? 'เช่น ตอนเช้า ริมหาด' : 'เช่น ชื่อของกิน สถานที่'}
            onInput={(e) => edit({ text: e.currentTarget.value, error: '' })}
          />
          <small class={error ? 'err' : ''} role={error ? 'alert' : undefined}>
            {error || (extraStep ? 'คั่นคำด้วยเว้นวรรค ห้ามใช้ชื่อสีหรือพิกัด' : 'เว้นวรรคไม่ได้ ห้ามใช้ชื่อสีหรือพิกัด')}
          </small>
          <div class="cue-two">
            <button type="submit" class="btn primary">
              ส่งคำใบ้
            </button>
            {extraStep && (
              <button type="button" class="btn" onClick={() => send({ t: 'more', skip: true })}>
                ไม่ใบ้เพิ่ม
              </button>
            )}
          </div>
        </form>
      )
    ) : null;

  // under the board: my marked cell and the buttons, or what is being waited for
  const waiting = !live
    ? ''
    : phase === 'reveal'
      ? 'ตรงช่องได้ 3 แต้ม กรอบในได้ 2 แต้ม กรอบนอกได้ 1 แต้ม'
      : phase === 'hint2'
        ? hinting
          ? 'หมุดบนตารางคือรอบแรกของทุกคน'
          : say
            ? `${hinter}กำลังพูดใบ้เพิ่ม`
            : `${hinter}กำลังคิดคำใบ้เพิ่ม`
        : guessing
          ? hinting
            ? 'ทุกคนกำลังวางหมุด'
            : you !== null && pinned(you)
              ? 'วางหมุดแล้ว รอคนอื่น'
              : ''
          : hinting
            ? 'กรอบบนตารางคือสีที่เลือกได้ 4 ช่อง'
            : say
              ? `${hinter}กำลังพูดคำใบ้ในห้องเสียง วางหมุดได้เมื่อ${hinter}กดใบ้แล้ว`
              : '';
  const act = canPin ? (
    <div class="cue-act">
      <div class="cue-read" aria-live="polite">
        {sel ? <Swatch cell={sel} /> : <i class="cue-sw none" />}
        <div>
          <b>{sel ? cellName(sel) : 'ยังไม่ได้เลือก'}</b>
          <small class={note ? 'err' : ''}>
            {note || (sel ? 'วางแล้วย้ายไม่ได้' : wide ? 'คลิกช่องบนตาราง' : 'แตะช่องบนตาราง')}
          </small>
        </div>
      </div>
      <div class="cue-nudge">
        {(
          [
            ['left', 'ซ้าย', -1, 0],
            ['up', 'ขึ้น', 0, -1],
            ['down', 'ลง', 0, 1],
            ['right', 'ขวา', 1, 0],
          ] as const
        ).map(([icon, label, dc, dr]) => (
          <button type="button" key={icon} aria-label={`ขยับ${label} 1 ช่อง`} onClick={() => move(dc, dr)}>
            <Icon name={icon} />
          </button>
        ))}
      </div>
      <button type="button" class="btn primary cue-put" disabled={!sel} onClick={pin}>
        วางหมุด
      </button>
    </div>
  ) : (
    <div class="cue-act">
      {waiting && (
        <span class="cue-say" role="status">
          {waiting}
        </span>
      )}
    </div>
  );

  const scores = view && (
    <div class="cue-list">
      {(phase === 'reveal' ? [...players].sort((a, b) => view.scores[b]! - view.scores[a]!) : players).map((seat) => {
        const gain = phase === 'reveal' ? view.gain?.[seat] : null;
        const isHinter = seat === view.hinter;
        const doing = gain
          ? isHinter
            ? `ใบ้ หมุดใกล้ ${gain.near} ตัว`
            : `หมุดแรก ${gain.pins[0]} หมุดสอง ${gain.pins[1]}`
          : isHinter
            ? phase === 'pick' || phase === 'hint2'
              ? say
                ? 'กำลังพูดใบ้'
                : 'กำลังคิดคำใบ้'
              : 'คนใบ้'
            : phase === 'pick'
              ? 'รอคำใบ้'
              : pinned(seat)
                ? `วางหมุดที่ ${step} แล้ว`
                : phase === 'hint2'
                  ? 'วางหมุดที่ 1 แล้ว'
                  : 'กำลังเลือก';
        return (
          <div class={`cue-pr${seat === you ? ' mine' : ''}`} key={seat}>
            {face(seat)}
            <span class="n">
              {name(seat)}
              <small>{doing}</small>
            </span>
            <span class="s">
              {view.scores[seat]}
              <small class={gain?.sum ? 'add' : ''}>{gain ? `+${gain.sum}` : 'แต้ม'}</small>
            </span>
          </div>
        );
      })}
    </div>
  );
  const onward = phase === 'reveal' && view && (
    <div class="cue-onward">
      <p class="cue-say">
        {view.ending
          ? 'เกมจบตานี้'
          : view.toEven !== null
            ? `มีคนถึง ${view.rules.goal} แต้มแล้ว เล่นอีก ${view.toEven} ตาให้ทุกคนได้ใบ้เท่ากัน`
            : `ถึง ${view.rules.goal} แต้มแล้วเล่นจนทุกคนได้ใบ้เท่ากัน`}
      </p>
      {you !== null && view.players.includes(you) && (
        <button type="button" class="btn primary" onClick={() => send({ t: 'next' })}>
          {view.ending ? 'ดูผล' : 'ตาถัดไป'}
        </button>
      )}
    </div>
  );

  let body = null;
  if (view && setup) {
    const intro = (
      <div class="cue-intro">
        <h3>ใบ้สีเป็นคำ ให้เพื่อนทาย</h3>
        <p>คนใบ้เห็นสีลับ 1 ช่อง แล้วใบ้เป็นคำ คนอื่นวางหมุดคนละ 2 ตัวให้ใกล้ที่สุด ผลัดกันใบ้ทีละตา</p>
      </div>
    );
    const mine = you !== null && you === host;
    body = (
      <div class="cue-body cue-lobby">
        <div class="cue-main">
          <div class="cue-hero">
            {wide && <ColorBoard kind="mini" scene={{ ...scene, frame: null, pins: [], secret: null }} />}
            {intro}
          </div>
          {phase === 'waiting' ? (
            <SetupRows
              key={`${view.rules.way}:${view.rules.goal}`}
              rules={view.rules}
              disabled={!mine}
              set={(patch: Partial<ColorCueRules>) => send({ t: 'setup', ...patch })}
              onValid={setGoalOk}
            />
          ) : (
            <p class="cue-say">เปลี่ยนวิธีใบ้และแต้มเป้าได้ที่ปุ่มกติกาวง</p>
          )}
        </div>
        <div class="cue-side">
          <h4>คนในวง {seated.length} จาก 8 คน</h4>
          <div class="cue-list cue-who">
            {seated.map((seat) => (
              <div class={`cue-pr${seat === you ? ' mine' : ''}`} key={seat}>
                {face(seat)}
                <span class="n">
                  {name(seat)}
                  <small>
                    {say && props.voice && props.voice.stateOf(view.seats[seat]!.id) === 'muted'
                      ? 'ไมค์ปิด'
                      : seat === host
                        ? 'เจ้าของวง'
                        : 'พร้อมแล้ว'}
                  </small>
                </span>
              </div>
            ))}
          </div>
          {say && <p class="cue-say">โหมดพูดใช้ไมค์ของวง คนในวงได้ยินกันแม้อยู่คนละห้อง</p>}
          {!props.spectate &&
            (you === null ? (
              <button
                type="button"
                class="btn primary cue-go"
                disabled={freeSeat < 0}
                onClick={() => send({ t: 'sit', seat: freeSeat })}
              >
                นั่งเล่น
              </button>
            ) : (
              <button
                type="button"
                class="btn primary cue-go"
                disabled={short > 0 || !goalOk}
                onClick={() => send({ t: 'start' })}
              >
                {short > 0 ? `รออีก ${short} คน` : 'เริ่มเกม'}
              </button>
            ))}
        </div>
      </div>
    );
  } else if (view && phase === 'over') {
    const ranked = [...view.players].sort((a, b) => view.scores[b]! - view.scores[a]!);
    const top = Math.max(0, ...view.players.map((p) => view.scores[p]!));
    const won = view.winners;
    body = (
      <div class="cue-body cue-end">
        <div class="cue-main">
          <div class="cue-win">
            <div class="cue-faces">{won.map((seat) => face(seat))}</div>
            <div>
              <h3>{won.length ? `${won.map(name).join('กับ')}ชนะ${won.length > 1 ? 'ร่วมกัน' : ''}` : 'จบเกม ไม่มีผู้ชนะ'}</h3>
              <p>
                {top} แต้ม จากเป้า {view.rules.goal} เล่นไป {view.log.length} ตา
              </p>
            </div>
          </div>
          <h4>สีลับในเกมนี้</h4>
          <div class="cue-log">
            {view.log.map((turn, i) => (
              <div key={i}>
                <Swatch cell={turn} />
                <span>
                  <b>{cellName(turn)}</b>
                  <small>{[turn.clue, turn.extra].filter(Boolean).join(' ') || 'ใบ้ด้วยเสียง'}</small>
                  <small>{turn.name}ใบ้</small>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div class="cue-side">
          <div class="cue-list cue-rank">
            {ranked.map((seat) => (
              <div class={`cue-pr${seat === you ? ' mine' : ''}`} key={seat}>
                <span class="no">{1 + view.players.filter((p) => view.scores[p]! > view.scores[seat]!).length}</span>
                {face(seat)}
                <span class="n">{name(seat)}</span>
                <span class="s">{view.scores[seat]}</span>
              </div>
            ))}
          </div>
          {you !== null && !props.spectate && (
            <div class="cue-two">
              <button type="button" class="btn primary" onClick={() => send({ t: 'start' })}>
                เล่นอีกรอบ
              </button>
              <button type="button" class="btn" onClick={() => setToSetup(true)}>
                กลับไปตั้งวง
              </button>
            </div>
          )}
        </div>
      </div>
    );
  } else if (view) {
    const skipped = phase === 'pick' && view.skipped !== null && (
      <p class="cue-say" role="status">
        {name(view.skipped)}ไม่ได้ใบ้ทันเวลา ข้ามตา
      </p>
    );
    const waitingFor = view.players.filter((p) => p !== view.hinter && !pinned(p));
    body = wide ? (
      <div class="cue-body">
        <div class="cue-main">
          {clue}
          {board}
          {act}
        </div>
        <div class="cue-side">
          {skipped}
          {options}
          {form ?? scores}
          {onward}
        </div>
      </div>
    ) : (
      <div class="cue-body">
        {skipped}
        {clue}
        {options}
        {board}
        {form ?? (
          <>
            {act}
            {guessing && (
              <p class="cue-say">
                <b>
                  วางแล้ว {view.players.length - 1 - waitingFor.length} จาก {view.players.length - 1} คน
                </b>
                <br />
                {waitingFor.length ? `รอ ${waitingFor.map(name).join(' ')}` : 'ครบแล้ว'}
              </p>
            )}
            {(phase === 'reveal' || phase === 'pick') && scores}
            {onward}
          </>
        )}
      </div>
    );
  }

  const points = [-2, -1, 0, 1, 2].flatMap((y) =>
    [-2, -1, 0, 1, 2].map((x) => ({ key: `${x}:${y}`, d: Math.max(Math.abs(x), Math.abs(y)) })),
  );
  return (
    <section ref={root} class={`tview bk-view cue-view${wide ? ' wide' : ''}`} aria-label="สีไหนเอ่ย">
      <TableHeader
        voice={props.voice}
        title="สีไหนเอ่ย"
        summary={props.summary}
        sub={
          !view
            ? 'กำลังต่อโต๊ะ…'
            : setup
              ? 'ตั้งวงใหม่'
              : phase === 'over'
                ? 'จบเกม'
                : `ตาที่ ${view.turn} · เป้า ${view.rules.goal} แต้ม`
        }
        pending={!!view?.next}
        offline={!conn.online.value && !!view}
        backLabel={you !== null && !live ? 'ลุกจากวง' : 'กลับเข้าบ้าน'}
        onBack={close}
        openRules={props.openRules}
      >
        {left !== null && (
          <span class={`cue-clock${left <= 10 ? ' low' : ''}`} role="timer" aria-label="เวลาที่เหลือ">
            <Icon name="timer" />
            {left}
          </span>
        )}
        <button
          type="button"
          class="icon-btn"
          title="กติกาและการแสดงผล"
          aria-label="กติกาและการแสดงผล"
          aria-expanded={help}
          onClick={() => setHelp(!help)}
        >
          <Icon name="help" />
        </button>
      </TableHeader>
      <div class="cue-stage">
        {body}
        {help && (
          <div class="cue-pop" role="dialog" aria-label="กติกาและการแสดงผล">
            <h4>แต้มต่อหมุด</h4>
            <div class="cue-pts">
              <div class="cue-grid" aria-hidden="true">
                {points.map((p) => (
                  <b key={p.key} class={p.d === 0 ? 'c' : p.d === 1 ? 'm' : ''}>
                    {3 - p.d}
                  </b>
                ))}
              </div>
              <span>ช่องกลางคือสีลับ คนใบ้ได้ 1 แต้มต่อหมุดที่อยู่ในกรอบนี้</span>
            </div>
            <h4>เฉพาะจอคุณ</h4>
            {(
              [
                ['hide', 'ซ่อนหมุดคนอื่นตอนทาย', 'ตอนเฉลยยังเห็นครบ'],
                ['labels', 'โชว์พิกัดที่ขอบตาราง', 'ตัวอักษรบอกแถว เลขบอกคอลัมน์'],
              ] as const
            ).map(([key, label, hint]) => (
              <button
                type="button"
                class="cue-row"
                role="switch"
                key={key}
                aria-checked={prefs[key]}
                onClick={() => flip(key)}
              >
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
                <i class="cue-switch" />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

import type { Emote } from '@tangwong/protocol';
import type { RefObject } from 'preact';
import { useEffect, useErrorBoundary, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { clientErrors } from '../lib/client-errors';
import { dndOn } from '../lib/dnd';
import { drawShells, emoteShell, glow, lifeOf, planShow, type Shell } from '../lib/fireworks';
import type { HouseSession } from '../lib/house';
import { t } from '../lib/i18n';
import {
  clockParts,
  LEAD_MS,
  nearness,
  newYearView,
  PREVIEW_LEAD_MS,
  PREVIEW_SHOW_MS,
  QUIET_LEAD_MS,
  QUIET_SHOW_MS,
  SHOW_MS,
  secondsLeft,
  setNewYearView,
  type Unit,
  type NewYear as Year,
} from '../lib/new-year';
import type { World } from '../world/engine';
import { lifeControls } from '../world/life-scene';
import { focusNow } from './common';
import { festivalDisplay } from './festival-state';

import { paintBoard, paintCount, paintShow } from './new-year-art';
import '../styles/new-year.css';

const UNITS: Record<Unit, [string, string]> = {
  day: ['วัน', 'days'],
  hour: ['ชั่วโมง', 'hours'],
  minute: ['นาที', 'minutes'],
  second: ['วินาที', 'seconds'],
};
/** The reactions the "light a firework" button goes through: a different firework each time. */
const LIGHTS: Emote[] = ['wow', 'heart', 'clap', 'laugh', 'fire', 'pray'];

/** How often the clock is measured again while the countdown is there, and how soon after a failed try. */
const SYNC_MS = 5 * 60_000;
const RETRY_MS = 15_000;

/** Now on the house's clock, measured against the server and drawn again at every full second. */
function useSeconds(house: HouseSession) {
  const [now, set] = useState(() => house.serverNow());
  useEffect(() => {
    let timer = 0;
    let again = 0;
    let gone = false;
    const tick = () => {
      clearTimeout(timer);
      const at = house.serverNow();
      set(at);
      timer = window.setTimeout(tick, 1000 - (at % 1000) + 4);
    };
    const sync = async () => {
      clearTimeout(again);
      const measured = await house.syncClock();
      if (gone) return;
      clearTimeout(again);
      again = window.setTimeout(sync, measured ? SYNC_MS : RETRY_MS);
      tick();
    };
    // a page that was away may have been told the time late, or had its clock changed
    const back = () => {
      tick();
      if (!document.hidden) void sync();
    };
    tick();
    void sync();
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      clearTimeout(timer);
      clearTimeout(again);
      document.removeEventListener('visibilitychange', back);
    };
  }, [house]);
  return now;
}

/** Whether the screen fits a media query, also after it changes. */
function useMedia(ask: string) {
  const query = globalThis.matchMedia?.(ask);
  const [fits, set] = useState(!!query?.matches);
  useEffect(() => {
    const update = () => set(!!query?.matches);
    query?.addEventListener('change', update);
    return () => query?.removeEventListener('change', update);
  }, []);
  return fits;
}

/** Calls `paint` for every frame, at most `fps` a second. A hidden tab asks for none. */
function useFrames(on: boolean, fps: number, paint: () => void) {
  const latest = useRef(paint);
  latest.current = paint;
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    let last = -1e9;
    const loop = (at: number) => {
      if (at - last >= 1000 / fps - 4) {
        last = at;
        // a picture that fails is reported once and stays as it is
        latest.current();
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [on, fps]);
}

/** Fits the canvas to its box, `px` screen dots for each of its own. */
function fit(canvas: RefObject<HTMLCanvasElement | null>, px: number) {
  const cv = canvas.current;
  const c = cv?.getContext('2d');
  if (!cv || !c) return null;
  const w = Math.max(1, Math.round(cv.clientWidth / px));
  const h = Math.max(1, Math.round(cv.clientHeight / px));
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  return { c, w, h };
}

/** One card of the flip clock: the old half falls, the new one swings up behind it. */
function Flip({ value }: { value: string }) {
  const last = useRef(value);
  const from = last.current;
  useEffect(() => {
    last.current = value;
  }, [value]);
  return (
    <span class="ny-flip" aria-hidden="true">
      <span class="ny-top">
        <b>{value}</b>
      </span>
      <span class="ny-low">
        <b>{from}</b>
      </span>
      {from !== value && (
        <span class="ny-turn" key={value}>
          <span class="ny-top fall">
            <b>{from}</b>
          </span>
          <span class="ny-low rise">
            <b>{value}</b>
          </span>
        </span>
      )}
    </span>
  );
}

const titleOf = (year: number, begun: boolean) =>
  begun
    ? t(`สวัสดีปีใหม่ ${year + 543}`, `Happy New Year ${year}`)
    : t(`นับถอยหลังสู่ปีใหม่ ${year + 543}`, `Counting down to ${year}`);

/** The board over the map, or its small button. */
function Board(p: {
  house: HouseSession;
  coming: Year;
  now: number;
  mask: number;
  still: boolean;
  small: boolean;
  /** The simple view has no free corner: there the small button is a band above it. */
  band: boolean;
  /** Out in an area: the small button keeps clear of the door. */
  away: boolean;
  fold: (small: boolean) => void;
  light: () => void;
  lit: boolean;
  preview: () => void;
}) {
  const { house, coming, now, mask, still, small } = p;
  const canvas = useRef<HTMLCanvasElement>(null);
  const left = secondsLeft(coming.at, now);
  const begun = left === 0;
  const parts = clockParts(left);
  const paint = () => {
    const at = house.serverNow();
    const f = fit(canvas, 2);
    if (f) paintBoard(f.c, f.w, f.h, { t: still ? 0 : at, near: nearness(coming.at, at), mask, begun });
  };
  useFrames(!small && !still, 15, paint);
  // without motion the picture still changes with the hour
  const hour = Math.floor(left / 3600);
  useEffect(() => {
    if (!small) paint();
  }, [small, still, hour, begun]);
  const title = titleOf(coming.year, begun);
  // read out without the seconds, so a screen reader is not told a new time every second
  const rest = parts
    .filter(([unit]) => unit !== 'second')
    .map(([unit, n]) => `${Number(n)} ${t(...UNITS[unit])}`)
    .join(' ');
  if (small)
    return (
      <button
        type="button"
        class={`ny-pill${p.band ? ' band' : ''}${p.away ? ' away' : ''}${still ? ' still' : ''}`}
        aria-label={begun ? title : `${title} ${t('เหลือ', '')} ${rest}`}
        title={t('เปิดกระดานนับถอยหลัง', 'Open the countdown')}
        onClick={() => p.fold(false)}
      >
        <i class="ny-spark" aria-hidden="true" />
        <span>{begun ? title : t(`ปีใหม่ ${coming.year + 543}`, `New Year ${coming.year}`)}</span>
        {!begun && (
          <b>
            {parts[0]![0] === 'day' && `${Number(parts[0]![1])} ${t('วัน', 'd')} `}
            {parts
              .filter(([unit]) => unit !== 'day')
              .map(([, n]) => n)
              .join(':')}
          </b>
        )}
      </button>
    );
  return (
    <section class={`ny-board${still ? ' still' : ''}`} aria-label={title} data-parts={parts.length}>
      <div class="ny-sign">
        <canvas ref={canvas} />
        <h2>{title}</h2>
        {begun ? (
          <p class="ny-wish">{t('ขอให้ทุกคนในบ้านนี้มีแต่เรื่องดี ๆ', 'Wishing everyone in this house a wonderful year')}</p>
        ) : (
          <div class="ny-clock" role="timer" aria-label={`${t('เหลือ', 'Left:')} ${rest}`}>
            {parts.map(([unit, n]) => (
              <span class="ny-unit" key={unit}>
                {still ? (
                  <span class="ny-flip" aria-hidden="true">
                    <span class="ny-plain">{n}</span>
                  </span>
                ) : (
                  <Flip value={n} />
                )}
                <small aria-hidden="true">{t(...UNITS[unit])}</small>
              </span>
            ))}
          </div>
        )}
        <button
          type="button"
          class="ny-fold"
          aria-label={t('ย่อกระดานนับถอยหลัง', 'Fold the countdown')}
          title={t('ย่อ', 'Fold')}
          onClick={() => p.fold(true)}
        >
          –
        </button>
      </div>
      {!still && (
        <div class="ny-acts">
          <button type="button" class="ny-go" disabled={p.lit} onClick={p.light}>
            {t('จุดพลุ', 'Light a firework')}
          </button>
          <button type="button" onClick={p.preview}>
            {begun ? t('ดูพลุอีกครั้ง', 'Watch the show again') : t('ดูตัวอย่างเที่ยงคืน', 'Preview midnight')}
          </button>
        </div>
      )}
    </section>
  );
}

interface Moment {
  at: number;
  /** How long before and after midnight it runs. */
  lead: number;
  length: number;
  preview: boolean;
}

/** Sounds of the show, at the level and with the switch the person chose for game sounds. */
function beat(n: number) {
  const hot = n <= 3;
  const pitch = hot ? 587 + (3 - n) * 73 : 330 + (10 - n) * 18;
  A.SFX.tone(pitch, hot ? 0.2 : 0.1, { type: 'square', gain: hot ? 0.09 : 0.06 });
  A.SFX.tone(92, 0.16, { type: 'sine', slide: -34, gain: hot ? 0.26 : 0.16 });
}
const boom = (size: number) =>
  A.SFX.tone(74 + Math.random() * 46, 0.5, { type: 'sine', slide: -42, gain: 0.08 + size * 0.24 });

/** Takes that night off the board, its buttons and the small button again: they are dark already and have to stay readable. */
function keepReadable(cv: HTMLCanvasElement, c: CanvasRenderingContext2D) {
  const box = cv.getBoundingClientRect();
  const px = box.width / cv.width || 1;
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  c.beginPath();
  for (const el of cv.closest('.world')?.querySelectorAll('.ny-sign, .ny-acts button, .ny-pill') ?? []) {
    const r = el.getBoundingClientRect();
    c.roundRect((r.left - box.left) / px, (r.top - box.top) / px, r.width / px, r.height / px, 10 / px);
  }
  c.fill();
  c.globalCompositeOperation = 'source-over';
}

/** The canvas over the whole stage: the last seconds, the show, and the fireworks people light themselves. */
function Sky(p: {
  house: HouseSession;
  moment: Moment | null;
  year: number;
  mask: number;
  live: readonly Shell[];
  mute: boolean;
}) {
  const { house, moment, year, mask, live, mute } = p;
  const canvas = useRef<HTMLCanvasElement>(null);
  const length = moment?.length ?? 0;
  const shells = useMemo(() => (length ? planShow(year, mask, length) : []), [year, mask, length]);
  const heard = useRef({ at: house.serverNow(), boom: 0 });
  const dot = globalThis.innerWidth >= 900 ? 3 : 2;
  useFrames(true, 60, () => {
    const f = fit(canvas, dot);
    if (!f) return;
    const { c, w, h } = f;
    const now = house.serverNow();
    const last = heard.current;
    // a tab that slept does not play what it missed
    const loud = !mute && now - last.at < 400;
    const bursts: number[] = [];
    c.clearRect(0, 0, w, h);
    if (moment) {
      const t = now - moment.at;
      const before = last.at - moment.at;
      if (t < 0) {
        paintCount(c, w, h, t);
        const n = Math.ceil(-t / 1000);
        if (loud && n <= 10 && n !== Math.ceil(-before / 1000)) beat(n);
      } else {
        paintShow(c, w, h, t, shells);
        if (loud && before < 0) A.SFX.win();
        for (const s of shells) if (s.at > before && s.at <= t) bursts.push(s.size);
      }
    }
    // a firework over the bright map brings its own piece of night along
    for (const s of moment ? [] : live) {
      const age = now - s.at;
      const rest = lifeOf(s.kind) - age;
      if (age > 0 && rest > 0)
        glow(c, s.x * w, s.y * h, s.size * h * 1.7, '#0d0a30', 1.6 * Math.min(1, age / 160, rest / 600));
    }
    if (!moment) keepReadable(canvas.current!, c);
    drawShells(c, live, now, w, h);
    for (const s of live) if (s.at > last.at && s.at <= now) bursts.push(s.size);
    if (loud && bursts.length && now - last.boom > 130) {
      boom(Math.max(...bursts));
      last.boom = now;
    }
    last.at = now;
  });
  return <canvas ref={canvas} class="ny-sky" />;
}

/** The words of midnight, one after the other. A Thai word is never cut inside. */
function Greeting({ year }: { year: number }) {
  const words = t('สวัสดี ปี ใหม่', 'Happy New Year').split(' ');
  const gap = t('', ' ');
  return (
    <div class="ny-hello" role="status">
      <span class="sr-only">{titleOf(year, true)}</span>
      <p aria-hidden="true">
        {words.map((word, i) => (
          <span key={word} style={{ '--i': i }}>
            {word + gap}
          </span>
        ))}
      </p>
      <small>{t('ขอให้ทุกคนในบ้านนี้มีแต่เรื่องดี ๆ', 'Wishing everyone in this house a wonderful year')}</small>
    </div>
  );
}

interface NewYearProps {
  house: HouseSession;
  world: World | null;
  coming: Year;
  /** In a meeting or a call only midnight itself shows, without sound. */
  quiet: boolean;
  /** Focus: nothing at all. */
  focus: boolean;
  /** A game table or an editor covers the map. */
  covered: boolean;
  /** The simple view is a list of rooms: the board would cover it, so there it opens only when asked. */
  simple: boolean;
  /** Out in an area of the house (ADR 0053): people come in, and leave, at the door right under the board. */
  away: boolean;
}

/**
 * Around New Year every house has a countdown over its map. The last minute, the last ten seconds and the fireworks
 * follow from the clock alone. A reaction sends up a firework over its sender on every screen in the house.
 */
export function NewYear(p: NewYearProps) {
  // a decoration that breaks leaves, and the house goes on
  const [broken] = useErrorBoundary(() => void clientErrors.send('render_failed'));
  return broken ? null : <Countdown {...p} />;
}

function Countdown({ house, world, coming, quiet, focus, covered, simple, away }: NewYearProps) {
  const now = useSeconds(house);
  // still pictures for people who asked their device for less motion
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  // on a low screen the board would hang over me, in the middle of the map
  const low = useMedia('(max-height: 600px)');
  const [trial, setTrial] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const [live, setLive] = useState<Shell[]>([]);
  const [lit, setLit] = useState(false);
  // where the board is in the way it starts as the small button, and opens only when asked
  const tight = simple || away || low;
  const [peek, setPeek] = useState(false);
  useEffect(() => setPeek(false), [tight, away]);
  const turn = useRef(0);
  const festival = house.house.value?.festival;
  const display = festivalDisplay.value;
  const still = reduced || display === 'still';
  // off by one's own choice in the festival, weather or countdown settings, or by an owner who ended the festivals
  const hidden =
    focus ||
    display === 'off' ||
    newYearView.value === 'off' ||
    festival?.mode === 'off' ||
    !lifeControls(house).effects.value;
  const mask = festival?.progress?.[`${coming.year}-newyear`] ?? 0;
  const calm = hidden || still;

  const latest = useRef({ world, mask, on: false });
  latest.current = { world, mask, on: !calm && !quiet };
  useEffect(() => {
    house.onSky = (sid, e) => {
      const { world, mask, on } = latest.current;
      if (!on || document.hidden) return;
      const at = house.serverNow();
      const shell = emoteShell(e, sid, at, mask, world?.placeOf(sid) ?? null);
      setLive((old) => [...old.filter((s) => s.at + lifeOf(s.kind) > at), shell].slice(-24));
    };
    return () => {
      house.onSky = undefined;
    };
  }, [house]);
  useEffect(() => {
    if (live.length && live.every((s) => s.at + lifeOf(s.kind) < now)) setLive([]);
  }, [now, live]);
  useEffect(() => {
    if (!lit) return;
    const timer = setTimeout(() => setLit(false), 900);
    return () => clearTimeout(timer);
  }, [lit]);
  // before the preview is on the screen, so the first press counts
  useLayoutEffect(() => {
    if (!trial) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setTrial(0);
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [trial]);

  if (hidden) return null;
  const real: Moment = {
    at: coming.at,
    lead: quiet ? QUIET_LEAD_MS : LEAD_MS,
    length: quiet ? QUIET_SHOW_MS : SHOW_MS,
    preview: false,
  };
  const running = (m: Moment) => now >= m.at - m.lead && now < m.at + m.length;
  const sample: Moment = {
    at: trial + PREVIEW_LEAD_MS,
    lead: PREVIEW_LEAD_MS + 1000,
    length: PREVIEW_SHOW_MS,
    preview: true,
  };
  const moment = still ? null : running(real) && !skipped ? real : trial && !quiet && running(sample) ? sample : null;
  const since = moment ? now - moment.at : 0;
  const phase = !moment ? 'idle' : since < -10_000 ? 'minute' : since < 0 ? 'ten' : 'show';
  return (
    <>
      {!moment && !quiet && !covered && (
        <Board
          house={house}
          coming={coming}
          now={now}
          mask={mask}
          still={still}
          small={tight ? !peek : newYearView.value === 'small'}
          band={simple}
          away={away}
          fold={(small) => (tight ? setPeek(!small) : setNewYearView(small ? 'small' : 'open'))}
          lit={lit}
          light={() => {
            const e = LIGHTS[turn.current++ % LIGHTS.length]!;
            // everybody's firework comes back from the house, mine too
            house.send({ t: 'emote', e });
            world?.emote(e);
            setLit(true);
          }}
          preview={() => {
            setSkipped(false);
            setTrial(Math.ceil(house.serverNow() / 1000) * 1000);
          }}
        />
      )}
      {(moment || live.length > 0) && (
        <div class="ny-moment" data-phase={phase} data-quiet={quiet || undefined}>
          <Sky house={house} moment={moment} year={coming.year} mask={mask} live={live} mute={quiet || dndOn()} />
          {phase === 'minute' && <p class="ny-soon">{t('อีกอึดใจเดียวก็ปีใหม่แล้ว!', 'The new year is almost here!')}</p>}
          {phase === 'show' && (since < 13_000 || since > moment!.length - 6000) && <Greeting year={coming.year} />}
          {moment && (
            <button
              type="button"
              class="ny-skip"
              ref={moment.preview ? focusNow : undefined}
              onClick={() => (moment.preview ? setTrial(0) : setSkipped(true))}
            >
              {moment.preview ? t('ปิดตัวอย่าง', 'Close the preview') : t('ข้าม', 'Skip')}
            </button>
          )}
        </div>
      )}
    </>
  );
}

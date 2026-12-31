import { signal } from '@preact/signals';
import type { Emote, HouseInfo } from '@tangwong/protocol';
import { festivalWindow } from '@tangwong/protocol/festival';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../src/art/art.js';
import { clientErrors } from '../src/lib/client-errors';
import {
  drawShells,
  emoteShell,
  figure,
  lifeOf,
  planShow,
  SHELL_KINDS,
  type Shell,
  skyColors,
} from '../src/lib/fireworks';
import type { HouseSession } from '../src/lib/house';
import {
  clockParts,
  LEAD_MS,
  nearness,
  newYearNow,
  newYearView,
  PREVIEW_LEAD_MS,
  PREVIEW_SHOW_MS,
  QUIET_SHOW_MS,
  SHOW_MS,
  secondsLeft,
  setNewYearView,
} from '../src/lib/new-year';
import { festivalDisplay } from '../src/ui/festival-state';
import { NewYear } from '../src/ui/NewYear';
import { paintBoard, paintCount, paintShow, sheet } from '../src/ui/new-year-art';
import { lifeControls } from '../src/world/life-scene';

const HOUR = 3_600_000;
/** Midnight in Bangkok between 31 December 2026 and 1 January 2027. */
const MIDNIGHT = Date.UTC(2026, 11, 31, 17);

describe('the clock', () => {
  it('counts on the days that the house calendar gives New Year, and on no other day', () => {
    for (const year of [2027, 2028, 2031]) {
      const days = festivalWindow('newyear', year, 0)!;
      const at = Date.UTC(year - 1, 11, 31, 17);
      expect(newYearNow(days.start - 1)).toBeNull();
      expect(newYearNow(days.start)).toEqual({ year, at });
      expect(newYearNow(at - 1)).toEqual({ year, at });
      expect(newYearNow(at)).toEqual({ year, at });
      expect(newYearNow(days.end - 1)).toEqual({ year, at });
      expect(newYearNow(days.end)).toBeNull();
    }
  });

  it('shows "1" until the year begins', () => {
    expect(secondsLeft(MIDNIGHT, MIDNIGHT - 10_000)).toBe(10);
    expect(secondsLeft(MIDNIGHT, MIDNIGHT - 9_999)).toBe(10);
    expect(secondsLeft(MIDNIGHT, MIDNIGHT - 1)).toBe(1);
    expect(secondsLeft(MIDNIGHT, MIDNIGHT)).toBe(0);
    expect(secondsLeft(MIDNIGHT, MIDNIGHT + HOUR)).toBe(0);
  });

  it('drops days and hours once they are used up', () => {
    expect(clockParts(86_400 + 12 * 3600 + 4 * 60 + 9)).toEqual([
      ['day', '01'],
      ['hour', '12'],
      ['minute', '04'],
      ['second', '09'],
    ]);
    expect(clockParts(86_399).map(([, n]) => n)).toEqual(['23', '59', '59']);
    expect(clockParts(3_600)).toEqual([
      ['hour', '01'],
      ['minute', '00'],
      ['second', '00'],
    ]);
    expect(clockParts(3_599).map(([unit]) => unit)).toEqual(['minute', 'second']);
    expect(clockParts(5).map(([, n]) => n)).toEqual(['00', '05']);
    expect(clockParts(0).map(([, n]) => n)).toEqual(['00', '00']);
  });

  it('comes nearer over three days', () => {
    expect(nearness(MIDNIGHT, MIDNIGHT - 80 * HOUR)).toBe(0);
    expect(nearness(MIDNIGHT, MIDNIGHT - 36 * HOUR)).toBe(0.5);
    expect(nearness(MIDNIGHT, MIDNIGHT + HOUR)).toBe(1);
  });
});

/** A context that remembers where it was asked to paint. */
function paper() {
  const boxes: number[][] = [];
  const base: Record<string, unknown> = {
    canvas: document.createElement('canvas'),
    globalAlpha: 1,
    fillRect: (...box: number[]) => boxes.push(box),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const c = new Proxy(base, {
    get: (o, key: string) => (key in o ? o[key] : () => {}),
    set: (o, key: string, value) => {
      o[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { c, boxes };
}

describe('the fireworks', () => {
  it('are the same on every screen and end with the show', () => {
    for (const length of [QUIET_SHOW_MS, PREVIEW_SHOW_MS, SHOW_MS]) {
      const show = planShow(2027, 0, length);
      expect(planShow(2027, 0, length)).toEqual(show);
      expect(planShow(2028, 0, length)).not.toEqual(show);
      expect(show[0]!.at).toBe(0);
      expect(show.map((s) => s.at)).toEqual([...show.map((s) => s.at)].sort((a, b) => a - b));
      expect(show.filter((s) => s.kind === 'text').map((s) => s.text)).toEqual(['2570']);
      for (const s of show) {
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(1);
        expect(s.y).toBeGreaterThan(0.05);
        expect(s.y).toBeLessThan(0.6);
        // nothing is cut off when the screen clears
        expect(s.at + lifeOf(s.kind)).toBeLessThanOrEqual(length);
      }
    }
    // the sky is never empty for long
    const show = planShow(2027, 0, SHOW_MS);
    const gaps = show.slice(1).map((s, i) => s.at - show[i]!.at);
    expect(Math.max(...gaps)).toBeLessThan(3000);
  });

  it('take the colours the house chose', () => {
    expect(skyColors(0)).toHaveLength(5);
    expect(skyColors(2)).toHaveLength(1);
    expect(skyColors(7).length).toBeGreaterThan(3);
    const blue = skyColors(2)[0];
    const own = planShow(2027, 2, SHOW_MS).filter((s) => s.kind === 'heart');
    expect(own.length).toBeGreaterThan(3);
    for (const s of own) expect(s.colors).toEqual(blue);
  });

  it.each(SHELL_KINDS)('draw a %s from the first spark to the last', (kind) => {
    const shell: Shell = {
      at: 1000,
      x: 0.5,
      y: 0.4,
      from: 0.5,
      rise: 800,
      kind,
      size: 0.3,
      colors: ['#ffd05c', '#ffffff'],
      seed: 3,
      text: '2570',
    };
    const at = (t: number) => {
      const { c, boxes } = paper();
      return { busy: drawShells(c, [shell], t, 300, 200), boxes };
    };
    expect(at(150)).toEqual({ busy: false, boxes: [] });
    const rocket = at(700);
    expect(rocket.busy).toBe(true);
    expect(rocket.boxes.length).toBeGreaterThan(3);
    // whole dots only: the picture is enlarged
    for (const t of [1040, 1500, 1000 + lifeOf(kind) * 0.8]) {
      const { busy, boxes } = at(t);
      expect(busy).toBe(true);
      expect(boxes.length).toBeGreaterThan(8);
      const sparks = boxes.filter(([, , w]) => w! <= 2);
      expect(sparks.length).toBeGreaterThan(8);
      for (const box of sparks) for (const n of box) expect(Number.isInteger(n)).toBe(true);
    }
    expect(at(1001 + lifeOf(kind))).toEqual({ busy: false, boxes: [] });
  });

  it('rise from the person who sent the reaction', () => {
    const heart = emoteShell('heart', 4, 5000, 0, { x: 0.3, y: 0.7 });
    expect(heart).toMatchObject({ kind: 'heart', from: 0.3, ground: 0.7, at: 5000 + 780 });
    expect(heart.y).toBeLessThan(0.45);
    // somebody outside the picture still gets one at its edge, and one without a place gets some place
    expect(emoteShell('wow', 4, 5000, 0, { x: 3, y: -2 })).toMatchObject({ kind: 'star', from: 0.94, ground: 0.3 });
    const nowhere = emoteShell('new-one', 9, 5000, 0, null);
    expect(nowhere).toMatchObject({ kind: 'peony', ground: 1 });
    expect(nowhere.x).toBeGreaterThan(0.05);
    expect(nowhere.x).toBeLessThan(0.95);
  });

  it('write figures with dots', () => {
    expect(figure('1').cells).toHaveLength(10);
    expect(figure('10')).toMatchObject({ w: 11, h: 7 });
    expect(figure('?')).toMatchObject({ cells: [], w: 5 });
  });
});

it('paints the board and the count for any size and moment without a gap', () => {
  const [, c] = sheet(190, 100);
  for (const [w, h] of [
    [190, 100],
    [150, 93],
  ] as const)
    for (const near of [0, 0.5, 1])
      for (const t of [0, 700, 1_400, 9_000, 20_300])
        expect(() => paintBoard(c, w, h, { t: MIDNIGHT + t, near, mask: 0, begun: near === 1 })).not.toThrow();
  for (let t = -60_000; t < 0; t += 470) {
    const { c, boxes } = paper();
    paintCount(c, 300, 200, t);
    expect(boxes.length).toBeGreaterThan(30);
  }
  const { c: show, boxes } = paper();
  paintShow(show, 300, 200, 200, planShow(2027, 0, SHOW_MS));
  expect(boxes.length).toBeGreaterThan(50);
});

describe('in the house', () => {
  const host = document.createElement('main');
  host.className = 'world';
  const info: HouseInfo = { id: 'h1', name: 'บ้าน', owner: 'o', created: 0 };
  const state = signal<HouseInfo>(info);
  const send = vi.fn();
  const tone = vi.spyOn(A.SFX, 'tone').mockImplementation(() => {});
  const house = {
    id: 'h1',
    house: state,
    life: signal({ weather: 'clear', festival: 'off', party: { at: 0 } }),
    serverNow: () => Date.now() + offset,
    syncClock: () => measure(),
    send,
  } as unknown as HouseSession;
  /** How far the house's clock is from this screen's, and what measuring it does. */
  let offset = 0;
  const measure = vi.fn(async () => true);
  const quietly = { quiet: false, focus: false, covered: false, simple: false, away: false };

  function show(at: number, props: Partial<typeof quietly> = {}) {
    vi.setSystemTime(at);
    act(() => {
      render(
        <NewYear house={house} world={null} coming={{ year: 2027, at: MIDNIGHT }} {...quietly} {...props} />,
        host,
      );
    });
  }
  const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const find = (what: string) => host.querySelector<HTMLElement>(what);
  const press = (label: string) => {
    const button = [...host.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === label || b.textContent === label,
    );
    if (!button) throw new Error(`no button ${label}`);
    act(() => button.click());
  };

  beforeEach(() => {
    vi.useFakeTimers();
    // ten frames a second show every phase, and a slow machine still gets through the whole show in time
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => setTimeout(() => frame(Date.now()), 100));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    document.body.append(host);
    state.value = info;
    setNewYearView('open');
    send.mockClear();
    tone.mockClear();
    offset = 0;
    measure.mockReset().mockResolvedValue(true);
  });
  afterEach(() => {
    act(() => render(null, host));
    host.remove();
    festivalDisplay.value = 'full';
    lifeControls(house).effects.value = true;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('counts every second, for everybody who has not switched it off', () => {
    show(MIDNIGHT - 36 * HOUR - 5_000);
    expect(find('.ny-board h2')!.textContent).toBe('นับถอยหลังสู่ปีใหม่ 2570');
    const digits = () => [...host.querySelectorAll('.ny-flip')].map((f) => f.querySelector('b')!.textContent);
    expect(digits()).toEqual(['01', '12', '00', '05']);
    pass(1_010);
    expect(digits()).toEqual(['01', '12', '00', '04']);
    expect(host.querySelectorAll('.ny-turn')).toHaveLength(1);
    // a screen reader hears the time without its seconds
    expect(find('[role=timer]')!.getAttribute('aria-label')).toBe('เหลือ 1 วัน 12 ชั่วโมง 0 นาที');
    for (const [props, back] of [
      [{ covered: true }, {}],
      [{ quiet: true }, {}],
      [{ focus: true }, {}],
    ] as const) {
      show(Date.now(), props);
      expect(host.textContent).toBe('');
      show(Date.now(), back);
      expect(find('.ny-board')).not.toBeNull();
    }
    act(() => {
      state.value = { ...info, festival: { mode: 'off' } };
    });
    expect(host.textContent).toBe('');
    act(() => {
      state.value = { ...info, festival: { mode: 'auto' } };
    });
    expect(find('.ny-board')).not.toBeNull();
    for (const off of [
      () => {
        festivalDisplay.value = 'off';
      },
      () => {
        lifeControls(house).effects.value = false;
      },
      () => setNewYearView('off'),
    ]) {
      act(off);
      expect(host.textContent).toBe('');
      act(() => {
        festivalDisplay.value = 'full';
        lifeControls(house).effects.value = true;
        setNewYearView('open');
      });
    }
  });

  it('measures the clock when it appears, when the page comes back and every few minutes', async () => {
    const digits = () => [...host.querySelectorAll('.ny-flip')].map((f) => f.querySelector('b')!.textContent);
    const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    // the first measurement finds that the clock was 8 seconds behind
    measure.mockImplementation(async () => {
      offset = 8_000;
      return true;
    });
    show(MIDNIGHT - 100_000);
    await later(0);
    expect(digits()).toEqual(['01', '32']);
    expect(measure).toHaveBeenCalledTimes(1);
    const timers = vi.getTimerCount();
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(measure).toHaveBeenCalledTimes(2);
    // coming back does not start a second chain of ticks
    expect(vi.getTimerCount()).toBeLessThanOrEqual(timers);
    measure.mockResolvedValue(false);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await later(15_000);
    expect(measure).toHaveBeenCalledTimes(4);
    measure.mockResolvedValue(true);
    await later(15_000);
    await later(5 * 60_000);
    expect(measure).toHaveBeenCalledTimes(6);
  });

  it('folds into a small button, which this device remembers', () => {
    show(MIDNIGHT - 30 * HOUR);
    press('ย่อกระดานนับถอยหลัง');
    expect(newYearView.value).toBe('small');
    expect(JSON.parse(localStorage.getItem('tw-new-year')!)).toBe('small');
    expect(find('.ny-pill')!.textContent).toBe('ปีใหม่ 25701 วัน 06:00:00');
    act(() => find('.ny-pill')!.click());
    expect(newYearView.value).toBe('open');
    // the simple view starts with the small button and does not touch the choice for the map
    show(Date.now(), { simple: true });
    act(() => find('.ny-pill.band')!.click());
    expect(find('.ny-board')).not.toBeNull();
    press('ย่อกระดานนับถอยหลัง');
    expect(find('.ny-pill')).not.toBeNull();
    expect(newYearView.value).toBe('open');
  });

  it('starts as the small button where the board would cover the door or me, and is itself again in the house', () => {
    show(MIDNIGHT - 30 * HOUR);
    expect(find('.ny-board')).not.toBeNull();
    // out in an area: small, open when asked, and small again the next time I come
    show(Date.now(), { away: true });
    expect(find('.ny-pill:not(.band)')).not.toBeNull();
    act(() => find('.ny-pill')!.click());
    expect(find('.ny-board')).not.toBeNull();
    show(Date.now());
    expect(find('.ny-board')).not.toBeNull();
    show(Date.now(), { away: true });
    expect(find('.ny-pill')).not.toBeNull();
    // what this device remembers is the choice made in the house
    expect(newYearView.value).toBe('open');
    act(() => render(null, host));
    // a phone on its side
    vi.stubGlobal('matchMedia', (ask: string) => ({
      matches: ask === '(max-height: 600px)',
      addEventListener() {},
      removeEventListener() {},
    }));
    show(Date.now());
    expect(find('.ny-pill:not(.band)')).not.toBeNull();
    expect(newYearView.value).toBe('open');
  });

  it('takes the screen for the last minute, the last ten seconds and the fireworks', () => {
    show(MIDNIGHT - LEAD_MS - 1_000);
    expect(find('.ny-moment')).toBeNull();
    pass(1_010);
    expect(find('.ny-board')).toBeNull();
    expect(find('.ny-moment')!.dataset.phase).toBe('minute');
    pass(50_100);
    expect(find('.ny-moment')!.dataset.phase).toBe('ten');
    tone.mockClear();
    pass(3_000);
    // two notes for each of the three seconds
    expect(tone).toHaveBeenCalledTimes(6);
    pass(6_900);
    expect(find('.ny-moment')!.dataset.phase).toBe('show');
    expect(find('[role=status]')!.textContent).toContain('สวัสดีปีใหม่ 2570');
    pass(20_000);
    expect(find('[role=status]')).toBeNull();
    pass(SHOW_MS - 20_000);
    expect(find('.ny-moment')).toBeNull();
    expect(find('.ny-board')!.textContent).toContain('ขอให้ทุกคนในบ้านนี้มีแต่เรื่องดี ๆ');
    press('ดูพลุอีกครั้ง');
    pass(1_100);
    expect(find('.ny-moment')!.dataset.phase).toBe('minute');
  });

  it('can be skipped, and shows only the turn of the year in a meeting, without a sound', () => {
    show(MIDNIGHT - 30_000, { quiet: true });
    expect(find('.ny-moment')).toBeNull();
    pass(21_000);
    tone.mockClear();
    expect(find('.ny-moment')!.dataset.quiet).toBe('true');
    pass(12_000);
    expect(find('.ny-moment')!.dataset.phase).toBe('show');
    expect(tone).not.toHaveBeenCalled();
    pass(15_000);
    expect(find('.ny-moment')).toBeNull();
    show(MIDNIGHT + 30_000);
    pass(1_000);
    press('ข้าม');
    expect(find('.ny-moment')).toBeNull();
    expect(find('.ny-board')).not.toBeNull();
  });

  it('previews midnight on this device only', () => {
    show(MIDNIGHT - 20 * HOUR);
    press('ดูตัวอย่างเที่ยงคืน');
    pass(1_010);
    expect(find('.ny-moment')!.dataset.phase).toBe('minute');
    expect(document.activeElement!.textContent).toBe('ปิดตัวอย่าง');
    pass(PREVIEW_LEAD_MS);
    expect(find('.ny-moment')!.dataset.phase).toBe('show');
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(find('.ny-moment')).toBeNull();
    press('ดูตัวอย่างเที่ยงคืน');
    pass(PREVIEW_LEAD_MS + PREVIEW_SHOW_MS + 2_000);
    expect(find('.ny-moment')).toBeNull();
    expect(find('.ny-board')).not.toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it('sends up a firework for every reaction in the house', () => {
    show(MIDNIGHT - 20 * HOUR);
    press('จุดพลุ');
    press('จุดพลุ');
    // one at a time, and the next one is another kind
    expect(send.mock.calls).toEqual([[{ t: 'emote', e: 'wow' }]]);
    expect(find('.ny-sky')).toBeNull();
    act(() => house.onSky!(7, 'heart' as Emote));
    expect(find('.ny-sky')).not.toBeNull();
    expect(find('.ny-board')).not.toBeNull();
    pass(1_200);
    press('จุดพลุ');
    expect(send.mock.calls.at(-1)).toEqual([{ t: 'emote', e: 'heart' }]);
    pass(6_000);
    expect(find('.ny-sky')).toBeNull();
    // not in a meeting, and not for somebody who wants still pictures
    show(Date.now(), { quiet: true });
    act(() => house.onSky!(7, 'heart' as Emote));
    expect(find('.ny-sky')).toBeNull();
    act(() => render(null, host));
    expect(house.onSky).toBeUndefined();
  });

  it('keeps the darkness of a firework off the board, its buttons and the small button', () => {
    const cut: number[][] = [];
    const plain = document.createElement('canvas').getContext('2d')!;
    const paper = new Proxy(plain, {
      get: (c, key) => (key === 'roundRect' ? (...box: number[]) => cut.push(box) : Reflect.get(c, key)),
    });
    const spies = [
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(paper as never),
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return this.matches('.ny-sky') ? new DOMRect(10, 0, 1, 1) : new DOMRect(30, 62, 380, 200);
      }),
    ];
    show(MIDNIGHT - 20 * HOUR);
    act(() => house.onSky!(7, 'heart' as Emote));
    pass(150);
    // the sign and its two buttons, where they lie on the canvas
    expect(cut).toEqual(Array(3).fill([20, 62, 380, 200, 10]));
    press('ย่อกระดานนับถอยหลัง');
    cut.length = 0;
    pass(100);
    expect(cut).toHaveLength(1);
    // the show at midnight darkens the whole house on purpose
    show(MIDNIGHT + 5_000);
    pass(1_010);
    expect(find('.ny-moment')!.dataset.phase).toBe('show');
    cut.length = 0;
    pass(500);
    expect(cut).toEqual([]);
    for (const spy of spies) spy.mockRestore();
  });

  it('leaves the house alone when it breaks', () => {
    const report = vi.spyOn(clientErrors, 'send').mockResolvedValue(true);
    const broken = Object.create(house, {
      serverNow: {
        value: () => {
          throw new Error('no clock');
        },
      },
    }) as HouseSession;
    act(() => {
      render(
        <main>
          <p>บ้าน</p>
          <NewYear house={broken} world={null} coming={{ year: 2027, at: MIDNIGHT }} {...quietly} />
        </main>,
        host,
      );
    });
    expect([...find('main')!.children].map((el) => el.textContent)).toEqual(['บ้าน']);
    expect(report).toHaveBeenCalledWith('render_failed');
    report.mockRestore();
  });

  it('keeps still for people who asked for still pictures', () => {
    festivalDisplay.value = 'still';
    show(MIDNIGHT - 12_000);
    expect(find('.ny-board')!.classList).toContain('still');
    expect(find('.ny-acts')).toBeNull();
    expect([...host.querySelectorAll('.ny-plain')].map((n) => n.textContent)).toEqual(['00', '12']);
    pass(13_000);
    expect(find('.ny-moment')).toBeNull();
    expect(find('.ny-board h2')!.textContent).toBe('สวัสดีปีใหม่ 2570');
  });
});

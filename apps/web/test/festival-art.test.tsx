import { FESTIVAL_IDS } from '@tangwong/protocol/festival';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FestivalIcon, FestivalScene, festivals } from '../src/ui/festival-art';

const host = document.createElement('div');
let fills = 0;
let invalid = false;
const gradient = () => ({ addColorStop() {} });

beforeEach(() => {
  fills = 0;
  invalid = false;
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        clearRect() {},
        beginPath() {},
        rect() {},
        clip() {},
        save() {},
        restore() {},
        fillRect(...args: number[]) {
          fills++;
          if (!args.every(Number.isFinite)) invalid = true;
        },
      }) as unknown as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  act(() => render(null, host));
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('draws every room and announces the current surprise after three contributions', () => {
  for (const id of FESTIVAL_IDS) {
    for (const phase of ['before', 'during', 'after'] as const) {
      for (const mask of [0, 1, 3, 7]) {
        const before = fills;
        act(() =>
          render(
            <>
              <FestivalIcon id={id} />
              <FestivalScene id={id} phase={phase} mask={mask} still />
            </>,
            host,
          ),
        );
        expect(fills).toBeGreaterThan(before);
        const label = host.querySelector('[role="img"]')!.getAttribute('aria-label');
        expect(label).toContain(festivals[id].name);
        if (mask === 7 && phase === 'during') expect(label).toContain(festivals[id].surprise);
      }
    }
  }
  expect(invalid).toBe(false);
});

it('pauses while hidden, resumes on return and stops for a still scene or a closed panel', () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.spyOn(window, 'matchMedia').mockReturnValue(media as MediaQueryList);
  const scene = (still: boolean) =>
    act(() => render(<FestivalScene id="songkran" phase="during" mask={3} still={still} />, host));
  const playing = () => {
    const before = fills;
    vi.advanceTimersByTime(500);
    return fills > before;
  };
  scene(false);
  expect(playing()).toBe(true);
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(playing()).toBe(false);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(playing()).toBe(true);
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  expect(playing()).toBe(false);
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  expect(playing()).toBe(true);
  scene(true);
  expect(playing()).toBe(false);
  scene(false);
  act(() => render(null, host));
  document.dispatchEvent(new Event('visibilitychange'));
  expect(playing()).toBe(false);
});

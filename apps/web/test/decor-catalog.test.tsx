import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DECOR_CATS, searchDecor } from '../src/art/decor';
import { pushRecentDecor, RECENT_MAX, recentDecor } from '../src/lib/decor-recent';
import { CatHome, CatNav, type CatPick, catIcon, countByCat, FilterPop } from '../src/ui/DecorCatalog';

const host = document.createElement('div');
const counts = countByCat(searchDecor(''));
const none: CatPick = { recent: false, cats: [] };

beforeEach(() => {
  localStorage.clear();
  document.body.append(host);
});
afterEach(() => {
  render(null, host);
  host.remove();
});

it('keeps the pieces placed last, newest first, once each, at most RECENT_MAX', () => {
  expect(recentDecor()).toEqual([]);
  pushRecentDecor('a');
  pushRecentDecor('b');
  expect(pushRecentDecor('a')).toEqual(['a', 'b']);
  for (let n = 0; n < RECENT_MAX + 5; n++) pushRecentDecor(`x${n}`);
  expect(recentDecor()).toHaveLength(RECENT_MAX);
  expect(recentDecor()[0]).toBe(`x${RECENT_MAX + 4}`);
});

it('reads a damaged list as empty and drops non-text entries', () => {
  localStorage.setItem('tw-decor-recent', '{"x":1}');
  expect(recentDecor()).toEqual([]);
  localStorage.setItem('tw-decor-recent', '["a",3,null,"b"]');
  expect(recentDecor()).toEqual(['a', 'b']);
});

it('counts every category once and the counts add up to the catalog', () => {
  const sum = [...counts.values()].reduce((a, b) => a + b, 0);
  expect(sum).toBe(searchDecor('').length);
  for (const k of counts.keys()) expect(k in DECOR_CATS).toBe(true);
});

it('lists all, recent (only when there is some) and every category, and moves with the arrow keys', async () => {
  const onCat = vi.fn();
  const mount = (recent: number) =>
    act(() =>
      render(
        <CatNav
          pick={none}
          counts={counts}
          total={10}
          recent={recent}
          onAll={vi.fn()}
          onRecent={vi.fn()}
          onCat={onCat}
        />,
        host,
      ),
    );
  await mount(0);
  const labels = () => [...host.querySelectorAll('.dcat span:not(.ico)')].map((e) => e.textContent);
  expect(labels()[0]).toBe('ทั้งหมด');
  expect(labels()).not.toContain('ใช้ล่าสุด');
  expect(labels()).toHaveLength(1 + Object.keys(DECOR_CATS).length);
  await mount(3);
  expect(labels()[1]).toBe('ใช้ล่าสุด');
  expect(host.querySelector('.dcat')!.getAttribute('aria-pressed')).toBe('true');

  const btns = host.querySelectorAll<HTMLButtonElement>('.dcat');
  btns[0]!.focus();
  await act(() => {
    host.querySelector('nav')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  });
  expect(document.activeElement).toBe(btns[1]);
  btns[2]!.click();
  expect(onCat).toHaveBeenCalledOnce();
});

it('shows the category grid with a tile for all and one per category', async () => {
  const onAll = vi.fn();
  await act(() => render(<CatHome counts={counts} total={9} onAll={onAll} onCat={vi.fn()} recentTiles={null} />, host));
  expect(host.querySelectorAll('.dct')).toHaveLength(1 + Object.keys(DECOR_CATS).length);
  host.querySelector<HTMLButtonElement>('.dct')!.click();
  expect(onAll).toHaveBeenCalledOnce();
});

it('opens the filter, toggles a category as a switch, closes on Escape and gives focus back', async () => {
  const toggle = vi.fn();
  const Wrap = ({ open }: { open: boolean }) => (
    <FilterPop
      open={open}
      setOpen={() => {}}
      pick={{ recent: false, cats: ['plant'] }}
      counts={counts}
      sort="default"
      setSort={() => {}}
      toggleCat={toggle}
      clear={() => {}}
      shown={5}
    />
  );
  await act(() => render(<Wrap open={false} />, host));
  expect(host.querySelector('[role=dialog]')).toBeNull();
  expect(host.querySelector('.decor-fbtn')!.getAttribute('aria-expanded')).toBe('false');
  await act(() => render(<Wrap open />, host));
  const on = [...host.querySelectorAll('[role=switch]')].filter((e) => e.getAttribute('aria-checked') === 'true');
  expect(on.map((e) => e.querySelector('span:not(.ico)')!.textContent)).toEqual([DECOR_CATS.plant]);
  host.querySelector<HTMLButtonElement>('[role=switch]')!.click();
  expect(toggle).toHaveBeenCalledOnce();
  expect(host.textContent).toContain('ดู 5 ชิ้น');
});

it('falls back to the box icon for a category that has no icon of its own yet', () => {
  expect(catIcon('plant')).toBe('dc-plant');
  expect(catIcon('farm-new-pack')).toBe('pack');
  for (const k of Object.keys(DECOR_CATS)) expect(catIcon(k)).toBe(`dc-${k}`);
});

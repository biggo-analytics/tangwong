import { useRef } from 'preact/hooks';
import { icon } from '../art/art.js';
import { DECOR_CATS, type DecorCat, type DecorItem } from '../art/decor';
import { Icon, useOutsideClose } from './common';

/** The catalog's pick: every piece, the pieces placed lately, or some categories. */
export type CatPick = { recent: boolean; cats: DecorCat[] };
export type DecorSort = 'default' | 'name';
export const CAT_KEYS = Object.keys(DECOR_CATS) as DecorCat[];

/** How many pieces each category holds. */
export function countByCat(items: DecorItem[]): Map<DecorCat, number> {
  const m = new Map<DecorCat, number>();
  for (const d of items) m.set(d.cat, (m.get(d.cat) ?? 0) + 1);
  return m;
}

/** A category's icon; a category with no drawn icon yet (a new pack) shows the box icon instead of nothing. */
export const catIcon = (k: string) => (icon(`dc-${k}`) ? `dc-${k}` : 'pack');

const num = (n: number) => n.toLocaleString('en-US');

/** Up and down arrows move between the buttons of a list (Tab still works too). */
function arrowNav(e: KeyboardEvent) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button')];
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  const to = all[e.key === 'ArrowDown' ? Math.min(all.length - 1, at + 1) : Math.max(0, at - 1)];
  if (to) {
    e.preventDefault();
    to.focus();
  }
}

interface NavProps {
  pick: CatPick;
  counts: Map<DecorCat, number>;
  total: number;
  recent: number;
  onAll: () => void;
  onRecent: () => void;
  onCat: (c: DecorCat) => void;
}

/** Wide screens: the vertical list of categories (all, recent, then every category with its icon and count). */
export function CatNav({ pick, counts, total, recent, onAll, onRecent, onCat }: NavProps) {
  const isAll = !pick.recent && !pick.cats.length;
  return (
    <nav class="decor-nav" aria-label="หมวดของแต่งบ้าน" onKeyDown={arrowNav}>
      <button type="button" class="dcat" aria-pressed={isAll} onClick={onAll}>
        <Icon name="grid" />
        <span>ทั้งหมด</span>
        <em>{num(total)}</em>
      </button>
      {recent > 0 && (
        <button type="button" class="dcat" aria-pressed={pick.recent} onClick={onRecent}>
          <Icon name="clock" />
          <span>ใช้ล่าสุด</span>
          <em>{recent}</em>
        </button>
      )}
      <i class="dcat-sep" aria-hidden="true" />
      {CAT_KEYS.map((k) => (
        <button
          type="button"
          key={k}
          class="dcat"
          aria-pressed={!pick.recent && pick.cats.length === 1 && pick.cats[0] === k}
          onClick={() => onCat(k)}
        >
          <Icon name={catIcon(k)} />
          <span>{DECOR_CATS[k]}</span>
          <em>{counts.get(k) ?? 0}</em>
        </button>
      ))}
    </nav>
  );
}

/** Phones: the first screen is a grid of categories (after "ใช้ล่าสุด"); a tap goes into one. */
export function CatHome({
  counts,
  total,
  recentTiles,
  onAll,
  onCat,
}: Pick<NavProps, 'counts' | 'total' | 'onAll' | 'onCat'> & { recentTiles: preact.ComponentChildren }) {
  return (
    <div class="decor-home">
      {recentTiles}
      <b class="decor-sec">หมวด ({CAT_KEYS.length})</b>
      <div class="decor-cgrid">
        <button type="button" class="dct t0" onClick={onAll}>
          <Icon name="grid" />
          <span>ทั้งหมด</span>
          <small>{num(total)} ชิ้น</small>
        </button>
        {CAT_KEYS.map((k, n) => (
          <button type="button" key={k} class={`dct t${(n + 1) % 4}`} onClick={() => onCat(k)}>
            <Icon name={catIcon(k)} />
            <span>{DECOR_CATS[k]}</span>
            <small>{counts.get(k) ?? 0} ชิ้น</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The filter popover: choose several categories and the order. A custom popover (never a native select). */
export function FilterPop({
  open,
  setOpen,
  pick,
  counts,
  sort,
  setSort,
  toggleCat,
  clear,
  shown,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  pick: CatPick;
  counts: Map<DecorCat, number>;
  sort: DecorSort;
  setSort: (s: DecorSort) => void;
  toggleCat: (c: DecorCat) => void;
  clear: () => void;
  shown: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  const active = pick.cats.length + (sort === 'name' ? 1 : 0);
  return (
    <div class="decor-filter" ref={box}>
      <button
        type="button"
        ref={btn}
        class="btn decor-fbtn"
        aria-label="ตัวกรอง"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-on={active ? '1' : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon name="sliders" />
        {active > 0 && <small>{active}</small>}
      </button>
      {open && (
        <div
          class="decor-pop"
          role="dialog"
          aria-label="ตัวกรอง"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
              btn.current?.focus();
            } else arrowNav(e);
          }}
        >
          <b class="decor-sec">แสดงหมวด</b>
          <div class="decor-pop-list">
            {CAT_KEYS.map((k) => {
              const on = pick.cats.includes(k);
              return (
                <button type="button" key={k} class="dpr" role="switch" aria-checked={on} onClick={() => toggleCat(k)}>
                  <Icon name={catIcon(k)} />
                  <span>{DECOR_CATS[k]}</span>
                  <em>{counts.get(k) ?? 0}</em>
                  <i class="dsw" aria-hidden="true" />
                </button>
              );
            })}
          </div>
          <b class="decor-sec">เรียงตาม</b>
          <div class="decor-sorts">
            <button type="button" class="btn sm" aria-pressed={sort === 'default'} onClick={() => setSort('default')}>
              ตามชุดภาพ
            </button>
            <button type="button" class="btn sm" aria-pressed={sort === 'name'} onClick={() => setSort('name')}>
              ชื่อ ก-ฮ
            </button>
          </div>
          <div class="decor-pop-foot">
            <button type="button" class="btn sm" onClick={clear} disabled={!active}>
              ล้าง
            </button>
            <button type="button" class="btn sm primary" onClick={() => setOpen(false)}>
              ดู {num(shown)} ชิ้น
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

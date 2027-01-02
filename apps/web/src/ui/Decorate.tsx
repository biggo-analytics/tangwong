import { boardSetGame, isDeskItem } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  DECOR_BY_ID,
  DECOR_CATS,
  type DecorCat,
  type DecorItem,
  type DecorUse,
  decorHasTurns,
  decorNow,
  decorStyle,
  decorUse,
  decorViews,
  ensurePacks,
  GROW_STAGES,
  growStage,
  loadDecor,
  searchDecor,
} from '../art/decor';
import { pushRecentDecor, recentDecor } from '../lib/decor-recent';
import type { HouseSession } from '../lib/house';
import { HELP } from '../lib/manual';
import { toast } from '../lib/store';
import { useVisibleTick } from '../lib/visible-tick';
import { deleteDecor } from '../world/decor-tools';
import type { World } from '../world/engine';
import { HelpButton, Icon } from './common';
import { DupDelButtons } from './DecorBars';
import { CatHome, CatNav, type CatPick, countByCat, type DecorSort, FilterPop } from './DecorCatalog';
import { WalkwayCard } from './WalkwayCard';

/** What the map engine calls back into while decorating (kept fresh by the panel on every render). */
export interface DecorHooks {
  cancel: () => void;
}
const touchScreen = () => matchMedia('(pointer: coarse)').matches;

/** Whole-number scale so the pixel art stays crisp and fits a tile. */
const tileScale = (w: number, h: number) => {
  const m = Math.max(w, h);
  // a piece bigger than the tile (a dinosaur) is shown a little smaller, still crisp (pixelated)
  return m > 64 ? 64 / m : Math.max(1, Math.min(3, Math.floor(64 / m)));
};
/** The catalog is long: the grid draws this many tiles at first and more as it is scrolled. */
const PAGE = 96;

/**
 * "แต่งบ้าน": a side panel (bottom sheet on phones) that never covers the map centre. Pick furniture from the
 * catalog and click the floor to place it; placed pieces are dragged to move and clicked for turn, flip and delete
 * (the floating toolbar, {@link DecorToolbar}).
 */
export function DecorPanel({
  world,
  hooks,
  area,
  onClose,
}: {
  world: World;
  hooks: { current: DecorHooks | null };
  /** The name of the area (ADR 0053) this furnishes, left out in the house. */
  area?: string;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<CatPick>({ recent: false, cats: [] });
  const [sort, setSort] = useState<DecorSort>('default');
  const [filterOpen, setFilterOpen] = useState(false);
  // phones: the first screen is the category grid until a category, "all" or a search is chosen
  const [home, setHome] = useState(true);
  const [recentIds, setRecentIds] = useState(recentDecor);
  const [, setPackTick] = useState(0);
  const [atlas, setAtlas] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [placing, setPlacing] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const grid = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLDivElement>(null);

  useEffect(() => {
    world.setDecorMode(true);
    let alive = true;
    loadDecor().then(
      () => alive && setAtlas('ok'),
      () => alive && setAtlas('missing'),
    );
    // the pack pieces (farm and more) load as lists of their own; they join the list when they arrive
    ensurePacks()
      .then(() => alive && setPackTick((n) => n + 1))
      .catch(() => {});
    return () => {
      alive = false;
      world.setDecorMode(false);
    };
  }, [world]);

  const startPlacing = (item: string | null) => {
    setPlacing(item);
    world.setPlacing(item);
    if (item) setRecentIds(pushRecentDecor(item));
  };
  const choose = (p: CatPick) => {
    setPick(p);
    setHome(false);
  };
  const goHome = () => {
    setQ('');
    setPick({ recent: false, cats: [] });
    setHome(true);
  };

  hooks.current = { cancel: () => startPlacing(null) };

  // desks and board-game sets work only in the house: an area is not offered them
  const offered = (words: string) =>
    atlas === 'ok' ? searchDecor(words).filter((d) => !area || !(isDeskItem(d.id) || boardSetGame(d.id))) : [];
  const hits = offered(q);
  // read on every render: pieces that arrive later (a pack loaded on demand) count and search at once
  const everything = offered('');
  const counts = countByCat(everything);
  const recentItems = recentIds.flatMap((id) => {
    const d = DECOR_BY_ID.get(id);
    return d && everything.includes(d) ? [d] : [];
  });
  let list = hits;
  if (pick.recent) {
    const ok = new Set(hits);
    list = recentItems.filter((d) => ok.has(d));
  } else if (pick.cats.length) list = hits.filter((d) => pick.cats.includes(d.cat));
  if (sort === 'name') list = [...list].sort((a, b) => a.th.localeCompare(b.th, 'th'));
  const title = pick.recent
    ? 'ใช้ล่าสุด'
    : pick.cats.length === 1
      ? DECOR_CATS[pick.cats[0] as DecorCat]
      : pick.cats.length
        ? `${pick.cats.length} หมวด`
        : 'ทั้งหมด';
  // a new search or category starts from the top again
  useEffect(() => {
    setShown(PAGE);
    if (grid.current) grid.current.scrollTop = 0;
  }, [q, pick, sort]);
  // draw the next page of tiles when the end of the grid scrolls into view
  useEffect(() => {
    const end = more.current;
    if (!end || !grid.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setShown((n) => n + PAGE), {
      root: grid.current,
      rootMargin: '400px',
    });
    io.observe(end);
    return () => io.disconnect();
  }, [shown, list.length]);
  const lazy = typeof IntersectionObserver !== 'undefined';
  const visible = lazy ? list.slice(0, shown) : list;
  const close = () => {
    startPlacing(null);
    onClose();
  };

  return (
    <>
      <WalkwayCard world={world} />
      <aside class="decor cat" aria-label={area ? `แต่ง${area}` : 'แต่งบ้าน'}>
        <header>
          <h2>{area ? `แต่ง${area}` : 'แต่งบ้าน'}</h2>
          <HelpButton at={HELP.decorate} />
          <button type="button" class="btn sm primary" onClick={close}>
            เสร็จ
          </button>
        </header>
        <div class="decor-hint">
          {placing ? (
            <>
              <span>
                {touchScreen() ? 'แตะเพื่อวาง · กด "เลิกวาง" เพื่อหยุด' : 'คลิกเพื่อวาง · คลิกขวาเพื่อหมุน · Esc เลิกวาง'}
                {!touchScreen() && ' · R หมุน · F กลับด้าน'}
              </span>
              <LayerButtons current={world.placeLayer.value} onPick={(l) => (world.placeLayer.value = l)} />
              <button type="button" class="btn xs" onClick={() => startPlacing(null)}>
                เลิกวาง
              </button>
            </>
          ) : (
            <span>เลือกของจากรายการ · ลากเพื่อย้าย · คลิกเพื่อหมุน กลับด้าน หรือลบ · ลากมุมโต๊ะเพื่อยืด</span>
          )}
        </div>
        <small class="decor-keys">
          {touchScreen() ? 'กดค้างแล้วลาก เลือกหลายชิ้นเพื่อลบ' : 'Del ลบที่เลือก · Shift + ลาก เลือกหลายชิ้น'}
        </small>
        {atlas === 'missing' ? (
          <p class="decor-note">ยังไม่มีชุดภาพของแต่งบ้านในเครื่องนี้</p>
        ) : (
          <>
            <div class="decor-qrow">
              <input
                type="search"
                class="decor-q"
                aria-label="ค้นหาของแต่งบ้าน"
                placeholder="ค้นหา เช่น โคมไฟ, lamp, พรม"
                value={q}
                onInput={(e) => {
                  const v = (e.target as HTMLInputElement).value;
                  setQ(v);
                  if (v) setHome(false);
                }}
              />
              <FilterPop
                open={filterOpen}
                setOpen={setFilterOpen}
                pick={pick}
                counts={counts}
                sort={sort}
                setSort={setSort}
                toggleCat={(c) => {
                  setHome(false);
                  setPick({
                    recent: false,
                    cats: pick.cats.includes(c) ? pick.cats.filter((x) => x !== c) : [...pick.cats, c],
                  });
                }}
                clear={() => {
                  setPick({ recent: false, cats: [] });
                  setSort('default');
                }}
                shown={list.length}
              />
            </div>
            <div class="decor-body" data-home={home ? '1' : undefined}>
              <CatNav
                pick={pick}
                counts={counts}
                total={everything.length}
                recent={recentItems.length}
                onAll={() => choose({ recent: false, cats: [] })}
                onRecent={() => choose({ recent: true, cats: [] })}
                onCat={(c) => choose({ recent: false, cats: [c] })}
              />
              <CatHome
                counts={counts}
                total={everything.length}
                onAll={() => choose({ recent: false, cats: [] })}
                onCat={(c) => choose({ recent: false, cats: [c] })}
                recentTiles={
                  recentItems.length > 0 && (
                    <>
                      <b class="decor-sec">ใช้ล่าสุด</b>
                      <div class="decor-recent">
                        {recentItems.slice(0, 4).map((d) => (
                          <button
                            type="button"
                            key={d.id}
                            class="decor-rec"
                            aria-label={d.th}
                            onClick={() => startPlacing(d.id)}
                          >
                            <span class="pic">
                              <i style={decorStyle(d, tileScale(d.w, d.h))} />
                            </span>
                            <b>{d.th}</b>
                          </button>
                        ))}
                      </div>
                    </>
                  )
                }
              />
              <div class="decor-main">
                <div class="decor-crumb">
                  <button type="button" class="btn sm decor-back" aria-label="กลับไปหมวดทั้งหมด" onClick={goHome}>
                    <Icon name="back" />
                  </button>
                  <b>{title}</b>
                  <small>{list.length.toLocaleString('en-US')} ชิ้น</small>
                </div>
                <div class="decor-grid" ref={grid} data-total={list.length}>
                  {visible.map((d) => (
                    <button
                      type="button"
                      key={d.id}
                      class="decor-tile"
                      aria-pressed={placing === d.id}
                      aria-label={d.th}
                      onClick={() => startPlacing(d.id)}
                    >
                      <span class="pic">
                        <i style={decorStyle(d, tileScale(d.w, d.h))} />
                      </span>
                      <b>{d.th}</b>
                      <small>{d.en}</small>
                      <DecorTags d={d} />
                    </button>
                  ))}
                  {visible.length < list.length && <div class="decor-more" ref={more} aria-hidden="true" />}
                  {atlas === 'ok' && !list.length && <p class="decor-note">ไม่พบของที่ค้นหา</p>}
                </div>
              </div>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

/**
 * The small bar over a selected piece: turn (only when it turns), mirror, copy, delete. Delete is at once (an undo bar
 * follows, {@link DecorUndoBar}). Over a box selection the bar counts and deletes them all. Follows the camera and the zoom.
 */
export function DecorToolbar({ house, world }: { house: HouseSession; world: World }) {
  const id = world.selected.value;
  const box = world.selBox.value;
  const placed = house.decor.value.find((d) => d.id === id);
  const item = placed && DECOR_BY_ID.get(placed.item);

  // the piece is gone (someone else removed it): drop the selection
  useEffect(() => {
    if (id !== null && !placed) world.selected.value = null;
  }, [id, placed, world]);
  // a tree's stage is read again every minute
  useVisibleTick(item?.grow && !item.sized && box ? 60_000 : null);

  if (world.multi.value.length) return <MultiBar house={house} world={world} />;
  if (!placed || !item || !box) return null;
  const size = world.resizing.value;
  // while a handle is dragged the bar only tells the live size
  if (size)
    return (
      <div class="decor-bar" role="status" aria-label="ขนาด" style={{ left: `${box.x}px`, top: `${box.y}px` }}>
        <span class="decor-size">
          {size.w} × {size.h}
        </span>
      </div>
    );
  return (
    <div class="decor-bar" role="toolbar" aria-label={item.th} style={{ left: `${box.x}px`, top: `${box.y}px` }}>
      {item.grow && !item.sized && (
        <span class="decor-size">
          ปลูกเมื่อ {plantedOn(placed.at)} · ระยะ {growStage(placed.at, decorNow())}/{GROW_STAGES}
        </span>
      )}
      {/* only pieces drawn facing several ways turn; the rest would only mirror, which is กลับด้าน */}
      {decorHasTurns(item) && (
        <button
          type="button"
          class="btn xs"
          title="หรือคลิกขวาที่ของ"
          onClick={() => {
            const v = world.nextTurn(placed.id);
            if (!v) return toast(item.sized ? 'ตรงนี้ไม่มีที่พอให้ต้นใหญ่ขึ้น' : 'ตรงนี้ไม่มีที่พอให้หมุน');
            world.walk.watch({ id: placed.id, item: placed.item, x: placed.x, y: placed.y, turn: v.turn });
            house.send({ t: 'decor.set', id: placed.id, turn: v.turn, flip: v.flip });
          }}
        >
          {item.sized ? 'ปรับขนาด' : 'หมุน'}
        </button>
      )}
      {/* a board-game set is the same from both sides */}
      {!item.boardSet && !item.gameSet && (
        <button
          type="button"
          class="btn xs"
          onClick={() => house.send({ t: 'decor.set', id: placed.id, flip: !placed.flip })}
        >
          กลับด้าน
        </button>
      )}
      <LayerButtons
        current={placed.layer ?? null}
        onPick={(l) => house.send({ t: 'decor.set', id: placed.id, layer: l ?? 'auto' })}
      />
      <DupDelButtons house={house} world={world} id={placed.id} onGone={() => (world.selected.value = null)} />
    </div>
  );
}

/** "ไว้หน้า" / "ไว้หลัง": draw the piece in front of or behind what stands near it; pressing the lit one goes back to the base-line order. */
function LayerButtons({
  current,
  onPick,
}: {
  current: 'front' | 'back' | null;
  onPick: (layer: 'front' | 'back' | null) => void;
}) {
  return (
    <>
      <button
        type="button"
        class="btn xs"
        aria-pressed={current === 'front'}
        title="วาดทับของที่อยู่ใกล้ ๆ"
        onClick={() => onPick(current === 'front' ? null : 'front')}
      >
        ไว้หน้า
      </button>
      <button
        type="button"
        class="btn xs"
        aria-pressed={current === 'back'}
        title="วาดอยู่ใต้ของที่อยู่ใกล้ ๆ"
        onClick={() => onPick(current === 'back' ? null : 'back')}
      >
        ไว้หลัง
      </button>
    </>
  );
}

/** The bar over a box selection: how many, "รวมพรม", delete them all, cancel. Esc cancels and Del deletes. */
function MultiBar({ house, world }: { house: HouseSession; world: World }) {
  const box = world.multiBox.value;
  const ids = world.multi.value;
  const skipped = world.multiSkipped.value;
  if (!box) return null;
  return (
    <div class="decor-bar multi" role="toolbar" aria-label="ที่เลือก" style={{ left: `${box.x}px`, top: `${box.y}px` }}>
      <span class="decor-size" data-multi-count>
        เลือก {ids.length} ชิ้น
      </span>
      {skipped > 0 && (
        <span class="decor-size" title="ของในห้องคนอื่นหรือบนโต๊ะของคนอื่น ลบไม่ได้">
          ข้าม {skipped} ชิ้น
        </span>
      )}
      <label class="btn xs rugs">
        <input
          type="checkbox"
          checked={world.withRugs.value}
          onChange={(e) => world.setWithRugs((e.target as HTMLInputElement).checked)}
        />
        รวมพรม
      </label>
      <button
        type="button"
        class="btn xs danger"
        data-multi-del
        onClick={() => {
          deleteDecor(house, ids);
          world.clearMulti();
        }}
      >
        ลบ {ids.length} ชิ้น
      </button>
      <button type="button" class="btn xs" onClick={() => world.clearMulti()}>
        ยกเลิก
      </button>
    </div>
  );
}

/** "25 พ.ย. 14:30" for a time in ms; a piece without one says it was there from the start. */
function plantedOn(at: number | undefined): string {
  if (at === undefined) return 'ตั้งแต่แรก';
  return new Date(at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const USE_TAG: Record<DecorUse, string> = {
  sit: 'นั่งได้',
  lamp: 'เปิดไฟได้',
  sleep: 'นอนได้',
  board: 'เปิดบอร์ด',
  eat: 'กินได้',
};

/** Small tags on a catalog tile: how many ways it turns, and what people can do with it once placed. */
function DecorTags({ d }: { d: DecorItem }) {
  const ways = decorHasTurns(d) ? decorViews(d).length : 0;
  const use = decorUse(d);
  if (!ways && !use && !d.grow && !d.boardSet && !d.gameSet) return null;
  return (
    <span class="decor-tags">
      {d.grow && !d.sized && <em>โตทุกวัน · 3 วันเต็มต้น</em>}
      {d.sized && <em class="turn">ปรับได้ 4 ขนาด</em>}
      {ways > 0 && !d.sized && (
        <em class="turn" title={`หมุนได้ ${ways} ทิศ (คลิกขวาหรือกด R ตอนวาง)`}>
          หมุน {ways} ทิศ
        </em>
      )}
      {use && <em>{USE_TAG[use]}</em>}
      {d.boardSet && <em>{d.boardSet === 'spy' ? 'เล่นเกม 3 ถึง 8 คน' : 'เล่นเกม 2 คน'}</em>}
      {d.gameSet && <em>เล่นเกม {d.gameSet.seats.length} ที่นั่ง</em>}
    </span>
  );
}

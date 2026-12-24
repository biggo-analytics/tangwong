import type { LayeredLook } from '@tangwong/protocol';
import type { JSX } from 'preact';
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { CHARS, type CharLayer, type CharPart } from '../art/chars';
import { CROPS, type Crop, drawFrame, lzImages } from '../art/lzdraw';
import { t } from '../lib/i18n';
import { randomLz } from '../lib/look-lz';
import { visibleInterval } from '../lib/visible-tick';

const TABS: [CharLayer, string, string][] = [
  ['body', 'ผิว', 'Skin'],
  ['eyes', 'ตา', 'Eyes'],
  ['hair', 'ผม', 'Hair'],
  ['outfit', 'ชุด', 'Outfit'],
  ['acc', 'ประดับ', 'Extras'],
];
const CROP_OF: Record<CharLayer, Crop> = { body: 'head', eyes: 'face', hair: 'head', outfit: 'outfit', acc: 'head' };

/** The character (front still frame) cropped to part of the body, drawn at a whole-number zoom. */
function Pic({ lz, crop, zoom }: { lz: LayeredLook; crop: Crop; zoom?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [w, h, ox, oy, z0] = CROPS[crop];
  const z = zoom ?? z0;
  const key = JSON.stringify(lz);
  useEffect(() => {
    let dead = false;
    void lzImages(lz).then((ims) => {
      const g = ref.current?.getContext('2d');
      if (dead || !g) return;
      g.clearRect(0, 0, w, h);
      drawFrame(g, ims, 3, 0, ox, oy);
    });
    return () => {
      dead = true;
    };
  }, [key, crop]);
  return <canvas ref={ref} width={w} height={h} style={{ width: `${w * z}px`, height: `${h * z}px` }} />;
}

/** Big walking preview (6x), same walk row the map uses; rows are right, up, left, down. */
function Stage({ lz, dir }: { lz: LayeredLook; dir: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let dead = false;
    let cleanup: (() => void) | undefined;
    const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    void lzImages(lz).then((images) => {
      const g = ref.current?.getContext('2d');
      if (dead || !g) return;
      let stop: (() => void) | undefined;
      let frame = 0;
      const tick = () => {
        g.clearRect(0, 0, 16, 32);
        drawFrame(g, images, dir * 6 + frame, 2);
        frame = (frame + 1) % 6;
      };
      const sync = () => {
        stop?.();
        frame = 0;
        tick();
        stop = reduced?.matches ? undefined : visibleInterval(tick, 140);
      };
      reduced?.addEventListener?.('change', sync);
      sync();
      cleanup = () => {
        reduced?.removeEventListener?.('change', sync);
        stop?.();
      };
    });
    return () => {
      dead = true;
      cleanup?.();
    };
  }, [lz, dir]);
  return (
    <canvas
      ref={ref}
      class="lze-stage-cv"
      width={16}
      height={32}
      data-dir={dir}
      role="img"
      aria-label={t('ตัวอย่างตัวละคร', 'Avatar preview')}
    />
  );
}

/** A small pixel die (five pips) in the house colours. */
function Dice() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.fillStyle = '#2E2A44';
    g.fillRect(1, 0, 8, 10);
    g.fillRect(0, 1, 10, 8);
    g.fillStyle = '#F4F1EA';
    g.fillRect(1, 1, 8, 7);
    g.fillStyle = '#D8D1C3';
    g.fillRect(1, 8, 8, 1);
    g.fillStyle = '#5B5BD6';
    for (const [x, y] of [
      [2, 2],
      [7, 2],
      [4, 4],
      [2, 6],
      [7, 6],
    ] as const)
      g.fillRect(x, y, 1, 1);
  }, []);
  return <canvas ref={ref} class="lze-dice" width={10} height={10} />;
}

function groupsOf(layer: CharLayer) {
  const m = new Map<number, number[]>();
  CHARS[layer].forEach((p, i) => {
    const g = p.g ?? i;
    m.set(g, [...(m.get(g) ?? []), i]);
  });
  return m;
}

/** The layered character editor: stage, ready-made sets, then one tab of option cards plus colours. */
export function LzEditor({
  lz,
  onChange,
  onRandom,
  compact = false,
}: {
  lz: LayeredLook;
  onChange: (p: Partial<LayeredLook>) => void;
  onRandom: (l: LayeredLook) => void;
  /** First visit: only the stage and the ready-made sets show; the tabs and options open behind "แต่งเอง". */
  compact?: boolean;
}) {
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState<CharLayer>('hair');
  const [dir, setDir] = useState(3); // down
  const presets = useMemo(() => Array.from({ length: 8 }, randomLz), []);
  const set = (layer: CharLayer, i: number) => onChange({ [layer]: i });
  const parts = CHARS[tab];
  const [, th, en] = TABS.find(([l]) => l === tab)!;
  const label = t(th, en);
  const id = useId();

  let cards: JSX.Element[];
  let colours: number[] = [];
  if (tab === 'body' || tab === 'eyes') {
    cards = parts.map((_, i) => (
      <button
        type="button"
        class="lze-opt"
        key={i}
        aria-pressed={lz[tab] === i}
        aria-label={`${label} ${i + 1}`}
        onClick={() => set(tab, i)}
      >
        <Pic lz={{ ...lz, [tab]: i }} crop={CROP_OF[tab]} />
      </button>
    ));
  } else {
    const gs = groupsOf(tab);
    const cur = lz[tab];
    const curP = cur >= 0 ? parts[cur] : undefined;
    const curG = curP ? (curP.g ?? cur) : -1;
    colours = curG >= 0 ? (gs.get(curG) ?? []) : [];
    cards = [
      ...(tab === 'acc'
        ? [
            <button
              type="button"
              class="lze-opt lze-none"
              key="none"
              aria-pressed={cur < 0}
              aria-label={t('ประดับ ไม่ใส่', 'No accessory')}
              onClick={() => set('acc', -1)}
            >
              {t('ไม่ใส่', 'None')}
            </button>,
          ]
        : []),
      ...[...gs.entries()].map(([g, list]) => {
        // the colour in this style nearest to what you wear now (colour numbers differ between styles)
        const same = nearestColour(list, parts, cur);
        return (
          <button
            type="button"
            class="lze-opt"
            key={g}
            title={parts[same]?.name}
            aria-pressed={g === curG}
            aria-label={`${label} ${parts[same]?.name ?? g}`}
            onClick={() => set(tab, same)}
          >
            <Pic lz={{ ...lz, [tab]: same, ...(tab === 'hair' ? { acc: -1 } : {}) }} crop={CROP_OF[tab]} />
          </button>
        );
      }),
    ];
  }

  return (
    <div class="lze">
      <div class="lze-stage">
        <Stage lz={lz} dir={dir} />
        <div class="lze-side">
          <div class="lze-turn">
            <button
              type="button"
              class="lze-turnbtn"
              aria-label={t('หมุนซ้าย', 'Turn left')}
              onClick={() => setDir((dir + 3) % 4)}
            >
              ◀
            </button>
            <span>{t('หมุนดู', 'Turn')}</span>
            <button
              type="button"
              class="lze-turnbtn"
              aria-label={t('หมุนขวา', 'Turn right')}
              onClick={() => setDir((dir + 1) % 4)}
            >
              ▶
            </button>
          </div>
          <button type="button" class="btn sm" onClick={() => onRandom(randomLz())}>
            <Dice />
            {t('สุ่มทั้งตัว', 'Randomize')}
          </button>
        </div>
      </div>
      <div class="lze-label">{t('เริ่มจากแบบสำเร็จ', 'Start with a preset')}</div>
      <div class="lze-presets">
        {presets.map((p, i) => (
          <button type="button" key={i} aria-label={`${t('แบบสำเร็จ', 'Preset')} ${i + 1}`} onClick={() => onRandom(p)}>
            <Pic lz={p} crop="body" />
          </button>
        ))}
      </div>
      {compact && (
        <button type="button" class="btn sm ghost lze-more" aria-expanded={more} onClick={() => setMore(!more)}>
          {t('แต่งเอง', 'Customize')}
        </button>
      )}
      {(!compact || more) && (
        <>
          <div class="lze-tabs" role="tablist" aria-label={t('ปรับตัวละคร', 'Customize avatar')}>
            {TABS.map(([l, name, english], i) => (
              <button
                type="button"
                role="tab"
                key={l}
                id={`${id}-${l}`}
                aria-controls={id}
                aria-selected={tab === l}
                tabIndex={tab === l ? 0 : -1}
                onKeyDown={(e) => {
                  const next =
                    e.key === 'ArrowRight'
                      ? (i + 1) % TABS.length
                      : e.key === 'ArrowLeft'
                        ? (i + TABS.length - 1) % TABS.length
                        : e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? TABS.length - 1
                            : -1;
                  if (next < 0) return;
                  e.preventDefault();
                  const layer = TABS[next]![0];
                  setTab(layer);
                  document.getElementById(`${id}-${layer}`)?.focus();
                }}
                onClick={() => setTab(l)}
              >
                {t(name, english)}
              </button>
            ))}
          </div>
          <div id={id} class="lze-grid" role="tabpanel" aria-labelledby={`${id}-${tab}`} data-tab={tab}>
            {cards}
          </div>
          {colours.length > 0 && (
            <div class="lze-colours">
              <small>{t('สี', 'Color')}</small>
              {colours.map((i) => (
                <button
                  type="button"
                  class="lze-sw"
                  key={i}
                  aria-pressed={lz[tab] === i}
                  aria-label={`${t('สี', 'Color')} ${parts[i]?.c}`}
                  onClick={() => set(tab, i)}
                >
                  {/* the colour shown on the part it colours: head for hair/accessory, chest for clothes */}
                  <Pic
                    lz={{ ...lz, [tab]: i }}
                    crop={tab === 'outfit' ? 'torso' : 'head'}
                    zoom={tab === 'outfit' ? 3 : 2}
                  />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Of a style's colour variants, the one whose average colour is closest to the part worn now. */
function nearestColour(list: number[], parts: readonly CharPart[], cur: number): number {
  const want = cur >= 0 ? parts[cur]?.rgb : undefined;
  if (!want) return list[0]!;
  let best = list[0]!;
  let bestD = Number.POSITIVE_INFINITY;
  for (const i of list) {
    const c = parts[i]?.rgb;
    if (!c) continue;
    const d = (c[0] - want[0]) ** 2 + (c[1] - want[1]) ** 2 + (c[2] - want[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

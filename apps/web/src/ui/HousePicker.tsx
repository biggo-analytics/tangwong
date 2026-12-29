import { planSeats, planSize, STARTERS, type Starter, starterPlan } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../lib/i18n';
import { Icon, Modal } from './common';
import { drawPlan } from './plan-art';
import { STARTER_WORDS } from './starter-words';
import '../styles/house-pick.css';

const SEAT = <path d="M7 4v9h10V4M5 13h14v4H5zM7 17v3M17 17v3" />;
const MAP = <path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14" />;
const Svg = ({ children }: { children: preact.ComponentChildren }) => (
  <svg
    class="pxi"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

/** One picture of a plan, drawn again when its box changes size. */
function Plan({ id, names }: { id: Starter; names?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const paint = () => drawPlan(el, id, { names });
    paint();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(paint) : null;
    watch?.observe(el);
    return () => watch?.disconnect();
  }, [id, names]);
  return <canvas ref={cv} aria-hidden={names ? undefined : 'true'} />;
}

/**
 * Step two of making a house: the ready-made plans on equal cards, one chosen (the default is chosen already), "ดูผัง" for a bigger
 * picture with the rooms' names. The chosen plan and the house name are the caller's, so going back and forth loses neither. Escape
 * and the back arrow go one step back: from the big picture to the cards, from the cards to the name.
 */
export default function HousePicker(props: {
  name: string;
  value: Starter;
  onChange: (id: Starter) => void;
  busy: boolean;
  error: string;
  onBack: () => void;
  onCreate: () => void;
}) {
  const [view, setView] = useState<Starter | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const word = (id: Starter) => STARTER_WORDS[id];
  const pick = (id: Starter) => {
    props.onChange(id);
    queueMicrotask(() => list.current?.querySelector<HTMLElement>(`[data-starter="${id}"]`)?.focus());
  };
  const back = () => {
    if (props.busy) return;
    if (view) {
      const was = view;
      setView(null);
      setTimeout(() => list.current?.querySelector<HTMLElement>(`[data-view="${was}"]`)?.focus(), 0);
    } else props.onBack();
  };
  const arrow = (e: KeyboardEvent) => {
    const step = /^Arrow(Right|Down)$/.test(e.key) ? 1 : /^Arrow(Left|Up)$/.test(e.key) ? -1 : 0;
    if (!step || !(e.target as HTMLElement).matches('[role="radio"]')) return;
    e.preventDefault();
    const at = STARTERS.indexOf(props.value);
    pick(STARTERS[(at + step + STARTERS.length) % STARTERS.length]!);
  };
  const house = props.name.trim();
  const big = view ? word(view) : null;
  return (
    <Modal
      open
      onClose={back}
      back={back}
      icon="house"
      title={big ? t(...big.name) : t('เลือกแบบบ้าน', 'Choose a house plan')}
      sub={big ? t(...big.sub) : house}
      label={t('เลือกแบบบ้าน', 'Choose a house plan')}
    >
      {view ? (
        <div class="hp">
          <div class="hp-body">
            <div class="hp-big">
              <Plan id={view} names />
            </div>
            <p class="hp-meta">{t(...word(view).rooms)}</p>
          </div>
          <footer>
            <p>
              {t(`ราว ${planSeats(starterPlan(view))} ที่นั่ง`, `About ${planSeats(starterPlan(view))} seats`)}
              {' · '}
              {t(
                `ที่ดิน ${planSize(starterPlan(view)).w} × ${planSize(starterPlan(view)).h} ช่อง`,
                `${planSize(starterPlan(view)).w} × ${planSize(starterPlan(view)).h} tiles of land`,
              )}
            </p>
            <button
              type="button"
              class="btn primary"
              data-initial-focus
              onClick={() => {
                props.onChange(view);
                back();
              }}
            >
              {t('เลือกแบบนี้', 'Choose this plan')}
            </button>
          </footer>
        </div>
      ) : (
        <div class="hp">
          <div class="hp-body">
            <div
              ref={list}
              class="hp-cards"
              role="radiogroup"
              aria-label={t('แบบบ้าน', 'House plans')}
              onKeyDown={arrow}
            >
              {STARTERS.map((id) => {
                const on = id === props.value;
                const w = word(id);
                const seats = planSeats(starterPlan(id));
                return (
                  <div key={id} class={`hp-card${on ? ' on' : ''}`}>
                    {/* biome-ignore lint/a11y/useSemanticElements: see the group above */}
                    <button
                      type="button"
                      class="hp-pick"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on ? 0 : -1}
                      data-starter={id}
                      data-initial-focus={on ? true : undefined}
                      aria-label={`${t(...w.name)} ${t(...w.rooms)}`}
                      disabled={props.busy}
                      onClick={() => pick(id)}
                    >
                      <Plan id={id} />
                      <span class="hp-tx">
                        <b>
                          {t(...w.name)}
                          <i class="hp-ck">
                            <Icon name="check" />
                          </i>
                        </b>
                        <small>{t(...w.rooms)}</small>
                      </span>
                    </button>
                    <div class="hp-ft">
                      <span>
                        <Svg>{SEAT}</Svg>
                        {t(`ราว ${seats} ที่นั่ง`, `About ${seats} seats`)}
                      </span>
                      <button
                        type="button"
                        class="hp-lk"
                        data-view={id}
                        disabled={props.busy}
                        aria-label={t(`ดูผัง${w.name[0]}`, `See the plan of ${w.name[1]}`)}
                        onClick={() => setView(id)}
                      >
                        <Svg>{MAP}</Svg>
                        {t('ดูผัง', 'See plan')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <footer>
            {props.error ? (
              <p class="hp-err" role="alert">
                {props.error}
              </p>
            ) : (
              <p>{t('แต่งเพิ่ม ย้ายของ หรือวางผังอื่นทีหลังได้', 'You can decorate, move things or add another plan later.')}</p>
            )}
            <button type="button" class="btn primary" disabled={props.busy} onClick={props.onCreate}>
              {props.busy ? (
                <>
                  <i class="hp-spin" />
                  {t('กำลังสร้างบ้าน…', 'Creating…')}
                </>
              ) : props.error ? (
                t('ลองอีกครั้ง', 'Try again')
              ) : (
                t('สร้างบ้าน', 'Create house')
              )}
            </button>
          </footer>
        </div>
      )}
    </Modal>
  );
}

import { type BotStyle, LOCATIONS } from '@tangwong/games';
import type { Look } from '@tangwong/protocol';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { pxSvg } from '../../art/spy-icons';
import { avatarOf, drawPlaceIcon, placeCard, spyCard } from '../../art/spy-looks';
import { drawBack, drawHead, H, loadSpyArt, SCENES, W } from '../../art/spy-scenes';

/** A pixel icon of the หาสายลับ screens (SVG drawn from the game's own 9x9 format), never an emoji. */
export function Px({ name }: { name: string }) {
  return <i class="px" aria-hidden="true" dangerouslySetInnerHTML={{ __html: pxSvg(name) }} />;
}

/** Artwork is optional: leave the canvas blank on failure. The place and role are also shown in text. */
function paintWhenReady<T>(source: Promise<T>, paint: (value: T) => void | Promise<void>) {
  let active = true;
  void source
    .then((value) => {
      if (active) return paint(value);
    })
    .catch(() => undefined);
  return () => {
    active = false;
  };
}

/** A player's head (16x20) from their layered look, for the player chips. */
const BOT_FIGURES: Record<BotStyle, { outfit: number; hair: number; body: number; eyes: number }> = {
  easy: { outfit: 18, hair: 28, body: 6, eyes: 5 },
  bold: { outfit: 100, hair: 120, body: 1, eyes: 1 },
  hard: { outfit: 45, hair: 56, body: 2, eyes: 2 },
};
export function Head({ look, bot }: { look: Look | undefined | null; bot: BotStyle | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = bot ?? JSON.stringify(look?.lz ?? look?.skin ?? 0);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const a = avatarOf(look);
    const fig = bot
      ? { x: 0, base: 0, ...BOT_FIGURES[bot] }
      : { x: 0, base: 0, outfit: a.outfit ?? 74, hair: a.hair ?? 56, body: a.body, eyes: a.eyes };
    cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
    return paintWhenReady(loadSpyArt(), () => drawHead(cv, fig));
  }, [key]);
  return <canvas ref={ref} class="spy-head" width={16} height={20} />;
}

/** A 112x80 card picture shown crisp; `ready` is set when it has been drawn. */
function Scene({ pic, back }: { pic: Promise<HTMLCanvasElement> | null; back?: { floor: number; dim: boolean } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    setReady(false);
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    // Do not leave the secret picture visible while the back is loading or if it fails.
    g.clearRect(0, 0, W, H);
    if (back)
      return paintWhenReady(loadSpyArt(), () => {
        drawBack(cv, back.floor, back.dim);
        setReady(true);
      });
    if (pic)
      return paintWhenReady(pic, (src) => {
        g.drawImage(src, 0, 0);
        setReady(true);
      });
  }, [pic, back?.floor, back?.dim]);
  return (
    <canvas
      ref={ref}
      class={back ? 'spy-scene back' : 'spy-scene'}
      width={W}
      height={H}
      data-ready={ready ? '1' : '0'}
    />
  );
}

/** The location's icon (24x24). */
function PlaceIcon({ location }: { location: string | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
    if (location) return paintWhenReady(loadSpyArt(), () => drawPlaceIcon(cv, location));
  }, [location]);
  return <canvas ref={ref} class="spy-ico" width={24} height={24} />;
}

/** The mask shown instead of a hidden word. */
const mask = (n: number) => '•'.repeat(n);

/**
 * The player's card: the place (or the spy's room) in a picture with the player's own avatar, the place and role as words,
 * and the hide button. Hold the button to peek, tap it to hide or show for good.
 */
export function GameCard(props: {
  /** The place and role of a non-spy; null for the spy. */
  place: { id: string; name: string; role: string; roleIndex: number } | null;
  look: Look | undefined | null;
  /** Reported up so the folded panel's summary can hide too. */
  onHidden?: (hidden: boolean) => void;
  compact?: boolean;
}) {
  const [hidden, setHidden] = useState(false);
  const t0 = useRef(0);
  const was = useRef(false);
  const set = (h: boolean) => {
    setHidden(h);
    props.onHidden?.(h);
  };
  const up = () => {
    if (!t0.current) return;
    const held = performance.now() - t0.current > 300;
    t0.current = 0;
    // hidden before: a hold only peeked (hide again), a tap shows for good; shown before: a tap hides
    set(was.current ? held : true);
  };
  const place = props.place;
  const isSpy = !place;
  const spec = SCENES[place?.id ?? 'spy'];
  const pic = hidden ? null : isSpy ? spyCard() : placeCard(place.id, place.roleIndex, props.look);
  return (
    <article
      class={`spy-gcard${isSpy ? ' spy' : ''}${props.compact ? ' compact' : ''}`}
      data-state={hidden ? 'hidden' : 'shown'}
      aria-label="การ์ดของคุณ"
    >
      <div class="scene-box">
        {hidden ? <Scene pic={null} back={{ floor: spec?.floor ?? 0, dim: !!spec?.dim }} /> : <Scene pic={pic} />}
      </div>
      <div class="gc-info">
        <div class="gc-nm">
          <PlaceIcon location={hidden ? null : (place?.id ?? 'spy')} />
          <div>
            <small>{isSpy ? 'บทบาทลับ' : 'สถานที่'}</small>
            <b data-card-place>{hidden ? mask(isSpy ? 8 : 6) : isSpy ? 'คุณคือสายลับ' : place.name}</b>
          </div>
        </div>
        <div class="gc-role" data-card-role>
          {isSpy ? (
            hidden ? (
              mask(15)
            ) : (
              'ฟังให้ดี แล้วเดาว่าทุกคนอยู่ที่ไหน'
            )
          ) : (
            <>
              บทบาท: <b>{hidden ? mask(4) : place.role}</b>
            </>
          )}
        </div>
        <button
          type="button"
          class="gc-btn"
          aria-pressed={hidden}
          onPointerDown={() => {
            t0.current = performance.now();
            was.current = hidden;
            if (hidden) set(false);
          }}
          onPointerUp={up}
          onPointerLeave={() => {
            if (t0.current && was.current) up();
          }}
          onPointerCancel={() => {
            t0.current = 0;
          }}
          onKeyDown={(e) => {
            if (e.code === 'Space' || e.code === 'Enter') {
              e.preventDefault();
              set(!hidden);
            }
          }}
        >
          <Px name={hidden ? 'eye' : 'eyeOff'} />
          <span>{hidden ? 'แสดงการ์ด' : 'ซ่อนการ์ด'}</span>
        </button>
      </div>
    </article>
  );
}

/** A result card: the place as it was, drawn with the viewer's avatar (no hide button, nothing secret left). */
export function PlacePicture(props: { location: string; role: number; look: Look | undefined | null }) {
  return (
    <div class="scene-box">
      <Scene pic={placeCard(props.location, props.role, props.look)} />
    </div>
  );
}

/**
 * A look at a place from the list of possible places: the player's own avatar in the scene, dressed as the role they tap.
 * It starts on the first role for every place, never the role actually dealt, so it tells nothing about the real place.
 */
export function PlacePeek(props: { location: string; look: Look | undefined | null; onClose: () => void }) {
  const loc = LOCATIONS.find((l) => l.id === props.location);
  const [role, setRole] = useState(0);
  useEffect(() => setRole(0), [props.location]);
  if (!loc) return null;
  return (
    <div class="spy-peek" role="dialog" aria-label={loc.th} data-peek={loc.id}>
      <div class="spy-peek-top">
        <b>{loc.th}</b>
        <button type="button" class="spy-peek-x" aria-label="ปิด" onClick={props.onClose}>
          ✕
        </button>
      </div>
      <PlacePicture location={loc.id} role={role} look={props.look} />
      <div class="spy-peek-roles">
        {loc.roles.map((r, i) => (
          <button type="button" key={r} class="spy-peek-role" aria-pressed={role === i} onClick={() => setRole(i)}>
            {r}
          </button>
        ))}
      </div>
    </div>
  );
}

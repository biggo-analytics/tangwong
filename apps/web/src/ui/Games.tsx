import { type Decor, legacySet, type TableSummary } from '@tangwong/protocol';
import { useEffect, useRef } from 'preact/hooks';
import * as A from '../art/art.js';
import { DECOR_BY_ID, drawDecor, loadDecor, ownImage } from '../art/decor';
import { drawForestCard } from '../art/stumps.js';
import { INSTALLED, spotActOf } from '../games';
import { Modal } from './common';

/** What the games popup says about each game (the modules only carry a name). */
export const GAME_INFO: Record<string, { desc: string; pills: string[]; how: string }> = {
  pokdeng: {
    desc: 'ไพ่ป๊อกเด้งวงเสื่อใต้ถุน ผลัดกันเป็นเจ้ามือ ลงชิปแล้วลุ้นป๊อกแปดป๊อกเก้า',
    pills: ['2 ถึง 7 คน', 'ตาละ 1–2 นาที', 'ใช้ชิป'],
    how: 'ระบบแจกไพ่และคิดเงินให้ เติมบอทได้ถ้าคนไม่ครบ',
  },
  dummy: {
    desc: 'ดัมมี่บนแคร่ไม้ไผ่ เก็บไพ่ วางเกิด ฝากไพ่ แล้วน็อกให้ได้ก่อนใคร',
    pills: ['2 ถึง 4 คน', 'ราว 15 นาที', 'นับแต้ม'],
    how: 'เล่นถึงแต้มที่ตั้งไว้ ไม่ใช้ชิป เติมบอทได้',
  },
  xo: {
    desc: 'โอเอ็กซ์บนกระดานชอล์ก เรียงสามตัวให้ได้ก่อน ผลัดกันเริ่มทุกกระดาน',
    pills: ['2 คน', 'กระดานละไม่ถึงนาที', 'ไม่ใช้ชิป'],
    how: 'ชนะครบตามจำนวนกระดานที่ตั้งไว้ เล่นกับบอทได้',
  },
  hos: {
    desc: 'หมากฮอสไทยบนกระดานไม้ เดินเฉียง บังคับกิน ฮอสกินได้ไกล ผลัดกันเริ่มทุกกระดาน',
    pills: ['2 คน', 'กระดานละ 5–10 นาที', 'ไม่ใช้ชิป'],
    how: 'ชนะครบตามจำนวนกระดานที่ตั้งไว้ เล่นกับบอทได้',
  },
  chess: {
    desc: 'หมากรุกสากลบนกระดานไม้ ตัวหมากพิกเซลสามมิติ เข้าป้อม อ็องปาซองต์ เลื่อนขั้น ผลัดกันเริ่มทุกกระดาน',
    pills: ['2 คน', 'กระดานละ 10–30 นาที', 'ไม่ใช้ชิป'],
    how: 'ชนะครบตามจำนวนกระดานที่ตั้งไว้ เสนอเสมอหรือยอมแพ้ได้ เล่นกับบอทได้',
  },
  makruk: {
    desc: 'หมากรุกไทยบนกระดานไม้เรียบ ขุน เม็ด โคน ม้า เรือ เบี้ย วาดเป็นพิกเซล หงายเบี้ย นับศักดิ์กระดานและศักดิ์หมาก',
    pills: ['2 คน', 'กระดานละ 10–30 นาที', 'ไม่ใช้ชิป'],
    how: 'ชนะครบตามจำนวนกระดานที่ตั้งไว้ ระบบนับศักดิ์ให้ เสนอเสมอหรือยอมแพ้ได้ เล่นกับบอทได้',
  },
  spy: {
    desc: 'ทุกคนอยู่ที่เดียวกันยกเว้นสายลับที่ไม่รู้ว่าที่ไหน ถามตอบให้เนียนแล้วจับสายลับให้ได้ก่อนหมดเวลา คุยกันด้วยเสียงหรือแชท',
    pills: ['3 ถึง 8 คน', 'รอบละราว 8 นาที', 'ไม่ใช้ชิป'],
    how: 'ระบบแจกการ์ดสถานที่กับบทบาทให้ เติมบอทได้',
  },
  stumps: {
    desc: 'ตอไม้กลางป่า ทุกคนเลือกลับพร้อมกัน แย่งผลไม้บนตอ ขโมยตะกร้าเพื่อน หรือเก็บเข้าโพรงให้ปลอดภัย พอผลไม้ในถุงหมดเล่นอีกหนึ่งรอบแล้วนับแต้ม คะแนนสูงสุดชนะ ถ้าคะแนนเท่ากันคนที่มีลูกสนทองมากกว่าชนะ ถ้ายังเท่ากันชนะร่วมกัน',
    pills: ['3 ถึง 6 คน', 'รอบละ 10–30 วินาที หรือไม่จำกัด', 'ไม่ใช้ชิป'],
    how: 'ระบบแจกผลไม้และนับแต้มให้ เติมบอทได้',
  },
  drawguess: {
    desc: 'คนหนึ่งวาด ที่เหลือทาย ใครทายถูกก่อนได้แต้ม เล่นได้ทั้งบ้านพร้อมกัน',
    pills: ['2 คนขึ้นไป', 'ตาละ 1 นาที', 'ใช้บอร์ดใต้ถุน'],
    how: 'เปิดที่บอร์ดใต้ถุน แท็บวาดทายคำ',
  },
};

/** One entry in the popup: an installed table game, or draw & guess (which lives on the board). */
interface Entry {
  id: string;
  name: string;
  /** The map zone whose picture stands for the game. */
  zone: string;
}

export const GAME_ENTRIES: readonly Entry[] = [
  ...INSTALLED.map((g) => ({
    id: g.module.id,
    name: g.module.name,
    // a game with no spot on the map (หาสายลับ) is drawn on the under-house floor (the pok deng spot's ground)
    zone:
      [...A.ZONES, ...A.GAME_AREAS].find((z) => !!spotActOf(g.module.id) && z.act === spotActOf(g.module.id))?.id ??
      'pok',
  })),
  { id: 'drawguess', name: 'วาดทายคำ', zone: 'board' },
];

/** The game-set piece that stands for each game when the house has none placed (the catalog item and where the first house had it; the spy set has no place in the first house). */
const DEFAULT_SET: Record<string, string> = {
  pokdeng: 'legacy-pok-set',
  dummy: 'legacy-dummy-set',
  xo: 'legacy-xo-set',
  hos: 'board-hos',
  chess: 'board-chess',
  makruk: 'board-makruk',
  spy: 'spy-set',
};

/** The piece to show for a game: a game set of the house whose table plays it (one in play first), else the catalog's default one. */
function setPieceFor(game: string, tables: TableSummary[], decor: Decor[]) {
  const mine = tables.filter((t) => t.game === game);
  const pieces = decor
    .flatMap((p) => {
      const d = DECOR_BY_ID.get(p.item);
      const t = mine.find((x) => x.table === p.table);
      return d && (d.gameSet || d.boardSet) && t ? [{ p, d, t }] : [];
    })
    .sort((a, b) => Number(b.t.live) - Number(a.t.live));
  const hit = pieces[0];
  if (hit)
    return {
      d: hit.d,
      x: hit.p.x,
      y: hit.p.y,
      turn: hit.p.turn ?? 0,
      flip: !!hit.p.flip,
      pos: hit.t.board ?? null,
      live: hit.t.live,
    };
  const id = DEFAULT_SET[game];
  const d = id ? DECOR_BY_ID.get(id) : undefined;
  if (!d) return null;
  const first = legacySet(A.MAP.ver).games.find((l) => l.item === id);
  return { d, x: first?.x ?? null, y: first?.y ?? null, turn: 0, flip: false, pos: null as string | null, live: false };
}

/**
 * The picture of a game in the popup: the house map around its game piece (where the piece stands now), with the piece
 * drawn live over it (the set's own picture, the board position while a game runs), scaled up crisp. A game without a
 * piece in the house shows its default one on the floor of its map spot.
 */
function MapShot({
  zone,
  game,
  w,
  h,
  tables,
  decor,
}: {
  zone: string;
  game: string;
  w: number;
  h: number;
  tables: TableSummary[];
  decor: Decor[];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const piece = setPieceFor(game, tables, decor);
  const key = piece
    ? `${piece.d.id}|${piece.x}|${piece.y}|${piece.turn}|${piece.flip}|${piece.pos ?? ''}|${piece.live}`
    : '';
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext('2d');
    // a game with a picture of its own (ตอไม้กลางป่า has no place on the map) draws it in code
    if (cv && g && game === 'stumps') {
      drawForestCard(g, w, h);
      return;
    }
    const z = [...A.ZONES, ...A.GAME_AREAS].find((x) => x.id === zone);
    if (!cv || !g || !z) return;
    let alive = true;
    const draw = (atlas: HTMLImageElement | null) => {
      if (!alive) return;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, w, h);
      // frame the piece (or the spot's zone) with some room around it, keeping the canvas' shape
      const [zx, zy, zw, zh] = z.r;
      const pw = piece ? piece.d.w : zw;
      const ph = piece ? piece.d.h : zh;
      const onMap = !!piece && piece.x !== null && piece.y !== null;
      const cx = onMap ? piece!.x! + pw / 2 : zx + zw / 2;
      const cy = onMap ? piece!.y! - ph / 2 : zy + zh / 2;
      const scale = Math.min(w / (pw + 56), h / (ph + 48));
      const sw = w / scale;
      const sh = h / scale;
      const sx = Math.max(0, Math.min(A.WW - sw, cx - sw / 2));
      const sy = Math.max(0, Math.min(A.WH - sh, cy - sh / 2));
      g.fillStyle = '#7FB95A';
      g.fillRect(0, 0, w, h);
      // the piece is outside the first house's map (it was moved far away): show the spot's floor with it in the middle
      const inside =
        onMap &&
        cx - pw / 2 >= sx - 1 &&
        cx + pw / 2 <= sx + sw + 1 &&
        cy - ph / 2 >= sy - 1 &&
        cy + ph / 2 <= sy + sh + 1;
      const fx = inside ? sx : Math.max(0, Math.min(A.WW - sw, zx + zw / 2 - sw / 2));
      const fy = inside ? sy : Math.max(0, Math.min(A.WH - sh, zy + zh / 2 - sh / 2));
      g.drawImage(A.STATIC, fx, fy, sw, sh, 0, 0, w, h);
      if (!piece || !atlas) return;
      const bx = inside ? piece.x! : fx + (sw - pw) / 2;
      const by = inside ? piece.y! : fy + (sh + ph) / 2;
      g.save();
      g.scale(scale, scale);
      g.translate(-fx, -fy);
      drawDecor(g, atlas, piece.d, Math.round(bx), Math.round(by), piece.turn, piece.flip, undefined, undefined, {
        pos: piece.pos,
        // the spy set shows its cards while a round runs
        cards: piece.live ? 0xff : 0,
      });
      g.restore();
    };
    draw(null);
    void loadDecor()
      .then((atlas) => {
        draw(atlas);
        // a piece with a picture file of its own may still be loading
        const own = piece ? ownImage(piece.d) : null;
        if (own && !own.complete) own.addEventListener('load', () => draw(atlas), { once: true });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [zone, game, w, h, key]);
  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      class="gm-shot"
      aria-label={
        game === 'spy'
          ? 'ภาพโต๊ะหาสายลับ'
          : `ภาพ${[...A.ZONES, ...A.GAME_AREAS].find((x) => x.id === zone)?.name ?? 'ใต้ถุน'}บนแผนที่`
      }
    />
  );
}

/**
 * The games popup (the dock's "ตั้งวง"): every game as a card of the same size. The picture shows who
 * plays there now; a click goes straight to that game and sits down (or opens the board for draw & guess).
 */
export function GamesModal(props: {
  open: boolean;
  onClose: () => void;
  tables: TableSummary[];
  /** The house's placed furniture (a game's picture shows its set where it stands now, with its live board). */
  decor: Decor[];
  /** People in the draw & guess circle right now. */
  drawers: string[];
  onPlay: (game: string) => void;
  onBoard: () => void;
}) {
  return (
    <Modal open={props.open} onClose={props.onClose} icon="cards" title="เกม" sub="ชวนคนในบ้านมาเล่นด้วยกัน ไม่ต้องออกจากบ้าน">
      <div class="gm-grid">
        {GAME_ENTRIES.map((e) => {
          const info = GAME_INFO[e.id];
          const tables = props.tables.filter((t) => t.game === e.id);
          const players = e.id === 'drawguess' ? props.drawers : tables.flatMap((t) => t.players.map((p) => p.name));
          const seats = tables.reduce((n, t) => n + t.seats, 0);
          const live = tables.some((t) => t.live) || (e.id === 'drawguess' && players.length > 0);
          return (
            <button
              type="button"
              key={e.id}
              class="gm-card"
              aria-label={`เล่น${e.name}${players.length ? ` กับ ${players.join(', ')}` : ''}`}
              onClick={() => {
                props.onClose();
                if (e.id === 'drawguess') props.onBoard();
                else props.onPlay(e.id);
              }}
            >
              <span class="gm-art">
                <MapShot zone={e.zone} game={e.id} w={320} h={180} tables={props.tables} decor={props.decor} />
                <span class={`gm-tag ${live ? 'live' : ''}`}>{live ? 'กำลังเล่น' : 'ว่าง'}</span>
                <span class="gm-who">
                  {players.length ? (
                    <>
                      <b>{players.length} คนกำลังเล่น</b>
                      {players.slice(0, 4).join(', ')}
                      {players.length > 4 ? ` +${players.length - 4}` : ''}
                    </>
                  ) : (
                    'ยังไม่มีใครเล่น เปิดวงแรกได้เลย'
                  )}
                  {seats > 0 && <em>{`${players.length}/${seats} ที่`}</em>}
                </span>
              </span>
              <span class="gm-text">
                <b>{e.name}</b>
                <small>{info?.pills.join(' · ')}</small>
                <span>{info?.desc}</span>
              </span>
              <span class="gm-go">{players.length ? 'ร่วมเล่น' : 'เปิดวงเล่น'}</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

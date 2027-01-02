import type { TableSummary } from '@tangwong/protocol';
import { INSTALLED, installed } from '../games';
import { HELP } from '../lib/manual';
import { Modal } from './common';
import { GameCover } from './GameCover';
import { HowToButton } from './HowToButton';
import '../styles/howto.css';

/** What the games popup says about each game (the modules only carry a name). */
export const GAME_INFO: Record<string, { desc: string; pills: string[]; how: string }> = {
  pokdeng: {
    desc: 'ผลัดกันเป็นเจ้ามือ ลงชิปแล้วลุ้นป๊อกแปดป๊อกเก้า',
    pills: ['2 ถึง 10 คน', 'ตาละ 1–2 นาที', 'ใช้ชิป'],
    how: 'ระบบแจกไพ่และคิดชิปให้ เติมบอทได้ถ้าคนไม่ครบ',
  },
  dummy: {
    desc: 'เก็บไพ่มาเกิด วางชุด ฝากไพ่ แล้วน็อคก่อนเพื่อน',
    pills: ['2 ถึง 4 คน', 'ราว 15 นาที', 'นับแต้ม'],
    how: 'เล่นถึงแต้มที่ตั้งไว้ ไม่ใช้ชิป เติมบอทได้',
  },
  xo: {
    desc: 'เรียงให้ครบ 3 ตัวก่อนเพื่อน ผลัดกันเริ่มทุกกระดาน',
    pills: ['2 คน', 'กระดานละไม่ถึงนาที', 'ไม่ใช้ชิป'],
    how: 'ชนะครบตามจำนวนกระดานที่ตั้งไว้ เล่นกับบอทได้',
  },
  hos: {
    desc: 'เดินเฉียง กินได้ต้องกิน ฮอสกินได้ไกล ผลัดกันเริ่มทุกกระดาน',
    pills: ['2 คน', 'กระดานละ 5–10 นาที', 'ไม่ใช้ชิป'],
    how: 'ชนะครบตามจำนวนกระดานที่ตั้งไว้ เล่นกับบอทได้',
  },
  chess: {
    desc: 'รุกให้จน เข้าป้อม กินอ็องปาซองต์ และเลื่อนขั้นได้ ผลัดกันเริ่มทุกกระดาน',
    pills: ['2 คน', 'กระดานละ 10–30 นาที', 'ไม่ใช้ชิป'],
    how: 'ชนะครบตามจำนวนกระดานที่ตั้งไว้ เสนอเสมอหรือยอมแพ้ได้ เล่นกับบอทได้',
  },
  makruk: {
    desc: 'เดินหมากรุกไทย หงายเบี้ย นับศักดิ์กระดานและศักดิ์หมาก',
    pills: ['2 คน', 'กระดานละ 10–30 นาที', 'ไม่ใช้ชิป'],
    how: 'ชนะให้ครบตามที่ตั้งไว้ ระบบช่วยนับศักดิ์ ขอเสมอ ยอมแพ้ หรือเล่นกับบอทได้',
  },
  spy: {
    desc: 'มีแค่สายลับที่ไม่รู้สถานที่ ถามตอบด้วยเสียงหรือแชทเพื่อจับสายลับก่อนหมดเวลา',
    pills: ['3 ถึง 8 คน', 'รอบละราว 8 นาที', 'ไม่ใช้ชิป'],
    how: 'ระบบแจกการ์ดสถานที่กับบทบาทให้ เติมบอทได้',
  },
  stumps: {
    desc: 'แอบเลือกพร้อมกันว่าจะหยิบผลไม้ ขโมยจากเพื่อน หรือเก็บเข้าโพรง ถุงหมดเล่นอีก 1 รอบ แต้มสูงสุดชนะ ถ้าเสมอ คนที่มีลูกสนทองมากกว่าชนะ ถ้ายังเท่ากันก็ชนะร่วมกัน',
    pills: ['3 ถึง 6 คน', 'รอบละ 10–30 วินาที หรือไม่จำกัด', 'ไม่ใช้ชิป'],
    how: 'ระบบแจกผลไม้และนับแต้มให้ เติมบอทได้',
  },
  colorcue: {
    desc: 'คนหนึ่งรู้สีลับแล้วใบ้เป็นคำ คนอื่นวางหมุดบนตารางสีให้ใกล้ที่สุด ผลัดกันใบ้ทีละตา',
    pills: ['3 ถึง 8 คน', 'ตาละราว 3 นาที', 'ไม่ใช้ชิป'],
    how: 'ใบ้โดยพิมพ์หรือพูดในวง ตั้งแต้มเป้าได้ ไม่ใช้บอท',
  },
  drawguess: {
    desc: 'คนหนึ่งวาด ที่เหลือทาย ยิ่งทายถูกเร็ว ยิ่งได้แต้มมาก',
    pills: ['2 คนขึ้นไป', 'ตาละ 1 นาที', 'ใช้บอร์ดของบ้าน'],
    how: 'เปิดที่ เล่น → วงเกม หรือปุ่มตั้งวง',
  },
};

/** One entry in the popup: an installed table game, or draw & guess (which lives on the board). */
interface Entry {
  id: string;
  name: string;
}

export const GAME_ENTRIES: readonly Entry[] = [
  ...INSTALLED.map((g) => ({ id: g.module.id, name: g.module.name })),
  { id: 'drawguess', name: 'วาดทายคำ' },
];

/**
 * The games popup (the dock's "ตั้งวง"): every game as a card of the same size, with the cover it has in the game
 * gallery and who plays it now. A click goes straight to that game and sits down (or opens the board for draw & guess).
 */
export function GamesModal(props: {
  open: boolean;
  onClose: () => void;
  tables: TableSummary[];
  /** People in the draw & guess circle right now. */
  drawers: string[];
  /** Opened by ตั้งวงใหม่: every card opens another table (draw & guess still opens the board). */
  fresh?: boolean;
  onPlay: (game: string) => void;
  onBoard: () => void;
}) {
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      icon="cards"
      title={props.fresh ? 'ตั้งวงใหม่' : 'เกม'}
      help={HELP.games}
      sub={props.fresh ? 'เลือกเกม ระบบเปิดวงใหม่แล้วพาเข้าไปเลย' : 'เลือกเกมแล้วชวนเพื่อนในบ้าน'}
    >
      <div class="gm-grid">
        {GAME_ENTRIES.map((e) => {
          const info = GAME_INFO[e.id];
          const tables = props.tables.filter((t) => t.game === e.id);
          const players = e.id === 'drawguess' ? props.drawers : tables.flatMap((t) => t.players.map((p) => p.name));
          const seats = tables.reduce((n, t) => n + t.seats, 0);
          const fresh = props.fresh && e.id !== 'drawguess';
          const full = fresh && tables.length >= (installed(e.id)?.module.maxTables ?? 0);
          const live = tables.some((t) => t.live) || (e.id === 'drawguess' && players.length > 0);
          return (
            <div class="gm-cell" key={e.id}>
              <button
                type="button"
                class="gm-card"
                aria-label={
                  fresh ? `ตั้งวง${e.name}ใหม่` : `เล่น${e.name}${players.length ? ` กับ ${players.join(', ')}` : ''}`
                }
                onClick={() => {
                  props.onClose();
                  if (e.id === 'drawguess') props.onBoard();
                  else props.onPlay(e.id);
                }}
              >
                <span class="gm-art">
                  <GameCover game={e.id} />
                  {live && <span class="gm-tag">กำลังเล่น</span>}
                </span>
                <span class="gm-text">
                  <b>{e.name}</b>
                  <small>{info?.pills.join(' · ')}</small>
                  <span>{info?.desc}</span>
                </span>
                <span class="gm-who">
                  <span>
                    {players.length > 0
                      ? `${players.slice(0, 4).join(', ')}${players.length > 4 ? ` +${players.length - 4}` : ''}`
                      : 'ยังไม่มีใครเล่น'}
                  </span>
                  {seats > 0 && <em>{`${players.length}/${seats} ที่`}</em>}
                </span>
                <span class="gm-go">
                  {full ? 'วงเต็มแล้ว' : fresh ? 'ตั้งวงใหม่' : players.length ? 'ร่วมเล่น' : 'เปิดวงเล่น'}
                </span>
              </button>
              <HowToButton game={e.id} class="btn sm gm-how">
                วิธีเล่น
              </HowToButton>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

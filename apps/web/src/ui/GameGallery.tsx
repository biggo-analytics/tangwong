import type { Member, TableSummary } from '@tangwong/protocol';
import { useRef, useState } from 'preact/hooks';
import { installed } from '../games';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { HELP } from '../lib/manual';
import { toast } from '../lib/store';
import { ConfirmButton, Icon, Modal } from './common';
import { GameCover } from './GameCover';
import { GAME_ENTRIES, GAME_INFO } from './Games';
import { HowToButton } from './HowToButton';
import { tableLine } from './Tables';
import '../styles/game-gallery.css';

const GameClub = lazyOf(() => import('./GameClub').then((m) => m.GameClub));

const taglines: Record<string, string> = {
  pokdeng: 'เปิดไพ่สองใบ ลุ้นป๊อกแปดป๊อกเก้า',
  dummy: 'เก็บไพ่ให้เข้าชุด แล้วน็อกก่อนเพื่อน',
  xo: 'เรียงสามตัวให้ติด พิชิตกระดาน',
  hos: 'เดินเฉียง ข้ามหมาก พาตัวเบี้ยขึ้นฮอส',
  chess: 'วางแผนล่วงหน้า ล้อมคิงให้จนมุม',
  makruk: 'เดินโคน หนุนเม็ด เผด็จศึกขุน',
  spy: 'ถามให้เนียน จับพิรุธสายลับให้ทัน',
  stumps: 'ชิงผลไม้กลางป่า ระวังเพื่อนฉกตะกร้า',
  colorcue: 'ใบ้สีเป็นคำ ให้เพื่อนจิ้มให้ตรง',
  drawguess: 'หนึ่งคนวาด ทั้งบ้านรุมทาย',
};

interface Spot {
  id: string;
  room: string;
  act: string;
  shared: boolean;
  tables: TableSummary[];
}

interface GalleryProps {
  house: HouseSession;
  members: Member[];
  spots: Spot[];
  party: TableSummary[];
  canCreate: boolean;
  drawers: string[];
  onClose: () => void;
  onNew: () => void;
  onEnter: (table: TableSummary) => void;
  onPlay: (game: string) => void;
  onSpot: (act: string) => void;
  onBoard: () => void;
  /** Close a table (people who may run tables). */
  onCloseTable: (table: TableSummary) => void;
}

interface Card {
  game: string;
  name: string;
  names: string[];
  table?: TableSummary;
  room?: string;
  location?: string;
  number?: number;
}

function cardsFor({ spots, party, drawers }: GalleryProps): Card[] {
  const cards: Card[] = [];
  const add = (table: TableSummary, spot?: Spot) => {
    cards.push({
      game: table.game,
      name: table.name,
      names: table.players.map((p) => p.name),
      table,
      room: spot?.id ?? 'party',
      location: spot?.room,
    });
  };
  for (const spot of spots) for (const table of spot.tables) add(table, spot);
  for (const table of party) add(table);
  // Keep the house's order, including duplicate names, when friends sit down or leave.
  const counts = new Map<string, number>();
  for (const card of cards) counts.set(card.name, (counts.get(card.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const card of cards) {
    if (counts.get(card.name) === 1) continue;
    card.number = (seen.get(card.name) ?? 0) + 1;
    seen.set(card.name, card.number);
  }
  // One shortcut per game without a table. Draw & guess always lives on the board.
  for (const { id, name } of GAME_ENTRIES) {
    if (!cards.some((card) => card.game === id))
      cards.push({ game: id, name, names: id === 'drawguess' ? drawers : [] });
  }
  return cards;
}

/** ปิดวง on a card: two presses, and a plain reason instead while somebody sits there or a round runs. */
function CloseTable(p: { table: TableSummary; title: string; onClose: (t: TableSummary) => void }) {
  const why = p.table.live
    ? 'ปิดวงตอนนี้ไม่ได้ วงกำลังเล่นอยู่ รอจบตาก่อน'
    : p.table.players.some((x) => !x.bot)
      ? 'ปิดวงตอนนี้ไม่ได้ ยังมีคนนั่งอยู่ ให้ลุกจากวงก่อน'
      : null;
  if (why)
    return (
      <button type="button" class="btn sm gallery-close" aria-label={`ปิดวง ${p.title}`} onClick={() => toast(why)}>
        <Icon name="trash" />
      </button>
    );
  return (
    <ConfirmButton
      class="btn sm gallery-close"
      label=""
      icon="trash"
      aria={`ปิดวง ${p.title}`}
      confirm="กดอีกครั้งเพื่อปิดวง"
      onConfirm={() => p.onClose(p.table)}
    />
  );
}

function GalleryCard({ card, actions }: { card: Card; actions: GalleryProps }) {
  const { table, game, name, names, number } = card;
  const board = game === 'drawguess';
  const label = installed(game)?.module.name;
  const info = GAME_INFO[game];
  const players = names.join(', ');
  const detail = [card.location, players].filter(Boolean).join(' · ');
  const title = number ? `${name} · วงที่ ${number}` : name;
  const watching = table && table.players.length >= table.seats;
  const canPlay = !!table || board || actions.canCreate;
  return (
    <article class={`gallery-card${table ? ' wong' : ''}`} data-room={card.room} data-game={game}>
      <div class="gallery-cover">
        <GameCover game={game} />
        {names.length > 0 && <span class="gallery-live">{table?.live ? 'กำลังเล่น' : 'มีคนเล่น'}</span>}
        {table && actions.canCreate && <CloseTable table={table} title={title} onClose={actions.onCloseTable} />}
      </div>
      <div class="gallery-info">
        <div class="gallery-title">
          <h3 title={title}>{title}</h3>
          {table && table.round > 0 && <span>ตาที่ {table.round}</span>}
        </div>
        <div class="gallery-tagline">{taglines[game] ?? label}</div>
        <div class="gallery-detail">
          {table ? (
            <>
              {label && !name.includes(label) && <b>{label} · </b>}
              {tableLine(table)}
              {table.next && ' · กติกาใหม่ตาหน้า'}
            </>
          ) : board ? (
            'บอร์ดของบ้าน · ตาละ 1 นาที'
          ) : actions.canCreate ? (
            info?.pills[1]
          ) : (
            'เจ้าของบ้านหรือผู้ช่วยเปิดวงได้'
          )}
        </div>
        {detail && (
          <div class="gallery-place">
            <Icon name={card.location ? 'pin' : 'friends'} />
            <span>{detail}</span>
          </div>
        )}
        <div class="gallery-actions">
          <span class="seats">
            <Icon name="friends" />
            {table ? `${names.length}/${table.seats} คน` : board && players ? `${names.length} คน` : info?.pills[0]}
          </span>
          <HowToButton game={game} class="btn sm gallery-how">
            วิธีเล่น
          </HowToButton>
          {canPlay && (
            <button
              type="button"
              class={`btn sm ${table || board ? 'primary' : 'gallery-open'}`}
              disabled={table?.locked}
              title={detail || undefined}
              aria-label={table ? `${watching ? 'เข้าชม' : 'เข้า'}${title}` : board ? 'เล่นวาดทายคำ' : `เปิดวง${name}`}
              onClick={() => (table ? actions.onEnter(table) : board ? actions.onBoard() : actions.onPlay(game))}
            >
              <Icon name={table || board ? 'play' : 'plus'} />
              {table?.locked ? 'จำกัดสิทธิ์' : table ? (watching ? 'เข้าชม' : 'เข้าวง') : board ? 'เล่นเลย' : 'เปิดวง'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

const filters = ['ทั้งหมด', 'มีคนเล่น', 'วงว่าง'] as const;

export function GameGallery(props: GalleryProps) {
  const [filter, setFilter] = useState<(typeof filters)[number]>('ทั้งหมด');
  const body = useRef<HTMLDivElement>(null);
  const [club, setClub] = useState(false);
  const cards = cardsFor(props);
  const active = cards.filter((card) => card.names.length > 0);
  const empty = cards.filter((card) => card.table && !card.names.length);
  const visible = filter === 'ทั้งหมด' ? cards : filter === 'มีคนเล่น' ? active : empty;
  return (
    <Modal
      panel
      open
      icon="cards"
      title={club ? 'เกมข้ามวัน' : 'วงเกม'}
      help={HELP.games}
      sub={`${GAME_ENTRIES.length} เกม · มีคนเล่น ${active.length} วง`}
      onClose={props.onClose}
    >
      <div class="game-gallery">
        {club ? (
          <GameClub house={props.house} members={props.members} back={() => setClub(false)} />
        ) : (
          <>
            <div class="gallery-tools">
              <button class="btn sm" type="button" onClick={() => setClub(true)}>
                เล่นข้ามวัน · ทัวร์นาเมนต์
              </button>
              <fieldset aria-label="กรองวงเกม" class="gallery-filters">
                {filters.map((f) => (
                  <button
                    type="button"
                    key={f}
                    aria-pressed={filter === f}
                    onClick={() => {
                      setFilter(f);
                      body.current?.scrollTo(0, 0);
                    }}
                  >
                    {f}
                  </button>
                ))}
              </fieldset>
              {props.canCreate && (
                <button type="button" class="btn sm primary" onClick={props.onNew}>
                  <Icon name="plus" />
                  ตั้งวงใหม่
                </button>
              )}
            </div>
            <div class="gallery-scroll" ref={body}>
              {visible.length ? (
                <div class="gallery-grid">
                  {visible.map((card) => (
                    <GalleryCard key={card.table?.table ?? card.game} card={card} actions={props} />
                  ))}
                </div>
              ) : (
                <div class="gallery-empty" role="status">
                  <Icon name="cards" />
                  {filter === 'มีคนเล่น' ? 'ยังไม่มีใครนั่งเล่นในวง' : 'ตอนนี้ไม่มีวงว่าง'}
                  <button type="button" class="btn sm" onClick={() => setFilter('ทั้งหมด')}>
                    ดูทุกเกม
                  </button>
                </div>
              )}
              {filter === 'ทั้งหมด' &&
                props.spots
                  .filter((spot) => spot.shared)
                  .map((spot) => (
                    <div class="gallery-spot" key={spot.id} data-room={spot.id}>
                      <Icon name="pin" />
                      {spot.room}
                      <button type="button" class="btn sm" onClick={() => props.onSpot(spot.act)}>
                        เข้าวง
                      </button>
                    </div>
                  ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

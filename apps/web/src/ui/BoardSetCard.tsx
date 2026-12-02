import type { Decor, TableSummary } from '@tangwong/protocol';
import { SET_NAME, setGameOf } from '../art/board-set';
import { DECOR_BY_ID } from '../art/decor';
import { Icon } from './common';

/**
 * The small card of a board-game set (walk up to it or click it): the game's name, who plays or waits, and what you
 * can do: "นั่งเล่น" (a free seat; you sit in a side chair and the game screen opens) and "ดูเกม" (the same screen,
 * watching only). It opens on a click or a walk-up, never on a hover.
 */
export function BoardSetCard(props: {
  piece: Decor;
  table: TableSummary | undefined;
  at: { x: number; y: number };
  /** I sit in one of this set's chairs now. */
  seated: boolean;
  /** Every chair is taken by someone else (so no seat for me). */
  full: boolean;
  onSit: () => void;
  onWatch: () => void;
  onClose: () => void;
}) {
  const { piece, table: t } = props;
  const game = setGameOf(piece.item);
  // a game spot of the first house (the XO lawn, the pok deng mat, the dummy cot) names itself
  const name = game ? `โต๊ะ${SET_NAME[game]}` : (DECOR_BY_ID.get(piece.item)?.gameSet?.name ?? 'โต๊ะเกม');
  const free = !!t && t.players.length < t.seats && !props.full;
  const status = !t
    ? 'กำลังเปิดโต๊ะ…'
    : t.live
      ? 'กำลังเล่น'
      : !t.players.length
        ? 'ว่าง'
        : t.players.length < t.seats
          ? `รอคู่ (${t.players.length}/${t.seats})`
          : 'พร้อมเล่น';
  // the card sits by the tap, kept inside the map area
  const host = document.querySelector('.world')?.getBoundingClientRect();
  const left = Math.max(8, Math.min((host?.width ?? 800) - 278, props.at.x - (host?.left ?? 0) - 131));
  // just below the tap; near the bottom edge it goes above instead, so it never lands under the pointer and swallows the
  // second click of a double click on a chair
  const py = props.at.y - (host?.top ?? 0);
  const maxTop = (host?.height ?? 600) - 190;
  const top = Math.max(8, py + 14 > maxTop ? Math.min(maxTop, py - 190 - 8) : py + 14);
  const who = t?.players.length ? t.players.map((p) => p.name).join(' กับ ') : 'ยังไม่มีใครนั่ง';
  return (
    <div
      class="rcard deskcard boardcard"
      data-board-card={piece.id}
      data-board-table={piece.table ?? ''}
      style={{ left: `${left}px`, top: `${top}px` }}
    >
      <div class="rc-line dc-h">
        <b>{name}</b>
        <span class={`chip ${t?.live ? 'acc' : 'amb'}`}>{status}</span>
        <button type="button" class="dc-x" aria-label="ปิด" onClick={props.onClose}>
          <Icon name="close" />
        </button>
      </div>
      <small class="rc-note" data-board-who>
        {who}
        {t && ` (${t.players.length}/${t.seats})`}
      </small>
      <div class="rc-btns">
        {props.seated ? (
          <button type="button" class="btn sm primary" data-board-sit onClick={props.onSit}>
            กลับไปที่โต๊ะ
          </button>
        ) : (
          free && (
            <button type="button" class="btn sm primary" data-board-sit onClick={props.onSit}>
              นั่งเล่น
            </button>
          )
        )}
        <button type="button" class="btn sm" data-board-watch disabled={!t} onClick={props.onWatch}>
          ดูเกม
        </button>
      </div>
    </div>
  );
}

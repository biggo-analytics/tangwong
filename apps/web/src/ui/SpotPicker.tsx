import type { TableSummary } from '@tangwong/protocol';
import { type InstalledGame, installed } from '../games';
import { Modal } from './common';

/** Walking up to a spot that offers more than one game (the OX spot: โอเอ็กซ์, หมากฮอส, หมากรุกสากล or หมากรุกไทย). */
export function SpotPicker(props: {
  games: readonly InstalledGame[] | null;
  tables: TableSummary[];
  onPick: (game: string) => void;
  onClose: () => void;
}) {
  const games = props.games ?? [];
  return (
    <Modal
      open={games.length > 1}
      onClose={props.onClose}
      icon="cards"
      title="เล่นเกมอะไรดี"
      sub="ที่ลานนี้เล่นได้หลายอย่าง เลือกเกมที่จะนั่งเล่น"
      size="sm"
    >
      <div class="tpick spotpick">
        {games.map((g) => {
          const n = props.tables.filter((t) => t.game === g.module.id).length;
          return (
            <button
              type="button"
              key={g.module.id}
              class="btn"
              aria-label={`เล่น${g.module.name}`}
              onClick={() => props.onPick(g.module.id)}
            >
              <b>{g.module.name}</b>
              <small>
                {installed(g.module.id)?.screen.emptyText}
                {n > 0 ? ` · เปิดอยู่ ${n} วง` : ''}
              </small>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { decorUndo, deleteDecor, undoDelete } from '../world/decor-tools';
import type { World } from '../world/engine';

// The small decorating bars the main screen shows or the desks reuse. The big panels live in Decorate.tsx, which loads on demand.

/** What the copy button says when it cannot copy. */
export const copyRefusal = (r: 'nospot' | 'full' | 'denied') =>
  r === 'nospot' ? 'ข้าง ๆ ไม่มีที่ว่างพอให้วางสำเนา' : r === 'full' ? 'ของแต่งเต็มแล้ว ทำสำเนาเพิ่มไม่ได้' : 'ทำสำเนาชิ้นนี้ไม่ได้';

/** The bar at the top of the map while a piece is being moved. */
export function MoveBar({ world }: { world: World }) {
  const m = world.moving.value;
  if (!m) return null;
  return (
    <div class="move-bar" role="status" data-move-bar>
      <span>คลิกที่ใหม่เพื่อวาง · Esc ยกเลิก</span>
      {m.turns && (
        <button type="button" class="btn xs" onClick={() => world.turnMoving()}>
          หมุน
        </button>
      )}
      <button type="button" class="btn xs" onClick={() => world.cancelMove()}>
        ยกเลิก
      </button>
    </div>
  );
}

/** ย้าย, ทำสำเนา and ลบ (red, at once): the same two buttons over a piece on the floor and over one on a desk top. */
export function DupDelButtons(props: { house: HouseSession; world: World; id: number; onGone: () => void }) {
  const { house, world, id } = props;
  return (
    <>
      <button
        type="button"
        class="btn xs"
        data-decor-move
        title="หยิบชิ้นนี้ไปวางที่ใหม่"
        onClick={() => {
          if (!world.startMove(id)) toast('ย้ายชิ้นนี้ไม่ได้ ไม่ใช่ห้องหรือโต๊ะของคุณ');
        }}
      >
        ย้าย
      </button>
      <button
        type="button"
        class="btn xs"
        data-decor-copy
        onClick={() => {
          const r = world.duplicate(id);
          if (r !== 'ok') toast(copyRefusal(r));
        }}
      >
        ทำสำเนา
      </button>
      <button
        type="button"
        class="btn xs danger"
        data-decor-del
        onClick={() => {
          if (!world.canDeleteId(id)) return toast('ลบชิ้นนี้ไม่ได้ ไม่ใช่ห้องหรือโต๊ะของคุณ');
          deleteDecor(house, [id]);
          props.onGone();
        }}
      >
        ลบ
      </button>
    </>
  );
}

/** After a delete: "ลบ … แล้ว · เลิกทำ", for a few seconds. The house keeps the pieces for ten minutes. */
export function DecorUndoBar({ house, world }: { house: HouseSession; world: World }) {
  const u = decorUndo.value;
  if (!u) return null;
  return (
    <div class="build-undo decor-undo" role="status" data-decor-undo>
      <span>{u.text}</span>
      <button type="button" class="btn xs" onClick={() => undoDelete(house, world.restoreBlocked(u.items))}>
        เลิกทำ
      </button>
    </div>
  );
}

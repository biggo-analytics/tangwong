import { signal } from '@preact/signals';
import type { VisitTarget } from '@tangwong/protocol';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';

export const hosting = signal<{ id: string; target: VisitTarget } | null>(null);

export function GuestInvite({ house, target }: { house: HouseSession; target: VisitTarget }) {
  if ('table' in target && house.tables.value.find((t) => t.table === target.table)?.private) return null;
  return (
    <button
      class="btn sm"
      type="button"
      onClick={() => {
        if (hosting.peek()) return toast('ปิดวงแขกเดิมก่อนเปิดวงใหม่');
        hosting.value = { id: house.id, target };
      }}
    >
      เปิดห้องรอแขก
    </button>
  );
}

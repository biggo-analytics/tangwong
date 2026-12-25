import {
  type SocialAction,
  VOTE_OPTION_NAME_MAX,
  VOTE_OPTION_OPEN_MAX,
  type VoteView,
  voteOptionKey,
} from '@tangwong/protocol';
import { useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import '../styles/vote-add.css';

type ChoiceView = Extract<VoteView, { type: 'choice' }>;
type OptionView = ChoiceView['options'][number];

const send = (house: HouseSession, action: SocialAction) => {
  if (house.status.peek() !== 'open') return toast('รอเชื่อมต่อบ้านอีกครั้ง');
  house.send({ t: 'social', action });
};

/** Ids of the options that showed up after this card was first drawn (someone added them): they get the "ใหม่" chip. */
export function useFreshOptions(x: ChoiceView): Set<number> {
  const first = useRef(new Set(x.options.map((o) => o.id)));
  return new Set(x.options.filter((o) => !first.current.has(o.id)).map((o) => o.id));
}

/** Whether this viewer may drop the option now: the maker or staff any, the adder only while nobody picked it. */
export function canDrop(x: ChoiceView, o: OptionView, manage: boolean, open: boolean): boolean {
  if (!open || !x.open || x.options.length <= 1) return false;
  return manage || (!!o.mine && o.count === 0);
}

export function DropOption({ house, x, o }: { house: HouseSession; x: ChoiceView; o: OptionView }) {
  return (
    <button
      type="button"
      class="vadd-x"
      aria-label={`ลบตัวเลือก ${o.name}`}
      onClick={() => send(house, { kind: 'choice.drop', id: x.id, opt: o.id })}
    >
      ×
    </button>
  );
}

/** "เพิ่มโดย <name>" and the "ใหม่" chip under an option someone added. */
export function AddedBy({ o, fresh }: { o: OptionView; fresh: boolean }) {
  if (!o.by && !fresh) return null;
  return (
    <span class="vadd-by">
      {o.by ? `เพิ่มโดย ${o.by}` : ''}
      {fresh && <em class="vadd-new">ใหม่</em>}
    </span>
  );
}

/** The "+ เพิ่มตัวเลือก" input of a vote that others may add to. */
export function AddOption({ house, x }: { house: HouseSession; x: ChoiceView }) {
  const [name, setName] = useState('');
  const text = name.trim();
  const dup = !!text && x.options.some((o) => voteOptionKey(o.name) === voteOptionKey(text));
  const full = x.options.length >= VOTE_OPTION_OPEN_MAX;
  const submit = (e: Event) => {
    e.preventDefault();
    if (!text || dup || full) return;
    send(house, { kind: 'choice.add', id: x.id, name: text });
    setName('');
  };
  return (
    <form class="vadd" onSubmit={submit}>
      <div class="vadd-row">
        <input
          maxLength={VOTE_OPTION_NAME_MAX}
          placeholder="+ เพิ่มตัวเลือก"
          aria-label="เพิ่มตัวเลือก"
          value={name}
          disabled={full}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button type="submit" class="btn sm" disabled={!text || dup || full}>
          เพิ่ม
        </button>
      </div>
      <small role="status">
        {full
          ? `มีตัวเลือกครบ ${VOTE_OPTION_OPEN_MAX} ข้อแล้ว`
          : dup
            ? 'มีตัวเลือกนี้แล้ว'
            : `${x.options.length}/${VOTE_OPTION_OPEN_MAX} ตัวเลือก`}
      </small>
    </form>
  );
}

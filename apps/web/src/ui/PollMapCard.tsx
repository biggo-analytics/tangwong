import type { HouseSession } from '../lib/house';
import { type ChoiceView, isMinimised, mapPoll, pollFold, pollSide, RESULT_MS, setPollFold } from '../lib/poll-map';
import { toast } from '../lib/store';
import { useVisibleTick } from '../lib/visible-tick';
import { Icon } from './common';
import { AddedBy, AddOption, canDrop, DropOption, useFreshOptions } from './VoteAdd';
import '../styles/poll-map.css';

const DAY = 86_400_000;
function left(until: number, now: number) {
  const ms = until - now;
  if (ms >= DAY) return `เหลือ ${Math.floor(ms / DAY)} วัน ${Math.floor((ms % DAY) / 3_600_000)} ชม.`;
  if (ms >= 3_600_000) return `เหลือ ${Math.floor(ms / 3_600_000)} ชม. ${Math.floor((ms % 3_600_000) / 60_000)} นาที`;
  return `เหลือ ${Math.max(1, Math.ceil(ms / 60_000))} นาที`;
}
const phone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 560px)').matches;

/**
 * The vote a person with the right to has put on the map (the switch "แสดงบนแผนที่" in the vote list), as a card in one
 * corner, or a small pill. `hidden` is true while anything is open over the map (see pollCardHidden): the card then
 * leaves the screen altogether, so it can neither cover nor catch a click meant for that popover or dialog.
 */
export function PollMapCard({ house, hidden }: { house: HouseSession; hidden: boolean }) {
  useVisibleTick(15_000);
  pollFold.value;
  const now = house.serverNow();
  const x = mapPoll(house, now);
  if (!x || hidden) return null;
  return <Card house={house} x={x} now={now} />;
}

function Card({ house, x, now }: { house: HouseSession; x: ChoiceView; now: number }) {
  const side = pollSide.value;
  const open = x.closedAt === undefined && x.closeAt > now;
  const mine = x.options.some((o) => o.voted);
  const min = isMinimised(x.id, phone());
  const fresh = useFreshOptions(x);
  const manage = x.own || house.can('board');
  const unvoted = open && !mine;
  const pick = (id: number, voted: boolean) => {
    if (house.status.peek() !== 'open') return toast('รอเชื่อมต่อบ้านอีกครั้ง');
    house.send({ t: 'social', action: { kind: 'choice.pick', id: x.id, opt: id, on: !voted } });
  };
  if (min)
    return (
      <div class={`pmap mini ${side} px`} data-pmap="mini">
        <button
          type="button"
          class="pmap-pill"
          aria-label={`เปิดการ์ดโหวต ${x.title}${unvoted ? ' คุณยังไม่โหวต' : ''}`}
          onClick={() => setPollFold(x.id, false)}
        >
          <Icon name="poll" />
          <span>{x.title}</span>
          {unvoted && <i class="pmap-dot" aria-hidden="true" />}
        </button>
      </div>
    );
  const top = Math.max(1, ...x.options.map((o) => o.count));
  const total = Math.max(
    1,
    x.options.reduce((a, o) => a + o.count, 0),
  );
  const winners = x.winners ?? [];
  return (
    // biome-ignore lint/a11y/useSemanticElements: a floating card, not a form group
    <section class={`pmap ${side} px`} data-pmap="card" role="group" aria-label={`โหวต ${x.title}`}>
      <div class="pmap-h">
        <Icon name="poll" />
        <b>{x.title}</b>
        <button type="button" aria-label="ย่อการ์ดโหวต" onClick={() => setPollFold(x.id, true)}>
          <Icon name="minus" />
        </button>
      </div>
      <small class="pmap-meta">
        {open ? left(x.closeAt, now) : `ปิดแล้ว · แสดงผล ${Math.ceil(RESULT_MS / 60_000)} นาที`} · {x.voters} คนโหวต
        {unvoted && (
          <>
            {' · '}
            <em>คุณยังไม่โหวต</em>
          </>
        )}
      </small>
      {x.options.map((o) => (
        <div class="pmap-row" key={o.id}>
          <button
            type="button"
            class="pmap-opt"
            aria-pressed={o.voted}
            disabled={!open}
            onClick={() => pick(o.id, o.voted)}
          >
            <i style={{ width: `${(o.count / (open ? top : total)) * 100}%` }} aria-hidden="true" />
            <span>
              {o.voted ? '✓ ' : ''}
              {!open && winners.includes(o.id) && (
                <>
                  <Icon name="prize" />{' '}
                </>
              )}
              {o.name}
              <AddedBy o={o} fresh={fresh.has(o.id)} />
            </span>
            <span class="n">{o.count}</span>
          </button>
          {canDrop(x, o, manage, open) && <DropOption house={house} x={x} o={o} />}
        </div>
      ))}
      {open && x.open && <AddOption house={house} x={x} />}
    </section>
  );
}

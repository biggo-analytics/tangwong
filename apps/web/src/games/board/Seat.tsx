import type { BotStyle } from '@tangwong/games';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { ensurePerson, type HouseSession, Icon, me, Portrait, people, seatPortrait } from '../kit';

export const BOT_LABEL: Record<BotStyle, string> = { easy: 'บอทมือใหม่', bold: 'บอทใจกล้า', hard: 'บอทเซียน' };

/** Make sure a seated human has a face (their own look from the house roster; the bots have fixed faces). */
export function ensureSeatPerson(
  house: HouseSession,
  s: { id: string; name: string; bot: BotStyle | null },
  mine: boolean,
) {
  if (s.bot) return;
  ensurePerson(
    s.id,
    s.name,
    house.roster.value.find((x) => x.uid === s.id)?.look ??
      (mine ? me.value?.look : undefined) ?? { skin: 1, hair: 0, style: 'short', shirt: 7, pattern: 'none' },
  );
}

/** A pixel sprite (an off-screen canvas) shown crisp at `scale`. */
export function Sprite({ src, scale }: { src: HTMLCanvasElement; scale: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.width = src.width;
    cv.height = src.height;
    cv.style.width = `${src.width * scale}px`;
    cv.style.height = `${src.height * scale}px`;
    cv.getContext('2d')!.drawImage(src, 0, 0);
  }, [src, scale]);
  return <canvas ref={ref} class="bk-sprite" />;
}

/**
 * One seat: the portrait bubble (with the bot badge, the turn ring and the piece chip), the name plate, and the
 * buttons for an empty seat. It uses the app's own bubble, ring, role and plate classes, like the card tables.
 */
export function BoardSeat(p: {
  className?: string;
  seat: { id: string; name: string; bot: BotStyle | null } | null;
  mine: boolean;
  turn: boolean;
  deadline: number | null;
  now: number;
  meta: ComponentChildren;
  chip: ComponentChildren;
  say?: string;
  /** Under the plate when someone sits (kick a bot). */
  extra?: ComponentChildren;
  /** An empty seat: sit or add a bot. */
  empty: ComponentChildren;
}) {
  const s = p.seat;
  if (!s)
    return (
      <div class={`bk-seat empty ${p.className ?? ''}`}>
        <div class="bubble empty bk-bubble">
          <Icon name="plus" />
        </div>
        <div class="bk-side">
          <div class="plate">
            <b>ที่ว่าง</b>
          </div>
          <div class="bk-acts">{p.empty}</div>
        </div>
      </div>
    );
  const pid = seatPortrait(s);
  const dur = `${Math.max(0, (p.deadline ?? p.now) - p.now)}ms`;
  return (
    <div
      class={`bk-seat ${p.className ?? ''}${p.turn ? ' turn' : ''}${p.mine ? ' mine' : ''}`}
      style={{ '--dur': dur }}
    >
      <div class="bubble bk-bubble" style={{ '--bg-p': people[pid]?.bg ?? '#5B6BD0' }}>
        <Portrait pid={pid} />
        {s.bot && <span class="role bot">{BOT_LABEL[s.bot]}</span>}
        {p.turn && (
          <svg
            class="ring"
            key={p.deadline}
            viewBox="0 0 64 64"
            preserveAspectRatio="none"
            role="img"
            aria-label="เวลาของตา"
          >
            <rect x="2" y="2" width="60" height="60" rx="14" pathLength={100} />
          </svg>
        )}
        <span class="bk-chip">{p.chip}</span>
        {p.say && <div class="say show">{p.say}</div>}
      </div>
      <div class="bk-side">
        <div class={`plate${p.turn ? ' turn' : ''}`}>
          <b>{s.name}</b>
          <span class="bk-meta">{p.meta}</span>
        </div>
        {p.extra}
      </div>
    </div>
  );
}

/** A house day starts at midnight in Bangkok. Keep calendar days, never a log of visits or time spent online. */
const DAY_MS = 86_400_000;
const THAI_OFFSET = 7 * 3_600_000;
export const houseDay = (ms: number): number => Math.floor((ms + THAI_OFFSET) / DAY_MS);
export const houseDayStart = (day: number): number => day * DAY_MS - THAI_OFFSET;

export const HOUSE_LEVELS = [
  { days: 0, name: 'ก้าวแรก' },
  { days: 3, name: 'เริ่มคุ้นบ้าน' },
  { days: 7, name: 'เพื่อนร่วมวง' },
  { days: 21, name: 'ขาประจำ' },
  { days: 60, name: 'เพื่อนคู่บ้าน' },
] as const;

export function houseLevel(days: number) {
  let index = 0;
  while (index + 1 < HOUSE_LEVELS.length && days >= HOUSE_LEVELS[index + 1]!.days) index++;
  return { number: index + 1, current: HOUSE_LEVELS[index]!, next: HOUSE_LEVELS[index + 1] };
}

export const HOUSE_BADGES = ['first', 'thanks', 'host', 'notes', 'music', 'games', 'kind', 'hundred'] as const;
export type HouseBadge = (typeof HOUSE_BADGES)[number];
export const BADGE_GOAL = {
  first: 1,
  thanks: 1,
  host: 1,
  notes: 3,
  music: 3,
  games: 3,
  kind: 3,
  hundred: 100,
} as const satisfies Record<HouseBadge, number>;

type DayCount = { days: number; last: number };
type DailyBadge = 'notes' | 'music' | 'games' | 'kind';
/** Bounded, per member and house. Only this member gets the journal. There are no counterparties or contents. */
export type HouseJournal = Partial<Record<DailyBadge | 'active', DayCount>> & {
  lastThanks?: number;
  earned?: Partial<Record<Exclude<HouseBadge, 'hundred'>, number>>;
};
export type JournalAction = 'active' | 'thanks' | 'host' | DailyBadge;

export function badgeProgress(journal: HouseJournal, badge: HouseBadge, joinedDay: number, today: number) {
  const goal = BADGE_GOAL[badge];
  if (badge === 'hundred') {
    const days = Math.max(0, today - joinedDay);
    return { count: Math.min(goal, days), goal, earned: days >= goal ? joinedDay + goal : undefined };
  }
  const earned = journal.earned?.[badge];
  const count =
    badge === 'first' || badge === 'thanks' || badge === 'host'
      ? Number(earned !== undefined)
      : (journal[badge]?.days ?? 0);
  return { count: Math.min(count, goal), goal, earned };
}

/** Only a server-accepted action can move a counter. Repeats return the same object so the house can skip writes. */
export function recordJournal(before: HouseJournal, action: JournalAction, day: number): HouseJournal {
  let next = before;
  const earn = (badge: Exclude<HouseBadge, 'hundred'>) => {
    if (next.earned?.[badge] === undefined) next = { ...next, earned: { ...next.earned, [badge]: day } };
  };
  const advance = (key: DailyBadge | 'active') => {
    const old = before[key];
    if (old && old.last >= day) return;
    const days = (old?.days ?? 0) + 1;
    next = { ...next, [key]: { days, last: day } };
    if (key === 'active') earn('first');
    else if (days >= BADGE_GOAL[key]) earn(key);
  };
  // A friend's RSVP or thank-you never adds a day to someone else's activity.
  if (action === 'host') earn('host');
  else if (action === 'kind') advance('kind');
  else {
    if (action === 'thanks') {
      if (before.lastThanks !== undefined && before.lastThanks >= day) return before;
      next = { ...next, lastThanks: day };
      earn('thanks');
    } else if (action !== 'active') advance(action);
    advance('active');
  }
  return next;
}

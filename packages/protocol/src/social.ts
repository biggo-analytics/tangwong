import * as v from 'valibot';
import type { ActivityContext } from './activity';
import type { TableSummary } from './index';
import type { Look } from './look';
import {
  type AnonymousTally,
  applyVote,
  eraseVotes,
  nextVoteAlarm,
  prepareVotes,
  tickVotes,
  type Vote,
  VoteActionSchemas,
  type VoteIndex,
  type VoteView,
  viewVotes,
} from './votes';

const DAY = 86_400_000;
const count = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const id = count(1, Number.MAX_SAFE_INTEGER);
const text = (min: number, max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(min), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const to = text(1, 64);
const poses = ['stand', 'jump', 'sit', 'left', 'right'] as const;
const scenes = ['park', 'sea', 'night', 'bloom'] as const;
export const HOUSE_GIFTS = { coffee: 'กาแฟ', flower: 'ดอกไม้', letter: 'จดหมาย', present: 'กล่องของขวัญ' } as const;
export const SocialActionSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('invite'), table: text(1, 20), target: count(2, 32) }),
  v.strictObject({
    kind: v.literal('poll'),
    title: text(1, 80),
    times: v.pipe(v.array(id), v.minLength(2), v.maxLength(6)),
  }),
  v.strictObject({ kind: v.literal('vote'), id, time: id, yes: v.boolean() }),
  v.strictObject({ kind: v.literal('schedule'), id, time: id }),
  v.strictObject({
    kind: v.literal('gift'),
    to,
    item: v.picklist(['coffee', 'flower', 'letter', 'present']),
    note: text(0, 120),
  }),
  v.strictObject({ kind: v.literal('unwrap'), id }),
  v.strictObject({ kind: v.literal('photo'), scene: v.picklist(scenes), pose: v.picklist(poses) }),
  v.strictObject({ kind: v.literal('pose'), id, pose: v.nullable(v.picklist(poses)) }),
  v.strictObject({ kind: v.literal('snap'), id }),
  v.strictObject({ kind: v.literal('capsule'), to: v.nullable(to), note: text(1, 400), at: id }),
  ...VoteActionSchemas,
  v.strictObject({
    kind: v.literal('remove'),
    section: v.picklist(['invites', 'polls', 'gifts', 'album', 'capsules', 'camera']),
    id,
  }),
]);
export type SocialAction = v.InferOutput<typeof SocialActionSchema>;
export type HouseGift = keyof typeof HOUSE_GIFTS;
export type PhotoPose = (typeof poses)[number];
export type PhotoScene = (typeof scenes)[number];
type Created = { id: number; uid: string; name: string; at: number };
type Invite = Created & { table: string; target: number; until: number };
type Gift = Created & { to: string; item: HouseGift; note: string; read: boolean };
type Poll = Created & { title: string; slots: { time: number; voters: string[] }[] };
type Capsule = Created & { to: string | null; note: string; opens: number; opened: boolean };
type Subject = { uid: string; name: string; look: Look; pose: PhotoPose };
export type HousePhoto = Created & { scene: PhotoScene; people: Subject[] };
type Camera = HousePhoto & { snapAt: number };
type Mission = 'sea' | 'bloom' | 'night';
const REWARD_GOAL = 2;
export interface SocialState {
  serial: number;
  invites: Invite[];
  polls: Poll[];
  /** Choice, sign-up and anonymous-question items. Left out of state saved before they existed. */
  votes?: Vote[];
  /** The id of the choice vote shown as a card on everybody's map, if any. Left out of state saved before it existed. */
  mapVote?: number;
  gifts: Gift[];
  camera: Camera | null;
  album: HousePhoto[];
  capsules: Capsule[];
  contributions: Record<Mission, string[]>;
}
export type SocialView = Pick<SocialState, 'invites' | 'gifts' | 'album' | 'camera'> & {
  polls: (Omit<Poll, 'slots'> & { slots: { time: number; count: number; voted: boolean }[] })[];
  capsules: (Omit<Capsule, 'note'> & { note?: string })[];
  rewards: Record<Mission, { progress: number; goal: number }>;
  /** Left out by servers that predate votes. */
  votes?: VoteView[];
  /** The choice vote shown on the map (left out: none, and by older servers). */
  mapVote?: number;
};

export const initialSocial = (): SocialState => ({
  serial: 0,
  invites: [],
  polls: [],
  votes: [],
  gifts: [],
  camera: null,
  album: [],
  capsules: [],
  contributions: { sea: [], bloom: [], night: [] },
});

/** An invitation counts actual occupied seats and the host once, even before the host sits. */
export function seatsNeeded(invite: Pick<Invite, 'uid' | 'target'>, table: TableSummary) {
  const reserved = table.players.some((p) => p.uid === invite.uid) ? 0 : 1;
  return Math.max(0, Math.min(table.seats, invite.target) - table.players.length - reserved);
}

function contribute(s: SocialState, mission: Mission, uids: string[]): SocialState {
  const joined = Array.from(new Set([...s.contributions[mission], ...uids])).slice(0, REWARD_GOAL);
  return { ...s, contributions: { ...s.contributions, [mission]: joined } };
}

/** Server alarms only. No timer on a client can open a capsule early or force a picture into the album. */
export function nextSocialAlarm(s: SocialState, now: number): number | null {
  const times = [
    ...s.capsules.map((c) => (c.opened ? c.opens + 30 * DAY : c.opens)),
    ...s.invites.map((i) => i.until),
    ...s.polls.map((p) => Math.max(...p.slots.map((slot) => slot.time))),
    ...nextVoteAlarm(s.votes ?? []),
    ...(s.camera ? [s.camera.snapAt || s.camera.at + 5 * 60_000] : []),
  ];
  return times.length ? Math.max(now, Math.min(...times)) : null;
}

export function tickSocial(s: SocialState, now: number): SocialState {
  if (nextSocialAlarm(s, now) !== now) return s;
  const next: SocialState = withMapVote({
    ...s,
    invites: s.invites.filter((i) => i.until > now),
    polls: s.polls.filter((p) => p.slots.some((slot) => slot.time > now)),
    votes: tickVotes(s.votes ?? [], now),
    capsules: s.capsules
      .filter((c) => c.opens + 30 * DAY > now)
      .map((c) => (!c.opened && c.opens <= now ? { ...c, opened: true } : c)),
  });
  const camera = s.camera;
  if (!camera) return next;
  if (camera.snapAt && camera.snapAt <= now) {
    const { snapAt, ...photo } = camera;
    return contribute(
      { ...next, camera: null, album: [{ ...photo, at: snapAt }, ...s.album].slice(0, 12) },
      'night',
      photo.people.map((p) => p.uid),
    );
  }
  if (!camera.snapAt && camera.at + 5 * 60_000 <= now) next.camera = null;
  return next;
}

export function viewSocial(state: SocialState, uid: string, now: number, tally?: AnonymousTally): SocialView {
  const s = tickSocial(state, now);
  return socialFor(s, uid, now, viewVotes(s.votes ?? [], uid, tally));
}

/** One bit per time slot, in the order of the live polls. An unindexed viewer uses the original lists. */
export type PollIndex = (polls: SocialState['polls']) => ((uid: string) => Uint8Array | undefined) | undefined;

/** Compute expiry and poll totals once. Each projection still filters private gifts and capsules. */
export function prepareSocialViews(
  state: SocialState,
  now: number,
  tally?: AnonymousTally,
  index?: PollIndex,
  voteIndex?: VoteIndex,
) {
  const s = tickSocial(state, now);
  const votes = prepareVotes(s.votes ?? [], tally, voteIndex);
  const masks = index?.(s.polls);
  return (uid: string) => socialFor(s, uid, now, votes(uid), masks?.(uid));
}

function socialFor(s: SocialState, uid: string, now: number, votes: VoteView[], masks?: Uint8Array): SocialView {
  const reward = (mission: Mission) => ({ progress: s.contributions[mission].length, goal: REWARD_GOAL });
  return {
    invites: s.invites,
    polls: s.polls.map(({ slots, ...p }, i) => ({
      ...p,
      slots: slots.map((t, j) => ({
        time: t.time,
        count: t.voters.length,
        voted: masks ? (masks[i]! & (1 << j)) !== 0 : t.voters.includes(uid),
      })),
    })),
    votes,
    ...(s.mapVote === undefined ? {} : { mapVote: s.mapVote }),
    camera: s.camera,
    album: s.album,
    gifts: s.gifts.filter((g) => g.uid === uid || g.to === uid),
    capsules: s.capsules
      .filter((c) => c.to === null || c.uid === uid || c.to === uid)
      .map(({ note, ...c }) => (c.opened && c.opens <= now ? { ...c, note } : c)),
    rewards: { sea: reward('sea'), night: reward('night'), bloom: reward('bloom') },
  };
}

/** The map card follows a vote that is gone (deleted, expired, or its owner forgotten). */
function withMapVote(s: SocialState): SocialState {
  if (s.mapVote === undefined) return s;
  const { mapVote, ...rest } = s;
  return (s.votes ?? []).some((x) => x.id === mapVote) ? s : rest;
}

const unavailable = 'รายการนี้หมดเวลาแล้ว หรือคุณไม่มีสิทธิ์จัดการ';
const full = 'รายการเต็มแล้ว ลองใหม่ภายหลังหรือลบรายการเก่าก่อน';
export function applySocial(state: SocialState, a: SocialAction, ctx: ActivityContext): SocialState | string {
  const { uid, name, now } = ctx;
  const s = tickSocial(state, now);
  const serial = s.serial + 1;
  const by = { id: serial, uid, name, at: now };
  const camera = s.camera;
  const subject = (pose: PhotoPose) => ({ uid, name, look: ctx.looks[uid]!, pose });
  switch (a.kind) {
    case 'invite': {
      const table = ctx.tables.find((t) => t.table === a.table);
      if (!table || table.live || a.target > table.seats || seatsNeeded({ uid, target: a.target }, table) === 0)
        return 'เลือกวงที่ยังมีที่ว่างและยังไม่เริ่มเกม';
      if (s.invites.some((i) => i.table === a.table || i.uid === uid))
        return 'มีคำชวนอยู่แล้ว รอให้หมดเวลาหรือยกเลิกคำชวนเดิมก่อน';
      const invite = { ...by, table: a.table, target: a.target, until: now + 5 * 60_000 };
      return { ...s, serial, invites: [invite, ...s.invites] };
    }
    case 'poll': {
      if (s.polls.length >= 6 || s.polls.filter((p) => p.uid === uid).length >= 2) return full;
      if (new Set(a.times).size !== a.times.length || a.times.some((t) => t <= now || t > now + 60 * DAY))
        return 'เลือกเวลาที่ไม่ซ้ำกันภายใน 60 วันข้างหน้า';
      const slots = [...a.times].sort((x, y) => x - y).map((time) => ({ time, voters: [] as string[] }));
      return { ...s, serial, polls: [{ ...by, title: a.title, slots }, ...s.polls] };
    }
    case 'choice.new':
    case 'signup.new':
    case 'ask.new':
    case 'choice.pick':
    case 'choice.add':
    case 'choice.drop':
    case 'signup.join':
    case 'signup.leave':
    case 'ask.post':
    case 'ask.like':
    case 'ask.del':
    case 'vote.close':
    case 'vote.del': {
      const votes = applyVote(s.votes ?? [], a, ctx, serial);
      return typeof votes === 'string' ? votes : withMapVote({ ...s, serial, votes });
    }
    case 'vote.map': {
      const x = (s.votes ?? []).find((item) => item.id === a.id);
      // only an open choice vote can be put on the map, by whoever made it or the house's staff
      if (!a.on) {
        if (x && x.uid !== uid && !ctx.staff) return unavailable;
        return s.mapVote === a.id ? withMapVote({ ...s, serial, mapVote: undefined }) : s;
      }
      if (x?.type !== 'choice' || x.closedAt !== undefined || (x.uid !== uid && !ctx.staff)) return unavailable;
      return { ...s, serial, mapVote: x.id };
    }
    case 'vote':
    case 'schedule': {
      const poll = s.polls.find((p) => p.id === a.id);
      const slot = poll?.slots.find((t) => t.time === a.time && t.time > now);
      if (!poll || !slot) return unavailable;
      if (a.kind === 'schedule') {
        if (
          uid !== poll.uid ||
          !slot.voters.length ||
          poll.slots.some((t) => t.time > now && t.voters.length > slot.voters.length)
        )
          return 'ผู้สร้างเลือกเวลาที่มีคนว่างมากที่สุดได้';
        if (!ctx.schedule?.(slot.time, poll.title)) return 'ยังลงนัดไม่ได้ ลองตรวจจำนวนรายการในปฏิทิน';
        return { ...s, polls: s.polls.filter((p) => p !== poll) };
      }
      if (slot.voters.includes(uid) === a.yes) return s;
      if (a.yes && slot.voters.length >= 128) return full;
      const voters = a.yes ? [...slot.voters, uid] : slot.voters.filter((u) => u !== uid);
      const slots = poll.slots.map((t) => (t === slot ? { ...t, voters } : t));
      const result = { ...s, polls: s.polls.map((p) => (p === poll ? { ...p, slots } : p)) };
      return a.yes ? contribute(result, 'sea', [uid]) : result;
    }
    case 'gift': {
      if (uid === a.to || !ctx.members.includes(a.to)) return 'เลือกเพื่อนในบ้านเพื่อส่งของฝาก';
      const pending = s.gifts.filter((g) => !g.read);
      if (
        pending.length >= 96 ||
        pending.filter((g) => g.uid === uid).length >= 8 ||
        pending.filter((g) => g.to === a.to).length >= 12
      )
        return full;
      const gift = { ...by, to: a.to, item: a.item, note: a.note, read: false };
      return contribute({ ...s, serial, gifts: [gift, ...s.gifts] }, 'bloom', [uid]);
    }
    case 'unwrap': {
      const gift = s.gifts.find((g) => g.id === a.id && g.to === uid && !g.read);
      if (!gift) return unavailable;
      const read = [{ ...gift, read: true }, ...s.gifts.filter((g) => g.read)].slice(0, 48);
      return { ...s, gifts: [...s.gifts.filter((g) => !g.read && g !== gift), ...read] };
    }
    case 'photo': {
      if (camera || !ctx.looks[uid]) return 'มีกล้องตั้งอยู่แล้ว ลองเข้าร่วมถ่ายรูป';
      if (a.scene !== 'park' && s.contributions[a.scene].length < REWARD_GOAL) return 'ทำภารกิจเพื่อปลดล็อกฉากนี้ก่อน';
      return { ...s, serial, camera: { ...by, scene: a.scene, people: [subject(a.pose)], snapAt: 0 } };
    }
    case 'pose': {
      if (camera?.id !== a.id || !ctx.looks[uid]) return unavailable;
      if (!a.pose && uid === camera.uid) return 'เจ้าของกล้องกดยกเลิกเพื่อออกได้';
      const people = camera.people.filter((p) => p.uid !== uid);
      if (a.pose) {
        if (people.length >= 10) return full;
        people.push(subject(a.pose));
      }
      return { ...s, camera: { ...camera, people } };
    }
    case 'snap': {
      if (camera?.id !== a.id || camera.uid !== uid || camera.snapAt) return unavailable;
      return { ...s, camera: { ...camera, snapAt: now + 5000 } };
    }
    case 'capsule': {
      if (a.to !== null && (a.to === uid || !ctx.members.includes(a.to))) return 'เลือกผู้รับในบ้าน';
      if (a.at <= now || a.at > now + 366 * DAY) return 'ตั้งเวลาเปิดในอนาคตได้ไม่เกิน 366 วัน';
      if (s.capsules.length >= 48 || s.capsules.filter((c) => c.uid === uid).length >= 6) return full;
      return { ...s, serial, capsules: [{ ...by, to: a.to, note: a.note, opens: a.at, opened: false }, ...s.capsules] };
    }
    case 'remove': {
      const section = a.section;
      if (section === 'camera')
        return camera?.id === a.id && (camera.uid === uid || ctx.staff) ? { ...s, camera: null } : unavailable;
      const row = s[section].find((item) => item.id === a.id);
      if (!row) return unavailable;
      const allowed =
        row.uid === uid ||
        ('to' in row && row.to !== null ? row.to === uid : ctx.staff) ||
        ('people' in row && row.people.some((p) => p.uid === uid));
      if (!allowed) return unavailable;
      return { ...s, [section]: s[section].filter((item) => item !== row) };
    }
  }
}

/** Forget private messages in both directions, votes and opted-in photos, including a pending shutter. */
export function eraseSocial(s: SocialState, uid: string): SocialState {
  const other = (u: string) => u !== uid;
  const keep = (p: { uid: string }) => other(p.uid);
  const filterPhoto = (p: HousePhoto) => keep(p) && !p.people.some((person) => person.uid === uid);
  return withMapVote({
    ...s,
    invites: s.invites.filter(keep),
    polls: s.polls
      .filter(keep)
      .map((p) => ({ ...p, slots: p.slots.map((t) => ({ ...t, voters: t.voters.filter(other) })) })),
    votes: eraseVotes(s.votes ?? [], uid),
    gifts: s.gifts.filter((g) => keep(g) && other(g.to)),
    capsules: s.capsules.filter((c) => keep(c) && c.to !== uid),
    camera: s.camera && keep(s.camera) ? { ...s.camera, people: s.camera.people.filter(keep) } : null,
    album: s.album.filter(filterPhoto),
    contributions: {
      sea: s.contributions.sea.filter(other),
      night: s.contributions.night.filter(other),
      bloom: s.contributions.bloom.filter(other),
    },
  });
}

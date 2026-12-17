import * as v from 'valibot';
import { expect, it, vi } from 'vitest';
import {
  type ActivityContext,
  applySocial,
  DEFAULT_LOOK,
  eraseSocial,
  initialSocial,
  nextSocialAlarm,
  type SocialAction,
  type SocialState,
  SpaceClientSchema,
  seatsNeeded,
  type TableSummary,
  tickSocial,
  viewSocial,
} from '../src';

const day = 86_400_000;
const now = 1_800_000_000_000;
const table: TableSummary = {
  table: 'xo-1',
  game: 'xo',
  name: 'ทดสอบ',
  seats: 2,
  players: [],
  live: false,
  phase: 'ready',
  round: 1,
  rules: {},
  next: null,
};
function ctx(uid = 'one', changes: Partial<ActivityContext> = {}): ActivityContext {
  return {
    uid,
    name: uid,
    now,
    staff: false,
    owner: false,
    members: ['one', 'two', 'third'],
    online: ['one', 'two'],
    zone: 'yard',
    meetingZones: [],
    tables: [table],
    looks: { one: DEFAULT_LOOK, two: DEFAULT_LOOK },
    ...changes,
  };
}
function act(s: SocialState, a: SocialAction, who = ctx()) {
  const out = applySocial(s, a, who);
  if (typeof out === 'string') throw new Error(out);
  return out;
}
function denied(s: SocialState, a: SocialAction, who = ctx()) {
  expect(applySocial(s, a, who)).toEqual(expect.any(String));
}
const invite = { kind: 'invite', table: 'xo-1', target: 2 } as const;
const gift = { kind: 'gift', item: 'flower', to: 'two', note: 'private gift' } as const;
const camera = { kind: 'photo', scene: 'park', pose: 'stand' } as const;
const capsule = { kind: 'capsule', to: 'two', note: 'private letter', at: now + day } as const;
const poll = { kind: 'poll' as const, title: 'house gathering', times: [now + day * 2, now + day] };
const vote = { kind: 'vote', id: 1, time: now + day, yes: true } as const;
const snap = { kind: 'snap', id: 1 } as const;
const pose = { kind: 'pose', id: 1, pose: 'jump' } as const;
const schedule = { kind: 'schedule', id: 1, time: now + day } as const;
const remove = { kind: 'remove', section: 'camera', id: 1 } as const;

it('only accepts typed, bounded inputs without a claimed identity, pose, look or opening flag', () => {
  const ok = (action: unknown) => v.safeParse(SpaceClientSchema, { v: 1, t: 'social', action }).success;
  for (const action of [
    invite,
    poll,
    vote,
    schedule,
    gift,
    { kind: 'unwrap', id: 2 },
    camera,
    pose,
    snap,
    capsule,
    remove,
  ]) {
    expect(ok(action)).toBe(true);
    expect(ok({ ...action, uid: 'spoof' })).toBe(false);
  }
  for (const action of [
    { ...capsule, note: ' ' },
    { ...capsule, note: 'a'.repeat(401) },
    { ...capsule, opened: true },
    { ...gift, note: 'a\nb' },
    { ...pose, look: DEFAULT_LOOK },
    { ...poll, times: [1] },
    { ...poll, times: Array(7).fill(1) },
  ])
    expect(ok(action)).toBe(false);
});
it('checks table capacity and live seats, prevents duplicate invites and expires after five minutes', () => {
  const s = initialSocial();
  expect(nextSocialAlarm(s, now)).toBeNull();
  denied(s, { ...invite, target: 3 });
  denied(s, { ...invite, table: 'xo-2' });
  denied(s, invite, ctx('one', { tables: [{ ...table, live: true }] }));
  expect(seatsNeeded({ uid: 'one', target: 2 }, table)).toBe(1);
  const playing = { ...table, players: [{ uid: 'two', name: 'two', bot: false }] };
  expect(seatsNeeded({ uid: 'two', target: 2 }, playing)).toBe(1);
  denied(s, invite, ctx('one', { tables: [playing] }));
  const invited = act(s, invite);
  denied(invited, invite, ctx('two'));
  const cancel = { ...remove, section: 'invites' } as const;
  denied(invited, cancel, ctx('two'));
  expect(act(invited, cancel, ctx('two', { staff: true })).invites).toEqual([]);
  expect(nextSocialAlarm(invited, now)).toBe(now + 300000);
  expect(tickSocial(invited, now + 299999)).toBe(invited);
  expect(tickSocial(invited, now + 300000).invites).toEqual([]);
});
it('aggregates multiple preferences privately and lets only the creator book one winning slot', () => {
  const s = initialSocial();
  for (const t of [now, now + day, now + 61 * day]) denied(s, { ...poll, times: [now + day, t] });
  const p = act(s, poll);
  denied(act(p, poll), poll);
  denied(p, schedule);
  denied(p, { ...vote, id: 2 });
  denied(p, vote, ctx('one', { now: now + day }));
  expect(tickSocial(p, now + 2 * day).polls).toEqual([]);
  const chosen = act(p, vote, ctx('two'));
  expect(act(chosen, vote, ctx('two'))).toBe(chosen);
  expect(viewSocial(chosen, 'two', now).polls[0]?.slots[0]).toEqual({ time: now + day, count: 1, voted: true });
  expect(viewSocial(chosen, 'third', now).polls[0]?.slots[0]?.voted).toBe(false);
  expect(act(chosen, { ...vote, yes: false }, ctx('two')).polls[0]?.slots[0]?.voters).toEqual([]);
  const result = act(act(chosen, { ...vote, time: now + 2 * day }), vote);
  expect(viewSocial(result, 'two', now).rewards.sea.progress).toBe(2);
  denied(result, { ...schedule, time: now + 2 * day });
  denied(result, schedule, ctx('two'));
  denied(result, schedule, ctx('one', { schedule: () => false }));
  const add = vi.fn(() => true);
  const after = act(result, schedule, ctx('one', { schedule: add }));
  denied(after, schedule, ctx('one', { schedule: add }));
  expect(add).toHaveBeenCalledExactlyOnceWith(now + day, poll.title);
  expect(after.polls).toEqual([]);
});
it('retains offline gifts privately, restricts opening and deletion and caps pending messages', () => {
  const s = initialSocial();
  for (const to of ['one', 'outsider']) denied(s, { ...gift, to });
  let given = act(s, gift, ctx('one', { online: ['one'] }));
  expect(viewSocial(given, 'third', now).gifts).toEqual([]);
  expect(viewSocial(given, 'one', now).gifts).toHaveLength(1);
  expect(viewSocial(given, 'two', now).gifts[0]?.note).toBe(gift.note);
  denied(given, { ...remove, section: 'gifts' }, ctx('third', { staff: true }));
  const unwrap = { kind: 'unwrap', id: 1 } as const;
  denied(given, unwrap);
  const opened = act(given, unwrap, ctx('two'));
  expect(opened.gifts[0]?.read).toBe(true);
  denied(opened, unwrap, ctx('two'));
  expect(act(opened, { ...remove, section: 'gifts' }, ctx('two')).gifts).toEqual([]);
  for (let i = 0; i < 7; i++) given = act(given, gift);
  denied(given, gift);
  expect(given.contributions.bloom).toEqual(['one']);
  const back = act(given, { ...gift, to: 'one' }, ctx('two'));
  expect(act(back, { ...camera, scene: 'bloom' }).camera?.scene).toBe('bloom');
});
it('keeps capsules sealed across reconnects until server time, including for the sender, then expires them', () => {
  const s = initialSocial();
  denied(s, { ...capsule, to: 'one' });
  denied(s, { ...capsule, to: 'other' });
  denied(s, { ...capsule, at: now });
  denied(s, { ...capsule, at: now + 367 * day });
  const sent = act(act(s, capsule), { ...capsule, at: now + day * 2, to: null, note: 'for everyone' });
  const restored: SocialState = JSON.parse(JSON.stringify(sent));
  expect(nextSocialAlarm(restored, now)).toBe(capsule.at);
  for (const who of ['one', 'two', 'third']) {
    const view = viewSocial(restored, who, capsule.at - 1);
    expect(view.capsules).toHaveLength(who === 'third' ? 1 : 2);
    for (const c of view.capsules) expect(c).not.toHaveProperty('note');
  }
  const opened = tickSocial(restored, capsule.at);
  expect(viewSocial(opened, 'two', capsule.at).capsules[1]?.note).toBe(capsule.note);
  expect(viewSocial(opened, 'third', capsule.at + day).capsules).toMatchObject([{ note: 'for everyone' }]);
  expect(nextSocialAlarm(opened, capsule.at)).toBe(capsule.at + day);
  expect(tickSocial(opened, capsule.at + 31 * day).capsules).toEqual([]);
  const cancel = { ...remove, section: 'capsules' } as const;
  denied(restored, cancel, ctx('third', { staff: true }));
  expect(act(restored, cancel).capsules).toHaveLength(1);
  let many = s;
  for (let i = 0; i < 6; i++) many = act(many, capsule);
  denied(many, capsule);
});
it('uses explicit opt-in and server avatar looks, allows changing poses, and captures only once', () => {
  const s = initialSocial();
  denied(s, { ...camera, scene: 'night' });
  denied(s, pose);
  const lobby = act(s, camera);
  denied(lobby, camera);
  denied(lobby, { ...pose, pose: null });
  denied(lobby, snap, ctx('two'));
  denied(lobby, remove, ctx('two'));
  expect(act(lobby, remove).camera).toBeNull();
  expect(tickSocial(lobby, now + 300000).camera).toBeNull();
  const ready = act(act(lobby, pose, ctx('two')), { ...pose, pose: 'sit' }, ctx('two'));
  expect(ready.camera?.people).toMatchObject([{ uid: 'one' }, { uid: 'two', pose: 'sit', look: DEFAULT_LOOK }]);
  expect(act(ready, { ...pose, pose: null }, ctx('two')).camera?.people).toHaveLength(1);
  const waiting = act(ready, snap);
  denied(waiting, snap);
  expect(nextSocialAlarm(waiting, now)).toBe(now + 5000);
  expect(tickSocial(waiting, now + 4999)).toBe(waiting);
  const captured = tickSocial(waiting, now + 5000);
  expect(captured.camera).toBeNull();
  expect(captured.album).toMatchObject([{ at: now + 5000, people: ready.camera?.people }]);
  expect(tickSocial(captured, now + 5100)).toBe(captured);
  expect(act(captured, { ...camera, scene: 'night' }).camera?.scene).toBe('night');
  const del = { ...remove, section: 'album' } as const;
  denied(captured, del, ctx('third'));
  expect(act(captured, del, ctx('two')).album).toEqual([]);
  expect(eraseSocial(captured, 'two').album).toEqual([]);
});
it('clears received and authored information, votes, progress and pending photo after forgetting', () => {
  let s = act(initialSocial(), poll);
  s = act(s, vote, ctx('two'));
  s = act(s, gift);
  s = act(s, capsule);
  s = act(s, invite, ctx('two'));
  s = act(s, camera);
  s = act(s, { ...pose, id: s.camera!.id }, ctx('two'));
  expect(JSON.stringify(eraseSocial(s, 'two'))).not.toContain('"two"');
  expect(JSON.stringify(eraseSocial(s, 'one'))).not.toContain('"one"');
  expect(eraseSocial(s, 'one').camera).toBeNull();
});

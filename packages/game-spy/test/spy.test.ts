import { type GameCtx, seededRng } from '@tangwong/game-sdk';
import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import {
  ACCUSE_SECONDS,
  applySpy,
  createSpy,
  dealRoles,
  drawPlaces,
  FINAL_SECONDS,
  GUESS_SECONDS,
  LOCATION_COUNT,
  LOCATIONS,
  locationOf,
  MAX_ACCUSATIONS,
  parseSpyRules,
  restoreSpy,
  SEATS,
  type SpyAction,
  type SpyState,
  safeSpyRules,
  spy,
  spyBotStep,
  viewSpy,
} from '../src/index';

const ctx = (seed = 1, now = 1_000_000): GameCtx => ({ rng: seededRng(seed), now });

/** Run actions in order; any rejection fails the test with its code. */
function run(s: SpyState, actions: SpyAction[], c: GameCtx = ctx()): SpyState {
  let cur = s;
  for (const a of actions) {
    const r = applySpy(cur, a, c);
    if (!r.ok) throw new Error(`${a.t} rejected: ${r.code}`);
    cur = r.state;
  }
  return cur;
}
const sit = (seat: number, bot: 'easy' | 'bold' | 'hard' | null = null): SpyAction => ({
  t: 'sit',
  seat,
  id: bot ? `bot:${bot}-${seat}` : `p${seat}`,
  name: `ผู้เล่น ${seat}`,
  chips: 0,
  bot,
});
const idOf = (s: SpyState, seat: number) => s.seats[seat]!.id;

/** A table of `n` people seated at 0..n-1 and a round dealt with this seed. */
function started(n: number, seed = 3, rules: Partial<{ locations: number; minutes: number }> = {}): SpyState {
  const base = createSpy(parseSpyRules(rules));
  const seated = run(
    base,
    Array.from({ length: n }, (_, i) => sit(i)),
  );
  return run(seated, [{ t: 'start', id: 'p0' }], ctx(seed));
}
const nonSpy = (s: SpyState) => s.seats.flatMap((x, i) => (x && i !== s.spy ? [i] : []));

describe('the places', () => {
  it('has 40 places with six roles each and unique ids', () => {
    expect(LOCATION_COUNT).toBe(40);
    expect(new Set(LOCATIONS.map((l) => l.id)).size).toBe(40);
    for (const l of LOCATIONS) {
      expect(l.roles).toHaveLength(6);
      expect(new Set(l.roles).size).toBe(6);
    }
  });

  it('resolves saved IDs and leaves a hidden or unknown place undisclosed', () => {
    for (const place of LOCATIONS) expect(locationOf(place.id)).toBe(place);
    for (const id of [null, undefined, '', 'unknown', 'constructor']) expect(locationOf(id)).toBeNull();
  });

  it('defaults missing rules and rejects invalid timer bounds without coercion', () => {
    expect(parseSpyRules(null)).toEqual({ locations: 30, minutes: 8 });
    for (const minutes of [3, 15]) expect(safeSpyRules({ minutes })).toEqual({ locations: 30, minutes });
    for (const minutes of [2, 3.5, 16, '8', null]) expect(safeSpyRules({ minutes })).toBeNull();
  });

  it('draws the chosen number of different places from the pool', () => {
    for (const k of [20, 30, 40]) {
      const set = drawPlaces(k, seededRng(k));
      expect(set).toHaveLength(k);
      expect(new Set(set).size).toBe(k);
      expect(set.every((id) => LOCATIONS.some((l) => l.id === id))).toBe(true);
    }
    // a different seed gives a different draw of 20
    expect(drawPlaces(20, seededRng(1))).not.toEqual(drawPlaces(20, seededRng(2)));
  });
});

describe('dealing a round', () => {
  it('needs three players', () => {
    const two = run(createSpy(parseSpyRules({})), [sit(0), sit(1)]);
    const r = applySpy(two, { t: 'start', id: 'p0' }, ctx());
    expect(r).toMatchObject({ ok: false, code: 'need_players' });
    const nobody = applySpy(createSpy(parseSpyRules({})), { t: 'start', id: 'p0' }, ctx());
    expect(nobody).toMatchObject({ ok: false, code: 'not_seated' });
  });

  it.each([3, 4, 5, 6, 7, 8])('one spy and a role for everyone else with %i players', (n) => {
    for (let seed = 1; seed <= 25; seed++) {
      const s = started(n, seed);
      expect(s.phase).toBe('play');
      expect(s.round).toBe(1);
      expect(s.spy).not.toBeNull();
      expect(s.seats[s.spy!]).not.toBeNull();
      expect(s.roles.filter((r) => r !== null)).toHaveLength(n - 1);
      expect(s.roles[s.spy!]).toBeNull();
      const roles = nonSpy(s).map((i) => s.roles[i]!);
      expect(roles.every((r) => r >= 0 && r < 6)).toBe(true);
      // roles differ while there are at most six of them
      if (n - 1 <= 6) expect(new Set(roles).size).toBe(n - 1);
      expect(s.set).toContain(s.location);
      expect(s.deadline).toBe(1_000_000 + 8 * 60_000);
    }
  });

  it('shares roles only when seven players need them', () => {
    const roles = dealRoles([0, 1, 2, 3, 4, 5, 6, 7], 0, seededRng(4));
    expect(roles[0]).toBeNull();
    expect(new Set(roles.filter((r) => r !== null)).size).toBe(6);
  });

  it('draws the secret place from the places in play, whatever the setup', () => {
    for (const k of [20, 30, 40]) {
      const s = started(4, 9, { locations: k });
      expect(s.set).toHaveLength(k);
      expect(s.set).toContain(s.location);
    }
  });

  it('can have any seat as the spy and any place as the secret over many rounds', () => {
    const spies = new Set<number>();
    const places = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const s = started(5, seed);
      spies.add(s.spy!);
      places.add(s.location!);
    }
    expect(spies.size).toBe(5);
    expect(places.size).toBeGreaterThan(25);
  });

  it('is set up by any seated player before the round, and refuses a bad setup', () => {
    const t = run(createSpy(parseSpyRules({})), [sit(0), sit(1), sit(2)]);
    expect(applySpy(t, { t: 'setup', id: 'p9', locations: 20 }, ctx())).toMatchObject({ code: 'not_seated' });
    expect(applySpy(t, { t: 'setup', id: 'p1', locations: 25 }, ctx())).toMatchObject({ code: 'bad_rules' });
    const set = run(t, [{ t: 'setup', id: 'p1', locations: 20, minutes: 5 }]);
    expect(set.rules).toEqual({ locations: 20, minutes: 5 });
    // leaving a field out keeps it
    expect(run(set, [{ t: 'setup', id: 'p2', locations: 40 }]).rules).toEqual({ locations: 40, minutes: 5 });
    const live = run(set, [{ t: 'start', id: 'p0' }]);
    expect(live.set).toHaveLength(20);
    expect(live.deadline).toBe(1_000_000 + 5 * 60_000);
    expect(applySpy(live, { t: 'setup', id: 'p1', locations: 40 }, ctx())).toMatchObject({ code: 'in_round' });
  });
});

describe('what each player may see', () => {
  it('tells non-spies the place and their role, and the spy only that they are the spy', () => {
    const s = started(5, 7);
    const spyView = viewSpy(s, idOf(s, s.spy!));
    expect(spyView.card).toEqual({ spy: true });
    expect(JSON.stringify(spyView)).not.toContain(`"location":"${s.location}"`);
    for (const i of nonSpy(s)) {
      const v = viewSpy(s, idOf(s, i));
      expect(v.card).toEqual({ spy: false, location: s.location, role: s.roles[i] });
      expect(v.you).toBe(i);
    }
    const watcher = viewSpy(s, null);
    expect(watcher.card).toBeNull();
    expect(JSON.stringify(watcher)).not.toContain(`"location":"${s.location}"`);
    for (const v of [spyView, watcher, viewSpy(s, idOf(s, nonSpy(s)[0]!))]) {
      expect(v.result).toBeNull();
      expect(JSON.stringify(v)).not.toContain('"roles"');
    }
    expect(spyView.set).toHaveLength(30);
  });

  it('shows everything when the round is over', () => {
    const s = started(4, 2);
    const done = run(s, [{ t: 'guess', id: idOf(s, s.spy!), location: s.location! }]);
    const v = viewSpy(done, null);
    expect(v.card).toBeNull();
    expect(v.result).toMatchObject({ spy: s.spy, location: s.location, outcome: 'guess_right' });
  });
});

describe('the spy guesses the place', () => {
  it('wins with the right place and gets 2 points', () => {
    const s = started(5, 11);
    const spyId = idOf(s, s.spy!);
    const done = run(s, [{ t: 'guess', id: spyId, location: s.location! }]);
    expect(done.phase).toBe('over');
    expect(done.result).toMatchObject({ outcome: 'guess_right', winner: 'spy', guess: s.location });
    expect(done.seats[s.spy!]!.score).toBe(2);
    expect(done.seats.filter((x, i) => x && i !== s.spy && x.score !== 0)).toHaveLength(0);
    expect(done.deadline).toBeNull();
  });

  it('loses with a wrong place: the others get 1 point each', () => {
    const s = started(5, 11);
    const wrong = s.set.find((id) => id !== s.location)!;
    const done = run(s, [{ t: 'guess', id: idOf(s, s.spy!), location: wrong }]);
    expect(done.result).toMatchObject({ outcome: 'guess_wrong', winner: 'crew', guess: wrong });
    expect(done.seats[s.spy!]!.score).toBe(0);
    for (const i of nonSpy(s)) expect(done.seats[i]!.score).toBe(1);
    expect(done.result!.points.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it('is only for the spy, only a place in play, and only during a round', () => {
    const s = started(4, 5, { locations: 20 });
    const [other] = nonSpy(s);
    expect(applySpy(s, { t: 'guess', id: idOf(s, other!), location: s.location! }, ctx())).toMatchObject({
      code: 'not_spy',
    });
    const out = LOCATIONS.find((l) => !s.set.includes(l.id))!.id;
    expect(applySpy(s, { t: 'guess', id: idOf(s, s.spy!), location: out }, ctx())).toMatchObject({
      code: 'not_in_play',
    });
    expect(applySpy(s, { t: 'guess', id: 'stranger', location: s.location! }, ctx())).toMatchObject({
      code: 'not_seated',
    });
    const over = run(s, [{ t: 'guess', id: idOf(s, s.spy!), location: s.location! }]);
    expect(applySpy(over, { t: 'guess', id: idOf(s, s.spy!), location: s.location! }, ctx())).toMatchObject({
      code: 'not_playing',
    });
  });

  it('may happen while an accusation is open', () => {
    const s = started(4, 6);
    const [a, b] = nonSpy(s) as [number, number];
    const open = run(s, [{ t: 'accuse', id: idOf(s, a), target: b }]);
    expect(open.phase).toBe('vote');
    const done = run(open, [{ t: 'guess', id: idOf(s, s.spy!), location: s.location! }]);
    expect(done.result?.outcome).toBe('guess_right');
  });
});

describe('an accusation', () => {
  it('catches the spy when a majority of the others agree: nothing is revealed, the spy gets one last guess', () => {
    const s = started(5, 8);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    const open = run(s, [{ t: 'accuse', id: idOf(s, a), target: s.spy! }]);
    expect(open.phase).toBe('vote');
    expect(open.vote).toMatchObject({ kind: 'accuse', by: a, target: s.spy });
    // 5 players: 4 voters besides the spy, the accuser already agreed; two more yes = 3 of 4
    const one = run(open, [{ t: 'ballot', id: idOf(s, b), yes: true }]);
    expect(one.phase).toBe('vote');
    const now = 1_000_000;
    const caught = run(one, [{ t: 'ballot', id: idOf(s, c), yes: true }]);
    // still playing: no result, the place and roles stay secret, the vote is closed
    expect(caught.phase).toBe('play');
    expect(caught.caught).toBe(s.spy);
    expect(caught.result).toBeNull();
    expect(caught.vote).toBeNull();
    expect(caught.deadline).toBe(now + GUESS_SECONDS * 1000);
    for (const seat of caught.seats) expect(seat?.score ?? 0).toBe(0);
    const watcher = viewSpy(caught, null);
    expect(watcher.caught).toBe(s.spy);
    expect(watcher.result).toBeNull();
    expect(JSON.stringify(watcher)).not.toContain(`"location":"${s.location}"`);
    expect(viewSpy(caught, idOf(s, s.spy!)).card).toEqual({ spy: true });
    expect(viewSpy(caught, idOf(s, a)).card).toMatchObject({ spy: false, location: s.location });
  });

  it('a caught spy who guesses the place wins; a wrong guess hands the win to the group', () => {
    const s = started(5, 8);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    const caught = run(s, [
      { t: 'accuse', id: idOf(s, a), target: s.spy! },
      { t: 'ballot', id: idOf(s, b), yes: true },
      { t: 'ballot', id: idOf(s, c), yes: true },
    ]);
    const right = run(caught, [{ t: 'guess', id: idOf(s, s.spy!), location: s.location! }]);
    expect(right.phase).toBe('over');
    expect(right.caught).toBeNull();
    expect(right.result).toMatchObject({ outcome: 'guess_right', winner: 'spy', location: s.location });
    expect(right.seats[s.spy!]!.score).toBe(2);
    const wrong = s.set.find((id) => id !== s.location)!;
    const lost = run(caught, [{ t: 'guess', id: idOf(s, s.spy!), location: wrong }]);
    expect(lost.result).toMatchObject({ outcome: 'guess_wrong', winner: 'crew', guess: wrong });
    for (const i of nonSpy(s)) expect(lost.seats[i]!.score).toBe(1);
  });

  it('a caught spy who does not guess in time loses: the group wins and the place is revealed', () => {
    const s = started(5, 8);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    const caught = run(s, [
      { t: 'accuse', id: idOf(s, a), target: s.spy! },
      { t: 'ballot', id: idOf(s, b), yes: true },
      { t: 'ballot', id: idOf(s, c), yes: true },
    ]);
    expect(applySpy(caught, { t: 'timeout' }, ctx(1, caught.deadline! - 1))).toMatchObject({
      ok: false,
      code: 'not_due',
    });
    const done = run(caught, [{ t: 'timeout' }], ctx(1, caught.deadline!));
    expect(done.phase).toBe('over');
    expect(done.result).toMatchObject({ outcome: 'caught', winner: 'crew', accused: s.spy, location: s.location });
    for (const i of nonSpy(s)) expect(done.seats[i]!.score).toBe(1);
    expect(done.seats[s.spy!]!.score).toBe(0);
  });

  it('nobody can accuse again while the caught spy is guessing, and an old saved table loads', () => {
    const s = started(5, 8);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    const caught = run(s, [
      { t: 'accuse', id: idOf(s, a), target: s.spy! },
      { t: 'ballot', id: idOf(s, b), yes: true },
      { t: 'ballot', id: idOf(s, c), yes: true },
    ]);
    expect(applySpy(caught, { t: 'accuse', id: idOf(s, b), target: c }, ctx())).toMatchObject({
      ok: false,
      code: 'caught',
    });
    const { caught: _gone, ...old } = caught;
    expect(restoreSpy(old as SpyState).caught).toBeNull();
  });

  it('a bot spy that is caught guesses at once; a person is left to guess', () => {
    const s = started(5, 8);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    const caught = run(s, [
      { t: 'accuse', id: idOf(s, a), target: s.spy! },
      { t: 'ballot', id: idOf(s, b), yes: true },
      { t: 'ballot', id: idOf(s, c), yes: true },
    ]);
    expect(spyBotStep(caught, ctx())).toBeNull();
    const seats = caught.seats.map((x, i) => (x && i === s.spy ? { ...x, bot: 'hard' as const } : x));
    const step = spyBotStep({ ...caught, seats }, ctx());
    expect(step).toMatchObject({ t: 'guess', id: seats[s.spy!]!.id });
    expect(s.set).toContain((step as { location: string }).location);
  });

  it('lets the spy win when an innocent is accused and the others agree', () => {
    const s = started(4, 9);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    // 4 players, accused b: voters are a, c and the spy
    const done = run(s, [
      { t: 'accuse', id: idOf(s, a), target: b },
      { t: 'ballot', id: idOf(s, s.spy!), yes: true },
    ]);
    expect(done.phase).toBe('over');
    expect(done.result).toMatchObject({ outcome: 'innocent', winner: 'spy', accused: b });
    expect(done.seats[s.spy!]!.score).toBe(2);
    expect(c).toBeDefined();
  });

  it('needs a real majority: yes and no tie does not pass', () => {
    const s = started(5, 12);
    const [a, b, c, d] = nonSpy(s) as [number, number, number, number];
    // accused d: voters a, b, c and the spy (4): a agrees by accusing; b says no, c says no -> 1 yes of 4, refused at 2 no
    const open = run(s, [{ t: 'accuse', id: idOf(s, a), target: d }]);
    const after1 = run(open, [{ t: 'ballot', id: idOf(s, b), yes: false }]);
    // 1 yes, 1 no of 4: still open (a tie does not decide)
    expect(after1.phase).toBe('vote');
    const refused = run(after1, [{ t: 'ballot', id: idOf(s, c), yes: false }]);
    expect(refused.phase).toBe('play');
    expect(refused.tried).toEqual([d]);
    expect(refused.vote).toBeNull();
  });

  it('refused: the round timer is paused during the vote and resumes with the time left', () => {
    const s = started(3, 4);
    const [a, b] = nonSpy(s) as [number, number];
    const t0 = 1_000_000;
    const later = ctx(1, t0 + 60_000);
    const open = run(s, [{ t: 'accuse', id: idOf(s, a), target: b }], later);
    expect(open.left).toBe(8 * 60_000 - 60_000);
    expect(open.deadline).toBe(t0 + 60_000 + ACCUSE_SECONDS * 1000);
    // the other voter (the spy) disagrees: 1 yes of 2, refused
    const back = run(open, [{ t: 'ballot', id: idOf(s, s.spy!), yes: false }], ctx(1, t0 + 70_000));
    expect(back.phase).toBe('play');
    expect(back.deadline).toBe(t0 + 70_000 + 8 * 60_000 - 60_000);
    expect(back.left).toBeNull();
  });

  it('uncounted votes are "no" when the vote times out', () => {
    const s = started(5, 14);
    const [a] = nonSpy(s) as [number];
    const open = run(s, [{ t: 'accuse', id: idOf(s, a), target: s.spy! }]);
    expect(applySpy(open, { t: 'timeout' }, ctx(1, open.deadline! - 1))).toMatchObject({ code: 'not_due' });
    const t = applySpy(open, { t: 'timeout' }, ctx(1, open.deadline!));
    expect(t.ok && t.state.phase).toBe('play');
    expect(t.ok && t.state.tried).toEqual([s.spy]);
  });

  it('can be asked of each player once a round, never of yourself, and not while voting', () => {
    const s = started(4, 15);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    expect(applySpy(s, { t: 'accuse', id: idOf(s, a), target: a }, ctx())).toMatchObject({ code: 'self' });
    expect(applySpy(s, { t: 'accuse', id: idOf(s, a), target: 7 }, ctx())).toMatchObject({ code: 'bad_target' });
    expect(applySpy(s, { t: 'accuse', id: 'stranger', target: b }, ctx())).toMatchObject({ code: 'not_seated' });
    const open = run(s, [{ t: 'accuse', id: idOf(s, a), target: b }]);
    expect(applySpy(open, { t: 'accuse', id: idOf(s, c), target: a }, ctx())).toMatchObject({ code: 'voting' });
    expect(applySpy(open, { t: 'ballot', id: idOf(s, b), yes: true }, ctx())).toMatchObject({ code: 'accused' });
    expect(applySpy(open, { t: 'ballot', id: idOf(s, a), yes: false }, ctx())).toMatchObject({ code: 'voted' });
    expect(applySpy(open, { t: 'ballot', id: 'stranger', yes: false }, ctx())).toMatchObject({ code: 'not_seated' });
    expect(applySpy(open, { t: 'suspect', id: idOf(s, c), target: a }, ctx())).toMatchObject({ code: 'no_vote' });
    // 4 players: voters besides b are a, c, the spy; c says no, the spy no: refused, and b can be accused again
    const back = run(open, [
      { t: 'ballot', id: idOf(s, c), yes: false },
      { t: 'ballot', id: idOf(s, s.spy!), yes: false },
    ]);
    expect(back.phase).toBe('play');
    const again = applySpy(back, { t: 'accuse', id: idOf(s, c), target: b }, ctx());
    expect(again.ok && again.state.vote).toMatchObject({ kind: 'accuse', target: b });
    expect(applySpy(back, { t: 'ballot', id: idOf(s, c), yes: true }, ctx())).toMatchObject({ code: 'no_vote' });
  });

  it('is open to each person a few times a round, so that nobody can stop the clock for good', () => {
    const s = started(3, 15);
    const [a, b] = nonSpy(s) as [number, number];
    const by = (seat: number): SpyAction => ({ t: 'accuse', id: idOf(s, seat), target: seat === a ? b : a });
    let cur = s;
    for (let i = 0; i < MAX_ACCUSATIONS; i++) cur = run(cur, [by(a), { t: 'ballot', id: idOf(s, s.spy!), yes: false }]);
    expect(applySpy(cur, by(a), ctx())).toMatchObject({ code: 'accused_enough' });
    // the others still have theirs, and so has everybody in the next round
    expect(applySpy(cur, by(b), ctx())).toMatchObject({ ok: true });
    const over = run(cur, [{ t: 'guess', id: idOf(s, s.spy!), location: s.location! }]);
    const next = run(over, [{ t: 'start', id: 'p0' }], ctx(15));
    expect(applySpy(next, by(a), ctx())).toMatchObject({ ok: true });
    // a round that was saved before accusations were counted goes on
    const { accused: _, ...older } = s;
    expect(applySpy(older, by(a), ctx())).toMatchObject({ ok: true });
  });

  it('is shown to everyone with the ballots', () => {
    const s = started(4, 15);
    const [a, b] = nonSpy(s) as [number, number];
    const open = run(s, [{ t: 'accuse', id: idOf(s, a), target: b }]);
    const v = viewSpy(open, idOf(s, b));
    expect(v.vote).toMatchObject({ kind: 'accuse', by: a, target: b });
    expect(v.vote!.ballots![a]).toBe(1);
    expect(v.vote!.voted[a]).toBe(true);
  });
});

describe('the timer ends', () => {
  it('opens a final vote, and the spy loses when one clear leader is the spy', () => {
    const s = started(4, 17);
    const end = ctx(1, s.deadline!);
    const final = run(s, [{ t: 'timeout' }], end);
    expect(final.phase).toBe('vote');
    expect(final.vote).toMatchObject({ kind: 'final', by: null, target: null });
    expect(final.deadline).toBe(s.deadline! + FINAL_SECONDS * 1000);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    const ballots: SpyAction[] = [
      { t: 'suspect', id: idOf(s, a), target: s.spy! },
      { t: 'suspect', id: idOf(s, b), target: s.spy! },
      { t: 'suspect', id: idOf(s, c), target: a },
    ];
    let cur = run(final, ballots);
    // the final ballots are secret until the vote ends
    expect(viewSpy(cur, idOf(s, a)).vote!.ballots).toBeNull();
    expect(viewSpy(cur, idOf(s, a)).vote!.mine).toBe(s.spy);
    expect(viewSpy(cur, idOf(s, b)).vote!.voted.filter(Boolean)).toHaveLength(3);
    cur = run(cur, [{ t: 'suspect', id: idOf(s, s.spy!), target: b }]);
    expect(cur.phase).toBe('over');
    expect(cur.result).toMatchObject({ outcome: 'final_caught', winner: 'crew', accused: s.spy });
    expect(cur.result!.ballots).toHaveLength(SEATS);
  });

  it('lets the spy win on a tie or on the wrong person', () => {
    const s = started(4, 17);
    const [a, b, c] = nonSpy(s) as [number, number, number];
    const final = run(s, [{ t: 'timeout' }], ctx(1, s.deadline!));
    // a tie: two for the spy, two for a
    const tie = run(final, [
      { t: 'suspect', id: idOf(s, a), target: s.spy! },
      { t: 'suspect', id: idOf(s, b), target: s.spy! },
      { t: 'suspect', id: idOf(s, c), target: a },
      { t: 'suspect', id: idOf(s, s.spy!), target: a },
    ]);
    expect(tie.result).toMatchObject({ outcome: 'final_missed', winner: 'spy', accused: null });
    expect(tie.seats[s.spy!]!.score).toBe(2);
    // everyone wrong
    const wrong = run(final, [
      { t: 'suspect', id: idOf(s, a), target: b },
      { t: 'suspect', id: idOf(s, b), target: c },
      { t: 'suspect', id: idOf(s, c), target: a },
      { t: 'suspect', id: idOf(s, s.spy!), target: a },
    ]);
    expect(wrong.result).toMatchObject({ outcome: 'final_missed', winner: 'spy', accused: a });
  });

  it('settles with the votes cast when the final vote times out; nobody voting is a spy win', () => {
    const s = started(4, 18);
    const [a, b] = nonSpy(s) as [number, number];
    const final = run(s, [{ t: 'timeout' }], ctx(1, s.deadline!));
    const partial = run(final, [
      { t: 'suspect', id: idOf(s, a), target: s.spy! },
      { t: 'suspect', id: idOf(s, b), target: s.spy! },
    ]);
    expect(partial.phase).toBe('vote');
    const done = run(partial, [{ t: 'timeout' }], ctx(1, final.deadline!));
    expect(done.result?.outcome).toBe('final_caught');
    const nobody = run(final, [{ t: 'timeout' }], ctx(1, final.deadline!));
    expect(nobody.result).toMatchObject({ outcome: 'final_missed', winner: 'spy', accused: null });
  });

  it('refuses a vote for yourself or an empty seat, and lets a player change their mind', () => {
    const s = started(3, 19);
    const final = run(s, [{ t: 'timeout' }], ctx(1, s.deadline!));
    const [a, b] = nonSpy(s) as [number, number];
    expect(applySpy(final, { t: 'suspect', id: idOf(s, a), target: a }, ctx())).toMatchObject({ code: 'self' });
    expect(applySpy(final, { t: 'suspect', id: idOf(s, a), target: 6 }, ctx())).toMatchObject({ code: 'bad_target' });
    expect(applySpy(final, { t: 'suspect', id: 'stranger', target: a }, ctx())).toMatchObject({ code: 'not_seated' });
    const changed = run(final, [
      { t: 'suspect', id: idOf(s, a), target: b },
      { t: 'suspect', id: idOf(s, a), target: s.spy! },
    ]);
    expect(changed.vote!.ballots[a]).toBe(s.spy);
    expect(applySpy(s, { t: 'timeout' }, ctx(1, s.deadline! - 1))).toMatchObject({ code: 'not_due' });
  });
});

describe('seats, rules and the table around the round', () => {
  it('seats, refuses doubles and bad seats, and lets people leave between rounds only', () => {
    let t = createSpy(parseSpyRules({}));
    expect(applySpy(t, sit(8), ctx())).toMatchObject({ code: 'bad_seat' });
    t = run(t, [sit(0), sit(1), sit(2)]);
    expect(applySpy(t, sit(0), ctx())).toMatchObject({ code: 'seat_taken' });
    expect(applySpy(t, { ...(sit(5) as object), id: 'p0' } as SpyAction, ctx())).toMatchObject({
      code: 'already_seated',
    });
    expect(applySpy(t, { t: 'leave', id: 'nobody' }, ctx())).toMatchObject({ code: 'not_seated' });
    const live = run(t, [{ t: 'start', id: 'p0' }]);
    expect(applySpy(live, sit(3), ctx())).toMatchObject({ code: 'in_round' });
    expect(applySpy(live, { t: 'leave', id: 'p1' }, ctx())).toMatchObject({ code: 'in_round' });
    expect(applySpy(live, { t: 'start', id: 'p1' }, ctx())).toMatchObject({ code: 'in_round' });
    const over = run(live, [{ t: 'guess', id: idOf(live, live.spy!), location: live.location! }]);
    const left = run(over, [{ t: 'leave', id: 'p1' }]);
    expect(left.seats[1]).toBeNull();
    // another round, points keep adding up
    const again = run(over, [{ t: 'start', id: 'p2' }], ctx(5));
    expect(again.round).toBe(2);
    expect(again.result).toBeNull();
    expect(again.tried).toEqual([]);
  });

  it('keeps new rules until the round ends, and applies them at once between rounds', () => {
    const t = run(createSpy(parseSpyRules({})), [sit(0), sit(1), sit(2)]);
    const set = run(t, [{ t: 'rules', rules: { locations: 20, minutes: 4 } }]);
    expect(set.rules).toEqual({ locations: 20, minutes: 4 });
    const live = run(t, [{ t: 'start', id: 'p0' }]);
    const waiting = run(live, [{ t: 'rules', rules: { locations: 40, minutes: 10 } }]);
    expect(waiting.rules).toEqual({ locations: 30, minutes: 8 });
    expect(waiting.next).toEqual({ locations: 40, minutes: 10 });
    expect(run(waiting, [{ t: 'rules', rules: { locations: 30, minutes: 8 } }]).next).toBeNull();
    const over = run(waiting, [{ t: 'guess', id: idOf(live, live.spy!), location: live.location! }]);
    expect(over.rules).toEqual({ locations: 40, minutes: 10 });
    expect(over.next).toBeNull();
    expect(applySpy(t, { t: 'rules', rules: { locations: 7 } as never }, ctx())).toMatchObject({ code: 'bad_rules' });
  });

  it('rejects things nobody may do, and restores an older save', () => {
    const t = createSpy(parseSpyRules({}));
    expect(applySpy(t, { t: 'timeout' }, ctx())).toMatchObject({ code: 'not_due' });
    expect(applySpy(t, { t: 'ballot', id: 'p0', yes: true }, ctx())).toMatchObject({ code: 'not_seated' });
    expect(applySpy(t, { t: 'nope', id: 'p0' } as never, ctx())).toMatchObject({ code: 'unknown_action' });
    const seated = run(t, [sit(0), sit(1), sit(2)]);
    expect(applySpy(seated, { t: 'accuse', id: 'p0', target: 1 }, ctx())).toMatchObject({ code: 'not_playing' });
    expect(applySpy(seated, { t: 'ballot', id: 'p0', yes: true }, ctx())).toMatchObject({ code: 'no_vote' });
    expect(applySpy(seated, { t: 'suspect', id: 'p0', target: 1 }, ctx())).toMatchObject({ code: 'no_vote' });
    expect(applySpy(seated, { t: 'guess', id: 'p0', location: 'hospital' }, ctx())).toMatchObject({
      code: 'not_playing',
    });
    const old = { ...seated } as Partial<SpyState>;
    old.tried = undefined;
    old.left = undefined;
    old.result = undefined;
    old.next = undefined;
    const back = restoreSpy(old as SpyState);
    expect(back).toMatchObject({ tried: [], left: null, result: null, next: null });
  });
});

describe('the bots', () => {
  const botTable = (seed: number) => {
    const base = createSpy(parseSpyRules({}));
    const seated = run(base, [sit(0), sit(1, 'hard'), sit(2, 'bold'), sit(3, 'easy')]);
    return run(seated, [{ t: 'start', id: 'p0' }], ctx(seed));
  };

  it('wait while people play and vote when a vote opens', () => {
    const s = botTable(21);
    expect(spyBotStep(s, ctx())).toBeNull();
    // seat 0 is the person; accuse seat 1 so seats 2 and 3 (bots) are asked
    const target = s.spy === 1 ? 2 : 1;
    const open = run(s, [{ t: 'accuse', id: 'p0', target }]);
    const step = spyBotStep(open, ctx());
    expect(step).not.toBeNull();
    expect(['ballot', 'guess']).toContain(step!.t);
    // the accused bot is never asked to vote
    expect(spyBotStep(open, ctx())).not.toMatchObject({ id: open.seats[target]!.id, t: 'ballot' });
  });

  it('asks the bots in the final vote, each only until it has voted', () => {
    let s = run(botTable(22), [{ t: 'timeout' }], ctx(1, 1_000_000 + 8 * 60_000));
    expect(s.vote!.kind).toBe('final');
    let n = 0;
    while (s.phase === 'vote' && n++ < 10) {
      const step = spyBotStep(s, ctx(n));
      if (!step) break;
      s = run(s, [step]);
    }
    // the person (seat 0) has not voted, so the vote stays open after every bot has
    expect(spyBotStep(s, ctx())).toBeNull();
    if (s.phase === 'vote') {
      expect(s.vote!.ballots.filter((b) => b !== null)).toHaveLength(3);
      expect(s.vote!.ballots[0]).toBeNull();
    }
  });

  it('a bot spy may reveal itself and guess, a sharp bot names the spy', () => {
    let guesses = 0;
    let rightNames = 0;
    let named = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const s = run(botTable(seed), [{ t: 'timeout' }], ctx(1, 1_000_000 + 8 * 60_000));
      const step = spyBotStep(s, ctx(seed + 1000));
      if (!step) continue;
      if (step.t === 'guess') guesses += 1;
      if (step.t === 'suspect' && s.seats.findIndex((x) => x?.id === step.id) !== s.spy) {
        named += 1;
        if (step.target === s.spy) rightNames += 1;
      }
    }
    expect(guesses).toBeGreaterThan(0);
    expect(rightNames / named).toBeGreaterThan(0.5);
  });

  it('an accusation ballot is public, so it never depends on who the spy is', () => {
    let compared = 0;
    for (let seed = 1; seed <= 90; seed++) {
      const s = botTable(seed);
      const target = (seed % 3) + 1;
      const open = run(s, [{ t: 'accuse', id: 'p0', target }]);
      const step = spyBotStep(open, ctx(seed + 500));
      if (step?.t !== 'ballot') continue;
      const voter = open.seats.findIndex((x) => x?.id === step.id);
      if (voter === open.spy) continue;
      // the same table with the secret moved onto the accused (or off them): the voter casts the same ballot
      const other = open.spy === target ? [0, 1, 2, 3].find((i) => i !== target && i !== voter)! : target;
      expect(spyBotStep({ ...open, spy: other }, ctx(seed + 500))).toEqual(step);
      compared += 1;
    }
    expect(compared).toBeGreaterThan(20);
  });
});

describe('หาสายลับ as a module', () => {
  /** What must stay hidden: the place from the spy and from onlookers, the spy's seat and the roles from everyone. */
  function secrets(s: SpyState, viewer: string | null): string[] {
    if (s.phase !== 'play' && s.phase !== 'vote') return [];
    const seat = viewer === null ? -1 : s.seats.findIndex((x) => x?.id === viewer);
    const out = ['"roles"', `"spy":${s.spy}`, '"result":{'];
    if (seat < 0 || seat === s.spy) out.push(`"location":"${s.location}"`);
    return out;
  }

  it('follows the module contract with four bots', () => {
    const r = checkGameModule(spy, { players: 4, rounds: 3, secrets, seed: 5 });
    expect(r.rounds).toBe(3);
  });

  it('also holds for three and eight players', () => {
    for (const players of [3, 8]) checkGameModule(spy, { players, rounds: 2, secrets, seed: players });
  });

  it('waits for the round to end before new rules apply', () => {
    checkGameModule(spy, { players: 3, rounds: 1, otherRules: parseSpyRules({ locations: 20, minutes: 5 }) });
  });

  it('describes itself for the host', () => {
    expect(spy).toMatchObject({ id: 'spy', prefix: 'spy', name: 'หาสายลับ', economy: 'points', maxTables: 4 });
    expect(spy.starter).toBeUndefined();
    expect(spy.seats(createSpy(spy.rules.defaults))).toHaveLength(SEATS);
  });
});

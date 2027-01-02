import { type AnyGameModule, seededRng } from '@tangwong/game-sdk';
import { describe, expect, it } from 'vitest';
import { GAMES, restartState } from '../src';

const ctx = () => ({ rng: seededRng(7), now: 1_000 });

/** Fill every seat (the first one with a person, the rest bots), the way a table does. */
function seated(g: AnyGameModule) {
  const c = ctx();
  let s = g.setup(g.rules.defaults);
  const n = g.seats(s).length;
  const buy = g.buyIn?.(g.rules.defaults) ?? 0;
  for (let i = 0; i < n; i++) {
    const r = g.apply(
      s,
      {
        t: 'sit',
        seat: i,
        id: i === 0 ? 'u0' : `bot:easy-${i}`,
        name: `p${i}`,
        chips: buy,
        bot: i === 0 ? null : 'easy',
      },
      c,
    );
    if (r.ok) s = r.state;
  }
  return s;
}

/** Start rounds (bots get ready first) until one is live, or give up with the state as it is. */
function started(g: AnyGameModule, s: unknown) {
  const c = ctx();
  let next = s;
  for (const a of g.bot?.beforeStart?.(next, c) ?? []) {
    const r = g.apply(next, a, c);
    if (r.ok) next = r.state;
  }
  const r = g.apply(next, { t: 'start', id: 'u0' }, c);
  return r.ok ? r.state : next;
}

describe.each(GAMES.map((g) => [g.id, g] as const))('restart %s', (_id, g) => {
  const same = (a: unknown, b: unknown) => expect(g.seats(a)).toEqual(g.seats(b));

  it('after setup alone (nothing played) changes nothing about who sits where', () => {
    const s = seated(g);
    same(restartState(g, s, ctx()), s);
  });

  it('in the middle of a round gives a table with nobody playing and everyone in the same seat', () => {
    const s = started(g, seated(g));
    const fresh = restartState(g, s, ctx());
    expect(g.status(fresh).live).toBe(false);
    expect(g.status(fresh).round).toBe(0);
    same(fresh, s);
  });

  it('keeps the chips on every seat, so the stakes of a round cut short stay with their owners', () => {
    const s = started(g, seated(g));
    const fresh = restartState(g, s, ctx());
    expect(g.seats(fresh).map((x) => x?.chips)).toEqual(g.seats(s).map((x) => x?.chips));
  });

  it('can be played again at once and is a restart of the restart', () => {
    const s = started(g, seated(g));
    const a = restartState(g, s, ctx());
    const again = restartState(g, a, ctx());
    same(again, a);
    // Include any required bot bets before starting. The same table must be playable again.
    expect(g.status(started(g, again)).live).toBe(g.status(s).live);
  });

  it('uses the rules waiting for the next round', () => {
    const s = seated(g);
    expect(g.status(restartState(g, s, ctx())).rules).toEqual(g.status(s).next ?? g.status(s).rules);
  });
});

it('reports the exact seat and rejection when a module cannot restore the players', () => {
  const xo = GAMES.find((g) => g.id === 'xo')!;
  const state = seated(xo);
  const before = structuredClone(xo.seats(state));
  const refusing: AnyGameModule = {
    ...xo,
    apply(s, a, c) {
      if (a.t === 'sit' && a.seat === 1) return { ok: false, code: 'seat_blocked', message: 'ที่นั่งไม่ว่าง' };
      return xo.apply(s, a, c);
    },
  };
  expect(() => restartState(refusing, state, ctx())).toThrow('restart: seat 1 refused (seat_blocked)');
  expect(xo.seats(state)).toEqual(before);
});

describe('restart after games have been won', () => {
  it('xo: the board and the win counts go back to 0 and both seats stay', () => {
    const xo = GAMES.find((x) => x.id === 'xo')!;
    const c = ctx();
    let s = started(xo, seated(xo));
    let won = 0;
    // person and bot play on, a new game each time one ends, until somebody has a win on the board
    for (let i = 0; i < 400 && won === 0; i++) {
      const st = s as { phase: string; board: number[]; turn: 0 | 1 | null; seats: ({ wins: number } | null)[] };
      won = Math.max(...st.seats.map((x) => x?.wins ?? 0));
      if (won > 0) break;
      const act =
        st.phase === 'play'
          ? st.turn === 0
            ? { t: 'mark', id: 'u0', cell: st.board.indexOf(0) }
            : xo.bot?.step(s, c)
          : { t: 'start', id: 'u0' };
      const r = act ? xo.apply(s, act, c) : null;
      if (r?.ok) s = r.state;
    }
    expect(won).toBeGreaterThan(0);
    const fresh = restartState(xo, s, c) as { board: number[]; seats: ({ wins: number; id: string } | null)[] };
    expect(fresh.board.every((x) => x === 0)).toBe(true);
    expect(fresh.seats.map((x) => x?.wins)).toEqual([0, 0]);
    expect(fresh.seats.map((x) => x?.id)).toEqual(xo.seats(s).map((x) => x?.id));
  });
});

it('the mid-round cases above are real: most games are live after a start', () => {
  const live = GAMES.filter((g) => g.status(started(g, seated(g))).live).map((g) => g.id);
  expect(live).toEqual(expect.arrayContaining(['xo', 'pokdeng']));
  expect(live.length).toBeGreaterThanOrEqual(4);
});

import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { accept, type CoreAction, defineGame, type GameModule, intIn, reject, tableMessageSchema } from '../src/index';
import { checkGameModule, stableJson } from '../src/testing';

/**
 * A toy chips game used to test the kit: each player calls high or low, a secret number decides.
 * Every broken variant below changes one thing and must be caught.
 */
type Rules = { stake: number };
type Seat = { id: string; name: string; bot: 'easy' | 'bold' | 'hard' | null; chips: number; call: 'hi' | 'lo' | null };
type State = {
  rules: Rules;
  next: Rules | null;
  phase: 'wait' | 'call';
  round: number;
  seats: (Seat | null)[];
  secret: number;
  deadline: number | null;
};
type Action = CoreAction<Rules> | { t: 'call'; id: string; hi: boolean };
const RulesSchema = v.object({ stake: v.optional(intIn(1, 100), 10) });

function apply(s: State, a: Action, ctx: { rng: { int(n: number): number }; now: number }) {
  const me = 'id' in a ? s.seats.findIndex((x) => x?.id === a.id) : -1;
  switch (a.t) {
    case 'sit': {
      if (s.phase !== 'wait' || a.seat < 0 || a.seat >= s.seats.length || s.seats[a.seat] || me >= 0)
        return reject('bad_seat', 'no');
      const seats = [...s.seats];
      seats[a.seat] = { id: a.id, name: a.name, bot: a.bot, chips: a.chips, call: null };
      return accept({ ...s, seats });
    }
    case 'leave':
      if (me < 0 || s.phase !== 'wait') return reject('not_seated', 'no');
      return accept({ ...s, seats: s.seats.map((x, i) => (i === me ? null : x)) });
    case 'start':
      if (me < 0 || s.phase !== 'wait') return reject('not_seated', 'no');
      return accept({
        ...s,
        phase: 'call' as const,
        round: s.round + 1,
        secret: ctx.rng.int(10),
        deadline: ctx.now + 5000,
      });
    case 'rules':
      return s.phase === 'wait' ? accept({ ...s, rules: a.rules, next: null }) : accept({ ...s, next: a.rules });
    case 'timeout':
    case 'call': {
      if (s.phase !== 'call') return reject('not_due', 'no');
      if (a.t === 'timeout' && (s.deadline === null || ctx.now < s.deadline)) return reject('not_due', 'no');
      const seat = a.t === 'call' ? me : s.seats.findIndex((x) => x && !x.call);
      if (seat < 0 || s.seats[seat]?.call) return reject('not_your_turn', 'no');
      const hi = a.t === 'call' ? a.hi : true;
      let seats = s.seats.map((x, i) => (i === seat && x ? { ...x, call: hi ? ('hi' as const) : ('lo' as const) } : x));
      if (seats.some((x) => x && !x.call)) return accept({ ...s, seats });
      // settle: winners and losers pair up and the stake moves within each pair, so chips are conserved
      const win = (x: Seat) => (x.call === 'hi') === s.secret >= 5;
      const winners = seats.filter((x): x is Seat => !!x && win(x));
      const losers = seats.filter((x): x is Seat => !!x && !win(x));
      const pairs = Math.min(winners.length, losers.length);
      const delta = (x: Seat) =>
        winners.indexOf(x) >= 0 && winners.indexOf(x) < pairs
          ? s.rules.stake
          : losers.indexOf(x) >= 0 && losers.indexOf(x) < pairs
            ? -s.rules.stake
            : 0;
      seats = seats.map((x) => x && { ...x, call: null, chips: x.chips + delta(x) });
      const done = { ...s, seats, phase: 'wait' as const, deadline: null };
      return accept(done.next ? { ...done, rules: done.next, next: null } : done);
    }
    default:
      return reject('unknown_action', 'no');
  }
}

const good = defineGame<State, Action, unknown, Rules>({
  id: 'hilo',
  prefix: 'hl',
  name: 'สูงต่ำ',
  maxTables: 1,
  economy: 'chips',
  rules: { schema: RulesSchema, defaults: { stake: 10 } },
  messages: [v.object({ t: v.literal('call'), hi: v.boolean() })],
  setup: (rules) => ({
    rules,
    next: null,
    phase: 'wait',
    round: 0,
    seats: [null, null, null],
    secret: 0,
    deadline: null,
  }),
  restore: (s) => s,
  apply,
  view: (s, viewer) => ({ ...s, secret: s.phase === 'call' ? undefined : s.secret, viewer }),
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: x.chips }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'call',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  buyIn: () => 100,
  bot: {
    step(s, ctx) {
      const x = s.seats.find((y) => y?.bot && !y.call);
      return s.phase === 'call' && x ? { t: 'call', id: x.id, hi: ctx.rng.int(2) === 1 } : null;
    },
  },
});
const secret = (s: State) => (s.phase === 'call' ? [`"secret":${s.secret}`] : []);
const broken = (patch: Partial<GameModule<State, Action, unknown, Rules>>) => ({ ...good, ...patch });

describe('checkGameModule', () => {
  it('passes a module that keeps the contract', () => {
    const r = checkGameModule(good, { rounds: 4, secrets: secret, otherRules: { stake: 20 } });
    expect(r).toMatchObject({ rounds: 4 });
  });

  it('catches bad names and messages that clash', () => {
    expect(() => checkGameModule(broken({ id: 'Bad Id' }))).toThrow('id must be');
    expect(() => checkGameModule(broken({ prefix: 'toolong' }))).toThrow('prefix must be');
    expect(() => checkGameModule(broken({ name: ' ' }))).toThrow('name is empty');
    expect(() => checkGameModule(broken({ maxTables: 0 }))).toThrow('maxTables');
    expect(() => checkGameModule(broken({ messages: [v.object({ t: v.literal('sit') })] }))).toThrow('core message');
    const twice = [v.object({ t: v.literal('call') }), v.object({ t: v.literal('call') })];
    expect(() => checkGameModule(broken({ messages: twice }))).toThrow('defined twice');
    expect(() => checkGameModule(broken({ buyIn: undefined }))).toThrow('must define buyIn');
    const own = { ...good.rules, defaults: { stake: 10, bots: true } as unknown as Rules };
    expect(() => checkGameModule(broken({ rules: own }))).toThrow('rule "bots" belongs to the table host');
  });

  it('catches a view that leaks a secret', () => {
    expect(() => checkGameModule(broken({ view: (s) => s }), { secrets: secret })).toThrow('can see');
  });

  it('catches a game using state outside ctx even when both runs use the same seed', () => {
    let counter = 0;
    const impure = broken({
      apply: (s, a, ctx) => {
        const r = apply(s, a, ctx);
        return r.ok && a.t === 'start' ? accept({ ...r.state, secret: ++counter }) : r;
      },
    });
    expect(() => checkGameModule(impure)).toThrow('same seed');
  });

  it('catches chips that appear or vanish', () => {
    const leaky = broken({ seats: (s) => s.seats.map((x) => x && { ...x, chips: x.chips + s.round }) });
    expect(() => checkGameModule(leaky)).toThrow('chips at the table went');
  });

  it('catches a reducer that throws, accepts nonsense, or never ends a round', () => {
    expect(() =>
      checkGameModule(
        broken({
          apply: (s, a, ctx) => {
            if (a.t === 'timeout') throw new Error('boom');
            return apply(s, a, ctx);
          },
        }),
      ),
    ).toThrow('apply threw');
    expect(() => checkGameModule(broken({ apply: (s) => accept(s) }))).toThrow('must be rejected');
    expect(() =>
      checkGameModule(broken({ bot: undefined, status: (s) => ({ ...good.status(s), deadline: null }) })),
    ).toThrow('stuck');
  });

  it('catches state that does not survive save and load, and rules applied mid-round', () => {
    expect(() => checkGameModule(broken({ restore: (s) => ({ ...s, round: 0 }) }))).toThrow('save and load');
    const eager = broken({
      apply: (s, a, ctx) => (a.t === 'rules' ? accept({ ...s, rules: a.rules }) : apply(s, a, ctx)),
    });
    expect(() => checkGameModule(eager, { otherRules: { stake: 20 } })).toThrow('rules changed in the middle');
    expect(() => checkGameModule(good, { rules: { stake: 500 } })).toThrow('do not pass their own schema');
  });

  it('plays on timeouts when there are no bots, and runs beforeStart', () => {
    const calls: number[] = [];
    const quiet = broken({
      bot: {
        step: () => null,
        beforeStart: (st) => {
          calls.push(st.round);
          return [];
        },
      },
    });
    expect(checkGameModule(quiet, { rounds: 2 }).rounds).toBe(2);
    expect(calls).toEqual([0, 1, 0, 1]);
  });

  it('checks the rules once and reports the original rejection code', () => {
    let calls = 0;
    const check = () => reject(`rule_${++calls}`, 'no');
    const invalid = broken({ rules: { ...good.rules, check } });
    expect(() => checkGameModule(invalid)).toThrow('rules fail their own check: rule_1');
    expect(calls).toBe(1);
  });

  it('catches every other broken promise', () => {
    const cases: [Partial<GameModule<State, Action, unknown, Rules>>, string, object?][] = [
      [{ status: (st) => ({ ...good.status(st), live: true }) }, 'waiting at round 0'],
      [{ economy: 'points' }, 'report 0 chips'],
      [{ status: (st) => ({ ...good.status(st), round: st.round === 1 ? 5 : st.round }) }, 'round went back'],
      [{ finished: () => ({ key: 'same', round: 1, record: null, results: [] }) }, 'key same twice'],
      [
        {
          finished: (a, b) =>
            a.phase !== b.phase && b.phase === 'wait'
              ? {
                  key: `${b.round}`,
                  round: b.round,
                  record: null,
                  results: [{ id: 'x', name: 'x', delta: 0.5, label: '' }],
                }
              : null,
        },
        'whole numbers',
      ],
      [
        { status: (st) => ({ ...good.status(st), deadline: st.phase === 'call' ? Number.NaN : null }) },
        'deadline must be',
      ],
      [
        { apply: (st, a, ctx) => (a.t === 'start' && st.seats.some(Boolean) ? accept(st) : apply(st, a, ctx)) },
        'no round began',
      ],
      [
        { status: (st) => ({ ...good.status(st), next: null }) },
        'must show the waiting rules',
        { otherRules: { stake: 20 } },
      ],
      [
        { status: (st) => ({ ...good.status(st), rules: { stake: 10 } }) },
        'were not applied',
        { otherRules: { stake: 20 } },
      ],
      [
        { status: (st) => ({ ...good.status(st), next: st.round > 0 ? { stake: 20 } : null }) },
        'must be null once',
        { otherRules: { stake: 20 } },
      ],
      [
        { apply: (st, a, ctx) => (a.t === 'leave' && st.seats.some(Boolean) ? accept(st) : apply(st, a, ctx)) },
        'still taken',
      ],
      [{}, 'no end after', { maxSteps: 3 }],
    ];
    for (const [patch, message, opts] of cases)
      expect(() => checkGameModule(broken(patch), opts), message).toThrow(message);
  });

  it('prints equal objects the same whatever the key order', () => {
    expect(stableJson({ b: 1, a: [{ d: 1, c: 2 }] })).toBe(stableJson({ a: [{ c: 2, d: 1 }], b: 1 }));
  });
});

describe('table messages', () => {
  it('accepts core and game messages in the v envelope and nothing else', () => {
    const schema = tableMessageSchema(good.messages);
    const ok = (raw: string) => v.safeParse(schema, JSON.parse(raw)).success;
    expect(ok('{"v":1,"t":"call","hi":true}')).toBe(true);
    expect(ok('{"v":1,"t":"addBot","seat":2,"style":"hard"}')).toBe(true);
    expect(ok('{"v":2,"t":"call","hi":true}')).toBe(false);
    expect(ok('{"v":1,"t":"hack"}')).toBe(false);
    expect(ok('{"v":1,"t":"say","text":"a\\u0000"}')).toBe(false);
    expect(ok('{"v":1,"t":"sit","seat":16}')).toBe(false);
  });
});

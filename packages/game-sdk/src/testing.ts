import * as v from 'valibot';
import { BOT_STYLES, CORE_TYPES } from './messages';
import type { BotStyle, CoreAction, GameCtx, GameModule, Result, RulesShape } from './module';
import { seededRng } from './rng';
import { TABLE_RULE_KEYS } from './table-rules';

/**
 * Conformance checks for a game module. Runs without a test framework (it throws an Error that says what
 * broke), so any runner can use it:
 *
 *   it('follows the module contract', () => { checkGameModule(myGame, { secrets: … }); });
 *
 * It plays whole rounds with bots only, through the same core actions the table host sends, and checks
 * after every step what the host relies on. See docs/games/testing.md.
 */
export interface CheckOptions<S, R> {
  /** Bots to seat (default: every seat, at most 4). */
  players?: number;
  /** Rounds to finish (default 3). */
  rounds?: number;
  /** Give up after this many actions (default 3000). */
  maxSteps?: number;
  seed?: number;
  /** Rules to play under (default: the module's defaults). */
  rules?: R;
  /** Different valid rules: changed mid-round, they must wait for the round to end. */
  otherRules?: R;
  /** Text that must not appear in what `viewer` sees right now (other players' cards, the deck …). */
  secrets?(state: S, viewer: string | null): string[];
}

export interface CheckReport {
  rounds: number;
  steps: number;
  finished: number;
}

/** JSON with sorted keys, so two equal states always print the same. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x,
  );
}

class ContractError extends Error {
  constructor(game: string, what: string) {
    super(`[${game}] ${what}`);
  }
}

// biome-ignore lint/suspicious/noExplicitAny: the kit checks modules of any game
type Module<S, R extends RulesShape> = GameModule<S, any, any, R>;

/** Check one module. Throws on the first broken rule; returns what it played. */
export function checkGameModule<S, R extends RulesShape>(m: Module<S, R>, o: CheckOptions<S, R> = {}): CheckReport {
  const fail = (what: string): never => {
    throw new ContractError(m.id, what);
  };
  checkMeta(m, fail);
  const rules = o.rules ?? m.rules.defaults;
  const parsed = v.safeParse(m.rules.schema, rules);
  if (!parsed.success) fail(`rules do not pass their own schema: ${parsed.issues[0]?.message}`);
  const rejection = m.rules.check?.(rules);
  if (rejection) fail(`rules fail their own check: ${rejection.code}`);

  const first = play(m, o, rules, fail);
  // the same seed must give the same game: no Date.now, no Math.random inside the module
  const again = play(m, o, rules, fail);
  if (first.final !== again.final)
    fail('two runs with the same seed ended differently (is the module using Math.random or Date.now?)');
  return first.report;
}

function checkMeta<S, R extends RulesShape>(m: Module<S, R>, fail: (w: string) => never) {
  if (!/^[a-z][a-z0-9]{1,15}$/.test(m.id)) fail('id must be 2–16 lowercase letters or digits');
  if (!/^[a-z]{2,5}$/.test(m.prefix)) fail('prefix must be 2–5 lowercase letters');
  if (!m.name.trim()) fail('name is empty');
  if (!Number.isInteger(m.maxTables) || m.maxTables < 1 || m.maxTables > 8) fail('maxTables must be 1–8');
  const own = m.messages.map((s) => s.entries.t.literal);
  for (const t of own) {
    if (CORE_TYPES.includes(t)) fail(`message "${t}" is a core message; pick another name`);
    if (own.indexOf(t) !== own.lastIndexOf(t)) fail(`message "${t}" is defined twice`);
  }
  if (m.economy === 'chips' && !m.buyIn) fail('chips games must define buyIn');
  for (const k of TABLE_RULE_KEYS)
    if (k in m.rules.defaults) fail(`rule "${k}" belongs to the table host (every game has it); pick another name`);
}

function play<S, R extends RulesShape>(m: Module<S, R>, o: CheckOptions<S, R>, rules: R, fail: (w: string) => never) {
  const rng = seededRng(o.seed ?? 7);
  let now = 1_000_000;
  const ctx = (): GameCtx => ({ rng, now });
  const must = (r: Result<S>, what: string): S =>
    r.ok ? r.state : fail(`${what} was rejected: ${r.code} (${r.message})`);
  const apply = (s: S, a: unknown) => {
    try {
      return m.apply(s, a as CoreAction<R>, ctx());
    } catch (e) {
      return fail(`apply threw on ${JSON.stringify(a)}: ${String(e)}`);
    }
  };

  let s = m.setup(rules);
  const empty = m.status(s);
  if (empty.live || empty.round !== 0) fail('a new table must be waiting at round 0');
  if (m.seats(s).some((x) => x !== null)) fail('a new table must have no one seated');
  const seatCount = m.seats(s).length;

  // wrong moves are rejected, never thrown
  for (const [a, what] of [
    [{ t: 'leave', id: 'nobody' }, 'leave by someone not seated'],
    [{ t: 'start', id: 'nobody' }, 'start by someone not seated'],
    [{ t: 'sit', seat: -1, id: 'x', name: 'x', chips: 0, bot: null }, 'sit on seat -1'],
    [{ t: 'sit', seat: seatCount, id: 'x', name: 'x', chips: 0, bot: null }, 'sit past the last seat'],
    [{ t: 'timeout' }, 'timeout with no deadline'],
    [{ t: 'no-such-action', id: 'x' }, 'an unknown action'],
  ] as const) {
    if (apply(s, a).ok) fail(`${what} must be rejected`);
  }

  // seat bots
  const players = Math.min(o.players ?? Math.min(seatCount, 4), seatCount);
  const buyIn = m.economy === 'chips' ? m.buyIn!(rules) : 0;
  for (let i = 0; i < players; i++) {
    const style: BotStyle = BOT_STYLES[i % BOT_STYLES.length]!;
    s = must(
      apply(s, { t: 'sit', seat: i, id: `bot:${style}-${i}`, name: `บอท ${i}`, chips: buyIn, bot: style }),
      `sit ${i}`,
    );
  }
  if (apply(s, { t: 'sit', seat: players % seatCount, id: 'bot:easy-0', name: 'x', chips: 0, bot: 'easy' }).ok)
    fail('the same player sat twice, or a taken seat was given away');
  const total = players * buyIn;
  const ids = () => m.seats(s).flatMap((x) => (x ? [x.id] : []));

  const wantRounds = o.rounds ?? 3;
  const keys = new Set<string>();
  let finished = 0;
  let rounds = 0;
  let steps = 0;
  let changedMidRound = false;
  const maxSteps = o.maxSteps ?? 3000;

  const after = (prev: S, label: string) => {
    steps += 1;
    if (steps > maxSteps) fail(`no end after ${maxSteps} actions (last: ${label})`);
    const json = JSON.stringify(s);
    const back = m.restore(JSON.parse(json) as S);
    if (stableJson(back) !== stableJson(s)) fail(`state does not survive save and load after ${label}`);
    for (const viewer of [...ids(), null]) {
      const view = JSON.stringify(m.view(s, viewer));
      for (const secret of o.secrets?.(s, viewer) ?? [])
        if (secret && view.includes(secret)) fail(`${viewer ?? 'a spectator'} can see "${secret}" after ${label}`);
    }
    if (m.economy === 'chips') {
      const sum = m.seats(s).reduce((a, x) => a + (x?.chips ?? 0), 0);
      if (sum !== total) fail(`chips at the table went from ${total} to ${sum} after ${label}`);
    } else if (m.seats(s).some((x) => x && x.chips !== 0)) fail('points games must report 0 chips on every seat');
    const p = m.status(prev);
    const n = m.status(s);
    if (n.round < p.round) fail(`round went back from ${p.round} to ${n.round}`);
    const done = m.finished?.(prev, s, 't-1') ?? null;
    if (done) {
      if (keys.has(done.key)) fail(`finished() returned the key ${done.key} twice`);
      keys.add(done.key);
      if (done.results.some((r) => !Number.isInteger(r.delta))) fail('finished() results need whole numbers');
      finished += 1;
    }
    if (p.live && !n.live) rounds += 1;
    if (n.deadline !== null && !Number.isFinite(n.deadline)) fail('deadline must be a number or null');
  };

  while (rounds < wantRounds) {
    const st = m.status(s);
    const prev = s;
    if (!st.live) {
      for (const a of m.bot?.beforeStart?.(s, ctx()) ?? []) s = must(apply(s, a), `before start ${JSON.stringify(a)}`);
      s = must(apply(s, { t: 'start', id: ids()[0] }), 'start');
      if (!m.status(s).live && m.status(s).round === st.round)
        fail('start was accepted but no round began (status().live and round did not change)');
      after(prev, 'start');
      continue;
    }
    if (o.otherRules && !changedMidRound) {
      changedMidRound = true;
      s = must(apply(s, { t: 'rules', rules: o.otherRules }), 'rules mid-round');
      if (stableJson(m.status(s).rules) !== stableJson(st.rules)) fail('rules changed in the middle of a round');
      if (stableJson(m.status(s).next) !== stableJson(o.otherRules)) fail('status().next must show the waiting rules');
      after(prev, 'rules');
      continue;
    }
    const bot = m.bot?.step(s, ctx()) ?? null;
    if (bot) {
      s = must(apply(s, bot), `bot ${JSON.stringify(bot)}`);
      after(prev, `bot ${(bot as { t: string }).t}`);
    } else if (st.deadline !== null) {
      now = Math.max(now, st.deadline);
      s = must(apply(s, { t: 'timeout' }), 'timeout');
      after(prev, 'timeout');
    } else fail(`stuck in "${st.phase}": a round is live, no bot acts and there is no deadline`);
    now += 500;
  }
  if (o.otherRules) {
    if (stableJson(m.status(s).rules) !== stableJson(o.otherRules))
      fail('waiting rules were not applied when the round ended');
    if (m.status(s).next !== null) fail('status().next must be null once the rules are applied');
  }
  // everyone can leave between rounds
  for (const id of ids()) s = must(apply(s, { t: 'leave', id }), `leave ${id}`);
  if (m.seats(s).some((x) => x !== null)) fail('seats are still taken after everyone left');
  return { report: { rounds, steps, finished }, final: stableJson(s) };
}

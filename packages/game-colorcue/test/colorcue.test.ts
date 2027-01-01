import { type GameCtx, seededRng } from '@tangwong/game-sdk';
import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import {
  applyColorCue,
  COLS,
  type ColorCell,
  type ColorCueAction,
  type ColorCueState,
  cellColor,
  cellName,
  clueProblem,
  colorCue,
  createColorCue,
  ROWS,
  viewColorCue,
} from '../src';

const ctx = (now = 1_000): GameCtx => ({ rng: seededRng(5), now });

function must(s: ColorCueState, a: ColorCueAction, now?: number): ColorCueState {
  const r = applyColorCue(s, a, ctx(now));
  if (!r.ok) throw new Error(`${a.t}: ${r.code} ${r.message}`);
  return r.state;
}
const code = (s: ColorCueState, a: ColorCueAction, now?: number) => {
  const r = applyColorCue(s, a, ctx(now));
  return r.ok ? 'ok' : r.code;
};
const late = (s: ColorCueState) => must(s, { t: 'timeout' }, s.deadline!);

const IDS = ['ann', 'bee', 'cat'];
function table(rules = colorCue.rules.defaults, ids = IDS): ColorCueState {
  return ids.reduce(
    (s, id, seat) => must(s, { t: 'sit', seat, id, name: id, chips: 0, bot: null }),
    createColorCue(rules),
  );
}
const started = (rules = colorCue.rules.defaults) => must(table(rules), { t: 'start', id: 'ann' });
const clued = (s: ColorCueState, opt = 0) => must(s, { t: 'clue', id: IDS[s.hinter]!, opt, text: 'ทะเล' });
/** A cell `dx` columns from the secret, staying on the board. */
const off = (secret: ColorCell, dx: number): ColorCell => ({
  c: secret.c + (secret.c + dx < COLS ? dx : -dx),
  r: secret.r,
});

describe('the board', () => {
  it('names and colours its 576 cells, with a grey last column', () => {
    expect(cellName({ c: 0, r: 0 })).toBe('ก 1');
    expect(cellName({ c: COLS - 1, r: ROWS - 1 })).toBe('ส 32');
    const all = new Set<string>();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) all.add(cellColor({ c, r }));
    expect(all.size).toBe(COLS * ROWS);
    const grey = cellColor({ c: COLS - 1, r: 5 });
    expect(grey.slice(1, 3)).toBe(grey.slice(3, 5));
    expect(grey.slice(3, 5)).toBe(grey.slice(5, 7));
  });
});

describe('clues', () => {
  it('refuses colour names, coordinates and too many words', () => {
    expect(clueProblem('ทะเล', false)).toBeNull();
    expect(clueProblem('เช้า ภูเก็ต', true)).toBeNull();
    expect(clueProblem('', false)).toBe('พิมพ์คำใบ้ก่อน');
    expect(clueProblem('', true)).toContain('ไม่ใบ้เพิ่ม');
    expect(clueProblem('ทะเล เช้า', false)).toContain('1 คำ');
    expect(clueProblem('ก ข ค', true)).toContain('2 คำ');
    expect(clueProblem('ก'.repeat(21), false)).toContain('20');
    for (const word of ['แดง', 'สีเขียวอ่อน', 'ฟ้าเข้ม']) expect(clueProblem(word, false)).toContain('ชื่อสี');
    for (const word of ['ก12', '12', 'ก๑๒']) expect(clueProblem(word, false)).toContain('พิกัด');
    expect(clueProblem('ก 12', true)).toContain('พิกัด');
  });
});

describe('a turn', () => {
  it('keeps the choices and the secret to the hinter until the reveal', () => {
    let s = started();
    expect(s.hinter).toBe(0);
    expect(viewColorCue(s, 'ann').options).toHaveLength(4);
    for (const who of ['bee', null]) expect(viewColorCue(s, who).options).toBeNull();
    s = clued(s, 2);
    expect(viewColorCue(s, 'ann').secret).toEqual(s.secret);
    for (const who of ['bee', 'cat', null]) expect(viewColorCue(s, who).secret).toBeNull();
    s = late(s);
    s = late(s);
    s = late(s);
    expect(s.phase).toBe('reveal');
    expect(viewColorCue(s, null).secret).toEqual(s.secret);
  });

  it('gives a cell to whoever pins it first', () => {
    const s = clued(started());
    const one = must(s, { t: 'pin', id: 'bee', c: 3, r: 3 });
    expect(code(one, { t: 'pin', id: 'cat', c: 3, r: 3 })).toBe('taken');
    expect(code(one, { t: 'aim', id: 'cat', c: 3, r: 3 })).toBe('taken');
    expect(code(one, { t: 'pin', id: 'bee', c: 4, r: 3 })).toBe('already_pinned');
    expect(code(one, { t: 'pin', id: 'ann', c: 4, r: 3 })).toBe('not_your_turn');
    expect(code(one, { t: 'pin', id: 'cat', c: COLS, r: 3 })).toBe('bad_choice');
    // a pin from the first step still holds its cell in the second
    const second = must(must(one, { t: 'pin', id: 'cat', c: 4, r: 3 }), { t: 'more', id: 'ann', skip: true });
    expect(code(second, { t: 'pin', id: 'bee', c: 4, r: 3 })).toBe('taken');
  });

  it('scores 3, 2 and 1 for guessers and one a near pin for the hinter', () => {
    let s = clued(started());
    const secret = s.secret!;
    s = must(s, { t: 'pin', id: 'bee', ...secret });
    s = must(s, { t: 'pin', id: 'cat', ...off(secret, 2) });
    expect(s.phase).toBe('hint2');
    s = must(s, { t: 'more', id: 'ann', text: 'เช้า ภูเก็ต' });
    expect(s.extra).toBe('given');
    s = must(s, { t: 'pin', id: 'bee', ...off(secret, 1) });
    s = must(s, { t: 'pin', id: 'cat', ...off(secret, 3) });
    expect(s.phase).toBe('reveal');
    expect(s.gain![1]).toMatchObject({ sum: 5, pins: [3, 2] });
    expect(s.gain![2]).toMatchObject({ sum: 1, pins: [1, 0] });
    expect(s.gain![0]).toMatchObject({ sum: 3, near: 3 });
    expect(s.scores.slice(0, 3)).toEqual([3, 5, 1]);
    expect(s.log).toMatchObject([{ name: 'ann', clue: 'ทะเล', extra: 'เช้า ภูเก็ต' }]);
    const next = must(s, { t: 'next', id: 'cat' });
    expect(next).toMatchObject({ phase: 'pick', turn: 2, hinter: 1 });
  });

  it('pins what was marked when the time runs out, and nothing for someone who marked nothing', () => {
    let s = clued(started());
    s = must(s, { t: 'aim', id: 'bee', c: 9, r: 9 });
    expect(viewColorCue(s, 'bee').aim).toEqual({ c: 9, r: 9 });
    expect(viewColorCue(s, 'cat').aim).toBeNull();
    s = late(s);
    expect(s.pins).toEqual([{ seat: 1, n: 1, c: 9, r: 9 }]);
    expect(s.phase).toBe('hint2');
    s = late(s);
    expect(s).toMatchObject({ phase: 'guess2', extra: 'none' });
  });

  it('skips a hinter who gives nothing in time', () => {
    const s = started();
    expect(code(s, { t: 'timeout' }, s.deadline! - 1)).toBe('not_due');
    expect(late(s)).toMatchObject({ phase: 'pick', turn: 2, hinter: 1, skipped: 0 });
  });

  it('takes a spoken clue without text, and waits two minutes for it', () => {
    const s = started({ way: 'say', goal: 20 });
    expect(s.deadline).toBe(1_000 + 120_000);
    const guessing = must(s, { t: 'clue', id: 'ann', opt: 1 });
    expect(guessing).toMatchObject({ phase: 'guess1', clue: '', deadline: 1_000 + 45_000 });
    const hint2 = late(guessing);
    expect(must(hint2, { t: 'more', id: 'ann' })).toMatchObject({ phase: 'guess2', extra: 'given' });
    expect(must(hint2, { t: 'more', id: 'ann', skip: true })).toMatchObject({ extra: 'none' });
  });

  it('refuses steps out of turn', () => {
    const s = started();
    expect(code(s, { t: 'clue', id: 'bee', opt: 0, text: 'ทะเล' })).toBe('not_your_turn');
    expect(code(s, { t: 'clue', id: 'ann', opt: 9, text: 'ทะเล' })).toBe('bad_choice');
    expect(code(s, { t: 'clue', id: 'ann', opt: 0, text: 'แดง' })).toBe('bad_clue');
    expect(code(s, { t: 'more', id: 'ann', skip: true })).toBe('not_your_turn');
    expect(code(s, { t: 'pin', id: 'bee', c: 0, r: 0 })).toBe('not_your_turn');
    expect(code(s, { t: 'next', id: 'bee' })).toBe('not_due');
    expect(code(s, { t: 'pin', id: 'zed', c: 0, r: 0 })).toBe('not_seated');
    expect(code(s, { t: 'leave', id: 'bee' })).toBe('in_round');
    const hint2 = late(clued(s));
    expect(code(hint2, { t: 'more', id: 'ann', text: 'แดง' })).toBe('bad_clue');
  });
});

describe('the match', () => {
  /** Play one turn in which `winner` pins the secret and everyone else stays far off. */
  function turn(s: ColorCueState, winner: string): ColorCueState {
    let next = clued(s);
    const secret = next.secret!;
    const guessers = next.players.filter((p) => p !== next.hinter).map((p) => IDS[p]!);
    for (const round of [1, 2]) {
      guessers.forEach((id, i) => {
        const cell = id === winner ? off(secret, round - 1) : off(secret, 6 + i * 2 + round);
        next = must(next, { t: 'pin', id, ...cell });
      });
      if (next.phase === 'hint2') next = must(next, { t: 'more', id: IDS[next.hinter]!, skip: true });
    }
    return next;
  }

  it('plays on after the goal until everyone has hinted as often, then the top score wins', () => {
    let s = turn(started({ way: 'type', goal: 5 }), 'bee');
    let v = viewColorCue(s, null);
    expect(v).toMatchObject({ ending: false, toEven: 2 });
    s = turn(must(s, { t: 'next', id: 'ann' }), 'cat');
    s = turn(must(s, { t: 'next', id: 'ann' }), 'bee');
    v = viewColorCue(s, null);
    expect(v).toMatchObject({ ending: true, toEven: 0 });
    const over = must(s, { t: 'next', id: 'ann' });
    expect(over).toMatchObject({ phase: 'over', winners: [1], deadline: null });
    expect(colorCue.finished!(s, over, 'cue-1')).toMatchObject({ round: 1, results: [] });
    // a new match starts from nothing
    expect(must(over, { t: 'start', id: 'bee' })).toMatchObject({ round: 2, turn: 1, log: [] });
  });

  it('is abandoned once a whole circle of turns passes with nobody doing anything', () => {
    let s = started();
    s = late(late(s));
    expect(s.phase).toBe('pick');
    s = late(s);
    expect(s).toMatchObject({ phase: 'over', winners: [] });
  });

  it('lets only the host set the table up, between matches, and keeps rule changes for later', () => {
    const s = table();
    expect(viewColorCue(s, 'bee').host).toBe(0);
    expect(code(s, { t: 'setup', id: 'bee', way: 'say' })).toBe('not_host');
    expect(must(s, { t: 'setup', id: 'ann', way: 'say', goal: 30 }).rules).toEqual({ way: 'say', goal: 30 });
    expect(code(s, { t: 'setup', id: 'ann', goal: 101 })).toBe('bad_rules');
    expect(must(s, { t: 'leave', id: 'ann' }).host).toBe('bee');
    const live = started();
    expect(code(live, { t: 'setup', id: 'ann', goal: 15 })).toBe('in_round');
    const waiting = must(live, { t: 'rules', rules: { way: 'say', goal: 15 } });
    expect(waiting.next).toEqual({ way: 'say', goal: 15 });
    expect(waiting.rules).toEqual(live.rules);
  });

  it('needs three players', () => {
    expect(code(table(colorCue.rules.defaults, ['ann', 'bee']), { t: 'start', id: 'ann' })).toBe('need_players');
  });
});

describe('the module contract', () => {
  it('holds, with the secret kept from everyone but the hinter', () => {
    checkGameModule(colorCue, {
      otherRules: { way: 'say', goal: 30 },
      secrets: (s, viewer) =>
        (s.phase === 'guess1' || s.phase === 'hint2' || s.phase === 'guess2') && viewer !== s.seats[s.hinter]?.id
          ? [`"secret":${JSON.stringify(s.secret)}`, '"options":[']
          : [],
    });
  });
});

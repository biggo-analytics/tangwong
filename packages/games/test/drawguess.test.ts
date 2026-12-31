import { describe, expect, it } from 'vitest';
import {
  DG_DRAW_MS,
  DG_REVEAL_MS,
  type DrawGuessState,
  dgAllWords,
  dgDeadline,
  dgGuess,
  dgInitial,
  dgJoin,
  dgLeave,
  dgSkip,
  dgStart,
  dgStop,
  dgTick,
  dgView,
  graphemes,
  normalizeGuess,
  seededRng,
} from '../src';

const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

function table(n = 3): DrawGuessState {
  let s = dgInitial();
  for (let i = 0; i < n; i++) s = ok(dgJoin(s, `u${i}`, `P${i}`)).state;
  return s;
}

describe('draw & guess', () => {
  const rng = seededRng(7);

  it('needs two players and a participant to start', () => {
    const one = ok(dgJoin(dgInitial(), 'u0', 'P0')).state;
    expect(dgStart(one, 'u0', 1, 0, rng)).toMatchObject({ ok: false, code: 'need_players' });
    expect(dgStart(table(), 'stranger', 1, 0, rng)).toMatchObject({ ok: false, code: 'not_player' });
  });

  it('starter draws first and only the drawer sees the word', () => {
    const s = ok(dgStart(table(), 'u1', 1, 1000, rng)).state;
    expect(s.phase).toBe('draw');
    expect(s.drawer).toBe('u1');
    expect(s.order).toEqual(['u1', 'u2', 'u0']);
    expect(dgAllWords()).toContain(s.word);
    expect(dgView(s, 'u1').word).toBe(s.word);
    const other = dgView(s, 'u0');
    expect(other.word).toBeNull();
    expect(JSON.stringify(other)).not.toContain(s.word);
    expect(other.len).toBe(graphemes(s.word).length);
  });

  it('scores a correct guess by time left and rewards the drawer', () => {
    const s = ok(dgStart(table(), 'u0', 1, 0, rng)).state;
    const wrong = ok(dgGuess(s, 'u1', 'ไม่ใช่คำนี้แน่นอน', 10));
    expect(wrong.correct).toBe(false);
    const right = ok(dgGuess(s, 'u1', ` ${s.word} `, DG_DRAW_MS / 2));
    expect(right.correct).toBe(true);
    const score = (st: DrawGuessState, uid: string) => st.players.find((p) => p.uid === uid)!.score;
    expect(score(right.state, 'u1')).toBe(15);
    expect(score(right.state, 'u0')).toBe(5);
    expect(dgView(right.state, 'u1').word).toBe(s.word);
    expect(dgGuess(right.state, 'u1', s.word, 1)).toMatchObject({ ok: false, code: 'already' });
    expect(dgGuess(right.state, 'u0', s.word, 1)).toMatchObject({ ok: false, code: 'drawer' });
  });

  it('reveals when everyone guessed, then rotates the drawer, then ends', () => {
    let s = ok(dgStart(table(3), 'u0', 1, 0, rng)).state;
    for (const turn of ['u0', 'u1', 'u2']) {
      expect(s.drawer).toBe(turn);
      const at = s.startedAt + 100;
      for (const g of ['u0', 'u1', 'u2'].filter((u) => u !== turn)) s = ok(dgGuess(s, g, s.word, at)).state;
      expect(s.phase).toBe('reveal');
      expect(dgView(s, 'stranger').word).toBe(s.word);
      s = dgTick(s, at + DG_REVEAL_MS, rng);
    }
    expect(s.phase).toBe('over');
    // Two guesses at 20 points each plus 2 × 5 as the drawer.
    expect(s.players.map((p) => p.score)).toEqual([50, 50, 50]);
  });

  it('reveals the first letter at half time and times out', () => {
    let s = ok(dgStart(table(2), 'u0', 2, 0, rng)).state;
    expect(dgDeadline(s)).toBe(DG_DRAW_MS / 2);
    s = dgTick(s, DG_DRAW_MS / 2, rng);
    expect(s.hint).toBe(graphemes(s.word)[0]);
    expect(dgDeadline(s)).toBe(DG_DRAW_MS);
    s = dgTick(s, DG_DRAW_MS, rng);
    expect(s.phase).toBe('reveal');
    expect(s.last).toMatchObject({ guessed: 0, drawer: 'u0' });
    s = dgTick(s, DG_DRAW_MS + DG_REVEAL_MS, rng);
    expect(s.drawer).toBe('u1');
    expect(s.order).toHaveLength(4);
  });

  it('never repeats a word within a game', () => {
    let s = ok(dgStart(table(2), 'u0', 3, 0, rng)).state;
    const seen = new Set<string>();
    let now = 0;
    while (s.phase !== 'over') {
      if (s.phase === 'draw') {
        expect(seen.has(s.word)).toBe(false);
        seen.add(s.word);
      }
      now += DG_DRAW_MS;
      s = dgTick(s, now, rng);
    }
    expect(seen.size).toBe(6);
  });

  it('skip swaps the word once, only for the drawer, only before anyone guessed', () => {
    const s = ok(dgStart(table(), 'u0', 1, 0, rng)).state;
    expect(dgSkip(s, 'u1', 1, rng)).toMatchObject({ ok: false, code: 'not_drawer' });
    const k = ok(dgSkip(s, 'u0', 1, rng)).state;
    expect(k.word).not.toBe(s.word);
    expect(dgSkip(k, 'u0', 2, rng)).toMatchObject({ ok: false, code: 'skipped' });
  });

  it('drawer leaving ends the turn; too few players ends the game', () => {
    let s = ok(dgStart(table(3), 'u0', 1, 0, rng)).state;
    s = dgLeave(s, 'u0', 10);
    expect(s.phase).toBe('reveal');
    s = dgTick(s, 10 + DG_REVEAL_MS, rng);
    expect(s.drawer).toBe('u1');
    s = dgLeave(s, 'u2', 20);
    expect(s.phase).toBe('over');
  });

  it('only the host or staff can stop', () => {
    const s = ok(dgStart(table(), 'u0', 1, 0, rng)).state;
    expect(dgStop(s, 'u1', false)).toMatchObject({ ok: false, code: 'not_allowed' });
    expect(ok(dgStop(s, 'u1', true)).state.phase).toBe('over');
    expect(ok(dgStop(s, 'u0', false)).state.phase).toBe('over');
  });

  it('normalises guesses and counts Thai letters as grapheme clusters', () => {
    expect(normalizeGuess(' ข้าว เหนียว ')).toBe('ข้าวเหนียว');
    expect(graphemes('ช้าง')).toHaveLength(3);
  });
});

describe('draw & guess edges', () => {
  it('a player who comes back keeps their row, and leaving twice changes nothing', () => {
    let s = ok(dgJoin(dgInitial(), 'u0', 'P0')).state;
    s = dgLeave(s, 'u0', 0);
    expect(s.players).toEqual([]);
    expect(dgLeave(s, 'u0', 0)).toBe(s);
    s = ok(dgJoin(ok(dgJoin(s, 'u1', 'P1')).state, 'u1', 'ชื่อใหม่')).state;
    expect(s.players).toEqual([{ uid: 'u1', name: 'ชื่อใหม่', score: 0, here: true }]);
  });

  it('wakes the house for the hint, then for the end of the turn, and not at all when idle', () => {
    expect(dgDeadline(dgInitial())).toBeNull();
    const s = ok(dgStart(table(), 'u0', 1, 0, seededRng(4))).state;
    expect(dgDeadline(s)).toBe(s.hintAt ? Math.min(s.hintAt, s.endsAt) : s.endsAt);
    expect(dgDeadline({ ...s, hint: 'ก' })).toBe(s.endsAt);
    expect(dgDeadline({ ...s, phase: 'reveal' })).toBe(s.endsAt);
  });
});

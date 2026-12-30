import type { AnyGameModule, GameCtx } from './module';

/**
 * "เริ่มใหม่": a fresh game under the rules that apply next, with every seat back where it was (bots too, with the
 * chips each seat held). Board, scores and any round in progress are gone; the stakes of a round cut short stay with their
 * owners. A game in which that would undo a loss says so with `mustFinish`, and the host waits for the round to end.
 */
export function restartState(game: AnyGameModule, state: unknown, ctx: GameCtx): unknown {
  const st = game.status(state);
  let next = game.setup(st.next ?? st.rules);
  game.seats(state).forEach((x, seat) => {
    if (!x) return;
    const r = game.apply(next, { t: 'sit', seat, id: x.id, name: x.name, chips: x.chips, bot: x.bot }, ctx);
    if (!r.ok) throw new Error(`restart: seat ${seat} refused (${r.code})`);
    next = r.state;
  });
  return next;
}

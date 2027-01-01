# @tangwong/game-colorcue

สีไหนเอ่ย: 3–8 players. The clue giver (hinter) picks one of four secret cells on a 32 × 18 colour board and gives a clue;
the others pin a cell, hear an optional second clue, pin again, and the cell is shown. Points only, no chips, no bots on
the screen.

- A guess scores 3 on the cell, 2 in the 3×3 frame, 1 in the 5×5 frame, for each of the two pins. The hinter scores 1
  for every pin in the 5×5 frame. A cell holds one pin: the first to arrive.
- The match ends when somebody has the goal **and** everyone has hinted as often (`matchDone` in `game.ts`), or when a
  whole circle of turns passes with nobody doing anything.
- Rules: `way` (`type` or `say`) and `goal` (5–100, default 20). The first person seated may change them between matches
  (`setup` message), besides the house's rules sheet.
- Seconds: 60 to clue, 45 to guess, 45 for the second clue, 30 for the second guess. A spoken clue has 120 before it is
  skipped. A reveal moves on by itself after 60.

`viewColorCue` sends the four choices and the secret to the hinter only, until the reveal. The colours are computed in
`board.ts`; the server deals only in cells. `bot.ts` exists for the contract check and never reads the secret.

Test with `pnpm --filter @tangwong/game-colorcue test`. The screen is in `apps/web/src/games/colorcue`, with
`apps/worker/test/colorcue.test.ts` for the table host and `apps/web/e2e/colorcue.spec.ts`.

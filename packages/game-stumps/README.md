# @tangwong/game-stumps

ตอไม้กลางป่า (stumps): 3–6 players round `players − 1` tree stumps. Each round everyone chooses in secret and at once: take a
stump, steal another player's basket, or store the basket in the burrow (โพรง). A player who stored rests the next
round. Points only, no chips.

- A choice can be changed until everyone has chosen. Then the round opens. At a table with a time limit the next round
  gets 3 extra seconds (`STUMPS_REVEAL_MS`), so that people can see what happened.
- Bag of 60: 18 แอปเปิ้ล, 18 โอ๊ก, 18 พลัม, 6 ลูกสนทอง. Two items on each stump to start.
- A stump picked by exactly one player goes to them; picked by two or more it stays. A basket stolen by exactly one
  thief goes to the thief, as it was at the start of the round; two or more thieves get nothing, and so does a thief
  whose target stored. Storing moves the start-of-round basket to the burrow.
- Refill after each round: an empty stump +2, a stump with items +1 (a short bag is shared at random). When the last
  item leaves the bag, one more round is played, then the game ends.
- Score (basket + burrow): a set of แอปเปิ้ล + โอ๊ก + พลัม = 5, leftover singles 1 each, ลูกสนทอง 2 each. A tie goes to
  more ลูกสนทอง, then the win is shared.
- Table rule: `seconds` (0 = no limit, 10, 15, 30). When it runs out the table picks at random for whoever is late.
  If someone disconnects from an untimed game for five minutes, a remaining seated player can start the 15-second
  clock for the rest of that game. The host verifies the absence. Existing choices stand and the next game uses
  the configured rules.

What a client may see (`viewStumps`): the stumps and every basket per kind, how many items are left in the bag, who
has chosen (not what), the choices once revealed, a burrow stage 0–4 for each seat (0, 1–4, 5–15, 16–25, 26+), and
only its own burrow per kind. The bag order stays on the server. Everything is revealed when the game ends.

Files: `rules.ts`, `game.ts` (the reducer and the view), `bot.ts` (one simple bot), `module.ts`. Test with
`pnpm --filter @tangwong/game-stumps test`. The screen is in `apps/web/src/games/stumps`, and its button **วิธีเล่น** (how to
play) opens `HowToPlay.tsx`. More tests: `apps/worker/test/stumps.test.ts` (the table host),
`apps/web/test/stumps-table.test.tsx`, `apps/web/test/stumps-layout.test.ts` and `apps/web/e2e/stumps.spec.ts`.

The [Worker adapter](../../apps/worker/src/games-rust.ts) selects an eligible seat and supplies the random draws. [Rust](../../apps/worker/rust/src/games.rs) uses only the public baskets and stumps to decide whether to store, steal or pick a weighted stump. When everyone has chosen, [`stumps-rust.ts`](../../apps/worker/src/stumps-rust.ts) lets [Rust](../../apps/worker/rust/src/games/stumps.rs) work out the round and, after the last one, the scores; TypeScript refills the stumps, keeps the bag order and decides what each player may see. GitHub Actions compares both parts with the shared reducer in workerd: [the bot](../../apps/worker/test/games-rust.test.ts) (tie order, empty stumps, draw sequence) and [the rounds](../../apps/worker/test/gameplay-rust.test.ts).

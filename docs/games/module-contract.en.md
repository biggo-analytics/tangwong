# The game module contract (`GameModule`)

> [ภาษาไทย](module-contract.md) · English

The real definition is in [`packages/game-sdk/src/module.ts`](../../packages/game-sdk/src/module.ts). The shortest example is [`packages/game-xo/src/module.ts`](../../packages/game-xo/src/module.ts). The code that relies on this contract is the table host in [`apps/worker/src/table-do.ts`](../../apps/worker/src/table-do.ts).

```ts
defineGame<State, Action, View, Rules>({ id, prefix, name, maxTables, economy, starter?, anySeat?,
  rules: { schema, defaults, check? }, messages,
  setup, restore, apply, view, seats, status, position?, buyIn?, bot?, finished? })
```

## Hard rules

1. **Pure**: `apply`, `view`, `seats`, `status`, `position` and `bot.step` must not do any I/O, and must not call `Date.now()` or `Math.random()`. Use only `ctx.now` and `ctx.rng`. The contract check plays twice with the same seed. If the two results differ, the check fails.
2. **Do not change the old state**: always return a new state (spread or `structuredClone`). The host passes the state before and after to `finished()` to compare them.
3. **State is JSON**: no `Map`, `Set`, `Date`, classes or functions. `restore(JSON.parse(JSON.stringify(s)))` must give back the same state.
4. **Never throw an error**: an invalid action returns `reject(code, message)` with a message in Thai. This includes unknown actions (the `default:` branch of the switch).
5. **Secrets live only in the state**: `view(state, viewer)` is the only thing that reaches a player. It must not contain other players' cards, the deck or the salt.
6. **The player id comes from the host**: every action has an `id` that the host fills in from the authenticated connection. Message schemas have no `id` field. Never trust an id that comes with a message.
7. **Chips are never created or lost** (chip games): while players are seated, the total of the chips on all seats stays the same. Chips only move between seats, and only when hands are settled. The host relies on this when a game starts over in the middle of a round: everyone keeps the chips that `seats()` reports.
8. **Never change `id` or `prefix`** once the game is in production. The `id` is stored in the house's table list, and each table's Durable Object is named `<house>:<prefix>-<n>`.
9. **Whether a bot is due must depend only on the state**. The host uses the optional `bot.due(state)` to schedule an alarm. Without it, the host checks `bot.step(state, { rng: seededRng(0), now })`. Both checks must agree with whether `step` will return an action when the alarm runs with the real RNG.

## Module fields

| Field       | Meaning                                                                                                                                                                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`        | The permanent name: 2–16 lowercase letters or digits, starting with a letter, e.g. `pokdeng`                                                                                                                                                    |
| `prefix`    | 2–5 lowercase letters, used to name tables `<prefix>-<n>`, e.g. `pok-1`. It must not clash with another game (`registryProblems` checks this when the registry loads)                                                                           |
| `name`      | The Thai name that players see. The default table name is `วง<name>` ("table" + name), and the next table is `วง<name> 2` (`defaultTableName`)                                                                                                  |
| `maxTables` | How many tables of this game one house can open (1–8)                                                                                                                                                                                           |
| `economy`   | `'chips'` uses the house's chips and requires `buyIn`. `'points'` uses points just for fun, and the host does not touch the bank                                                                                                                |
| `starter`   | A new house gets its first table of this game opened automatically (`STARTER_TABLES`)                                                                                                                                                           |
| `anySeat`   | Seats are only an order (the table offers "sit" and "add a bot", not a choice of seat). If someone just took the requested seat, as when two people press at once, the host gives the next free seat instead of a refusal. Used by find the spy |
| `rules`     | `schema` (Valibot, every field has a default), `defaults`, and `check`, a cross-field check that returns a `Reject` or null                                                                                                                     |
| `messages`  | Schemas of the messages the client sends, only this game's own. Each one is a `v.object({ t: v.literal(...), ... })`                                                                                                                            |

### House rules

- House rules are a flat, one-level object. Values are numbers, booleans or short strings (`RulesShape`). This lets the house store them, send only the fields that changed, and display them without knowing the game.
- The house API accepts at most 40 fields in one change, field names of at most 40 characters, and strings of at most 20 characters (`RulesPatchSchema` in `apps/worker/src/index.ts`).
- Every field must have a default (`v.optional(schema, value)`). A table saved before a new field was added gets the default when it loads.
- The host lays the fields that were sent over the rules that apply next (`next` if there is one, otherwise the current rules), checks the result with `schema` and then `check`, and only then passes `{ t: 'rules' }` to `apply`.
- The host's own rules (`TABLE_RULE_KEYS` in `packages/game-sdk/src/table-rules.ts`, for now only `bots`) come in the same object, but the host takes them out with `splitRules` before the game sees the rules. A game must not use the same names (the contract check catches it). `bots: false` means the table is for people only: the host refuses `addBot` with `bots_off` ([ADR 0014](../adr/0014-table-settings.md)).

### Messages

- The shared messages that the host handles for every game (`CORE_MESSAGES` in `packages/game-sdk/src/messages.ts`) are `sit`, `leave`, `start`, `addBot`, `kickBot`, `say`, `throw`, `chat`, `claimWin` and `reset`. A game must not reuse these names.
- A game's own messages can carry any field that Valibot can check. Keep number ranges as narrow as possible (e.g. `intIn(0, 8)`), and give every list a maximum length (e.g. `cardList(1, 9)` or `v.maxLength`).
- Both JSON and binary table messages use the same schema, version and limit of 20 messages per second per connection. `MAX_MESSAGE_BYTES` is 4096. `parseMessage` checks the length of the raw string, while `parseValue` checks the JSON length of the decoded object including `v: 1`. The module still checks turn order, card ownership and other game rules.

## Functions

| Function                      | Contract                                                                                                                                                                                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setup(rules)`                | An empty table at round 0 with nobody seated, and `status().live === false`                                                                                                                                                                                                  |
| `restore(saved)`              | Loads a state saved by an older version, and fills in fields that were added later (e.g. `next ?? null` or `parseRules(saved.rules)`)                                                                                                                                        |
| `apply(state, action, ctx)`   | Takes both the game's actions and the core actions below. Returns `accept(state)` or `reject(code, message)`                                                                                                                                                                 |
| `view(state, viewer)`         | What `viewer` may see (`null` is a spectator). It should include `you` (the viewer's seat), `seats`, `rules` and `next` for the screen. `you` and `seats` are needed for sitting down automatically from a game set (`autoSit`)                                              |
| `seats(state)`                | An array of seats, each `{ id, name, bot, chips }` or `null`, whose length is the number of seats. Points games use `chips: 0`                                                                                                                                               |
| `status(state)`               | `{ phase, round, live, deadline, rules, next }`. `live` means a round is being played (players cannot stand up and the table cannot be closed). `deadline` is when the host will send `timeout`                                                                              |
| `position(state)`             | Optional, for board games. Returns the position as a short string, one character per square. The host puts it in `TableReport.board` so that everyone in the house can draw a small live board. Public information only                                                      |
| `mustFinish(state)`           | Optional. True while the round has to be played to its end. The players' vote to start the game over is refused then (`in_round`). Needed when starting over would give back what a player can already see is lost (Pok Deng: after the deal)                                |
| `buyIn(rules)`                | The chips needed to sit down (chip games only)                                                                                                                                                                                                                               |
| `bot.due(state)`              | Optional. Return whether a bot action is due without searching for the move.                                                                                                                                                                                                 |
| `bot.step(state, ctx)`        | Returns one action or `null`. The host tries it when the alarm fires. See rule 9 and the timing below.                                                                                                                                                                       |
| `bot.beforeStart(state, ctx)` | Bot actions before a round starts (Pok Deng: bots put down their chips). The host skips actions that are rejected, and throws them all away if `start` fails                                                                                                                 |
| `finished(prev, next, table)` | The round that just ended, `{ key, round, record, results }`, or null. The host keeps `record` for replay, and in chip games sends `results` to the league. The module must leave bots out of `results` itself (Pok Deng does this in `packages/game-pokdeng/src/module.ts`) |

### Bot scheduling in the Worker

[`TableDO`](../../apps/worker/src/table-do.ts) takes the earliest of the next bot move (`now + 800 ms`), the turn deadline and the end of an open request to start over. A `null` deadline disables the turn timer. Bots still act on untimed tables. On an alarm the host tries the bot first. A successful action goes through the normal reducer and schedules from the new state.

If `step` returns `null` on an unchanged position, the host keeps only a future deadline or tries `timeout` if it has expired. A rejected timeout clears the alarm. This avoids polling a restored board with no legal move. Keep `due` consistent with `step` for playable positions, including draw offers addressed to a bot outside its turn.

## Core actions every game must accept

| Action                                     | Sent when                                                                                                                                                    | Must do                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ t: 'sit', seat, id, name, chips, bot }` | A person taps sit, or a bot is added (a bot's `id` is `bot:<style>-<seat>`)                                                                                  | Reject if a round is being played, the seat does not exist, the seat is taken, or this person is already seated. In chip games, `chips` is the buy-in that the host has already moved into escrow. The host refunds it if the sit is rejected                                                                                                                         |
| `{ t: 'leave', id }`                       | A person stands up, a bot is kicked, a person who closed their screen is removed before a new round, or bots stand up because no person is left at the table | Reject if a round is being played. The host reads the seat's chips first, then refunds that amount once the `leave` succeeds                                                                                                                                                                                                                                          |
| `{ t: 'start', id }`                       | A seated player taps start                                                                                                                                   | Start a new round (`live` becomes true or `round` goes up), or reject with a reason such as `need_players`                                                                                                                                                                                                                                                            |
| `{ t: 'rules', rules }`                    | The house owner or a member with the `tables` permission saves the rules                                                                                     | Between rounds (`live === false`), apply them at once. In the middle of a round, keep them in `next` and apply them when the round ends. If the rules sent equal the current rules, set `next` to null. If the number of seats goes down, move the seated players together, or reject with `too_many_seated` when more people are seated than the new number of seats |
| `{ t: 'timeout' }`                         | `status().deadline` is reached                                                                                                                               | Play for the slow player (for example, draw and discard for them, or mark the first free cell). Reject with `not_due` if the time has not come yet                                                                                                                                                                                                                    |

### When a person has gone from an untimed table (`resign`)

A person who closes the screen in the middle of a round keeps the seat. At a table without a time limit (`deadline` is `null` while `live` is true) nothing would then move the game on. So a game that offers no time limit must also accept `{ t: 'resign', id }` in `apply`. When the person has had no connection for 5 minutes (`CLAIM_AFTER_MS`), a seated player can send `claimWin`. The host checks the seat, the live round without a deadline and the time away, and then applies `resign` for the person who has gone.

- Thai checkers and Makruk end the board and the other side wins. In both, players can also resign themselves, so `resign` is one of the game's own messages.
- Stumps has no single opponent to win, so it starts the 15-second clock for the rest of that game. Players cannot send `resign`: it is not in the game's `messages`.

The button is `ClaimWin` in `apps/web/src/games/board/ClaimWin.tsx`.

## What the host does for you (the module does not write this)

- The WebSocket, identity and the house membership check. A table accepts at most 24 connections, and 20 messages per second per connection.
- The shared messages: `say` (a speech bubble), `throw` (throw an item at a seat) and `chat` (the table chat, which keeps the last 100 lines and allows 5 lines per 8 seconds).
- Buy-in, cash-out, escrow, and recording results in the league (chip games).
- Bots: their names (picked from a list per style, such as ไอ้ด่าง, พี่หมู and ป้าแจ่ม), ids and alarms, and turning off adding bots per table (`bots`).
- People who have closed their screen are made to stand up before a new round starts (`leave` and a chip refund). When no person is left at the table, the bots stand up too.
- Storing the state in the Durable Object's SQLite, and keeping the last 200 rounds of history, which can be read at `GET /api/houses/:id/tables/:table/rounds` (at most 50 rounds per request, only for games with `finished`).
- Starting over (`reset`, the button **เริ่มใหม่**). A seated person asks, and every other seated person has 30 seconds to answer. Bots agree by themselves. A no, a withdrawal, the end of the time or a change of who is seated drops the request. When everyone agrees, `restartState` in `packages/game-sdk/src/restart.ts` builds a new state with `setup` and `sit`: the same seats and chips, and the rules that apply next. The round that was cut short is not recorded, and the numbers of stored rounds go on, so earlier replays stay.
- Reporting the table to the house (`TableReport` in `packages/protocol`: who is seated and since when a person has been away, who is watching (at most 30 people), which round it is, whether a round is being played, the rules, and `board` from `position`), sent whenever something changes. A change of the board position alone is sent at most once every 600 milliseconds.
- Rule changes, as described under House rules.
- Closing a table: it rejects with `in_round` if `live` is true. Otherwise it tells every connection (`closed`), refunds the chips on every seat directly, and clears the table's data. The host does not send `leave` to the module in this case.

## Error codes

Use English snake_case codes, with a short Thai message that players understand at once. The codes that the web app translates on its own are in `ERRORS` in `apps/web/src/lib/table.ts`. For any other code, the web app shows the server's `message`.

Codes already shared by games: `in_round`, `bad_seat`, `seat_taken`, `already_seated`, `not_seated`, `need_players`, `not_playing`, `not_your_turn`, `not_due`, `bad_rules`, `too_many_seated`, `unknown_action`. (Dummy uses `in_progress` instead of `in_round` when someone sits or leaves during a hand.)

Codes the host sends itself: `rate_limited`, `bad_frame`, `no_table`, `bad_message`, `not_seated`, `already_seated`, `seat_taken`, `bad_target`, `not_a_bot`, `bots_off`, `insufficient` or `no_chips` (not enough chips to sit down), `cannot_claim` and `not_away` (claiming a win), and `in_round` (closing a table during a round).

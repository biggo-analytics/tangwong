# The game module contract (`GameModule`)

ภาษาไทย: [`module-contract.md`](module-contract.md)

> The real definition is in [`packages/game-sdk/src/module.ts`](../../packages/game-sdk/src/module.ts) · The shortest example is [`packages/game-xo/src/module.ts`](../../packages/game-xo/src/module.ts)

```ts
defineGame<State, Action, View, Rules>({ id, prefix, name, maxTables, economy, starter?, anySeat?,
  rules: { schema, defaults, check? }, messages,
  setup, restore, apply, view, seats, status, buyIn?, bot?, finished? })
```

## Hard rules

1. **Pure**: `apply`, `view`, `seats`, `status` and `bot.step` must not do any I/O, and must not call `Date.now()` or `Math.random()`. Use only `ctx.now` and `ctx.rng`.
   (The contract checks play the same seed twice. If the two results differ, the checks fail.)
2. **Do not change the old state**: always return a new state (spread or `structuredClone`). The host keeps the old state to compare against in `finished()`.
3. **State is JSON**: no `Map`, `Set`, `Date`, classes or functions · `restore(JSON.parse(JSON.stringify(s)))` must give back the same state.
4. **Never throw an error**: an invalid action returns `reject(code, message)` with a message in Thai. This includes unknown actions (the `default:` branch of the switch).
5. **Secrets live only in the state**: `view(state, viewer)` is the only thing that reaches a player. It must not contain other players' cards, the deck or the salt.
6. **The player id comes from the host**: every action has an `id` that the host fills in from the session. Never trust an id from the message (message schemas have no `id`).
7. **Chips are never created or lost** (chip games): while players are seated, the total of the chips on all seats stays the same. Chips only move between seats.
8. **Never change `id` or `prefix`** once the game is in production, because they are the names of the Durable Objects that already store tables.

## Module fields

| Field       | Meaning                                                                                                                                                                                                                    |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`        | The permanent name, 2–16 lowercase characters, e.g. `pokdeng`. It is stored in the house's table list.                                                                                                                     |
| `prefix`    | 2–5 lowercase characters, used to name tables `<prefix>-<n>`, e.g. `pok-1`. It must not clash with another game.                                                                                                           |
| `name`      | The Thai name that players see (`วง` ("table") + name is the default table name)                                                                                                                                           |
| `maxTables` | How many tables of this game one house can open (1–8)                                                                                                                                                                      |
| `economy`   | `'chips'` uses the house's chips (requires `buyIn`) · `'points'` uses points just for fun, and the host does not touch the bank                                                                                            |
| `starter`   | A new house gets its first table of this game opened automatically                                                                                                                                                         |
| `anySeat`   | Seats are only an order (the table offers "sit" and "add a bot", not a choice of seat). Asking for a seat someone just took, as when two people press at once, gets the next free seat instead of a refusal (find the spy) |
| `rules`     | `schema` (Valibot, every field has a default), `defaults`, and `check`, a cross-field check that returns a `Reject` or null                                                                                                |
| `messages`  | Schemas of the messages the client sends (only this game's own). Each one is a `v.object({ t: v.literal(...) })`                                                                                                           |

### House rules

- House rules are a flat, one-level object. Values are numbers, booleans or short strings (`RulesShape`). This lets the house store them, send only the fields that changed, and display them without knowing the game.
- Every field must have a default (`v.optional(schema, value)`). A table saved before a new field was added gets the default when it loads.
- The host checks `schema` and then `check` before it passes `{ t: 'rules' }` to `apply`.
- The host's own rules (`TABLE_RULE_KEYS`, for now only `bots`) come in the same object, but the host takes them out before the game sees the rules. A game must not use the same names (the contract checks catch it). `bots: false` means the table is for people only: the host refuses `addBot` with `bots_off` (ADR 0014).

### Messages

- Shared messages that the host handles for every game (do not reuse these names): `sit`, `leave`, `start`, `addBot`, `kickBot`, `say`, `throw`
- A game's own messages can carry any field that Valibot can check. Keep number ranges as narrow as possible (`intIn(0, 8)`), and every list must have a `maxLength`.
- The host always checks the size (4 KB), the JSON, `v: 1`, the schema and the rate limit before a message reaches the module. But the module must check on its own that the move follows the game's rules (for example, whether it is the player's turn, or whether the card is really in their hand).

## Functions

| Function                      | Contract                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setup(rules)`                | An empty table at round 0 with nobody seated; `status().live === false`                                                                                                                     |
| `restore(saved)`              | Loads a state saved by an older version, and fills in fields that were added later (e.g. `next ?? null`, `parseRules(saved.rules)`)                                                         |
| `apply(state, action, ctx)`   | Takes both the game's actions and the core actions below. Returns `accept(state)` or `reject(code, message)`                                                                                |
| `view(state, viewer)`         | What `viewer` is allowed to see (`null` = a spectator). It should include `you` (the viewer's seat), `rules` and `next` for the screen to use                                               |
| `seats(state)`                | An array of seats, `{ id, name, bot, chips } \| null`, whose length is the number of seats (points games use `chips: 0`)                                                                    |
| `status(state)`               | `{ phase, round, live, deadline, rules, next }`: `live` = a round is being played (players cannot stand up and the table cannot be closed) · `deadline` = when the host will send `timeout` |
| `buyIn(rules)`                | The chips needed to sit down (chip games only)                                                                                                                                              |
| `bot.step(state, ctx)`        | The next action of the bot whose turn it is, or null · the host waits 0.8 seconds, applies it, then asks again                                                                              |
| `bot.beforeStart(state, ctx)` | Bot actions before a round starts (Pok Deng: bots place their bets). The host throws them all away if `start` fails                                                                         |
| `finished(prev, next, table)` | The round that just ended: `{ key, round, record, results }`. The host keeps `record` for replay and (chip games) sends `results` to the league                                             |

## Core actions every game must accept

| action                                     | Sent when                                                                                                                | Must do                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ t: 'sit', seat, id, name, chips, bot }` | A person taps sit, or a bot is added (`id` = `bot:<style>-<seat>`)                                                       | Reject if a round is being played, the seat does not exist, the seat is taken, or this person is already seated · chip games: `chips` is the buy-in that the host has already moved into escrow               |
| `{ t: 'leave', id }`                       | A person stands up, a bot is kicked, a person who closed their screen is removed before a new round, the table is closed | Reject if a round is being played · the host refunds chips equal to `seats()[i].chips` before the leave                                                                                                       |
| `{ t: 'start', id }`                       | A player at the table taps start                                                                                         | Start a new round (`live` becomes true or `round` goes up), or reject with a reason, such as not enough players                                                                                               |
| `{ t: 'rules', rules }`                    | The house owner or a moderator saves the rules                                                                           | Between rounds (`live === false`), apply them at once · in the middle of a round, keep them in `next` and apply them when the round ends · if the number of seats goes down, move the seated players together |
| `{ t: 'timeout' }`                         | `status().deadline` is reached                                                                                           | Play for the slow player (for example, do not draw, or mark the first cell) · reject with `not_due` if the time has not come yet                                                                              |

## What the host does for you (the module does not write this)

- The WebSocket, identity and house membership · at most 24 connections per table · 20 messages per second
- Buy-in, cash-out, escrow, and recording results in the league (chip games)
- Bots: their names (ไอ้ด่าง, พี่หมู, ป้าแจ่ม), ids and alarms · turning off adding bots per table (`bots`)
- People who have closed their screen are made to stand up before a new round starts (`leave` + chip refund)
- Storing the state in the Durable Object's SQLite · history of the last 200 rounds (`/api/houses/:id/tables/:table/rounds`)
- Reporting the table to the house (`TableReport`: who is seated, which round it is, whether a round is being played, the rules), sent whenever something changes
- Rule changes: it merges the fields that were sent with the current rules, checks `schema` + `check`, then applies them
- Closing a table: it rejects if `live` · refunds the chips on every seat · tells the spectators (`closed`) · clears the data

## Error codes

Use English snake_case codes, with a short Thai message that players understand at once. The codes that the web app translates on its own are in `apps/web/src/lib/table.ts` (`ERRORS`). Codes already in shared use:
`in_round`, `bad_seat`, `seat_taken`, `already_seated`, `not_seated`, `not_your_turn`, `not_due`, `bad_rules`, `too_many_seated`, `unknown_action`, `bots_off` (host)

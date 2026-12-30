# Game screens and the kit

> [ภาษาไทย](ui-kit.md) · English

The kit's code is in [`apps/web/src/games/kit`](../../apps/web/src/games/kit). The screen to read first as an example is [`apps/web/src/games/xo`](../../apps/web/src/games/xo).

A game screen reaches the app only through `../kit`. Do not import other parts of the app directly, such as `ui/House` or `lib/house`, so that the house can change its internals without breaking the game. The other import sources a game screen may use are:

- `@tangwong/games` for the rules' types and helpers (such as `XoView` and `botsAllowed`)
- `@tangwong/protocol` for types and constants shared with the server (such as `TableSummary`)
- `../board` for board games: `BoardStage` (the table's stage), `Seat` (a seat), `MatchFields` (the settings form and its texts for a game with a number of boards to win and a time per move), `MoveRows` (the list of moves), `ClaimWin` (the button for when a person has gone), and `pixel`, `marks` and `Sil` (draw boards, pieces, marks and the outline of a piece as pixel art in code)
- the drawing helpers in `../../art/` that games already use, such as cards (`cards.js`), chips (`chips.js`) and the find the spy cards. Some of these helpers use licensed art that is not in the repository (see [`docs/art.en.md`](../art.en.md)).

Two files of the present games reach further: `dummy/hint.ts` loads its Wasm module through `lib/browser-wasm` ([ADR 0042](../adr/0042-dummy-hints.en.md)), and `spy/Table.tsx` reads a character's look through `lib/look-lz`.

Read names and defaults from `GAME_CATALOG`. Render legal moves and deadlines from the server view. A `null` turn deadline hides the countdown while bots can still play. Keep the Worker’s [Wasm adapter](../../apps/worker/src/games-rust.ts) out of the web bundle. `GameConnection` handles binary negotiation and JSON compatibility.

## `ClientGame`

```ts
export const xoScreen = defineClientGame({
  id: 'xo', // the same id as the rules module
  // the spot on the map and where the character sits, or null when the game has no spot of its own
  spot: { act: 'checkers', x: 342, y: 304, dir: 'up' },
  emptyText: 'ลานโอเอ็กซ์ใต้ถุน · สองคน เติมบอทได้', // shown when people choose a game or a table and nobody is seated
  Table: lazyTable(() => import('./Table').then((m) => m.XoTable)), // the table screen (props: GameTableProps)
  rules: { Form: XoForm, lines: xoLines, summary: xoSummary }, // error is optional
});
```

| Field           | Where it is used                                                                                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spot`          | `act` must match a game area in `GAME_AREAS` in `apps/web/src/art/art.js`. Only the maps of older houses have these areas. A new game should use `null` (see [creating-a-game.en.md](creating-a-game.en.md))                                |
| `shareSpot`     | Optional, together with `spot: null`. The `act` of another game's spot, whose menu then also offers this game. Thai checkers, chess and Makruk join the XO lawn (`checkers`) this way                                                       |
| `rules.Form`    | The form in the "จัดวง" (Manage tables) dialog and behind the gear button at the table (for the house owner and members with the `tables` permission). It gets `{ r, set }` (`RulesFormProps`), and `set` takes only the fields that changed |
| `rules.lines`   | The read-only rules page (for members) and the notices when the rules change. Returns `[label, value][]`                                                                                                                                    |
| `rules.summary` | The short line under the table's name in the game gallery and the lists of tables, e.g. `ชนะก่อน 2 กระดาน · ไม่ใช้ชิป` ("first to win 2 games · no chips")                                                                                      |
| `rules.error`   | Optional. What is wrong with the rules, in Thai, or `null`. The save button is disabled while there is an error. The form shows the text itself, as `PokForm` does. The server always checks again                                          |

## `GameTableProps`: what a screen receives

| Prop               | Meaning                                                                                                                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `houseId`, `table` | The house id and the table id, e.g. `xo-2`                                                                                                                                                                       |
| `house`            | The house's `HouseSession`                                                                                                                                                                                       |
| `summary`          | The table as the house lists it (name, rules, who sits). It may be `undefined` until the house has sent it                                                                                                       |
| `onClose()`        | Leave the table screen                                                                                                                                                                                           |
| `onChips()`        | Ask the house to refresh the chip balance (chip games)                                                                                                                                                           |
| `openRules()`      | Open the table's rules page                                                                                                                                                                                      |
| `voice`            | Optional. Voice state from the house call (`TableVoice`: who is talking, and my own mic)                                                                                                                         |
| `spectate`         | Optional. Watch only: the screen offers no seat to take and no bot to add. The board games, find the spy and stumps use it. Dummy and Pok Deng do not                                                            |
| `autoSit`          | Optional. The seat to take as soon as the table connects, such as the chair of a game set that the player walked to. If it is taken, the first free seat is used. The game's view must include `you` and `seats` |

## What the kit provides

| Export                                                                                             | What it is for                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useTableConnection<View, Out>(props, setup?)`                                                     | Creates the table's `GameConnection`, reconnects on its own, takes the seat in `autoSit`, shows errors and a start over as toasts, and when the table is closed tells the player, refreshes the chips and closes the screen. `setup` wires extra handlers such as `onSay` and `onThrow`                                                                                                                                             |
| `GameConnection`                                                                                   | What `useTableConnection` returns: `view.value` (the latest view), `online.value`, `chat.value` (the table chat), `you.value` (my own uid) and `send(msg)`, which adds `v: 1`                                                                                                                                                                                                                                                       |
| `TableHeader`                                                                                      | The top bar: back button, table name, status line (`sub`), the notes "กติกาใหม่เริ่มตาหน้า" (new rules from next round), "เล่นกับคนเท่านั้น" (people only) and "กำลังต่อใหม่…" (reconnecting), the faces of up to three people who watch, a mic button (when `voice` is given), the game's own buttons (`children`), **ชวนเพื่อน** (invite a friend), **เริ่มใหม่** (start over, for seated people, with the vote of the others) and the rules button |
| `TableChatPanel`                                                                                   | The table chat panel                                                                                                                                                                                                                                                                                                                                                                                                                |
| `useRulesNotice(rules, next, lines)`                                                               | A toast that tells everyone at the table when the rules will change next round, and again when they do                                                                                                                                                                                                                                                                                                                              |
| `useCountdown(deadline)`, `secondsLeft(deadline, now)`, `TurnRing`                                 | The turn countdown: `useCountdown` gives a time that changes once a second, on the second, until the deadline (and not at all without one). `TurnRing` is the ring around the seat whose turn it is, drained by a timer over the whole turn                                                                                                                                                                                         |
| `Seg`, `Stepper`, `NumField`, `Mult`, `Toggle`                                                     | Rules form fields: segmented choice, − and + stepper, number field, multiplier and switch                                                                                                                                                                                                                                                                                                                                           |
| `Card`, `Portrait`, `Icon`, `Modal`, `ConfirmButton`                                               | A playing card, a character portrait, an icon, a dialog, and a two-step confirm button                                                                                                                                                                                                                                                                                                                                              |
| `seatPortrait(seat)`, `people`, `BOT_PIDS`, `ensurePerson`, `pidOf`                                | The character picture of the person or bot in a seat                                                                                                                                                                                                                                                                                                                                                                                |
| `sfx`                                                                                              | Sound effects synthesized with Web Audio, such as `card`, `flip`, `chip`, `chips`, `cut`, `riffle`, `tap`, `win`, `lose`, `splat`, `bonk`, `pop`, `knock` and `chime` (the full list is `SFX` in `apps/web/src/art/art.js`)                                                                                                                                                                                                         |
| `api`, `errorText`, `toast`, `me`, `clamp`, `fmt`, `signed`, `storeGet`, `storeSet`, `ITEMS`       | General helpers                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `lazyTable(load)`                                                                                  | Downloads the table screen when somebody first opens it, which keeps a game's code out of the first download ([size limits](../../apps/web/README.md#size-limits)). If the download fails, it shows a message with a way back to the house                                                                                                                                                                                          |
| `defineClientGame`, `ClientGame`, `GameTableProps`, `RulesFormProps`, `TableVoice`, `HouseSession` | The screen definition helper and types                                                                                                                                                                                                                                                                                                                                                                                              |

## Recommended screen layout

```tsx
export function XoTable(props: GameTableProps) {
  const conn = useTableConnection<XoView, CoreMessage | XoMessage>(props);
  const view = conn.view.value;
  useRulesNotice(view?.rules, view?.next, xoLines);
  const close = () => {
    if (view && view.you !== null && view.phase !== 'play') conn.send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };
  return (
    <section class="tview bk-view xview" aria-label="วงโอเอ็กซ์">
      <TableHeader voice={props.voice} title="วงโอเอ็กซ์" summary={props.summary} sub={…} pending={!!view?.next}
        offline={!conn.online.value && !!view} backLabel={…} onBack={close} openRules={props.openRules} />
      <BoardStage top={…} bottom={…} board={(fit) => <OxBoard … />} />
    </section>
  );
}
```

- Set the `aria-label` of the `<section>` to `วง<game name>`, because the e2e tests use it to find the screen.
- Before closing the screen, if the player is seated and not in the middle of a round, send `{ t: 'leave' }` to give back the seat (and the chips).
- Use `disabled` instead of hiding a button that cannot be pressed, when players should know the button exists.
- At a table set to people only (`botsAllowed(props.summary?.rules)` is false), hide the add-bot buttons. `TableHeader` already shows the reason, "เล่นกับคนเท่านั้น" (people only), and the server refuses with `bots_off` anyway.
- For sound and motion, use `sfx` and short CSS transitions. Respect `prefers-reduced-motion` for long animations.

## Styles

- Game CSS lives in `apps/web/src/styles/`. Games with a lot of CSS have their own file, imported by the screen: `dummy.css` from `dummy/Table.tsx`, `spy.css` from `spy/Table.tsx`, `stumps.css` from `stumps/Table.tsx` and `chips.css` from `pokdeng/Table.tsx`. Board games share `board.css`, which `BoardStage` imports. CSS shared by the whole app is in `app.css` and `extra.css`.
- Start class names with the game's short prefix so they do not clash, such as `x-` for XO, `d-` for Dummy and `spy-` for find the spy.
- For colours, use tokens such as `--card`, `--ink`, `--accent` and `--line`, which have values for both day and night mode. Table surfaces (wood, mat, green felt) may use fixed colours, because they are objects in the scene.
- The screen must work on a 390 px wide screen without horizontal scrolling. Board games use `BoardStage`, which measures itself and hands the board a `Fit`, so the board fills the table in whole pixels. A board that needs a minimum size can pass `want`. On a short or narrow screen the scale may be a fraction, and on a phone held sideways the seats stand beside the board.
- Every seat and control must stay within reach on a small phone in both orientations. `table-responsive.spec.ts` checks this at 320 × 568 px for chess, Dummy and Pok Deng.
- Some browsers cannot lay out a `fieldset` as a grid. Put the grid in a `<div>` inside it, as `fieldset.x-frame` does with `div.x-board` inside it, in `apps/web/src/games/xo/OxBoard.tsx`.

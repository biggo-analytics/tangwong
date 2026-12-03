# Game screens and the kit

ภาษาไทย: [`ui-kit.md`](ui-kit.md)

> Code: [`apps/web/src/games/kit`](../../apps/web/src/games/kit) · Example: [`apps/web/src/games/xo`](../../apps/web/src/games/xo)

A game screen imports from `../kit` only. It must not import other parts of the app directly (`ui/House`, `lib/house` and so on). This way the house can change its internals without breaking games.

## `ClientGame`

```ts
export const xoScreen = defineClientGame({
  id: 'xo',                                          // matches the module in the rules half
  spot: { act: 'checkers', x: 342, y: 304, dir: 'up' }, // zone on the map and where the avatar sits (null = none)
  emptyText: 'ลานหมากฮอสใต้ถุน · สองคน เติมบอทได้',    // text in the table list when nobody is seated
  Table: XoTable,                                    // the table screen (props: GameTableProps)
  rules: { Form: XoForm, lines: xoLines, summary: xoSummary, error?: … },
});
```

| Field           | Used in                                                                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules.Form`    | The form in "จัดวง" (Manage tables) and the gear button at the table (staff) · receives `{ r, set }` · `set` takes only the fields that changed |
| `rules.lines`   | The read-only rules page (members) and the notice when the rules change · `[label, value][]`                                                   |
| `rules.summary` | The short line under the table name in the list, e.g. `ลง 10–500 · นั่ง 1,000 ชิป` ("bet 10–500 · sit with 1,000 chips")                          |
| `rules.error`   | A check before sending. The error shows under the form and disables the save button (the server always checks again)                           |

## `GameTableProps` that the screen receives

`houseId`, `table`, `house` (HouseSession), `summary` (the table as the house list knows it: name, rules), `onClose()`, `onChips()` (asks the house to fetch the chip balance again), `openRules()` (opens the table's rules page)

## What the kit gives you

| Item                                                                   | What it is for                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useTableConnection<View, Out>(props)`                                 | Connects to the table's WebSocket, reconnects on its own, shows errors as toasts, and closes the screen when the table is closed · returns `conn` (`conn.view.value`, `conn.send(msg)`, `conn.online`)                                      |
| `TableHeader`                                                          | The top bar: back button, table name, status line, the badges "กติกาใหม่เริ่มตาหน้า" ("new rules from next round"), "เล่นกับคนเท่านั้น" ("people only") and "กำลังต่อใหม่" ("reconnecting"), the game's own buttons (children) and the rules gear button |
| `useRulesNotice(rules, next, lines)`                                   | A toast that tells everyone at the table when the rules will change next round, and again when they actually change                                                                                                                         |
| `useNow(ms)`, `secondsLeft(deadline, now)`                             | The countdown clock for the turn                                                                                                                                                                                                            |
| `Seg`, `Stepper`, `NumField`, `Mult`, `Toggle`                         | Fields for the rules form (choice buttons, − +, number, ×multiplier, switch)                                                                                                                                                                |
| `Card`, `Portrait`, `Icon`, `Modal`, `ConfirmButton`                   | Cards, character portraits, icons, dialogs, a two-step confirm button                                                                                                                                                                       |
| `seatPortrait(seat)`                                                   | The portrait of the person or bot in a seat                                                                                                                                                                                                 |
| `sfx`                                                                  | 8-bit sounds: `card`, `chip`, `flip`, `win`, `lose`, `splat`, `bonk`, `pop`                                                                                                                                                                 |
| `toast`, `me`, `api`, `fmt`, `signed`, `storeGet`, `storeSet`, `ITEMS` | General helpers                                                                                                                                                                                                                             |

## Recommended screen layout

```tsx
export function XoTable(props: GameTableProps) {
  const conn = useTableConnection<XoView, CoreMessage | XoMessage>(props);
  const view = conn.view.value;
  useRulesNotice(view?.rules, view?.next, xoLines);
  return (
    <section class="tview xview" aria-label="วงโอเอ็กซ์">
      <TableHeader title="วงโอเอ็กซ์" summary={props.summary} sub={…} pending={!!view?.next}
        offline={!conn.online.value && !!view} backLabel={…} onBack={close} openRules={props.openRules} />
      …board, seats, buttons…
    </section>
  );
}
```

- Set the `aria-label` of the `<section>` to `วง<game name>` (`วง` means "table"). The e2e tests use it to find the screen.
- Before the screen closes, if the player is seated and no round is being played, send `{ t: 'leave' }` to give back the seat (and the chips).
- If a button cannot be pressed, mark it `disabled` instead of hiding it, when the player should know that the button exists.
- At a table set to people only (`botsAllowed(props.summary?.rules)` is false), hide the add-bot button. `TableHeader` already gives the reason, "เล่นกับคนเท่านั้น" (the server refuses with `bots_off` anyway).
- For sound and motion, use `sfx` and short CSS transitions. If you have long animations, respect `prefers-reduced-motion`.

## Styles

- Write CSS in `apps/web/src/styles/extra.css`. Start class names with the game's short prefix (`x-` for XO, `d-` for Dummy) so they do not clash.
- For colours, use the tokens (`--card`, `--ink`, `--accent`, `--line` …) that have both day and night values · table surfaces (wood, mat, green felt) can use fixed colours, because they are objects in the scene.
- The screen must work on a 390 px screen: the board uses `width: min(360px, 100%)` and `aspect-ratio`, and the seats stack vertically in `@media (max-width: 640px)`.
- In some browsers `fieldset` cannot be a grid. Put the grid on a `<div>` inside it (a lesson from `.x-board`).

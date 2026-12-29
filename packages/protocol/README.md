# @tangwong/protocol: shared messages and rules

`@tangwong/protocol` is the contract between the web client (`apps/web`) and the Worker (`apps/worker`). It holds:

- the [Valibot](https://valibot.dev) schemas of every message a client sends to a house;
- the TypeScript types of every message a house or a table sends back;
- the shapes of the HTTP API;
- limits and constants that both sides must agree on;
- pure rule functions that both sides run, so that the client's preview and the server's check always agree.

The package has no build step. `package.json` exports the TypeScript source (`"exports": { ".": "./src/index.ts" }`),
and Vite and Wrangler compile it with the app that imports it. It depends on `valibot`, `@tangwong/game-sdk`,
`@tangwong/games` and `@tangwong/meeting`.

## What it exports

Everything is exported from `src/index.ts`, which re-exports the other modules.

| Module             | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`     | `PROTOCOL_VERSION`; frame size limits (`MAX_MESSAGE_BYTES` for tables, `MAX_SPACE_MESSAGE_BYTES` for houses); keep-alive (`PING_MS`, `STALE_MS`, `TAB_ID_RE`); `SpaceClientSchema` and `SpaceClientMsg` (client to house); `SpaceServerMsg` (house to client); `TableServerMsg` (table to client); `RtcSignalSchema` and `StrokeSchema`; member roles (`ROLES`, now only owner and member, and `LEGACY_ROLES` for the old role call), the `roledefs` and `mroles` messages, chips, chat, decor and file limits (for example `START_CHIPS`, `DAILY_CHIPS`, `MAX_FILE_BYTES`, `HOUSE_FILE_QUOTA`); `TableReport`; the HTTP API shapes (`Me`, `HouseView`, `BankView`, `LeagueRow`, `RoundRecord`, `ApiError` and others); `parseMessage` |
| `src/move.ts`      | Binary movement frames: `encodeMove` and `decodeMove` (client to house, 6 bytes), `encodeRelay` and `decodeRelay` (house to client, 8 bytes), opcodes `OP_MOVE` and `OP_MOVE_NEG`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/look.ts`      | Avatar palettes and parts, `LookSchema`, `NameSchema`, `HouseNameSchema`, `ProfileSchema`, `DEFAULT_LOOK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `src/roles.ts`     | House roles ([ADR 0023](../../docs/adr/0023-house-roles-and-permissions.md)): the ten permissions `PERMS` in three tiers (`channels.private` was added to the original nine, see the ADR 0023 appendix) (`PERM_TIERS`), `RoleDef`, `DEFAULT_ROLES` (ผู้ช่วยดูแล and ช่างตกแต่ง), `RoleInputSchema`, `RoleIdSchema`, `permsOf`, `canGrant`, `canDelegateRole`, `CO_OWNER_ROLE_ID`, `CoOwnerSchema`, `MAX_ROLES` and the role colours                                                                                                                                                                                                                                                                                                          |
| `src/layout.ts`    | Room builder rules: land, rooms, corridors, doors, walls and room voice; `validateOp` checks one building step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/prefab.ts`    | Ready-made rooms: what each template places, and whether it fits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/desk.ts`      | What makes an office chair a desk seat                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `src/legacy.ts`    | The first house's own furniture, placed once in every house                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/map.ts`       | Map versions (`v1`, `v2`, `v3`: none) of the first house                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/music.ts`     | The house music queue: state and pure functions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/loan.ts`      | Chip loan limits and shapes (`LOAN_MAX`, `LOAN_DAYS`, `LOAN_MAX_DAYS` and others)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/push.ts`      | Web Push subscription and notification payload shapes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/meet-plan.ts` | From a meeting to the task board ([ADR 0051](../../docs/adr/0051-meeting-to-boards.en.md)): plans, their lines and `MeetPlanSchema`. An entry point of its own (`@tangwong/protocol/meet-plan`), not re-exported                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

Messages that only one game understands are not here. Each game package defines them in its module, and the table
host builds the full schema with `tableMessageSchema` from `@tangwong/game-sdk` (see
[`docs/games/module-contract.en.md`](../../docs/games/module-contract.en.md)).

## How messages are validated

The browser uses the TypeScript codecs in this package. The [Worker adapter](../../apps/worker/src/wire.ts) calls [Rust](../../apps/worker/rust/src/wire.rs) for binary frames and copies outgoing bytes before queueing them. The Worker still checks message schemas, limits, identity and permissions.

| Where                                 | What checks it                                                                                      | On failure                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| House text (`SpaceDO`)                | `parseMessage` with `SpaceClientSchema` and the house size limit, with a separate allowance for SFU | `bad_message`                                                          |
| House movement                        | Verify opcode, length, coordinates, direction and the movement window                               | Ignore the frame                                                       |
| House pen, throw and emote            | Check the appropriate rate limit, then decode the binary frame                                      | `rate_limited` or `bad_message`                                        |
| Table text (`TableDO`)                | `parseMessage` with `tableMessageSchema(game.messages)`                                             | `bad_message`                                                          |
| Table binary (`TableDO`)              | `decodeTable`, restore `v: 1`, then `parseValue` with the same schema as text                       | `bad_frame` if decoding fails, `bad_message` on size or schema failure |
| HTTP API (`apps/worker/src/index.ts`) | The `body()` helper parses the JSON and checks it with a Valibot schema                             | `400`, with the first issue's message                                  |

Every JSON message carries `v: 1`. The schemas accept only `v` equal to `PROTOCOL_VERSION`.

The table client requests `?bin=1` and waits for `welcome.bin` before sending binary frames. Both paths share the same message counter. `MAX_MESSAGE_BYTES` applies to the raw JSON string or the reconstructed JSON including `v: 1`. The Worker clears the used table scratch bytes after decoding, including on failure.

Messages from the server to the client are TypeScript types only. The web client does not validate them at run
time. It handles the types it knows and ignores the rest.

### Co-owner appointments

Only the current owner can `POST /api/houses/:id/members/:uid/co-owner` for another active member. The strict
`CoOwnerSchema` accepts `{"on":true}` to appoint or `{"on":false}` to revoke. The Worker checks the signed session
and SpaceDO rechecks authority at the write. Setting the same state twice is safe.

The member's `role` stays `member`. The reserved `CO_OWNER_ROLE_ID` (`co-owner`) travels in `Member.roles`,
`welcome.memberRoles` and live `mroles` updates. Keep it out of `roledefs`. The hyphen excludes it from
`RoleIdSchema`. Clients should check the marker for appointments and use `permsOf` for ordinary permissions.

The marker adds `decor`, `build`, `tables`, `desk`, `kick` and `assign`. Use `canDelegateRole` when evaluating a role
for assignment or removal. Co-owners can delegate only roles limited to the first four permissions, even if other
roles add permissions. Other members with `assign` retain the existing subset rule. Target checks still apply.
Revocation removes the marker immediately. Transfer clears all appointments and preserves the ordinary roles
of other appointees. See [ADR 0032](../../docs/adr/0032-house-co-owners.en.md) for privacy and compatibility details.

### Optional house capabilities

- `src/journal.ts` holds the house levels, badge rules and Bangkok calendar day calculations. An optional
  `welcome.journal` and private `journal` updates carry only the recipient's counters and milestones. Clients
  hide the controls when the field is absent. The client may send `journal.thank` (target uid only) or
  `journal.pin` (an earned badge id or null). Only `welcome.memberBadges` and server `journal.pin` messages
  share a member's choice with the house. The server supplies the acting identity and day.
- `src/fight.ts` holds the fight mode rules. A client sends only `fight.set` (its own switch) and `fight.hit` (no
  target and no damage). `welcome.fighter`, `peers[].fighter`, `fight.peer` and `fight.hit` carry power as times from
  the moment of sending, and `house.fight` holds the house's settings.

- `src/sfu.ts` defines `sfu`, `sfu.room` and `sfu.result` in v1. A socket in an eligible call may send a larger
  negotiation frame (up to `SFU_FRAME`, 256 KiB). The compact JSON prefix must start with `{"v":1,"t":"sfu",`.
  The server checks the parsed type, current room epoch and requested source revisions. Provider credentials
  and session IDs stay on the server. The optional `joining` list lets clients defer new mesh offers briefly.
  Only ready publications in `members` are available for subscription. Old browsers can ignore the invitation and continue using mesh.
- With `?batch=1` and at least 12 connected sockets, the house can group nearby movement relays. Opcode 10 carries 2–49 ordered eight-byte relays. The queue flushes when full or after a single 24 ms wait per burst. One relay keeps its original encoding. Clients without `batch=1` receive individual relays. All clients still send six-byte moves.
- `welcome.net: true` means the house takes media traffic reports. Only then does a client send `net` at most once a
  minute per tab: bytes since its last report by path (`p2p`, `turn`, `sfu`) and kind (`audio`, `video`, `screen`),
  each an `[up, down]` pair. The server keeps one report per socket per 50 seconds and treats the numbers as
  observations (ADR 0028). Clients that never saw the field send nothing.
- `welcome.chips: true` means the house sends `chips` when a ledger entry moved this person's chips. The message has
  no amount: the client asks `GET /api/houses/:id/bank?view=balance`. A client that saw the field asks only every
  5 minutes besides; without it, or while the socket is down, it asks every 30 seconds.
- The optional house theme defaults to `classic`. The owner or a co-owner sets one of `HOUSE_THEMES` through
  `PATCH /api/houses/:id/theme`. A missing theme on an older house must remain readable.
- The optional `HouseInfo.festival` defaults to off. The owner or a co-owner sends `{mode}` to `PATCH /api/houses/:id/festival`
  to select `off`, `auto` or a festival ID. The permanent house theme and furniture stay unchanged. Manual mode
  stays open. The automatic calendar in `@tangwong/protocol/festival` uses Bangkok days, hints up to three days
  ahead and leaves a souvenir the following day. Active events take priority over hints, and hints over souvenirs.
  Members can `POST` a single `{key, item}` to the same URL during the event. The server derives the current key,
  e.g. `2027-newyear` on both sides of New Year's Eve, and rejects stale or inactive requests with HTTP 409.
  Each item (0, 1 or 2) sets one bit in `progress[key]`. A mask of 7 completes a souvenir. Only the latest 32
  occurrences by first contribution are retained. Switching modes, including off, preserves them. The existing
  `house` and `welcome` messages carry the aggregate without member IDs or submission times.

## Adding a message without breaking old clients

TangWong is a PWA, and every merge to `main` deploys. People keep the app open for hours, so an old client often talks
to a new server. The pull request template asks you to confirm:

> A new message between the client and the server has a schema in `packages/protocol` (or in the game module), and
> an old client that is still open does not break.

See [`.github/PULL_REQUEST_TEMPLATE.md`](../../.github/PULL_REQUEST_TEMPLATE.md) and the standards in
[`CONTRIBUTING.md`](../../CONTRIBUTING.md).

Follow these rules:

1. **New client-to-server message:** add a new `t` value to `SpaceClientSchema`, or to the game module's `messages`.
   An old client never sends it, so nothing breaks.
2. **New field in a client-to-server message:** make it `v.optional(...)`, and give the server a sensible behaviour
   when it is missing. Old clients do not send it. For example, `ch` on a chat message means the whole-house chat when
   it is left out.
3. **New server-to-client message:** add it to `SpaceServerMsg` or `TableServerMsg`. Old clients ignore a `t` they do
   not know, so the new client must not depend on an old server sending it either.
4. **New field in a server-to-client message:** make it optional in the type (`field?: T`), and let the client fall
   back when it is missing. For example, `welcome` from an older server has no `map`, and the client then uses `v1`.
5. **Never change the meaning or the type of an existing field, and never remove one** while clients that use it may
   still be open. Add a new field instead.
6. **Binary frames:** do not change the layout of an existing opcode. Add a new opcode, as `OP_MOVE_NEG` was added for
   negative positions. Old clients ignore an opcode they do not know.
7. **Do not bump `PROTOCOL_VERSION`.** The server rejects every message whose `v` is not the current version, so a
   bump would cut off every open client at once.
8. **Add tests** for the new schema (valid and invalid input) here or in the game package, and for the server's
   handling in `apps/worker/test/`.

## Tests

```bash
pnpm --filter @tangwong/protocol test
```

- Test files are `test/**/*.test.ts`. Some are property tests with [fast-check](https://fast-check.dev).
- Coverage uses `@vitest/coverage-v8`. The minimums are in the `coverage.thresholds` of
  [`vitest.config.ts`](vitest.config.ts). CI fails when coverage falls below them.
- `testTimeout` is 30 seconds, because the property tests build many maps and layouts.
- The tests do not need the art.
- GitHub Actions compares encoded bytes and malformed inputs in [wire-rust.test.ts](../../apps/worker/test/wire-rust.test.ts), checks recipient selection in [spatial.test.ts](../../apps/worker/test/spatial.test.ts) and exercises JSON and binary forms over WebSockets in [binary.test.ts](../../apps/worker/test/binary.test.ts).

## More documentation

- [`docs/design/architecture.en.md`](../../docs/design/architecture.en.md): how the house and table WebSockets work
- [`docs/games/module-contract.en.md`](../../docs/games/module-contract.en.md): game modules and their messages
- [`apps/worker/README.md`](../../apps/worker/README.md): routes and Durable Objects

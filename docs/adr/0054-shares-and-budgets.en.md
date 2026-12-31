# 0054: A share for everyone and a budget for each member

- Status: Accepted · 2026-12-31

[ภาษาไทย](0054-shares-and-budgets.md)

## Context

Anyone can come in as a guest without signing up (ADR 0006), so a limit per account stops nobody who makes another one.
Some things belong to the whole site: the room for files that must stay free (ADR 0041), the units YouTube gives for a day,
the messages of the LINE bot, the one model that reads meetings (ADR 0051) and the places for AI apps (ADR 0036). And a house
is one thread: 20 messages a second are nothing when they are chat, and far too much when each of them moves a column of
2,000 cards or looks through years of history.

## Decision

- **Shares of the day.** `DirectoryDO` counts, per UTC day, what a person and what a network used of the things the site
  shares (`apps/worker/src/shares.ts`): new houses, bytes uploaded, reports, playlists and registrations of AI apps. A network
  is an IPv4 address or the /64 of an IPv6 address. It is stored as a keyed hash, cut short, and deleted when the day is over.
- **Something is always left for people.** What houses fetch by themselves ("add similar songs") and playlists may use only
  a part of YouTube's units each. A copy of files inside a house stops at the first warning level, before uploads do.
- **Work is counted, not only messages.** A member has a budget for changes on task boards, in cards changed: 6,000 at once,
  refilled by 400 per second. It is charged after the work, so one large change always fits and the next one waits.
  Searches through all history, notices to other people's devices and buy-ins at tables have budgets of their own.
- **Work in the background comes in slices.** Board rules share one budget per run, and what does not fit goes on in a later
  run. The reading of a long meeting rests after 10 parts, so that other houses have their turn, and ends at 80.
- **Places are limited per person too**, so that one member cannot take all the places of a house: 10 open boards (20 with
  closed ones) of the 30 (80), 20 of the 30 projects, and a full house or table still takes somebody who is not inside.
- **Nothing is lost.** A refusal says what happened, in Thai. Notices that do not ring are in the bell. What has to wait
  is done later.

Every value is several times what the busiest real use needs. They stand in the code beside what they limit.

## Alternatives

- **Sign-in before heavy actions.** Ends what makes the house easy to enter, and accounts of providers can be made too.
- **A puzzle for new accounts.** One more third party on the page, against the strict CSP, and in the way of everyone.
- **Only rules in Cloudflare's dashboard.** They count requests, not bytes, cards or songs, and are not reviewed with the code.

## Consequences

- People behind one address (an office, a mobile network) share the network's part of a day.
- The budgets inside a house are in memory and start again when it wakes. The shares of the day are stored.
- Several accounts together can still use up the places of a house. Its owner removes them, which now also ends the invite
  links that were made before.
- A new shared resource needs a line in `SHARES`, and the privacy notice says what is counted.

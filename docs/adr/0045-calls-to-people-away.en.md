# 0045: Calling someone who is not in the house

- Status: Proposed
- Date: 2026-12-28

[ภาษาไทย](0045-calls-to-people-away.md)

## Context

A private talk (`talk`) names its target by session id, so only connected people can be called. People want to call
someone whose app is closed, and the house must not hang up on its own.

## Decision

- Additive messages: `call` (by `uid`, `ask`/`end`), `call.state` (`sent`/`opened`/`dnd`) and `welcome.calls`.
  Accepting and declining stay on `talk`.
- A `calls` table in SpaceDO holds waiting calls and missed ones not yet told, for at most 7 days. `call_rings` keeps
  when a pair rang devices for an hour, for the limit. Both are appended to `MIGRATIONS`; no new Durable Object class.
- A call lasts while the caller stays connected: a closed socket hangs up. There is no call timer; the alarm only
  deletes old rows.
- The caller is told "sent" in every case and never whether the person takes notifications, except for do not disturb,
  which the house already shows.
- Limits: the same pair rings devices at most once in 60 seconds and 5 times an hour. Three people can be ringing one
  person at a time; the next is kept as a missed call.
- No house-wide switch for the owner. Each person can turn off "calls to me" or use do not disturb.

## Consequences

- Who called whom and when is stored: deleted once told, when it expires, or by forget-me.
- The Mac and Windows apps get no Web Push, so they cannot be called while closed.
- Older clients ignore the new messages and call connected people as before.

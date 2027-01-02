# ADR 0040: GitHub cards in several chat rooms, from several repositories

[ภาษาไทย](0040-github-chat-rooms.md)

- Status: Accepted · 2026-12-25

## Context

[ADR 0037](0037-team-connections.en.md) lets a room admin bind one repository to one meeting room. A house has several
chat rooms and several repositories, and the same team wants a repository in more than one place. Linking again for each
room, and copying the same switches, does not fit.

## Decision

**The house links GitHub once.** The owner uses the same sign-in as ADR 0037 (the installation ID in a redirect is never
read; only repositories the person can push to, inside installations of the app, are offered). The offer is held for ten
minutes. The owner then picks which repositories the house keeps, up to 30. GitHub is asked again that each installation
still grants its repository, and the owner is checked again after that wait. The list lives in `gh_house_repos`.

**A chat room chooses from that list.** A room hears from up to 10 repositories, each with its own `FeedConfig`
(PR, review, CI failed, CI passed, deploy, push, and the branch mode of ADR 0037) in `gh_chat_feeds`. Choosing a
repository or changing its switches needs two things: the house chat permission (`chat`, which the owner always has) and
the right to manage that room. The room's creator alone is not enough. A repository can be private, and an open room is
readable by everyone in the house, so letting any member make an open room and point it at a private repository would
publish its pull requests and failing checks. A creator can still take a repository out of their room and set their own
notification level. Only the owner and a room's managers receive the whole repository list; anyone else sees only the
repositories of a room they can read.

**Cards.** A verified delivery for an installation and repository the house holds goes to every chat room that listens to
it, through the parser, `branchWanted`, `feedWanted` and `mergeCard` of ADR 0037. One card per PR or run (`ref`) is
updated in place. A card is a chat message from `sys:github` with a row in `gh_chat_cards`; the room keeps cards as chat
history like any other message, without pruning, and takes at most 12 new ones a minute. A redelivery of an event is not shown twice. Private rooms show cards only to
people who can read the room. Notifications use each person's level for that room (`gh_feed_pref`, zone `c<room>`).
Old clients ignore the new message types and the optional `gh` field of a chat message.

**Meeting rooms.** The people who run a meeting room choose which chat rooms' cards it shows (`ghsrc:<zone>`). The cards
join the meeting chat with a negative id and the name of the chat room, and each person receives only those from chat
rooms they can read, live and in the history. The meeting chat has a filter: all, one chat room, or none. The
one-repository binding of ADR 0037 keeps working unchanged.

**Forgetting.** Repositories linked by a person are removed with their feeds and cards when that person leaves or is
removed, asks to be forgotten, or hands over the house. The new owner links again. Deleting a chat room removes its feeds
and cards.

## Consequences

Three tables are created with `CREATE TABLE IF NOT EXISTS` in the house schema, so existing houses get them when the
object wakes; no migration entry is added and nothing is renamed. The GitHub controls, filters and cards share one lazy
chunk with its own size budget. Opening a meeting chat checks project access before requesting the feed controls.
A card can also load this chunk when the viewer can read its source chat room. Only the owner can manage house
repositories. A busy chat room can reach the per-minute cap, which drops new cards and allows edits to existing ones.

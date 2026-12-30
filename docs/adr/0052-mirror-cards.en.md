# ADR 0052: Mirror cards, one card in more than one place

[ภาษาไทย](0052-mirror-cards.md)

- Status: Accepted · 2026-12-30 · Extends [ADR 0050](0050-agile-boards.en.md)

## Context

One piece of work often belongs on two boards: the web team builds it, and the marketing team waits for it. Until now
the second team made a copy, which was out of date a day later, or put a link into a card of its own, which shows nothing
until it is opened. Trello has mirror cards for this, and people who come from there ask for them.

Constraints: a merge is a deployment, so stored boards must stay readable and pages left open must keep working. A
members-only board is closed to everybody else, the owner of the house included ([SECURITY.md](../../SECURITY.md)). The
numbers of a sprint must not count one piece of work twice.

## Decision

### A mirror is a place and nothing else

A mirror (การ์ดเงา) is a row of `tk_cards` whose `mirror` names a card. It has a board, a column and a position, and no
title, text, people or dates of its own. What it shows is read from the card each time it is sent
(`apps/worker/src/task-mirror.ts`), so there is no copy that could be out of date, and nothing to synchronise. A change of
the card, of its column, or of the labels and fields it carries is sent to the boards that show it, in the same
transaction.

A mirror of a mirror is a mirror of the card. A card can be shown in 20 more places, on its own board too.

### Changing it changes the card

A message with the id of a mirror is done to the card, under the rules and rights of the card's own board. Only four are
about the place: move, archive, restore and delete. Taking a mirror off a board leaves the card alone. It can be taken
back for a day and is not listed in the archive.

When the card goes to the archive its mirrors stay and say so. When it is deleted they go with it.

### Seeing a mirror gives nobody a right

Whoever sees a card may show it on a board they work on. For each person the server looks again at whether they may see the
card's own board. Everybody else gets a mirror without a title, a name or a number (`mirror: {}`), drawn as a lock. The
history of the board says that a mirror was added and to which column, never of what. They are not told when the card
changes, and a column that they sort puts it last, because its place among names of their own choosing would give the
title away. They can still move it and take it off, because the place belongs to their board.

### It counts on its own board only

A mirror has no points and no sprint. It is left out of the number of cards, the sprint and its figures, the summary, the
export, search, "my cards" and the plans made from meetings. It sets off no rule. It counts towards the limit of 2,000 cards a
board, because it has to be drawn like any other.

A copy of a board keeps its mirrors. Where the board shows a card of its own twice, the copy shows its own copy twice.

### On the page

The card has **ทำการ์ดเงาในอีกที่** in its menu. A link of a card, pasted as the name of a new card, makes a mirror too, as
in Trello. A strip with the view of the card's own board says where it is. Its window is the window of the card: the page
opens the card's board behind the one on screen for as long as it needs it, so labels, people and fields are the right
ones. A bar in the window says which board that is.

### Storage and compatibility

One column and one partial index, added by one step of `MIGRATIONS` that can run twice. One new message (`tk.card.mirror`)
and one optional field (`TkCard.mirror`); `PROTOCOL_VERSION` does not change. A page from before this change draws a
mirror as a card, and what is done to it reaches the right one. No personal data is added.

## Not done

- Copies that are kept in step. Two truths would need rules for who wins.
- Mirrors between houses. Houses share nothing.
- A mirror of a whole column, or of what a search finds.

## Consequences

- A person who works on both boards can change a card from either. Somebody who only sees the card's board can show it, and
  cannot change it.
- Whoever puts a mirror on a board tells its members that a card exists, and no more.
- The column of a mirror and the column of its card are independent. "Finished" is a tick on the card, so it shows in both.

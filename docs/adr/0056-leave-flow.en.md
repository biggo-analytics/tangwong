# 0056: The whole way of a leave request

- Status: Accepted · 2027-01-01 · Extends ADR 0043

[ภาษาไทย](0056-leave-flow.md)

## Context

[ADR 0043](0043-leave-requests.en.md) gave a house a leave form, up to four approval steps, teams, holidays, balances and a CSV. We
compared it with the leave part of an ordinary HR system. The parts were there, but a request had no way of its own:

- Nobody could see where a request stood, who had answered it and what they had said.
- An approver could say yes or no only. A wrong date meant a refusal and a new request.
- Leave could be cancelled only while it waited.
- Nobody was reminded. A request stood still while its approver was away.
- A medical certificate had no place. Nobody could check sick leave at all: it needs no approval, and its reason was shown
  to nobody.
- Every house worked Monday to Friday, and a type of leave could not say whether it is paid, how long it may last at once or
  whether weekends count, as the law counts maternity leave.
- The result reached people in the app only.

## Decision

### The request

- **A request is a document with a history.** It has a number, the Buddhist year and a counter (`2570/0001`), which is never
  given twice. A new table `lv_log` keeps every act with who, when, at which step and in what words. The person who asked and
  the approvers see the steps with the names of the people who answer, and who it waits for now.
- **Six states, four of them known before.** `wait`, `ok`, `no` and `cancelled` stay. "Sent back" is a mark on a waiting
  request (`back`) and "asks to cancel" a mark on an approved one (`undo`), because an open page of an older version knows
  four states only and shows those correctly.

  | From           | What happens                              | To                                        |
  | -------------- | ----------------------------------------- | ----------------------------------------- |
  | waiting        | an approver of this step says yes         | waiting at the next step, or approved     |
  | waiting        | … says no                                 | refused                                   |
  | waiting        | … sends it back, saying what to change    | sent back                                 |
  | waiting        | the person changes it, at the first step  | waiting at the first step                 |
  | sent back      | the person changes it                     | waiting at the first step                 |
  | either of them | the person takes it back                  | cancelled                                 |
  | approved       | the person takes it back before it begins | cancelled                                 |
  | approved       | … after it has begun                      | asks to cancel; the last approver answers |
  | asks to cancel | the approver agrees                       | cancelled                                 |
  | asks to cancel | the approver or the person says no        | approved                                  |

- **A changed request starts again at the first step** and keeps its number, its documents and its first day of filing. The
  days ahead that a type asks for are counted from that first day unless the leave now begins earlier, so a request is not late
  because it was sent back.
- **Two requests cannot share any time.** A morning and an afternoon of one day can.
- **Somebody may look after the work meanwhile** (`cover`), a member the person names. They are told when the leave is
  approved or cancelled. They learn who is away and when, not what kind of leave it is.
- **Filing for somebody else** is for people with `forms` and for those who approve that member's requests, for a colleague
  who is ill. The person is told, the history names who filed it, and the approvers stay the same.

### Answering

- **A stand-in** (`lv_subs`): an approver names one person who also holds `leave.approve`, or the owner, for up to 366 days.
  Both may answer. The stand-in never answers a request of their own.
- **Reminders** go out at nine in the morning of a working day: the first after as many working days as the house sets (one, or
  none at all), or on the last working day before the leave begins when that is sooner, then every working morning, five times at
  most. Several at once are one push and one mail. A request that was sent back reminds the person who asked. That person may also
  remind the approvers once a day.
- **Asking the owner as well** after a number of working days without an answer. It is off until a house turns it on. The owner
  then belongs to that step; the others may still answer.
- **Up to 30 requests can be approved at once.** What somebody else has answered meanwhile is left out.
- An approver sees who else is away in the same days: the person's team, or everybody in a house without teams. Names and dates,
  never why.

### Types of leave, days and holidays

- A type can say: paid in full, in part or not at all; a document from this many days on; the longest leave at once; how many
  days back it may start (30 unless set); whether every day of the calendar counts. Pay is a note for people. Nothing is
  computed from it.
- **The document is asked for, not required.** A sick person files first and adds the certificate later. The request shows
  that it is missing.
- **Ready-made types** can be added one by one: maternity, a spouse at a birth, care for a sick newborn, military service,
  ordination, without pay. Where the law sets a number, the type starts from it and says so (the Labour Protection Act as in force
  since 7 December 2025). A house may change every field, because it may give more.
- The house chooses the **days of the week it works**.
- **Holidays of 2027 come with the app**: the list of the Bank of Thailand, 18 days, in `packages/protocol/src/holidays.ts`. A
  house without any holiday in that year gets them once, when somebody opens its leave pages. Each can be changed or deleted and is
  not filled in again.

### Documents

- Up to five for a request, 10 MB each, JPG, PNG, WebP or PDF. The Worker looks at the first bytes, so a page cannot pass as
  a picture. All documents of a house together may take 500 MB. The bytes are in `FileDO`, apart from the shared files.
- **Whoever may read the reason may open the documents, and nobody else.** The house answers this again for every download. An
  approver whose role was taken away reads neither, also not in requests that were decided long ago. An upload that no request uses
  is deleted after a day.

### Who sees what: changes to ADR 0043

- **Leave that needs no approval has readers.** The heads of the team, or the owner when there is no other head, are stored with
  the request and may read the reason and the documents. Before, nobody could. The form names them before the request is sent.
- `leave.all` also shows the days each member has left, never reasons or documents.
- An owner whom nobody approves is not asked to approve themselves: their leave is approved when it is filed.

### Telling people

- The bell and push tell more (`more` beside the five old kinds). A push opens the request or the inbox: `?leave=<id>`,
  `?leave=inbox`.
- **Mail** ([ADR 0055](0055-notices-by-email.en.md)) has the topic `leave`: a request that waits for you, its result, a request
  that came back, reminders, being named as stand-in, and work that somebody handed over. A mail has the name, the type, the dates
  and the number of the request, and **never the reason, the documents or what an approver wrote**.

### Rust and TypeScript

`rust/src/leave.rs` and `dates.rs` count the minutes, find clashes, check the rules of a type, count what is carried over, decide
each move of the table above and find the next morning to remind. The Worker uses them for every decision. The form uses the same
rules in TypeScript (`packages/protocol/src/leave.ts`) for its preview, so it works before any WebAssembly is loaded, and tests
compare both. Permissions, storage, words and sending stay in TypeScript, as [ADR 0034](0034-rust-wasm.en.md) divides them.

## Alternatives

- **New states instead of marks:** clearer in the database, but an open page of an older version would show such a request without a
  state, and an older list would lose it.
- **Refusing requests without a certificate:** people would file sick leave late, or upload anything.
- **A calendar of holidays from an outside service at run time:** one more service that can fail, for a list that changes once a
  year.
- **Working hours for each person, shifts and overtime:** a house would have to keep everyone's contract. Eight hours stay one
  day.
- **Reading leave without approval only with a new permission:** the heads would have to be given it one by one, and until then
  a certificate would again be read by nobody.

## Consequences

- New tables and columns are created when a house wakes (`LEAVE_SCHEMA`, `leaveColumns`), so no `MIGRATIONS` entry is needed. Older
  code ignores them, so a rollback is safe. It would show a sent-back request as waiting.
- Requests from before have no number and a short history. Those that wait get reminders from the next working morning on.
- The privacy notice, `SECURITY.md` and the erasure cover documents, history, stand-ins and the person who takes over the work. After
  an erasure, what the person did to requests of others stays as "former member", without their words.
- The holidays of the next year have to be added once a year ([how](../MAINTAINING.en.md#public-holidays-of-the-next-year)).
- The numbers of a type are the house's own. The app is not legal advice.

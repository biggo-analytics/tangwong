# 0055: Notices by e-mail

- Status: Accepted · 2027-01-01

[ภาษาไทย](0055-notices-by-email.md)

## Context

Notices reach a person in the bell, on their devices (ADR 0019) and in a LINE group. Somebody who is not in the house, has no
device registered and does not read the group learns nothing: that a house became theirs, that a report was answered, that
somebody linked a sign-in to their account. Leave requests need a result that is written down and can be found later.
TangWong sent no e-mail until now, and its privacy notice said so. Most accounts have no address: guests have none, and only
Google gives one.

## Decision

- **Cloudflare Email Service sends the mail**, through a `send_email` binding of the Worker. There is no key to keep, and the
  domain, its DNS records and the list of addresses that bounced stay where the site already is. It writes to any address on
  the Workers Paid plan: 3,000 mails a month are included, then $0.35 per 1,000.
- **It is off until somebody turns it on.** Without the secret `MAIL_DOMAIN`, nothing about mail is shown and nothing is
  queued. It is set after the domain is set up for sending ([how](../DEPLOY.en.md#notices-by-e-mail-cloudflare-email-service)). Previews have no
  binding. The binding itself allows one sender only: `noreply@` and the site's domain.
- **Each person chooses.** An address counts after a code sent there was typed in, also when it came from a linked Google
  sign-in: this proves that mail arrives. Then there is a switch for each topic and for each house. News about the account
  itself (a sign-in linked or undone, signed out everywhere, a changed address, a deleted account) has no switch, because it
  may be about somebody else.
- **One place knows addresses.** `MailOffice` is the instance `mail` of `AccountDO`, so no new class is needed. A house hands
  over a notice for a uid and is never told whether that person takes mail. The report box knows its sender by a keyed code
  only, and so it stays. An address is shown to its owner and is in no log.
- **A notice is not lost and not sent twice.** A house writes it down in the same transaction as what it tells about, and
  hands it over until the office has it. The office remembers ids for three days. It asks the switches again right before
  sending. A newer notice of one thread takes the place of an older one that still waits.
- **Failures are told apart.** Busy: tried again after 1, 5, 30, 120, 360 and 720 minutes, for a day at most. The site may
  not send, or its number for the day is used up: everything waits an hour. An address that bounces is marked, its owner sees
  it, and nothing more goes there until it is confirmed again.
- **A limit for a day.** 300 mails for the whole site (`MAIL_PER_DAY`), 40 to one person, 5 codes per person and per address.
  Notices leave a tenth of the day to codes, and summaries leave a third to notices.
- **Every mail can be stopped from the mail.** Its link works without signing in and for one topic. Opening it changes
  nothing, because programs that check mail open every link; the button does, and so does the "unsubscribe" of the mail
  program (RFC 8058). That one is called by the server of the mail provider, which Bot Fight Mode on the domain may stop, so
  it uses the `workers.dev` address (`FEED_ORIGIN`), as the [calendar links](0057-house-calendar.en.md) do.
- **What a mail says.** What happened, who did it and one button to the page. Never a private message, a leave reason or a
  file. Names that people typed are shown as text and cannot become a link.
- **Rust writes the mail** (`rust/src/mail.rs`, `text.rs`): the page, the plain text, the cut of a long subject, and when to
  try again. Addresses, switches, the queue and the sending are TypeScript, as ADR 0034 divides them.

## Alternatives

- **Another mail service** (Resend, Postmark, Amazon SES): one more company that gets the addresses, and one more key.
- **Cloudflare Queues for the outbox:** a new resource and a consumer for a few mails a day. The storage and alarm of a
  Durable Object are there, and the queue has to look at the person's switches anyway.
- **The address of the sign-in without a code:** five of six providers give none, and an old address would get news of the
  account that somebody else reads.
- **Addresses in each house:** a house would know who takes mail, and an erasure would have to visit every house.

## Consequences

- The privacy notice, the erasure of an account and `SECURITY.md` cover the address. Deleting the account sends one last mail.
- A new kind of notice adds a topic to `MAIL_TOPICS`. A topic that somebody has not chosen gets the value of `MAIL_DEFAULT`.
- A new account of the service starts with a low number a day that grows by itself. Its limit is found out by sending, so
  `MAIL_PER_DAY` should stay below it.
- A rollback is safe: older code does not read the new tables, and what waits in them is too old after a day.
- The mails are in Thai, like the pages that they lead to.

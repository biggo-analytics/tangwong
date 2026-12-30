# ADR 0037: Room admins connect GitHub and Trello themselves

[ภาษาไทย](0037-team-connections.md)

- Status: Accepted · 2026-12-25 · Extended by [ADR 0040](0040-github-chat-rooms.en.md)

## Context

Connecting a [team space](0031-team-hub.md) to an outside service needed the `TEAM_INTEGRATIONS` secret. The operator had to hold each room's tokens and edit the secret for every change.

## Decision

Room admins connect from **Room settings**. These connections are read-only. Routes in `TEAM_INTEGRATIONS` keep working and win for the same house, room and provider.

**GitHub** uses one GitHub App for the whole service. The installation ID GitHub returns in a URL can be forged and IDs are sequential, so it is never read. The person signs in with GitHub (user authorization) and may only pick a repository their own account can push to, inside an installation of this app. A token for that repository is requested again before saving and before every read. If GitHub no longer grants it (404 or 422), the room shows the connection as lost. The user token is used once and discarded. Only the repository name and installation ID are stored.

**Webhooks.** The app has one webhook URL. The signature is checked with the app's secret, then the event goes to every room bound to that installation and repository. `DirectoryDO` indexes which houses are bound, and each house checks its own rows again.

**Trello** uses Trello's authorize page. The token returns in the URL fragment, and `trello-connect.html` hands it to the Worker with a signed state bound to the person's session. It is stored with AES-GCM, bound to the house and room.

Both record who connected and add a room audit entry. They are removed on disconnect, when that person asks to be forgotten, and when the room or house is deleted.

A connection belongs to the person who made it. When they leave the house, are removed or banned, or stop being the room's administrator, the token and connection are deleted, an audit entry is written and admins see a notice in the team space asking them to connect again.

## Consequences

The new secrets are optional and the buttons stay hidden without them. See [setup](../team-integrations.en.md). Self-connected Trello has no webhook, so people fetch by hand. Rotating `TEAM_TOKEN_KEY` means connecting Trello again. Disconnecting does not revoke access at the provider; the person can do that in their GitHub or Trello account. The connecting person's rights are checked when they connect. Later reads only check that the installation still reaches the repository.

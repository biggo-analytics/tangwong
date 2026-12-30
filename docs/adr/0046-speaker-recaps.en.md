# ADR 0046: Use Pathumma to draft meeting recaps by speaker

[ภาษาไทย](0046-speaker-recaps.md)

- Status: Accepted · 2026-12-29 · Partially superseded by ADR 0051 · Changed 2026-12-30 and 2026-12-31

## Context

[ADR 0044](0044-gpu-speech.en.md) allowed the model to select exact excerpts. One sentence can span several clips. A reader may see “finished” without knowing which task was finished, or see only one open issue when a speaker reported several.

## Decision

- Keep the initial keyword draft. When the reviewer selects **ให้ AI ช่วยร่าง**, the [application Worker](../../apps/worker/src/standup-ai.ts) combines adjacent short clips from one microphone and substitutes temporary numbers for speaker identities. It batches all substantive passages from the selected room and time range. A preview can load 12,000 source clips. The initial keyword selection still ranks the first 3,000.
- The VM selects context-supported [vocabulary](../../packages/meeting/vocabulary.json) corrections by index, drafts by speaker, then checks each point against its evidence. The Worker independently checks the edits and references. It names who has open work or asks for help, and compares retained Daily forms and task history locally. No historical work data goes to inference.
- Show raw evidence with capture times, spelling notes and coverage only to the reviewer. Surface partial batches and unresolved speakers. The evidence refers to the original generated draft even after editing.
- Add an optional `format: "recap"` to the [private API](../../apps/asr/README.md). Pathumma on the transcription VM writes Thai points with numbered references. Each point may cite passages from only one speaker. Requests omitting `format` still receive exact excerpts.
- The Worker assigns each point to the microphone owner using the cited passages and checks for some unsupported claims. The [report](../../apps/worker/src/standup-report.ts) groups bullets by person. If the model is unavailable or no usable points remain, the draft retains only saved information such as updates and tasks. Reviewers can reload the keyword draft.
- Keep [review and confirmation](../design/office-brief.en.md) before delivery. The [Slack sender](../../apps/worker/src/standup-slack.ts) uses Slack blocks for the heading, names and bullet lists. It treats user and model text as literal content.

## Consequences

References allow the Worker to check microphone ownership. A generated summary may still misattribute work or reverse a negation. Reviewers need to check the transcript, particularly for shared microphones and partial results. Requesting a draft never closes a task, posts to Slack or adds persistent storage.

## Changed 2026-12-30

[ADR 0051](0051-meeting-to-boards.en.md) adds `format: "tasks"`. In a room linked to a task board it sends display names and the titles of that board's cards with the passages, and certain changes go to the board. The recap still sends no work data, changes no task and adds no storage.

## Changed 2026-12-31

- Since 2026-12-30 the Worker asks once more when the answer to a batch of 12 or more passages has fewer points than a third of them. It does so after every batch is read, for at most two batches a draft and only while time is left, and keeps the answer with more points (`assist` in `apps/worker/src/standup-ai.ts`).
- The evidence of a short answer also shows the question that somebody else asked just before it.

# ADR 0044: Transcribe Thai speech on a GPU and use Pathumma to select evidence

[ภาษาไทย](0044-gpu-speech.md)

- Status: Accepted · 2026-12-29 · Partially superseded by ADR 0046 and ADR 0051 · Changed 2026-12-29 and 2026-12-30

## Context

[Meeting transcription](0030-meeting-speech.md) already associates each clip with a published microphone and a time. Several people can speak at once. A shared CPU container has limited capacity, and keyword matching alone can mistake a question or a plan for a completed task. A reviewer needs to check who reported progress, what remains and who requested help.

## Decision

- Keep the existing WebRTC call and room permissions. The [application Worker](../../apps/worker/src/meeting-speech.ts) requests GPU decoding of completed clips through the private speech binding. The [speech Worker](../../apps/speech/gateway.mjs) sends only PCM and service headers to an authenticated HTTPS gateway. Pruksa v3 Offline processes the whole clip and can batch clips from different microphones. Older callers keep using [Paxa](0035-private-pcm.en.md), which also handles unavailable or overloaded GPU service. On-device recognition and private live previews remain available.
- Keep the existing [SpaceDO](../../apps/worker/src/space-do.ts) transcript and its 90-day retention. People in the room can download retained text. Capture time and microphone ownership support review even if inference finishes later. Anyone sharing a microphone may be credited to its owner. TangWong keeps no audio recordings.
- Generate a keyword draft first. When a reviewer explicitly requests AI help, the [Worker](../../apps/worker/src/standup-ai.ts) samples across speakers for that room and time range, replacing member IDs with temporary numbers. [Pathumma 35B](../../apps/asr/summary.py) assigns candidate numbers to work, reported completion, pending issues, next steps or requests for help. This keeps the speaker mapping in TangWong and lets the Worker check each quote against the original clip, including negations. The [report](../../apps/worker/src/standup-report.ts) keeps saved task status separate from spoken claims.
- Keep [Slack approval](../design/office-brief.en.md#operator-setup) in TangWong. The Daily starter or, for a separate meeting outside retained and active Daily rounds, the house owner must review and confirm from the configured room. The server rechecks the source revision before sending edited text. The GPU host has no Slack credential.

## Consequences

The operator must protect the gateway credentials and disable audio, prompt and response logging. Speech can contain personal data even after speaker IDs are removed. Bounded queues and sampling can omit evidence. Reviewers can check the transcript and correct the draft before sharing. Files and Slack copies have their own retention.

[Deploy](../DEPLOY.en.md) and [test the GPU service](../../apps/asr/README.md) separately. Removing the gateway secrets restores Paxa and keyword drafting without migrating room data or changing the client protocol.

## Changed 2026-12-29

[ADR 0046](0046-speaker-recaps.en.md) changes the requested AI draft to per-speaker paraphrases with numbered references. Transcription, retention and approval permissions stay the same.

## Changed 2026-12-30

[ADR 0051](0051-meeting-to-boards.en.md) lets a meeting change the cards of the task board that its room is linked to. Drafts for Slack still change no task and still need approval.

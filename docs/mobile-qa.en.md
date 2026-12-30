# Test phones and calls across networks

> [ภาษาไทย](mobile-qa.md) · English

Review the [Playwright checks](testing.en.md) for the build under test and record device checks separately. Each row below is a
test to run. An empty row has no result.

## Automated checks

[CI](../.github/workflows/ci.yml) builds the Worker’s Rust module before browser tests. The `kernels` job checks computation and WebSocket delivery. Separate Chrome tests cover a local nine-person SFU call returning to an eight-person mesh, a ten-person mesh across rooms and detection of missing voice links. Record physical-device audio and relay results separately.

The [Android](../.github/workflows/android.yml) and [Apple](../.github/workflows/apple.yml) workflows open the phone apps in an Android emulator and an iPhone Simulator. They make no call and use no real microphone, camera or speaker.

### Reproduce the mobile checks

Install rustup, the browsers and art. Run this command by itself from the repository root. It builds the server Wasm automatically.

```bash
pnpm e2e e2e/mobile.spec.ts e2e/mobile-network.spec.ts
```

The mobile profiles cover touch, the house, controls, tables, meeting, and chat. The small-screen test rotates a
320 × 568 viewport with a draft open and sends messages in both orientations. The network test delays each direction
of the guest's house WebSocket by 150 ms, closes it, and rejects at least one reconnect. It checks presence,
messages sent during the outage, duplicate messages and replies. It also checks that received audio bytes increase
on both peers before and after reconnecting. The delay applies to signalling and chat. WebRTC media flows separately.

On macOS, Playwright WebKit can gather local network candidates but never receive the other peer's ICE checks.
For tests on `127.0.0.1` only, [the browser helper](../apps/web/e2e/helpers.ts) gives macOS WebKit an empty ICE
server list and routes UDP host candidates to the same port on `127.0.0.1` or `::1`. The browser still negotiates
ICE, encrypts and sends real media with a test microphone. The app and other engines keep their ICE settings.
Local runs cannot establish mobile radio quality, NAT traversal, TURN use, OS suspension or real speaker playback.

## Physical setup

1. Use an approved HTTPS preview of the build under test and a disposable house. Record the build from
   `/api/health` and check both devices loaded the same version. A phone cannot reach the computer's loopback URL.
   Keep the local e2e server and its test settings private.
2. Use two testers, headphones, fresh test profiles and fictitious names. Join by invite. After joining, open
   `/h/<house-id>?voicecheck=1` on both devices. Use the house URL without the invitation token. Allow the mic
   and camera when testing them. Reopen the house with `?voicecheck=0` after the run.
3. For cross-network rows, use independent internet connections. Disable Wi-Fi on the cellular side and check
   the network indicator. Two devices on the same hotspot count as one network. For relay checks use a preview
   configured with [TURN](configuration.en.md) and a test network known to require relay.

### The TangWong apps on a phone

Each build of the [Android app](../apps/android/README.md) and the [iPhone app](../apps/apple/README.md) opens one fixed server. For Android, `-PpreviewPr=<number>` makes a Debug build that opens the preview of that pull request. For iPhone, set `TANGWONG_HOST` in Xcode.

- **เปิดลิงก์** ("open a link") on Android and **เปิดลิงก์บ้าน** ("open a house link") on iPhone accept house, invitation, message and task links. They refuse an address with `voicecheck`. Send that address in the chat of the test house, then tap it in the app.
- The Android app blocks screenshots and screen recording. Copy the numbers of the panel by hand.
- Record the version of the app as well as the build of the web page.

### Meeting transcription

Standard local runs and PR previews leave automatic transcription off. On an authorized test deployment with a version tag and the private `SPEECH` binding, inform participants that opening a meeting mic starts transcription. Use synthetic phrases and check [cloud and on-device modes](design/office-brief.en.md) separately. Mute, leave and rejoin. Allow a final captured segment to arrive, check that new muted speech stays out, and verify a person outside the room cannot see the transcript. Keep audio and transcript text out of the QA log.

## Device matrix

| Run | Device A                            | Device B                 | Network change                                                                                                              |
| --- | ----------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| M1  | iPhone Safari                       | Android Chrome           | Both on home Wi-Fi A                                                                                                        |
| M2  | iPhone Safari                       | Android Chrome           | Home Wi-Fi A and independent home Wi-Fi B                                                                                   |
| M3  | iPhone Safari                       | Android Chrome           | A switches from Wi-Fi to mobile data and back while B remains on Wi-Fi                                                      |
| M4  | Android Chrome                      | Desktop Chrome           | A switches from mobile data to Wi-Fi and back while B stays on another connection                                           |
| M5  | Installed PWA on each phone in turn | A second device          | Lock for 30 seconds, return, then disconnect for 15 seconds and restore network                                             |
| M6  | Phone on a restricted test network  | Phone on another network | Confirm actual relay selection during a voice call                                                                          |
| M7  | TangWong app on Android             | iPhone Safari            | Connect and disconnect Bluetooth headphones, switch from Wi-Fi to mobile data and back, then lock for 30 seconds and return |
| M8  | TangWong app on iPhone              | TangWong app on Mac      | The changes of M7, then take a phone call and return                                                                        |

For each run, exchange a distinct phrase in both directions. Stay near each other on the map, then join the house
call. Check camera motion on both screens. Rotate with the keyboard open, send a message and close chat by touch.
During each change record the time from network restoration or wake to correct presence, first successful reply,
two-way voice and moving video. Send a numbered message from the online peer during the outage. Check the message
appears once on return, the reply arrives once and each roster lists two people. Repeat muted and verify the mic
stays muted. Record any tap, manual reconnect or reload needed. Use a separate trial to deny the mic, then grant
access and try again.

M7 and M8 measure how a call recovers. Neither app promises that a call continues while the phone is locked or another app is open.

To compare processor and battery use on a real Android phone, follow [Android battery measurements](rust-wasm.en.md#android-battery-measurements-with-github-actions).

### Reading the panel

- `rx` is cumulative received audio bytes. A plus sign means growth since the last sample. Compare two readings
  while the peer speaks. Check `e` (audio energy), `PAUSED`, mute state, volume and actual audibility separately.
- `path` shows the selected local and remote candidate types and protocol. A selected `relay` demonstrates TURN
  on that link. `turn` is the transport to a local relay. `rtt` is the selected pair's round trip in milliseconds.
  A question mark means unavailable or ambiguous. An `SFU` label describes the receiving link to the server.
- Record each direction separately. A connected status alone leaves media delivery unverified. Mark M6 unverified
  if no relay is observed.

### Evidence sheet

Copy one row per trial to the private QA log. Record failures and repeat attempts separately. Exclude cookies,
invite links, addresses, raw network traces, credentials, personal details and licensed art.

| Run and time | Build | Phone, OS, browser, PWA or app version | Network before and after | Path, RTT, rx before and after | Seconds to roster, reply, voice, video | Heard both ways, camera, mute, duplicate count | Result and interventions |
| ------------ | ----- | -------------------------------------- | ------------------------ | ------------------------------ | -------------------------------------- | ---------------------------------------------- | ------------------------ |
|              |       |                                        |                          |                                |                                        |                                                |                          |

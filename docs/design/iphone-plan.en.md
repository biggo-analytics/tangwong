# TangWong on iPhone

> [ไทย](iphone-plan.md) · English · Development proposal pending tests on physical iPhones

**Extend the existing SwiftUI project and validate meeting audio on an iPhone before setting a release date.** The first milestone is joining a meeting with Mac and web participants under the same account, switching to another app and coming back without rejoining, and preserving an explicit mute throughout.

## Options

| Approach                                     | Best use                                                                                                     | What to validate                                                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Add the website to the Home Screen in Safari | Immediate access while no iPhone app is published                                                            | The OS controls suspension during screen lock. Home Screen apps on iOS 16.4 and later support [Web Push](https://webkit.org/blog/13878/) when configured and authorized. |
| SwiftUI with WKWebView                       | Recommended for the beta. Reuse houses, maps, boards, chat and games. Add iOS meeting and device controls.   | Test how the app transfers audio and state between the web and native layers. A thin web wrapper carries review risk.                                                    |
| Rebuild the entire UI in Swift               | Consider if the prototype reveals layout, performance or accessibility problems the shared UI cannot resolve | Maintaining two sets of screens, games and protocol integrations increases delivery time for each feature.                                                               |

## What already exists

- The [Apple project](../../apps/apple/README.md) targets iOS 16.4 or later. It has SwiftUI, WKWebView, house-only capture permissions, a file exporter and a privacy cover when the iPhone app enters the background. A pasted link opens a house, an invitation, a message or a task.
- [AppleLogin.swift](../../apps/apple/TangWong/AppleLogin.swift) opens configured providers using ASWebAuthenticationSession, after the person confirms on a TangWong page, and redeems a one-time code with the [Worker](../../apps/worker/src/apple-auth.ts). This flow connects the Apple client to existing accounts. Adding Sign in with Apple is separate work. Guests should link their profile on the original device before moving.
- [House.tsx](../../apps/web/src/ui/House.tsx) and [rtc.ts](../../apps/web/src/lib/rtc.ts) restore connectivity, the microphone and audio players when the page returns. The iPhone app also asks an open house to check its audio after headphones connect or disconnect, and after a phone call when iOS allows playback to resume. Recovery on return leaves continuous audio during lock unverified. [push.ts](../../apps/web/src/lib/push.ts) disables Web Push in the Apple client, so plan on APNs for the TestFlight app.
- [CI](../../.github/workflows/apple.yml) archives and inspects an unsigned iPhone Release. It also opens an offline page and the public pages in an iPhone Simulator, with playback and capture off. It covers no sign-in, no call and no physical iPhone.
- The Mac app is published with a Developer ID signature and notarization, which need a membership in the Apple Developer Program. No workflow signs an iOS build yet.
- Retain the Worker, Durable Objects, memberships, permissions and existing data. Enable new capabilities by client version and preserve the existing web and Mac protocols.

## Proposed sequence

### 1. Validate on hardware

Use a Mac with full Xcode and the iOS SDK. Check layout in Simulator. For device testing, sign with the organization team or with a free [Personal Team](https://developer.apple.com/support/compare-memberships/) within its limits. Use an HTTPS staging server and test accounts. Check invitations, canceled sign-in, returning to existing houses, file transfers, rotation, Thai keyboard input and iPhone to Mac calls.

Use WKWebView as the baseline. Measure two-way audio during app switching and screen lock using WebRTC statistics and listening tests on dedicated devices. If the call only recovers after returning, label the beta as foreground-only until the next phase passes.

### 2. Move continuous meeting audio to iOS

- Use SwiftUI for the meeting list, active speakers, microphone and route controls, and leaving the meeting. Test native WebRTC with [AVAudioSession](https://developer.apple.com/documentation/avfaudio/avaudiosession/category-swift.struct/playandrecord) configured for playAndRecord and [voiceChat](https://developer.apple.com/documentation/avfaudio/avaudiosession/mode-swift.struct/voicechat). Use Background Audio only for calls the user joined. Release the session when the call ends.
- Give one layer exclusive ownership of the microphone and outgoing audio. Stop web tracks before starting iOS audio and reverse the sequence on return. Keep signaling and permission checks working when the page sleeps. Bind short-lived meeting access to the user, house and room with checks on the Worker. Keep credentials and cookies out of JavaScript.
- Preserve audience boundaries, explicit mute, device reminders and support for direct connections and the existing [SFU](../adr/0024-realtime-sfu.md) where configured. Stop sending on disconnection or loss of access. Always respect a user's mute after reconnecting.
- Start with receiving a Mac screen share. To send the phone screen, evaluate the system picker in [ScreenCaptureKit for iOS 27 and later](https://developer.apple.com/documentation/screencapturekit/capturing-screen-content-on-ios). Assess [ReplayKit](https://developer.apple.com/documentation/replaykit) separately for older devices. Hide outgoing sharing where unsupported.
- Add [Universal Links](https://developer.apple.com/documentation/xcode/supporting-associated-domains) for houses, messages and tasks. Use [APNs](https://developer.apple.com/documentation/usernotifications/registering-your-app-with-apns) for scheduled meetings and invitations. Omit conversations and invite tokens from lock screens. Unlink devices at sign-out. Reserve [PushKit with CallKit](https://developer.apple.com/documentation/pushkit/responding-to-voip-notifications-from-pushkit) for actual incoming calls.

### 3. Distribute the beta and assess App Store readiness

Sign the iOS build with the organization team, create the app in App Store Connect and distribute it through [TestFlight](https://developer.apple.com/testflight/). Start with internal testers. Invite friends using an external group after the first beta review. Developer ID and DMG packaging serve Mac distribution only.

Review the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) before submission.

- Sections 4.2 and 4.8. Provide useful iPhone meeting and device controls. Check login requirements and exceptions. If applicable, add Sign in with Apple or an equivalent option and test linking to existing accounts without duplicates.
- Sections 1.2 and 4.7. Check moderation, reporting, blocking and contact options. Assess whether web-delivered games qualify as mini games. If applicable, audit the index, deep links, age restrictions and permissions for each game.
- Section 3.1. Review digital house plans and purchase flows by storefront before enabling sales. Preserve existing house access and test entitlement recovery.
- Section 5.1. Test in-app account deletion and house ownership transfer. Match privacy disclosures to actual use. Obtain explicit permission before sending personal data to third-party AI services. Stop transcription on mute or withdrawal of consent.

## Proposed acceptance tests for team meetings

Use the [mobile test matrix](../mobile-qa.en.md) on at least two physical iPhone models, including an older supported device. Record the device, OS, build and result separately.

1. Hold a 30-minute iPhone, Mac and web meeting with five minutes of screen lock and app switching. Verify audio in both directions, no doubling and no cross-room leakage.
2. Switch from Wi-Fi to cellular, move between AirPods and speaker, take a phone call and return. Check connectivity and mute on both ends.
3. Listeners can decline microphone access. Leaving a room or being removed stops outgoing audio, video and transcription immediately.
4. Measure heat, battery, data usage and audio quality in two-person and larger meetings. Show the correct state after system suspension or app termination.

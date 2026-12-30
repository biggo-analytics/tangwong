# Notice

TangWong (ตั้งวง) is copyright BigGo Analytics and is released under the [MIT License](LICENSE). The licence covers the
source code in this repository, and the art, sounds and text that this code draws or synthesises itself. It also covers the
original house and speech bubble icons in `apps/apple/TangWong/Assets.xcassets`.

## Not covered by the MIT License

The deployed game uses the following assets. They are **not** in this repository, and this repository does **not**
license them to you.

| Asset                                                                                                                                                                                                                                                                                                                         | Where it lives                                                                                                                  | Terms                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| LimeZu pixel art from the packs "Modern Interiors", "Modern Office", "Modern Exteriors" and "Modern Farm": floors and walls, the lawn, house pieces, the meeting room, furniture and decor, doors, character parts, trees and crops, animals, vehicles, buildings, the things people hold, and the images of the design pages | The private repository `biggo-analytics/tangwong-art`, copied into the working tree by `pnpm art`                               | Bought from [LimeZu](https://limezu.itch.io). May be used and modified in the game. May not be sold or redistributed as files. Credit: LimeZu |
| Web app icons, the pictures of the welcome page, the spy-game cards, the game table sets and the furniture of the 3D office                                                                                                                                                                                                   | Composed from the LimeZu art above and pieces drawn in code, by the build (icons and welcome page) or in the browser (the rest) | As for the LimeZu art                                                                                                                         |
| Chess pieces (`apps/web/src/art/chess/`)                                                                                                                                                                                                                                                                                      | The private repository                                                                                                          | Used with the artist's permission. Not MIT                                                                                                    |
| Fonts Anuphan, Kanit and Pixelify Sans                                                                                                                                                                                                                                                                                        | Loaded from Google Fonts                                                                                                        | SIL Open Font License 1.1                                                                                                                     |

Every asset, with its source and terms, is listed in [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md) (Thai). How the
art is fetched and protected is explained in [`docs/art.en.md`](docs/art.en.md).

A copy of this repository cannot build the web client without these images. For development and tests,
`pnpm art --placeholders` draws grey stand-ins of the same sizes. To run your own copy, you need your own images at the same
paths, or your own licence for the LimeZu packs (see [`docs/art.en.md`](docs/art.en.md)).

## Third-party software

The JavaScript dependencies keep their own licences, as listed in each package under `node_modules`
(`pnpm licenses list`). The code shipped to browsers and to the Worker uses Preact, @preact/signals, Hono and Valibot,
all under the MIT License. The optional noise suppression and the optional transcription on the device add a few more, listed
below. The WebAssembly kernels are written in Rust in this repository and use no other crate.

The native apps bring these libraries, each under the licence of its publisher:

| App     | Libraries                                                                                   | Named in                                                         |
| ------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Mac     | Sparkle, for the updates. Its licence is in the app as `Sparkle-LICENSE.txt`                | [`scripts/macos/bundle.py`](scripts/macos/bundle.py)             |
| Android | AndroidX (Jetpack Compose, WebKit, Browser), Kotlin coroutines and Firebase Cloud Messaging | [`apps/android/app/build.gradle`](apps/android/app/build.gradle) |
| Windows | Microsoft WebView2                                                                          | [`apps/windows/TangWong.csproj`](apps/windows/TangWong.csproj)   |

## Optional microphone noise suppression

The Strong setting loads [web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor) (MIT),
[rnnoise-wasm](https://github.com/shiguredo/rnnoise-wasm) (Apache 2.0), and
[RNNoise](https://github.com/shiguredo/rnnoise/tree/2022.1.0) (BSD 3-Clause). The client ships the
[notices](apps/web/public/licenses/rnnoise/NOTICE.txt) and licences with the same-origin assets.

## Optional transcription on the device

[Paxa PoopeyASR by Paxa Labs](https://paxalabs.com/models/paxa-poopeyasr), © 2026 Paxa Labs.
The recognizer and resampler are distributed under [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0).
For dictation, live captions and local meeting transcription, the browser downloads the original, unmodified int8 weights
from Paxa Labs under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The container of the cloud speech
service uses the same unmodified weights: its build downloads them and checks their SHA-256
([`apps/speech/Dockerfile`](apps/speech/Dockerfile)).

## Optional GPU meeting transcription

Powered by [Pruksa](https://huggingface.co/geniustree/pruksa)
and [Pruksa-Stream](https://huggingface.co/geniustree/pruksa-stream) Thai ASR by Genius-Tree Co., Ltd.
The [speech service documentation](apps/asr/README.md#models) links the model notices, upstream credits
and licence terms. The service uses unmodified checkpoints on the server. The app does not distribute those weights.

The server-side NVIDIA NeMo dependency [text-unidecode 1.3](https://pypi.org/project/text-unidecode/1.3/)
by Mikhail Korobov offers a choice of licences. TangWong uses the unmodified package under the
[Artistic License](https://spdx.org/licenses/Artistic-1.0-Perl.html), as offered by the publisher.
It is installed on the speech server and is not bundled with the client.

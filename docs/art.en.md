# Pixel art: source, fetching and safeguards

> [ภาษาไทย](art.md) · English

This document explains where TangWong's pixel art comes from, why it is not in this repository, how the build gets it,
which safeguards keep it from being redistributed, and what someone without access to it can do.

## Summary

- Most of the game's art (floors, walls, furniture, characters, doors and the meeting room) comes from pixel-art packs
  by [LimeZu](https://limezu.itch.io) that the project bought. Their licence allows use and modification in the game,
  but forbids selling or redistributing the files.
- Web game assets live in the private repository `biggo-analytics/tangwong-art`. The original Apple client icons
  are tracked individually in the [image allowlist](../.github/allowed-images.txt).
- `pnpm art` ([`scripts/art.mjs`](../scripts/art.mjs)) copies the images into the working tree at the commit pinned in
  [`art.lock`](../art.lock).
- In CI, the action [`.github/actions/art`](../.github/actions/art/action.yml) does the same with the secret
  `ART_DEPLOY_KEY`.
- People without read access to `tangwong-art` can use `pnpm art --placeholders` to build the web client
  (see "Without access to the art" below).
- Every asset, with its source and licence, is listed in [`ASSET_LICENSES.md`](ASSET_LICENSES.md) (Thai). What the MIT
  License covers is summarised in [`NOTICE.md`](../NOTICE.md).

## What is drawn in code and what comes from images

The game is not drawn entirely in code. Some parts are drawn by code in this repository; the rest are image files
from `tangwong-art`.

**Drawn by code in this repository** (covered by the project's MIT License)

| Part                                                                    | File                                                                                                                                     |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Playing cards                                                           | [`apps/web/src/art/cards.js`](../apps/web/src/art/cards.js)                                                                              |
| Chips                                                                   | [`apps/web/src/art/chips.js`](../apps/web/src/art/chips.js)                                                                              |
| Interface icons, the lawn, and the parts of the map still drawn in code | [`apps/web/src/art/art.js`](../apps/web/src/art/art.js)                                                                                  |
| Boards and pieces of the XO and checkers tables                         | [`apps/web/src/games/board/pixel.ts`](../apps/web/src/games/board/pixel.ts)                                                              |
| Hand-drawn pieces and icons of the spy-game cards                       | [`apps/web/src/art/spy-drawn.ts`](../apps/web/src/art/spy-drawn.ts), [`apps/web/src/art/spy-icons.ts`](../apps/web/src/art/spy-icons.ts) |
| Sound effects (synthesised with Web Audio)                              | [`apps/web/src/art/art.js`](../apps/web/src/art/art.js), [`apps/web/src/lib/voicefx.ts`](../apps/web/src/lib/voicefx.ts)                 |

**Image files from `tangwong-art`** (not covered by the MIT License)

| Part                                        | Source                                                                                       | Location in the working tree                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Furniture and decor atlas                   | LimeZu "Modern Interiors" and "Modern Office"                                                | `apps/web/public/decor/`                                                       |
| Floor and wall atlas (room builder)         | LimeZu "Modern Interiors" (Room Builder)                                                     | `apps/web/public/rooms/`                                                       |
| Character parts                             | LimeZu "Modern Interiors" (Character Generator)                                              | `apps/web/public/chars/`                                                       |
| Automatic door                              | LimeZu "Modern Interiors"                                                                    | `apps/web/public/doors/`                                                       |
| House pieces                                | Pieces cut from LimeZu, and pieces drawn by the project's scripts                            | `apps/web/src/art/house/`                                                      |
| Meeting room                                | LimeZu "Modern Office"                                                                       | `apps/web/src/art/rooms/`                                                      |
| Trees                                       | LimeZu "Modern Farm" and "Modern Exteriors" (cut by `tools/pack_trees.py` in `tangwong-art`) | `apps/web/src/art/trees/`                                                      |
| Chess pieces                                | Used with the artist's permission                                                            | `apps/web/src/art/chess/`                                                      |
| Images of the design pages (`*-pilot.html`) | Several sources, including LimeZu sheets as bought                                           | `apps/web/pilot-assets/`, `apps/web/public/_pilot/`, `apps/web/src/art/pilot/` |

Some images are composed from the ones above, so they also contain LimeZu pixels:

- **App icons** (`/icons/*.png`): [`apps/web/scripts/icons.mjs`](../apps/web/scripts/icons.mjs) composes them from the
  decor and rooms atlases on every build.
- **Spy-game cards**: [`apps/web/src/art/spy-scenes.ts`](../apps/web/src/art/spy-scenes.ts) composes the scenes in the
  browser from the LimeZu atlases and the pieces drawn in code.

Catalog files that are not images, such as `apps/web/src/art/decor.json`, `rooms.json` and `chars.json`, are kept in
this repository as usual.

## The `tangwong-art` repository

`biggo-analytics/tangwong-art` is a private repository with two main parts:

- `app/` holds the images the build uses, at the same paths as in this repository. For example,
  `app/apps/web/public/decor/limezu-16.png` is copied to `apps/web/public/decor/limezu-16.png`.
- `limezu/` holds the original LimeZu packs as bought. This part is large, and the build does not need it.

Team members who need to build the web client must first be given read access to `tangwong-art`.

## `art.lock`: pinning the art

[`art.lock`](../art.lock) holds the full 40-character commit of `tangwong-art` that the current commit of this
repository builds with. Lines that start with `#` are comments.

As a result, one commit of `tangwong` always gets the same images, on a developer's machine and in CI. Changing the
art therefore goes through a pull request that changes `art.lock`, like any change to the code.

## `pnpm art`

| Command                   | Result                                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm art`                | Copies the image files under `app/` of `tangwong-art`, at the commit in `art.lock`, to the same paths here                       |
| `pnpm art --check`        | Checks that every file is present, without copying. Lists the missing files and exits with code 1 if any are missing             |
| `pnpm art --release`      | Verifies the local Git checkout at `art.lock`, a clean `app/`, installed image bytes and the manifest offline. Changes no files. |
| `pnpm art --update`       | Sets `art.lock` to the latest commit of `tangwong-art`'s `main` branch, then copies                                              |
| `pnpm art --manifest`     | Rewrites `art.manifest` from `tangwong-art` at the commit in `art.lock`, then copies                                             |
| `pnpm art --placeholders` | Needs no access: draws a placeholder image for each missing file ([Without access to the art](#without-access-to-the-art))       |

Run `pnpm art` once after cloning, and again whenever `art.lock` changes (for example after `git pull`).

### Where the images come from

- If `TANGWONG_ART_DIR` is set, the script uses the `tangwong-art` clone in that folder as it is. The folder must contain
  `app/`. If that clone is not at the commit in `art.lock`, the script prints a warning and copies anyway.
- Otherwise, the script fetches the commit in `art.lock` shallowly, with a sparse checkout of `app/` only, into
  `.art-cache/tangwong-art`. That folder is listed in `.gitignore`.
- `TANGWONG_ART_REPO` overrides the remote URL. The default is `https://github.com/biggo-analytics/tangwong-art.git`.

The script uses whatever access git already has. On a developer's machine, sign in with `gh auth login` (and run
`gh auth setup-git` if git does not use `gh`'s credentials yet). To use SSH instead:

```bash
TANGWONG_ART_REPO=git@github.com:biggo-analytics/tangwong-art.git pnpm art
```

### What the script does and does not do

- It copies only image files (`.png`, `.webp`, `.jpg`, `.jpeg`, `.gif`, `.ico`) whose target is inside this repository.
  Any other file in `tangwong-art`, such as a script or a `package.json`, is skipped. Write access to `tangwong-art`
  therefore cannot change the code that CI builds and deploys.
- It never overwrites a file that git tracks in this repository with different content.
- It does not delete old images that are no longer in `tangwong-art`.
- Without read access to `tangwong-art`, it stops with `art: fetch failed. You need read access to
  biggo-analytics/tangwong-art` and exit code 1. `--check` needs the same access, because it reads the list of files
  from `tangwong-art`. `--placeholders` is the only mode that needs no access.
- `--check` also fails when [`art.manifest`](../art.manifest) does not list exactly the images of `tangwong-art`, with
  their sizes.

## The art in CI

Every job that builds, namely `check`, `e2e shard` and `deploy` in [`ci.yml`](../.github/workflows/ci.yml) and
`preview` in [`preview.yml`](../.github/workflows/preview.yml), runs the action
[`.github/actions/art`](../.github/actions/art/action.yml) after checkout. The action:

1. If the secret `ART_DEPLOY_KEY` is not available, stops at once with the error `No ART_DEPLOY_KEY`. Only in the
   `check` and `e2e` jobs of a pull request from a fork does it draw placeholders instead (`pnpm art --placeholders`)
   and stop there.
2. Reads the commit from `art.lock`.
3. Checks out `biggo-analytics/tangwong-art` at that commit, `app/` only, into `.art-cache/tangwong-art`, without
   keeping the credentials.
4. Runs `node scripts/art.mjs` and `node scripts/art.mjs --check` with `TANGWONG_ART_DIR` pointing at that folder.

`ART_DEPLOY_KEY` is the private half of a read-only deploy key of `tangwong-art`. It must be set twice under the same
name: as an Actions secret and as a Dependabot secret, because Dependabot pull requests can read only Dependabot
secrets.

Pull requests from forks receive no secrets, so their `check` and `e2e` jobs build and test with placeholder images
instead ([Without access to the art](#without-access-to-the-art)). Maintainers check how such a change looks with the
real art on their own machines.

## Safeguards against redistribution

The images must not leave the private repository through a commit, a CI artifact or a file the website serves
directly. Four safeguards, plus one check after each deploy, enforce this.

| #   | Safeguard                                                                                                                                                                                                                                                                   | Prevents                                                      | Files                                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | `.gitignore` ignores every image type (`png`, `webp`, `jpg`, `jpeg`, `gif`, `ico`, `avif`, `bmp`) in every folder and letter case                                                                                                                                           | Committing an image by accident                               | [`.gitignore`](../.gitignore)                                                                          |
| 2   | The step "No images are committed" in the `check` job fails on any image file that git tracks (also `tif` and `tiff`), except the paths in the allowlist                                                                                                                    | Adding an image with `git add -f`                             | [`ci.yml`](../.github/workflows/ci.yml), [`.github/allowed-images.txt`](../.github/allowed-images.txt) |
| 3   | [`scripts/strip-traces.mjs`](../scripts/strip-traces.mjs) removes images from Playwright traces before CI uploads them as artifacts. If that fails, or an image is left, CI deletes `test-results` and uploads nothing                                                      | Handing out images through artifacts that anyone can download | [`scripts/strip-traces.mjs`](../scripts/strip-traces.mjs), [`ci.yml`](../.github/workflows/ci.yml)     |
| 4   | `vite build` removes the `_pilot/` folder from its output, and [`apps/web/public/.assetsignore`](../apps/web/public/.assetsignore) tells Wrangler not to upload `_pilot` as a second guard. [`apps/web/scripts/pwa.test.mjs`](../apps/web/scripts/pwa.test.mjs) checks both | Serving LimeZu sheets as bought on the website                | [`apps/web/vite.config.ts`](../apps/web/vite.config.ts)                                                |
| 5   | [`scripts/smoke.mjs`](../scripts/smoke.mjs) checks after every deploy and preview that `/_pilot/premade-01.png` is not served as an image                                                                                                                                   | Checks the live site again                                    | [`scripts/smoke.mjs`](../scripts/smoke.mjs)                                                            |

More about safeguard 3: a Playwright trace keeps every file the page loaded, including LimeZu art. The script deletes
every image inside each trace `.zip`, except the screencast frames (`screencast/...`), which are pictures of the page as
the test saw it. Everything else stays: actions, console, the network list and sources.

**Rule for new workflows:** any workflow that uploads files from a build or a test run must remove the images in the
same way before uploading.

**Rule for images made for this repository** (for example a screenshot in the documentation): add it on purpose with
`git add -f`, and list its path in `.github/allowed-images.txt` in the same pull request. Never list LimeZu art or
anything from `tangwong-art` there.

## Changing or adding images

1. Put the new image at `app/<the same path as in this repository>` in `tangwong-art`, then commit and push to its
   `main` branch.
2. In this repository, run `pnpm art --update`. It sets `art.lock` to the latest commit of `main` in `tangwong-art`,
   copies the images and rewrites `art.manifest`.
3. Commit `art.lock` and `art.manifest`, together with any related non-image files (for example `apps/web/src/art/decor.json`,
   `rooms.json` or `chars.json`), in the same pull request.
4. If the image comes from a new source, record its source and licence in [`ASSET_LICENSES.md`](ASSET_LICENSES.md).

### Rebuilding atlases from the original packs

The scripts in [`apps/web/scripts/`](../apps/web/scripts/) read the original LimeZu packs from the folder named by
`LIMEZU_DIR` (and `OFFICE_DIR` for "Modern Office"), and write images to paths that `.gitignore` ignores. The defaults
of these variables are folders on a maintainer's machine, so always set them yourself.

| Script           | Output                                                      |
| ---------------- | ----------------------------------------------------------- |
| `decor.mjs`      | `public/decor/limezu-16.png` and `src/art/decor.json`       |
| `rooms.mjs`      | `public/rooms/limezu-rooms-16.png` and `src/art/rooms.json` |
| `chars.mjs`      | `public/chars/` and `src/art/chars.json`                    |
| `house.mjs`      | House pieces in `src/art/house/`                            |
| `thai-props.mjs` | Proposed Thai props in `src/art/house/proposal/`            |

Example (run in `apps/web`):

```bash
LIMEZU_DIR=/path/to/moderninteriors-win node scripts/decor.mjs
```

Put the new images into `tangwong-art` as described above. Never commit them to this repository.

## Without access to the art

People without read access to `tangwong-art`, such as outside contributors and people who want to host their own copy,
can draw placeholder images instead:

```bash
pnpm art --placeholders
```

[`art.manifest`](../art.manifest) lists every image that `tangwong-art` provides at the commit in `art.lock`, with its
width and height (paths and sizes only, no images). `pnpm art --placeholders` writes a see-through grey checkerboard of
the right size to each path that is still missing, so the web client builds, its tests run and the game starts. Things
look wrong: every sprite, room and piece of furniture is a grey square. Placeholders never overwrite a file that is
already there, and `pnpm art` replaces them with the real art once you have access. They are generated, so nothing is
committed and nothing is redistributed.

| Task                                                        | Without the art | With placeholders | Notes                                                                     |
| ----------------------------------------------------------- | --------------- | ----------------- | ------------------------------------------------------------------------- |
| Read the code, open issues, send pull requests              | Yes             | Yes               |                                                                           |
| `pnpm install`, `pnpm lint`                                 | Yes             | Yes               |                                                                           |
| `pnpm typecheck`                                            | Yes             | Yes               | Image imports are typed by `vite/client`; the files are not needed        |
| Tests of the packages in `packages/`, Worker tests          | Yes             | Yes               | The Worker uses a test shell in `apps/worker/test/assets`                 |
| Run the Worker alone (`pnpm --filter @tangwong/worker dev`) | Yes             | Yes               | The API answers on port 8787, without web pages                           |
| Web tests (`pnpm --filter @tangwong/web test`)              | No              | Yes               | Unit tests import modules that import image files, then `vite build` runs |
| `pnpm dev`, `pnpm start` and `pnpm e2e`                     | No              | Yes               | They build the web client or draw icons from the atlases at start-up      |
| See how a change looks                                      | No              | No                | Only the real art shows that                                              |
| `pnpm run deploy`                                           | No              | No                | The release check rejects placeholder files                               |

**CI of a pull request from a fork.** A fork gets no secrets, so it cannot fetch the art. The `check` and `e2e` jobs
then draw placeholders instead (the input `placeholders` of [`.github/actions/art`](../.github/actions/art/action.yml),
set only for pull requests from forks) and say so in a warning. Every other run, the merge queue, `main` and the deploy
included, still fails without the key, so placeholders never reach production. There is no preview for a fork, so a
maintainer checks how the change looks with the real art before merging.

**Keeping the manifest current.** `pnpm art --update` rewrites `art.manifest` together with `art.lock`, and
`pnpm art --manifest` rewrites it at the current pin. `pnpm art --check`, which CI runs after it copies the art, fails
when the manifest no longer matches `tangwong-art`.

**Hosting your own copy:** to deploy your own TangWong, you need your own images at the paths and sizes in
`art.manifest`, or your own licence for the LimeZu packs so that you can build the atlases with the scripts above. The
images that are not LimeZu's, the chess pieces, need replacements of your own, and some files have no
generator script in this repository. The deployment steps are in [`DEPLOY.en.md`](DEPLOY.en.md).

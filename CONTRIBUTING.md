# Contributing to Eagle ZIP Comic Reader

Thanks for your interest in improving Eagle ZIP Comic Reader. Contributions of code, tests, documentation, and original demo assets are welcome. Issues and pull requests may be written in English or Chinese.

Please read this guide and [SECURITY.md](SECURITY.md) before you start. For security vulnerabilities, **do not open a public issue**; follow SECURITY.md instead.

## Ways to contribute

- Report a reproducible bug or request a feature using the issue templates.
- Improve the ZIP reader, wheel paging, progress handling, or the interface.
- Add or improve automated tests.
- Improve the English or Chinese documentation.
- Contribute original demo art or other assets that can be distributed under the project's MIT License.

Small, focused contributions are easiest to review. For a larger change, open a feature request or a draft pull request first to discuss the approach.

## Development setup

### Requirements

- **Node.js 20 or newer** for the test runner (verified locally with Node.js 24.11.1; CI covers Node.js 20, 22, and 24). The project has no runtime npm dependencies and no build step.
- **Eagle 4.0 or newer** for manual testing. The verified baseline is **Eagle 4.0.0 Build 23 on Windows**; other Eagle versions and macOS have not been verified.
- Git (or a GitHub download) to get the source.

### Get the source and run the tests

```powershell
git clone https://github.com/oulaobiao/eagle-zip-reader.git
cd eagle-zip-reader
npm test
```

`npm test` maps to:

```powershell
node --test tests/zip-archive.test.js tests/wheel-turn-gate.test.js tests/zoom-control.test.js tests/image-size.test.js tests/continuous-scroll.test.js
```

No `npm install` is needed: tests use only Node.js built-ins, and the plugin has no third-party runtime packages.

To check the six front-end scripts for syntax errors as well:

```powershell
npm run lint:syntax
```

### Load your development copy in Eagle

The UI calls Eagle's plugin APIs (`eagle.item.getSelected()` and others), so a normal browser is not enough for end-to-end testing.

1. Copy your working tree into Eagle's Plugins directory as a folder named `eagle-zip-reader` — for example, `%APPDATA%\Eagle\Plugins\eagle-zip-reader\` on Windows. See [Where Are Eagle Plugins Installed on My Computer?](https://en.eagle.cool/support/article/where-are-eagle-plugins-installed-on-my-computer) for the directories documented by Eagle (`~/Library/Application Support/Eagle/Plugins` on macOS).
2. Fully quit and restart Eagle the first time, and whenever you change `manifest.json`.
3. After changing HTML, CSS, or JavaScript, close the reader window and open the plugin again from Eagle's plugin panel.
4. In Eagle, select a `.zip` item, press `P`, and choose **ZIP 漫画阅读器**.

Use a scratch Eagle library and test archives that you created or are allowed to use for manual testing. Never attach private library content to issues or pull requests.

## What to test

Run the full automated suite and syntax check before opening a pull request:

```powershell
npm test
npm run lint:syntax
```

Continuous integration (`.github/workflows/ci.yml`) runs both commands on Node.js 20, 22, and 24. It also builds the release ZIP on Node.js 24.

The suite covers five areas:

- **ZIP core** (`tests/zip-archive.test.js`): natural ordering, nested paths and metadata filtering, store/deflate, data descriptors, UTF-8 and GBK names, ZIP64, invalid archives, encrypted entries, and CRC failures.
- **Wheel-turn gate** (`tests/wheel-turn-gate.test.js`): pixel/line/page delta normalization, one notch per page, trackpad gesture limits and momentum suppression, cooldowns, direction changes, native-scroll bypass, and reset behavior.
- **Zoom calculations** (`tests/zoom-control.test.js`): the 50%–400% range and limits, wheel direction, 10% relative steps, high-resolution accumulation, delta modes and per-event cap, button steps, invalid input, and percentage formatting.
- **Image dimensions** (`tests/image-size.test.js`): PNG, baseline / progressive JPEG, and WebP VP8X / VP8 / VP8L header parsing; rejection of truncated, malformed, wrong-format, and oversized headers; real demo pages as a cross-check.
- **Continuous scrolling** (`tests/continuous-scroll.test.js`): page-boundary ownership, active-page tolerance, visible range, preload order and retention for rest / fast / upward scrolling, clamping at the ends, and invalid input.

For changes that affect the UI or Eagle integration, also do a manual pass in Eagle and list what you tested, your Eagle version, and your OS in the pull request. Useful cases include:

- opening a selected ZIP; previous/next page; first/last page (no wrap-around); page jump with valid and invalid input;
- fit page and continuous (the former fit-width button), window resizing, and fullscreen on/off;
- fit-page wheel paging: one notch = one page; turning at the top/bottom boundary; pages that fit entirely; Ctrl/Meta/Shift/Alt combinations; scrolling over the toolbar or footer; trackpad gestures turning at most one page;
- continuous scrolling: zero-gap page stacking and stable pre-reserved heights; native wheel / trackpad / scrollbar scrolling without page snapping; active page, footer number, path, and progress following the viewport top; fast scrolling preloads ahead, far jumps evict old pages, and no global loading overlay appears; previous/next buttons, keyboard page jumps, Home/End, page-number jump, Start over, and refresh all land correctly; in-slot error and retry; preparation progress and switching back to Fit page while preparing;
- zoom: Ctrl + wheel in and out, pointer anchoring, limits 50% / 400%, toolbar − / percentage / + and reset, zoom persistence across page turns and reset on mode change / refresh; Fit page wheel scrolling before boundary turns while zoomed; Continuous zoom anchoring, centring at 50%, horizontal panning above 100%, and keeping page, zoom, and reading position across resize / fullscreen; toolbar stays at its own size (native page zoom blocked);
- closing and reopening to resume progress, and "start over";
- error states: nothing selected, several items selected, a non-ZIP item, a damaged or encrypted ZIP, and a ZIP with no supported images.

If you cannot test on Windows or with Eagle, say so in the pull request; do not claim a platform is verified when it is not.

Detailed test records for the current release — environment, steps, and items that were not separately verified — live in [`docs/testing.md`](docs/testing.md) (Chinese). Update it when you add or change manual verification.

## Code style and design constraints

- **Plain, dependency-free JavaScript.** The plugin runs from `index.html` with classic scripts and Node.js built-ins (`fs`, `path`, `zlib`); there is no bundler, transpiler, or npm runtime dependency. Please do not introduce a build step or new runtime package without discussing it first.
- **Match the existing style.** Four-space indentation, semicolons, single quotes, `'use strict'`, `const`/`let`, and small focused functions. Comments may be Chinese or English; match the file you are editing. User-facing strings are currently Simplified Chinese; keep new copy consistent and clear.
- **Keep logic testable.** ZIP parsing lives in `js/zip-archive.js`; the Fit page wheel decision state machine lives in `js/wheel-turn-gate.js`; zoom multipliers and limits live in `js/zoom-control.js`; continuous-scroll geometry and preload planning live in `js/continuous-scroll.js`; image-header dimension parsing lives in `js/image-size.js`. These are dependency-free modules exported for Node's test runner and attached to `window` for the browser. Put new parsing or state logic in similarly pure modules under `js/` with tests under `tests/`; keep DOM and Eagle glue in `js/app.js`.
- **Add tests with behavior changes.** New ZIP edge cases, wheel heuristics, or error handling should have deterministic, offline tests. Follow the existing tests by creating synthetic fixtures with Node built-ins in a temporary directory and cleaning them up.
- **Keep documentation in sync.** User-visible behavior, installation steps, shortcuts, limits, or data handling changes should update both `README.md` and `README.en.md` in the same pull request. If your change affects the issue templates, update both language hints. Notable user-visible changes belong in `CHANGELOG.md` when a release is prepared.

### Security and privacy invariants

These are product requirements, not just preferences. A pull request that changes them needs explicit maintainer agreement and corresponding tests.

- **Local and offline:** the plugin must not make network requests, send telemetry, load remote resources, or add analytics or update checks.
- **Read-only:** never modify, rename, delete, or repack the source ZIP, and never modify Eagle items (names, tags, notes, thumbnails, or files).
- **No extraction to disk:** do not write images or other archive contents to disk or temporary directories, and never use archive-provided names as filesystem paths.
- **Untrusted archive content:** treat every ZIP as untrusted input. Only recognized image entries may be decoded; never inject archive names or content as HTML or scripts. Keep the Content-Security-Policy in `index.html` restrictive.
- **Bounded reads:** keep the existing safety limits — at most 50,000 entries, a 64 MiB central directory, and 128 MiB per page both compressed and uncompressed — and validate offsets, sizes, methods, and CRC before use. Only store (0) and deflate (8) are supported; encrypted and multi-disk archives are rejected.
- **Local state only:** the only file the plugin writes is its progress file under Eagle's user-data directory (`eagle-zip-reader/progress.json`). It records local item identifiers plus page and progress metadata — never archive content or page images. Do not add other persistence without agreement.
- **Page context:** do not weaken the CSP in `index.html` or add remote content to the page. Do not log private paths or archive content.

## Commit and pull request guidelines

- Branch from the default branch and keep each pull request focused on one change.
- Use clear, imperative commit messages, for example `Fix continuous-scroll resize anchor` or `docs: expand English README`. Link the relevant issue in the pull request description (`Closes #123`).
- Fill in the [pull request template](.github/pull_request_template.md).
- Run `npm test` and `npm run lint:syntax`; include tests for logic changes and note the automated and manual verification you performed (Eagle version, OS, and archive details without private data).
- Update `README.md`, `README.en.md`, and other docs when behavior or setup changes; record new manual checks in `docs/testing.md`.
- Version numbers and releases are handled by the maintainers; do not bump versions or create tags in a feature pull request unless asked.
- Draft pull requests are welcome for early feedback on larger changes. A maintainer may ask for changes; please keep the discussion constructive and focused on the code.

## Packaging a release

Release archives are built by maintainers from a clean, committed tree. The version lives in `manifest.json` and `package.json`; update both and `CHANGELOG.md` for the release, commit everything, then run:

```powershell
npm run package
```

`scripts/package-release.mjs` uses `git archive` to write `dist/eagle-zip-reader-v<version>.zip` with an `eagle-zip-reader/` top-level folder, and prints the file size and SHA-256. The command refuses to run if the working tree has uncommitted changes. Use this script rather than zipping a working directory; `dist/` is ignored by Git.

## Content and asset guidelines

- **No personal or private data.** Do not commit or attach real user paths, Eagle libraries, reading-progress files, screenshots with private content, logs containing usernames or filenames, or third-party comics you do not have the right to distribute.
- **Original assets only.** Demo material must be original or compatibly licensed, with attribution and source scripts included. The bundled demo comic in `samples/` is original project artwork; its generator and notes live alongside it. Do not add third-party comics, copyrighted characters, logos, or scraped images.
- **General-audience content.** Keep demo art and examples appropriate for a general audience.
- **Generated files.** Keep `progress.json`, caches, `node_modules`, OS metadata, and other local artifacts out of commits. Prefer generating test fixtures in tests rather than committing large binaries; the demo ZIP produced by `samples/make_demo.py` is the intended committed exception.
- **Licensing.** By contributing, you agree that your contributions are licensed under the project's [MIT License](LICENSE). Only submit work you have the right to license this way.

## Reporting bugs and security issues

- Use the issue templates for bug reports and feature requests, and search existing issues first.
- Do not include private comics, personal paths, or other sensitive data. Redact screenshots and logs.
- For security vulnerabilities, follow [SECURITY.md](SECURITY.md) — never open a public issue with exploit details.

If anything in this guide is unclear, open an issue and ask; improvements to this guide are welcome.

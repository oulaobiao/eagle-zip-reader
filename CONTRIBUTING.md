# Contributing to Eagle ZIP Comic Reader

Thanks for your interest in improving Eagle ZIP Comic Reader. Contributions of code, tests, documentation, and original demo assets are welcome. Issues and pull requests may be written in English or Chinese.

Please read this guide and [SECURITY.md](SECURITY.md) before you start. For security vulnerabilities, **do not open a public issue**; follow SECURITY.md instead.

## Ways to contribute

- Report a reproducible bug or request a feature using the issue templates.
- Improve the ZIP reader, reading modes and double-page layout, wheel paging, zoom, progress handling, or the interface.
- Add or improve automated tests.
- Improve the English or Chinese documentation.
- Contribute original demo art or other assets that can be distributed under the project's MIT License.

Small, focused contributions are easiest to review. For a larger change, open a feature request or a draft pull request first to discuss the approach.

## Development setup

### Requirements

- **Node.js 20 or newer** for the test runner (verified locally with Node.js 24.11.1; CI covers Node.js 20, 22, and 24). The project has no runtime npm dependencies and no build step.
- **Eagle 4.0 or newer** for manual testing. The verified baseline is **Eagle 4.0.0 Build 23 on Windows** (the v0.5.0 and v0.6.0 Eagle checks are recorded in [`docs/testing.md`](docs/testing.md)); other Eagle versions and macOS have not been verified. Current `main` includes the experimental right-side inspector entry, which relies on undocumented internal Eagle IPC not recognized by the official Plugin API docs; see [`docs/inspector-sidebar.md`](docs/inspector-sidebar.md). The ZIP thumbnail feature uses Eagle's documented `preview.zip.thumbnail` format-extension hook instead. Released v0.7.0 adds large-image compressed previews and original-image buttons; before release these were tested only in the temporary Chrome harness, **not in Eagle**. The fifth-round runtime files were copied to the local Eagle plugin directory and SHA-256 checked, but the reader window was not opened or tested in Eagle.
- Git (or a GitHub download) to get the source.

### Get the source and run the tests

```powershell
git clone https://github.com/oulaobiao/eagle-zip-reader.git
cd eagle-zip-reader
npm test
```

`npm test` maps to:

```powershell
node --test tests/zip-archive.test.js tests/wheel-turn-gate.test.js tests/zoom-control.test.js tests/image-size.test.js tests/continuous-scroll.test.js tests/spread-layout.test.js tests/page-quality.test.js tests/inspector-entry.test.js tests/zip-thumbnail.test.js
```

No `npm install` is needed: tests use only Node.js built-ins, and the plugin has no third-party runtime packages.

To check the ten runtime scripts for syntax errors as well:

```powershell
npm run lint:syntax
```

### Load your development copy in Eagle

The UI calls Eagle's plugin APIs (`eagle.item.getSelected()` and others), so a normal browser is not enough for end-to-end testing.

1. Copy your working tree into Eagle's Plugins directory as a folder named `eagle-zip-reader` — for example, `%APPDATA%\Eagle\Plugins\eagle-zip-reader\` on Windows. See [Where Are Eagle Plugins Installed on My Computer?](https://en.eagle.cool/support/article/where-are-eagle-plugins-installed-on-my-computer) for the directories documented by Eagle (`~/Library/Application Support/Eagle/Plugins` on macOS).
2. Fully quit and restart Eagle the first time, and whenever you change `manifest.json`.
3. After changing HTML, CSS, or JavaScript, close the reader window and open the plugin again from Eagle's plugin panel.
4. In Eagle, select a `.zip` item, press `P`, and choose **ZIP 漫画阅读器**.
5. To exercise the right-side inspector entry, select exactly one ZIP and use **打开阅读器** in the inspector. Also verify the `P` fallback: the inspector entry depends on an undocumented Eagle internal IPC channel that is not a public API and may fail or silently do nothing after an Eagle update (see [`docs/inspector-sidebar.md`](docs/inspector-sidebar.md)).

Use a scratch Eagle library and test archives that you created or are allowed to use for manual testing. Never attach private library content to issues or pull requests.

## What to test

Run the full automated suite and syntax check before opening a pull request:

```powershell
npm test
npm run lint:syntax
```

Continuous integration (`.github/workflows/ci.yml`) runs both commands on Node.js 20, 22, and 24. It also builds the release ZIP on Node.js 24.

The suite covers nine areas — **72 tests** in total:

- **ZIP core** (`tests/zip-archive.test.js`, 5 tests): natural ordering, nested paths and metadata filtering, store/deflate, data descriptors, UTF-8 and GBK names, ZIP64, invalid archives, encrypted entries, and CRC failures.
- **Wheel-turn gate** (`tests/wheel-turn-gate.test.js`, 12 tests): pixel/line/page delta normalization, one notch per page or group, trackpad gesture limits and momentum suppression, cooldowns, direction changes, native-scroll bypass, and reset behavior.
- **Zoom calculations** (`tests/zoom-control.test.js`, 9 tests): the 10%–400% range and limits, wheel direction, 10% relative steps, high-resolution accumulation, delta modes and per-event cap, button steps (including agreement between the displayed percentage and the disabled state), invalid input, and percentage formatting.
- **Image dimensions** (`tests/image-size.test.js`, 5 tests): PNG, baseline / progressive JPEG, and WebP VP8X / VP8 / VP8L header parsing; rejection of truncated, malformed, wrong-format, and oversized headers; real demo pages as a cross-check.
- **Continuous scrolling** (`tests/continuous-scroll.test.js`, 11 tests): page-boundary ownership, active-page tolerance, visible range (including a 5,000-page binary-search case), whole-book warming order and “retain every page” plans for rest / fast / upward scrolling, clamping at the ends, invalid input, and geometry scaling / single-page height correction.
- **Spread pairing and layout** (`tests/spread-layout.test.js`, 13 tests): 1–40 pages with First page single on / off, every page belonging to exactly one group, normalising a jump to the second page of a group, reversible fixed-anchor round trips, odd / even totals and single- / double-page boundaries, strict boolean options, fit calculations for two-page and single-page groups, different aspect ratios, the 6px gutter, zoom, and invalid geometry inputs.
- **Page-quality policy** (`tests/page-quality.test.js`, 6 tests): RGBA decode memory at 4 bytes per pixel; the single-page 32 MiB threshold (including 1280×1810 and the 2048×4095 / 2048×4096 boundary); preview dimensions capped at a 1600 px longest edge, proportional scaling, no upscaling, extreme aspect ratios, and invalid input; variant selection (large-image preview, small-image original, all / current original, preview-unavailable fallback); and the WebP quality 0.82 / 1600 px constants. These cover the pure policy only, not canvas generation, DOM, or button interaction.
- **Inspector entry** (`tests/inspector-entry.test.js`, 5 tests): missing Electron IPC bridge, missing parent / plugin ID and a throwing sender in the internal open request; the manifest keeping the window entry together with the ZIP inspector wiring; CSP, script and stylesheet wiring; and the release packaging list including `inspector.html`.
- **ZIP thumbnail entry** (`tests/zip-thumbnail.test.js`, 6 tests): manifest and package wiring; selecting the first page in reader natural order and writing its exact bytes (preferring image-element dimensions when available); the committed demo ZIP; archives with no supported image; an unrecognised header, bad CRC, encrypted entry and over-limit entry that leave an existing `dest` untouched; and missing arguments. They call the real `js/zip-thumbnail.js` Node entry, not Eagle's thumbnail runner.

For changes that affect the UI or Eagle integration, also do a manual pass in Eagle and list what you tested, your Eagle version, and your OS in the pull request. Useful cases include:

- opening a selected ZIP; previous/next page; first/last page (no wrap-around); page jump with valid and invalid input;
- Fit page, Double page, and Continuous; switching modes keeps the current page or group start and resets zoom to 100%; window resizing and fullscreen on/off;
- Fit page wheel paging: one notch = one page; turning at the top/bottom boundary; pages that fit entirely; Shift / Alt and horizontal gestures do not turn pages; Ctrl / Meta + wheel zooms rather than turning; scrolling over the toolbar or footer; trackpad gestures turning at most one page; page-turning input blocked while loading; with a page already visible, immediately turning the next page before its warm finishes keeps the old picture on screen, then swaps to the target; **Fit page and Double page never show the page-loading popup while turning pages, including the first open / first entry into Double page / an old spread with errors;** a transient decode failure is retried instead of leaving a permanent error;
- Double page pairing and First page single: off `[1,2] [3,4] …`, on `[1] [2,3] [4,5] …`; lone last / first pages fitted as single pages; a one-page book (toggle disabled); the footer group field and `–end page` range, the page path, and group-start progress; entering any page in a group (including the second page) normalises to the group start; Previous group / Next group, arrow keys, PageUp / PageDown / Space, Home / End, page jump, and Start over;
- First page single anchors: `[6] ↔ [5,6]` and `[2] ↔ [1,2]` round trips; toggling after jumping to the second page of a group keeps that page as the anchor; each toggle resets zoom to 100%, returns to the group start, saves group-start progress, and shows the pairing toast;
- Double-page layout and zoom: 100% fits both pages plus the 6px gutter with no scrollbar; different page heights are vertically centred; single-page groups are centred at single-page size; Ctrl + wheel pointer anchoring on the left page, right page, and gutter; whole-group zoom including the gutter; centring at the minimum (now 10%); 400% reachable in every direction; fixed-pointer anchoring from 100→110→121% and 25×1px high-resolution Ctrl + wheel steps stay anchored (see R1 in `docs/testing.md` for the 121% trailing-padding scrollbar and the 110% pause boundary); zoom kept across group changes and Start over; reset on mode change, First page single, clicking the active mode, refresh, or reopen;
- Double-page wheel: one notch = one group at 100%; a trackpad gesture turns at most one group; a zoomed group scrolls first and turns at the boundary (down lands at the top of the next group, up lands at the bottom of the previous group); Shift / Alt / horizontal gestures do not turn; page-turning input is blocked while loading; first/last group stops;
- Double-page loading, warming, and errors: both pages load concurrently and appear together; slow or stale responses do not overwrite a newer group; **with a complete old spread visible, even a not-yet-warmed next spread keeps the old spread on screen and swaps to the target `pageWarm` nodes together; Double page never shows the loading popup while turning pages, including the first entry and an old spread with errors;** a single-page failure reserves the successful page's size; clicking **Retry this page** re-reads only the failed page while the successful page stays visible (no full-screen loading; zoom and scroll position preserved, with re-layout centred); a whole-group failure shows the full-screen error with Retry both pages and can still leave via buttons / keyboard / wheel, and whole-group retry reloads both pages and returns to the group top; **v0.7.0:** pages are not released when leaving a `[g-1, g, g+1]` window, and scanning across the book never re-reads a successfully warmed page;
- mode session and progress: Fit page ↔ Double page ↔ Continuous keeps the current page / group start; same-window refresh and book switching keep Double page and First page single; reopening returns to Fit page, 100%, First page single off; close/reopen resumes progress, and Start over resets it;
- Continuous scrolling: zero-gap page stacking and stable pre-reserved heights; native wheel / trackpad / scrollbar scrolling without page snapping; active page, footer number, path, and progress following the viewport top; **v0.7.0:** the list is revealed only after whole-book header measurement, per-page decode, and hidden slot prefilling complete (every slot loaded / failed; no idle slot and no in-slot spinner at reveal); switching modes shares the same cache without ZIP re-reads, leaving the viewport does not evict pages, and no global loading overlay appears; previous/next buttons, keyboard page jumps, Home/End, page-number jump, Start over, and refresh all land correctly immediately after reveal; in-slot error and retry; preparation progress and switching back to Fit page while preparing;
- **large-image previews and original switches (v0.7.0 fifth round):** a mixed book (small pages such as 1100×1650 and large pages such as 3200×4800; 1280×1810 stays original) defaults to originals for small pages and 1067×1600 WebP previews for large pages; 3200×4800 / 8000×12000 / 15000×15000 produce 1067×1600 / 1067×1600 / 1600×1600; the current button toggles only large preview pages in the current view (Fit page current page; Double page only the compress-needing side of a mixed group, small pages untouched; Continuous current page), switches its label and `aria-pressed`, and clears after leaving the page / group, scrolling or jumping in Continuous, switching reading mode, toggling First page single, Start over, or changing books; all-original covers every page including later pages, shows the toggled label, survives reading-mode switches within the same book, and resets on book change / refresh / reopen; in Continuous both switches update slots in place with no list rebuild or preparation overlay and keep zoom / scroll; both buttons are unavailable while loading, preparing, or retrying one side; cached pages are not re-read; previews and originals keep zoom and anchor; 760×520 still fits both buttons and page navigation, with the shortcut hint hidden; two consecutive preview-generation failures fall back to the original without an error panel; a failed original still uses the existing error panel / retry;
- **review fixes / retry scope:** only `IMAGE_DECODE_FAILED` auto-retries; deterministic ZIP / read / CRC errors show an error immediately and are cached for the current generation (re-read only after retry / book change / refresh); a Continuous quality job is not cancelled by page turns (page turns only add priority) and converges all slots to the desired variant; original-image nodes are released when an error screen covers them (`isOriginalImageVisible`, not bare `isConnected`); both quality buttons are disabled during Double-page single-side retry; the 760×520 footer was checked with `–50000 / 50000` and the longest label (`当前图用压缩图`) without overlap or horizontal overflow; each button's `aria-label` includes action + reason;
- **preview / memory trade-off checks:** preview generation still decodes the original once (preferring `createImageBitmap` at the target size) and can await / produce long tasks during first open and Continuous preparation; after leaving a current original or restoring previews, original nodes should be released while raw and preview caches remain. Temporary probes check this structurally, not RSS; do not present it as guaranteed immediate memory release or zero-cost previews. **Original viewing is not guaranteed to be smooth:** switching to current-image originals or all originals decodes and paints full-resolution large pages, so page-turn waits, stutter, long tasks, and memory pressure can return (Continuous with all originals is the heaviest case). Keep the user-facing warning in both READMEs, CHANGELOG, and Release notes; switching back to compressed previews is the recovery. Preview-mode frame timings must not be presented as original-mode timings;
- zoom in all modes: Ctrl + wheel in and out, pointer anchoring, limits 10% / 400%, toolbar − / percentage / + and reset (the − button is disabled at exactly 10%); Fit page and Double page wheel scrolling before boundary turns while zoomed; Continuous zoom anchoring, centring below 100%, horizontal panning above 100%, and keeping page, zoom, and reading position across resize / fullscreen; toolbar stays at its own size (native page zoom blocked);
- error states: nothing selected, several items selected, a non-ZIP item, a damaged or encrypted ZIP, a ZIP with no supported images, and whole-group failure;
- responsive toolbar and footer at 760×520 and other window sizes, with no overlap or overflow.
- Mainline inspector entry (experimental internal IPC): with one ZIP selected, the right inspector entry is visible, opens the existing window plugin, reuses the same window when it is already open, and reports fallback guidance if the internal bridge is unavailable. Also check the `P` fallback if the window does not appear: removing or renaming Eagle's internal `open-plugin` listener can lead to a silent no-op.

If you cannot test on Windows or with Eagle, say so in the pull request; do not claim a platform is verified when it is not.

Detailed test records for the current version — environment, steps, and items that were not separately verified — live in [`docs/testing.md`](docs/testing.md) (Chinese). The released `v0.7.0` update's temporary Chrome 159 harness record is in section 12 of that file and is not part of the repository or CI. The first four rounds recorded 50 functional checks plus a synthetic 36-page / 400-page performance comparison; the fifth round (final v0.7.0 state) has **72 Node tests**, **10 linted runtime scripts**, the 50-check regression still at 50/50, new `probe-quality.cjs` **35/35**, `probe-quality-modes.cjs` **38/38**, and `probe-quality-edges.cjs` **9/9** checks on mixed / all-large / huge / giant synthetic books, plus preview-failure / decode-retry / memory probes, reviewer regression probes (stale Continuous quality coordination, retry counts now 1/1/2 and only `IMAGE_DECODE_FAILED` auto-retried, error-state original pruning, both buttons disabled during single-side retry, five-digit 760×520 layout), and 24×8000×12000 and 16×15000×15000 performance comparisons. The older browser-interaction baseline comes from an out-of-repo headless Chrome CDP harness: **17 scenarios / 5,384 assertions** (12 Double-page scenarios / 5,166 assertions, including `double-zoom-anchor` 380 checks; plus 5 v0.4.0 regression scenarios / 218 assertions); it was run for v0.5.0, is not part of the repository or CI, and was not re-run for v0.6.0 (its 50% lower-bound cases describe that version). In Eagle 4.0.0 Build 23 on Windows, the v0.6.0 check verified ZIP thumbnail generation through Eagle's `refreshThumbnail` route and toolbar zoom-out to 10% in all three reading modes; the v0.5.0 check verified the real plain wheel. The v0.7.0 changes — including the fifth-round large-image previews, original buttons, and their performance — have **not yet been manually tested in Eagle**; the fifth-round runtime files were copied to the local Eagle plugin directory and SHA-256 matched the repository, but the reader window was not opened in Eagle and no private Eagle library content was used. Chrome synthetic results are not Eagle measurements. Ctrl + wheel in Eagle, physical trackpads, keyboard input in Eagle, arbitrary window dragging, macOS, and other Eagle versions were not separately verified, and the preview probes did not cover EXIF-rotated large images, animated WebP, measured RSS / GPU memory, real screen-reader software, or pixel-level visual checks at 760×520. Update this record when you add or change manual verification.

## Code style and design constraints

- **Plain, dependency-free JavaScript.** The plugin runs from `index.html` with classic scripts and Node.js built-ins (`fs`, `path`, `zlib`); there is no bundler, transpiler, or npm runtime dependency. Please do not introduce a build step or new runtime package without discussing it first.
- **Match the existing style.** Four-space indentation, semicolons, single quotes, `'use strict'`, `const`/`let`, and small focused functions. Comments may be Chinese or English; match the file you are editing. User-facing strings are currently Simplified Chinese; keep new copy consistent and clear.
- **Keep logic testable.** ZIP parsing lives in `js/zip-archive.js`; the Fit page / Double page wheel decision state machine lives in `js/wheel-turn-gate.js`; double-page pairing, First page single, and layout calculations live in `js/spread-layout.js`; zoom multipliers and limits live in `js/zoom-control.js`; continuous-scroll geometry, whole-book warming order, binary-search visible range, and geometry scaling live in `js/continuous-scroll.js`; image-header dimension parsing lives in `js/image-size.js`; the large-image preview threshold, preview dimensions, and variant selection live in `js/page-quality.js` (`PageQualityKit`). These are dependency-free modules exported for Node's test runner and attached to `window` for the browser. `js/zip-thumbnail.js` is the Node-only entry Eagle calls through `preview.zip.thumbnail`; it reuses `zip-archive.js` and `image-size.js` and must never be loaded in `index.html`. Put new parsing or state logic in similarly pure modules under `js/` with tests under `tests/`; keep DOM, canvas preview generation, button wiring, and Eagle glue in `js/app.js`.
- **Add tests with behavior changes.** New ZIP edge cases, wheel heuristics, pairing / anchor rules, or error handling should have deterministic, offline tests. Follow the existing tests by creating synthetic fixtures with Node built-ins in a temporary directory and cleaning them up.
- **Keep documentation in sync.** User-visible behavior, installation steps, shortcuts, limits, or data handling changes should update both `README.md` and `README.en.md` in the same pull request. If your change affects the issue templates, update both language hints. Notable user-visible changes belong in `CHANGELOG.md` when a release is prepared.

### Security and privacy invariants

These are product requirements, not just preferences. A pull request that changes them needs explicit maintainer agreement and corresponding tests.

- **Local and offline:** the plugin must not make network requests, send telemetry, load remote resources, or add analytics or update checks.
- **Read-only source:** never modify, rename, delete, or repack the source ZIP, and never change Eagle items' names, tags, notes, or files. The one approved item change is Eagle's own documented format-extension thumbnail flow: `js/zip-thumbnail.js` receives a `dest` path from Eagle, writes only the validated first-page bytes there (and returns the first page's width / height with `item`), and Eagle then writes its normal thumbnail, dimensions, and palette. Do not write to any other path or add thumbnail-related item edits of your own.
- **No other extraction to disk:** apart from the Eagle-supplied thumbnail `dest` above, do not write images or other archive contents to disk or temporary directories. Compressed previews are generated and held only in memory (Blob URLs / image nodes) and must not be written to disk or added to persistence. Never use archive-provided names as filesystem paths.
- **Untrusted archive content:** treat every ZIP as untrusted input. Only recognized image entries may be decoded; never inject archive names or content as HTML or scripts. Keep the Content-Security-Policy in `index.html` and `inspector.html` restrictive.
- **Bounded reads:** keep the existing safety limits — at most 50,000 entries, a 64 MiB central directory, and 128 MiB per page both compressed and uncompressed — and validate offsets, sizes, methods, and CRC before use. Only store (0) and deflate (8) are supported; encrypted and multi-disk archives are rejected.
- **Whole-book session cache and large-image previews (v0.7.0 product decision):** Fit page, Double page, and Continuous share one session cache of raw pages and display caches. Raw page Blob URLs and compressed-preview Blobs / nodes stay until the book changes, the reader refreshes, the window closes, or a failed page is retried; there is no application cache-page or decoded-page-count limit. Large pages (single-page estimate `width × height × 4 >= 32 MiB`) default to in-memory WebP previews (longest edge ≤ 1600 px, quality 0.82); originals are decoded only on demand (small pages, the current original, all-original) and their `pageWarm` nodes are released when the page is no longer using the original or when an error screen covers it (visibility must be decided by `isOriginalImageVisible`, not a bare `isConnected`), so original bitmaps are not whole-book resident. Only `IMAGE_DECODE_FAILED` auto-retries; deterministic read / CRC errors are cached for the current generation in `state.pageReadErrors` and surfaced without repeated reads (cleared only by an explicit retry, book change, or refresh). Preview generation still decodes the original once (preferring a reduced-size decode), so preparation has a real cost and may produce long tasks. Release and revoke the Blob URLs for the session boundaries above, never double-revoke a reused URL, keep cache entries bounded by the current book generation, and do not reintroduce viewport-window eviction. Fit-page display reuses the decoded `<img>` node of the current variant instead of decoding the same URL again; an existing visible page stays until the target is ready. If a header gives no dimensions or a preview still fails after retries, fall back to the original rather than turning a viewable page into an error; a failed original keeps the existing error panel / retry. Chromium may reclaim discardable decoded pixels under memory pressure; this is not a re-read from the ZIP. Storing the whole compressed book and preview caches still raises memory use as book size grows; current / all-original state is window-session only and is not persisted; previews are memory-only with no new persistence, disk writes, or network. See [SECURITY.md](SECURITY.md) and both READMEs. ZIP parsing / page-size safety limits remain bounded as above.
- **Local state only:** the plugin's own persistence is still only its progress file under Eagle's user-data directory (`eagle-zip-reader/progress.json`). It records local item identifiers plus page and progress metadata — never archive content or page images. Eagle's thumbnail cache at the `dest` it supplies is managed by Eagle and is not a second plugin store. Do not add other persistence without agreement.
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

`scripts/package-release.mjs` uses `git archive` to write `dist/eagle-zip-reader-v<version>.zip` with an `eagle-zip-reader/` top-level folder, and prints the file size and SHA-256. Its file list includes `inspector.html` (alongside the `css/` and `js/` directories), so a packaged build contains the inspector entry, the ZIP thumbnail entry (`js/zip-thumbnail.js`), and the window reader. The command refuses to run if the working tree has uncommitted changes. Use this script rather than zipping a working directory; `dist/` is ignored by Git. `v0.7.0` is released (2026-12-17) and is the latest release. It includes the inspector entry, ZIP thumbnails, compressed large-image previews, original-image buttons, and the 0.7.0 performance changes; the [v0.6.0 Release](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.6.0) predates the 0.7.0 changes, and v0.5.0 predates the inspector entry and ZIP thumbnails. Future releases still require the maintainer's versioning and release decision.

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

# Changelog

All notable changes to Eagle ZIP Comic Reader are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [0.6.0] - 2026-12-17

Adds **ZIP thumbnails taken from the first page**, widens the zoom range to **10%–400%**, and includes the previously unreleased right-side inspector entry. The version in `manifest.json` and `package.json` is `0.6.0`; no `v0.6.0` tag or GitHub Release was created as part of these changes.

### Added

- **ZIP thumbnail from the first page (official Eagle format-extension hook):**
  - `manifest.json` declares `preview.zip.thumbnail` → `js/zip-thumbnail.js` with `size: 400`, alongside the existing `preview.zip.inspector` and `main` window entry.
  - The entry uses the same read-only ZIP parser, metadata filtering, natural ordering, decompression, length check, and CRC-32 verification as the reader. It picks the first supported page (`JPG` / `JPEG` / `PNG` / `WebP` in natural relative-path order), validates its image header, and writes those bytes to the `dest` path Eagle supplies for its standard item thumbnail. Eagle then re-encodes the file as WebP and updates that item's thumbnail, dimensions, and palette. The entry returns `item` with the first page's `width` / `height`; inside Eagle's thumbnail window it prefers the `<img>`-decoded (EXIF-oriented) dimensions, with the header dimensions as fallback.
  - Eagle calls the hook for new ZIP imports and when the user runs **Refresh Thumbnail**. Existing ZIP items are not batch-refreshed automatically; run Eagle's refresh-thumbnail action (the verified route was Eagle 4.0.0 Build 23's Web API `POST /api/v2/item/refreshThumbnail`).
  - An archive with no supported image, an unrecognised first-image header, an encrypted entry, a failed CRC check, or another bounded-read error is rejected before `dest` is written, leaving an existing thumbnail untouched; Eagle then falls back to its normal missing-preview state. Archive contents are never executed or rendered as markup, archive names are never used as filesystem paths, and the source ZIP is never modified.
  - **Six new tests** (`tests/zip-thumbnail.test.js`) cover manifest / packaging wiring, natural-order selection and exact output bytes (preferring image-element display dimensions when available), the committed demo ZIP, archives without a usable image, bad-header / CRC / encrypted / over-limit failures that leave `dest` untouched, and missing arguments. The Node suite is now **63 tests**; syntax lint covers **nine** scripts.
- **Right-side inspector entry (mainline, experimental):** selecting a single ZIP now shows an **打开阅读器** button in Eagle's right-side inspector. It asks Eagle's plugin manager to open the existing standalone window plugin, or reuse that window and re-read the current selection when it is already open.
- `manifest.json` now declares `preview.zip.thumbnail` and `preview.zip.inspector` alongside the existing `main` window entry. The new `inspector.html`, `css/inspector.css`, and `js/inspector-entry.js` add the compact, theme-aware entry UI and a testable `requestOpen` helper.
- **Five inspector-entry tests** (`tests/inspector-entry.test.js`) cover the internal open request's success / missing-IPC / missing-ID / throwing branches and the manifest / CSP / script / packaging wiring.
- `scripts/package-release.mjs` now includes `inspector.html`, so packaged builds contain the full inspector entry alongside `css/inspector.css` and `js/inspector-entry.js`. `js/zip-thumbnail.js` and its tests are included through the existing `js/` package entry.
- `docs/inspector-sidebar.md` records the implementation, installation, verification, and risk notes. README (both languages), AGENTS, CONTRIBUTING, and `docs/testing.md` describe the entry as the current mainline and the ZIP thumbnail feature, and repeat the internal-IPC warning.

### Changed

- **Zoom-out range widened:** the default minimum zoom is now **10%** (previously 50%) in `js/zoom-control.js`; the supported range is **10%–400%** in Fit page, Double page, and Continuous, for Ctrl/Cmd + wheel and the toolbar − / + buttons. Zoom stops at 10% and the − button is disabled there. The 100% fit baseline, 10% relative wheel steps, anchoring, persistence, and reset rules are unchanged. Tests now cover the 10% floor, moving away from it, and keeping the disabled state consistent with the displayed rounded percentage.
- Version bumped to `0.6.0` in the Eagle manifest and `package.json`.
- Integrated the inspector sidebar entry into `main` (merge commit `64c6d13`). The original window entry and the reading implementation are unchanged apart from the zoom floor above.
- README top banners, the GitHub repository description, and the existing v0.5.0 Release note now warn that the inspector entry depends on an undocumented Eagle internal IPC channel and is not an official public API. The v0.5.0 Release and tag predate both the inspector entry and ZIP thumbnails.

### Fixed

- **Zoom-out button at the rounded 10%:** after 24 relative steps from 100% the zoom is about 0.101526, which the toolbar displays as `10%`, but the − button was still enabled for one more click. `isAtZoomLimit` in `js/zoom-control.js` now uses the same rounded percentage the UI shows; a new test covers this boundary.
- **Stale `noThumbnail` flag:** a ZIP item previously marked as having no thumbnail could make Eagle skip compression and palette updates after the new hook succeeded. The entry now clears `item.noThumbnail` after a successful write.
- **EXIF-oriented first page dimensions:** an Orientation 5–8 JPEG / WebP's raw header width and height are swapped. Inside Eagle's thumbnail window the entry now measures the decoded image's `naturalWidth` / `naturalHeight` for `item.width` / `item.height` (with the header as Node-test fallback), matching Eagle's own JPEG thumbnail behavior.

### Security

- **Thumbnail write boundary (deliberate, through Eagle's documented format-extension API):** the plugin now writes one additional kind of file — the first page's already-validated bytes to the `dest` path Eagle provides when it invokes the thumbnail hook. That is Eagle's standard library thumbnail location (`images/<itemId>.info/<name>_thumbnail.png`); Eagle then compresses / rewrites it and updates that item's thumbnail, dimensions, and palette. There are no network requests, no temporary extraction, and no other files; `eagle-zip-reader/progress.json` remains the only progress data. Every page read still goes through the existing entry, format, size, method, length, and CRC-32 limits.

### Important limitation — undocumented internal IPC, not an official API

- The button calls Eagle's **undocumented internal IPC channel** `ipcRenderer.sendTo(window.parentID, 'open-plugin', pluginId)`. `open-plugin`, `parentID`, and the inspector's Node integration / `ipcRenderer` are not listed or endorsed by the official Eagle Plugin API documentation (checked 2026-12-17); they are implementation details of Eagle 4.0.0 Build 23, not a public interface or compatibility promise.
- It worked in Eagle 4.0.0 Build 23 on Windows 11 only; macOS and other Eagle versions are untested. An Eagle update may break it or leave `sendTo` succeeding while no window opens (a silent failure after the internal listener is removed or renamed). `window.open('index.html', '_blank')` in the inspector was tried and returned `null`.
- Keep using the plugin panel (`P`) or a configured plugin shortcut as the stable fallback. The mainline adopts this entry as experimental; it is not an Eagle-supported or stable release interface. The v0.5.0 Release and tag predate it and do not contain it.

## [0.5.0] - 2026-12-17

Adds a **Double page** reading mode with a **First page single** (first page occupies a double-page spread) option, while keeping Fit page, Continuous scrolling, and Ctrl/Cmd + wheel zoom from 0.4.0.

### Added

- **Double page mode** (new third segment in the toolbar: 整页 / **双页** / 连续):
  - Shows two pages side by side, fitted together to the reading area at 100% with their original aspect ratios and a 6px gutter. Pages of different heights are vertically centred; no cropping. A one-page spread (first page single, lone last page, or a one-page book) is fitted like a single page and centred, with no empty half-page slot.
  - Page order is fixed: earlier page on the left, later page on the right. Pairs are sequential: `[1,2] [3,4] …` by default.
  - Previous / next navigation, arrow keys, PageUp/PageDown/Space, Home/End, page-number jumps, and Start over operate on spreads. The footer input shows the spread's first page, with a `–last` range beside it (hidden for one-page spreads); the page path lists both filenames. Entering either page of a spread opens that spread and normalises the current page/progress to its first page.
  - Wheel and trackpad turn one spread per notch/gesture at 100%; while a spread loads, wheel input is held back. Above 100%, the wheel first scrolls the spread vertically, then turns at the boundary; turning down lands at the next spread's top, turning up lands at the previous spread's bottom. Buttons, keys, jumps, and Start over land at the top.
  - Zoom from 50% to 400% scales the whole spread, including the gutter (6px → 7.26px at 121%, 24px at 400%). Pointer anchoring works from either page or the gap; when the spread still fits in an axis it is centred on that axis. 50% is centred, 400% can scroll to all corners, and zoom is retained across page turns, jumps, and Start over.
  - Entering Double page reads the current two pages in parallel; neighbouring spreads are preloaded and the cache retains the current spread plus the previous and next spreads (at most 6 pages). The whole book is not scanned. Blob URLs outside the window are revoked.
  - Single-page failure: the other page stays visible, the failed side uses the loaded page's dimensions as a same-size placeholder, and a side error card offers **Retry this page**. Retrying re-reads only the failed page, keeps the other page visible with no full-screen loading pill, and preserves zoom and reading position via a centre anchor; if the retried page has different real dimensions the spread is re-laid out once. Whole-spread failure shows a full-area “This double spread cannot be displayed” panel with **Retry both pages**; navigation (buttons, keys, wheel, page jump) can still leave the spread. Failed page URLs are discarded so failures do not stick; read failures are not cached.
  - Window resizing and fullscreen re-fit the spread, retaining the current spread and zoom; scroll positions are clamped to the new valid range.
- **First page single (首页单开 / first page occupies a double-page spread):** a toggle shown only in Double page mode (disabled for one-page books). When enabled, page 1 gets a spread to itself and pairing shifts by one page: `[1] [2,3] [4,5] …`; with 6 pages this is `[1] [2,3] [4,5] [6]`. When disabled, pairing starts at page 1: `[1,2] [3,4] …`. Single pages at the start or tail are fitted like a single page, not stretched.
  - Toggling preserves a “current anchor page” so repeated toggles are reversible: e.g. at `[6]`, turning the option off shows `[5,6]` and turning it on returns to `[6]`; `[2] ↔ [1,2]` also works; jumping to the second page of a spread anchors that page. Entering Double page, changing spread, jumping, Start over, or clicking the active “Double page” button each update the anchor; toggling itself does not. Toggling resets zoom to 100%, lands at the new spread's top, saves the new spread's first page as progress, and shows a toast describing the new pairing.
- **Pure layout module and tests:** `js/spread-layout.js` implements spread pairing / lookup, first-page-single offsets, anchor round-trips, and spread geometry (including the gutter and zoom). `tests/spread-layout.test.js` adds 13 tests; the Node suite is now **51 tests**.
- **Browser verification and documentation:** a rebuilt temporary Chrome CDP harness ran **17 scenarios / 5,384 assertions** (12 new Double page scenarios / 5,166 assertions; 5 existing-mode regression scenarios / 218 assertions). New `double-page.png` and `first-page-single.png` screenshots; `fit-page.png`, `continuous.png`, and `zoom.png` were retaken with the three-mode toolbar. README (Chinese and English), requirements baseline, contributor guide, demo notes, security policy, and issue templates were updated.
- **Real Eagle 4.0.0 Build 23 verification:** on a real 29-page / 17.68 MiB WebP comic, verified two-page spreads, first-page single pairing and reversibility, page/range/path updates, jumps (including the second page of a spread and a lone last page), previous/next group, 121% zoom, real fullscreen 2560×1440 and restore, real normal wheel at 100% and 121% (inner scroll → boundary turn → upward landing at bottom), mode switches, Start over, and the final restored page. See `docs/testing.md` for the full table and limits.

### Changed

- **Three reading modes:** the toolbar now offers Fit page (default), Double page, and Continuous. Fit page and Continuous keep their 0.4.0 rules; the former single-page “Fit width” mode is not restored — Double page is a new, separate mode.
- Footer navigation labels switch to **上一组 / 下一组** in Double page mode; the page input is labelled “当前双页起始页码” and described by the page range. Hints, page paths, accessible names, and `aria-pressed` states follow the active mode.
- Progress in Double page mode is the spread's first page. Switching from Fit page / Continuous into Double page keeps the current page visible and canonicalises progress to the spread start; switching back to Fit page or Continuous uses the spread start (for example, Fit page 4 → Double page `[3,4]` → Fit page 3). Reopening the plugin still resets to Fit page, 100%, first-page-single off; Double page and first-page-single state persist across refreshes and item changes within the same window session.
- Memory policy: Fit page keeps the current page and neighbours; Double page keeps the current spread and its two neighbours (up to 6 pages) and reads the current two pages in parallel; Continuous keeps its bounded preload window.
- Version bumped to `0.5.0` in the Eagle manifest and `package.json`.

### Fixed

- **First-page-single toggle drift (design review):** anchoring each toggle on the current spread's first page could walk backwards every two toggles (`[6] → [5,6] → [4,5] …`) and move progress. The toggle now keeps a dedicated anchor page (set on entering Double page, navigating, jumping, Start over, refresh, or clicking the active mode) and is reversible; the Node pairing tests and Chrome `double-first-single` cover it.
- **Pointer anchor drift at 100% → 121% (independent review, Important):** the right-page point under the pointer drifted about 15.4px after two Ctrl+wheel notches because at 110% the stage could not scroll the viewport's right padding, clamping the anchor before 121% continued from the shifted point. Scoping the Double page viewport to `width: max-content; min-width: 100%; height: auto; min-height: 100%` makes the padding part of the scrollable overflow; at 110% the anchor target is reachable and the net drift at 121% is 0.39px / 0.14px. 100% and 50% layout are unchanged; zoomed scroll extents include the padding (400%: maxScrollLeft 2493, maxScrollTop 2002) and upward landing shows the bottom 16px padding. Chrome `double-anchor-fixes` and `double-wheel`/`double-zoom-anchor` cover the new expectations.
- **1px high-resolution wheel anchor stall (independent review, Minor):** at DPR 1, `scrollTop` is rounded to an integer, so recapturing the shifted point on every 1px wheel event could leave the target increment (~0.46px) trapped at the same integer; 25 × 1px steps drifted 11.8px. A Ctrl+wheel gesture now reuses the same content anchor for the same spread, pointer (±2px), and up to 650ms idle; it is cleared by moving the pointer, changing spreads/modes, buttons, plain wheel, or reset. The 25 × 1px 146.41% → 150% check now ends at `scrollTop=167` with about 0.21px vertical drift.
- **Side retry reloaded the whole spread (independent review, Minor):** clicking “Retry this page” used to reload the entire spread, briefly hiding the successful page and resetting scroll to the spread top. It now re-reads and re-decodes only the failed side: the successful page remains visible (no full-screen loading pill), zoom is preserved, and a centre anchor preserves the reading position through re-layout (33 → 33 scrollTop; centre 556 → 556.01 in the review case). Whole-spread retry still reloads both pages and returns to the top.
- The fullscreen edge-padding and bottom-landing expectations, anchor-clamp rules, and error-retry assertions in the temporary harness were updated for the new padding-inclusive scroll overflow; the full 17-scenario suite and the 51 Node tests pass.

### Security

- No change to the local-only, read-only model: no network requests, no extraction to disk, and no modification of ZIP files or Eagle items. Double page adds a third bounded reading mode; its current spread plus neighbours are the only decoded pages retained (up to 6), and the same integrity checks apply to every page read.

## [0.4.0] - 2026-12-17

Replaces the former **Fit width** reading mode with seamless vertical **Continuous** scrolling, and keeps the default **Fit page** mode and the zoom features from 0.3.0.

### Added

- **Continuous reading mode** (the toolbar's former 宽度 button is now labelled **连续**): every page is fitted to the reading-area width and stacked top to bottom with zero gaps. Plain wheel, trackpad, and scrollbar input scroll the whole strip natively; there is no page-boundary wheel interception and no per-page loading overlay.
- **Ahead-of-viewport preloading and eviction:**
  - When entering Continuous mode, each page is read once to parse its image header, so every page height is reserved before decoding.
  - Visible pages load first. At rest the reader preloads 4 pages ahead and 2 behind; during fast scrolling it focuses 6 pages in the scroll direction. The retained window is about "visible pages + 7 ahead + 3 behind"; pages leaving the window have their object URL revoked and their images released.
  - Loads are limited to 4 concurrent pages. Far jumps load the destination neighbourhood in parallel; visible pages are loaded before the forward buffer. For normal-orientation images, loading never changes reserved page geometry, so scroll position stays stable.
- **Current-page tracking in Continuous mode:** the page at the top of the viewport determines the footer page number, page path, previous/next button states, and saved progress as the user scrolls; at the bottom of the book the last page is current. All page-jump controls land at the target page (its top where reachable).
- **Zoom in Continuous mode:** Ctrl/Cmd + wheel and the toolbar buttons scale the whole stitched column from 50% to 400%. Pointer/centre anchors work on both axes; at 50% the column is centred, above 100% it can be panned horizontally. Zoom persists across scrolling, page jumps, and Start over; mode changes, refresh, and reopening reset it to 100%.
- **Stable resize/fullscreen anchoring:** the reading position at the top centre of the viewport is preserved across width changes, including the horizontal position when zoomed, and the current page and zoom are kept.
- **Per-page error states:** a failed page shows an in-slot error card with retry; other pages stay readable. A page whose header could not be parsed uses an estimated height and corrects to its real ratio after loading while preserving the top reading position.
- **New pure modules and unit tests:** `js/image-size.js` (PNG / JPEG / WebP header dimensions, 5 tests) and `js/continuous-scroll.js` (page geometry, active page, preload plan, 8 tests). The Node suite is now 38 tests.
- **Browser verification and documentation:** a temporary CDP Chrome harness (11 scenarios, 379 assertions) covering real trusted wheel input, slow loading, zoom anchors, resize, errors, short-page tails, height-only resize, and paged regressions; updated screenshots (`docs/screenshots/continuous.png`, `fit-page.png`, `zoom.png`) and testing notes.

### Changed

- **Fit width is now Continuous:** the toolbar label, titles, footer hint, page rendering, wheel handling, and README wording changed accordingly. The internal fit id remains `width`; visually the old single-page fit-width layout is gone.
- In Continuous mode, plain wheel input is always native scrolling and never turns a page. Previous/next buttons and page-navigation keys (`←`/`→`, PageUp/PageDown/Space, Home/End), page jumps, and Start over navigate by page tops. Fit page wheel turning, trackpad momentum suppression, and boundary turns while zoomed are unchanged.
- Progress is still one page number per Eagle item. Continuous mode records the page at the viewport top; reopening starts at that page's top rather than an exact pixel offset.
- Memory policy differs by mode: Fit page keeps the current page and neighbors; Continuous keeps the bounded preload/retention window instead of only adjacent pages.
- Reopening the plugin still starts in Fit page at 100%; Continuous mode is kept within the current window session (including refresh and mode switches), not across restarts.
- Version bumped to `0.4.0` in the Eagle manifest and `package.json`. README (Chinese and English), requirements baseline, demo notes, contribution guide, and security policy were updated.

### Fixed

- **Short / unreachable page tops (found in pre-release review):** with a short last page (or when several pages fit the viewport at 50% zoom), page tops in the tail cannot reach the viewport top. `End`, page jumps, Next/Prev, and reload-resume now keep the requested page as current at the clamped bottom position until the next scroll; reaching the bottom naturally makes the last page current. When the whole book is shorter than the viewport, page-by-page navigation still updates the current page explicitly. Added the `continuous-short` harness scenario (30 checks) plus the reviewer's 11-check reproduction.
- **Height-only window resize:** growing/shrinking the window without changing its width now refreshes the visible range and preload/eviction window, so newly exposed pages are loaded. Added `continuous-height` (8 checks).
- **Space on focused buttons:** pressing Space while the in-page Retry button (or a toolbar button) has focus now activates that control instead of being intercepted as "next page". `continuous-errors` now retries via Space (15 checks).
- **EXIF-rotated images:** documented rather than header-parsed. Image dimensions come from raw file headers; Orientation 5–8 JPEG/WebP files self-correct to the decoded display ratio via `naturalWidth / naturalHeight` after loading while keeping the viewport top. This edge case is listed in the README limitations.

### Security

- No change to the local-only, read-only model: no network requests, no extraction to disk, and no modification of ZIP files or Eagle items. Continuous entry performs one additional sequential read pass per page to measure dimensions; its bytes are verified and discarded, not cached. Preloaded image bytes stay in memory only within the bounded window described above.

## [0.3.0] - 2026-12-16

Adds Ctrl/Cmd + wheel page zoom on top of the wheel page turning from 0.2.0.

### Added

- **Ctrl/Cmd + wheel zoom** from 50% to 400%, in both fit-page and fit-width modes.
  - Wheel up zooms in and wheel down zooms out. One mouse-wheel notch is a relative 10% step; high-resolution wheel input scales smoothly, with at most one 10% step per event.
  - Zoom is anchored at the pointer when it is over the page. When the pointer is over the toolbar, footer, or outside the page, zoom is anchored at the centre of the reading area. Native Electron/Chromium window zoom is prevented, so only the comic page is scaled.
  - A compact toolbar group shows the current percentage and provides −, reset (percentage), and + buttons. The percentage button highlights while zoomed and returns to 100% when clicked; it is disabled at the 100% baseline like a status indicator.
  - Zoom persists across page turns, page jumps, and "Start over" within the same comic. Switching fit mode, refreshing the current comic, or reopening the reader resets it to 100%.
  - While zoomed, wheel input without Ctrl scrolls the current page first in either fit mode; at the bottom it turns to the next page's top, and at the top it turns to the previous page's bottom. Pages that fit completely still turn directly. Horizontal scrolling (trackpad or scrollbar) reveals the rest of the width.
  - Window resizing and fullscreen changes re-fit the page while preserving the zoom percentage.
- A pure zoom-calculation module (`js/zoom-control.js`) with 8 tests covering range limits, wheel direction, step sizes, delta modes, high-resolution accumulation, button steps, invalid input, and formatting.
- A new zoom demonstration screenshot (`docs/screenshots/zoom.png`).

### Changed

- The page image is now sized in JavaScript from the fitted dimensions and the zoom multiplier, instead of relying solely on CSS `object-fit`. At 100%, fit-page and fit-width preserve the fitted dimensions; fit-width now vertically centres a page shorter than the reading area, and zoomed pages centre along any axis on which they still fit. The stage scrolls in both fit modes so zoomed content is reachable.
- Fit-page and fit-width buttons now reset zoom to 100% and return the page to the top. Width mode reserves a stable scrollbar gutter to keep the fit width steady while zooming.
- The title bar hint and page-region label now mention Ctrl + wheel zoom; the header/footer keep their own size.
- Version bumped to `0.3.0` in the Eagle manifest and `package.json`; tests now total 25 (5 ZIP, 12 wheel gate, 8 zoom).
- Chinese and English READMEs, requirements baseline, testing notes, and the demo walkthrough were updated for zoom.

### Security

- No changes to the local-only, read-only design: no network requests, no extraction to disk, and no modification of ZIP files or Eagle items. Zoom is visual only and writes no new data.

## [0.2.0] - 2026-12-16

First public release.

### Added

- Wheel and trackpad page turning in both reading modes.
  - **Fit page:** a mouse-wheel notch turns to the next or previous page; a trackpad gesture turns at most one page, so momentum cannot skip pages.
  - **Fit width:** the wheel scrolls a tall page natively first. Continuing down at the bottom turns to the next page at its top; continuing up at the top turns to the previous page at its bottom. Pages that fit in the view are turned directly.
  - Scroll boundaries never wrap around. Modifier-key combinations, horizontal-dominant gestures, and wheel events over the toolbar or footer are ignored.
  - After a fit-width boundary turn, remaining momentum from the same trackpad gesture is suppressed so the new page is not scrolled away before it can be read from its top (or from the previous page's bottom). Wheel input is ignored while a page is still loading or being positioned, preventing a slow page load from being skipped by another notch.
- A pure, dependency-free wheel-turn state machine (`js/wheel-turn-gate.js`) with 12 deterministic tests covering delta normalization, trackpad momentum, rapid discrete notches, direction changes, native-scroll bypass, and reset.
- An original six-page demo picture book, *The Quiet Lighthouse / 安静灯塔*, with a reproducible Pillow generator (`samples/`). The tall fourth page demonstrates fit-width scrolling and boundary page turns.
- Public-project documentation: Chinese and English READMEs, contribution guide, security policy, issue forms, and pull request template.
- GitHub Actions CI for Node.js 20, 22, and 24, plus a release packaging script (`npm run package`).

### Changed

- Version bumped to `0.2.0` in the Eagle manifest and `package.json`.
- The behavior of the wheel in fit-width mode is now part of page navigation rather than scroll-only.
- Tests require Node.js 20 or newer; there are still no runtime dependencies and no build step.

### Security

- No changes to the local-only, read-only design: no network requests, no extraction to disk, and no modification of ZIP files or Eagle items.

## [0.1.0] - 2026-12-16

Initial local prototype, used as the base for the first public release.

### Added

- Eagle window plugin that reads the selected `.zip` item and opens a standalone reader.
- On-demand ZIP / ZIP64 reading with store and deflate support, CRC-32 validation, natural page ordering, UTF-8/GBK filename handling, and metadata filtering.
- JPG/JPEG/PNG/WebP page display; fit page and fit width; previous/next page; page-number jump; fullscreen; local resume progress and "start over".
- Safety limits for entry count, central-directory size, and per-page compressed/uncompressed size.
- Error states for missing, multiple, or non-ZIP selections, corrupt/encrypted/multi-disk archives, missing images, and damaged pages.
- ZIP core test suite (5 tests) and the initial interface and documentation.

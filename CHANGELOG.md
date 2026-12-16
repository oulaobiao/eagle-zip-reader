# Changelog

All notable changes to Eagle ZIP Comic Reader are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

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

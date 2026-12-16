# Eagle ZIP Comic Reader

[简体中文](README.md) | [English](README.en.md)

[![Version](https://img.shields.io/badge/version-v0.4.0-blue.svg)](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.4.0)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Eagle 4.0+](https://img.shields.io/badge/Eagle-4.0%2B-4a90d9.svg)](#installation)
[![Tested on Windows](https://img.shields.io/badge/tested%20on-Windows%20%C2%B7%20Eagle%204.0.0%20Build%2023-0078d4.svg)](#installation)
[![CI](https://github.com/oulaobiao/eagle-zip-reader/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/oulaobiao/eagle-zip-reader/actions/workflows/ci.yml)

Select a `.zip` comic in Eagle and open a standalone reading window from the plugin panel. Read it directly — no manual extraction and no importing images into Eagle one by one. The local-first design keeps your archives on your machine: the reader is read-only, works offline, and makes no network requests.

Current release: **v0.4.0** (2026-12-17), licensed under [MIT](LICENSE). Built on the [Eagle Plugin API](https://developer.eagle.cool/plugin-api/) and verified with **Eagle 4.0.0 Build 23 on Windows**. macOS and other Eagle versions have not been verified yet. In Eagle's plugin panel the plugin is listed as **ZIP 漫画阅读器** (ZIP Comic Reader).

![Eagle ZIP Comic Reader in Fit page mode, reading the original demo comic "The Quiet Lighthouse"](docs/screenshots/fit-page.png)

## What's new in v0.4.0

v0.4.0 replaces the former **Fit width** mode with **Continuous** scrolling — all pages stitched together vertically with no gaps — while keeping the default single-page **Fit page** mode and all zoom features:

- **Fit width → Continuous:** choosing **连续** (Continuous) fits every page to the window width and stacks all pages into one seamless vertical strip. Plain wheel input, touchpad scrolling, and scrollbars are all handled by **native browser scrolling**; the reader no longer intercepts the wheel at page edges and no longer shows a whole-area loading overlay for each page. You can keep scrolling smoothly from page 1 to the last page.
- **No more one-image-at-a-time waiting:** when entering Continuous mode, the reader reads each image's file header to learn its aspect ratio and reserves the height of every page. The visible pages and up to 4–6 pages ahead are read and decoded in advance, then topped up as you scroll fast. The retained window is roughly "visible pages + 7 pages ahead + 3 pages behind"; old pages far away are released automatically. For normal-orientation images, decoding a new image never changes a page's height or shifts your scroll position (see [Known limitations](#known-limitations) for rare EXIF-rotated cases).
- **Per-page loading states:** a small spinner in the middle of a reserved page appears only on the page being loaded. If a page cannot be read, only that page shows an error and a **Retry this page** button; other pages stay usable, with no full-area overlay.
- **Continuous mode supports zoom too:** `Ctrl` + wheel and the toolbar − / percentage / + controls still work from 50% to 400%, anchored at the pointer or the reading-area centre. When zoomed, you can pan horizontally; resizing the window or entering/leaving fullscreen keeps the reading position, zoom, and page.
- **Reading position and navigation:** in Continuous mode the current page is normally the page at the top of the viewport (the last page at the bottom of the book); when a short page's top cannot reach the viewport top, the page chosen by a jump / resume stays current until the next scroll. Crossing a page boundary updates the footer page number, page path, and saved progress. Previous/next, arrow keys, PageUp/PageDown, Home/End, page jumps, and Start over land on the target page (zoom is kept).
- **Fit page is unchanged:** one page at a time, wheel page turning, trackpad momentum protection, and page scrolling first / boundary turns when zoomed.

See [Display modes](#display-modes), [Zoom](#zoom), and [Wheel scrolling and page turning](#wheel-scrolling-and-page-turning) for the full behavior; tests and uncovered items are in [`docs/testing.md`](docs/testing.md) (Chinese).

## Features

- Opens the single `.zip` item currently selected in Eagle in a standalone reader window.
- Recursively finds JPG, JPEG, PNG, and WebP images in nested folders, sorts them naturally by relative path, and ignores `__MACOSX/`, `._*`, directories, and non-image files. UTF-8 and legacy GBK filenames are handled.
- Two reading modes: **Fit page** (default: one page at a time, wheel page turning) and **Continuous** (all pages stitched vertically at window width, native scrolling).
- **Continuous scrolling and preloading** (new in v0.4.0): page dimensions are measured first so all heights are reserved; pages around the viewport and in the scroll direction are loaded ahead so fast scrolling does not wait page by page; the current page follows the viewport top.
- **Ctrl + wheel zoom** (new in v0.3.0): 50%–400% in both modes, pointer-anchored, with toolbar − / percentage / + controls; in Continuous mode page position and horizontal scroll position are preserved.
- Previous/next page, page-number jumps, and fullscreen; in Continuous mode these land at the target page's top.
- Remembers the current page of each ZIP and resumes when you open it from Eagle again; **Start over** resets progress for the current comic.
- Read-only and offline: does not modify the ZIP or the Eagle item, does not extract images to disk, and makes no network requests.
- Pages are read and decompressed in windows: Fit page keeps the current page and its neighbors; Continuous mode prefetches around the viewport and evicts old pages (see [Privacy and data](#privacy-and-data)).
- Clear messages when nothing is selected, several items are selected, the selection is not a ZIP, the file is missing, the ZIP is corrupt, encrypted or multi-disk, or it contains no supported images. A damaged page can be retried while the rest of the ZIP stays navigable.
- Bounded resource use: at most 50,000 ZIP entries, a 64 MiB central directory, and 128 MiB per page both compressed and uncompressed. Archives or pages over a limit are refused with an explanation.

## Installation

**Requirements:** Eagle 4.0 or newer (the plugin system was introduced in [Eagle 4.0](https://en.eagle.cool/support/article/how-to-use-the-eagle-40-plugin-system)) and a `.zip` comic imported into an Eagle library. The reader is verified with Eagle 4.0.0 Build 23 on Windows; other Eagle versions and platforms are untested.

1. Download [`eagle-zip-reader-v0.4.0.zip`](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.4.0) from GitHub Releases (or browse [all releases](https://github.com/oulaobiao/eagle-zip-reader/releases)).
2. Extract the archive. You should get an `eagle-zip-reader` folder with `manifest.json` directly inside it.
3. Fully quit Eagle, including its tray / menu-bar icon.
4. Move the `eagle-zip-reader` folder into Eagle's Plugins directory:
   - **Windows:** `%APPDATA%\Eagle\Plugins\` — equivalently `C:\Users\<Username>\AppData\Roaming\Eagle\Plugins\`. The final layout is `%APPDATA%\Eagle\Plugins\eagle-zip-reader\manifest.json`.
   - **macOS:** `~/Library/Application Support/Eagle/Plugins/` — the final layout is `~/Library/Application Support/Eagle/Plugins/eagle-zip-reader/manifest.json`. This path is taken from Eagle's official documentation; the reader has not been tested on macOS.
5. Start Eagle.
6. In Eagle, select a `.zip` comic item, press `P`, and click **ZIP 漫画阅读器** (ZIP Comic Reader). The reader opens on the page you last read, or on page 1 the first time.

The Plugins directory locations come from Eagle's official support article [Where Are Eagle Plugins Installed on My Computer?](https://en.eagle.cool/support/article/where-are-eagle-plugins-installed-on-my-computer) (checked 2026-12-16). Eagle's [How to install plugins?](https://en.eagle.cool/support/article/how-to-install-plugins) documents installation through the built-in Plugin Center. This project is installed manually from the GitHub Release ZIP and is not distributed through Eagle's Plugin Center.

**Updating:** fully quit Eagle, replace the old `eagle-zip-reader` folder in the Plugins directory with the new release's folder, and start Eagle again.

**Don't see the plugin after pressing `P`?** Confirm that `manifest.json` is directly inside `Plugins\eagle-zip-reader\`, not in an extra nested folder; then fully quit Eagle and restart it.

## Usage

After opening the reader, use the toolbar to switch between **整页** (Fit page) and **连续** (Continuous), reset the comic with **Start over**, enter or leave fullscreen, or jump to a page by number in the footer. Changing the selected item in Eagle does not switch the open comic automatically: click the refresh button at the top-left of the reader (or close the reader window and open the plugin again) to load the newly selected ZIP.

The plugin opens in **Fit page** mode again after reopening. Once you choose **Continuous**, that mode is kept for the rest of the window session — reading, refreshing, and page jumps — until you switch back to Fit page or reopen the plugin. Zoom resets according to the [Zoom](#zoom) rules.

### Display modes

- **Fit page (default):** one page at a time, fully fitted into the reading area. Once zoomed, you can scroll within the page; continuing the wheel at a boundary turns pages.
- **Continuous:** every page fits the window width and the pages are stitched from top to bottom with no gaps and no extra margins. At 100% pages fill the reading width and touch one another. Wheel, touchpad, and scrollbars all use native browser scrolling; the current page follows the top of the viewport.
- Switching modes keeps the current page and resets zoom to 100%. After the switch you are at the current page's top (Fit page shows the page; Continuous starts scrolling from its top). Clicking the active **连续** button resets zoom to 100% and returns to the current page's top.
- When zoomed in Continuous mode, the whole column widens proportionally. At 50% the column is centred horizontally; above 100% you can pan sideways with the horizontal scrollbar, `Shift` + wheel, or a touchpad's horizontal gesture.

### Zoom

In the reader window, hold `Ctrl` and scroll the mouse wheel. The code also accepts `Meta` / `⌘` on macOS, but only `Ctrl` was interaction-tested, on Windows.

- **Wheel up zooms in; wheel down zooms out**, from **50% to 400%**. One mouse-wheel notch is roughly a 10% relative step (at most 10% per event); high-resolution trackpad wheels scale smoothly by scroll distance.
- **Anchored at the pointer:** when the pointer is over the page, the page point under it stays in place as far as possible. When the pointer is over the toolbar, footer, or outside the page, zoom is anchored at the centre of the reading area. Continuous mode uses the same anchor rule, positioning the page column on both axes. If the zoomed page still fits entirely along one axis, it is centred on that axis.
- **100% means fit:** in Fit page it means the whole page fits in the reading area; in Continuous mode it means the page width fits the reading area exactly (with a stable scrollbar gutter reserved). It is not a 1:1 mapping of source pixels.
- **Only the page zooms:** Ctrl + wheel never enlarges the toolbar, text, or window; Electron's native page zoom is intercepted.
- The toolbar **− / percentage / +** buttons are step controls equivalent to the wheel. A changed percentage is highlighted and clicking it restores 100%; at 50% and 400% zoom stops, and the corresponding − or + button is disabled.
- Zoom is kept across page turns, page jumps, and "Start over" within the same comic. **Switching between Fit page and Continuous, clicking the active mode again, refreshing the comic, or reopening the plugin** resets it to 100%.
- **Wheel while zoomed in Fit page:** plain wheel input first scrolls the current page vertically; continue down at the bottom to reach the next page's top; continue up at the top to reach the previous page's bottom. First and last pages never wrap. If the page fits completely (for example after zooming out), the wheel turns pages directly.
- **Wheel while zoomed in Continuous:** plain wheel input still just scrolls the stitched column natively; reaching a page boundary does not turn a page (all pages are already joined). Use the horizontal scrollbar, touchpad, or `Shift` + wheel to see the left and right sides.
- Resizing the window or entering/leaving fullscreen re-fits to the new size while keeping the zoom percentage; Continuous mode also keeps the top page, in-page position, and zoomed horizontal reading position.

![Ctrl + wheel zoom used to inspect page details, with the current percentage shown in the toolbar](docs/screenshots/zoom.png)

### Wheel scrolling and page turning

**Continuous**

- Scrolling up or down scrolls the whole stitched strip directly. The distance and momentum are determined by the system and native browser scrolling; there is no custom page-by-page animation and no snap at a page edge.
- Entering Continuous mode first shows "正在准备连续滚动… n / N 页" while the reader reads each page's aspect ratio and reserves the height of every page. As soon as it is ready you can scroll immediately; newly loaded images fill their pre-reserved boxes without pushing content around.
- Visible pages load first. At rest the reader preloads 4 pages ahead and 2 behind; during fast scrolling it emphasises 6 pages in the scroll direction and keeps a wider decoded window (about 7 ahead and 3 behind, plus visible pages). Jumping far loads the destination's neighbourhood in parallel and releases pages far away from memory.
- The current page is normally the one at the top of the viewport; at the bottom of the last page it is the last page. Crossing a page boundary updates the footer page number, current page path, and saved progress. Scrolling past the top of page 1 or the bottom of the last page stops at the boundary; it never wraps. If pages are short enough that their tops cannot reach the viewport top (for example after zooming out so several pages fit, or when the whole book is shorter than the viewport), `End`, page jumps, previous/next, and resume keep the target page as current at the reachable top or bottom scroll position until the next scroll; the footer and saved progress follow that target page.
- Previous/next buttons, `←` / `→`, `PageUp` / `PageDown` / `Space`, `Home` / `End`, page-number jumps, and Start over still navigate by page in Continuous mode: they jump to the target page's top while keeping the current zoom. Wheel input itself does not flip pages; use those controls, or scroll/drag the scrollbar.
- Dragging very far before the destination is ready shows a height-reserved dark placeholder with a small spinner on the page; nearby pages load in parallel and the image replaces the placeholder when ready. There is no whole-area loading overlay.

![Continuous mode: the bottom of page 1 joins the top of page 2 without a gap; the wheel scrolls the whole strip directly](docs/screenshots/continuous.png)

**Fit page (default)**

- Scroll down one mouse-wheel notch to turn to the next page; scroll up one notch to turn to the previous page.
- A trackpad gesture turns at most one page. Momentum events from the same gesture are ignored, so one swipe cannot skip several pages; start a new gesture to turn again.
- When the page is zoomed in, the wheel scrolls the current page vertically first and turns at the boundary; see [Zoom](#zoom).
- The wheel acts on the comic area; scrolling over the top toolbar or bottom footer does not turn pages.

**When the wheel does not turn pages in Fit page mode**

- Scrolling while holding `Shift` or `Alt`; `Ctrl` / `Meta` + wheel is used for zoom, not page turning.
- Scrolling with the pointer over the top toolbar or the bottom footer.
- Horizontal-dominant gestures.
- Page-turning wheel input while a new page is still loading, decoding, or being positioned (usually brief); it resumes once the page is ready. Ctrl + wheel zoom is not blocked by this.

Trackpad gestures and mouse wheels are distinguished in Fit page mode: a trackpad gesture turns only one page, while a mouse wheel can turn page by page; a short guard interval between rapid turns prevents one accidental scroll from crossing too many pages. Continuous mode simply uses native scrolling.

### Keyboard shortcuts

| Key | Fit page | Continuous |
| --- | --- | --- |
| `←` / `PageUp` | Previous page | Jump to the previous page's top |
| `→` / `PageDown` / `Space` | Next page | Jump to the next page's top |
| `Home` / `End` | First page / last page | Jump to the top of the first / last page |
| `F` | Enter or leave fullscreen | Enter or leave fullscreen |
| `Esc` | Leave fullscreen (does not close the window) | Leave fullscreen (does not close the window) |

To jump to a page, type a page number in the page box at the bottom and press `Enter` or click **Jump**. Keyboard shortcuts do not navigate while a text field is focused. `Esc` exits fullscreen only; close the reader window to leave the reader.

Zoom with `Ctrl` + wheel or the toolbar − / percentage / + buttons; there are currently no dedicated zoom keyboard shortcuts.

## Demo comic

To try the reader without using your own archive, import the bundled original demo comic into Eagle:

- [`samples/eagle-zip-reader-demo.zip`](samples/eagle-zip-reader-demo.zip) — import it into Eagle as a regular item, select it, and open **ZIP 漫画阅读器**. It has 6 pages, including one tall page; switch to **连续** to scroll through the whole little book, or zoom into page 4 to try zooming and horizontal panning in Continuous mode.
- [`samples/README.md`](samples/README.md) — about the demo, how to import it, and licensing notes.
- [`samples/make_demo.py`](samples/make_demo.py) — a Pillow script that regenerates all of the demo pages.

*The Quiet Lighthouse* (《安静灯塔》) is original content created for this project, not a real library archive or a third-party comic; it is distributed under the same MIT License as the project.

## Privacy and data

### Local progress

- Reading progress is stored only on this computer, under Eagle's user-data directory: `eagle-zip-reader/progress.json` (on Windows, `%APPDATA%\Eagle\eagle-zip-reader\progress.json`).
- Progress is kept per Eagle item as one page number. Fit page records the current page; Continuous records the page at the top of the viewport. Reopening the same ZIP resumes at that page (at its top). If the archive now has fewer pages, the saved position is clamped to a valid page and a notice is shown. Continuous mode does not record an exact in-page scroll offset.
- **Start over** resets the current comic's progress to page 1 and scrolls to the top of page 1; zoom is kept. Deleting `progress.json` clears all resume records for the reader; it does not affect the ZIP files or the Eagle library.
- Progress is not written into the ZIP, nor into Eagle's names, tags, notes, or other metadata.

### Read-only, offline, and no telemetry

- The reader is read-only: it does not modify the ZIP or the Eagle item, and it never extracts images or other archive contents to disk or a temporary directory.
- **Fit page** reads and decompresses pages on demand and retains the current page and its immediate neighbors. **Continuous** reads each page once when entering, only to parse its image header and learn the aspect ratio; decompressed page data is verified and then discarded, not retained. It then creates, decodes, and retains images only around the viewport and in the scroll direction — about "visible pages + 7 ahead + 3 behind" — and releases them when they leave that window. Every page read is still checked against its recorded length and CRC-32.
- The plugin makes no network requests and sends no telemetry. All interface assets ship with the plugin, and `index.html` sets a Content-Security-Policy that restricts remote content.
- Archive content is never rendered as HTML or executed as script; only recognized image entries are decoded, as images.
- No third-party npm packages are used at runtime: ZIP parsing, decompression, CRC checking, natural sorting, image-type detection, image-header dimension parsing, and the interface are all implemented in this repository.

## Known limitations

- **Platforms:** verified only with Eagle 4.0.0 Build 23 on Windows. `manifest.json` declares platform `all`, but macOS and other Eagle versions have not been tested. On macOS, the Plugins directory path comes from Eagle's documentation, not from testing this plugin.
- **Entry point:** only a single `.zip` item selected in Eagle can be opened. There is no standalone file picker or drag-and-drop entry for ZIPs that are not in Eagle, and double-clicking a ZIP in Eagle does not open it directly in the reader. With zero or multiple items selected, or a non-ZIP selection, the reader explains what to select.
- **Archive formats:** `.zip` only (the extension check is case-insensitive). `.cbz`, RAR, CBR, 7Z, PDF, and EPUB are not supported. Encrypted and multi-disk ZIPs are rejected; store (0) and deflate (8) are the only supported compression methods.
- **Image formats:** JPG, JPEG, PNG, and WebP only. GIF, AVIF, HEIC, and other formats are not treated as pages; non-image files are ignored.
- **Reading modes:** Fit page and single-column Continuous only. There are no double-page spreads, right-to-left reading, drag-to-pan gestures, double-click reset, rotation, or bookmarks. In Continuous mode all pages have the same width and sit flush against each other; per-page widths, gaps, or masonry layouts are not supported. There is no custom wheel easing; speed and momentum come from the system / Chromium.
- **Continuous preparation:** before entering Continuous mode the reader sequentially reads every page to measure its aspect ratio. With very many pages or a very large ZIP, "正在准备连续滚动" lasts longer (progress is shown; switch to Fit page to cancel). This is an extra read pass; pages are read again on demand afterwards.
- **Continuous preloading:** preloaded pages appear immediately, but an instant jump to a very distant unloaded page may briefly show a reserved placeholder; there is no low-resolution preview first. If a page's header cannot be parsed (for example, an unusually large or damaged header), an average ratio is used for its placeholder and corrected to the real ratio after loading while keeping the viewport top; a page that cannot be decoded shows an error and retry on that page. JPEG / WebP images carrying an EXIF orientation (for example a phone photo with Orientation 5–8) are not rotated from the header: the header gives the pre-rotation dimensions, while Chromium displays the rotated image, so the page height is corrected to its real `naturalWidth / naturalHeight` after decode while keeping the viewport top. Such images may therefore cause one height adjustment.
- **Short pages and pages sharing the viewport:** when a tail contains very short pages, or zooming out puts several pages in the viewport, their page tops may not be individually reachable at the viewport top. Natural scrolling then picks the page at the viewport top (or the last page at the bottom); a target chosen via previous/next, arrow keys, page jumps, Home/End, or resume is kept as the current page until the next scroll.
- **Progress:** local only, with one saved page per Eagle item. There is no exact in-page scroll position, multi-bookmark list, reading-history screen, or cross-device sync. Reopening the plugin starts in Fit page mode again; Continuous mode is not kept across window restarts.
- **Robustness:** damaged archives or pages are reported and can be retried, but the reader does not repair or rebuild ZIPs. Pages or archives over the safety limits are refused. Limits: at most 50,000 entries, a 64 MiB central directory, and 128 MiB per page compressed and uncompressed.
- **Interface language:** the reader interface is currently in Simplified Chinese only. This README is available in Chinese and English.

## Development and testing

### Automated tests

Requires Node.js 20 or newer (verified locally with Node.js 24.11.1; CI covers Node.js 20, 22, and 24). The project has no runtime dependencies and no build step.

```powershell
npm test
```

This runs `node --test tests/zip-archive.test.js tests/wheel-turn-gate.test.js tests/zoom-control.test.js tests/image-size.test.js tests/continuous-scroll.test.js`: **38 tests** in total — 5 for the ZIP core, 12 for the wheel-turn decision gate, 8 for zoom calculations, 5 for image-header dimension parsing, and 8 for continuous-scroll geometry / preload planning.

- **ZIP core** (`tests/zip-archive.test.js`): natural ordering; nested folders and system metadata filtering; store / deflate; data descriptors; UTF-8 and GBK filenames; ZIP64; invalid ZIP; encrypted entries; CRC corruption.
- **Wheel gate** (`tests/wheel-turn-gate.test.js`): pixel / line / page delta normalization; one notch per page in Fit page mode; trackpad gesture one page per gesture and momentum suppression; cooldown; direction reversal; native-scroll bypass; state reset.
- **Zoom calculations** (`tests/zoom-control.test.js`): the 50%–400% range and limits; wheel direction; 10% relative steps; smooth accumulation of high-resolution input; line / page `deltaMode` and per-event cap; button steps; invalid input; percentage formatting.
- **Image dimensions** (`tests/image-size.test.js`): PNG, baseline and progressive JPEG, and WebP VP8X / VP8 / VP8L header parsing; rejection of truncated files, bad start codes, wrong formats, and oversized dimensions; cross-checked against the real PNG / JPEG / WebP pages in the committed demo ZIP.
- **Continuous scrolling** (`tests/continuous-scroll.test.js`): page-boundary ownership and 0.5px tolerance; visible range; preload order and retention for rest / fast / upward scrolling; first and last pages and tiny books; invalid input.

### Development and packaging

```powershell
npm run lint:syntax   # syntax-check the six front-end scripts
npm run package       # commit first; builds dist/eagle-zip-reader-v<version>.zip from HEAD
```

`npm run package` refuses to run while the working tree has uncommitted changes. It builds the release ZIP from the committed `HEAD` with an `eagle-zip-reader/` top-level folder. CI runs `npm test` and `npm run lint:syntax` on Node.js 20, 22, and 24, and builds the release ZIP on Node.js 24.

### Browser interaction and scroll-geometry verification

Outside the repository, a temporary headless Chrome (159.0.8154.59) harness loaded the same `index.html`, CSS, and all `js/*.js`, substituting only the Eagle API, ZIP reading, and disk progress with temporary doubles. Chromium wheel events from the real input pipeline (including the `Ctrl` modifier), mouse clicks, and keyboard events were dispatched over CDP. **All 11 scenarios passed, with 379 assertions in total**, including:

- Continuous layout geometry; initial preload window (for a 30-page book, only the visible page + 4 ahead are decoded first); trusted native wheel scrolling; forward/upward prefetch and old-page eviction during fast scrolls and far jumps; active page and progress updates; buttons and keyboard jumps; refresh; mode switching.
- Slow loading (12 pages, 100ms each): preparation progress; zoom preset while preparing; four pages loading in parallel after jumping to an unloaded page; reserved heights that never shift; no full-area overlay; switching back to Fit page cancels preparation.
- Short pages and unreachable page tops: in a tall window at 50% zoom, `End`, page jumps, previous/next, and reload-resume still select the target page when its top cannot reach the viewport top; page-by-page navigation also works when the whole book is shorter than the viewport (no scrolling possible). Changing only the window height refreshes the visible range and loads newly exposed pages.
- Continuous zoom: pointer and centre anchors; 50% centring; horizontal panning at 400%; disabled limits; zoom kept across page turns and Start over; reset on refresh / mode switch; step zoom 100%→110%→121%; keeping in-page and horizontal position when the window changes between 900×700 and 1400×900.
- Single-page read failure: placeholder, per-slot error card, successful retry via Space on the focused button, and correction of the reserved ratio to the real dimensions.
- Fit page regressions: wheel page turning, trackpad momentum, boundary turns after zoom, Ctrl + wheel zoom and pointer anchoring, resizing, buttons and keyboard, fullscreen.

The harness depends on the local Chrome installation and is not part of the repository or CI; detailed group counts and scope are in [`docs/testing.md`](docs/testing.md) (Chinese).

### Eagle verification summary

In this round, on Windows / Eagle 4.0.0 Build 23, two supplementary checks were done:

- Updated screenshots in [docs/screenshots/](docs/screenshots/) (`fit-page.png`, `continuous.png`, `zoom.png`) were captured in the Chrome harness with the original demo ZIP. They load the reader's real HTML / CSS / JS and do not include Eagle's system title bar.
- In Eagle, a **real 29-page, ~17.7 MB WebP comic** was opened. Using accessibility-tree button invocations, page-number input, and native scrollbar-track clicks, the following were checked: 29 page groups in Continuous mode; current page tracking with scrollbar scrolling; previous/next; 121% zoom; fullscreen 2560×1440 and restore; zoom reset; Fit page ↔ Continuous switching; Start over; page-number jump; and scrolling across a page boundary with the scrollbar. No screenshots or title/content of that real comic were recorded; the full record is in [`docs/testing.md`](docs/testing.md) (Chinese).

**Limitations (stated plainly):** the desktop-level CUA wheel API needs a quiet foreground, but the test machine kept reporting `USER_ACTIVE`, so **no real plain or Ctrl + wheel event was delivered inside Eagle this round**. Real wheel and Ctrl + wheel input paths were verified in the Chrome harness with Chromium wheel events (using the same `js/app.js`), while native scrolling in Eagle was verified with scrollbar-track clicks and page controls. Not separately tested: real wheel / Ctrl + wheel inside Eagle, a physical trackpad, macOS or other Eagle versions; no performance baseline was made for 300+ page / 500 MB ZIPs. See [`docs/testing.md`](docs/testing.md) (Chinese) for details.

## Project structure

| Path | Contents |
| --- | --- |
| [`manifest.json`](manifest.json) | Eagle window plugin manifest |
| [`index.html`](index.html) | Reader window markup, icons, and Content-Security-Policy |
| [`css/app.css`](css/app.css) | Dark / light interface styles, continuous strip and page placeholders |
| [`js/app.js`](js/app.js) | Window interaction, Fit page / Continuous reading, preloading, zoom, fullscreen, progress saving |
| [`js/continuous-scroll.js`](js/continuous-scroll.js) | Continuous-scroll geometry, current page, visible range, and preload window (pure logic) |
| [`js/image-size.js`](js/image-size.js) | Read width / height from PNG / JPEG / WebP file headers (pure logic) |
| [`js/zip-archive.js`](js/zip-archive.js) | Read-only ZIP parsing and on-demand page decompression core |
| [`js/wheel-turn-gate.js`](js/wheel-turn-gate.js) | Wheel / trackpad page-turn decision state machine for Fit page mode |
| [`js/zoom-control.js`](js/zoom-control.js) | Ctrl + wheel zoom multiplier calculation and limits |
| [`tests/zip-archive.test.js`](tests/zip-archive.test.js) | ZIP core tests |
| [`tests/wheel-turn-gate.test.js`](tests/wheel-turn-gate.test.js) | Wheel gate tests |
| [`tests/zoom-control.test.js`](tests/zoom-control.test.js) | Zoom calculation tests |
| [`tests/image-size.test.js`](tests/image-size.test.js) | Image-header dimension parsing tests |
| [`tests/continuous-scroll.test.js`](tests/continuous-scroll.test.js) | Continuous-scroll geometry and preload-plan tests |
| [`docs/basic-functions.md`](docs/basic-functions.md) | Product requirements and acceptance baseline (Chinese) |
| [`docs/testing.md`](docs/testing.md) | Test environment, cases, and uncovered items (Chinese) |
| [`docs/screenshots/`](docs/screenshots/) | Interface screenshots using the original demo comic |
| [`samples/`](samples/README.md) | Original demo comic, generator script, and notes |
| [`scripts/package-release.mjs`](scripts/package-release.mjs) | Build the release ZIP from the committed HEAD |
| [`CHANGELOG.md`](CHANGELOG.md) | Version history |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Development setup, tests, code style, and contribution guidelines |
| [`SECURITY.md`](SECURITY.md) | Security policy and threat model |
| [`.github/`](.github/) | CI workflow (`.github/workflows/ci.yml`), issue forms, and pull request template |
| [`README.md`](README.md) | Chinese documentation |
| [`LICENSE`](LICENSE) | MIT License |

## Contributing and security

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, testing, code style, commit and pull request guidelines, and privacy and asset rules. Use the issue templates for bug reports and feature requests.

Please do not report security vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md) for private reporting and the reader's threat model.

## License

Released under the [MIT License](LICENSE). The original demo comic in `samples/` is distributed under the same license.

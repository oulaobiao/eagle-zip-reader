# Eagle ZIP Comic Reader

[简体中文](README.md) | [English](README.en.md)

[![Version](https://img.shields.io/badge/version-v0.6.0-blue.svg)](https://github.com/oulaobiao/eagle-zip-reader/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Eagle 4.0+](https://img.shields.io/badge/Eagle-4.0%2B-4a90d9.svg)](#installation)
[![Tested on Windows](https://img.shields.io/badge/tested%20on-Windows%20%C2%B7%20Eagle%204.0.0%20Build%2023-0078d4.svg)](#installation)
[![CI](https://github.com/oulaobiao/eagle-zip-reader/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/oulaobiao/eagle-zip-reader/actions/workflows/ci.yml)

Select a `.zip` comic in Eagle and open a standalone reading window from the plugin panel or the right-side inspector. Read it directly — no manual extraction and no importing images into Eagle one by one. The local-first design keeps your archives on your machine: the reader is read-only, works offline, and makes no network requests.

Current version number: **v0.6.0** (2026-12-17), licensed under [MIT](LICENSE). The latest formal release on GitHub is still [v0.5.0](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.5.0), which **predates the right-side inspector entry and ZIP first-page thumbnails**; `0.6.0` has no tag or Release yet. Built on the [Eagle Plugin API](https://developer.eagle.cool/plugin-api/) and verified with **Eagle 4.0.0 Build 23 on Windows**. macOS and other Eagle versions have not been verified yet. In Eagle's plugin panel the plugin is listed as **ZIP 漫画阅读器** (ZIP Comic Reader).

> [!WARNING]
> **The "Open reader" button in the current mainline's right-side inspector relies on an undocumented Eagle internal IPC channel — not an official public API.** The button calls `ipcRenderer.sendTo(window.parentID, 'open-plugin', pluginId)`. The `open-plugin` channel, `parentID`, and the `ipcRenderer` available to the inspector page come from studying the Eagle 4.0.0 Build 23 implementation; **as of 2026-12-17, the [Eagle Plugin API documentation](https://developer.eagle.cool/plugin-api/) neither documents nor endorses this interface**, and there is no compatibility promise. It has been tested on **Windows 11 with Eagle 4.0.0 Build 23 (Electron 22.3.7)** only; macOS and other Eagle versions are untested. An Eagle update may make it error, stop working, or **silently do nothing** if the internal listener is removed or renamed. In that case, press `P` to open the plugin panel or use a configured plugin shortcut. The public-only route, `window.open('index.html', '_blank')` in the inspector, returned `null` in testing and did not open a window. See [docs/inspector-sidebar.md](docs/inspector-sidebar.md) (Chinese) for the implementation, risks, and fallback.

> [!IMPORTANT]
> **Version status:** `manifest.json` / `package.json` are `0.6.0` and include the right-side inspector entry and ZIP first-page thumbnails; no `0.6.0` tag or Release has been created yet. The latest formal release, [v0.5.0](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.5.0), **does not contain** the inspector entry or thumbnail feature. To use them, install from the `main` source (see [Installation](#installation)). `main` is now the only maintained mainline.

![Eagle ZIP Comic Reader in Fit page mode, reading the original demo comic "The Quiet Lighthouse"](docs/screenshots/fit-page.png)

## What's new in v0.6.0

`0.6.0` lowers the zoom minimum from 50% to **10%** and adds a **first-page thumbnail for ZIP items**; Double page, First page single, the three reading modes, progress, and fullscreen from 0.5.0 are all kept.

- **Zoom range 10%–400%:** still `Ctrl` (or `⌘` on macOS) + wheel, or the toolbar − / percentage / + buttons; all three reading modes can zoom out to 10%, where the − button is disabled and further wheel-down does not go past it. 100% is still the fit baseline; the 10% relative step, pointer anchoring, scrolling before turning, and zoom persistence / reset rules are unchanged.
- **ZIP first-page thumbnail:** through Eagle's official format-extension hook `preview.zip.thumbnail` (`js/zip-thumbnail.js`), which Eagle calls on **ZIP import** or **Refresh Thumbnail**. The thumbnail is the first image in reader order: recursively find JPG / JPEG / PNG / WebP, skip `__MACOSX/`, `._*` and non-images, sort naturally by relative path; after the same read-only parsing, decompression, length and CRC checks as the reader, write the first page's bytes to Eagle's standard thumbnail destination. Eagle then compresses it to WebP and updates that item's thumbnail, dimensions and palette. No usable first image, an unrecognised first-image header, a CRC failure, encryption, or an over-limit entry produces no thumbnail and does not affect reading.
- **Existing ZIP items:** after installing `0.6.0` and restarting Eagle, run Eagle's **Refresh Thumbnail** once for an existing ZIP to generate its first-page thumbnail; the plugin does not batch-refresh automatically. Newly imported ZIPs generate it during import. The verified refresh route was Eagle 4.0.0 Build 23's Web API `POST /api/v2/item/refreshThumbnail`.
- **Right-side inspector entry:** the Open reader button integrated after 0.5.0 remains; see the warning below for its undocumented-internal-IPC risk and the `P` fallback.

![Double page mode: pages 1 and 2 shown side by side and fitted together at 100%](docs/screenshots/double-page.png)

![First page single: page 1 fills the whole double-page area alone, and pages are paired from page 2](docs/screenshots/first-page-single.png)

See [ZIP thumbnails](#zip-thumbnails), [Display modes](#display-modes), [Zoom](#zoom), and [Wheel scrolling and page turning](#wheel-scrolling-and-page-turning) for the full rules; tests and uncovered items are in [`docs/testing.md`](docs/testing.md) (Chinese).

## Features

- Opens the single `.zip` item currently selected in Eagle in a standalone reader window.
- **Right-side inspector entry (current mainline, experimental):** with a single ZIP selected, the inspector on the right shows an **Open reader** button. It opens the existing standalone reader window; if that window is already open it reuses it and re-reads the current selection. This entry depends on an undocumented Eagle internal IPC channel that is not in the official Plugin API documentation, not a public API, and may stop working after an Eagle upgrade; see [the mainline notes](docs/inspector-sidebar.md) (Chinese).
- **ZIP first-page thumbnail (new in v0.6.0):** uses Eagle's official format-extension hook `preview.zip.thumbnail` so ZIP items show their first image as the library thumbnail; generated on ZIP import or **Refresh Thumbnail**. See [ZIP thumbnails](#zip-thumbnails).
- Recursively finds JPG, JPEG, PNG, and WebP images in nested folders, sorts them naturally by relative path, and ignores `__MACOSX/`, `._*`, directories, and non-image files. UTF-8 and legacy GBK filenames are handled.
- Three reading modes: **Fit page** (default: one page at a time, wheel page turning), **Double page** (two pages side by side, turning by group), and **Continuous** (stacked seamlessly at window width, native scrolling).
- **Double-page viewing and First page single** (new in v0.5.0): Double page shows two pages at once, fully fitted at 100%; **First page single** gives page 1 a whole spread by itself, with pages paired from page 2. Group turning, page ranges, progress and error retry are all handled by group.
- **Continuous scrolling and preloading** (new in v0.4.0): page dimensions are measured on entry and all heights are reserved; pages near the viewport and in the scroll direction are loaded ahead so fast scrolling does not wait page by page; the current page follows the scroll position.
- **Ctrl + wheel zoom** (new in v0.3.0; Double page supported in v0.5.0; 10% minimum in v0.6.0): 10%–400% in all three modes, pointer-anchored, with toolbar − / percentage / + controls; Continuous mode keeps the page position and horizontal scroll position.
- Previous/next page or previous/next group, page-number jumps, and fullscreen; in Continuous mode these operations land at the target page's top.
- Remembers the current page of each ZIP and resumes when you open it from Eagle again; **Start over** resets progress for the current comic.
- Read-only and offline: does not modify the ZIP or change the Eagle item's name, tags, notes, or file, does not extract images to disk while reading, and makes no network requests. The only write is the library thumbnail cache that Eagle requests through the [ZIP thumbnail](#zip-thumbnails) hook.
- Pages are read and decompressed in windows, retaining only images near the viewport: Fit page keeps the current page and its neighbors; Double page keeps the current group and one group on each side (at most 6 pages); Continuous prefetches and evicts by position (see [Privacy and data](#privacy-and-data)).
- Clear messages when nothing is selected, several items are selected, the selection is not a ZIP, the file is missing, the ZIP is corrupt, encrypted or multi-disk, or it contains no supported images. A damaged page can be retried while other pages remain browsable.
- Bounded resource use: at most 50,000 ZIP entries, a 64 MiB central directory, and 128 MiB per page both compressed and uncompressed. Archives or pages over a limit are refused with an explanation.

## Installation

**`0.6.0` has no tag or Release yet.** Current `main`'s `manifest.json` / `package.json` are `0.6.0` and include the right-side inspector entry and ZIP first-page thumbnails; the latest formal release, v0.5.0, **does not include** either. Install from the `main` source as below, and re-check the inspector entry after upgrading Eagle (see [the mainline notes](docs/inspector-sidebar.md), Chinese).

**Requirements:** Eagle 4.0 or newer (the plugin system was introduced in [Eagle 4.0](https://en.eagle.cool/support/article/how-to-use-the-eagle-40-plugin-system)) and a `.zip` comic imported into an Eagle library. The reader is verified with Eagle 4.0.0 Build 23 on Windows; other Eagle versions and platforms are untested.

1. Get the `main` source, for example `git clone https://github.com/oulaobiao/eagle-zip-reader.git eagle-zip-reader`, or download the `main` source archive from GitHub.
2. The source should contain `manifest.json`, `index.html`, `inspector.html`, `logo.png`, `css/`, and `js/` directly inside it (including the thumbnail entry `js/zip-thumbnail.js`); `eagle-zip-reader` below means the plugin folder containing those files.
3. Fully quit Eagle, including its tray / menu-bar icon.
4. Move the `eagle-zip-reader` folder into Eagle's Plugins directory:
   - **Windows:** `%APPDATA%\Eagle\Plugins\` — equivalently `C:\Users\<Username>\AppData\Roaming\Eagle\Plugins\`. The final layout is `%APPDATA%\Eagle\Plugins\eagle-zip-reader\manifest.json`.
   - **macOS:** `~/Library/Application Support/Eagle/Plugins/` — the final layout is `~/Library/Application Support/Eagle/Plugins/eagle-zip-reader/manifest.json`. This path is taken from Eagle's official documentation; the reader has not been tested on macOS.
5. Start Eagle.
6. In Eagle, select a `.zip` comic item: either press `P` and click **ZIP 漫画阅读器** (ZIP Comic Reader), or click **Open reader** in the right-side inspector. The reader opens on the page you last read, or on page 1 the first time. A newly imported ZIP should show its first-page thumbnail; for an existing ZIP, run **Refresh Thumbnail** once as described under [ZIP thumbnails](#zip-thumbnails).

The Plugins directory locations come from Eagle's official support article [Where Are Eagle Plugins Installed on My Computer?](https://en.eagle.cool/support/article/where-are-eagle-plugins-installed-on-my-computer) (checked 2026-12-16). Eagle's [How to install plugins?](https://en.eagle.cool/support/article/how-to-install-plugins) documents installation through the built-in Plugin Center. Current `main`'s `0.6.0` has no Release yet and is installed manually from source (the v0.5.0 Release ZIP is a historical package); it is not distributed through Eagle's Plugin Center.

**Updating:** fully quit Eagle, replace the old `eagle-zip-reader` folder in the Plugins directory with the new release's folder, and start Eagle again.

**Don't see the plugin after pressing `P`?** Confirm that `manifest.json` is directly inside `Plugins\eagle-zip-reader\`, not in an extra nested folder; then fully quit Eagle and restart it.

## Usage

After opening the reader, use the toolbar to switch between **Fit page** / **Double page** / **Continuous**, toggle **First page single** (shown in Double page) to choose whether the first page occupies the whole spread on its own, reset the comic with **Start over**, or enter or leave fullscreen; enter a page number in the footer to jump. Changing the selected item in Eagle does not switch the open comic automatically: click the refresh button at the top-left of the reader, or close the reader window and open the plugin again.

When the plugin is reopened it starts in **Fit page**, 100%, with First page single off. After you choose **Double page** or **Continuous**, later reading, refreshing the current book, or switching books within the same window session keeps that reading mode (and the Double page First page single state) until you switch back to Fit page or reopen the plugin. Zoom resets according to the [Zoom](#zoom) rules.

### Right-side inspector entry (current mainline, experimental)

With exactly one `.zip` item selected in Eagle, the right-side inspector gains a **ZIP 漫画阅读器** section. Click the blue **打开阅读器** (Open reader) button to ask Eagle's plugin manager to open the same standalone reader window plugin. If the window is already open, the existing window is reused and brought back, and the currently selected ZIP is read again; no second reader window is created.

**Eagle's official documentation does not describe this internal channel.** The button calls `ipcRenderer.sendTo(window.parentID, 'open-plugin', pluginId)`; `open-plugin`, `parentID`, and the inspector's injection into pages with Node integration are not public Plugin APIs. Eagle's official documentation does not document or endorse them, and offers no stability guarantee. After an Eagle update it may fail, or it may **silently show no window** when `sendTo` succeeds but the internal listener has been removed or renamed (the UI only reports that opening was requested). If the button is unavailable, says the entry is unsupported, the window does not appear after a click, or Eagle has been upgraded, keep using the plugin panel with `P`, or a configured plugin shortcut; the original window entry always remains. See [docs/inspector-sidebar.md](docs/inspector-sidebar.md) (Chinese) for details.

### ZIP thumbnails

Starting with v0.6.0, a ZIP item in the Eagle library can show the first image inside the ZIP, in reading order, as its thumbnail. It uses Eagle's **official** format-extension hook `preview.zip.thumbnail`: `manifest.json` registers `js/zip-thumbnail.js` for the `.zip` extension; see Eagle's [format-extension documentation](https://developer.eagle.cool/plugin-api/get-started/plugin-types/preview) for the mechanism.

- **Which image:** the same page 1 as the reader — recursively find JPG / JPEG / PNG / WebP, skip directories, `__MACOSX/`, `._*`, and non-images, then take the first after natural sorting by relative path. `size: 400` is Eagle's thumbnail-compression parameter: for a portrait image it sets the width to 400 and for a landscape image the height to 400, scaling the other side proportionally (1280×1810 → 400×565 in testing).
- **When it is generated:** in Eagle's format-extension flow it is called automatically when a new ZIP is imported; existing ZIP items are not batch-refreshed by the plugin, so run **Refresh Thumbnail** on them in Eagle. Eagle 4.0.0 Build 23 also has a Web API: `POST http://localhost:41595/api/v2/item/refreshThumbnail` with JSON body `{"itemId":"..."}`; this refresh route is what was actually verified, while the automatic trigger for a newly imported ZIP was **not separately tested**.
- **On failure:** if there is no supported image, the first image's header is unrecognised, its CRC check fails, the entry is encrypted, or a safety limit is exceeded, no thumbnail is produced. The tested validation-failure paths keep any previous thumbnail, and Eagle falls back to its normal no-preview state. The reader still opens the ZIP as usual.
- **Write boundary:** the plugin writes only the validated first-page bytes to the standard thumbnail destination Eagle supplies (`images/<itemId>.info/<name>_thumbnail.png` in the library) and returns the first page's width and height; Eagle then compresses it to WebP and updates that item's thumbnail, dimensions, and palette. The source ZIP is not modified; apart from Eagle's thumbnail destination, the plugin writes archive content to no disk or temporary location; progress still lives only in `eagle-zip-reader/progress.json`.
- **Limits:** only the first image is used — no manual cover choice or multi-page montage; only the reader's JPG / JPEG / PNG / WebP formats are recognised; double-clicking a ZIP in Eagle's main view still does not preview it (no `viewer` is registered). Verified only on Windows with Eagle 4.0.0 Build 23.

### Display modes

- **Fit page (default):** one page at a time, fully fitted into the reading area. Once zoomed, you can scroll within the page; continuing the wheel at a boundary turns pages.
- **Double page:** two pages are shown side by side. At 100%, both pages plus their 6px gutter fit entirely in the reading area (each at its own aspect ratio, not cropped; when the two pages differ in height they are vertically centred, with total height equal to the taller page). When a group has only one page — a lone last page, page 1 with First page single on, or a one-page book — it is fitted as a single page and centred, with no empty half-page reserved. The page order is fixed: the earlier page is on the left, the later page on the right.
- **First page single (first page occupies a double-page spread):** a toggle shown only in Double page, off by default. Off: `[1,2] [3,4] [5,6] …`; on: `[1] [2,3] [4,5] …`. With an odd total when off, or an even total when on, the last page is left alone; a lone page is fitted as a single page. Page 1 occupies the whole spread by itself and the cover is not stretched; it applies only to page 1 and does not auto-detect wide double-page artwork or additional single pages.
- **Turning groups and jumping in Double page:** Previous group / Next group, the arrow keys, PageUp / PageDown / Space, Home / End, page jumps and Start over all work in units of groups. The footer field shows the group's start page, with the range `–end page` shown on the right (hidden for single-page groups); the page path lists all filenames in the group; the current page and saved progress are the group start. Typing any page in a group jumps to the group containing it, and the field normalises to the group start. Wheel-up group turns land at the previous group's bottom; buttons, keyboard, jumps and Start over land at the group top.
- **Continuous:** every page is fitted to the window width and stitched from top to bottom into one seamless strip. At 100% pages fill the reading width with no gaps between pages and no extra margins. Wheel, touchpad and scrollbar all use native browser scrolling; the current page follows the top of the viewport.
- Switching among the three modes keeps the current page and resets zoom to 100%. Entering Double page shows the group containing the current page and normalises the current page / progress to the group start; switching from Double page to Fit page or Continuous uses the group-start page. For example, switching from Fit page page 4 to Double page (First page single off) shows pages 3–4, and switching back to Fit page shows page 3. Switching from Fit page to Continuous starts scrolling at the top of the current page.
- Clicking the currently highlighted **Fit page** / **Double page** / **Continuous** again resets zoom to 100% and returns to the top of the current page or group. Clicking **First page single** swaps to the corresponding new group around the current anchor page, returns to the group start and resets zoom to 100%; repeated toggling is reversible. For example, when it is on and you are on page 6 (if it is alone in a group), turning it off shows pages 5–6, and turning it on again returns to page 6; if you jump to the second page of a group and then toggle, the anchor is the page you entered.
- In Continuous mode, zooming widens the whole strip proportionally; below 100% the page column is centred horizontally in the reading area, and above 100% you can view the left and right parts with the horizontal scrollbar, `Shift` + wheel, or a touchpad's horizontal gesture.

### Zoom

In the reader window, hold `Ctrl` and scroll the mouse wheel. The code also accepts `Meta` / `⌘` on macOS, but only `Ctrl` was interaction-tested, on Windows:

- **Wheel up zooms in; wheel down zooms out**, from **10% to 400%**. One mouse-wheel notch is roughly a 10% relative step (at most 10% per event); high-resolution trackpad wheels scale smoothly by scroll distance.
- **Anchored at the pointer:** when the pointer is over the page, the page point under it stays in place as far as possible after zooming. When the pointer is over the toolbar, footer, or outside the page, zoom is anchored at the centre of the reading area. Double page anchors the whole spread: with the pointer on the left page, right page, or gutter, it keeps the corresponding content point of the spread in place where possible. Continuous mode uses the same anchor rule, positioning the page column on both axes. If the zoomed content still fits entirely along one axis, it is centred on that axis, so the pointer position cannot be kept there (for example, with two 900×1350 pages at 110% the spread is centred horizontally; for a pointer on the left page the target scroll amount is negative, so it cannot scroll). A consecutive Double-page Ctrl + wheel zoom gesture keeps its original anchor; if the gesture pauses at 110% for more than about 0.65 seconds and then continues, the left page may keep a centring offset of about 6px (6.6px in the measured case).
- **100% is the fit baseline:** in Fit page it means the whole page fits in the reading area; in Double page it means both pages plus the gutter fit completely (a single-page group fits as a single page); in Continuous mode it means the page width fits the reading area exactly (with a fixed scrollbar gutter reserved). It is not a 1:1 mapping of source pixels.
- **Only the page zooms:** Ctrl + wheel never enlarges the toolbar, text, or window; Electron's native page zoom is intercepted.
- The toolbar **− / percentage / +** buttons are step controls equivalent to the wheel. A changed percentage is highlighted and clicking it restores 100%; at 10% and 400% zoom stops, and the corresponding − or + button is disabled.
- Zoom is kept across page turns, group changes, page jumps, and "Start over" within the same comic. **Switching reading modes, toggling First page single, clicking the active mode again, refreshing the current comic, or reopening the plugin** resets it to 100%.
- **Wheel while zoomed in Fit page:** plain wheel input first scrolls the current page vertically; continue down at the bottom to reach the next page's top; continue up at the top to reach the previous page's bottom. First and last pages never wrap. If the page fits completely (for example after zooming out), the wheel turns pages directly.
- **Wheel while zoomed in Double page:** plain wheel input first scrolls the current group vertically; continue down at the bottom to reach the next group's top; continue up at the top to reach the previous group's bottom; first and last groups never wrap. The whole group zooms together, so the 6px gutter widens with zoom (for example 7.26px at 121%); use the scrollbar, touchpad, or `Shift` + wheel to view it horizontally. If the group fits completely (for example after zooming out), the wheel turns groups directly.
- **Wheel while zoomed in Continuous:** plain wheel input still just scrolls the stitched strip natively; reaching a page boundary does not turn a page (all pages are already joined). Use the horizontal scrollbar, touchpad, or `Shift` + wheel to see the left and right sides.
- Resizing the window or entering/leaving fullscreen re-fits to the new size while keeping the zoom percentage; Fit page / Double page keep the current page or group (zoomed scroll positions converge to the new valid range); Continuous mode also keeps the top page, in-page position, and zoomed horizontal reading position.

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

**Double page**

- At 100%, one mouse-wheel notch down turns to the next group and one notch up turns to the previous group; a trackpad gesture turns at most one group, and momentum events from the same gesture are ignored; the first and last groups stop and never wrap.
- When a group is zoomed in, the wheel first scrolls the current group vertically and turns groups at the boundary; turning down reaches the next group's top, turning up reaches the previous group's bottom; the rules match Fit page. If the group fits completely (for example after zooming out), the wheel turns groups directly.
- Double page obeys the restrictions below too: page-turning wheel input is blocked while loading; Shift / Alt / horizontal-dominant gestures do not turn groups; scrolling over the toolbar or footer does not turn groups; Ctrl / Meta + wheel is for zoom.

**The following do not turn pages in Fit page and Double page modes**

- Scrolling while holding `Shift` or `Alt`; `Ctrl` / `Meta` + wheel is used for zoom, not page turning.
- Scrolling with the pointer over the top toolbar or the bottom footer.
- Horizontal-dominant gestures.
- Page-turning wheel input while a new page or group is still loading, decoding, or being positioned (usually brief); it resumes when loading completes. Ctrl + wheel zoom is not blocked by this.

Trackpad gestures and mouse wheels are distinguished in Fit page and Double page: a trackpad gesture turns at most one page / group, while a mouse wheel can turn page by page; a short guard interval between rapid turns prevents one accidental scroll from crossing too many pages. Continuous mode leaves everything to native scrolling.

### Keyboard shortcuts

| Key | Fit page | Double page | Continuous |
| --- | --- | --- | --- |
| `←` / `PageUp` | Previous page | Previous group | Jump to the previous page's top |
| `→` / `PageDown` / `Space` | Next page | Next group | Jump to the next page's top |
| `Home` / `End` | First page / last page | First group / last group | Jump to the top of the first / last page |
| `F` | Enter or leave fullscreen | Enter or leave fullscreen | Enter or leave fullscreen |
| `Esc` | Leave fullscreen (does not close the window) | Leave fullscreen (does not close the window) | Leave fullscreen (does not close the window) |

To jump to a page, type a page number in the page box at the bottom and press `Enter` or click **Jump**. In Double page, typing any page in a group shows the group containing it; the field normalises to the group start and displays the range. Keyboard shortcuts do not navigate while a text field is focused. `Esc` exits fullscreen only; close the reader window to leave the reader.

Zoom with `Ctrl` + wheel or the toolbar − / percentage / + buttons; there are currently no dedicated zoom keyboard shortcuts.

## Demo comic

To try the reader without using your own archive, import the bundled original demo comic into Eagle:

- [`samples/eagle-zip-reader-demo.zip`](samples/eagle-zip-reader-demo.zip) — import it into Eagle as a regular item, select it, and open **ZIP 漫画阅读器**. It has 6 pages, including one tall page; switch to **Double page** to see `[1,2] [3,4] [5,6]`, or turn on **First page single** for `[1] [2,3] [4,5] [6]`; switch to **Continuous** to scroll directly through the whole little book, and you can also zoom into page 4 to try Continuous-mode zooming and horizontal scrolling.
- [`samples/README.md`](samples/README.md) — about the demo, how to import it, and licensing notes.
- [`samples/make_demo.py`](samples/make_demo.py) — a Pillow script that regenerates all of the demo pages.

*The Quiet Lighthouse* (《安静灯塔》) is original content created for this project, not a real library archive or a third-party comic; it is distributed under the same MIT License as the project.

## Privacy and data

### Local progress

- Reading progress is stored only on this computer, under Eagle's user-data directory: `eagle-zip-reader\progress.json` (on Windows, `%APPDATA%\Eagle\eagle-zip-reader\progress.json`).
- Progress is kept per Eagle item as one page number. Fit page records the current page; Double page records the group's start page; Continuous records the page at the top of the viewport. Reopening the same ZIP resumes at that page (at its top). If the archive now has fewer pages, progress is clamped to a valid page and a notice is shown. Continuous mode does not record an exact in-page scroll offset, and Double page does not record the pairing mode.
- **Start over** resets the current comic's progress to page 1 (the first group in Double page) and scrolls back to the top; zoom is kept. Deleting `progress.json` clears all resume records for the reader; it does not affect the ZIP files or the Eagle library.
- Progress is not written into the ZIP, nor into Eagle's names, tags, notes, or other metadata.

### ZIP thumbnail cache

- When Eagle imports a ZIP or runs **Refresh Thumbnail**, Eagle calls `js/zip-thumbnail.js` through its official format-extension hook. The plugin writes the validated raw bytes of the first page to the `dest` Eagle supplies; Eagle then compresses them to WebP and stores the result in the library's normal thumbnail location: `<library>/images/<itemId>.info/<name>_thumbnail.png`. Eagle writes the first page's width / height and the palette derived from the thumbnail back into that item's metadata. This is Eagle's normal management of thumbnails for resources, not extra plugin persistence.
- The plugin writes only the `dest` Eagle supplies; it does not save decoded pages to disk or a temporary directory. When thumbnail generation fails it writes no new image content, and the ZIP and reading progress are unaffected.

### Read-only, offline, and no telemetry

- Reading a ZIP is read-only: it does not modify the ZIP or change Eagle item names, tags, notes, or files; apart from the thumbnail cache write Eagle requests above, reading never extracts images or other archive contents to disk or a temporary directory.
- **Fit page** reads and decompresses the current page and its neighbors on demand, retaining the current page and the pages immediately before and after it. **Double page** reads the two pages of the current group in parallel and preloads one group before and one after, retaining the current group and one group on each side (at most 6 pages) and revoking the corresponding resources as pages leave that window. **Continuous** reads each page once in order on entry only to read its image header and measure its aspect ratio; the decompressed image data is discarded after verification and not retained. It then creates, decodes, and retains images only for pages near the viewport and in the scroll direction — about "visible pages + 7 ahead + 3 behind" — and revokes the corresponding resources as they leave that window. Every page read is still checked against its recorded length and CRC-32. When Eagle requests a thumbnail, the entry separately reads and validates the first page once and writes only that page to the thumbnail destination; it does not enter the reading cache.
- The plugin makes no network requests and sends no telemetry. All interface assets ship with the plugin, and `index.html` sets a Content-Security-Policy that restricts remote content.
- Archive content is never rendered as HTML or executed as script; only recognized image entries are decoded, as images.
- No third-party npm packages are used at runtime: ZIP parsing, decompression, CRC checking, natural sorting, image-type detection, image-header dimension parsing, and the interface are all implemented in this repository.

## Known limitations

- **Platforms:** verified only with Eagle 4.0.0 Build 23 on Windows. `manifest.json` declares platform `all`, but macOS and other Eagle versions have not been tested. On macOS, the Plugins directory path comes from Eagle's documentation, not from testing this plugin.
- **Entry point:** only a single `.zip` item selected in Eagle can be opened. There is no standalone file picker or drag-and-drop entry for ZIPs that are not in Eagle, and double-clicking a ZIP in Eagle does not open it directly in the reader. With zero or multiple items selected, or a non-ZIP selection, the reader explains what to select. Current `main` also adds a right-side inspector button that depends on an undocumented internal Eagle IPC channel (see [the mainline notes](docs/inspector-sidebar.md)); it is not a public API and is only a shortcut to the same window plugin, not a new reader.
- **Archive formats:** `.zip` only (the extension check is case-insensitive). `.cbz`, RAR, CBR, 7Z, PDF, and EPUB are not supported. Encrypted and multi-disk ZIPs are rejected; store (0) and deflate (8) are the only supported compression methods.
- **Image formats:** JPG, JPEG, PNG, and WebP only. GIF, AVIF, HEIC, and other formats are not treated as pages; non-image files are ignored.
- **ZIP thumbnails:** only the first supported image in reader order is used — no manual cover choice or multi-page montage. If no usable first image exists, its header is unrecognised, its CRC check fails, it is encrypted, or a limit is exceeded, no thumbnail is produced (the tested validation-failure paths do not overwrite an old thumbnail) and Eagle falls back to its normal no-preview state. Existing ZIPs need a manual **Refresh Thumbnail**; they are not batch-refreshed. Only the refresh route was verified, on Windows with Eagle 4.0.0 Build 23; the automatic trigger for a newly imported ZIP was not separately tested, and other versions are unverified.
- **Reading modes:** Fit page, Double page, and single-column Continuous scrolling only. There is no right-to-left reading, drag-to-pan, double-click reset, rotation, or bookmarks. Double page fixes the earlier page on the left; it does not auto-detect wide artwork spanning two pages or additional single pages (for example a title page after the cover). **First page single** applies only to page 1 and only lets the first page occupy a spread on its own, without stretching the cover; pages are paired in order, two at a time, with no manual reordering. In Continuous mode all pages have the same width and sit flush against each other; per-page widths, gaps, or masonry layouts are not supported. There is no custom wheel easing; speed and momentum come from the system / Chromium.
- **Double page progress and switching:** In Double page and First page single, the page number and progress use the group start; typing the second page of a group or jumping normalises to the group start. Switching Fit page / Continuous to Double page and back may land on the group-start page (for example, Fit page page 4 → Double page pages 3–4 → Fit page page 3). Reopening the plugin defaults to Fit page; Double page and First page single are kept only within the current window session (refresh current book or switch books keeps them).
- **Double page loading, errors, and window changes:** Entering Double page does not pre-scan the whole book like Continuous; when quickly jumping to a far target group, the target pages still need a brief read / decode, with a loading message shown meanwhile. If only one page of a group fails, the failed side reserves the successful page's display size. Retrying a single page re-reads only the failed page; the other page stays visible, and after re-layout the reading position is restored around the reading-area centre (the layout may reflow once if the two pages have different actual sizes). Retrying the whole group re-reads both pages and returns to the group top. If the whole group fails, buttons / keyboard / wheel can leave the group or retry it. Resizing / fullscreen while Double page is zoomed keeps the current group and zoom, but does not guarantee preserving the exact zoomed pan position (scroll positions converge to the valid range).
- **Double-page zoom and trailing padding:** So that a right-page pointer anchor can also be reached at 110%, the reading area's right / bottom padding is included in the scrollable overflow once a Double-page spread overflows when zoomed. As a result, some zoom levels that only slightly exceed the content (for example, two 900×1350 pages at 121%) may show an extra horizontal scrollbar of about 6px. 100% and zoom levels where the content still fits are unaffected. The zoom anchor is kept per continuous zoom gesture; if the gesture pauses for more than about 0.65 seconds, or the pointer is moved, the page is scrolled, or the page / mode is changed, the next zoom uses the new current position as its anchor.
- **Continuous preparation:** before entering Continuous mode the reader sequentially reads every page to measure its aspect ratio. With very many pages or a very large ZIP, "正在准备连续滚动" lasts longer (progress is shown; switch to Fit page to cancel). This is an extra read pass; pages are read again on demand afterwards.
- **Continuous preloading:** preloaded pages appear immediately, but an instant jump to a very distant unloaded page may briefly show a reserved placeholder; there is no low-resolution preview first. If a page's header cannot be parsed (for example, an unusually large or damaged header), an average ratio is used for its placeholder and corrected to the real ratio after loading while keeping the viewport top; a page that cannot be decoded shows an error and retry on that page. JPEG / WebP images carrying an EXIF orientation (for example a phone photo with Orientation 5–8) are not rotated from the header: the header gives the pre-rotation dimensions, while Chromium displays the rotated image, so the page height is corrected to its real `naturalWidth / naturalHeight` after decode while keeping the viewport top. Such images may therefore cause one height adjustment.
- **Short pages and pages sharing the viewport:** when a tail contains very short pages, or zooming out puts several pages in the viewport, their page tops may not be individually reachable at the viewport top. Natural scrolling then picks the page at the viewport top (or the last page at the bottom); a target chosen via previous/next, arrow keys, page jumps, Home/End, or resume is kept as the current page until the next scroll.
- **Progress:** local only, with one saved page per Eagle item. There is no exact in-page scroll position, multi-bookmark list, reading-history screen, or cross-device sync. Reopening the plugin starts in Fit page mode again; Continuous, Double page, and First page single states are not kept across window restarts.
- **Robustness:** damaged archives or pages are reported and can be retried, but the reader does not repair or rebuild ZIPs. Pages or archives over the safety limits are refused. Limits: at most 50,000 entries, a 64 MiB central directory, and 128 MiB per page compressed and uncompressed.
- **Interface language:** the reader interface is currently in Simplified Chinese only. This README is available in Chinese and English.

## Development and testing

### Automated tests

Requires Node.js 20 or newer (verified locally with Node.js 24.11.1; CI covers Node.js 20, 22, and 24). The project has no runtime dependencies and no build step.

```powershell
npm test
```

This runs `node --test tests/zip-archive.test.js tests/wheel-turn-gate.test.js tests/zoom-control.test.js tests/image-size.test.js tests/continuous-scroll.test.js tests/spread-layout.test.js tests/inspector-entry.test.js tests/zip-thumbnail.test.js`: **63 tests** in total — 5 ZIP core, 12 wheel-turn decision gate, 9 zoom calculations, 5 image-header dimension parsing, 8 continuous-scroll geometry and preload planning, 13 double-page pairing / First page single / layout, 5 inspector entry, and 6 ZIP-thumbnail entry.

- **ZIP core** (`tests/zip-archive.test.js`): natural ordering; nested folders and system metadata filtering; store / deflate; data descriptors; UTF-8 and GBK filenames; ZIP64; invalid ZIP; encrypted entries; CRC corruption.
- **Wheel gate** (`tests/wheel-turn-gate.test.js`): pixel / line / page delta normalization; one notch per page in Fit page mode; trackpad gesture one page per gesture and momentum suppression; cooldown; direction reversal; native-scroll bypass; state reset.
- **Zoom calculations** (`tests/zoom-control.test.js`): the 10%–400% range and limits (including the 10% floor and moving back up from it); wheel direction; 10% relative steps; smooth accumulation of high-resolution input; line / page `deltaMode` and per-event cap; button steps; **agreement between the displayed percentage and the button's disabled state**; invalid input; percentage formatting.
- **Image dimensions** (`tests/image-size.test.js`): PNG, baseline and progressive JPEG, and WebP VP8X / VP8 / VP8L header parsing; rejection of truncated files, bad start codes, wrong formats, and oversized dimensions; cross-checked against the real PNG / JPEG / WebP pages in the committed demo ZIP.
- **Continuous scrolling** (`tests/continuous-scroll.test.js`): page-boundary ownership and 0.5px tolerance; visible range; preload order and retention for rest / fast / upward scrolling; first and last pages and tiny books; invalid input.
- **Spread pairing and layout** (`tests/spread-layout.test.js`): 1–40 pages with First page single on / off; every page belongs to exactly one group; jumping to the second page of a group normalises correctly; fixed-anchor round trips are reversible; odd / even totals and single- and double-page boundaries; strict boolean options; invalid input; fit calculations for two-page and single-page groups, different aspect ratios, the 6px gutter, zoom, and invalid geometry inputs.
- **Inspector entry** (`tests/inspector-entry.test.js`, 5 tests): missing IPC bridge, missing parent / plugin ID, a throwing sender in the internal open request; the manifest keeping the window entry together with the ZIP inspector wiring; CSP, script and stylesheet wiring; and the release packaging list including `inspector.html`.
- **ZIP thumbnail entry** (`tests/zip-thumbnail.test.js`, 6 tests): manifest and packaging wiring; selecting the first page in reader natural order and writing exactly its bytes; the committed demo ZIP; archives without a usable image; an unrecognised image header / bad CRC that keep an existing `dest`; and missing arguments.

### Development and packaging

```powershell
npm run lint:syntax   # syntax-check the nine runtime scripts
npm run package       # commit first; builds dist/eagle-zip-reader-v<version>.zip from HEAD
```

`npm run package` refuses to run while the working tree has uncommitted changes. It builds the release ZIP from the committed `HEAD` with an `eagle-zip-reader/` top-level folder. CI runs `npm test` and `npm run lint:syntax` on Node.js 20, 22, and 24, and builds the release ZIP on Node.js 24.

### Browser interaction and scroll-geometry verification

The following is the temporary headless Chrome (159.0.8154.59) harness record from **v0.5.0**; it was **not re-run for v0.6.0**, and its 50% lower-bound cases describe that version (the minimum was 50% then). The harness loaded the same `index.html`, CSS, and all `js/*.js`, substituting only the Eagle API, ZIP reading, and disk progress with temporary doubles. Chromium wheel events from the real input pipeline (including the `Ctrl` modifier), mouse clicks, and keyboard events were dispatched over CDP. **All 17 scenarios passed, with 5,384 assertions in total**: 12 Double-page scenarios / 5,166 assertions, and 5 v0.4.0 existing-mode regression scenarios / 218 assertions. This included:

- Double-page pairing and First page single: 1/2/3/5/6/7/12 pages, both toggle states, mixed aspect ratios and lone pages; `End` / `Home` / Previous group / Next group / arrow keys / PageUp / PageDown / Space / page jumps (including typing the second page of a group) / Start over; the reversible First page single anchors `[6] ↔ [5,6]` and `[2] ↔ [1,2]`, toggling after a jump to the second page of a group, group-start progress, and the toast.
- Double-page wheel and zoom: group turns at 100%, scrolling inside the group to the boundary before turning when zoomed, turning up landing at the bottom, one trackpad gesture turning one group, no false turns from Shift / Alt / horizontal gestures, and input blocked while loading; Ctrl + wheel pointer / centre anchoring (100→110→121→133.1→146.41→161.05%), the pointer on the left page, right page, and gutter, distinguishing anchorable directions from clamped ones, 50% centring, all four corners reachable at 400% (`double-zoom-anchor`, 380 checks), the 6px gutter scaling with zoom, zoom kept across group changes and Start over, reset on switching modes / refresh / clicking the active mode, and 900×700↔1400×900 and fullscreen. A new `double-anchor-fixes` scenario adds 38 checks: a fixed pointer at 100→110→121% drifts 0.39px, and 25×1px high-resolution steps from 146.41→150% drift 0.21px (the Important anchor drift and Minor 1px stall found in review are fixed).
- Double-page loading and errors: the current two pages load concurrently, slow-loading text and interception, stale slow responses not overwriting fast turns, and cancelling loading when switching modes; a single-page failure reserves the successful page's width and height and can be retried independently (during a retry the successful page stays visible, there is no full-screen loading, and zoom and scroll position are preserved); whole-group failure shows a full-screen error, can be left by turning groups, and offers Retry both pages; single-page group failure; decode failures drop the cached page and are re-read on retry.
- Double-page preloading and mode session: the `[g-1,g,g+1]` retention window (at most 6 pages) and First page single windows, far-jump eviction, no re-reading of cached pages, and Blob URL conservation; page / group-start keeping across Fit page ↔ Double page ↔ Continuous; First page single and Double page state kept on same-window refresh / book switch; reopening restores the default Fit page with First page single off; toolbar, footer, and reading area do not overflow at 1154×930 / 1170×989 / 1122×812 / 900×700 / 760×520.
- v0.4.0 existing-mode regressions: Fit page input / wheel / Ctrl + wheel anchors / boundary turns / fullscreen; Continuous native scrolling and preloading (30 pages), zoom, and window changes — 5 scenarios, 218 assertions, all passed.

The harness depends on the local Chrome installation and is not part of the repository or CI; more detailed group assertion counts and reproduction scope are in [`docs/testing.md`](docs/testing.md) (Chinese).

### Eagle verification summary

v0.6.0 was checked locally on Windows 11 / Eagle 4.0.0 Build 23 (full record in [`docs/testing.md`](docs/testing.md), section 10; the v0.5.0 interaction checks are in section 3):

- The v0.6.0 runtime files were synced to the local Eagle plugin (SHA-256 matching the repository; manifest `0.6.0`) and Eagle was fully restarted; the **Open reader** button in the right-side inspector still opened the existing reader window.
- On a **real 29-page, ~17.7 MB WebP comic**, Eagle was asked to call the new thumbnail entry through `POST /api/v2/item/refreshThumbnail`: Eagle produced a **400×565 WebP thumbnail** (first page: 1280×1810), updated the item's width / height to 1280×1810, wrote 10 palette entries, and removed `noPreview`. The generated thumbnail was compared with a scaled first page (RGB mean absolute difference about 3.6–5.2 / 255; against page 2 about 69–78 / 255), confirming that it comes from page 1. No title or page content of that comic was captured or published.
- In the reader, the toolbar − button was used to zoom out all the way to **10%**: Fit page, Double page, and Continuous all stopped at 10%, the − button was disabled, the percentage showed 10%, and the page / page column / double-page group was centred in the reading area; clicking the percentage restored 100%. This verified the toolbar-button path; **Ctrl + wheel zooming to 10% inside Eagle was not re-checked**.
- The out-of-repo Chrome CDP harness was not re-run (the 17 scenarios above are still the v0.5.0 record and do not cover the 10% floor or thumbnails). **Not separately tested:** automatic thumbnail generation on a new ZIP import, Ctrl + wheel inside Eagle, a physical trackpad, keyboard input in Eagle, arbitrary window dragging, macOS or other Eagle versions; no performance baseline was made for 300+ page / 500 MB ZIPs.

## Project structure

| Path | Contents |
| --- | --- |
| [`manifest.json`](manifest.json) | Eagle plugin manifest (window entry + ZIP thumbnail + ZIP inspector entry) |
| [`index.html`](index.html) | Reader window markup, icons, and Content-Security-Policy |
| [`inspector.html`](inspector.html) | New in the current mainline: right-side inspector entry and messages (Content-Security-Policy) |
| [`css/app.css`](css/app.css) | Dark / light interface, double-page spread, continuous strip, and in-page placeholder styles |
| [`css/inspector.css`](css/inspector.css) | New in the current mainline: inspector-entry styles |
| [`js/app.js`](js/app.js) | Window interaction, Fit page / Double page / Continuous reading, preloading, zoom, fullscreen, progress saving |
| [`js/inspector-entry.js`](js/inspector-entry.js) | New in the current mainline: inspector button, internal IPC open request, and failure messages |
| [`js/spread-layout.js`](js/spread-layout.js) | Double-page pairing, First page single, group membership, and double-page size calculation (pure logic) |
| [`js/continuous-scroll.js`](js/continuous-scroll.js) | Continuous-scroll geometry, current page, visible range, and preload window (pure logic) |
| [`js/image-size.js`](js/image-size.js) | Read width / height from PNG / JPEG / WebP file headers (pure logic) |
| [`js/zip-archive.js`](js/zip-archive.js) | Read-only ZIP parsing and on-demand page decompression core |
| [`js/wheel-turn-gate.js`](js/wheel-turn-gate.js) | Wheel / trackpad page-turn decision state machine for Fit page and Double page modes |
| [`js/zoom-control.js`](js/zoom-control.js) | Ctrl + wheel zoom multiplier calculation and limits |
| [`js/zip-thumbnail.js`](js/zip-thumbnail.js) | Eagle `preview.zip.thumbnail` entry: first image in reading order, validated, written to Eagle's thumbnail destination, with dimensions returned |
| [`tests/zip-archive.test.js`](tests/zip-archive.test.js) | ZIP core tests |
| [`tests/wheel-turn-gate.test.js`](tests/wheel-turn-gate.test.js) | Wheel gate tests |
| [`tests/zoom-control.test.js`](tests/zoom-control.test.js) | Zoom calculation tests |
| [`tests/image-size.test.js`](tests/image-size.test.js) | Image-header dimension parsing tests |
| [`tests/spread-layout.test.js`](tests/spread-layout.test.js) | Double-page pairing, First page single, and layout calculation tests |
| [`tests/continuous-scroll.test.js`](tests/continuous-scroll.test.js) | Continuous-scroll geometry and preload-plan tests |
| [`tests/inspector-entry.test.js`](tests/inspector-entry.test.js) | Inspector open-request and manifest wiring tests |
| [`tests/zip-thumbnail.test.js`](tests/zip-thumbnail.test.js) | ZIP thumbnail entry, failure paths, and manifest wiring tests |
| [`docs/basic-functions.md`](docs/basic-functions.md) | Product requirements and acceptance baseline (Chinese) |
| [`docs/testing.md`](docs/testing.md) | Test environment, cases, and uncovered items (Chinese) |
| [`docs/inspector-sidebar.md`](docs/inspector-sidebar.md) | Mainline inspector entry: implementation, undocumented internal-IPC risks, installation, and verification record (Chinese) |
| [`docs/screenshots/`](docs/screenshots/) | Interface screenshots using the original demo comic |
| [`samples/`](samples/README.md) | Original demo comic, generator script, and notes |
| [`scripts/package-release.mjs`](scripts/package-release.mjs) | Build the release ZIP from the committed HEAD |
| [`CHANGELOG.md`](CHANGELOG.md) | Version history |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Development setup, tests, code style, and contribution guidelines |
| [`AGENTS.md`](AGENTS.md) | Entry point for AI coding agents: reading order, architecture map, behavioral constraints, and verification rules (Chinese) |
| [`AGENTS.en.md`](AGENTS.en.md) | English entry point for AI coding agents (kept in sync with the Chinese version) |
| [`SECURITY.md`](SECURITY.md) | Security policy and threat model |
| [`.github/`](.github/) | CI workflow (`.github/workflows/ci.yml`), issue forms, and pull request template |
| [`README.md`](README.md) | Chinese documentation |
| [`LICENSE`](LICENSE) | MIT License |

## Contributing and security

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, testing, code style, commit and pull request guidelines, and privacy and asset rules. Use the issue templates for bug reports and feature requests.

Please do not report security vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md) for private reporting and the reader's threat model.

## License

Released under the [MIT License](LICENSE). The original demo comic in `samples/` is distributed under the same license.

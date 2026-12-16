# Eagle ZIP Comic Reader

[简体中文](README.md) | [English](README.en.md)

[![Version](https://img.shields.io/badge/version-v0.2.0-blue.svg)](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.2.0)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Eagle 4.0+](https://img.shields.io/badge/Eagle-4.0%2B-4a90d9.svg)](#installation)
[![Tested on Windows](https://img.shields.io/badge/tested%20on-Windows%20%C2%B7%20Eagle%204.0.0%20Build%2023-0078d4.svg)](#installation)
[![CI](https://github.com/oulaobiao/eagle-zip-reader/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/oulaobiao/eagle-zip-reader/actions/workflows/ci.yml)

Select a `.zip` comic in Eagle and open a standalone reading window from the plugin panel. Read it page by page directly — no manual extraction and no importing images into Eagle one by one. The local-first design keeps your archives on your machine: the reader is read-only, works offline, and makes no network requests.

Current release: **v0.2.0** (2026-12-16), licensed under [MIT](LICENSE). Built on the [Eagle Plugin API](https://developer.eagle.cool/plugin-api/) and verified with **Eagle 4.0.0 Build 23 on Windows**. macOS and other Eagle versions have not been verified yet. In Eagle's plugin panel the plugin is listed as **ZIP 漫画阅读器** (ZIP Comic Reader).

![Eagle ZIP Comic Reader in fit-page mode, reading the original demo comic "The Quiet Lighthouse"](docs/screenshots/fit-page.png)

## What's new in v0.2.0

v0.2.0 adds wheel and trackpad page turning on top of the single-page reader:

- **Fit page:** scroll down or up one mouse-wheel notch to turn to the next or previous page. A trackpad gesture turns at most one page, so momentum cannot skip several pages.
- **Fit width:** a page taller than the reading area scrolls natively first. Keep scrolling down at the bottom to turn to the next page, which starts at its top. Keep scrolling up at the top to turn to the previous page, which is positioned at its bottom so you can continue reading backward. A page that fits entirely turns directly.
- Wheel scrolling with Ctrl/Meta/Shift/Alt held, horizontal-dominant gestures, and wheel scrolling over the toolbar or footer do not turn pages. Page turning never wraps around: the first page has no previous page, and the last page has no next page.

See [Wheel scrolling and page turning](#wheel-scrolling-and-page-turning) for the full behavior.

## Features

- Opens the single `.zip` item currently selected in Eagle in a standalone reader window.
- Recursively finds JPG, JPEG, PNG, and WebP images in nested folders, sorts them naturally by relative path, and ignores `__MACOSX/`, `._*`, directories, and non-image files. UTF-8 and legacy GBK filenames are handled.
- Single-page reading: **Fit page** / **Fit width**, previous/next page, jump to a page by number, and fullscreen.
- **Wheel and trackpad page turning** (new in v0.2.0) in both reading modes.
- Remembers the current page of each ZIP and resumes when you open it from Eagle again; **Start over** resets progress for the current comic.
- Read-only and offline: does not modify the ZIP or the Eagle item, does not extract images to disk, and makes no network requests.
- Reads and decompresses pages on demand, keeping only the current page and its neighbors in memory. Supports regular ZIP and ZIP64, with store (0) and deflate (8) compression.
- Clear messages when nothing is selected, several items are selected, the selection is not a ZIP, the file is missing, the ZIP is corrupt, encrypted or multi-disk, or it contains no supported images. A damaged page shows an error with a retry action while the rest of the ZIP stays navigable.
- Bounded resource use: at most 50,000 ZIP entries, a 64 MiB central directory, and 128 MiB per page both compressed and uncompressed. Archives or pages over a limit are refused with an explanation.

## Installation

**Requirements:** Eagle 4.0 or newer (the plugin system was introduced in [Eagle 4.0](https://en.eagle.cool/support/article/how-to-use-the-eagle-40-plugin-system)) and a `.zip` comic imported into an Eagle library. The reader is verified with Eagle 4.0.0 Build 23 on Windows; other Eagle versions and platforms are untested.

1. Download [`eagle-zip-reader-v0.2.0.zip`](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.2.0) from GitHub Releases (or browse [all releases](https://github.com/oulaobiao/eagle-zip-reader/releases)).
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

After opening the reader, use the toolbar to switch between **Fit page** and **Fit width**, reset the comic with **Start over**, enter or leave fullscreen, or jump to a page by number in the footer. Changing the selected item in Eagle does not switch the open comic automatically: click the refresh button at the top-left of the reader (or close the reader window and open the plugin again) to load the newly selected ZIP.

Previous/next navigation — toolbar buttons, keyboard, and wheel — never wraps around: the first page has no previous page, and the last page has no next page.

### Wheel scrolling and page turning

**Fit page (default)**

- Scroll down one mouse-wheel notch to turn to the next page; scroll up one notch to turn to the previous page.
- A trackpad gesture turns at most one page. Momentum events from the same gesture are ignored, so one swipe cannot skip several pages; start a new gesture to turn again.

**Fit width**

- When the current page is taller than the reading area, the wheel scrolls the page itself first.
- At the bottom of the page, keep scrolling down to turn to the next page. The new page starts at its top.
- At the top of the page, keep scrolling up to turn to the previous page. That page is positioned at its bottom, so you can continue reading backward without scrolling to its end first.
- When the current page fits completely in the reading area, the wheel turns pages directly, as in fit-page mode.
- At the first or last page, the wheel stops at the boundary instead of wrapping around.

![Fit-width mode: the tall page scrolls first; keep scrolling at the bottom to turn to the next page](docs/screenshots/fit-width.png)

**When the wheel does not turn pages**

- Scrolling while holding `Ctrl`, `Meta` (Command / Windows key), `Shift`, or `Alt`.
- Scrolling with the pointer over the top toolbar or the bottom footer.
- Horizontal-dominant gestures.
- A new page is still loading, decoding, or being positioned (usually brief); wheel paging resumes once the page is ready.

Trackpad gestures and mouse wheels are distinguished: a trackpad gesture turns only one page, while a mouse wheel can turn page by page; a short guard interval between rapid turns prevents one accidental scroll from crossing too many pages.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `←` / `PageUp` | Previous page |
| `→` / `PageDown` / `Space` | Next page |
| `Home` / `End` | First page / last page |
| `F` | Enter or leave fullscreen |
| `Esc` | Leave fullscreen (does not close the window) |

To jump to a page, type a page number in the page box at the bottom and press `Enter` or click **Jump**. Keyboard shortcuts do not turn pages while a text field is focused. `Esc` exits fullscreen only; close the reader window to leave the reader.

## Demo comic

To try the reader without using your own archive, import the bundled original demo comic into Eagle:

- [`samples/eagle-zip-reader-demo.zip`](samples/eagle-zip-reader-demo.zip) — import it into Eagle as a regular item, select it, and open **ZIP 漫画阅读器**. The demo has 6 pages, including one tall page for trying fit-width scrolling and wheel page turning.
- [`samples/README.md`](samples/README.md) — about the demo, how to import it, and licensing notes.
- [`samples/make_demo.py`](samples/make_demo.py) — a Pillow script that regenerates all of the demo pages.

*The Quiet Lighthouse* (《安静灯塔》) is original content created for this project, not a real library archive or a third-party comic; it is distributed under the same MIT License as the project.

## Privacy and data

### Local progress

- Reading progress is stored only on this computer, under Eagle's user-data directory: `eagle-zip-reader/progress.json` (on Windows, `%APPDATA%\Eagle\eagle-zip-reader\progress.json`).
- Progress is kept per Eagle item. Reopening the same ZIP resumes at the last saved page. If the archive now has fewer pages, the saved position is clamped to a valid page and a notice is shown.
- **Start over** resets the current comic's progress to page 1. Deleting `progress.json` clears all resume records for the reader; it does not affect the ZIP files or the Eagle library.
- Progress is not written into the ZIP, nor into Eagle's names, tags, notes, or other metadata.

### Read-only, offline, and no telemetry

- The reader is read-only: it does not modify the ZIP or the Eagle item, and it never extracts images or other archive contents to disk or a temporary directory.
- Pages are read and decompressed in memory on demand. Only the current page and its immediate neighbors are retained; pages are checked against their recorded length and CRC-32 before they are decoded as images.
- The plugin makes no network requests and sends no telemetry. All interface assets ship with the plugin, and `index.html` sets a Content-Security-Policy that restricts remote content.
- Archive content is never rendered as HTML or executed as script; only recognized image entries are decoded, as images.
- No third-party npm packages are used at runtime: ZIP parsing, decompression, CRC checking, natural sorting, image-type detection, and the interface are all implemented in this repository.

## Known limitations

- **Platforms:** verified only with Eagle 4.0.0 Build 23 on Windows. `manifest.json` declares platform `all`, but macOS and other Eagle versions have not been tested. On macOS, the Plugins directory path comes from Eagle's documentation, not from testing this plugin.
- **Entry point:** only a single `.zip` item selected in Eagle can be opened. There is no standalone file picker or drag-and-drop entry for ZIPs that are not in Eagle, and double-clicking a ZIP in Eagle does not open it directly in the reader. With zero or multiple items selected, or a non-ZIP selection, the reader explains what to select.
- **Archive formats:** `.zip` only (the extension check is case-insensitive). `.cbz`, RAR, CBR, 7Z, PDF, and EPUB are not supported. Encrypted and multi-disk ZIPs are rejected; store (0) and deflate (8) are the only supported compression methods.
- **Image formats:** JPG, JPEG, PNG, and WebP only. GIF, AVIF, HEIC, and other formats are not treated as pages; non-image files are ignored.
- **Reading modes:** single-page only. There is no continuous vertical scrolling mode, double-page spread, right-to-left reading, zoom/pan, or bookmarks. Fit width scrolls a long page within the reading area and turns pages at its boundaries, as described above.
- **Progress:** local only, with one saved page per Eagle item. There is no multi-bookmark list, reading-history screen, or cross-device sync.
- **Robustness:** damaged archives or pages are reported and can be retried, but the reader does not repair or rebuild ZIPs. Pages or archives over the safety limits are refused. Limits: at most 50,000 entries, a 64 MiB central directory, and 128 MiB per page compressed and uncompressed.
- **Interface language:** the reader interface is currently in Simplified Chinese only. This README is available in Chinese and English.

## Development and testing

### Automated tests

Requires Node.js 20 or newer (verified locally with Node.js 24.11.1; CI covers Node.js 20, 22, and 24). The project has no runtime dependencies and no build step.

```powershell
npm test
```

This runs `node --test tests/zip-archive.test.js tests/wheel-turn-gate.test.js`: 17 tests in total — 5 for the ZIP core and 12 for the wheel-turn decision gate.

- **ZIP core** (`tests/zip-archive.test.js`): natural ordering; nested folders and system metadata filtering; store / deflate; data descriptors; UTF-8 and GBK filenames; ZIP64; invalid ZIP; encrypted entries; CRC corruption.
- **Wheel gate** (`tests/wheel-turn-gate.test.js`): pixel / line / page delta normalization; one notch per page; trackpad gesture one page per gesture and momentum suppression; cooldown; direction reversal; native-scroll bypass; state reset.

### Development and packaging

```powershell
npm run lint:syntax   # syntax-check the three front-end scripts
npm run package       # commit first; builds dist/eagle-zip-reader-v<version>.zip from HEAD
```

`npm run package` refuses to run while the working tree has uncommitted changes. It builds the release ZIP from the committed `HEAD` with an `eagle-zip-reader/` top-level folder. CI runs `npm test` and `npm run lint:syntax` on Node.js 20, 22, and 24, and builds the release ZIP on Node.js 24.

### Manual and interaction verification

On Windows / Eagle 4.0.0 Build 23, the following wheel behavior was verified in the real plugin window:

- fit-page wheel turning down/up and the first/last page boundaries;
- fit-width in-page scrolling, continuing down at the bottom to turn to the next page (which starts at its top), and continuing up at the top to turn to the previous page (positioned at its bottom); the same boundary behavior also worked with the original demo ZIP's tall WebP page 04 and page 05 (JPG), which decoded correctly;
- scroll position returning to zero after switching fit modes;
- trackpad-style synthetic event sequences (small 8 ms steps) turning only one page per gesture, including momentum suppression;
- mouse-wheel notch-by-notch paging, and five discrete 100 px events at 50 ms intervals turning two pages rather than five, confirming the short guard interval;
- regression checks for keyboard paging, page-number jumping, previous/next buttons, "Start over", and entering/leaving fullscreen; closing and reopening the reader resumed the previous page, and switching to the demo ZIP loaded its 6 pages and first page without mixing in the previous archive.

These checks used the original demo assets and synthetic test ZIPs, not a real library archive.

Not separately tested in the interaction run: a physical trackpad, wheel paging while fullscreen, direct wheel turning in fit-width mode when a page fits entirely in the reading area, and the modifier-key / horizontal / toolbar-and-footer wheel filters. macOS and other Eagle versions were not tested at all. See [`docs/testing.md`](docs/testing.md) (Chinese) for the test environment, full steps, and uncovered items.

## Project structure

| Path | Contents |
| --- | --- |
| [`manifest.json`](manifest.json) | Eagle window plugin manifest |
| [`index.html`](index.html) | Reader window markup, icons, and Content-Security-Policy |
| [`css/app.css`](css/app.css) | Dark / light interface styles |
| [`js/app.js`](js/app.js) | Window interaction, page turning, fit modes, fullscreen, progress saving |
| [`js/zip-archive.js`](js/zip-archive.js) | Read-only ZIP parsing and on-demand page decompression core |
| [`js/wheel-turn-gate.js`](js/wheel-turn-gate.js) | Wheel / trackpad page-turn decision state machine |
| [`tests/zip-archive.test.js`](tests/zip-archive.test.js) | ZIP core tests |
| [`tests/wheel-turn-gate.test.js`](tests/wheel-turn-gate.test.js) | Wheel gate tests |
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
